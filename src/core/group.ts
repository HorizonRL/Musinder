import type { Scope, Track } from './types';

export interface Group {
  id: string;
  name: string;
  detail?: string;
  art?: string;
  count: number;
}

function collect(entries: Iterable<Omit<Group, 'count'>>): Group[] {
  const m = new Map<string, Group>();
  for (const e of entries) {
    const g = m.get(e.id);
    if (g) {
      g.count++;
      g.art ??= e.art;
    } else m.set(e.id, { ...e, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** A song with several credited artists is listed under each of them. */
export const artistsOf = (tracks: Track[]) =>
  collect(tracks.flatMap((t) => t.artists.map((a) => ({ ...a, art: t.art }))));

export const albumsOf = (tracks: Track[]) =>
  collect(tracks.map((t) => ({ ...t.album, detail: t.artists[0]?.name, art: t.art })));

export function inScope(tracks: Track[], scope: Scope): Track[] {
  if (scope.kind === 'artist') return tracks.filter((t) => t.artists.some((a) => a.id === scope.id));
  if (scope.kind === 'album') return tracks.filter((t) => t.album.id === scope.id);
  return tracks;
}

/** Merge repeated songs into one Track that remembers all of its positions. */
export function mergeRepeats(tracks: Track[]): Track[] {
  const m = new Map<string, Track>();
  for (const t of tracks) {
    const seen = m.get(t.id);
    if (seen) seen.positions = [...(seen.positions ?? []), ...(t.positions ?? [])];
    else m.set(t.id, { ...t });
  }
  return [...m.values()];
}

/** What is left of a playlist after a removal, with positions shifted to match. */
export function withoutTracks(tracks: Track[], gone: Track[]): Track[] {
  const ids = new Set(gone.map((t) => t.id));
  const holes = gone.flatMap((t) => t.positions ?? []);
  return tracks
    .filter((t) => !ids.has(t.id))
    .map((t) =>
      t.positions && holes.length
        ? { ...t, positions: t.positions.map((p) => p - holes.filter((h) => h < p).length) }
        : t,
    );
}
