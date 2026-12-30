import type { Provider, Track } from '../core/types';
import { sleep } from './http';

// Invented artists and records, so the demo never misrepresents real music.
type Shape = 'rings' | 'bars' | 'sun' | 'tiles' | 'waves' | 'slab';
const RECORDS: [artist: string, album: string, shape: Shape, colors: [string, string, string], songs: string[]][] = [
  ['Marlow Tide', 'Low Season', 'sun', ['#0f3d4c', '#ff8a5b', '#ffd9a0'], ['Pier Lights', 'Low Season', 'Postcard, Unsent', 'Salt on the Window']],
  ['Neon Orchard', 'Pick Your Own', 'tiles', ['#e8ff59', '#1d1d1b', '#ff5fa2'], ['Ripe', 'Ladder Song', 'Windfall', 'Pick Your Own']],
  ['The Quiet Elevators', 'Mezzanine Days', 'bars', ['#f3e4d0', '#c8372d', '#23395b'], ['Going Up', 'Doors Closing', 'Fourteenth Floor']],
  ['Odile Fenn', 'Paper Weather', 'waves', ['#26408b', '#a6cfd5', '#f4f7f5'], ['Paper Weather', 'Umbrella Logic', 'Cumulus', 'Slow Thunder']],
  ['Bassment Tapes', 'Side C', 'rings', ['#111111', '#ff3d00', '#f5f5f5'], ['Hiss', 'Rewind Me', 'Side C']],
  ['Juniper Vale', 'Fieldwork', 'slab', ['#2f5d3a', '#f2c14e', '#f7f3e3'], ['Fieldwork', 'Hedgerow', 'Long Grass', 'Gatepost']],
  ['Kaito & The Wires', 'Signal Loss', 'bars', ['#0b132b', '#5bc0be', '#fffffa'], ['Signal Loss', 'Copper', 'Dial Tone Love']],
  ['Sunday Mechanics', 'Spare Parts', 'tiles', ['#f25c54', '#f7b267', '#4a1942'], ['Spare Parts', 'Torque', 'Left-Hand Thread']],
  ['Velvet Commuter', 'Night Bus', 'sun', ['#231942', '#e0b1cb', '#9f86c0'], ['Night Bus', 'Last Stop', 'Window Seat', 'Exact Change']],
  ['Lina Portobello', 'Mercado', 'waves', ['#ffb703', '#d62828', '#fff3d6'], ['Mercado', 'Naranja', 'Ten to Six']],
  ['Glass Harbour', 'Breakwater', 'rings', ['#d9e4ec', '#385f71', '#f2545b'], ['Breakwater', 'Fog Signal', 'Moorings']],
  ['Velvet Commuter', 'Night Bus, Ten Years On', 'rings', ['#e0b1cb', '#231942', '#fffafc'], ['Night Bus - 2024 Remaster', 'Last Stop (Remastered)', 'Window Seat (Live)']],
  ['Tape Garden', 'Perennials', 'slab', ['#ffcad4', '#9d3c72', '#2b2d42'], ['Perennials', 'Mulch', 'Overgrown']],
];

function cover(shape: Shape, [bg, a, b]: [string, string, string]): string {
  const row = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const body = {
    rings: () => row(6, (i) => `<circle cx="200" cy="200" r="${180 - i * 30}" fill="${i % 2 ? bg : i === 4 ? b : a}"/>`),
    bars: () => row(7, (i) => `<rect x="${30 + i * 50}" y="${60 + ((i * 97) % 160)}" width="34" height="400" fill="${i % 3 === 1 ? b : a}"/>`),
    sun: () => `<circle cx="200" cy="190" r="120" fill="${a}"/>` + row(5, (i) => `<rect y="${205 + i * 38}" width="400" height="${8 + i * 6}" fill="${i > 2 ? b : bg}"/>`),
    tiles: () => row(16, (i) => {
      const x = (i % 4) * 100, y = Math.floor(i / 4) * 100;
      return `<path d="M${x} ${y}h100a100 100 0 0 1-100 100z" fill="${(i * 7) % 3 ? a : b}" transform="rotate(${((i * 5) % 4) * 90} ${x + 50} ${y + 50})"/>`;
    }),
    waves: () => row(6, (i) => `<path d="M0 ${70 + i * 58}q50-60 100 0t100 0t100 0t100 0v26q-50 60-100 0t-100 0t-100 0t-100 0z" fill="${i % 2 ? b : a}"/>`),
    slab: () => `<path d="M0 400V170L230 60V400z" fill="${a}"/><path d="M230 60L400 230V400H230z" fill="${b}"/><circle cx="318" cy="92" r="42" fill="${a}"/>`,
  }[shape]();
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="${bg}"/>${body}</svg>`)}`;
}

export const demoTracks: Track[] = RECORDS.flatMap(([artist, album, shape, colors, songs], r) => {
  const art = cover(shape, colors);
  return songs.map((title, s) => ({
    id: `demo-${r}-${s}`,
    title,
    artists: [{ id: artist, name: artist }],
    album: { id: album, name: album },
    art,
    durationMs: (150 + ((r * 41 + s * 67) % 130)) * 1000,
    addedAt: new Date(Date.UTC(2026 - ((r + s) % 7), (r * 5 + s) % 12, 3 + s * 6)).toISOString(),
  }));
}).sort((a, b) => b.addedAt.localeCompare(a.addedAt));

export function createDemo(): Provider {
  let library = [...demoTracks];
  const lists = [
    { id: 'gym', name: 'Gym, supposedly', tracks: demoTracks.filter((_, i) => i % 4 === 0) },
    { id: 'drive', name: 'Long drives', tracks: demoTracks.filter((_, i) => i % 3 === 1) },
    { id: '2019', name: 'Songs from 2019 I never play', tracks: demoTracks.filter((_, i) => i % 5 === 2) },
  ];
  const list = (id: string) => lists.find((l) => l.id === id)!;
  return {
    id: 'demo',
    name: 'Demo',
    libraryName: 'Library',
    account: 'demo',
    playlists: async () =>
      lists.map((l) => ({ id: l.id, name: l.name, art: l.tracks[0]?.art, count: l.tracks.length, editable: true })),
    playlistTracks: async (id) => [...list(id).tracks],
    library: async () => [...library],
    async remove(scope, tracks) {
      await sleep(500);
      const gone = new Set(tracks.map((t) => t.id));
      const rest = (ts: Track[]) => ts.filter((t) => !gone.has(t.id));
      if (scope.kind === 'playlist') list(scope.id).tracks = rest(list(scope.id).tracks);
      else library = rest(library);
      return { removed: tracks, failed: [] };
    },
    restore: (scope) => async (tracks) => {
      const back = (ts: Track[]) => demoTracks.filter((t) => ts.includes(t) || tracks.some((x) => x.id === t.id));
      if (scope.kind === 'playlist') list(scope.id).tracks = back(list(scope.id).tracks);
      else library = back(library);
    },
    signOut() {},
  };
}
