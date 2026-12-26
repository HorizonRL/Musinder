import { useEffect, useRef, useState } from 'react';
import type { Provider, Track } from '../core/types';

/* eslint-disable @typescript-eslint/no-explicit-any */

let api: Promise<any> | null = null;
const spotifyEmbeds = () =>
  (api ??= new Promise((resolve, reject) => {
    (window as any).onSpotifyIframeApiReady = resolve;
    const s = document.createElement('script');
    s.src = 'https://open.spotify.com/embed/iframe-api/v1';
    s.onerror = () => {
      api = null;
      reject(new Error());
    };
    document.head.append(s);
  }));

/** Spotify stopped giving apps preview clips, but its own embedded player still plays them. */
function SpotifyPlayer({ track }: { track: Track }) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<any>(null);
  const current = useRef(track.id);
  const [failed, setFailed] = useState(false);
  current.current = track.id;

  useEffect(() => {
    let live = true;
    const slot = document.createElement('div');
    host.current!.append(slot);
    spotifyEmbeds().then(
      (embeds) => {
        if (!live) return;
        embeds.createController(slot, { uri: current.current, height: 80, width: '100%' }, (c: any) => {
          if (!live) return c.destroy();
          player.current = c;
          c.addListener('ready', () => c.play());
        });
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      player.current?.destroy();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    if (!player.current) return;
    player.current.loadUri(track.id);
    player.current.play();
  }, [track.id]);

  return (
    <div className="player" ref={host}>
      {failed && <p className="fine">Couldn't load Spotify's player. An ad blocker may be stopping it.</p>}
    </div>
  );
}

function ClipPlayer({ provider, track }: { provider: Provider; track: Track }) {
  const [clip, setClip] = useState<string | null | undefined>();
  useEffect(() => {
    let live = true;
    setClip(undefined);
    provider.previewUrl!(track).then(
      (u) => live && setClip(u),
      () => live && setClip(null),
    );
    return () => {
      live = false;
    };
  }, [provider, track]);
  const audio = useRef<HTMLAudioElement>(null);
  const [at, setAt] = useState(0);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    setAt(0);
    if (!clip) return;
    audio.current!.play().then(
      () => setBlocked(false),
      // Browsers stop sound that doesn't follow a tap. Being replaced by the next clip isn't that.
      (e: Error) => e.name === 'NotAllowedError' && setBlocked(true),
    );
  }, [clip]);
  return (
    <div className="player clip">
      {clip && (
        <audio
          key={clip}
          ref={audio}
          src={clip}
          onTimeUpdate={(e) => setAt(e.currentTarget.currentTime / (e.currentTarget.duration || 1))}
          onError={() => setClip(null)}
        />
      )}
      {clip === null ? (
        <p className="fine">No preview for this song.</p>
      ) : blocked ? (
        <button className="btn small" onClick={() => void audio.current?.play().then(() => setBlocked(false))}>
          Play preview
        </button>
      ) : (
        <progress aria-label="Preview" value={at} max={1} />
      )}
    </div>
  );
}

export const canListen = (p: Provider) => p.id === 'spotify' || !!p.previewUrl;

export const Listen = ({ provider, track }: { provider: Provider; track: Track }) =>
  provider.id === 'spotify' ? <SpotifyPlayer track={track} /> : <ClipPlayer provider={provider} track={track} />;
