import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { withoutTracks } from '../core/group';
import {
  loadDecisions,
  loadHistory,
  loadUnfinished,
  noteUnfinished,
  same,
  saveDecisions,
  saveHistory,
  saveUnfinished,
  split,
  type Decisions,
} from '../core/session';
import type { Playlist, Provider, RemoveResult, Scope, ServiceId, Track } from '../core/types';
import { connectApple } from '../providers/apple';
import { connectAppleWeb, isExtension } from '../providers/appleWeb';
import { connectDesktop, isDesktop } from '../providers/desktop';
import { appleToken, spotifyClientId } from '../providers/config';
import { createDemo } from '../providers/demo';
import { createSpotify } from '../providers/spotify';
import { finishSpotifyLogin, hasSpotifyTokens, startSpotifyLogin } from '../providers/spotifyAuth';
import { Connect } from './Connect';
import { Pick, place } from './Pick';
import { Review } from './Review';
import { Setup } from './Setup';
import { Swipe } from './Swipe';

const SERVICE = 'musinder.service';

export type View = 'connect' | 'pick' | 'swipe' | 'review';
export interface Deck {
  scope: Scope;
  tracks: Track[];
}
export interface Outcome extends RemoveResult {
  before: Track[];
}

const viewFromHash = (): View => {
  const h = location.hash.slice(2);
  return h === 'pick' || h === 'swipe' || h === 'review' ? h : 'connect';
};
const LEVEL = { connect: 0, pick: 0, swipe: 1, review: 2 };
const depth = (): number => history.state?.depth ?? 0;
const enterView = (v: View) => history.pushState({ depth: depth() + 1 }, '', `#/${v}`);
/** Going up a level steps back in the browser's history, so its back button never returns to a screen already left. */
export const go = (v: View) => {
  const up = LEVEL[viewFromHash()] - LEVEL[v];
  if (up > 0 && depth() >= up) return history.go(-up);
  if (up < 0) enterView(v);
  else history.replaceState(history.state, '', v === 'connect' ? location.pathname : `#/${v}`);
  dispatchEvent(new PopStateEvent('popstate'));
};

const deckKey = (p: Provider, s: Scope) => `musinder.deck.${p.id}.${p.account}.${s.kind}.${s.id}`;

const unfinishedKey = (p: Provider) => `musinder.unfinished.${p.id}.${p.account}`;
const historyKey = (p: Provider) => `musinder.removed.${p.id}.${p.account}`;

// The list on screen, so a reload carries on in it. Phones reload pages that were in the background.
const OPEN = 'musinder.open';
const lastOpen = (): { service: ServiceId; scope: Scope } | null => {
  try {
    return LEVEL[viewFromHash()] ? JSON.parse(sessionStorage.getItem(OPEN) ?? 'null') : null;
  } catch {
    return null;
  }
};

// Runs once per page load, because the code Spotify sends back can only be used once.
let resumed: Promise<Provider | null> | null = null;
const resume = () =>
  (resumed ??= (async () => {
    // A link can open the demo directly.
    if (new URLSearchParams(location.search).has('demo')) return createDemo();
    if (isDesktop && localStorage.getItem(SERVICE) !== 'demo') return connectDesktop(true);
    if (await finishSpotifyLogin()) localStorage.setItem(SERVICE, 'spotify');
    const last = localStorage.getItem(SERVICE);
    if (last === 'spotify' && hasSpotifyTokens()) return createSpotify();
    if (last === 'apple' && isExtension) return connectAppleWeb(true);
    if (last === 'apple' && appleToken()) return connectApple(true);
    if (last === 'demo') return createDemo();
    return null;
  })());

export function App() {
  const [view, setView] = useState<View>(viewFromHash);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [starting, setStarting] = useState(true);
  const [resuming, setResuming] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState<'spotify' | 'apple' | null>(null);
  const [library, setLibrary] = useState<Track[] | null>(null);
  const [playlists, setPlaylists] = useState<Playlist[] | null>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [decisions, setDecisions] = useState<Decisions>([]);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reopen, setReopen] = useState(lastOpen);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const main = useRef<HTMLDivElement>(null);
  const removing = useRef(false);

  useEffect(() => {
    const on = () => {
      // Leaving now would hide what is being removed.
      if (removing.current && viewFromHash() !== 'review') enterView('review');
      setView(viewFromHash());
    };
    addEventListener('popstate', on);
    return () => removeEventListener('popstate', on);
  }, []);

  const enter = useCallback((p: Provider) => {
    localStorage.setItem(SERVICE, p.id);
    setProvider(p);
    setLibrary(null);
    setPlaylists(null);
    setDeck(null);
    setError('');
    if (!LEVEL[viewFromHash()]) go('pick');
  }, []);

  useEffect(() => {
    resume()
      .then((p) => p && enter(p))
      .catch((e: Error) => setError(e.message))
      .finally(() => {
        setStarting(false);
        setResuming(false);
      });
  }, [enter]);

  // A reload or a stale link can point at a screen whose data is gone.
  const shown: View = !provider ? 'connect' : view === 'connect' || !deck ? 'pick' : view;

  useEffect(() => {
    scrollTo(0, shown === 'pick' ? place.y : 0);
    main.current?.focus({ preventScroll: true });
    if (shown !== 'review') setOutcome(null);
  }, [shown]);
  const name = deck?.scope.name;
  useEffect(() => {
    document.title = (shown === 'swipe' || shown === 'review') && name ? `${name} – Musinder` : 'Musinder';
  }, [shown, name]);

  async function connect(id: ServiceId) {
    setError('');
    if (id === 'demo') return enter(createDemo());
    if (id === 'spotify' && !spotifyClientId()) return setSetup('spotify');
    if (id === 'apple' && !isExtension && !isDesktop && !appleToken()) return setSetup('apple');
    setStarting(true);
    try {
      if (id === 'spotify') await startSpotifyLogin();
      else {
        const p = await (isDesktop
          ? connectDesktop(false, () => setWaiting(true))
          : isExtension
            ? connectAppleWeb()
            : connectApple());
        if (p) enter(p);
        setStarting(false);
      }
    } catch (e) {
      setError((e as Error).message || 'Sign-in did not finish. Try again.');
      setStarting(false);
    } finally {
      setWaiting(false);
    }
  }

  async function leave() {
    localStorage.removeItem(SERVICE);
    Object.assign(place, { tab: 'playlist', query: '', y: 0 });
    try {
      await provider?.signOut();
    } finally {
      setProvider(null);
      go('connect');
    }
  }

  function update(d: Decisions, target = deck) {
    setDecisions(d);
    if (!provider || !target) return;
    saveDecisions(deckKey(provider, target.scope), d);
    const { kept, removed } = split(target.tracks, d);
    const now = { scope: target.scope, total: target.tracks.length, decided: kept.length + removed.length, cuts: removed.length };
    saveUnfinished(unfinishedKey(provider), noteUnfinished(loadUnfinished(unfinishedKey(provider)), now));
  }

  function open(scope: Scope, tracks: Track[]) {
    const known = new Set(tracks.map((t) => t.id));
    setDeck({ scope, tracks });
    setReopen(null);
    sessionStorage.setItem(OPEN, JSON.stringify({ service: provider!.id, scope }));
    setDecisions(loadDecisions(deckKey(provider!, scope)).filter(([id]) => known.has(id)));
    setOutcome(null);
    if (!LEVEL[viewFromHash()]) go('swipe');
  }

  /** Drop a list's swipes. Returns a way to bring them back. */
  function forget(scope: Scope) {
    const [all, saved] = [loadUnfinished(unfinishedKey(provider!)), loadDecisions(deckKey(provider!, scope))];
    saveUnfinished(unfinishedKey(provider!), all.filter((u) => !same(u.scope, scope)));
    saveDecisions(deckKey(provider!, scope), []);
    refresh();
    return () => {
      saveUnfinished(unfinishedKey(provider!), all);
      saveDecisions(deckKey(provider!, scope), saved);
      refresh();
    };
  }

  function applied(result: RemoveResult) {
    if (!deck) return;
    setOutcome({ ...result, before: deck.tracks });
    if (!result.removed.length) return;
    const from = deck.scope.kind === 'playlist' ? deck.scope.name : provider!.libraryName;
    const batch = { at: new Date().toISOString(), from, songs: result.removed.map((t): [string, string] => [t.title, t.artists[0]?.name ?? '']) };
    saveHistory(historyKey(provider!), [batch, ...loadHistory(historyKey(provider!))]);
    const gone = new Set(result.removed.map((t) => t.id));
    const rest = { ...deck, tracks: withoutTracks(deck.tracks, result.removed) };
    setDeck(rest);
    update(decisions.filter(([id]) => !gone.has(id)), rest);
    if (deck.scope.kind === 'playlist') setPlaylists(null);
    else setLibrary((l) => l && withoutTracks(l, result.removed));
  }

  function restored() {
    if (!deck || !outcome) return;
    saveHistory(historyKey(provider!), loadHistory(historyKey(provider!)).slice(1));
    setDeck({ ...deck, tracks: outcome.before });
    setPlaylists(null);
    setLibrary(null);
    go('swipe');
  }

  return (
    <div className={`app view-${shown}`} ref={main} tabIndex={-1}>
      {shown === 'connect' && <Connect resuming={resuming} busy={starting} waiting={waiting} error={error} onConnect={connect} onSetup={setSetup} />}
      {shown === 'pick' && provider && (
        <Pick
          provider={provider}
          library={library}
          playlists={playlists}
          unfinished={loadUnfinished(unfinishedKey(provider))}
          history={loadHistory(historyKey(provider))}
          seen={(s) => localStorage.getItem(deckKey(provider, s)) !== null}
          reopen={reopen?.service === provider.id ? reopen.scope : null}
          onForget={forget}
          onLibrary={setLibrary}
          onPlaylists={setPlaylists}
          onOpen={open}
          onLeave={leave}
        />
      )}
      {shown === 'swipe' && provider && deck && (
        <Swipe key={deckKey(provider, deck.scope)} provider={provider} deck={deck} decisions={decisions} onChange={update} />
      )}
      {shown === 'review' && provider && deck && (
        <Review
          provider={provider}
          deck={deck}
          decisions={decisions}
          outcome={outcome}
          removed={split(deck.tracks, decisions).removed}
          onChange={update}
          onApplied={applied}
          onRemoving={(on) => (removing.current = on)}
          onRestored={restored}
        />
      )}
      {setup && (
        <Setup
          service={setup}
          onClose={() => setSetup(null)}
          onSaved={() => {
            const s = setup;
            setSetup(null);
            void connect(s);
          }}
        />
      )}
    </div>
  );
}
