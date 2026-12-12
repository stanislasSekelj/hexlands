// A player's sleeve and hand resting on the table, seen from above, fingers
// pointing toward the board. Each coven has its own skin, nails, sleeve and trim.
//
// The light is the candle by the board, so at every seat it falls from the
// fingertips' side: tips and knuckles catch it, and the wrist sinks into the
// sleeve's shadow. Fingers are drawn first, jointed and tapered, and the back of
// the hand lies over their roots, so they grow out from under the knuckles.

import { useId, type ReactNode } from 'react';
import type { CovenId } from '../../engine';
import { mix } from '../color';

interface Look {
  light: string;
  shadow: string;
  nail: string;
  sleeve: string;
  fold: string;
  cuff: string;
  /** Veins under the skin on the back of the hand. */
  vein: string;
}

const LOOKS: Record<CovenId, Look> = {
  ashen: { light: '#a3958c', shadow: '#3a302d', nail: '#1a1110', sleeve: '#241819', fold: '#120c0d', cuff: '#3a1712', vein: '#4e3f3a' },
  drowned: { light: '#c4d6d1', shadow: '#4c6260', nail: '#3c5a57', sleeve: '#0f2729', fold: '#081a1b', cuff: '#123c3d', vein: '#4a7684' },
  thorn: { light: '#a08c63', shadow: '#3a2f1f', nail: '#17110a', sleeve: '#1f2a16', fold: '#121a0c', cuff: '#2b3a1c', vein: '#4a5629' },
  hollow: { light: '#d2c8e0', shadow: '#5a5170', nail: '#8f84a8', sleeve: '#1b1431', fold: '#100b21', cuff: '#261b45', vein: '#7a6ea0' },
};

/** How far a coven's nails reach past the fingertip, and how solid they are. */
const NAILS: Record<CovenId, { claw: number; opacity: number }> = {
  ashen: { claw: 3, opacity: 0.95 },
  drowned: { claw: 0, opacity: 0.55 },
  thorn: { claw: 9, opacity: 1 },
  hollow: { claw: 0, opacity: 0.7 },
};

interface Digit {
  cls: string;
  /** The knuckle it grows from, and its angle from straight up, in degrees. */
  x: number;
  y: number;
  angle: number;
  len: number;
  /** Width at the root and at the tip. */
  base: number;
  tip: number;
  /** Where its joints fall, from root (0) to tip (1). */
  joints: number[];
}

const FINGERS: Digit[] = [
  { cls: 'f-pinky', x: 129, y: 120, angle: 15, len: 54, base: 13.5, tip: 9.5, joints: [0.44, 0.72] },
  { cls: 'f-ring', x: 113, y: 112, angle: 6, len: 68, base: 15, tip: 10.5, joints: [0.44, 0.72] },
  { cls: 'f-middle', x: 95, y: 109, angle: -2, len: 75, base: 16, tip: 11, joints: [0.44, 0.72] },
  { cls: 'f-index', x: 77, y: 115, angle: -10, len: 66, base: 15.5, tip: 10.5, joints: [0.44, 0.72] },
];
/** Seen from the back, the thumb lies on its side, coming out from under the ball of the hand. */
const THUMB: Digit = { cls: 'thumb', x: 74, y: 158, angle: -53, len: 55, base: 20, tip: 12.5, joints: [0.64] };

type Pt = [number, number];
const n = (v: number) => +v.toFixed(2);
const pt = ([x, y]: Pt) => `${n(x)} ${n(y)}`;

/** Half the digit's width, `t` of the way from root to tip: a taper, swelling at each joint. */
function halfWidth(d: Digit, t: number) {
  const taper = d.base / 2 + ((d.tip - d.base) / 2) * Math.min(1, Math.max(0, t) / 0.9);
  return taper + d.joints.reduce((s, j, k) => s + (k === 0 ? 0.9 : 0.55) * Math.exp(-(((t - j) / 0.06) ** 2)), 0);
}

/** Cubic segments through the points (Catmull-Rom), from the first, which is the current point. */
function spline(pts: Pt[]) {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d;
}

/** A digit's outline, pointing up from its knuckle at the origin, its rounded tip at y = -len. */
function digitPath(d: Digit) {
  const capH = 0.575 * d.tip;
  const tEnd = 1 - capH / d.len;
  const ts = [-0.1, 0, 0.1, 0.2];
  for (let t = 0.3; t < tEnd - 0.015; t += 0.04) ts.push(t);
  ts.push(tEnd);
  const left = ts.map((t): Pt => [-halfWidth(d, t), -t * d.len]);
  const right = left.map(([x, y]): Pt => [-x, y]).reverse();
  const [lx, ly] = left[left.length - 1];
  const k = capH / 0.75;
  return `M${pt(left[0])}${spline(left)} C${pt([lx, ly - k])} ${pt([-lx, ly - k])} ${pt([-lx, ly])}${spline(right)} Z`;
}

const OUTLINE = new Map<Digit, string>([...FINGERS, THUMB].map((d) => [d, digitPath(d)]));

/** A point on a digit's edge (side -1 left, 1 right), `t` of the way along, in hand coordinates. */
function along(d: Digit, t: number, side: number): Pt {
  const a = (d.angle * Math.PI) / 180;
  const hw = halfWidth(d, t) * side;
  return [d.x + Math.sin(a) * t * d.len + Math.cos(a) * hw, d.y - Math.cos(a) * t * d.len + Math.sin(a) * hw];
}

const BY_X = [...FINGERS].sort((a, b) => a.x - b.x);

/** The Drowned Choir's webbing: from finger to finger, scalloped down toward the knuckles. */
const WEBS = BY_X.slice(0, -1).map((a, i) => {
  const b = BY_X[i + 1];
  const [r1, l1] = [along(a, 0.3, 1), along(b, 0.3, -1)];
  const dip: Pt = [(r1[0] + l1[0]) / 2, (r1[1] + l1[1]) / 2 + 12];
  const edge = `M${pt(r1)} Q${pt(dip)} ${pt(l1)}`;
  return { fill: `M${pt(along(a, 0, 1))} L${pt(r1)} Q${pt(dip)} ${pt(l1)} L${pt(along(b, 0, -1))} Z`, edge };
});

/**
 * The back of the hand: a gentle arc of knuckles over the finger roots (the
 * highlights, not the outline, show each knuckle), the ball of the thumb, and
 * the wrist narrowing into the cuff.
 */
const BACK =
  'M66.5 121 C67.5 114.5 71.5 109.5 77 109 C81 108.8 84 108 86 107.5 C88 104.5 91 103 95 103 C99 103 102 104 104 106 ' +
  'C106 105 109 105.5 113 106 C117 106.5 120 108.5 121.5 111.5 C123.5 112 126.5 113.5 129.5 114 C134 114.5 137.5 119 137.8 126 ' +
  'C139 145 133.5 166 127 182 C125.5 188 125 194 125 199 Q101 190 77 199 C77 193 75.5 188 72.5 183 ' +
  'C64 172 58.5 160 59.5 147 C60.5 138 64 129 66.5 121 Z';

/** Tendons fanning from the wrist to each knuckle, the outer ones bowing outward. */
const TENDONS = BY_X.map((d, i) => {
  const from: Pt = [93 + i * 4.6, 194];
  const to: Pt = [d.x, d.y + 8];
  const bend: Pt = [(from[0] + to[0]) / 2 + (i - 1.5) * 2.2, (from[1] + to[1]) / 2];
  return `M${pt(from)} Q${pt(bend)} ${pt(to)}`;
}).join(' ');

/** One vein meandering up from the wrist, a branch off it, and a faint one on the thumb side. */
const VEINS =
  'M116 199 C115 190 118 183 115 174 C112 166 115 158 111 149 C108 142 104 138 103 128 ' +
  'M115 174 C120 168 123 160 124 150 M84 197 C83 189 86 181 83 171';

/** The sleeve's outline, which the theft scenes fade into a spectre. */
export const SLEEVE = 'M36 300 C42 262 50 228 60 198 C84 186 116 186 140 198 C150 228 158 262 164 300 Z';
const CUFF = 'M57 208 C82 195 118 195 143 208 L140 190 C118 178 82 178 60 190 Z';

/** The nail on a digit's last joint. A claw lengthens and sharpens its free edge past the fingertip. */
function nailShape(d: Digit, claw: number, narrow: number) {
  const w = d.tip * 0.33 * narrow;
  const tip = -d.len + 0.6 - claw;
  const base = -d.len + 0.6 + d.tip * 1.05;
  const side = claw ? tip + claw + w : tip + w * 1.1;
  const edge = claw
    ? `Q${pt([-w * 0.6, tip + claw * 0.3])} 0 ${n(tip)} Q${pt([w * 0.6, tip + claw * 0.3])} ${pt([w * 0.92, side])}`
    : `C${pt([-w * 0.92, tip - w * 0.35])} ${pt([w * 0.92, tip - w * 0.35])} ${pt([w * 0.92, side])}`;
  const cuticle = `M${pt([-w, base])} Q0 ${n(base + w * 0.9)} ${pt([w, base])}`;
  return {
    fill: `M${pt([-w, base])} L${pt([-w * 0.92, side])} ${edge} L${pt([w, base])} Q0 ${n(base + w * 0.9)} ${pt([-w, base])} Z`,
    cuticle,
    shine: `M${pt([-w * 0.45, base - 1.2])} L${pt([-w * 0.4, side + 0.4])}`,
    base,
  };
}

/** Skin bunched over each joint, with the light catching the swell just beyond it. */
function Creases({ d, look }: { d: Digit; look: Look }) {
  return (
    <>
      {d.joints.map((j, k) => {
        const y = -j * d.len;
        const s = k === 0 ? 1 : 0.75;
        const w = halfWidth(d, j) * s;
        return (
          <g key={k}>
            <ellipse cx={n(-w * 0.1)} cy={n(y - 3.2 * s)} rx={n(w * 0.5)} ry={n(1.7 * s)} fill={look.light} opacity={0.28} />
            <path
              d={`M${pt([-w * 0.5, y - 1.5 * s])} q${pt([w * 0.5, 1.2 * s])} ${n(w)} 0 M${pt([-w * 0.66, y])} q${pt([w * 0.66, 1.5 * s])} ${n(w * 1.32)} 0 M${pt([-w * 0.42, y + 1.5 * s])} q${pt([w * 0.42, s])} ${n(w * 0.84)} 0`}
              stroke={look.shadow}
              strokeOpacity={0.55}
              strokeWidth={0.7}
              fill="none"
              strokeLinecap="round"
            />
          </g>
        );
      })}
    </>
  );
}

/** A finger or the thumb, pointing up from its knuckle at the origin. */
function DigitShape({ d, id, look, coven, extra }: { d: Digit; id: string; look: Look; coven: CovenId; extra?: ReactNode }) {
  const outline = OUTLINE.get(d)!;
  const isThumb = d === THUMB;
  const nail = nailShape(d, NAILS[coven].claw, isThumb ? 0.75 : 1);
  return (
    <>
      <path d={outline} fill={`url(#cyl-${id})`} />
      {/* Lit toward the tip, shadowed where it meets the knuckle. */}
      <path d={outline} fill={`url(#len-${id})`} />
      <path
        d={`M${pt([-d.base * 0.12, -d.len * 0.1])} L${pt([-d.tip * 0.14, -d.len * 0.82])}`}
        stroke="#fff"
        strokeOpacity={0.1}
        strokeWidth={n(d.base * 0.16)}
        strokeLinecap="round"
      />
      <Creases d={d} look={look} />
      {extra}
      <g transform={isThumb ? 'translate(1.5 0)' : undefined}>
        <path d={nail.fill} fill={look.nail} opacity={NAILS[coven].opacity} />
        <path d={nail.cuticle} stroke={look.shadow} strokeOpacity={0.6} strokeWidth={0.7} fill="none" />
        <path d={nail.shine} stroke="#fff" strokeOpacity={0.3} strokeWidth={0.8} strokeLinecap="round" />
      </g>
    </>
  );
}

/** A band of pale silver round a finger, curving with it. */
function Ring({ d, gem, color }: { d: Digit; gem: boolean; color: string }) {
  const y = -0.24 * d.len;
  const w = halfWidth(d, 0.24) + 0.5;
  return (
    <>
      <path d={`M${pt([-w, y])} Q0 ${n(y + 2.2)} ${pt([w, y])} L${pt([w, y - 3.6])} Q0 ${n(y - 1.4)} ${pt([-w, y - 3.6])} Z`} fill="#e6e0f2" />
      <path d={`M${pt([-w, y])} Q0 ${n(y + 2.2)} ${pt([w, y])}`} stroke="#8a80a6" strokeWidth={0.7} fill="none" />
      <path d={`M${pt([-w * 0.6, y - 2.9])} Q${pt([-w * 0.1, y - 1.3])} ${pt([w * 0.25, y - 1.7])}`} stroke="#fff" strokeOpacity={0.8} strokeWidth={0.6} fill="none" />
      {gem && <circle className="trim" cx={0} cy={n(y - 1.2)} r={3.1} fill={color} />}
    </>
  );
}

/** What each coven wears on its fingers. */
function fingerExtra(d: Digit, coven: CovenId, color: string): ReactNode {
  switch (coven) {
    case 'ashen': {
      // A crack running down from the nail, embers showing through.
      const y = nailShape(d, NAILS.ashen.claw, 1).base;
      return <path className="trim" d={`M0 ${n(y + 1)} l-1.6 5 l2.4 4.4 l-1.2 4.6`} stroke={color} strokeWidth={1} fill="none" strokeLinecap="round" />;
    }
    case 'thorn':
      return (
        <path
          d={`M${pt([-d.base * 0.28, -d.len * 0.2])} q2 -3 0 -7 M${pt([d.base * 0.22, -d.len * 0.56])} q-2 3 0 7`}
          stroke="#241b10"
          strokeWidth={1}
          fill="none"
        />
      );
    case 'hollow':
      return d.cls === 'f-index' || d.cls === 'f-ring' ? <Ring d={d} gem={d.cls === 'f-ring'} color={color} /> : null;
    default:
      return null;
  }
}

function Star({ x, y, r }: { x: number; y: number; r: number }) {
  const k = r * 0.3;
  return <path d={`M${x} ${y - r} L${x + k} ${y - k} L${x + r} ${y} L${x + k} ${y + k} L${x} ${y + r} L${x - k} ${y + k} L${x - r} ${y} L${x - k} ${y - k} Z`} />;
}

export function CovenHand({ coven, color }: { coven: CovenId; color: string }) {
  const id = useId().replace(/:/g, '');
  const look = LOOKS[coven];
  const url = (name: string) => `url(#${name}-${id})`;

  return (
    <svg className={`coven-hand ${coven}`} viewBox="0 0 200 300" style={{ ['--c' as string]: color }} aria-hidden>
      <defs>
        {/* Across each digit: shadowed edges, candlelit middle, a little off centre. */}
        <linearGradient id={`cyl-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={look.shadow} />
          <stop offset="30%" stopColor={look.light} />
          <stop offset="55%" stopColor={look.light} stopOpacity="0.95" />
          <stop offset="80%" stopColor={mix(look.light, look.shadow, 0.45)} />
          <stop offset="100%" stopColor={look.shadow} />
        </linearGradient>
        <linearGradient id={`len-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={look.light} stopOpacity="0.25" />
          <stop offset="28%" stopColor={look.light} stopOpacity="0" />
          <stop offset="80%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.5" />
        </linearGradient>
        <radialGradient id={`back-${id}`} cx="0.5" cy="0.12" r="0.95">
          <stop offset="0%" stopColor={look.light} />
          <stop offset="45%" stopColor={mix(look.light, look.shadow, 0.12)} />
          <stop offset="100%" stopColor={look.shadow} />
        </radialGradient>
        <linearGradient id={`sides-${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#000" stopOpacity="0.45" />
          <stop offset="22%" stopColor="#000" stopOpacity="0" />
          <stop offset="70%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={`wrist-${id}`} x1="0" y1="150" x2="0" y2="198" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#000" stopOpacity="0" />
          <stop offset="100%" stopColor="#000" stopOpacity="0.75" />
        </linearGradient>
        <radialGradient id={`knuckle-${id}`}>
          <stop offset="0%" stopColor={look.light} stopOpacity="0.75" />
          <stop offset="100%" stopColor={look.light} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`tendon-${id}`} x1="0" y1="118" x2="0" y2="185" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={look.light} stopOpacity="0.32" />
          <stop offset="100%" stopColor={look.light} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`tendon-shade-${id}`} x1="0" y1="118" x2="0" y2="185" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={look.shadow} stopOpacity="0.28" />
          <stop offset="100%" stopColor={look.shadow} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`sleeve-${id}`} x1="0" y1="190" x2="0" y2="300" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={look.sleeve} />
          <stop offset="100%" stopColor="#050204" />
        </linearGradient>
        <linearGradient id={`cuff-${id}`} x1="0" y1="180" x2="0" y2="208" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={mix(look.cuff, '#ffffff', 0.14)} />
          <stop offset="100%" stopColor={mix(look.cuff, '#000000', 0.4)} />
        </linearGradient>
      </defs>

      {/* Sleeve, under the wrist */}
      <path d={SLEEVE} fill={url('sleeve')} />
      <path d={SLEEVE} fill={url('sides')} />
      <path d="M80 300 C82 262 86 230 92 206 M122 300 C120 268 116 238 110 208" stroke={look.fold} strokeWidth={7} fill="none" strokeLinecap="round" opacity={0.8} />
      <path
        d="M87 300 C89 264 92 234 98 209 M115 300 C113 268 110 240 104 210"
        stroke={mix(look.sleeve, '#ffffff', 0.2)}
        strokeWidth={2.4}
        fill="none"
        strokeLinecap="round"
        opacity={0.45}
      />
      {coven === 'hollow' && (
        <g fill="#cbb9f2" opacity={0.5}>
          <Star x={66} y={238} r={3.4} />
          <Star x={118} y={226} r={2.6} />
          <Star x={96} y={266} r={3.8} />
          <Star x={140} y={272} r={2.4} />
        </g>
      )}
      {coven === 'ashen' && (
        <g className="trim" fill={color}>
          <circle cx={74} cy={236} r={1.8} />
          <circle cx={124} cy={254} r={1.5} />
          <circle cx={98} cy={272} r={1.2} />
        </g>
      )}

      <g transform={`translate(${THUMB.x} ${THUMB.y}) rotate(${THUMB.angle})`}>
        <DigitShape d={THUMB} id={id} look={look} coven={coven} />
      </g>

      {coven === 'drowned' && (
        <g>
          {WEBS.map((w, i) => (
            <g key={i}>
              <path d={w.fill} fill={look.light} opacity={0.38} />
              <path d={w.edge} stroke={look.light} strokeOpacity={0.55} strokeWidth={0.8} fill="none" />
            </g>
          ))}
        </g>
      )}

      {FINGERS.map((d) => (
        <g key={d.cls} transform={`translate(${d.x} ${d.y}) rotate(${d.angle})`}>
          <g className={`finger ${d.cls}`}>
            <DigitShape d={d} id={id} look={look} coven={coven} extra={fingerExtra(d, coven, color)} />
          </g>
        </g>
      ))}

      {/* The back of the hand, over the finger roots */}
      <path d={BACK} fill={url('back')} />
      <path d={BACK} fill={url('sides')} />
      <path d={VEINS} stroke={look.vein} strokeOpacity={0.3} strokeWidth={1.3} fill="none" strokeLinecap="round" />
      <path d={TENDONS} stroke={url('tendon')} strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <path d={TENDONS} transform="translate(1.5 0)" stroke={url('tendon-shade')} strokeWidth={1.1} fill="none" strokeLinecap="round" />
      {BY_X.map((d, i) => (
        <ellipse key={d.cls} cx={d.x} cy={d.y - 3} rx={i === 3 ? 6 : 7} ry={i === 3 ? 4 : 4.5} fill={url('knuckle')} />
      ))}
      {coven === 'ashen' && (
        <path className="trim" d="M99 124 l-3 7 l4 6 l-3 8 l3 6 M96 137 l-6 4" stroke={color} strokeWidth={1} fill="none" strokeLinecap="round" />
      )}
      {coven === 'thorn' && (
        <path d="M84 132 q3 6 1 12 q-2 6 1 11 M118 128 q-3 7 -1 13 M104 160 q2 5 0 10" stroke="#241b10" strokeOpacity={0.4} strokeWidth={1.1} fill="none" strokeLinecap="round" />
      )}
      {coven === 'hollow' && (
        // A small constellation inked on the back of the hand.
        <g className="trim">
          <path d="M91 146 L99 137 L108 143 L104 155" stroke={color} strokeOpacity={0.8} strokeWidth={0.6} fill="none" />
          <g fill={color}>
            <circle cx={91} cy={146} r={1.4} />
            <circle cx={99} cy={137} r={1.6} />
            <circle cx={108} cy={143} r={1.3} />
            <circle cx={104} cy={155} r={1.4} />
          </g>
        </g>
      )}
      {/* The wrist going into the shadow of the sleeve */}
      <path d={BACK} fill={url('wrist')} />

      {/* Cuff, over the wrist */}
      <path d={CUFF} fill={url('cuff')} />
      <path d="M60 190 C82 178 118 178 140 190" stroke={mix(look.cuff, '#ffffff', 0.35)} strokeOpacity={0.7} strokeWidth={1.2} fill="none" />
      <path d="M57 208 C82 195 118 195 143 208" stroke="#000" strokeOpacity={0.45} strokeWidth={1.4} fill="none" />
      {coven === 'ashen' && (
        <path
          className="trim"
          d="M60 192 L66 186 L71 191 L77 184 L83 189 L90 183 L96 188 L103 182 L110 188 L117 183 L123 189 L130 185 L135 191 L140 190"
          stroke={color}
          strokeWidth={1.4}
          fill="none"
        />
      )}
      {coven === 'drowned' && (
        <g>
          <path className="trim" d="M59 199 C70 193 80 203 92 196 C104 189 112 201 124 195 C132 191 138 196 141 199" stroke={color} strokeWidth={2} fill="none" />
          <path d="M132 202 C138 216 130 228 136 242 C140 252 134 260 138 268" stroke="#2f5b45" strokeWidth={3} fill="none" strokeLinecap="round" />
          <g className="trim" fill={color}>
            <circle cx={70} cy={207} r={1.8} />
            <circle cx={104} cy={203} r={1.5} />
            <circle cx={128} cy={207} r={1.8} />
          </g>
        </g>
      )}
      {coven === 'thorn' && (
        <g>
          <path d="M59 197 C70 186 76 202 86 190 C96 180 102 200 112 188 C122 178 128 198 141 192" stroke="#3a2c18" strokeWidth={4} fill="none" strokeLinecap="round" />
          <path d="M70 190 L67 184 M86 190 L88 183 M101 194 L99 187 M116 186 L119 180 M130 192 L131 185" stroke="#3a2c18" strokeWidth={2} strokeLinecap="round" />
          <g className="trim" fill={color}>
            <ellipse cx={93} cy={186} rx={2.4} ry={4.4} transform="rotate(-30 93 186)" />
            <ellipse cx={124} cy={186} rx={2.2} ry={4} transform="rotate(25 124 186)" />
          </g>
        </g>
      )}
      {coven === 'hollow' && (
        <g>
          <path className="trim" d="M59 199 C82 189 118 189 141 199" stroke={color} strokeWidth={1.6} fill="none" />
          <path className="trim" d="M104 187 C99 189 97 195 101 199 C97 198 94 194 95 190 C96 186 100 185 104 187 Z" fill={color} />
        </g>
      )}
    </svg>
  );
}
