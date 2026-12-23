import { generateKeyPairSync, verify } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Scope, Track } from '../src/core/types';
import { createApple } from '../src/providers/apple';
import { pool, send } from '../src/providers/http';
import { positionRuns } from '../src/providers/spotify';

afterEach(() => vi.unstubAllGlobals());
const track = (id: string, positions?: number[]): Track => ({ id, title: id, artists: [], album: { id: '', name: '' }, durationMs: 0, positions });
const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const lib: Scope = { kind: 'library', id: 'all', name: '' };

describe('send', () => {
  const none = async () => {};
  it('waits as long as the service asks, then retries', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({}, 429, { 'Retry-After': '3' })).mockResolvedValue(json({}));
    vi.stubGlobal('fetch', f);
    const wait = vi.fn(none);
    expect((await send('x', {}, wait)).status).toBe(200);
    expect(wait).toHaveBeenCalledWith(3000);
  });
  it('gives up on a long rate limit, and never repeats a failed POST', async () => {
    const f = vi.fn().mockResolvedValueOnce(json({}, 429, { 'Retry-After': '9000' })).mockResolvedValue(json({}, 500));
    vi.stubGlobal('fetch', f);
    expect((await send('x', {}, none)).status).toBe(429);
    expect((await send('x', { method: 'POST' }, none)).status).toBe(500);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('keeps pooled results in order', async () => {
    const jobs = [30, 1, 10, 0].map((ms) => () => new Promise<number>((r) => setTimeout(() => r(ms), ms)));
    expect(await pool(jobs, 2)).toEqual([30, 1, 10, 0]);
  });
});

it('putting songs back recreates the original playlist, repeats included', () => {
  const original = ['a', 'b', 'c', 'a', 'd', 'e', 'a', 'f'];
  const cut = ['a', 'b', 'e'];
  const list = original.filter((x) => !cut.includes(x));
  const tracks = cut.map((id) => track(id, original.flatMap((x, i) => (x === id ? [i] : []))));
  for (const run of positionRuns(tracks)) list.splice(run.at, 0, ...run.ids);
  expect(list).toEqual(original);
});

describe('apple', () => {
  const api = createApple('dev', 'user', () => {});
  it('reports a refusal as unsupported after one attempt', async () => {
    const f = vi.fn().mockResolvedValue(json({}, 401));
    vi.stubGlobal('fetch', f);
    expect(await api.remove(lib, [track('i.1'), track('i.2')])).toMatchObject({ removed: [], unsupported: true });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('removes when Apple allows it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })));
    expect((await api.remove(lib, [track('i.1'), track('i.2')])).removed).toHaveLength(2);
  });
  it('makes a cleaned copy in the original order', async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => json({ data: [{ id: 'p.new' }] }, 201));
    vi.stubGlobal('fetch', f);
    const all = [track('a', [0, 2]), track('b', [1]), track('c', [3])];
    const name = await api.fallback!({ kind: 'playlist', id: 'p', name: 'Mix' }, all, [all[2]!]);
    expect(name).toBe('Mix (cleaned)');
    const body = JSON.parse(f.mock.calls[0]![1].body as string);
    expect(body.relationships.tracks.data.map((d: { id: string }) => d.id)).toEqual(['a', 'b', 'a']);
  });
  it('treats 404 as an empty playlist and follows pages without a total', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 404)));
    expect(await api.playlistTracks('p')).toEqual([]);
    const row = (i: number) => ({ id: `i.${i}`, attributes: { name: 'n' } });
    vi.stubGlobal('fetch', vi.fn(async (u: string) =>
      json(u.includes('offset=0&') || u.endsWith('offset=0')
        ? { data: Array.from({ length: 100 }, (_, i) => row(i)), next: 'more' }
        : { data: [row(100)] })));
    expect(await api.library()).toHaveLength(101);
  });
});

it('the token script prints a JWT that verifies', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const file = join(mkdtempSync(join(tmpdir(), 'musinder-')), 'k.p8');
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const jwt = execFileSync(process.execPath, ['scripts/apple-token.mjs', file, 'KEY', 'TEAM'], { stdio: 'pipe' }).toString().trim();
  const [h, p, s] = jwt.split('.');
  expect(JSON.parse(Buffer.from(p!, 'base64url').toString()).iss).toBe('TEAM');
  expect(verify('sha256', Buffer.from(`${h}.${p}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s!, 'base64url'))).toBe(true);
});
