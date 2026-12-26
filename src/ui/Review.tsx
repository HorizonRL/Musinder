import { useState } from 'react';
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
}

export function Review({ provider, deck, decisions, removed, outcome, onChange, onApplied, onRestored }: Props) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [made, setMade] = useState('');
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

  const apply = () =>
    run('Removing', async () =>
      onApplied(await provider.remove(deck.scope, removed, (a, b) => setBusy(`Removed ${a} of ${b}`))),
    );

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
            <p className="notice bad">
              {songs(outcome.failed.length)} couldn't be removed. {outcome.message} They're still marked as cut, so you can try
              again.
            </p>
          )}
          {problem}
          <div className="row">
            {outcome.failed.length > 0 && (
              <button className="btn solid" disabled={!!busy} onClick={apply}>
                {busy || 'Try the rest again'}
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
            {provider.restore && (
              <button
                className="btn"
                disabled={!!busy}
                onClick={() =>
                  run('Putting them back', async () => {
                    await provider.restore!(deck.scope, outcome.removed);
                    onRestored();
                  })
                }
              >
                {busy || 'Put them back'}
              </button>
            )}
          </div>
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
              !provider.restore && "Musinder can't put them back afterwards.",
              'Press Keep to spare one.',
            ]
              .filter(Boolean)
              .join(' ')
          : 'Songs you swipe left on will show up here.'}
      </p>
      {outcome?.message && <p className="notice bad" role="alert">{outcome.message}</p>}
      {problem}
      <ul className="rows">
        {removed.map((t) => (
          <li key={t.id} className="cut-row">
            <Art src={t.art} />
            <span className="row-text">
              <strong>{t.title}</strong>
              <span>{t.artists.map((a) => a.name).join(', ')}</span>
            </span>
            <button className="btn small" disabled={!!busy} aria-label={`Keep ${t.title}`} onClick={() => onChange(change(decisions, t.id, 'keep'))}>
              Keep
            </button>
          </li>
        ))}
      </ul>
      <div className="confirm">
        {removed.length ? (
          <button className="btn danger" disabled={!!busy} onClick={apply}>
            {busy || `Remove ${songs(removed.length)}`}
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
