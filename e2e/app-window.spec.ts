import { devices, expect, test, type Page } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { start } from '../desktop/app';
import { PLAYER } from './fakes';

// Runs the real desktop app without a visible window, next to a stand-in for music.apple.com.
async function open(signedIn: boolean) {
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  let ready = signedIn;
  const app = await start({
    home: mkdtempSync(join(tmpdir(), 'musinder-')),
    dist: resolve('dist-app'),
    port,
    headless: true,
    channel: process.env.PW_CHANNEL,
    phoneHost: '127.0.0.1',
    prepare: (c) =>
      c.route('https://music.apple.com/**', (r) =>
        r.fulfill({ contentType: 'text/html', body: PLAYER.replace('SIGNED_IN', String(ready)) }),
      ),
  });
  const apple = () => app.context.pages().find((p) => p.url().startsWith('https://music.apple.com'))!;
  type State = { list: string[]; library: string[] };
  return {
    app,
    port,
    apple,
    ui: app.ui,
    signIn: () => (ready = true),
    state: () => apple().evaluate(() => (window as unknown as { state(): State }).state()),
  };
}
async function cutFirst(page: Page) {
  await page.getByRole('button', { name: /^Mix/ }).first().click();
  await expect(page.getByTestId('card')).toBeVisible();
  await page.getByRole('button', { name: /^Cut/ }).first().click();
  await page.getByRole('button', { name: 'Review 1 cut' }).click();
  await page.getByRole('button', { name: 'Remove 1 song' }).click();
  await expect(page.getByRole('heading', { name: /1 song removed from “Mix”/ })).toBeVisible();
}

test('app: opens straight into the playlists, and survives the Apple Music tab being closed', async () => {
  const { app, ui, state, apple } = await open(true);
  await expect(ui.getByRole('button', { name: /^Mix/ })).toBeVisible();
  await apple().close();
  await cutFirst(ui);
  expect(await state()).toEqual({ list: ['i.2', 'i.3'], library: ['i.1', 'i.2', 'i.3', 'i.4'] });
  // It was in there twice, so it goes back twice.
  await ui.getByRole('button', { name: 'Put them back' }).click();
  await expect(ui.getByText('3 left', { exact: true })).toBeVisible();
  expect((await state()).list).toEqual(['i.2', 'i.3', 'i.1', 'i.1']);
  await app.stop();
});

test('app: the first start waits for sign-in, then carries on by itself', async () => {
  const { app, ui, signIn, apple } = await open(false);
  await ui.getByRole('button', { name: 'Continue with Apple Music' }).click();
  await expect(ui.getByText(/Sign in on the Apple Music tab/)).toBeVisible();
  signIn();
  await apple().reload();
  await expect(ui.getByRole('button', { name: /^Mix/ })).toBeVisible({ timeout: 10_000 });
  await app.stop();
});

test('app: a phone needs the code, can clean up, and loses access when it is turned off', async ({ playwright }) => {
  const { app, ui, state, port } = await open(true);
  await ui.getByRole('button', { name: 'Use phone' }).click();
  await ui.getByRole('button', { name: 'Turn on phone access' }).click();
  await expect(ui.getByRole('img', { name: /QR code/ })).toBeVisible();
  const site = `http://localhost:${port + 1}/`;
  const key = (await app.phoneState()).links[0]!.split('#k=')[1]!;

  const browser = await playwright.chromium.launch({ channel: process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome') });
  const stranger = await browser.newPage();
  await stranger.goto(site);
  await expect(stranger.getByText(/This phone is not paired/)).toBeVisible();

  const phone = await (await browser.newContext(devices['Pixel 7'])).newPage();
  await phone.goto(`${site}#k=${key}`);
  await expect(phone.getByRole('button', { name: /^Mix/ })).toBeVisible();
  expect(phone.url()).not.toContain(key);
  await expect(phone.getByRole('button', { name: 'Use phone' })).toHaveCount(0);
  await cutFirst(phone);
  expect((await state()).list).toEqual(['i.2', 'i.3']);

  const call = (name: string, body: unknown) =>
    phone.evaluate(
      ([name, body, key]) =>
        fetch(`/api/${name}`, { method: 'POST', headers: { 'X-Musinder-Key': key! }, body }).then((r) => r.status),
      [name, JSON.stringify(body), key] as const,
    );
  expect(await call('phone', { on: true })).toBe(404);
  expect(await call('apple', { path: '/v1/me/library/playlists/p.mix', method: 'DELETE' })).toBe(404);

  await ui.getByRole('button', { name: 'Turn off phone access' }).click();
  await expect(ui.getByRole('button', { name: 'Turn on phone access' })).toBeVisible();
  await phone.reload().catch(() => {});
  await ui.getByRole('button', { name: 'Turn on phone access' }).click();
  await expect(ui.getByRole('img', { name: /QR code/ })).toBeVisible();
  await phone.goto(site);
  await expect(phone.getByText(/This phone is not paired/)).toBeVisible();
  await browser.close();
  await app.stop();
});
