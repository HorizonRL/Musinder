import type { Track } from './types';

export type Verdict = 'keep' | 'remove';
/** Decisions in the order they were made, so the last one can be undone. */
export type Decisions = [trackId: string, verdict: Verdict][];

export function decide(d: Decisions, id: string, verdict: Verdict): Decisions {
  return d.some(([x]) => x === id) ? d : [...d, [id, verdict]];
}

export function undo(d: Decisions): Decisions {
  return d.slice(0, -1);
}

export function change(d: Decisions, id: string, verdict: Verdict): Decisions {
  return d.map((e) => (e[0] === id ? [id, verdict] : e));
}

export function split(tracks: Track[], d: Decisions) {
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const kept: Track[] = [];
  const removed: Track[] = [];
  const decided = new Set<string>();
  for (const [id, verdict] of d) {
    const t = byId.get(id);
    if (!t) continue;
    decided.add(id);
    (verdict === 'keep' ? kept : removed).push(t);
  }
  return { kept, removed, left: tracks.filter((t) => !decided.has(t.id)) };
}

export function loadDecisions(key: string): Decisions {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? (v as Decisions) : [];
  } catch {
    return [];
  }
}

export function saveDecisions(key: string, d: Decisions) {
  try {
    if (d.length) localStorage.setItem(key, JSON.stringify(d));
    else localStorage.removeItem(key);
  } catch {
    // Storage full or blocked: progress just won't survive a reload.
  }
}
