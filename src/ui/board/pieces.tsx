// The board's printed art: tile motifs, number tokens, the pieces and the Shade.
// None of it depends on the game, so it lives apart from Board.tsx, which only
// places it.

import type { ReactNode } from 'react';
import { TERRAIN_INFO } from '../../content';
import type { Terrain } from '../../engine';
import { hash01, mix } from '../color';

/** The size of a hex in SVG units: the scale every piece here is drawn to. */
export const HEX_SIZE = 60;

/** Grain for the printed board: neutral grey noise, laid over the tiles in overlay mode. */
export const GRAIN =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='g'><feTurbulence type='fractalNoise' baseFrequency='0.75' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0.33 0.33 0.33 0 0 0 0 0 0 0.6'/></filter><rect width='200' height='200' filter='url(#g)'/><path d='M0 0.5H200M0 3.5H200M0 6.5H200' stroke='#fff' stroke-opacity='0.05'/></svg>",
  );

const SPOTS: [number, number][] = [
  [-0.48, -0.42],
  [0.38, -0.5],
  [-0.62, 0.12],
  [0.58, 0.08],
  [-0.28, 0.58],
  [0.32, 0.56],
  [0.02, -0.68],
];

/** Hand-placed motifs: every tile varies position, turn, size and count, so no two match. */
export function TerrainMotif({ terrain, id }: { terrain: Terrain; id: number }) {
  const t = TERRAIN_INFO[terrain];
  const r = (i: number, k: number) => hash01(id + 1, i, k);
  const out: ReactNode[] = [];
  const limit = terrain === 'quarry' || terrain === 'caverns' ? 6 : 7;

  SPOTS.slice(0, limit).forEach(([sx, sy], i) => {
    if (i >= 4 && r(i, 0) < 0.22) return;
    const x = (sx + (r(i, 3) - 0.5) * 0.18) * HEX_SIZE;
    const y = (sy + (r(i, 4) - 0.5) * 0.16) * HEX_SIZE;
    const rot = (r(i, 1) - 0.5) * 26;
    const sc = 0.8 + r(i, 2) * 0.38;
    const place = `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${rot.toFixed(1)}) scale(${sc.toFixed(2)})`;

    switch (terrain) {
      case 'woods': {
        const h = 16 + r(i, 5) * 8;
        const tiers = r(i, 6) > 0.55 ? 2 : 1;
        out.push(
          <g key={i} transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${(rot * 0.3).toFixed(1)}) scale(${sc.toFixed(2)})`}>
            <line x1={0} y1={h * 0.3} x2={0} y2={h * 0.55} stroke="#0a0f0b" strokeWidth={2.4} />
            {Array.from({ length: tiers }, (_, k) => {
              const top = -h + k * h * 0.42;
              const w = h * (0.42 - k * 0.06);
              const base = h * 0.35 - (tiers - 1 - k) * h * 0.38;
              return (
                <g key={k}>
                  <path d={`M0,${top} L${w},${base} L${-w},${base} Z`} fill={t.dark} />
                  <path d={`M0,${top} L${w},${base} L0,${base} Z`} fill={t.accent} opacity={0.22 + r(i, 7) * 0.2} />
                </g>
              );
            })}
          </g>,
        );
        break;
      }
      case 'quarry':
        out.push(
          <g key={i} transform={place}>
            <path d="M-11,7 L-8,-6 L1,-11 L10,-4 L11,7 Z" fill={t.dark} stroke="#1a1310" strokeWidth={1} />
            <path d="M-8,-6 L1,-11 L10,-4 L1,-2 Z" fill="#fff" opacity={0.06} />
            {r(i, 5) > 0.45 && (
              <path d="M-3,-4 L0,2 L3,-4 M0,2 L0,5" stroke={t.accent} strokeWidth={1.4} fill="none" filter="url(#glow)" />
            )}
          </g>,
        );
        break;
      case 'meadows': {
        // Hunting grounds: dead bracken, fletched arrows left in the turf, a
        // fallen feather or two, and one antlered skull on every tile.
        const skullAt = Math.floor(r(9, 0) * 4);
        const pick = r(i, 5);
        if (i === skullAt) {
          out.push(
            <g key={i} transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${(rot * 0.5).toFixed(1)}) scale(${(sc * 1.05).toFixed(2)})`}>
              <path
                d="M-2.6,-6.5 C-4.5,-9 -5.6,-12.5 -5,-16.5 M-4.6,-10.6 L-8.6,-12.4 M-5.2,-14 L-8.4,-16.6 M2.6,-6.5 C4.5,-9 5.6,-12.5 5,-16.5 M4.6,-10.6 L8.6,-12.4 M5.2,-14 L8.4,-16.6"
                stroke={t.accent}
                strokeWidth={1.3}
                strokeLinecap="round"
                fill="none"
                opacity={0.85}
              />
              <path d="M-4.2,-4 C-4.4,-8 4.4,-8 4.2,-4 L2.4,5.5 C2,8.4 -2,8.4 -2.4,5.5 Z" fill={t.accent} opacity={0.88} />
              <ellipse cx={-1.9} cy={-3} rx={1.15} ry={1.5} fill={t.dark} />
              <ellipse cx={1.9} cy={-3} rx={1.15} ry={1.5} fill={t.dark} />
              <path d="M-0.8,4.6 L0,6 L0.8,4.6" stroke={t.dark} strokeWidth={0.8} fill="none" />
            </g>,
          );
        } else if (pick < 0.34) {
          // An arrow driven into the turf, fletched with griffin feathers.
          out.push(
            <g key={i} transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${((r(i, 1) - 0.5) * 60).toFixed(1)}) scale(${sc.toFixed(2)})`}>
              <ellipse cx={0} cy={8} rx={3.2} ry={1.1} fill={t.dark} opacity={0.8} />
              <line x1={0} y1={8} x2={0} y2={-14} stroke="#1b140b" strokeWidth={1.5} />
              <path d="M-0.4,-12.5 L-3,-14.2 L-3,-8.4 L-0.4,-5.6 Z M0.4,-12.5 L3,-14.2 L3,-8.4 L0.4,-5.6 Z" fill={t.accent} opacity={0.8} />
            </g>,
          );
        } else if (pick < 0.52) {
          // A fallen feather.
          out.push(
            <path
              key={i}
              transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${(50 + r(i, 1) * 80).toFixed(1)}) scale(${(sc * 0.85).toFixed(2)})`}
              d="M0,10 C-5,3 -4.5,-7 0,-11 C4.5,-7 5,3 0,10 M0,12 L0,-9"
              stroke={t.accent}
              strokeWidth={1.1}
              fill={t.accent}
              fillOpacity={0.18}
              opacity={0.7}
            />,
          );
        } else {
          // Dead bracken.
          out.push(
            <g key={i} transform={place}>
              <path
                d="M-1,8 C-2,2 -5,-2 -9,-4 M-3.4,1.5 L-6.5,4 M-5.6,-1.6 L-8,1.6 M1,8 C1.5,1 4,-4 8,-7 M3,0.6 L6.4,1.8 M5.2,-3.4 L8.4,-2.6"
                stroke={t.dark}
                strokeWidth={1.7}
                strokeLinecap="round"
                fill="none"
              />
            </g>,
          );
        }
        break;
      }
      case 'gardens': {
        const petals = r(i, 5) > 0.5 ? 6 : 5;
        const len = 3.6 + r(i, 6) * 1.8;
        out.push(
          <g key={i} transform={place}>
            <path d="M0,9 C-2,3 -1,-2 0,-4" stroke={t.dark} strokeWidth={2} fill="none" />
            {Array.from({ length: petals }, (_, k) => (
              <ellipse
                key={k}
                cx={0}
                cy={-4 - len}
                rx={2.1}
                ry={len}
                fill={t.accent}
                opacity={0.6 + r(i, 7) * 0.3}
                transform={`rotate(${(360 / petals) * k} 0 -4)`}
              />
            ))}
            <circle cx={0} cy={-4} r={1.7} fill="#efe6b0" />
          </g>,
        );
        break;
      }
      case 'caverns': {
        const n = 1 + Math.floor(r(i, 5) * 3);
        out.push(
          <g key={i} transform={place}>
            {Array.from({ length: n }, (_, k) => {
              const h = (12 + r(i, 6 + k) * 10) * (k === 0 ? 1 : 0.7);
              const dx = (k - (n - 1) / 2) * 6;
              const lean = (k - (n - 1) / 2) * 16;
              return (
                <g key={k} transform={`translate(${dx},0) rotate(${lean})`}>
                  <path d={`M0,${-h} L5,-2 L0,${h * 0.35} L-5,-2 Z`} fill={t.accent} opacity={0.75 + r(i, 9) * 0.2} filter="url(#glow)" />
                  <path d={`M0,${-h} L5,-2 L0,${h * 0.35} Z`} fill="#fff" opacity={0.22} />
                </g>
              );
            })}
          </g>,
        );
        break;
      }
      case 'mire':
        out.push(
          r(i, 5) > 0.5 ? (
            <g key={i} transform={place}>
              <circle r={2.6 + r(i, 6) * 2.6} fill="none" stroke={t.accent} strokeWidth={1.2} />
              <circle cx={7} cy={-5} r={1.2 + r(i, 7) * 1.4} fill="none" stroke={t.accent} strokeWidth={1} />
            </g>
          ) : (
            <path key={i} transform={place} d="M-4,8 L-2,-8 M2,8 L5,-6" stroke={t.accent} strokeWidth={1.5} />
          ),
        );
        break;
    }
  });
  return <>{out}</>;
}

function pipCount(n: number) {
  return 6 - Math.abs(7 - n);
}

export function NumberToken({ n, dim }: { n: number; dim: boolean }) {
  const red = n === 6 || n === 8;
  const pips = pipCount(n);
  return (
    <g opacity={dim ? 0.35 : 1}>
      <circle cx={1.2} cy={2.4} r={HEX_SIZE * 0.3} fill="#000" opacity={0.5} filter="url(#soft)" />
      <circle r={HEX_SIZE * 0.3} fill="#d3c8ad" stroke="#3a3026" strokeWidth={1.6} />
      <circle r={HEX_SIZE * 0.3} fill="url(#printGrain)" style={{ mixBlendMode: 'overlay' }} opacity={0.8} />
      <circle r={HEX_SIZE * 0.3 - 4} fill="none" stroke="#9c8f73" strokeWidth={0.8} />
      <text
        y={2}
        textAnchor="middle"
        fontFamily="'Grenze Gotisch', serif"
        fontWeight={700}
        fontSize={red ? 20 : 17}
        fill={red ? '#8e1414' : '#211a14'}
      >
        {n}
      </text>
      {Array.from({ length: pips }, (_, i) => (
        <circle key={i} cx={(i - (pips - 1) / 2) * 4.2} cy={11} r={1.5} fill={red ? '#8e1414' : '#211a14'} />
      ))}
    </g>
  );
}

// Pieces are painted wood seen from above at an angle: lit from the upper left,
// shaded with per-player gradients (#pc-N across, #pcv-N down), resting on a soft
// contact shadow so they sit on the board instead of floating over it.

export function TowerShape({ pid }: { pid: number }) {
  return (
    <g>
      <ellipse cx={2.6} cy={9.6} rx={9.6} ry={3.4} fill="#000" opacity={0.55} filter="url(#soft)" />
      <path d="M-6.4,-3 L-6.4,8 A6.4,2.3 0 0 0 6.4,8 L6.4,-3 Z" fill={`url(#pc-${pid})`} stroke="#140d0a" strokeWidth={0.8} />
      <rect x={-1.2} y={0.2} width={2.4} height={4.2} rx={1.2} fill="#f0c46a" opacity={0.85} />
      <path d="M-8.6,-3 A8.6,2.8 0 0 0 8.6,-3 L0.7,-17.4 Q0,-18.6 -0.7,-17.4 Z" fill={`url(#pc-${pid})`} stroke="#140d0a" strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M-8.2,-2.6 A8.4,2.6 0 0 0 8.2,-2.6" stroke="#000" strokeOpacity={0.35} strokeWidth={1.2} fill="none" />
      <path d="M-1.6,-15 L-5.6,-4.6" stroke="#fff" strokeOpacity={0.22} strokeWidth={1} strokeLinecap="round" />
    </g>
  );
}

export function AcademyShape({ pid }: { pid: number }) {
  return (
    <g>
      <ellipse cx={1.5} cy={11.4} rx={18.5} ry={4.4} fill="#000" opacity={0.55} filter="url(#soft)" />
      {/* hall */}
      <path d="M-15,10 L-15,-1 L-6,-9.5 L3,-1 L3,10 Z" fill={`url(#pc-${pid})`} stroke="#140d0a" strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M-16.2,0.2 L-6,-9.8 L4.2,0.2" stroke={`url(#pcv-${pid})`} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-16.2,0.2 L-6,-9.8 L4.2,0.2" stroke="#140d0a" strokeWidth={0.7} fill="none" strokeLinejoin="round" />
      <path d="M-8.2,10 L-8.2,5.4 A2.2,2.2 0 0 1 -3.8,5.4 L-3.8,10 Z" fill="#120b08" />
      <circle cx={-6} cy={-2.6} r={1.5} fill="#f0c46a" opacity={0.85} />
      {/* turret */}
      <path d="M4,-8 L4,10 A4.5,1.6 0 0 0 13,10 L13,-8 Z" fill={`url(#pc-${pid})`} stroke="#140d0a" strokeWidth={0.8} />
      <rect x={7.3} y={-4.2} width={2.4} height={4.4} rx={1.2} fill="#f0c46a" opacity={0.85} />
      <path d="M2.4,-8 A6.1,2 0 0 0 14.6,-8 L9.1,-22.4 Q8.5,-23.4 7.9,-22.4 Z" fill={`url(#pc-${pid})`} stroke="#140d0a" strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M2.8,-7.6 A6,1.9 0 0 0 14.2,-7.6" stroke="#000" strokeOpacity={0.35} strokeWidth={1.1} fill="none" />
    </g>
  );
}

/** A ley line: a carved rod with a rune inlay, lying between two corners. */
export function LeyRod({ x1, y1, x2, y2, pid, color }: { x1: number; y1: number; x2: number; y2: number; pid: number; color: string }) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  return (
    <g>
      <g transform={`translate(${mx + 1.6},${my + 2.8}) rotate(${ang})`} opacity={0.5} filter="url(#soft)">
        <rect x={-len / 2} y={-3.6} width={len} height={7.2} rx={3.6} fill="#000" />
      </g>
      <g transform={`translate(${mx},${my}) rotate(${ang})`}>
        <rect x={-len / 2} y={-3.6} width={len} height={7.2} rx={3.6} fill={`url(#pcv-${pid})`} stroke="#140d0a" strokeWidth={0.8} />
        <line x1={-len / 2 + 6} y1={0.3} x2={len / 2 - 6} y2={0.3} stroke={mix(color, '#ffffff', 0.6)} strokeWidth={1.1} strokeDasharray="4 2 1 2" opacity={0.85} />
      </g>
    </g>
  );
}

/** The Shade: an obsidian miniature on a stone base, carrying a dim lantern. */
export function ShadeFigure() {
  return (
    <g>
      <ellipse cx={3} cy={21.5} rx={19} ry={5.5} fill="#000" opacity={0.6} filter="url(#soft)" />
      {/* base */}
      <path d="M-15,17 L-15,20.6 A15,4.6 0 0 0 15,20.6 L15,17 Z" fill="url(#obsidianSide)" />
      <ellipse cx={0} cy={17} rx={15} ry={4.6} fill="url(#obsidianTop)" />
      <path d="M-15,17 A15,4.6 0 0 1 15,17" stroke="#fff" strokeOpacity={0.3} strokeWidth={0.9} fill="none" />
      <path d="M-15,20.6 A15,4.6 0 0 0 15,20.6" stroke="#000" strokeOpacity={0.6} strokeWidth={0.8} fill="none" />
      <g className="shade-lantern">
        <ellipse cx={9} cy={17.2} rx={8} ry={2.8} fill="url(#lanternPool)" />
      </g>
      {/* robe */}
      {/* robe: peaked hood, sloping shoulders, a hem that flares onto the base */}
      <path
        d="M1.5,-30 C2,-27 6.5,-25 8.4,-19 C9.4,-15.6 9.2,-12.6 10.4,-10.4 C12.8,-8 13.4,-3 13,3 C12.8,9 14.6,14.2 16.4,17.2 C7,19.6 -7,19.6 -16.4,17.2 C-14.6,14.2 -12.8,9 -13,3 C-13.4,-3 -12.8,-8 -10.4,-10.4 C-9.2,-12.6 -9.6,-15.6 -8.4,-19 C-6.4,-25 -2,-27 1.5,-30 Z"
        fill="url(#obsidian)"
        stroke="#020203"
        strokeWidth={0.8}
      />
      <path d="M-10.2,-9.6 C-11.8,-4 -11.6,4 -10.4,12.4" stroke="#a69bc0" strokeOpacity={0.34} strokeWidth={1.1} fill="none" strokeLinecap="round" />
      <path d="M-7.6,-18 C-8.2,-15 -8.4,-13 -9.6,-10.6" stroke="#a69bc0" strokeOpacity={0.3} strokeWidth={0.9} fill="none" strokeLinecap="round" />
      <path d="M-4,-4 C-5,4 -5.4,11 -7,17.8 M0.5,-3 C0.6,5 0.8,12 0.6,18.6 M5,-2 C5.6,6 6.4,12 8,18.2" stroke="#000" strokeOpacity={0.55} strokeWidth={1} fill="none" />
      <path d="M-10.2,-10.2 C-6,-7.4 6,-7.4 10.2,-10.2" stroke="#000" strokeOpacity={0.5} strokeWidth={1.1} fill="none" />
      {/* hood opening */}
      <path d="M-6.6,-14 C-5.4,-21.4 5.6,-21.4 6.8,-14 C6.6,-8.8 -6.4,-8.8 -6.6,-14 Z" fill="#000" />
      <path d="M-6.6,-14 C-5.4,-21.4 5.6,-21.4 6.8,-14" stroke="#6a6084" strokeOpacity={0.55} strokeWidth={0.8} fill="none" />
      {/* arm and lantern */}
      <path d="M8.5,-8 C13,-7 16,-3 16.2,0.5 L13.2,1.4 C12.6,-1.2 11,-3.4 8.8,-4 Z" fill="#141019" stroke="#020203" strokeWidth={0.6} />
      <line x1={14.8} y1={1} x2={14.8} y2={4.4} stroke="#2a2430" strokeWidth={0.8} />
      {/* The flicker animates the group's opacity; each glow keeps its own faintness inside. */}
      <g className="shade-lantern">
        <circle cx={14.8} cy={7.6} r={8.5} fill="url(#lanternHalo)" />
        <ellipse cx={11.8} cy={4.6} rx={2.6} ry={7} fill="#c9e38a" opacity={0.1} />
      </g>
      <path d="M12,4.6 L14.8,2.6 L17.6,4.6 Z" fill="#1b1620" />
      <rect x={12.4} y={4.5} width={4.8} height={6.2} rx={0.6} fill="#1b1620" />
      <g className="shade-lantern">
        <rect x={13.3} y={5.4} width={3} height={4.4} rx={0.4} fill="#d6ec9c" />
      </g>
      <path d="M14.8,5.4 V9.8 M13.3,7.6 H16.3" stroke="#1b1620" strokeWidth={0.5} />
    </g>
  );
}
