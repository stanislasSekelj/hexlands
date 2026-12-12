// Potion vials drawn in the ledger's iron-gall ink, each its own glass shape,
// filled to a different level with the brew's colour.

import { useId } from 'react';
import { POTION_INFO } from '../../content';
import type { PotionId } from '../../engine';

interface Glass {
  body: string; // the glass outline, also the liquid's clip
  level: number; // liquid surface (y)
  top: React.ReactNode; // cork, lid or neck rim
  extra?: React.ReactNode; // drawn over the glass
  shine: string; // a highlight line on the glass
}

const GLASS: Record<PotionId, Glass> = {
  // A squat salt jar with a wide lid; grains sit in the bottom.
  graveSalt: {
    body: 'M6.5 9 H17.5 V18 C17.5 19.8 16.3 21 14.5 21 H9.5 C7.7 21 6.5 19.8 6.5 18 Z',
    level: 14.5,
    top: <rect x={5.2} y={5.6} width={13.6} height={3.4} rx={1} />,
    extra: (
      <g fill="var(--ink)" stroke="none">
        <circle cx={9.6} cy={17} r={0.55} />
        <circle cx={12.4} cy={18.6} r={0.55} />
        <circle cx={14.6} cy={16.4} r={0.55} />
        <circle cx={11.2} cy={15.6} r={0.45} />
      </g>
    ),
    shine: 'M8.6 11 V17.4',
  },
  // A round-bottomed flask.
  ashwaterWard: {
    body: 'M10.4 4.6 H13.6 V10 C16.4 10.8 18.2 13.2 18.2 15.8 C18.2 19.1 15.5 21.4 12 21.4 C8.5 21.4 5.8 19.1 5.8 15.8 C5.8 13.2 7.6 10.8 10.4 10 Z',
    level: 13.6,
    top: <rect x={9.8} y={2.4} width={4.4} height={2.6} rx={0.8} />,
    shine: 'M8.2 14.2 C7.9 15.6 8.2 17 9.2 18.2',
  },
  // A tall slim vial with a feather tied to its neck.
  ravensGall: {
    body: 'M9.4 5.4 H14.6 V18.6 C14.6 20.1 13.4 21.3 12 21.3 C10.6 21.3 9.4 20.1 9.4 18.6 Z',
    level: 10.6,
    top: <rect x={9} y={2.6} width={6} height={3} rx={0.9} />,
    extra: <path d="M14.6 6.6 C17.4 5.4 19.6 6.6 20.4 9.2 C18.4 9.6 16.4 8.8 14.6 6.6 Z M15.8 7.2 L19.4 8.6" />,
    shine: 'M10.9 8 V18.4',
  },
  // A heavy ink pot with a quill standing in it.
  hexbindingInk: {
    body: 'M8.8 8.2 H15.2 V9.8 C17.8 10.2 19.2 11.8 19.2 14 V18.4 C19.2 20 18 21 16.4 21 H7.6 C6 21 4.8 20 4.8 18.4 V14 C4.8 11.8 6.2 10.2 8.8 9.8 Z',
    level: 12.4,
    top: <path d="M8.4 8.2 H15.6" />,
    extra: <path d="M13 13 L20.6 2.6 M20.6 2.6 C18.6 2.8 16.8 4.4 16 6.6 M20.6 2.6 C20.6 4.6 19.4 6.6 17.4 7.8" />,
    shine: 'M7 13.6 V18.2',
  },
};

export function PotionVial({ potion, size = 22 }: { potion: PotionId; size?: number }) {
  const clip = `vial-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const g = GLASS[potion];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={POTION_INFO[potion].name}
      style={{ flex: 'none' }}
      fill="none"
      stroke="var(--ink)"
      strokeWidth={1.35}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <clipPath id={clip}>
          <path d={g.body} />
        </clipPath>
      </defs>
      <rect x={0} y={g.level} width={24} height={24} fill={POTION_INFO[potion].liquid} stroke="none" clipPath={`url(#${clip})`} />
      <path d={`M0 ${g.level} H24`} stroke="var(--ink)" strokeOpacity={0.5} strokeWidth={0.7} clipPath={`url(#${clip})`} />
      <path d={g.body} />
      <g fill="var(--paper)">{g.top}</g>
      {g.extra}
      <path d={g.shine} stroke="var(--paper)" strokeOpacity={0.75} strokeWidth={1.1} />
    </svg>
  );
}
