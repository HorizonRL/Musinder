import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Verdict } from '../core/session';
import type { Track } from '../core/types';
import { Art } from './icons';

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Tints the whole screen while dragging: -1 is a full cut, 1 is a full keep. */
const tint = (v: number) => {
  document.documentElement.style.setProperty('--cut', String(Math.max(0, -v)));
  document.documentElement.style.setProperty('--keep', String(Math.max(0, v)));
};

const Face = ({ track }: { track: Track }) => {
  const year = track.addedAt && new Date(track.addedAt).getFullYear();
  return (
    <>
      <div className="sleeve">
        <Art src={track.art} />
        <span className="stamp cut">Cut</span>
        <span className="stamp keep">Keep</span>
      </div>
      <div className="card-text">
        {track.note && <span className="note">{track.note}</span>}
        <h2>{track.title}</h2>
        <p>{track.artists.map((a) => a.name).join(', ')}</p>
        <p className="fine">
          {[track.album.name, year && `added ${year}`].filter(Boolean).join(', ')}
        </p>
      </div>
    </>
  );
};

export interface Exit {
  key: number;
  track: Track;
  verdict: Verdict;
  x: number;
  y: number;
}

const TAUGHT = 'musinder.taught';
/** The first card anyone sees leans each way once, to show what a swipe does. */
function teach(card: HTMLElement): Animation[] {
  if (calm() || localStorage.getItem(TAUGHT)) return [];
  const timing = { duration: 2200, delay: 600, easing: 'ease-in-out' };
  const lean = (x: number) => `translate(${x}px, 0) rotate(${x / 18}deg)`;
  const show = (at: number) => [0, 1, 2, 3, 4].map((i) => ({ opacity: i === at ? 1 : 0 }));
  const all = [
    card.animate([0, -64, 0, 64, 0].map((x) => ({ transform: lean(x) })), timing),
    card.querySelector('.stamp.cut')!.animate(show(1), timing),
    card.querySelector('.stamp.keep')!.animate(show(3), timing),
  ];
  all[0]!.onfinish = () => localStorage.setItem(TAUGHT, '1');
  return all;
}

/** The card that has just been decided, flying off. It never blocks the next decision. */
export function Leaving({ exit, onDone }: { exit: Exit; onDone(key: number): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dir = exit.verdict === 'keep' ? 1 : -1;
    const from = `translate(${exit.x}px, ${exit.y}px) rotate(${exit.x / 18}deg)`;
    const a = ref.current!.animate(
      calm()
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { transform: from, opacity: 1 },
            { transform: `translate(${dir * Math.max(innerWidth * 0.6, 420)}px, ${exit.y + 40}px) rotate(${dir * 24}deg)`, opacity: 0 },
          ],
      { duration: calm() ? 120 : 320, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'forwards' },
    );
    a.onfinish = () => onDone(exit.key);
    return () => a.cancel();
  }, []); // eslint-disable-line
  return (
    <div className={`card leaving ${exit.verdict}`} ref={ref} aria-hidden="true">
      <Face track={exit.track} />
    </div>
  );
}

interface Props {
  track: Track;
  returning?: Verdict;
  onDecide(v: Verdict, x: number, y: number): void;
}

export function Card({ track, returning, onDecide }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const lesson = useRef<Animation[]>([]);
  const drag = useRef<{ id: number; x: number; y: number; dx: number; dy: number; at: number; v: number } | null>(null);

  const place = (dx: number, dy: number) => {
    ref.current!.style.transform = dx || dy ? `translate(${dx}px, ${dy}px) rotate(${dx / 18}deg)` : '';
    tint(Math.max(-1, Math.min(1, dx / 120)));
  };

  useEffect(() => {
    lesson.current = teach(ref.current!);
    return () => {
      lesson.current.forEach((a) => a.cancel());
      tint(0);
    };
  }, []);
  useLayoutEffect(() => {
    if (!returning || calm()) return;
    const x = returning === 'keep' ? 320 : -320;
    ref.current!.animate([{ transform: `translate(${x}px, 20px) rotate(${x / 18}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }], {
      duration: 260,
      easing: 'cubic-bezier(.2,.8,.3,1)',
    });
  }, []); // eslint-disable-line

  const release = (cancelled: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    ref.current!.classList.remove('dragging');
    const flick = Math.abs(d.v) > 0.6 && Math.abs(d.dx) > 40 && Math.sign(d.v) === Math.sign(d.dx);
    if (!cancelled && (Math.abs(d.dx) > 110 || flick)) onDecide(d.dx > 0 ? 'keep' : 'remove', d.dx, d.dy);
    else place(0, 0);
  };

  return (
    <div
      className="card top"
      ref={ref}
      data-testid="card"
      onPointerDown={(e) => {
        if (e.button !== 0 || drag.current) return;
        lesson.current.forEach((a) => a.cancel());
        localStorage.setItem(TAUGHT, '1');
        e.currentTarget.setPointerCapture(e.pointerId);
        e.currentTarget.classList.add('dragging');
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, at: e.timeStamp, v: 0 };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x;
        const dt = e.timeStamp - d.at;
        if (dt > 0) d.v = (dx - d.dx) / dt;
        d.at = e.timeStamp;
        d.dx = dx;
        d.dy = (e.clientY - d.y) * 0.4;
        place(d.dx, d.dy);
      }}
      onPointerUp={(e) => drag.current?.id === e.pointerId && release(false)}
      onPointerCancel={() => release(true)}
    >
      <Face track={track} />
    </div>
  );
}

export const Behind = ({ track }: { track: Track }) => (
  <div className="card behind" aria-hidden="true">
    <Face track={track} />
  </div>
);
