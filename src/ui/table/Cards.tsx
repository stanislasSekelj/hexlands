// Resource cards as they lie on the table: one back for every card, so a
// rival's hand can be counted and not read, and a face for each resource.
// Both are drawn in a 60 × 90 box.

import { useId } from 'react';
import { RESOURCE_INFO } from '../../content';
import type { Resource } from '../../engine';
import { ResourceGlyph } from '../ResourceIcon';

export const CARD_W = 60;
export const CARD_H = 90;

const GILT = '#b8924f';

/** The back every card shares: plum lacquer, a gilt rule, and a hex sigil. */
export function CardBackArt() {
  const clip = useId();
  return (
    <g>
      <clipPath id={clip}>
        <rect x={4.5} y={4.5} width={51} height={81} rx={2.5} />
      </clipPath>
      <rect x={0.5} y={0.5} width={59} height={89} rx={5} fill="#2a1531" stroke="#0e0710" strokeWidth={1} />
      {/* a lattice of thin diagonals inside the rule */}
      <g stroke="#43264a" strokeWidth={0.7} clipPath={`url(#${clip})`}>
        {[-75, -60, -45, -30, -15, 0, 15, 30, 45, 60].map((o) => (
          <path key={o} d={`M${o} 0 L${o + 90} 90 M${o + 60} 0 L${o - 30} 90`} />
        ))}
      </g>
      <rect x={4.5} y={4.5} width={51} height={81} rx={2.5} fill="none" stroke={GILT} strokeWidth={1.1} opacity={0.85} />
      {/* the sigil: a hex within a hex, and an eye at its heart */}
      <circle cx={30} cy={45} r={15} fill="#2a1531" />
      <path d="M30 31 L42 38 L42 52 L30 59 L18 52 L18 38 Z" fill="none" stroke={GILT} strokeWidth={1.2} />
      <path d="M30 37 L37 41 L37 49 L30 53 L23 49 L23 41 Z" fill="#3a1d40" stroke={GILT} strokeWidth={0.8} opacity={0.9} />
      <path d="M24.5 45 C27 41.5 33 41.5 35.5 45 C33 48.5 27 48.5 24.5 45 Z" fill="#d9b66e" opacity={0.85} />
      <circle cx={30} cy={45} r={1.6} fill="#1a0c1d" />
    </g>
  );
}

/** A resource's face: the glyph large in the middle, and small in the corner, where a fan leaves it showing. */
export function CardFaceArt({ r }: { r: Resource }) {
  const info = RESOURCE_INFO[r];
  return (
    <g>
      <rect x={0.5} y={0.5} width={59} height={89} rx={5} fill="#e6d8ba" stroke="#2a1a14" strokeWidth={1} />
      <rect x={4} y={4} width={52} height={82} rx={2.5} fill="none" stroke={info.ink} strokeWidth={0.9} opacity={0.6} />
      <rect x={4} y={4} width={52} height={5} fill={info.color} opacity={0.7} />
      <ResourceGlyph r={r} x={13} y={19} size={13} ink />
      <ResourceGlyph r={r} x={30} y={47} size={30} ink />
      <text x={30} y={78} textAnchor="middle" fontFamily="'Grenze Gotisch', serif" fontSize={r === 'crystals' ? 7.4 : 9} fill={info.ink}>
        {info.name}
      </text>
    </g>
  );
}

/** One card as its own picture: the back, or a face. */
export function CardArt({ r, className }: { r?: Resource; className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${CARD_W} ${CARD_H}`} aria-hidden>
      {r ? <CardFaceArt r={r} /> : <CardBackArt />}
    </svg>
  );
}

/**
 * The angles, in degrees, of `n` cards spread in a fan: `step` apart, closing
 * up so the whole fan stays within `spread`.
 */
export function fanAngles(n: number, step: number, spread: number): number[] {
  if (n <= 1) return n === 1 ? [0] : [];
  const d = Math.min(step, spread / (n - 1));
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * d);
}

/*
 * The cards a player holds, face down in a fan under their hand at the seat.
 * Drawn in the hand's own frame (CovenHand's 200 × 300 box), so it turns with
 * the seat. The fan opens from under the palm and its tops show past the
 * fingers, so the cards can be counted.
 */
const SEAT_PIVOT = { x: 100, y: 150 };
const SEAT_CARD = { w: 78, h: 117, gap: 10 };

export function SeatFan({ count }: { count: number }) {
  const angles = fanAngles(count, 13, 130);
  const k = SEAT_CARD.w / CARD_W;
  return (
    <svg className="seat-fan" viewBox="0 0 200 300" aria-hidden>
      {angles.map((a, i) => (
        <g key={i} className="seat-card" style={{ transform: `rotate(${a}deg)`, transformOrigin: `${SEAT_PIVOT.x}px ${SEAT_PIVOT.y}px` }}>
          <g transform={`translate(${SEAT_PIVOT.x - SEAT_CARD.w / 2},${SEAT_PIVOT.y - SEAT_CARD.gap - SEAT_CARD.h}) scale(${k})`}>
            <CardBackArt />
          </g>
        </g>
      ))}
    </svg>
  );
}
