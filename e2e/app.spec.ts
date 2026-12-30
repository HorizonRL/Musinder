import { expect, test, type Page } from '@playwright/test';
import { fakeApple, fakeSpotify } from './fakes';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' });
const title = (page: Page) => page.getByTestId('card').getByRole('heading');

async function demo(page: Page) {
  await page.goto('/');
  await button(page, 'Try it with demo songs').click();
}
async function drag(page: Page, dx: number) {
  const b = (await page.getByTestId('card').boundingBox())!;
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.waitForTimeout(60);
  await page.mouse.up();
}
async function spotify(page: Page) {
  const s = await fakeSpotify(page);
  await page.goto('/');
  await button(page, 'Connect Spotify').click();
  await page.getByLabel('Client ID').fill('0123456789abcdef0123456789abcdef');
  await button(page, 'Save and connect').click();
  await expect(button(page, /My mix/)).toBeVisible();
  return s;
}

test('drag left cuts, drag right keeps, a short drag does nothing', async ({ page }) => {
  await demo(page);
  await button(page, /Gym, supposedly/).click();
  const first = await title(page).textContent();
  await drag(page, 40);
  await expect(title(page)).toHaveText(first!);
  await drag(page, -170);
  await expect(title(page)).not.toHaveText(first!);
  await expect(button(page, 'Review 1 cut')).toBeEnabled();
  await drag(page, 170);
  await expect(button(page, 'Review 1 cut')).toBeEnabled();
  await button(page, 'Undo last swipe').click();
  await button(page, 'Undo last swipe').click();
  await expect(title(page)).toHaveText(first!);
  await expect(button(page, /^Review/)).toHaveCount(0);
});

test('a real touch swipe works', async ({ page, isMobile }) => {
  test.skip(!isMobile);
  await demo(page);
  await button(page, /Gym, supposedly/).click();
  const first = await title(page).textContent();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, x?: number) =>
    cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y: 350 }] });
  await touch('touchStart', 250);
  for (let x = 230; x >= 70; x -= 20) await touch('touchMove', x);
  await touch('touchEnd');
  await expect(title(page)).not.toHaveText(first!);
  await expect(button(page, 'Review 1 cut')).toBeEnabled();
});

test('keyboard, saved place, rescue, remove and put back', async ({ page }) => {
  await demo(page);
  await button(page, 'Artists').click();
  await button(page, /Marlow Tide/).click();
  await expect(page.getByText('4 left')).toBeVisible();
  for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowRight']) await page.keyboard.press(k);
  await expect(page.getByText('1 left')).toBeVisible();

  // A reload stays in the list, and the list itself says how far it is.
  await page.reload();
  await expect(page.getByText('1 left')).toBeVisible();
  await button(page, 'Back to the list').click();
  await button(page, 'Artists').click();
  await button(page, 'Marlow Tide 4 songs, 1 left').click();
  await expect(page.getByText('1 left')).toBeVisible();

  await button(page, 'Review 2 cuts').click();
  await button(page, /^Keep /).first().click();
  await button(page, 'Remove 1 song').click();
  await expect(page.getByRole('heading', { name: '1 song removed from your Library.' })).toBeVisible();
  await button(page, 'Put them back').click();
  await expect(page.getByText('2 left')).toBeVisible();
});

test('a link opens the demo directly, and leaving it shows the first screen', async ({ page }) => {
  await page.goto('/?demo');
  await button(page, 'Exit demo').click();
  await expect(button(page, 'Connect Spotify')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Connect Spotify')).toBeVisible();
});

test('the browser back button moves between screens', async ({ page }) => {
  await demo(page);
  await button(page, 'Albums').click();
  await button(page, /Side C/).click();
  await expect(title(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'What are we cleaning up?' })).toBeVisible();
});

test('nothing overflows sideways', async ({ page }) => {
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto('/');
  expect(await fits()).toBe(true);
  await button(page, 'Try it with demo songs').click();
  expect(await fits()).toBe(true);
  await button(page, 'Everything').click();
  await button(page, /Go through all/).click();
  const card = (await page.getByTestId('card').boundingBox())!;
  const controls = (await button(page, 'Keep').boundingBox())!;
  expect(card.y + card.height).toBeLessThanOrEqual(controls.y);
  expect(controls.y + controls.height).toBeLessThanOrEqual(page.viewportSize()!.height);
});

test('Spotify: sign in, clean a playlist, put songs back in place', async ({ page }) => {
  const s = await spotify(page);
  await expect(button(page, /Their mix/)).toBeDisabled();
  await button(page, /My mix/).click();
  await expect(page.getByText('4 left')).toBeVisible(); // Song 0 is in there twice.
  await button(page, 'Cut from this playlist').click();
  await button(page, 'Review 1 cut').click();
  await button(page, 'Remove 1 song').click();
  await expect(page.getByRole('heading', { name: /1 song removed/ })).toBeVisible();
  expect(s.list).toEqual([1, 2, 3].map((n) => `spotify:track:${n}`));
  expect(s.liked).toHaveLength(120);
  await button(page, 'Put them back').click();
  await expect(page.getByText('4 left')).toBeVisible();
  expect(s.list).toEqual([0, 1, 2, 0, 3].map((n) => `spotify:track:${n}`));
  expect(s.problems).toEqual([]);
});

test('Spotify: cut over 40 songs from the whole library, with an expired token', async ({ page }) => {
  const s = await spotify(page);
  s.token = 'expired-elsewhere';
  await button(page, 'Everything').click();
  await button(page, /^Go through all 120 songs/).click();
  await expect(page.getByTestId('card')).toBeVisible();
  for (let i = 0; i < 45; i++) await page.keyboard.press('ArrowLeft');
  await button(page, 'Review 45 cuts').click();
  await button(page, 'Remove 45 songs').click();
  await expect(page.getByRole('heading', { name: /45 songs removed/ })).toBeVisible();
  expect(s.liked).toHaveLength(75);
  expect(s.refreshes).toBe(1);
  expect(s.problems).toEqual([]);
});

test('Spotify: a failure partway keeps the rest marked for another try', async ({ page }) => {
  const s = await spotify(page);
  await button(page, 'Everything').click();
  await button(page, /^Go through all 120 songs/).click();
  await expect(page.getByTestId('card')).toBeVisible();
  for (let i = 0; i < 45; i++) await page.keyboard.press('ArrowLeft');
  let calls = 0;
  await page.route('https://api.spotify.com/v1/me/library?*', (r) =>
    r.request().method() === 'DELETE' && ++calls === 2
      ? r.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*' }, body: '{}' })
      : r.fallback(),
  );
  await button(page, 'Review 45 cuts').click();
  await button(page, 'Remove 45 songs').click();
  await expect(page.getByText(/5 songs couldn't be removed/)).toBeVisible();
  expect(s.liked).toHaveLength(80);
  await button(page, 'Try the rest again').click();
  await expect(page.getByRole('heading', { name: /5 songs removed/ })).toBeVisible();
  expect(s.liked).toHaveLength(75);
});

test('Apple Music: when deletion is refused, the cuts go into a playlist', async ({ page }) => {
  const s = await fakeApple(page);
  await page.goto('/');
  await button(page, 'Connect Apple Music').click();
  await page.getByLabel('Developer token').fill('aaa.bbb.ccc');
  await button(page, 'Save and connect').click();
  await button(page, 'Albums').click();
  await button(page, /Record/).click();
  await expect(page.getByTestId('card')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await button(page, 'Review 1 cut').click();
  await button(page, 'Remove 1 song').click();
  await expect(page.getByRole('heading', { name: "Apple didn't allow the removal." })).toBeVisible();
  await button(page, 'Make the playlist').click();
  await expect(page.getByRole('heading', { name: /Musinder: to delete/ })).toBeVisible();
  expect(s.created[0]!.relationships.tracks.data).toEqual([{ id: 'i.1', type: 'library-songs' }]);
});

test('cut everything by one artist, undo it in one step', async ({ page }) => {
  await demo(page);
  await button(page, 'Everything').click();
  await button(page, /^Go through all/).click();
  const n = parseInt((await page.getByText(/^\d+ left by/).textContent())!);
  expect(n).toBeGreaterThan(1);
  await button(page, 'Cut all').click();
  await expect(button(page, `Review ${n} cuts`)).toBeEnabled();
  await button(page, 'Undo last swipe').click();
  await expect(button(page, /^Review/)).toHaveCount(0);
});

test('an unfinished list is offered again until its cuts are removed', async ({ page }) => {
  await demo(page);
  await button(page, 'Albums').click();
  await button(page, /Side C/).click();
  await expect(page.getByTestId('card')).toBeVisible();
  for (const k of ['ArrowLeft', 'ArrowRight', 'ArrowRight']) await page.keyboard.press(k);
  await expect(page.getByText("That's every song.")).toBeVisible();
  await button(page, 'Back to the list').click();
  await button(page, /Side C 1 song waiting to be removed/).click();
  await button(page, 'Review 1 cut').click();
  await button(page, 'Remove 1 song').click();
  await button(page, 'Clean up something else').click();
  await expect(page.getByRole('heading', { name: 'What are we cleaning up?' })).toBeVisible();
  await expect(page.getByText('Pick up where you left off')).toBeHidden();
});

test('repeats come up side by side, and the chosen order is remembered', async ({ page }) => {
  await demo(page);
  await page.getByLabel('Order').selectOption('oldest');
  await page.reload();
  await expect(page.getByLabel('Order')).toHaveValue('oldest');
  await button(page, 'Everything').click();
  await button(page, /Possible repeats/).click();
  await expect(page.getByTestId('card').getByText('Copy 1 of 2')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('card').getByText('Copy 2 of 2')).toBeVisible();
});

test('key presses with no gap between them each decide their own song', async ({ page }) => {
  await demo(page);
  await button(page, 'Albums').click();
  await button(page, /^Pick Your Own/).click();
  await expect(page.getByTestId('card')).toBeVisible();
  await page.evaluate(() => {
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
  const verdicts = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('musinder.deck.demo.demo.album.Pick Your Own') ?? '[]').map((d: string[]) => d[1]));
  await expect.poll(verdicts).toEqual(['keep', 'remove', 'keep']);
});

test('after removing some, the list carries on, and going back keeps the tab and search', async ({ page }) => {
  await demo(page);
  await button(page, 'Albums').click();
  await page.getByLabel('Search this list').fill('paper');
  await button(page, /^Paper Weather/).click();
  await expect(page.getByTestId('card')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await button(page, 'Review 1 cut').click();
  await button(page, 'Remove 1 song').click();
  await button(page, 'Keep swiping, 3 left').click();
  await expect(page.getByText('3 left')).toBeVisible();
  await button(page, 'Back to the list').click();
  await expect(button(page, 'Albums')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Search this list')).toHaveValue('paper');
  await expect(button(page, /^Paper Weather/)).toBeVisible();
});

const open = async (page: Page, name: RegExp) => {
  await button(page, name).first().click();
  await expect(page.getByTestId('card')).toBeVisible();
};

test('a wrong last swipe can be undone, and starting over asks first', async ({ page }) => {
  await demo(page);
  await button(page, 'Albums').click();
  await open(page, /^Side C/);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await button(page, 'Undo last swipe').click();
  await expect(page.getByText('1 left')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await button(page, 'Start over').click();
  await button(page, "Don't forget").click();
  await expect(button(page, 'Review 3 cuts').first()).toBeVisible();
  await page.keyboard.press('Control+z');
  await expect(page.getByText('1 left')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await button(page, 'Start over').click();
  await button(page, 'Forget and start over').click();
  await expect(page.getByText('3 left')).toBeVisible();
});

test('a song kept in review can be cut again', async ({ page }) => {
  await demo(page);
  await open(page, /Gym/);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await button(page, 'Review 2 cuts').click();
  await button(page, /^Keep /).first().click();
  await expect(button(page, 'Remove 1 song')).toBeVisible();
  await button(page, /^Cut again/).click();
  await expect(button(page, 'Remove 2 songs')).toBeVisible();
});

test('going back never returns to a screen already left', async ({ page }) => {
  await demo(page);
  const start = await page.evaluate(() => history.length);
  for (let i = 0; i < 3; i++) {
    await open(page, /Gym/);
    await button(page, 'Back to the list').click();
    await expect(page.getByRole('heading', { name: 'What are we cleaning up?' })).toBeVisible();
  }
  expect(await page.evaluate(() => history.length)).toBe(start + 1);
  expect(new URL(page.url()).hash).not.toBe('#/swipe');
});

test('a removal can be stopped, and leaving is held off until it ends', async ({ page }) => {
  const s = await spotify(page);
  await button(page, 'Everything').click();
  await open(page, /^Go through all 120/);
  for (let i = 0; i < 90; i++) await page.keyboard.press('ArrowLeft');
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('https://api.spotify.com/v1/me/library?*', async (r) => {
    if (r.request().method() === 'DELETE') await held;
    return r.fallback();
  });
  await button(page, 'Review 90 cuts').click();
  await button(page, 'Remove 90 songs').click();
  await expect(page.getByRole('heading', { name: 'Removing 0 of 90 songs' })).toBeVisible();
  await page.evaluate(() => history.back());
  await page.waitForTimeout(200);
  await expect(page.getByRole('heading', { name: /^Removing/ })).toBeVisible();
  await button(page, 'Stop').click();
  release();
  await expect(page.getByText(/You stopped before the last 50 songs/)).toBeVisible();
  expect(s.liked).toHaveLength(80);
  await button(page, 'Remove the rest').click();
  await expect(page.getByRole('heading', { name: /^50 songs removed/ })).toBeVisible();
  expect(s.liked).toHaveLength(30);
});

test('no connection is explained, and trying again works', async ({ page }) => {
  await spotify(page);
  const lists = 'https://api.spotify.com/v1/playlists/**';
  await page.route(lists, (r) => r.abort('internetdisconnected'));
  await button(page, /My mix/).click();
  await expect(page.getByRole('alert')).toContainText('Check your internet connection');
  await page.unroute(lists);
  await open(page, /My mix/);
});

test('swipes in a list can be forgotten and brought back, and removed songs are listed', async ({ page }) => {
  await demo(page);
  await open(page, /Gym/);
  const first = (await title(page).textContent())!;
  await page.keyboard.press('ArrowLeft');
  await button(page, 'Back to the list').click();
  await button(page, /^Forget swipes in Gym/).click();
  await expect(page.getByText('Pick up where you left off')).toBeHidden();
  await button(page, 'Undo').click();
  await button(page, /^Gym, supposedly 10 left/).click();
  await button(page, 'Review 1 cut').click();
  await button(page, 'Remove 1 song').click();
  await button(page, 'Clean up something else').click();
  await button(page, 'Removed').click();
  await expect(page.getByRole('dialog').getByText(first)).toBeVisible();
});
