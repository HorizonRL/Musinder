import type { AppleReply } from './apple';

export type SignIn = 'in' | 'out' | 'loading';

// These two run inside Apple's page, sent there by the extension or the desktop app,
// so they can't use anything defined outside themselves.
export function pageSignIn(): SignIn {
  try {
    const music = (window as any).MusicKit?.getInstance?.(); // eslint-disable-line @typescript-eslint/no-explicit-any
    return !music?.api ? 'loading' : music.isAuthorized ? 'in' : 'out';
  } catch {
    return 'loading';
  }
}
export async function pageRequest(path: string, method: string, body: string | null): Promise<AppleReply> {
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
