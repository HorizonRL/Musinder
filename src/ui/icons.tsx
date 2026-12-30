import { useState } from 'react';

const paths = {
  back: 'M15 5l-7 7 7 7',
  cross: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  undo: 'M9 7L4 12l5 5M4 12h10a5 5 0 0 1 0 10h-2',
  sound: 'M5 9.5v5h3.5L13 19V5L8.5 9.5zM16.5 9a4 4 0 0 1 0 6',
  search: 'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5L20 20',
  right: 'M9 5l7 7-7 7',
  note: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
};

export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
);

export function Art({ src }: { src?: string }) {
  const [broken, setBroken] = useState('');
  return src && src !== broken ? (
    <img className="art" src={src} alt="" loading="lazy" draggable={false} onError={() => setBroken(src)} />
  ) : (
    <span className="art art-none">
      <Icon name="note" />
    </span>
  );
}
