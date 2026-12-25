import type { Provider } from '../core/types';
import { createApple, type AppleReply } from './apple';
import { sleep } from './http';

/**
 * Apple Music without a developer account, for the browser extension only.
 *
 * Apple's web player can remove songs, and its page offers MusicKit's `api.music()` for making requests.
 * Musinder asks the signed-in page to make each request and gets back only the answer. The page signs the
 * requests itself, so sign-in tokens never reach Musinder.
 */

declare const chrome: any; // eslint-disable-line @typescript-eslint/no-explicit-any

const SITE = 'https://music.apple.com/*';
export const isExtension = import.meta.env.MODE === 'extension';

type SignIn = 'in' | 'out' | 'loading';

// These two run inside Apple's page, so they can't use anything defined outside themselves.
function pageSignIn(): SignIn {
  try {
    const music = (window as any).MusicKit?.getInstance?.(); // eslint-disable-line @typescript-eslint/no-explicit-any
    return !music?.api ? 'loading' : music.isAuthorized ? 'in' : 'out';
  } catch {
    return 'loading';
  }
}
async function pageRequest(path: string, method: string, body: string | null): Promise<AppleReply> {
  const fetchOptions: RequestInit = { method };
  if (body) {
    fetchOptions.body = body;
    fetchOptions.headers = { 'Content-Type': 'application/json' };
  }
  try {
    const music = (window as any).MusicKit.getInstance(); // eslint-disable-line @typescript-eslint/no-explicit-any
    // Apple's page reads the method and body from the options themselves; documented MusicKit reads
    // `fetchOptions`. Each ignores the other's, and a DELETE that loses its method becomes a read.
    const r = await music.api.music(path, {}, { ...fetchOptions, fetchOptions });
    // Apple's page puts the status on the reply itself and does not throw for refusals; documented MusicKit
    // nests it under `response`. With neither, report a failure: never claim an unconfirmed removal worked.
    return { status: r.status ?? r.response?.status ?? 0, data: r.data ?? null };
  } catch (e) {
    // MusicKit attaches the failed response as `data`.
    return { status: (e as { data?: { status?: number } })?.data?.status ?? 0, data: null };
  }
}

async function inPage<T>(tabId: number, func: (...a: never[]) => T | Promise<T>, args: unknown[] = []): Promise<T> {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args });
  return r.result as T;
}

let tabId: number | null = null;

/** Find or open Apple Music, and wait until it knows whether someone is signed in. */
async function openPlayer(): Promise<SignIn> {
  const [existing] = await chrome.tabs.query({ url: SITE });
  const tab = existing ?? (await chrome.tabs.create({ url: 'https://music.apple.com/', active: false }));
  if (existing?.discarded) await chrome.tabs.reload(existing.id);
  tabId = tab.id;
  let out = 0;
  for (let i = 0; i < 80; i++) {
    const s = await inPage(tab.id, pageSignIn).catch((): SignIn => 'loading');
    if (s === 'in') return s;
    // The page reports "out" for a moment while it restores a session.
    if (s === 'out' && ++out >= 10) return s;
    await sleep(250);
  }
  return 'loading';
}

async function request(path: string, method = 'GET', body?: unknown): Promise<AppleReply> {
  const run = () => inPage(tabId!, pageRequest, [path, method, body ? JSON.stringify(body) : null]);
  try {
    return await run();
  } catch {
    // The tab was closed or reloaded. Repeating a POST could make a second playlist, so leave those.
    if (method === 'POST' || (await openPlayer()) !== 'in')
      throw new Error('Lost touch with the Apple Music tab. Keep it open and try again.');
    return run();
  }
}

export async function connectAppleWeb(silent = false): Promise<Provider | null> {
  const s = await openPlayer();
  if (s !== 'in') {
    if (silent) return null;
    await chrome.tabs.update(tabId, { active: true });
    throw new Error(
      s === 'out'
        ? 'Sign in on the Apple Music tab, then come back here and connect again.'
        : "The Apple Music tab didn't finish loading. Check it, then connect again.",
    );
  }
  // Disconnecting only forgets the choice here. It must not sign the user out of Apple Music.
  return createApple(request, () => {}, true);
}
