import { useEffect, useMemo, useRef, useState } from 'react';
import { decide, decideAll, split, undo, type Decisions, type Verdict } from '../core/session';
import type { Provider, Track } from '../core/types';
import { go, type Deck } from './App';
import { Behind, Card, Leaving, type Exit } from './Card';
import { Art, Icon } from './icons';
import { canListen, Listen } from './Listen';

/** A cover shrunk to a few pixels. Stretched over the screen it blurs by itself, which costs far less than a filter. */
function Light({ src }: { src: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const draw = ref.current?.getContext('2d');
      if (!draw) return;
      draw.imageSmoothingQuality = 'high';
      draw.drawImage(img, 0, 0, 3, 3);
      setReady(true);
    };
    img.src = src;
    return () => void (img.onload = null);
  }, [src]);
  return <canvas ref={ref} width={3} height={3} className={ready ? 'lit' : ''} />;
}

/** Lights the whole screen with the current cover. The last cover stays underneath while the next fades in. */
function Wash({ art }: { art?: string }) {
  const [layers, setLayers] = useState<(string | undefined)[]>([art]);
  useEffect(() => setLayers((l) => (l.at(-1) === art ? l : [l.at(-1), art])), [art]);
  return (
    <div className="wash" aria-hidden="true">
      {layers.map((src) => src && <Light key={src} src={src} />)}
    </div>
  );
}

const LISTEN = 'musinder.listen';
const cuts = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'cut' : 'cuts'}`;

const Pile = ({ label, side, tracks }: { label: string; side: Verdict; tracks: Track[] }) => (
  <aside className={`pile ${side}`} aria-label={`${label}: ${tracks.length}`}>
    <p>
      <strong>{tracks.length}</strong> {label}
    </p>
    <ul>
      {tracks
        .slice(-5)
        .reverse()
        .map((t) => (
          <li key={t.id}>
            <Art src={t.art} />
            <span>{t.title}</span>
          </li>
        ))}
    </ul>
  </aside>
);

interface Props {
  provider: Provider;
  deck: Deck;
  decisions: Decisions;
  onChange(d: Decisions): void;
}

export function Swipe({ provider, deck, decisions, onChange }: Props) {
  const [exits, setExits] = useState<Exit[]>([]);
  const [listening, setListening] = useState(() => canListen(provider) && localStorage.getItem(LISTEN) === 'on');
  const [returning, setReturning] = useState<Verdict>();
  const [asking, setAsking] = useState(false);
  const n = useRef(0);

  const { kept, removed, left } = useMemo(() => split(deck.tracks, decisions), [deck.tracks, decisions]);
  const top = left[0];
  // Fetch the next covers early, so fast swiping doesn't reach a blank card.
  useEffect(() => {
    for (const t of left.slice(2, 5)) if (t.art) new Image().src = t.art;
  }, [left]);
  // Input can arrive faster than the screen redraws. Always act on the latest decisions, never on the last
  // ones drawn, or two quick presses would both land on the same song.
  const latest = useRef(decisions);
  latest.current = decisions;
  const commit = (d: Decisions) => {
    latest.current = d;
    onChange(d);
  };
  const where = deck.scope.kind === 'playlist' ? 'this playlist' : `your ${provider.libraryName}`;

  // Within a mixed list, offer to settle everything left by this artist in one go.
  const artist = deck.scope.kind === 'artist' || deck.scope.kind === 'album' || deck.scope.id === 'repeats' ? undefined : top?.artists[0];
  const group = useMemo(() => (artist ? left.filter((t) => t.artists[0]?.id === artist.id) : []), [left, artist?.id]); // eslint-disable-line
  const chooseAll = (v: Verdict) => {
    // Already decided by a quicker input, so this list is out of date.
    if (!top || latest.current !== decisions) return;
    setExits((e) => [...e.slice(-3), { key: n.current++, track: top, verdict: v, x: 0, y: 0 }]);
    setReturning(undefined);
    commit(decideAll(decisions, group.map((t) => t.id), v));
  };

  const choose = (v: Verdict, x = 0, y = 0) => {
    const next = split(deck.tracks, latest.current).left[0];
    if (!next) return;
    navigator.vibrate?.(12);
    setExits((e) => [...e.slice(-3), { key: n.current++, track: next, verdict: v, x, y }]);
    setReturning(undefined);
    commit(decide(latest.current, next.id, v));
  };
  const back = () => {
    const last = latest.current.at(-1);
    if (!last) return;
    setAsking(false);
    setReturning(last[1]);
    commit(undo(latest.current));
  };

  const listen = () => {
    localStorage.setItem(LISTEN, listening ? 'off' : 'on');
    setListening(!listening);
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        return back();
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as Element).closest?.('audio, input')) return;
      if (e.key === 'ArrowLeft') choose('remove');
      else if (e.key === 'ArrowRight') choose('keep');
      else if (e.key === 'ArrowUp' || e.key === 'Backspace') back();
      else if (e.key === ' ' && canListen(provider) && !(e.target as Element).closest?.('button, a')) listen();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  });

  return (
    <main className="swipe">
      <Wash art={top?.art} />
      <header className="bar">
        <button className="btn small round" aria-label="Back to the list" onClick={() => go('pick')}>
          <Icon name="back" />
        </button>
        <div className="deck-name">
          <h1>{deck.scope.name}</h1>
          <p>{top ? `${left.length.toLocaleString()} left` : deck.tracks.length ? 'All done' : 'Empty'}</p>
        </div>
        {top && removed.length > 0 ? (
          <button className="btn small" onClick={() => go('review')}>
            Review {cuts(removed.length)}
          </button>
        ) : (
          <span className="btn small round placeholder" aria-hidden="true" />
        )}
      </header>
      <progress className="deck-progress" aria-label="Songs decided" value={kept.length + removed.length} max={deck.tracks.length || 1} />

      <div className="table">
        <Pile label="cut" side="remove" tracks={removed} />
        <div className="stage">
          {left[1] && <Behind key={left[1].id} track={left[1]} />}
          {top ? (
            <Card key={top.id} track={top} returning={returning} onDecide={choose} />
          ) : (
            <div className="done">
              <h2>{deck.tracks.length ? "That's every song." : 'No songs here.'}</h2>
              {deck.tracks.length > 0 && (
                <p>
                  You kept {kept.length.toLocaleString()} and cut {removed.length.toLocaleString()}.
                </p>
              )}
              {removed.length > 0 ? (
                <button className="btn solid" onClick={() => go('review')}>
                  Review {cuts(removed.length)}
                </button>
              ) : (
                <button className="btn solid" onClick={() => go('pick')}>
                  Pick something else
                </button>
              )}
              {decisions.length > 0 && !asking && (
                <div className="row">
                  <button className="btn small" onClick={back}>
                    Undo last swipe
                  </button>
                  <button className="btn small" onClick={() => setAsking(true)}>
                    Start over
                  </button>
                </div>
              )}
              {asking && (
                <div className="ask" role="group" aria-labelledby="ask-title">
                  <p id="ask-title">
                    Forget all {decisions.length.toLocaleString()} {decisions.length === 1 ? 'swipe' : 'swipes'} in this list?
                  </p>
                  <div className="row">
                    <button className="btn small" autoFocus onClick={() => setAsking(false)}>
                      Don't forget
                    </button>
                    <button
                      className="btn small danger"
                      onClick={() => {
                        setAsking(false);
                        commit([]);
                      }}
                    >
                      Forget and start over
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          {exits.map((e) => (
            <Leaving key={e.key} exit={e} onDone={(k) => setExits((x) => x.filter((i) => i.key !== k))} />
          ))}
        </div>
        <Pile label="kept" side="keep" tracks={kept} />
      </div>

      <p className="sr" aria-live="polite">
        {top && `${top.title} by ${top.artists.map((a) => a.name).join(', ')}`}
      </p>

      {top && (
        <div className="controls">
          <button className="act cut" aria-label={`Cut from ${where}`} onClick={() => choose('remove')}>
            <Icon name="cross" />
            Cut <kbd className="keys-only">←</kbd>
          </button>
          <button className="act minor" aria-label="Undo last swipe" title="Undo (↑)" disabled={!decisions.length} onClick={back}>
            <Icon name="undo" />
          </button>
          {canListen(provider) && (
            <button className="act minor" aria-label="Play songs as they come up" title="Play songs as they come up (space)" aria-pressed={listening} onClick={listen}>
              <Icon name="sound" />
            </button>
          )}
          <button className="act keep" aria-label="Keep" onClick={() => choose('keep')}>
            <Icon name="check" />
            Keep <kbd className="keys-only">→</kbd>
          </button>
        </div>
      )}
      {top && artist && (
        <p className="batch">
          {group.length > 1 && (
            <>
              <span>
                {group.length} left by {artist.name}
              </span>
              <button className="btn small" onClick={() => chooseAll('remove')}>
                Cut all
              </button>
              <button className="btn small" onClick={() => chooseAll('keep')}>
                Keep all
              </button>
            </>
          )}
        </p>
      )}
      {top && listening && <Listen provider={provider} track={top} />}
      {top && <p className="hint">Nothing is removed until you review your cuts.</p>}
    </main>
  );
}
