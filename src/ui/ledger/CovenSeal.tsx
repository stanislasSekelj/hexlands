// A coven's wax seal: an irregular blob of wax with a raised rim and the
// coven's emblem pressed into it. Marks a player wherever the ledger names them.

import { useId } from 'react';
import { COVEN_INFO } from '../../content';
import { COVENS, type CovenId } from '../../engine';
import { mix } from '../color';

/** A wobbly closed outline, different for each coven but stable between renders. */
function blobPath(seed: number) {
  const n = 13;
  let x = seed * 9301 + 49297;
  const rand = () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const r = 19.2 + (rand() - 0.45) * 3.2;
    return [24 + Math.cos(a) * r, 24 + Math.sin(a) * r];
  });
  const mid = (p: number[], q: number[]) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  let d = `M${start[0].toFixed(2)} ${start[1].toFixed(2)}`;
  pts.forEach((p, i) => {
    const m = mid(p, pts[(i + 1) % n]);
    d += ` Q${p[0].toFixed(2)} ${p[1].toFixed(2)} ${m[0].toFixed(2)} ${m[1].toFixed(2)}`;
  });
  return d + ' Z';
}

function Emblem({ coven }: { coven: CovenId }) {
  switch (coven) {
    case 'ashen':
      return (
        <path
          d="M24 13 C27 17 30 19.5 29.6 24.4 C29.2 29 26.6 32 24 32 C21 32 18.4 29.4 18.4 25.6 C18.4 22.2 20.4 20.6 21.4 18 C22.4 20.6 23 22 24 22.6 C24.6 19.6 24.2 16.2 24 13 Z"
          stroke="none"
        />
      );
    case 'drowned':
      return (
        <g fill="none" strokeWidth={1.9} strokeLinecap="round">
          <path d="M15.5 19.5 q2.1 -2.4 4.2 0 t4.2 0 t4.2 0 t4.2 0" />
          <path d="M15.5 24.5 q2.1 -2.4 4.2 0 t4.2 0 t4.2 0 t4.2 0" />
          <path d="M15.5 29.5 q2.1 -2.4 4.2 0 t4.2 0 t4.2 0 t4.2 0" />
        </g>
      );
    case 'thorn':
      return (
        <g fill="none" strokeWidth={1.8} strokeLinecap="round">
          <path d="M24 33 V22.5 M24 25 C21 23 19.2 19.6 18.6 15 M24 25 C27 23 28.8 19.6 29.4 15" />
          <path d="M20 19.2 L16.4 17.8 M28 19.2 L31.6 17.8 M19 16.6 L17 13.6 M29 16.6 L31 13.6" />
        </g>
      );
    case 'hollow':
      return (
        <g stroke="none">
          <path d="M25.6 15.2 A9 9 0 1 0 25.6 32.8 A7.4 7.4 0 1 1 25.6 15.2 Z" />
          <path d="M28.6 19.2 L29.3 21.2 L31.3 21.9 L29.3 22.6 L28.6 24.6 L27.9 22.6 L25.9 21.9 L27.9 21.2 Z" />
        </g>
      );
  }
}

export function CovenSeal({ coven, size = 28 }: { coven: CovenId; size?: number }) {
  const id = useId().replace(/:/g, '');
  const wax = COVEN_INFO[coven].ink;
  const light = mix(wax, '#ffffff', 0.28);
  const dark = mix(wax, '#000000', 0.38);
  const cut = mix(wax, '#000000', 0.62);
  const blob = blobPath(COVENS.indexOf(coven) + 3);
  return (
    <svg className="coven-seal" width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={COVEN_INFO[coven].name}>
      <defs>
        <radialGradient id={`wax-${id}`} cx="0.36" cy="0.32" r="0.75">
          <stop offset="0%" stopColor={light} />
          <stop offset="55%" stopColor={wax} />
          <stop offset="100%" stopColor={dark} />
        </radialGradient>
        <linearGradient id={`rim-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={light} />
          <stop offset="100%" stopColor={dark} />
        </linearGradient>
      </defs>
      <path d={blob} fill="#000" opacity={0.3} transform="translate(0.8 1.6)" />
      <path d={blob} fill={`url(#wax-${id})`} />
      <circle cx={24} cy={24} r={13.6} fill={mix(wax, '#000000', 0.1)} />
      <circle cx={24} cy={24} r={14.4} fill="none" stroke={`url(#rim-${id})`} strokeWidth={1.8} />
      {/* The emblem is pressed in: a lit lower edge under a shadowed cut. */}
      <g fill={mix(wax, '#ffffff', 0.45)} stroke={mix(wax, '#ffffff', 0.45)} opacity={0.8} transform="translate(0.8 0.9)">
        <Emblem coven={coven} />
      </g>
      <g fill={cut} stroke={cut}>
        <Emblem coven={coven} />
      </g>
      <ellipse cx={16.5} cy={13.5} rx={5} ry={2.2} fill="#fff" opacity={0.22} transform="rotate(-32 16.5 13.5)" />
    </svg>
  );
}
