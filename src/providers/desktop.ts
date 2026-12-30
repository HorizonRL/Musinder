import type { Provider } from '../core/types';
import { createApple, type AppleReply } from './apple';
import type { SignIn } from './applePage';
import { sleep } from './http';

/** The page side of the desktop app (see desktop/app.ts). Paired phones open these same pages. */
export const isDesktop = import.meta.env.MODE === 'desktop';
export const onPhone = isDesktop && location.hostname !== '127.0.0.1';

const KEY = 'musinder.key';
const given = isDesktop && /^#k=([\w-]+)$/.exec(location.hash)?.[1];
if (given) {
  localStorage.setItem(KEY, given);
  history.replaceState(null, '', location.pathname);
}

export async function api<T>(name: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${name}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Musinder-Key': localStorage.getItem(KEY) ?? '' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error(
      onPhone
        ? "Can't reach Musinder on your PC. Check that it is open and that this phone is on the same Wi-Fi."
        : 'Musinder was closed. Open it again from its icon.',
    );
  });
  if (res.status === 403)
    throw new Error(
      onPhone
        ? 'This phone is not paired. In Musinder on your PC, press Use phone and scan the code.'
        : 'Open Musinder from its icon, not from a saved link.',
    );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

export async function connectDesktop(silent: boolean, onWait?: () => void): Promise<Provider | null> {
  const s = await api<SignIn>('status');
  if (s !== 'in') {
    if (silent && s === 'loading') throw new Error("Apple Music didn't load. Check your internet connection, then continue.");
    if (silent) return null;
    onWait?.();
    await api('sign-in', {});
    const until = Date.now() + 15 * 60e3;
    while ((await api<SignIn>('status')) !== 'in') {
      if (Date.now() > until) throw new Error('Still not signed in to Apple Music. Try again when you are ready.');
      await sleep(500);
    }
  }
  return createApple((path, method, body) => api<AppleReply>('apple', { path, method, body }), () => {}, true);
}
