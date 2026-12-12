// The fog track, kept the way a clerk keeps a count: tally marks in fives.
// Marks still to come are pencilled in faintly, so the end is always in view.

import { hash01 } from '../color';

const GAP = 4.6; // between strokes
const GROUP = 4 * GAP + 7; // a group of five, plus the space after it
const H = 16;

export function FogTally({ marks, of }: { marks: number; of: number }) {
  const groups = Math.ceil(of / 5);
  const width = groups * GROUP - 5;
  const strokes = Array.from({ length: of }, (_, i) => {
    const g = Math.floor(i / 5);
    const k = i % 5;
    const x0 = g * GROUP + 2;
    const j = (n: number) => (hash01(i, n, 7) - 0.5) * 1.4; // a hand's wobble
    const d =
      k < 4
        ? `M${x0 + k * GAP + j(1)} ${2.5 + j(2)} L${x0 + k * GAP + j(3)} ${H - 2 + j(4)}`
        : `M${x0 - 2.5 + j(1)} ${H - 4 + j(2)} L${x0 + 3 * GAP + 2.5 + j(3)} ${4 + j(4)}`;
    return <path key={i} d={d} className={i < marks ? 'made' : 'to-come'} />;
  });
  return (
    <svg className="fog-tally" width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden>
      {strokes}
    </svg>
  );
}
