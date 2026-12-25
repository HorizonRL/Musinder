import { useEffect, useRef, useState } from 'react';
import { renderSVG } from 'uqr';
import { api } from '../providers/desktop';

interface State {
  on: boolean;
  links: string[];
}

export function Phone({ onClose }: { onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State | null>(null);
  const [which, setWhich] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = (body?: { on: boolean }) => {
    setBusy(true);
    setError('');
    api<State>('phone', body)
      .then(setState)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  useEffect(() => {
    ref.current?.showModal();
    load();
  }, []);

  const link = state?.links[which % (state.links.length || 1)];
  return (
    <dialog ref={ref} className="setup" onClose={onClose} aria-labelledby="phone-title">
      <form method="dialog">
        <h2 id="phone-title">Use your phone</h2>
        {error && (
          <p className="notice bad" role="alert">
            {error}
          </p>
        )}
        {state && !state.on && (
          <>
            <p>Swipe on your phone while this PC does the removing. Both need to be on the same Wi-Fi.</p>
            <p className="fine">If Windows asks about network access, allow private networks.</p>
          </>
        )}
        {state?.on && !link && <p>This PC isn't connected to a network. Connect it, then open this again.</p>}
        {link && (
          <>
            <p>Scan this with your phone's camera. Keep Musinder open on this PC while you swipe.</p>
            <img className="qr" alt="QR code that opens Musinder on your phone" src={`data:image/svg+xml,${encodeURIComponent(renderSVG(link, { border: 3 }))}`} />
            <p className="fine">
              Anyone with this code can change your music while Musinder is open, so don't share it. Turning phone access off
              unpairs every phone.
            </p>
            {state!.links.length > 1 && (
              <p className="fine">
                Doesn't open?{' '}
                <button type="button" className="link" onClick={() => setWhich((n) => n + 1)}>
                  Try another code
                </button>{' '}
                ({(which % state!.links.length) + 1} of {state!.links.length})
              </p>
            )}
          </>
        )}
        <div className="row">
          {state?.on && (
            <button type="button" className="btn" disabled={busy} onClick={() => load({ on: false })}>
              Turn off phone access
            </button>
          )}
          <button className={state?.on ? 'btn solid' : 'btn'}>{state?.on ? 'Done' : 'Cancel'}</button>
          {state && !state.on && (
            <button type="button" className="btn solid" disabled={busy} onClick={() => load({ on: true })}>
              Turn on phone access
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
