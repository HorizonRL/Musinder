import { mergeRepeats } from '../core/group';
import type { Progress, Provider, RemoveResult, Track } from '../core/types';
import { appleToken } from './config';
import { ApiError, chunk, pool, send } from './http';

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
  return createApple(appleToken(), music.musicUserToken, () => music.unauthorize());
}

export function createApple(devToken: string, userToken: string, signOut: () => void | Promise<void>): Provider {
  const raw = (path: string, method = 'GET', body?: unknown) =>
    send(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${devToken}`,
        'Music-User-Token': userToken,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  async function call(path: string, method = 'GET', body?: unknown): Promise<any> {
    const res = await raw(path, method, body);
    if (!res.ok) {
      throw new ApiError(
        res.status,
        res.status === 401 || res.status === 403
          ? 'Apple Music refused the request. Your sign-in or developer token may have expired.'
          : `Apple Music returned an error (${res.status}).`,
      );
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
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

    async playlists() {
      return (await allPages('/v1/me/library/playlists')).map((p) => ({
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
     * Apple does not document any way to delete. The requests below exist but are commonly refused for
     * third-party apps, so the first refusal is treated as "unsupported" and the UI offers fallback().
     */
    async remove(scope, tracks, onProgress): Promise<RemoveResult> {
      const removed: Track[] = [];
      for (const t of tracks) {
        const id = encodeURIComponent(t.id);
        const path =
          scope.kind === 'playlist'
            ? `/v1/me/library/playlists/${scope.id}/tracks?ids[library-songs]=${id}&mode=all`
            : `/v1/me/library/songs/${id}`;
        const status = await raw(path, 'DELETE').then((r) => (r.ok ? 0 : r.status), () => -1);
        if (status !== 0) {
          const failed = tracks.slice(removed.length);
          return removed.length === 0
            ? { removed, failed, unsupported: true }
            : { removed, failed, message: 'Apple Music stopped accepting removals partway through.' };
        }
        removed.push(t);
        onProgress?.(removed.length, tracks.length);
      }
      return { removed, failed: [] };
    },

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
