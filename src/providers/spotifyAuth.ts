import { spotifyClientId } from './config';
import { ApiError, send } from './http';

const TOKENS = 'musinder.spotify.tokens';
const PENDING = 'musinder.spotify.pending';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SCOPES = [
  'user-library-read',
  'user-library-modify',
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
].join(' ');

interface Tokens {
  access: string;
  refresh: string;
  expiresAt: number;
}

export const redirectUri = () => location.origin + location.pathname;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number) => base64url(crypto.getRandomValues(new Uint8Array(n)));

export async function startSpotifyLogin() {
  const verifier = random(64);
  const state = random(16);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, state }));
  location.assign(
    'https://accounts.spotify.com/authorize?' +
      new URLSearchParams({
        client_id: spotifyClientId(),
        response_type: 'code',
        redirect_uri: redirectUri(),
        code_challenge_method: 'S256',
        code_challenge: base64url(new Uint8Array(digest)),
        state,
        scope: SCOPES,
      }),
  );
}

async function requestTokens(body: Record<string, string>, previous?: Tokens): Promise<Tokens> {
  const res = await send(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: spotifyClientId(), ...body }),
  });
  if (!res.ok) throw new ApiError(res.status, 'Spotify sign-in failed. Connect again.');
  const j = await res.json();
  const tokens: Tokens = {
    access: j.access_token,
    refresh: j.refresh_token ?? previous?.refresh,
    expiresAt: Date.now() + (j.expires_in - 60) * 1000,
  };
  localStorage.setItem(TOKENS, JSON.stringify(tokens));
  return tokens;
}

/** Handle the redirect back from Spotify. Returns true when a sign-in was completed. */
export async function finishSpotifyLogin(): Promise<boolean> {
  const q = new URLSearchParams(location.search);
  if (!q.has('state') || !(q.has('code') || q.has('error'))) return false;
  const pending = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null');
  sessionStorage.removeItem(PENDING);
  history.replaceState(null, '', location.pathname);
  if (q.has('error')) throw new Error('Spotify sign-in was cancelled.');
  if (!pending || pending.state !== q.get('state')) throw new Error('Spotify sign-in expired. Connect again.');
  await requestTokens({
    grant_type: 'authorization_code',
    code: q.get('code')!,
    redirect_uri: redirectUri(),
    code_verifier: pending.verifier,
  });
  return true;
}

const stored = (): Tokens | null => JSON.parse(localStorage.getItem(TOKENS) ?? 'null');
export const hasSpotifyTokens = () => stored() !== null;
export const clearSpotifyTokens = () => localStorage.removeItem(TOKENS);

let refreshing: Promise<Tokens> | null = null;

export async function spotifyAccessToken(force = false): Promise<string> {
  const t = stored();
  if (!t) throw new ApiError(401, 'Your Spotify session ended. Connect again.');
  if (!force && Date.now() < t.expiresAt) return t.access;
  // Parallel page loads must share one refresh, since Spotify may rotate the token.
  refreshing ??= requestTokens({ grant_type: 'refresh_token', refresh_token: t.refresh }, t)
    .catch((e) => {
      if (e instanceof ApiError && e.status === 400) clearSpotifyTokens();
      throw e;
    })
    .finally(() => (refreshing = null));
  return (await refreshing).access;
}
