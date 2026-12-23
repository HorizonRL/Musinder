import { useCallback, useEffect, useMemo, useState } from 'react';
import { albumsOf, artistsOf, inScope } from '../core/group';
import type { Playlist, Provider, Scope, Track } from '../core/types';
import { Art, Icon } from './icons';

const TABS = [
  ['playlist', 'Playlists'],
  ['library', 'Everything'],
  ['artist', 'Artists'],
  ['album', 'Albums'],
] as const;

interface Props {
  provider: Provider;
  library: Track[] | null;
  playlists: Playlist[] | null;
  onLibrary(t: Track[]): void;
  onPlaylists(p: Playlist[]): void;
  onOpen(scope: Scope, tracks: Track[]): void;
  onLeave(): void;
}

export const songs = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'song' : 'songs'}`;

export function Pick({ provider, library, playlists, onLibrary, onPlaylists, onOpen, onLeave }: Props) {
  const [tab, setTab] = useState<Scope['kind']>('playlist');
  const [query, setQuery] = useState('');
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [opening, setOpening] = useState('');
  const [error, setError] = useState('');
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

  const openPlaylist = useCallback(
    async (p: { id: string; name: string }) => {
      setOpening(p.id);
      setError('');
      try {
        onOpen({ kind: 'playlist', id: p.id, name: p.name }, await provider.playlistTracks(p.id));
      } catch (e) {
        setError((e as Error).message);
        setOpening('');
      }
    },
    [provider, onOpen],
  );

  return (
    <main className="pick">
      <header className="bar">
        <span className="wordmark">Musinder</span>
        <button className="btn small" onClick={onLeave}>
          {provider.id === 'demo' ? 'Exit demo' : `Disconnect ${provider.name}`}
        </button>
      </header>
      <h1>What are we cleaning up?</h1>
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
          ? `Songs you cut leave the playlist and stay in your ${provider.libraryName}.`
          : `Songs you cut are removed from your ${provider.libraryName}.`}
        {provider.id === 'apple' &&
          ' Apple often blocks apps from deleting. If that happens, Musinder makes a playlist that lets you finish the job in Apple Music.'}
      </p>

      {error && (
        <div className="notice bad" role="alert">
          {error}{' '}
          <button className="link" onClick={() => (missing ? setAttempt((n) => n + 1) : setError(''))}>
            {missing ? 'Try again' : 'Dismiss'}
          </button>
        </div>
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
          disabled={!library!.length}
          onClick={() => onOpen({ kind: 'library', id: 'all', name: provider.libraryName }, library!)}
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

      {!missing && tab !== 'library' && (
        <>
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
          {rows.length === 0 && (
            <p className="explain">{query ? `Nothing matches “${query}”.` : 'Nothing here yet.'}</p>
          )}
          <ul className="rows">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  disabled={!r.editable || opening !== ''}
                  onClick={() =>
                    tab === 'playlist'
                      ? openPlaylist(r)
                      : onOpen({ kind: tab, id: r.id, name: r.name }, inScope(library!, { kind: tab, id: r.id, name: r.name } as Scope))
                  }
                >
                  <Art src={r.art} />
                  <span className="row-text">
                    <strong>{r.name}</strong>
                    <span>
                      {opening === r.id
                        ? 'Opening'
                        : !r.editable
                          ? "Someone else's playlist, so it can't be edited"
                          : [r.detail, r.count !== undefined && songs(r.count)].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  {r.editable && <Icon name="right" />}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
