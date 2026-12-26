import type { ServiceId } from '../core/types';
import { isExtension } from '../providers/appleWeb';
import { isDesktop, onPhone } from '../providers/desktop';
import { demoTracks } from '../providers/demo';

const fan = ['Side C', 'Pick Your Own', 'Low Season'].map((n) => demoTracks.find((t) => t.album.name === n)!.art);

interface Props {
  /** Picking up the last session. There is nothing to choose yet. */
  resuming: boolean;
  busy: boolean;
  /** The person has to sign in on Apple's page before anything else happens. */
  waiting: boolean;
  error: string;
  onConnect(id: ServiceId): void;
  onSetup(s: 'spotify' | 'apple'): void;
}

export const Connect = ({ resuming, busy, waiting, error, onConnect, onSetup }: Props) => (
  <main className="connect">
    <div className="fan" aria-hidden="true">
      {fan.map((src) => (
        <img key={src} src={src} alt="" />
      ))}
    </div>
    <div className="connect-text">
      <p className="wordmark">Musinder</p>
      <h1>Keep it or cut it.</h1>
      <p className="lede">Go through your music one song at a time. Swipe right to keep it, left to remove it.</p>
      {error && (
        <p className="notice bad" role="alert">
          {error}
        </p>
      )}
      {waiting && (
        <p className="notice" role="status">
          {onPhone ? 'Sign in to Apple Music on your PC.' : 'Sign in on the Apple Music tab.'} Musinder carries on by itself.
        </p>
      )}
      {resuming ? (
        <div className="loading" role="status">
          <progress />
          {isDesktop || isExtension ? 'Opening Apple Music' : 'Opening your music'}
        </div>
      ) : (
        <>
      <div className="connect-actions">
        {!isExtension && !isDesktop && (
          <button className="btn solid" disabled={busy} onClick={() => onConnect('spotify')}>
            Connect Spotify
          </button>
        )}
        <button className="btn solid" disabled={busy} onClick={() => onConnect('apple')}>
          {isDesktop ? 'Continue with Apple Music' : 'Connect Apple Music'}
        </button>
        <button className="btn" disabled={busy} onClick={() => onConnect('demo')}>
          Try it with demo songs
        </button>
      </div>
      {isDesktop ? (
        <p className="fine">
          {onPhone
            ? 'Your PC does the removing, so keep Musinder open there.'
            : 'You only sign in once. Your sign-in stays with Apple Music and never reaches Musinder.'}
        </p>
      ) : isExtension ? (
        <p className="fine">
          Musinder works through your own Apple Music tab, so keep that tab open. Your sign-in never leaves it.
        </p>
      ) : (
      <p className="fine">
        Your sign-in stays in this browser. Connection settings:{' '}
        <button className="link" onClick={() => onSetup('spotify')}>
          Spotify
        </button>
        ,{' '}
        <button className="link" onClick={() => onSetup('apple')}>
          Apple Music
        </button>
      </p>
      )}
        </>
      )}
    </div>
  </main>
);
