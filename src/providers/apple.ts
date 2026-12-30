import { mergeRepeats } from '../core/group';
import type { Progress, Provider, RemoveResult, Track } from '../core/types';
import { appleToken } from './config';
import { ApiError, chunk, pool, reach, retrying } from './http';

const API = 'https://api.music.apple.com';
const SCRIPT = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

let kit: Promise<any> | null = null;

function musicKit(): Promise<any> {
  kit ??= new Promise<void>((resolve, reject) => {
    if ((window as any).MusicKit) return resolve();
    document.addEventListener('musickitloaded', () => resolve(), { once: true });
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.onerror = () => reject(new Error("Couldn't load Apple's MusicKit. Check your connection or ad blocker."));
    document.head.append(s);
  })
    .then(() =>
      (window as any).MusicKit.configure({
        developerToken: appleToken(),
        app: { name: 'Musinder', build: '0.1.0' },
      }),
    )
    .then((instance) => instance ?? (window as any).MusicKit.getInstance())
    .catch((e) => {
      kit = null;
      throw e;
    });
  return kit;
}

/** Signs in through Apple's own window. Pass `silent` to only pick up an existing session. */
export async function connectApple(silent = false): Promise<Provider | null> {
  const music = await musicKit();
  if (!music.isAuthorized) {
    if (silent) return null;
    await music.authorize();
  }
  return createApple(directRequest(appleToken(), music.musicUserToken), () => music.unauthorize());
}

export interface AppleReply {
  status: number;
  data: any;
}
export type AppleRequest = (path: string, method?: string, body?: unknown) => Promise<AppleReply>;

/** Requests signed with your own developer token. */
export function directRequest(devToken: string, userToken: string): AppleRequest {
  return async (path, method = 'GET', body) => {
    const res = await reach(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${devToken}`,
        'Music-User-Token': userToken,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, data: text ? JSON.parse(text) : null };
  };
}

/** `web` means requests go through Apple's own web player, which is allowed to remove songs. */
export function createApple(request: AppleRequest, signOut: () => void | Promise<void>, web = false): Provider {
  const raw: AppleRequest = (path, method = 'GET', body) => retrying(() => request(path, method, body), method);
  const locked = new Set<string>();

  async function call(path: string, method = 'GET', body?: unknown): Promise<any> {
    const res = await raw(path, method, body);
    if (res.status < 200 || res.status > 299) {
      throw new ApiError(
        res.status,
        res.status === 401 || res.status === 403
          ? web
            ? 'Apple Music refused the request. Check that you are still signed in on the Apple Music tab.'
            : 'Apple Music refused the request. Your sign-in or developer token may have expired.'
          : res.status
            ? `Apple Music returned an error (${res.status}).`
            : "Can't reach Apple Music. Check your internet connection, then try again.",
      );
    }
    return res.data;
  }

  async function allPages(path: string, extra = '', onProgress?: Progress): Promise<any[]> {
    const page = (offset: number) => call(`${path}?limit=100&offset=${offset}${extra}`);
    const first = await page(0).catch((e) => {
      // Apple answers 404 for a playlist without songs.
      if (e instanceof ApiError && e.status === 404) return { data: [] };
      throw e;
    });
    const total: number = first.meta?.total ?? first.data.length;
    let done = first.data.length;
    onProgress?.(done, total);
    if (first.next && first.meta?.total === undefined) {
      const rows = [...first.data];
      for (let next = first.next; next; ) {
        const p = await page(rows.length);
        rows.push(...p.data);
        onProgress?.(rows.length, rows.length);
        next = p.data.length ? p.next : null;
      }
      return rows;
    }
    const jobs = [];
    for (let offset = 100; offset < total; offset += 100)
      jobs.push(async () => {
        const p = await page(offset);
        done += p.data.length;
        onProgress?.(done, total);
        return p.data as any[];
      });
    return [...first.data, ...(await pool(jobs)).flat()];
  }

  let storefront: Promise<string> | null = null;

  return {
    id: 'apple',
    name: 'Apple Music',
    libraryName: 'Library',
    account: 'me',
    pickNote: web
      ? undefined
      : 'Apple often blocks apps from deleting. If that happens, Musinder makes a playlist that lets you finish the job in Apple Music.',
    libraryNote: 'Apple also takes them out of every playlist they are in.',

    async playlists() {
      const rows = await allPages('/v1/me/library/playlists');
      for (const p of rows) if (p.attributes?.canEdit === false) locked.add(p.id);
      return rows.map((p) => ({
        id: p.id,
        name: p.attributes?.name ?? 'Untitled playlist',
        art: artwork(p.attributes?.artwork),
        // Apple only allows edits to some playlists, but a cleaned copy works for all of them.
        editable: true,
      }));
    },

    async playlistTracks(id, onProgress) {
      const rows = await allPages(`/v1/me/library/playlists/${id}/tracks`, '', onProgress);
      return mergeRepeats(rows.map((r, i) => ({ ...toTrack(r), positions: [i] })));
    },

    async library(onProgress) {
      return mergeRepeats((await allPages('/v1/me/library/songs', '&include=albums', onProgress)).map(toTrack));
    },

    /**
     * Apple does not document any way to delete. These are the requests its web player makes. They are commonly
     * refused for apps with their own developer token, and for playlists Apple marks as not editable. The first
     * refusal is treated as "unsupported" and the UI offers fallback().
     */
    async remove(scope, tracks, onProgress, stopped): Promise<RemoveResult> {
      const removed: Track[] = [];
      if (scope.kind === 'playlist' && locked.has(scope.id)) return { removed, failed: tracks, unsupported: true };
      for (const t of tracks) {
        if (stopped?.()) return { removed, failed: tracks.slice(removed.length), stopped: true };
        const id = encodeURIComponent(t.id);
        const path =
          scope.kind === 'playlist'
            ? `/v1/me/library/playlists/${scope.id}/tracks?ids[library-songs]=${id}&mode=all`
            : `/v1/me/library/songs/${id}`;
        let lost = '';
        const status = await raw(path, 'DELETE').then(
          (r) => r.status,
          (e: Error) => {
            lost = e.message;
            return 0;
          },
        );
        // In the web player, 404 means the song is already gone.
        if (!(status >= 200 && status < 300) && !(web && status === 404)) {
          const failed = tracks.slice(removed.length);
          if (web && status !== 403 && status !== 405)
            return {
              removed,
              failed,
              message:
                status === 401
                  ? 'You were signed out of Apple Music. Sign in on its tab, then try again.'
                  : lost || `Apple Music had a problem${status ? ` (${status})` : ''}. Try again in a minute.`,
            };
          return removed.length === 0
            ? { removed, failed, unsupported: true }
            : { removed, failed, message: 'Apple Music stopped accepting removals partway through.' };
        }
        removed.push(t);
        onProgress?.(removed.length, tracks.length);
      }
      return { removed, failed: [] };
    },

    // The songs are still in the library after leaving a playlist, so they can be added again. Songs that left
    // the library can't: adding them back would lose their date, play count and place in every playlist.
    restore: (scope) =>
      scope.kind === 'playlist'
        ? async (tracks) => {
            const data = tracks.flatMap((t) => (t.positions ?? [0]).map(() => ({ id: t.id, type: 'library-songs' })));
            for (const part of chunk(data, 100)) await call(`/v1/me/library/playlists/${scope.id}/tracks`, 'POST', { data: part });
          }
        : undefined,
    restoreNote: 'Apple adds them at the end of the playlist.',

    async fallback(scope, all, rejected) {
      let name = 'Musinder: to delete';
      let ids = rejected.map((t) => t.id);
      if (scope.kind === 'playlist') {
        const out = new Set(ids);
        name = `${scope.name} (cleaned)`;
        ids = all
          .filter((t) => !out.has(t.id))
          .flatMap((t) => (t.positions ?? [0]).map((at) => ({ at, id: t.id })))
          .sort((a, b) => a.at - b.at)
          .map((s) => s.id);
      }
      const [first = [], ...rest] = chunk(
        ids.map((id) => ({ id, type: 'library-songs' })),
        100,
      );
      const made = await call('/v1/me/library/playlists', 'POST', {
        attributes: { name, description: 'Made by Musinder' },
        ...(first.length ? { relationships: { tracks: { data: first } } } : {}),
      });
      for (const data of rest) await call(`/v1/me/library/playlists/${made.data[0].id}/tracks`, 'POST', { data });
      return name;
    },

    async previewUrl(track) {
      if (!track.catalogId) return null;
      storefront ??= call('/v1/me/storefront').then((r) => r.data[0].id);
      const r = await call(`/v1/catalog/${await storefront}/songs/${track.catalogId}`);
      return r.data[0]?.attributes?.previews?.[0]?.url ?? null;
    },

    signOut,
  };
}

const artwork = (a?: { url?: string }) => a?.url?.replace('{w}', '640').replace('{h}', '640').replace('{f}', 'jpg');

function toTrack(r: any): Track {
  const a = r.attributes ?? {};
  const artist = a.artistName ?? 'Unknown artist';
  const album = a.albumName ?? '';
  return {
    id: r.id,
    title: a.name ?? 'Untitled',
    artists: [{ id: artist, name: artist }],
    album: { id: r.relationships?.albums?.data?.[0]?.id ?? `${album}|${artist}`, name: album },
    art: artwork(a.artwork),
    durationMs: a.durationInMillis ?? 0,
    addedAt: a.dateAdded,
    catalogId: a.playParams?.catalogId,
  };
}
