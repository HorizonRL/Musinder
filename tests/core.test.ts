import { describe, expect, it } from 'vitest';
import { albumsOf, artistsOf, inScope, mergeRepeats, withoutTracks } from '../src/core/group';
import { change, decide, split, undo, type Decisions } from '../src/core/session';
import type { Track } from '../src/core/types';

const t = (id: string, artist = 'A', album = 'X', positions?: number[]): Track => ({
  id, title: id, artists: artist.split('+').map((n) => ({ id: n, name: n })), album: { id: album, name: album }, durationMs: 1, positions,
});

describe('decisions', () => {
  const tracks = [t('1'), t('2'), t('3')];
  it('splits songs, ignoring ones that no longer exist', () => {
    const d: Decisions = [['1', 'remove'], ['gone', 'remove'], ['2', 'keep']];
    const s = split(tracks, d);
    expect([s.removed, s.kept, s.left].map((x) => x.map((y) => y.id))).toEqual([['1'], ['2'], ['3']]);
  });
  it('counts a song once, undoes the last, and changes a verdict', () => {
    let d = decide(decide([], '1', 'keep'), '1', 'remove');
    expect(d).toEqual([['1', 'keep']]);
    d = decide(d, '2', 'remove');
    expect(undo(d)).toEqual([['1', 'keep']]);
    expect(change(d, '2', 'keep')[1]).toEqual(['2', 'keep']);
  });
});

describe('grouping', () => {
  const tracks = [t('1', 'A+B', 'X'), t('2', 'B', 'Y'), t('3', 'C', 'Y')];
  it('lists a song under every credited artist, biggest first', () => {
    expect(artistsOf(tracks).map((g) => [g.id, g.count])).toEqual([['B', 2], ['A', 1], ['C', 1]]);
    expect(albumsOf(tracks)[0]).toMatchObject({ id: 'Y', count: 2 });
  });
  it('filters by scope', () => {
    expect(inScope(tracks, { kind: 'artist', id: 'B', name: '' }).map((x) => x.id)).toEqual(['1', '2']);
    expect(inScope(tracks, { kind: 'album', id: 'Y', name: '' }).map((x) => x.id)).toEqual(['2', '3']);
    expect(inScope(tracks, { kind: 'library', id: 'all', name: '' })).toHaveLength(3);
  });
  it('merges repeats and shifts positions after a removal', () => {
    const m = mergeRepeats([t('a', 'A', 'X', [0]), t('b', 'A', 'X', [1]), t('a', 'A', 'X', [2]), t('c', 'A', 'X', [3])]);
    expect(m.map((x) => x.positions)).toEqual([[0, 2], [1], [3]]);
    expect(withoutTracks(m, [m[0]!]).map((x) => x.positions)).toEqual([[0], [1]]);
  });
});
