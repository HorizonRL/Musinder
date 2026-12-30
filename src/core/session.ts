import type { Scope, Track } from './types';

export type Verdict = 'keep' | 'remove';
/** Decisions in the order they were made, so the last one can be undone. */
export type Decisions = [trackId: string, verdict: Verdict, batch?: string][];

export function decide(d: Decisions, id: string, verdict: Verdict): Decisions {
  return d.some(([x]) => x === id) ? d : [...d, [id, verdict]];
}

/** Decide several songs at once. They share a batch id, so one undo takes them all back. */
export function decideAll(d: Decisions, ids: string[], verdict: Verdict): Decisions {
  const seen = new Set(d.map(([id]) => id));
  const fresh = ids.filter((id) => !seen.has(id));
  return [...d, ...fresh.map((id): Decisions[number] => [id, verdict, fresh[0]!])];
}

export function undo(d: Decisions): Decisions {
  const batch = d.at(-1)?.[2];
  let end = d.length - 1;
  if (batch !== undefined) while (end > 0 && d[end - 1]![2] === batch) end--;
  return d.slice(0, Math.max(0, end));
}

export function change(d: Decisions, id: string, verdict: Verdict): Decisions {
  return d.map((e) => (e[0] === id ? [id, verdict, ...e.slice(2)] as Decisions[number] : e));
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

/** A list with swipes in it, remembered so it can be offered again. */
export interface Unfinished {
  scope: Scope;
  total: number;
  decided: number;
  cuts: number;
}

export const same = (a: Scope, b: Scope) => a.kind === b.kind && a.id === b.id;

export function loadUnfinished(key: string): Unfinished[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? (v as Unfinished[]) : [];
  } catch {
    return [];
  }
}

/** Put this list first, or drop it when there is nothing left to do in it. */
export function noteUnfinished(all: Unfinished[], now: Unfinished): Unfinished[] {
  const rest = all.filter((u) => !same(u.scope, now.scope));
  const open = now.decided > 0 && (now.decided < now.total || now.cuts > 0);
  return open ? [now, ...rest] : rest;
}

export function saveUnfinished(key: string, all: Unfinished[]) {
  try {
    localStorage.setItem(key, JSON.stringify(all));
  } catch {
    // As above.
  }
}

/** What was removed in one go, kept because some services can't put songs back. */
export interface Batch {
  at: string;
  from: string;
  songs: [title: string, artist: string][];
}

export function loadHistory(key: string): Batch[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? (v as Batch[]) : [];
  } catch {
    return [];
  }
}

export function saveHistory(key: string, all: Batch[]) {
  try {
    localStorage.setItem(key, JSON.stringify(all.slice(0, 200)));
  } catch {
    // As above.
  }
}
