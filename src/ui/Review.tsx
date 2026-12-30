import { useEffect, useRef, useState } from 'react';
import { change, split, type Decisions } from '../core/session';
import type { Provider, RemoveResult, Track } from '../core/types';
import { go, type Deck, type Outcome } from './App';
import { Art, Icon } from './icons';
import { songs } from './Pick';

interface Props {
  provider: Provider;
  deck: Deck;
  decisions: Decisions;
  removed: Track[];
  outcome: Outcome | null;
  onChange(d: Decisions): void;
  onApplied(r: RemoveResult): void;
  onRestored(): void;
  onRemoving(on: boolean): void;
}

export function Review({ provider, deck, decisions, removed, outcome, onChange, onApplied, onRestored, onRemoving }: Props) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [made, setMade] = useState('');
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);
  // Songs kept here stay in view, so a wrong tap can be taken back.
  const [listed] = useState(removed);
  const still = new Set(deck.tracks.map((t) => t.id));
  const cut = new Set(removed.map((t) => t.id));
  const rows = listed.filter((t) => still.has(t.id));
  const restore = provider.restore(deck.scope);
  const left = split(deck.tracks, decisions).left.length;
  const playlist = deck.scope.kind === 'playlist';
  const from = playlist ? `“${deck.scope.name}”` : `your ${provider.libraryName}`;

  async function run(label: string, job: () => Promise<void>) {
    setBusy(label);
    setError('');
    try {
      await job();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }

  const apply = async () => {
    stop.current = false;
    setStopping(false);
    setProgress([0, removed.length]);
    onRemoving(true);
    await run('Removing', async () =>
      onApplied(await provider.remove(deck.scope, removed, (a, b) => setProgress([a, b]), () => stop.current)),
    );
    onRemoving(false);
    setProgress(null);
  };
  useEffect(() => {
    if (!progress) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [!progress]); // eslint-disable-line

  const header = (
    <header className="bar">
      <button className="btn small round" aria-label="Back to swiping" disabled={!!busy} onClick={() => go('swipe')}>
        <Icon name="back" />
      </button>
      <span className="deck-name">{deck.scope.name}</span>
      <span className="btn small round placeholder" aria-hidden="true" />
    </header>
  );
  const problem = error && (
    <p className="notice bad" role="alert">
      {error}
    </p>
  );

  if (progress) {
    return (
      <main className="review">
        <header className="bar">
          <span className="btn small round placeholder" aria-hidden="true" />
          <span className="deck-name">{deck.scope.name}</span>
          <span className="btn small round placeholder" aria-hidden="true" />
        </header>
        <div className="result">
          <h1>
            Removing {progress[0].toLocaleString()} of {songs(progress[1])}
          </h1>
          <progress aria-label="Songs removed" value={progress[0]} max={progress[1]} />
          <p>Keep Musinder open until this finishes.</p>
          <button
            className="btn"
            disabled={stopping}
            onClick={() => {
              stop.current = true;
              setStopping(true);
            }}
          >
            {stopping ? 'Stopping' : 'Stop'}
          </button>
        </div>
      </main>
    );
  }

  if (outcome?.unsupported && removed.length) {
    return (
      <main className="review">
        {header}
        {made ? (
          <div className="result" role="status">
            <h1>“{made}” is in your Apple Music.</h1>
            <p>
              {playlist
                ? `It has everything from ${from} except the ${songs(removed.length)} you cut. Check it, then delete the original playlist yourself if you no longer want it.`
                : `It holds the ${songs(removed.length)} you cut. In Apple Music on a computer, open it, select every song, then right-click and choose Delete from Library.`}
            </p>
            <button className="btn solid" onClick={() => go('pick')}>
              Clean up something else
            </button>
          </div>
        ) : (
          <div className="result">
            <h1>Apple didn't allow the removal.</h1>
            <p>
              Nothing has changed.{' '}
              {playlist
                ? `Musinder can make a new playlist called “${deck.scope.name} (cleaned)” without the ${songs(removed.length)} you cut. The original stays as it is.`
                : `Musinder can put the ${songs(removed.length)} you cut into one playlist, so you can select them all and delete them in Apple Music in one go.`}
            </p>
            {problem}
            <button
              className="btn solid"
              disabled={!!busy}
              onClick={() => run('Making playlist', async () => setMade(await provider.fallback!(deck.scope, deck.tracks, removed)))}
            >
              {busy || (playlist ? 'Make the cleaned playlist' : 'Make the playlist')}
            </button>
          </div>
        )}
      </main>
    );
  }

  if (outcome?.removed.length) {
    return (
      <main className="review">
        {header}
        <div className="result" role="status">
          <div className="gone" aria-hidden="true">
            {outcome.removed.slice(-5).map((t) => (
              <Art key={t.id} src={t.art} />
            ))}
          </div>
          <h1>
            {songs(outcome.removed.length)} removed from {from}.
          </h1>
          {outcome.failed.length > 0 && (
            <p className={outcome.stopped ? 'notice' : 'notice bad'}>
              {outcome.stopped
                ? `You stopped before the last ${songs(outcome.failed.length)}. They're still marked as cut.`
                : `${songs(outcome.failed.length)} couldn't be removed. ${outcome.message} They're still marked as cut, so you can try again.`}
            </p>
          )}
          {problem}
          <div className="row">
            {outcome.failed.length > 0 && (
              <button className="btn solid" disabled={!!busy} onClick={apply}>
                {outcome.stopped ? 'Remove the rest' : 'Try the rest again'}
              </button>
            )}
            {left > 0 && (
              <button className={outcome.failed.length ? 'btn' : 'btn solid'} disabled={!!busy} onClick={() => go('swipe')}>
                Keep swiping, {left.toLocaleString()} left
              </button>
            )}
            <button className={left > 0 || outcome.failed.length ? 'btn' : 'btn solid'} disabled={!!busy} onClick={() => go('pick')}>
              Clean up something else
            </button>
            {restore && (
              <button
                className="btn"
                disabled={!!busy}
                onClick={() =>
                  run('Putting them back', async () => {
                    await restore(outcome.removed);
                    onRestored();
                  })
                }
              >
                {busy || 'Put them back'}
              </button>
            )}
          </div>
          {restore && provider.restoreNote && <p className="fine">{provider.restoreNote}</p>}
          {!restore && <p className="fine">The list is saved under Removed, on the first screen.</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="review">
      {header}
      <h1>{removed.length ? `Remove ${songs(removed.length)}?` : 'Nothing to remove.'}</h1>
      <p className="explain">
        {removed.length
          ? [
              `These will leave ${from}.`,
              !playlist && provider.libraryNote,
              !restore && "Musinder can't put them back afterwards.",
              'Press Keep to spare one.',
            ]
              .filter(Boolean)
              .join(' ')
          : rows.length
            ? "You're keeping all of these."
            : 'Songs you swipe left on will show up here.'}
      </p>
      {outcome?.message && <p className="notice bad" role="alert">{outcome.message}</p>}
      {problem}
      <ul className="rows">
        {rows.map((t) => (
          <li key={t.id} className={cut.has(t.id) ? 'cut-row' : 'cut-row spared'}>
            <Art src={t.art} />
            <span className="row-text">
              <strong>{t.title}</strong>
              <span>{cut.has(t.id) ? t.artists.map((a) => a.name).join(', ') : 'Keeping this one'}</span>
            </span>
            <button
              className="btn small"
              aria-label={cut.has(t.id) ? `Keep ${t.title}` : `Cut again: ${t.title}`}
              onClick={() => onChange(change(decisions, t.id, cut.has(t.id) ? 'keep' : 'remove'))}
            >
              {cut.has(t.id) ? 'Keep' : 'Cut again'}
            </button>
          </li>
        ))}
      </ul>
      <div className="confirm">
        {removed.length ? (
          <button className="btn danger" onClick={apply}>
            Remove {songs(removed.length)}
          </button>
        ) : (
          <button className="btn solid" onClick={() => go('swipe')}>
            Back to swiping
          </button>
        )}
      </div>
    </main>
  );
}
