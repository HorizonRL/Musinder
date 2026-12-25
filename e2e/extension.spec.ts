import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Loads the real extension next to a stand-in for music.apple.com that behaves like its MusicKit.
const PLAYER = `<!doctype html><title>Apple Music</title><script>
  const songs = [1,2,3,4].map(n => ({ id: 'i.'+n, attributes: { name: 'Tune '+n, artistName: 'Someone', albumName: 'Record', durationInMillis: 1 } }));
  let list = ['i.1','i.2','i.1','i.3'], library = songs.map(s => s.id);
  window.calls = []; window.state = () => ({ list, library });
  // As seen on the real site: the method comes straight from the options (fetchOptions is ignored), status sits on the reply, and refusals resolve instead of throwing.
  const fail = status => ({ status, data: { errors: [{ status: String(status) }] }, errors: [{ status: String(status) }] });
  const ok = (data, status = 200) => ({ status, data });
  const rows = ids => ok({ data: ids.map(id => songs.find(s => s.id === id)), meta: { total: ids.length } });
  const music = { isAuthorized: SIGNED_IN, api: { async music(path, q, { method = 'GET' } = {}) {
    calls.push(method + ' ' + path);
    if (method === 'DELETE') {
      if (window.refuse) return fail(window.refuse);
      const m = path.match(/^\\/v1\\/me\\/library\\/songs\\/(i\\.\\d)$/);
      if (m) { library = library.filter(x => x !== m[1]); list = list.filter(x => x !== m[1]); return ok(undefined, 204); }
      const p = path.match(/^\\/v1\\/me\\/library\\/playlists\\/p\\.mix\\/tracks\\?ids\\[library-songs\\]=(i\\.\\d)&mode=all$/);
      if (p) { list = list.filter(x => x !== p[1]); return ok(undefined, 204); }
      return fail(500);
    }
    if (path.startsWith('/v1/me/library/playlists/p.mix/tracks')) return rows(list);
    if (path.startsWith('/v1/me/library/playlists')) return ok({ data: [{ id: 'p.mix', attributes: { name: 'Mix', canEdit: true } }], meta: { total: 1 } });
    if (path.startsWith('/v1/me/library/songs')) return rows(library);
    return fail(404);
  } } };
  setTimeout(() => { window.MusicKit = { getInstance: () => music }; }, 300);
</script>`;

async function start(signedIn: boolean) {
  const dir = resolve('dist-extension');
  const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'musinder-')), {
    channel: process.env.PW_EXT_CHANNEL ?? 'msedge',
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  });
  let ready = signedIn;
  await context.route('https://music.apple.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: PLAYER.replace('SIGNED_IN', String(ready)) }),
  );
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 8000 }));
  // Requests from a tab the extension opens itself can't be intercepted, so open the stand-in first.
  const openPlayer = async () => void (await (await context.newPage()).goto('https://music.apple.com/'));
  await openPlayer();
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(worker.url()).host}/index.html`);
  return { context, page, openPlayer, signIn: () => (ready = true) };
}
const player = (c: BrowserContext) => c.pages().find((p) => p.url().startsWith('https://music.apple.com'))!;
type State = { list: string[]; library: string[] };
const state = (c: BrowserContext) => player(c).evaluate(() => (window as unknown as { state(): State }).state());

test('extension: cut from a playlist, then from the library', async () => {
  const { context, page } = await start(true);
  await expect(page.getByRole('button', { name: 'Connect Spotify' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Connect Apple Music' }).click();
  await page.getByRole('button', { name: /^Mix/ }).click();
  await expect(page.getByTestId('card')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Review 1 cut' }).click();
  await page.getByRole('button', { name: 'Remove 1 song' }).click();
  await expect(page.getByRole('heading', { name: /1 song removed from “Mix”/ })).toBeVisible();
  expect(await state(context)).toEqual({ list: ['i.2', 'i.3'], library: ['i.1', 'i.2', 'i.3', 'i.4'] });

  await page.getByRole('button', { name: 'Clean up something else' }).click();
  await page.getByRole('button', { name: 'Everything' }).click();
  await page.getByRole('button', { name: /^Go through all 4/ }).click();
  await expect(page.getByTestId('card')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Review 1 cut' }).click();
  await expect(page.getByText(/every playlist they are in/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove 1 song' }).click();
  await expect(page.getByRole('heading', { name: /1 song removed from your Library/ })).toBeVisible();
  expect((await state(context)).library).toEqual(['i.1', 'i.3', 'i.4']);
  await context.close();
});

test('extension: never reports a refused removal as done', async () => {
  const { context, page } = await start(true);
  await page.getByRole('button', { name: 'Connect Apple Music' }).click();
  await page.getByRole('button', { name: /^Mix/ }).click();
  await expect(page.getByTestId('card')).toBeVisible();
  await player(context).evaluate(() => void ((window as unknown as { refuse: number }).refuse = 400));
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: 'Review 1 cut' }).click();
  await page.getByRole('button', { name: 'Remove 1 song' }).click();
  await expect(page.getByText(/Apple Music had a problem \(400\)/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /1 song removed/ })).toHaveCount(0);
  expect((await state(context)).list).toHaveLength(4);
  await context.close();
});

test('extension: asks for sign-in, and recovers if the Apple Music tab is closed', async () => {
  const { context, page, openPlayer, signIn } = await start(false);
  await page.getByRole('button', { name: 'Connect Apple Music' }).click();
  await expect(page.getByText(/Sign in on the Apple Music tab/)).toBeVisible();
  signIn();
  await player(context).reload();
  await page.getByRole('button', { name: 'Connect Apple Music' }).click();
  await expect(page.getByRole('button', { name: /^Mix/ })).toBeVisible();
  await player(context).close();
  await openPlayer();
  await page.getByRole('button', { name: /^Mix/ }).click();
  await expect(page.getByText('3 left', { exact: true })).toBeVisible();
  await context.close();
});
