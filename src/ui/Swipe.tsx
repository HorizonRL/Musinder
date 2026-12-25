import { useEffect, useMemo, useRef, useState } from 'react';
import { decide, decideAll, split, undo, type Decisions, type Verdict } from '../core/session';
import type { Provider, Track } from '../core/types';
import { go, type Deck } from './App';
import { Behind, Card, Leaving, type Exit } from './Card';
import { Art, Icon } from './icons';
import { canListen, Listen } from './Listen';
import { songs } from './Pick';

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
  const [listening, setListening] = useState(false);
  const [returning, setReturning] = useState<Verdict>();
  const n = useRef(0);

  const { kept, removed, left } = useMemo(() => split(deck.tracks, decisions), [deck.tracks, decisions]);
  const top = left[0];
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
    setReturning(last[1]);
    commit(undo(latest.current));
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as Element).closest?.('audio, input')) return;
      if (e.key === 'ArrowLeft') choose('remove');
      else if (e.key === 'ArrowRight') choose('keep');
      else if (e.key === 'ArrowUp' || e.key === 'Backspace') back();
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  });

  return (
    <main className="swipe">
      <header className="bar">
        <button className="btn small round" aria-label="Back to the list" onClick={() => go('pick')}>
          <Icon name="back" />
        </button>
        <div className="deck-name">
          <h1>{deck.scope.name}</h1>
          <p>{top ? `${left.length.toLocaleString()} left` : 'All done'}</p>
        </div>
        <button className="btn small" disabled={!removed.length} onClick={() => go('review')}>
          Review {removed.length} cut
        </button>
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
                  Review {songs(removed.length)}
                </button>
              ) : (
                <button className="btn solid" onClick={() => go('pick')}>
                  Pick something else
                </button>
              )}
              {decisions.length > 0 && (
                <button className="link" onClick={() => onChange([])}>
                  Start this one over
                </button>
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
          </button>
          <button className="act minor" aria-label="Undo last swipe" disabled={!decisions.length} onClick={back}>
            <Icon name="undo" />
          </button>
          {canListen(provider) && (
            <button className="act minor" aria-label="Play songs as they come up" aria-pressed={listening} onClick={() => setListening(!listening)}>
              <Icon name="sound" />
            </button>
          )}
          <button className="act keep" aria-label="Keep" onClick={() => choose('keep')}>
            <Icon name="check" />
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
              <button className="link" onClick={() => chooseAll('remove')}>
                Cut all
              </button>
              <button className="link" onClick={() => chooseAll('keep')}>
                Keep all
              </button>
            </>
          )}
        </p>
      )}
      {top && listening && <Listen provider={provider} track={top} />}
      {top && (
        <p className="hint">
          <span className="touch-only">Nothing is removed until you review your cuts.</span>
          <span className="keys-only">
            <kbd>←</kbd> cut <kbd>→</kbd> keep <kbd>↑</kbd> undo. Nothing is removed until you review your cuts.
          </span>
        </p>
      )}
    </main>
  );
}
