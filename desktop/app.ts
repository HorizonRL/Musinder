import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { pageRequest, pageSignIn, type SignIn } from '../src/providers/applePage.ts';

/**
 * Musinder as a desktop app: one Edge window holding Musinder and Apple Music, and a small server between them.
 * The signed-in Apple Music page makes every request itself, so sign-in tokens never reach this program.
 * Phones use the same server over the local network, once that is turned on, and need the key in the QR code.
 */

export interface Options {
  /** Where the browser profile (with the Apple sign-in) and settings live. */
  home: string;
  /** The built pages. */
  dist: string;
  port: number;
  headless?: boolean;
  channel?: string;
  /** Where phones connect. Tests keep this on the computer itself. */
  phoneHost?: string;
  /** Called before any page opens. Tests use it to replace music.apple.com. */
  prepare?(context: BrowserContext): Promise<unknown>;
}

const SITE = 'https://music.apple.com/';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const newKey = () => randomBytes(24).toString('base64url');

/** Only the requests Musinder makes. A paired phone can't use the Apple account for anything else. */
export function allowed(method: string, path: string): boolean {
  const [name = '', query = ''] = path.split('?', 2);
  if (name.includes('..') || new URL(path, SITE).pathname !== name) return false;
  if (method === 'GET')
    return /^\/v1\/me\/(library\/(songs|playlists)|library\/playlists\/[\w.-]+\/tracks|storefront)$/.test(name) ||
      /^\/v1\/catalog\/[a-z]{2}\/songs\/\w+$/.test(name);
  if (method === 'POST') return /^\/v1\/me\/library\/playlists(\/[\w.-]+\/tracks)?$/.test(path);
  if (method === 'DELETE')
    return (
      /^\/v1\/me\/library\/songs\/[\w.-]+$/.test(path) ||
      // Without the song's id this request could mean the whole playlist, so the id is required.
      (/^\/v1\/me\/library\/playlists\/[\w.-]+\/tracks$/.test(name) && /^ids\[library-songs\]=[\w.-]+&mode=all$/.test(query))
    );
  return false;
}

/** This computer's addresses on the local network, the one used for internet access first. */
async function addresses(): Promise<string[]> {
  const all = Object.values(networkInterfaces()).flatMap((n) => n ?? []).filter((n) => n.family === 'IPv4' && !n.internal);
  const main = await new Promise<string>((resolve) => {
    const s = createSocket('udp4');
    s.on('error', () => resolve(''));
    // Connecting a UDP socket sends nothing. It only picks the route.
    s.connect(53, '192.0.2.1', () => {
      resolve(s.address().address);
      s.close();
    });
  });
  return [...new Set([main, ...all.map((n) => n.address)])].filter((a) => a && a !== '0.0.0.0');
}

const listen = (s: Server, port: number, host: string) =>
  new Promise<void>((resolve, reject) => s.once('error', reject).listen(port, host, () => resolve()));

export async function start(o: Options) {
  mkdirSync(o.home, { recursive: true });
  const files = new Map<string, Buffer>();
  for (const f of readdirSync(o.dist, { recursive: true, withFileTypes: true }))
    if (f.isFile()) {
      const full = join(f.parentPath, f.name);
      files.set(full.slice(o.dist.length).replaceAll('\\', '/').replace(/^\/?/, '/'), readFileSync(full));
    }

  const settingsFile = join(o.home, 'settings.json');
  let settings = { phone: false, phoneKey: newKey() };
  try {
    settings = { ...settings, ...JSON.parse(readFileSync(settingsFile, 'utf8')) };
  } catch {
    // First start.
  }
  const save = () => writeFileSync(settingsFile, JSON.stringify(settings));
  const pcKey = newKey();

  let context: BrowserContext | undefined;
  let ui: Page | undefined;
  let apple: Page | undefined;
  let phone: Server | null = null;

  // ---- Apple Music page

  let opening: Promise<Page> | null = null;
  // Shared while it opens, so requests that arrive together don't each open a tab.
  const applePage = () => (apple && !apple.isClosed() ? Promise.resolve(apple) : (opening ??= openApple().finally(() => (opening = null))));
  async function openApple(): Promise<Page> {
    if (!context) throw new Error('Musinder is still starting. Try again in a moment.');
    const page = await context.newPage();
    void page.goto(SITE, { waitUntil: 'commit' }).catch(() => {});
    if (ui && !ui.isClosed()) await ui.bringToFront();
    return (apple = page);
  }
  const run = async <T>(fn: (...a: never[]) => unknown, ...args: unknown[]): Promise<T> => {
    const page = await applePage();
    const late = sleep(60_000).then(() => Promise.reject(new Error('Apple Music did not answer.')));
    return Promise.race([page.evaluate(`(${fn})(...${JSON.stringify(args)})`) as Promise<T>, late]);
  };

  async function signIn(): Promise<SignIn> {
    let out = 0;
    for (let i = 0; i < 80; i++) {
      const s = await run<SignIn>(pageSignIn).catch((): SignIn => 'loading');
      if (s === 'in') return s;
      // The page reports "out" for a moment while it restores a session.
      if (s === 'out' && ++out >= 10) return s;
      await sleep(250);
    }
    // Most likely it started without internet. Load it again for the next try.
    void apple?.reload({ waitUntil: 'commit' }).catch(() => {});
    return 'loading';
  }

  let watching = false;
  async function askSignIn() {
    const page = await applePage();
    await page.bringToFront();
    if (watching) return;
    watching = true;
    void (async () => {
      while (!page.isClosed()) {
        if ((await run<SignIn>(pageSignIn).catch(() => 'loading')) === 'in') {
          await ui?.bringToFront();
          break;
        }
        await sleep(500);
      }
    })()
      .catch(() => {})
      .finally(() => (watching = false));
  }

  async function request(path: string, method: string, body: string | null) {
    try {
      return await run(pageRequest, path, method, body);
    } catch (e) {
      // The tab was closed or reloaded. Repeating a POST could make a second playlist, so leave those.
      if (method === 'POST' || (await signIn()) !== 'in') throw e;
      return run(pageRequest, path, method, body);
    }
  }

  // ---- Windows

  async function show() {
    if (!context) return;
    if (!ui || ui.isClosed()) {
      ui = await context.newPage();
      await ui.goto(`http://127.0.0.1:${o.port}/#k=${pcKey}`);
    }
    await ui.bringToFront();
    if (o.headless) return;
    // Windows only raises a window that changes state.
    const cdp = await context.newCDPSession(ui);
    const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget');
    const windowState = bounds.windowState === 'maximized' ? 'maximized' : 'normal';
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState } });
    await cdp.detach();
  }

  // ---- Server

  async function setPhone(on: boolean) {
    if (on && !phone) {
      const s = createServer((q, r) => void handle(q, r, true));
      await listen(s, o.port + 1, o.phoneHost ?? '0.0.0.0');
      phone = s;
    } else if (!on) {
      phone?.close();
      phone?.closeAllConnections();
      phone = null;
      // Phones that were paired have to scan again.
      settings.phoneKey = newKey();
    }
    settings.phone = on;
    save();
  }
  const phoneState = async () => {
    const links = (await addresses()).map((a) => `http://${a}:${o.port + 1}/#k=${settings.phoneKey}`);
    return phone ? { on: true, links } : { on: false, links: [] };
  };

  async function api(name: string, method: string, body: any, fromPhone: boolean): Promise<unknown> { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (method === 'GET' && name === 'status') return signIn();
    if (method === 'POST' && name === 'sign-in') return askSignIn().then(() => true);
    if (method === 'POST' && name === 'apple') {
      const { path, method: m = 'GET', body: b } = body ?? {};
      if (typeof path !== 'string' || !allowed(m, path)) return undefined;
      return request(path, m, b === undefined || b === null ? null : JSON.stringify(b));
    }
    if (name === 'phone' && !fromPhone) {
      if (method === 'POST') await setPhone(body?.on === true);
      return phoneState();
    }
    return undefined;
  }

  async function handle(req: IncomingMessage, res: ServerResponse, fromPhone: boolean) {
    const reply = (status: number, type: string, data: string | Buffer) =>
      res
        .writeHead(status, {
          'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
        })
        .end(data);
    const json = (status: number, data: unknown) => reply(status, 'application/json', JSON.stringify(data));
    try {
      const path = (req.url ?? '/').split('?')[0]!;
      if (!path.startsWith('/api/')) {
        const name = path === '/' ? '/index.html' : path;
        const file = req.method === 'GET' ? files.get(name) : undefined;
        return file ? reply(200, TYPES[extname(name)] ?? 'application/octet-stream', file) : reply(404, 'text/plain', 'Not found');
      }
      // Starting Musinder twice brings the first window forward. The header keeps websites from doing it.
      if (path === '/api/show' && !fromPhone && req.headers['x-musinder']) {
        await show();
        return json(200, { musinder: true });
      }
      const given = Buffer.from(String(req.headers['x-musinder-key'] ?? ''));
      const key = Buffer.from(fromPhone ? settings.phoneKey : pcKey);
      if (given.length !== key.length || !timingSafeEqual(given, key)) return json(403, { error: 'Not paired' });
      let text = '';
      for await (const part of req) if ((text += part).length > 1e6) return json(413, { error: 'Too large' });
      const out = await api(path.slice(5), req.method ?? '', text ? JSON.parse(text) : null, fromPhone);
      return out === undefined ? json(404, { error: 'Musinder does not do that.' }) : json(200, out);
    } catch (e) {
      if (!res.headersSent) json(500, { error: (e as Error).message.split('\n')[0] });
    }
  }

  const local = createServer((q, r) => void handle(q, r, false));
  // Taken before the browser opens, so a second start finds the first one.
  await listen(local, o.port, '127.0.0.1');
  let finish!: () => void;
  const closed = new Promise<void>((r) => (finish = r));
  const stop = async () => {
    for (const s of [local, phone]) {
      s?.close();
      s?.closeAllConnections();
    }
    await context?.close().catch(() => {});
    finish();
  };
  try {
    save();
    context = await chromium.launchPersistentContext(join(o.home, 'profile'), {
      channel: o.channel ?? (process.platform === 'win32' ? 'msedge' : 'chrome'),
      headless: o.headless ?? false,
      viewport: null,
      chromiumSandbox: true,
      ignoreDefaultArgs: ['--enable-automation'],
    });
    context.on('close', () => void stop());
    context.on('page', (p) => p.on('close', () => context!.pages().length === 0 && void stop()));
    for (const p of context.pages()) p.on('close', () => context!.pages().length === 0 && void stop());
    await o.prepare?.(context);
    ui = context.pages()[0] ?? (await context.newPage());
    await ui.goto(`http://127.0.0.1:${o.port}/#k=${pcKey}`);
    await applePage();
    // A phone that can't connect shouldn't keep the PC side from opening.
    if (settings.phone) await setPhone(true).catch(() => {});
  } catch (e) {
    await stop();
    throw e;
  }
  return { ui, context, stop, closed, phoneState };
}
