import { useCallback, useEffect, useMemo, useState } from 'react';
import { albumsOf, artistsOf, inScope, repeatsOf, sorted, type Order } from '../core/group';
import { same, type Batch, type Unfinished } from '../core/session';
import type { Playlist, Provider, Scope, Track } from '../core/types';
import { isDesktop, onPhone } from '../providers/desktop';
import { Art, Icon } from './icons';
import { Phone } from './Phone';
import { Removed } from './Removed';

const TABS = [
  ['playlist', 'Playlists'],
  ['library', 'Everything'],
  ['artist', 'Artists'],
  ['album', 'Albums'],
] as const;

const ORDERS: [Order, string][] = [
  ['listed', 'Songs as listed'],
  ['oldest', 'Oldest songs first'],
  ['newest', 'Newest songs first'],
  ['shuffled', 'Songs shuffled'],
];
const ORDER = 'musinder.order';
const savedOrder = () => ORDERS.find(([o]) => o === localStorage.getItem(ORDER))?.[0] ?? 'listed';

/** Where someone was on this screen, so coming back from a list lands in the same spot. */
export const place = { tab: 'playlist' as Scope['kind'], query: '', y: 0 };

interface Props {
  provider: Provider;
  library: Track[] | null;
  playlists: Playlist[] | null;
  unfinished: Unfinished[];
  history: Batch[];
  /** Whether a list has saved swipes. */
  seen(s: Scope): boolean;
  /** The list that was on screen before a reload. */
  reopen: Scope | null;
  onForget(s: Scope): () => void;
  onLibrary(t: Track[]): void;
  onPlaylists(p: Playlist[]): void;
  onOpen(scope: Scope, tracks: Track[]): void;
  onLeave(): void;
}

export const songs = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'song' : 'songs'}`;

export function Pick({ provider, library, playlists, unfinished, history, seen, reopen, onForget, onLibrary, onPlaylists, onOpen, onLeave }: Props) {
  const [tab, setTab] = useState<Scope['kind']>(place.tab);
  const [query, setQuery] = useState(place.query);
  Object.assign(place, { tab, query });
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
  const [order, setOrder] = useState<Order>(savedOrder);
  const [phone, setPhone] = useState(false);
  const [past, setPast] = useState(false);
  const [all, setAll] = useState(false);
  const [forgot, setForgot] = useState<{ name: string; back(): void } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const missing = tab === 'playlist' ? !playlists : !library;
  useEffect(() => {
    if (!missing) return;
    let live = true;
    setError('');
    setProgress(null);
    const load =
      tab === 'playlist'
        ? provider.playlists().then((p) => live && onPlaylists(p))
        : provider.library((a, b) => live && setProgress([a, b])).then((t) => live && onLibrary(t));
    load.catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
    // Artists, albums and "everything" share one load, so moving between them must not restart it.
  }, [provider, missing, tab === 'playlist', attempt]); // eslint-disable-line

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all =
      tab === 'playlist'
        ? (playlists ?? []).map((p) => ({ ...p, detail: undefined as string | undefined }))
        : tab === 'library' || !library
          ? []
          : (tab === 'artist' ? artistsOf(library) : albumsOf(library)).map((g) => ({ ...g, editable: true }));
    return q ? all.filter((r) => `${r.name} ${r.detail ?? ''}`.toLowerCase().includes(q)) : all;
  }, [tab, query, playlists, library]);

  const repeats = useMemo(() => (library ? repeatsOf(library) : []), [library]);

  const open = useCallback(
    async (scope: Scope) => {
      place.y = scrollY;
      setOpening(`${scope.kind}.${scope.id}`);
      setError('');
      setProgress(null);
      try {
        let tracks: Track[];
        if (scope.kind === 'playlist') tracks = await provider.playlistTracks(scope.id, (a, b) => setProgress([a, b]));
        else {
          const all = library ?? (await provider.library((a, b) => setProgress([a, b])));
          if (!library) onLibrary(all);
          tracks = inScope(all, scope);
        }
        // Copies of a song only make sense side by side.
        onOpen(scope, scope.id === 'repeats' ? tracks : sorted(tracks, order));
      } catch (e) {
        setError((e as Error).message);
        setOpening('');
      }
    },
    [provider, library, order, onOpen, onLibrary],
  );

  useEffect(() => {
    if (reopen) void open(reopen);
  }, []); // eslint-disable-line

  const status = (scope: Scope) => {
    const u = unfinished.find((x) => same(x.scope, scope));
    if (u) return u.decided < u.total ? `${(u.total - u.decided).toLocaleString()} left` : `${songs(u.cuts)} to review`;
    return seen(scope) && 'gone through';
  };

  return (
    <main className="pick">
      <header className="bar">
        <span className="wordmark">Musinder</span>
        <span className="row">
          {isDesktop && !onPhone && (
            <button className="btn small" onClick={() => setPhone(true)}>
              Use phone
            </button>
          )}
          {history.length > 0 && (
            <button className="btn small quiet" onClick={() => setPast(true)}>
              Removed
            </button>
          )}
          {/* The desktop app is always signed in through its Apple Music tab. */}
          {(!isDesktop || provider.id === 'demo') && (
            <button className="btn small quiet" onClick={onLeave}>
              {provider.id === 'demo' ? 'Exit demo' : 'Disconnect'}
            </button>
          )}
        </span>
      </header>
      {past && <Removed history={history} onClose={() => setPast(false)} />}
      {phone && <Phone onClose={() => setPhone(false)} />}
      <h1>What are we cleaning up?</h1>
      {forgot && (
        <p className="notice" role="status">
          Forgot your swipes in “{forgot.name}”.{' '}
          <button
            className="link"
            onClick={() => {
              forgot.back();
              setForgot(null);
            }}
          >
            Undo
          </button>
        </p>
      )}
      {unfinished.length > 0 && (
        <section className="unfinished" aria-labelledby="unfinished-title">
          <h2 id="unfinished-title">Pick up where you left off</h2>
          <ul>
            {unfinished.slice(0, all ? undefined : 3).map((u) => (
              <li key={`${u.scope.kind}.${u.scope.id}`}>
                <button disabled={opening !== ''} onClick={() => open(u.scope)}>
                  <strong>{u.scope.name}</strong>
                  <span>
                    {opening === `${u.scope.kind}.${u.scope.id}`
                      ? 'Opening'
                      : [u.decided < u.total && `${(u.total - u.decided).toLocaleString()} left`, u.cuts > 0 && `${songs(u.cuts)} waiting to be removed`]
                          .filter(Boolean)
                          .join(', ')}
                  </span>
                  <progress aria-hidden="true" value={u.decided} max={u.total} />
                </button>
                <button
                  className="forget"
                  aria-label={`Forget swipes in ${u.scope.name}`}
                  title="Forget these swipes"
                  disabled={opening !== ''}
                  onClick={() => setForgot({ name: u.scope.name, back: onForget(u.scope) })}
                >
                  <Icon name="cross" />
                </button>
              </li>
            ))}
          </ul>
          {unfinished.length > 3 && (
            <button className="link" onClick={() => setAll(!all)}>
              {all ? 'Show fewer' : `Show all ${unfinished.length}`}
            </button>
          )}
        </section>
      )}
      <div className="tabs" role="group" aria-label="Choose what to go through">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={tab === id}
            onClick={() => {
              setTab(id);
              setQuery('');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="explain">
        {tab === 'playlist'
          ? `Songs you cut leave the playlist. They stay in your ${provider.libraryName}.`
          : `Songs you cut leave your ${provider.libraryName}.`}
        {tab !== 'playlist' && provider.libraryNote && ` ${provider.libraryNote}`}
        {provider.pickNote && ` ${provider.pickNote}`}
      </p>

      <div className="toolbar">
        {tab !== 'library' && (
          <label className="search">
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search this list"
              placeholder="Search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}
        <label className="order">
          <span className="sr">Order</span>
          <select
            value={order}
            onChange={(e) => {
              const o = e.target.value as Order;
              setOrder(o);
              localStorage.setItem(ORDER, o);
            }}
          >
            {ORDERS.map(([o, label]) => (
              <option key={o} value={o}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className="notice bad" role="alert">
          {error}{' '}
          <button className="link" onClick={() => (missing ? setAttempt((n) => n + 1) : setError(''))}>
            {missing ? 'Try again' : 'Dismiss'}
          </button>
        </div>
      )}

      {opening && (
        <p className="opening" role="status">
          {progress ? `Opening, ${progress[0].toLocaleString()} of ${songs(progress[1])}` : 'Opening'}
        </p>
      )}

      {missing && !error && (
        <div className="loading" role="status">
          <progress value={progress?.[0]} max={progress?.[1] || 1} />
          {progress ? `Loading ${progress[0].toLocaleString()} of ${songs(progress[1])}` : 'Loading'}
        </div>
      )}

      {!missing && tab === 'library' && (
        <button
          className="everything"
          disabled={!library!.length || opening !== ''}
          onClick={() => open({ kind: 'library', id: 'all', name: provider.libraryName })}
        >
          <span className="mosaic" aria-hidden="true">
            {[...new Set(library!.map((t) => t.art))].slice(0, 12).map((a, i) => (
              <Art key={i} src={a} />
            ))}
          </span>
          <span className="everything-text">
            <strong>{library!.length ? `Go through all ${songs(library!.length)}` : 'Your library is empty'}</strong>
            <span>Your place is saved, so you can stop any time.</span>
          </span>
        </button>
      )}

      {!missing && tab === 'library' && repeats.length > 0 && (
        <ul className="rows repeats">
          <li>
            <button disabled={opening !== ''} onClick={() => open({ kind: 'library', id: 'repeats', name: 'Possible repeats' })}>
              <Art src={repeats[0]!.art} />
              <span className="row-text">
                <strong>Possible repeats</strong>
                <span>{songs(repeats.length)} that look saved more than once</span>
              </span>
              <Icon name="right" />
            </button>
          </li>
        </ul>
      )}

      {!missing && tab !== 'library' && (
        <>
          {rows.length === 0 && (
            <p className="explain">{query ? `Nothing matches “${query}”.` : 'Nothing here yet.'}</p>
          )}
          <ul className={tab === 'artist' ? 'rows' : 'wall'}>
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  disabled={!r.editable || opening !== ''}
                  onClick={() => open({ kind: tab, id: r.id, name: r.name })}
                >
                  <Art src={r.art} />
                  <span className="row-text">
                    <strong>{r.name}</strong>
                    <span>
                      {opening === `${tab}.${r.id}`
                        ? 'Opening'
                        : !r.editable
                          ? "Someone else's playlist, so it can't be edited"
                          : [r.detail, r.count !== undefined && songs(r.count), status({ kind: tab, id: r.id, name: r.name })]
                              .filter(Boolean)
                              .join(', ')}
                    </span>
                  </span>
                  {tab === 'artist' && <Icon name="right" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
