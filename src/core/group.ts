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
  return scope.id === 'repeats' ? repeatsOf(tracks) : tracks;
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

// Labels that mark another pressing of the same recording. Live, remix and acoustic versions are
// left alone on purpose, since those really are different.
const PRESSING = /\b(remaster(ed)?|(single|album|original|mono|stereo) (version|mix)|deluxe|bonus track)\b|^(feat|ft|featuring|with)\b/;

/** Reduce a title to what makes it the same song across releases. */
export function plainTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s*[([]([^)\]]*)[)\]]/g, (all, inner: string) => (PRESSING.test(inner) ? '' : all))
    .replace(/\s+-\s+([^-]*)$/, (all, tail: string) => (PRESSING.test(tail) ? '' : all))
    .trim();
}

/** Songs saved more than once, with the copies next to each other. */
export function repeatsOf(tracks: Track[]): Track[] {
  const m = new Map<string, Track[]>();
  for (const t of tracks) {
    const key = `${plainTitle(t.title)}|${t.artists[0]?.name.toLowerCase()}`;
    const g = m.get(key);
    if (g) g.push(t);
    else m.set(key, [t]);
  }
  return [...m.values()]
    .filter((g) => g.length > 1)
    .flatMap((g) => g.map((t, i) => ({ ...t, note: `Copy ${i + 1} of ${g.length}` })));
}

export type Order = 'listed' | 'oldest' | 'newest' | 'shuffled';

export function sorted(tracks: Track[], order: Order): Track[] {
  const out = [...tracks];
  const added = (t: Track) => t.addedAt ?? '';
  if (order === 'oldest') out.sort((a, b) => added(a).localeCompare(added(b)));
  if (order === 'newest') out.sort((a, b) => added(b).localeCompare(added(a)));
  if (order === 'shuffled')
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j]!, out[i]!];
    }
  return out;
}
