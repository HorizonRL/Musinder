import type { Page, Route } from '@playwright/test';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*, Authorization, Content-Type, Music-User-Token',
  'access-control-allow-methods': '*',
};
const reply = (r: Route, body: unknown, status = 200) =>
  r.fulfill({ status, headers: cors, contentType: 'application/json', body: body === null ? '' : JSON.stringify(body) });

const song = (n: number) => ({
  type: 'track', uri: `spotify:track:${n}`, id: `${n}`, name: `Song ${n}`, duration_ms: 1000,
  artists: [{ id: `ar${n % 3}`, name: `Artist ${n % 3}` }],
  album: { id: `al${n % 4}`, name: `Album ${n % 4}`, images: [] },
});

/** A small working Spotify that enforces the documented request shapes. */
export async function fakeSpotify(page: Page) {
  const state = {
    liked: Array.from({ length: 120 }, (_, i) => `spotify:track:${i}`),
    list: [0, 1, 2, 0, 3].map((n) => `spotify:track:${n}`),
    token: 'first',
    refreshes: 0,
    problems: [] as string[],
  };
  const byUri = (u: string) => song(Number(u.split(':')[2]));

  await page.route('https://accounts.spotify.com/authorize?*', (r) => {
    const q = new URL(r.request().url()).searchParams;
    if (q.get('code_challenge_method') !== 'S256') state.problems.push('no PKCE');
    return r.fulfill({ status: 302, headers: { location: `${q.get('redirect_uri')}?code=abc&state=${q.get('state')}` } });
  });
  await page.route('https://accounts.spotify.com/api/token', (r) => {
    const q = new URLSearchParams(r.request().postData() ?? '');
    if (q.get('grant_type') === 'refresh_token') {
      state.refreshes++;
      state.token = 'second';
    } else if (!q.get('code_verifier')) state.problems.push('no verifier');
    return reply(r, { access_token: state.token, refresh_token: 'r', expires_in: 3600 });
  });
  await page.route('https://api.spotify.com/v1/**', (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return reply(r, null);
    if (req.headers().authorization !== `Bearer ${state.token}`) return reply(r, {}, 401);
    const url = new URL(req.url());
    const path = url.pathname.replace('/v1', '');
    const limit = Number(url.searchParams.get('limit'));
    const offset = Number(url.searchParams.get('offset'));
    const paged = <T>(all: T[], max: number) => {
      if (limit > max) state.problems.push(`limit ${limit} on ${path}`);
      return reply(r, { total: all.length, items: all.slice(offset, offset + limit) });
    };
    const uris = (url.searchParams.get('uris') ?? '').split(',');
    switch (`${req.method()} ${path}`) {
      case 'GET /me':
        return reply(r, { id: 'me' });
      case 'GET /me/playlists':
        return paged([
          { id: 'mine', name: 'My mix', owner: { id: 'me' }, images: null, items: { total: state.list.length } },
          { id: 'theirs', name: 'Their mix', owner: { id: 'x' }, images: [], items: { total: 9 } },
        ], 50);
      case 'GET /me/tracks':
        return paged(state.liked.map((u) => ({ added_at: '2024-01-01T00:00:00Z', track: byUri(u) })), 50);
      case 'GET /playlists/mine/items':
        return paged(state.list.map((u) => ({ item: byUri(u) })), 100);
      case 'DELETE /me/library':
        if (uris.length > 40) state.problems.push('too many uris');
        state.liked = state.liked.filter((u) => !uris.includes(u));
        return reply(r, null);
      case 'PUT /me/library':
        state.liked = [...new Set([...uris, ...state.liked])];
        return reply(r, null);
      case 'DELETE /playlists/mine/items': {
        const gone = req.postDataJSON().items.map((i: { uri: string }) => i.uri);
        state.list = state.list.filter((u) => !gone.includes(u));
        return reply(r, { snapshot_id: 's' });
      }
      case 'POST /playlists/mine/items': {
        const b = req.postDataJSON();
        state.list.splice(b.position, 0, ...b.uris);
        return reply(r, { snapshot_id: 's' }, 201);
      }
    }
    state.problems.push(`unexpected ${req.method()} ${path}`);
    return reply(r, {}, 404);
  });
  return state;
}

/** Apple Music as developers report it: reading and creating work, deleting is refused. */
export async function fakeApple(page: Page) {
  const state = { created: [] as { attributes: { name: string }; relationships: { tracks: { data: { id: string }[] } } }[] };
  await page.route('https://js-cdn.music.apple.com/**', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: `window.MusicKit={configure:async()=>({isAuthorized:false,authorize(){this.isAuthorized=true;this.musicUserToken='u'},unauthorize(){}})};document.dispatchEvent(new Event('musickitloaded'))`,
    }),
  );
  await page.route('https://api.music.apple.com/**', (r) => {
    const req = r.request();
    if (req.method() === 'OPTIONS') return reply(r, null);
    if (req.method() === 'DELETE') return reply(r, {}, 401);
    if (req.method() === 'POST') {
      state.created.push(req.postDataJSON());
      return reply(r, { data: [{ id: 'p.new' }] }, 201);
    }
    if (req.url().includes('/library/playlists')) return reply(r, { data: [], meta: { total: 0 } });
    const data = [1, 2, 3].map((n) => ({
      id: `i.${n}`, attributes: { name: `Tune ${n}`, artistName: 'Someone', albumName: 'Record', durationInMillis: 1000 },
    }));
    return reply(r, { data, meta: { total: 3 } });
  });
  return state;
}

/** A page that behaves like the MusicKit on music.apple.com. Replace SIGNED_IN with true or false. */
export const PLAYER = `<!doctype html><title>Apple Music</title><script>
  const songs = [1,2,3,4].map(n => ({ id: 'i.'+n, attributes: { name: 'Tune '+n, artistName: 'Someone', albumName: 'Record', durationInMillis: 1 } }));
  let list = ['i.1','i.2','i.1','i.3'], library = songs.map(s => s.id);
  window.calls = []; window.state = () => ({ list, library });
  // As seen on the real site: the method comes straight from the options (fetchOptions is ignored), status sits on the reply, and refusals resolve instead of throwing.
  const fail = status => ({ status, data: { errors: [{ status: String(status) }] }, errors: [{ status: String(status) }] });
  const ok = (data, status = 200) => ({ status, data });
  const rows = ids => ok({ data: ids.map(id => songs.find(s => s.id === id)), meta: { total: ids.length } });
  const music = { isAuthorized: SIGNED_IN, api: { async music(path, q, { method = 'GET', body } = {}) {
    calls.push(method + ' ' + path);
    if (method === 'DELETE') {
      if (window.refuse) return fail(window.refuse);
      const m = path.match(/^\\/v1\\/me\\/library\\/songs\\/(i\\.\\d)$/);
      if (m) { library = library.filter(x => x !== m[1]); list = list.filter(x => x !== m[1]); return ok(undefined, 204); }
      const p = path.match(/^\\/v1\\/me\\/library\\/playlists\\/p\\.mix\\/tracks\\?ids\\[library-songs\\]=(i\\.\\d)&mode=all$/);
      if (p) { list = list.filter(x => x !== p[1]); return ok(undefined, 204); }
      return fail(500);
    }
    if (method === 'POST' && path === '/v1/me/library/playlists/p.mix/tracks') { list.push(...JSON.parse(body).data.map(d => d.id)); return ok(undefined, 204); }
    if (path.startsWith('/v1/me/library/playlists/p.mix/tracks')) return rows(list);
    if (path.startsWith('/v1/me/library/playlists')) return ok({ data: [{ id: 'p.mix', attributes: { name: 'Mix', canEdit: true } }], meta: { total: 1 } });
    if (path.startsWith('/v1/me/library/songs')) return rows(library);
    return fail(404);
  } } };
  setTimeout(() => { window.MusicKit = { getInstance: () => music }; }, 300);
</script>`;
