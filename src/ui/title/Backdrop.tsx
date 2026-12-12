// The painted stage behind the title screen: night sky, distant hills and
// drifting fog, and the ruined academy and dead trees standing on the far
// ridge. Everything is flat silhouette, like the back flats of a shadow-puppet
// theatre.

import { memo } from 'react';

// Deterministic star field (no reshuffle on re-render).
const STARS = Array.from({ length: 70 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  return { x: r(1) * 1600, y: r(2) * 430, size: 0.6 + r(3) * 1.5, twinkle: i % 9 === 0, delay: r(4) * 6 };
});

function BackdropImpl() {
  return (
    <svg className="backdrop" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0d0718" />
          <stop offset="38%" stopColor="#1f1030" />
          <stop offset="62%" stopColor="#3f1a35" />
          <stop offset="78%" stopColor="#7a3127" />
          <stop offset="86%" stopColor="#a4502c" />
        </linearGradient>
        <radialGradient id="emberGlow" cx="50%" cy="100%" r="60%">
          <stop offset="0%" stopColor="#d46a32" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#d46a32" stopOpacity="0" />
        </radialGradient>
        <filter id="fogBlur" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="18" />
        </filter>
      </defs>

      <rect width="1600" height="900" fill="url(#sky)" />
      <ellipse cx="800" cy="760" rx="900" ry="260" fill="url(#emberGlow)" />

      {STARS.map((s, i) => (
        <circle
          key={i}
          cx={s.x}
          cy={s.y}
          r={s.size}
          fill="#efe3c6"
          opacity={0.55}
          className={s.twinkle ? 'twinkle' : undefined}
          style={s.twinkle ? { animationDelay: `${s.delay}s` } : undefined}
        />
      ))}

      {/* Far hills: lighter than the ridge in front of them (.far-ridge in
          title.css), so its crest, where the critters walk, reads as the ground. */}
      <path
        d="M0 640 C120 600 210 610 320 588 C440 564 520 600 640 590 C760 580 860 540 980 552 C1100 564 1180 600 1300 590 C1420 580 1520 560 1600 572 L1600 900 L0 900 Z"
        fill="#4b2448"
      />


      {/* Fog bands */}
      <g filter="url(#fogBlur)" opacity="0.5">
        <ellipse className="fog a" cx="500" cy="700" rx="520" ry="34" fill="#8b6f8f" />
        <ellipse className="fog b" cx="1200" cy="725" rx="600" ry="30" fill="#7a5c80" />
      </g>
    </svg>
  );
}

export const Backdrop = memo(BackdropImpl);

/** An arched window, lit from inside. */
function Window({ x, y, w, h, flicker }: { x: number; y: number; w: number; h: number; flicker?: 'fast' | 'slow' }) {
  const r = w / 2;
  return (
    <path
      d={`M${x} ${y + h} L${x} ${y + r} A${r} ${r} 0 0 1 ${x + w} ${y + r} L${x + w} ${y + h} Z`}
      fill="#f0a84a"
      className={flicker === 'fast' ? 'flicker' : flicker === 'slow' ? 'flicker slow' : undefined}
    />
  );
}

/**
 * What stands on the far ridge: the ruined academy on a knoll, and dead trees.
 * They live on the ridge (an HTML flat whose height follows the screen, not
 * the backdrop's scale), so wherever its crest falls they stand on it. Each
 * darkens toward the sky and fades into the ridge's colour at its foot, which
 * sinks a little into the ridge, so it reads against the sky and roots in the ground.
 */
function RidgePropsImpl() {
  return (
    <>
      <svg className="ridge-prop academy" viewBox="0 0 220 280" aria-hidden>
        <defs>
          {/* Lightens toward the foot of the walls, into the knoll's colour. */}
          <linearGradient id="academyFade" x1="0" y1="0" x2="0" y2="280" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1d0e25" />
            <stop offset="50%" stopColor="#27122e" />
            <stop offset="78%" stopColor="#36193a" />
          </linearGradient>
        </defs>
        <g fill="url(#academyFade)">
          {/* towers, tallest in the middle */}
          <rect x="52" y="120" width="24" height="104" />
          <path d="M48 122 L64 64 L80 122 Z" />
          <rect x="84" y="84" width="34" height="130" />
          <path d="M80 86 L101 6 L122 86 Z" />
          <rect x="78" y="128" width="46" height="4" />
          <rect x="124" y="140" width="22" height="80" />
          <path d="M120 142 L135 104 L150 142 Z" />
          {/* the hall between them, crenellated */}
          <path d="M70 216 L70 156 L74 156 L74 151 L79 151 L79 156 L124 156 L124 151 L129 151 L129 156 L134 156 L134 151 L139 151 L139 156 L146 156 L146 216 Z" />
          {/* a broken curtain wall */}
          <path d="M146 214 L146 190 L152 190 L152 194 L158 194 L158 186 L164 186 L165 198 L170 194 L172 204 L176 200 L180 218 Z" />
        </g>
        {/* The knoll it stands on: the ridge itself rising, in the ridge's own
            colour, its long slopes running out into the crest past the walls.
            Drawn over the foot of the walls so they rise out of the rock. */}
        <path
          d="M-110 284 L-110 258 C-60 256 -20 252 10 244 C30 238 42 228 52 222 L58 216 L66 218 L76 212 L86 214 L96 209 L108 211 L118 207 L128 211 L138 209 L148 213 L158 211 L168 215 L180 216 C196 222 212 234 236 244 C262 252 300 256 340 258 L340 284 Z"
          fill="#3a1b3a"
        />
        <Window x={98} y={102} w={6} h={11} flicker="fast" />
        <Window x={98} y={148} w={6} h={10} />
        <Window x={61} y={146} w={5} h={9} />
        <Window x={132} y={164} w={4} h={8} flicker="slow" />
      </svg>
      <DeadTree id="a" />
      <DeadTree id="b" />
    </>
  );
}

function DeadTree({ id }: { id: string }) {
  const stroke = `url(#treeFade-${id})`;
  return (
    <svg className={`ridge-prop tree ${id}`} viewBox="0 0 64 100" aria-hidden>
      <defs>
        <linearGradient id={`treeFade-${id}`} x1="0" y1="0" x2="0" y2="100" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22102a" />
          <stop offset="88%" stopColor="#3a1b3a" />
        </linearGradient>
      </defs>
      <g stroke={stroke} fill="none" strokeLinecap="round">
        <path d="M32 104 C31 88 33 74 31 60 C30 52 31 46 30 38" strokeWidth={5} />
        <path d="M31 62 C25 56 18 52 11 42 M31 52 C37 46 42 40 48 28 M30 40 C28 32 30 26 27 16" strokeWidth={3} />
        <path d="M11 42 L6 34 M14 46 L4 44 M48 28 L52 20 M45 33 L55 33 M27 16 L24 8 M28 22 L33 14" strokeWidth={1.8} />
      </g>
    </svg>
  );
}

export const RidgeProps = memo(RidgePropsImpl);

/**
 * Moon + title lockup. Where a letter crosses the moon it turns to ink, as if
 * the title were cut out of the moonlight.
 */
function TitleLockupImpl({ title }: { title: string }) {
  const moon = { cx: 640, cy: 128, r: 118 };
  const rise = (
    <animate attributeName="cy" from={moon.cy + 160} to={moon.cy} dur="2.2s" begin="0s" fill="freeze" calcMode="spline" keySplines="0.2 0.7 0.2 1" keyTimes="0;1" />
  );
  return (
    <svg className="lockup" viewBox="0 0 1000 250" role="img" aria-label={title}>
      <defs>
        <radialGradient id="moonFace" cx="42%" cy="38%" r="70%">
          <stop offset="0%" stopColor="#f6edd6" />
          <stop offset="70%" stopColor="#e4d6b4" />
          <stop offset="100%" stopColor="#c7b48c" />
        </radialGradient>
        <radialGradient id="moonHalo" cx="50%" cy="50%" r="50%">
          <stop offset="55%" stopColor="#eadfc4" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#eadfc4" stopOpacity="0" />
        </radialGradient>
        <clipPath id="inMoon">
          <circle cx={moon.cx} cy={moon.cy} r={moon.r}>
            {rise}
          </circle>
        </clipPath>
        <mask id="outMoon">
          <rect x="-50" y="-200" width="1100" height="600" fill="#fff" />
          <circle cx={moon.cx} cy={moon.cy} r={moon.r} fill="#000">
            {rise}
          </circle>
        </mask>
      </defs>

      <circle cx={moon.cx} cy={moon.cy} r={moon.r * 1.7} fill="url(#moonHalo)">
        {rise}
      </circle>
      <circle cx={moon.cx} cy={moon.cy} r={moon.r} fill="url(#moonFace)">
        {rise}
      </circle>
      <g opacity="0.18" fill="#8a7650">
        <animateTransform attributeName="transform" type="translate" from="0 160" to="0 0" dur="2.2s" fill="freeze" calcMode="spline" keySplines="0.2 0.7 0.2 1" keyTimes="0;1" />
        <circle cx={600} cy={100} r={22} />
        <circle cx={690} cy={150} r={14} />
        <circle cx={612} cy={176} r={9} />
        <circle cx={668} cy={84} r={8} />
      </g>

      <text className="lockup-text" x="500" y="196" textAnchor="middle" mask="url(#outMoon)" fill="#eadfc4">
        {title}
      </text>
      <text className="lockup-text" x="500" y="196" textAnchor="middle" clipPath="url(#inMoon)" fill="#150c18">
        {title}
      </text>
    </svg>
  );
}

export const TitleLockup = memo(TitleLockupImpl);
