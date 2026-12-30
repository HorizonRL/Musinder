import { useEffect, useRef } from 'react';
import type { Batch } from '../core/session';
import { songs } from './Pick';

/** Everything removed from this device, so a mistake can be found and added again by hand. */
export function Removed({ history, onClose }: { history: Batch[]; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="setup" onClose={onClose} aria-labelledby="removed-title">
      <form method="dialog">
        <h2 id="removed-title">Removed songs</h2>
        <p className="fine">Removed with Musinder on this device. To get one back, search for it in your music app and add it again.</p>
        <div className="past" tabIndex={0} role="region" aria-labelledby="removed-title">
          {history.map((b) => (
            <section key={b.at}>
              <h3>
                {songs(b.songs.length)} from {b.from}
              </h3>
              <p className="fine">{new Date(b.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
              <ul>
                {b.songs.map(([title, artist], i) => (
                  <li key={i}>
                    {title}, <span>{artist}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="row">
          <button className="btn solid">Close</button>
        </div>
      </form>
    </dialog>
  );
}
