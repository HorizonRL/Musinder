import { useEffect, useRef, useState } from 'react';
import { appleToken, setAppleToken, setSpotifyClientId, spotifyClientId } from '../providers/config';
import { redirectUri } from '../providers/spotifyAuth';

export function Setup({ service, onClose, onSaved }: { service: 'spotify' | 'apple'; onClose(): void; onSaved(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const spotify = service === 'spotify';
  const [value, setValue] = useState(spotify ? spotifyClientId() : appleToken());
  useEffect(() => ref.current?.showModal(), []);

  const v = value.trim();
  const valid = spotify ? /^[0-9a-f]{32}$/i.test(v) : /^[\w-]+\.[\w-]+\.[\w-]+$/.test(v);

  return (
    <dialog ref={ref} className="setup" onClose={onClose} aria-labelledby="setup-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          (spotify ? setSpotifyClientId : setAppleToken)(v);
          onSaved();
        }}
      >
        <h2 id="setup-title">{spotify ? 'Set up Spotify' : 'Set up Apple Music'}</h2>
        {spotify ? (
          <ol>
            <li>
              Open the{' '}
              <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
                Spotify developer dashboard
              </a>{' '}
              and create an app. Spotify requires a Premium account for this.
            </li>
            <li>
              Choose Web API, and add this redirect URI: <code>{redirectUri()}</code>
            </li>
            <li>Copy the app's Client ID and paste it here.</li>
          </ol>
        ) : (
          <>
          <p>
            For your own use, the free Musinder browser extension is the better choice. It needs no developer account. The
            README explains how to add it.
          </p>
          <ol>
            <li>With a paid Apple Developer account, create a MusicKit key and download its .p8 file.</li>
            <li>
              In the Musinder folder, run <code>npm run apple-token -- key.p8 KEY_ID TEAM_ID</code>
            </li>
            <li>Paste the token it prints here. Never paste the .p8 file itself.</li>
          </ol>
          </>
        )}
        <label>
          {spotify ? 'Client ID' : 'Developer token'}
          <input value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
        {v && !valid && (
          <p className="fine">
            {spotify ? 'A Client ID is 32 letters and numbers.' : 'A token has three parts separated by dots.'}
          </p>
        )}
        <div className="row">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Cancel
          </button>
          <button className="btn solid" disabled={!valid}>
            Save and connect
          </button>
        </div>
      </form>
    </dialog>
  );
}
