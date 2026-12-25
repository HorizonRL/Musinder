import { expect, test } from 'vitest';
import { allowed } from '../desktop/app';

test('the desktop app passes on only the requests Musinder makes', () => {
  const yes: [string, string][] = [
    ['GET', '/v1/me/library/songs?limit=100&offset=0&include=albums'],
    ['GET', '/v1/me/library/playlists?limit=100&offset=100'],
    ['GET', '/v1/me/library/playlists/p.aB3/tracks?limit=100&offset=0'],
    ['GET', '/v1/me/storefront'],
    ['GET', '/v1/catalog/il/songs/123'],
    ['POST', '/v1/me/library/playlists'],
    ['POST', '/v1/me/library/playlists/p.aB3/tracks'],
    ['DELETE', '/v1/me/library/songs/i.aB3'],
    ['DELETE', '/v1/me/library/playlists/p.aB3/tracks?ids[library-songs]=i.aB3&mode=all'],
  ];
  const no: [string, string][] = [
    ['DELETE', '/v1/me/library/playlists/p.aB3'],
    ['DELETE', '/v1/me/library/playlists/p.aB3/tracks'],
    ['DELETE', '/v1/me/library/playlists/p.aB3/tracks?mode=all'],
    ['DELETE', '/v1/me/library/songs/..'],
    ['DELETE', '/v1/me/library/songs/'],
    ['GET', '/v1/me/account'],
    ['GET', '/v1/me/library/songs/../../account'],
    ['GET', 'https://example.com/v1/me/library/songs'],
    ['GET', '//example.com/v1/me/library/songs'],
    ['PUT', '/v1/me/library/songs/i.aB3'],
  ];
  for (const [m, p] of yes) expect(allowed(m, p), `${m} ${p}`).toBe(true);
  for (const [m, p] of no) expect(allowed(m, p), `${m} ${p}`).toBe(false);
});
