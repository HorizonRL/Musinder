import { mergeRepeats } from '../core/group';
import type { Playlist, Progress, Provider, RemoveResult, Scope, Track } from '../core/types';
import { ApiError, chunk, pool, send } from './http';
import { clearSpotifyTokens, spotifyAccessToken } from './spotifyAuth';

const API = 'https://api.spotify.com/v1';

/* eslint-disable @typescript-eslint/no-explicit-any */

async function call(path: string, method = 'GET', body?: unknown): Promise<any> {
  const run = async (force: boolean) =>
    send(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${await spotifyAccessToken(force)}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  let res = await run(false);
  if (res.status === 401) res = await run(true);
  if (!res.ok) throw new ApiError(res.status, await explain(res));
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function explain(res: Response) {
  if (res.status === 429) return 'Spotify is limiting requests right now. Wait a while, then try again.';
  if (res.status === 403)
    return 'Spotify refused this. Check that your account is listed under User Management in the Spotify app dashboard.';
  const detail = await res.json().then((j) => j?.error?.message, () => null);
  return `Spotify returned an error (${res.status}${detail ? `: ${detail}` : ''}).`;
}

async function allPages(path: string, limit: number, onProgress?: Progress): Promise<{ row: any; index: number }[]> {
  const page = (offset: number) => call(`${path}?limit=${limit}&offset=${offset}`);
  const first = await page(0);
  const total: number = first.total;
  let done = first.items.length;
  onProgress?.(done, total);
  const jobs = [];
  for (let offset = limit; offset < total; offset += limit)
    jobs.push(async () => {
      const p = await page(offset);
      done += p.items.length;
      onProgress?.(done, total);
      return { offset, items: p.items };
    });
  const rest = await pool(jobs);
  return [{ offset: 0, items: first.items }, ...rest].flatMap(({ offset, items }) =>
    items.map((row: any, i: number) => ({ row, index: offset + i })),
  );
}

function toTrack(t: any, addedAt?: string, index?: number): Track | null {
  // Podcast episodes, local files and songs Spotify has withdrawn can't be handled here.
  if (!t || t.type !== 'track' || t.is_local || !t.uri) return null;
  const images: { url: string; width: number }[] = t.album?.images ?? [];
  return {
    // A song swapped for a regional equivalent is stored under its original address.
    id: t.linked_from?.uri ?? t.uri,
    title: t.name,
    artists: t.artists.map((a: any) => ({ id: a.id ?? a.name, name: a.name })),
    album: { id: t.album?.id ?? t.album?.name ?? '', name: t.album?.name ?? '' },
    art: images[0]?.url,
    durationMs: t.duration_ms,
    addedAt,
    positions: index === undefined ? undefined : [index],
  };
}

const isTrack = (t: Track | null): t is Track => t !== null;

export async function createSpotify(): Promise<Provider> {
  const me = await call('/me');

  return {
    id: 'spotify',
    name: 'Spotify',
    libraryName: 'Liked Songs',
    account: me.id,

    async playlists(): Promise<Playlist[]> {
      const rows = await allPages('/me/playlists', 50);
      return rows
        .filter(({ row }) => row)
        .map(({ row }) => ({
          id: row.id,
          name: row.name,
          art: row.images?.[0]?.url,
          count: row.items?.total ?? row.tracks?.total,
          editable: row.owner?.id === me.id || row.collaborative,
        }));
    },

    async playlistTracks(id, onProgress) {
      const rows = await allPages(`/playlists/${id}/items`, 100, onProgress);
      return mergeRepeats(
        rows.map(({ row, index }) => toTrack(row.item ?? row.track, row.added_at, index)).filter(isTrack),
      );
    },

    async library(onProgress) {
      const rows = await allPages('/me/tracks', 50, onProgress);
      return mergeRepeats(rows.map(({ row }) => toTrack(row.track ?? row.item, row.added_at)).filter(isTrack));
    },

    async remove(scope, tracks, onProgress, stopped): Promise<RemoveResult> {
      const removed: Track[] = [];
      try {
        for (const part of chunk(tracks, scope.kind === 'playlist' ? 100 : 40)) {
          if (stopped?.()) return { removed, failed: tracks.slice(removed.length), stopped: true };
          if (scope.kind === 'playlist')
            await call(`/playlists/${scope.id}/items`, 'DELETE', { items: part.map((t) => ({ uri: t.id })) });
          else await call(libraryPath(part), 'DELETE');
          removed.push(...part);
          onProgress?.(removed.length, tracks.length);
        }
        return { removed, failed: [] };
      } catch (e) {
        return { removed, failed: tracks.slice(removed.length), message: (e as Error).message };
      }
    },

    restore: (scope: Scope) => async (tracks) => {
      if (scope.kind !== 'playlist') {
        // Oldest first, so the newest end up on top again.
        for (const part of chunk([...tracks].sort(byAdded), 40)) await call(libraryPath(part), 'PUT');
        return;
      }
      for (const run of positionRuns(tracks))
        await call(`/playlists/${scope.id}/items`, 'POST', { uris: run.ids, position: run.at });
    },

    signOut: clearSpotifyTokens,
  };
}

const libraryPath = (tracks: Track[]) => `/me/library?uris=${encodeURIComponent(tracks.map((t) => t.id).join(','))}`;
const byAdded = (a: Track, b: Track) => (a.addedAt ?? '').localeCompare(b.addedAt ?? '');

/** Group songs into neighbouring runs. Inserting them in ascending order recreates the original layout. */
export function positionRuns(tracks: Track[]): { at: number; ids: string[] }[] {
  const slots = tracks
    .flatMap((t) => (t.positions ?? []).map((at) => ({ at, id: t.id })))
    .sort((a, b) => a.at - b.at);
  const runs: { at: number; ids: string[] }[] = [];
  for (const { at, id } of slots) {
    const last = runs.at(-1);
    if (last && last.at + last.ids.length === at && last.ids.length < 100) last.ids.push(id);
    else runs.push({ at, ids: [id] });
  }
  return runs;
}
