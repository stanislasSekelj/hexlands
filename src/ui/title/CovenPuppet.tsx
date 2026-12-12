// The four coven characters, drawn as shadow puppets. Ink silhouettes; the
// coven's color appears only as light (eyes, flame, lantern, stars, leaves).

import type { CovenId } from '../../engine';

const INK = '#150c18';

function Eyes({ x1, x2, y, color }: { x1: number; x2: number; y: number; color: string }) {
  return (
    <g className="eyes" fill={color}>
      <ellipse cx={x1} cy={y} rx={2.2} ry={1.5} />
      <ellipse cx={x2} cy={y} rx={2.2} ry={1.5} />
    </g>
  );
}

function Pyromancer({ c }: { c: string }) {
  return (
    <>
      <line x1={140} y1={292} x2={146} y2={74} stroke={INK} strokeWidth={5} strokeLinecap="round" />
      <g className="light flame">
        <path d="M146 26 C137 42 134 54 139 63 C142 70 151 70 154 63 C158 54 154 42 146 26 Z" fill={c} />
        <path d="M146 44 C142 52 142 58 144 62 C146 65 149 64 150 61 C151 57 150 51 146 44 Z" fill="#ffe2a8" />
      </g>
      <g className="light embers" fill={c}>
        <circle cx={144} cy={40} r={1.6} />
        <circle cx={149} cy={44} r={1.2} />
        <circle cx={142} cy={48} r={1} />
      </g>
      <path
        fill={INK}
        d="M38 292 L46 282 C50 240 54 204 58 172 C62 148 66 130 74 118 C76 101 83 86 97 78 C104 91 110 104 112 118 C120 130 124 150 126 172 C129 206 133 244 136 282 L144 292 L132 286 L122 292 L112 285 L100 292 L88 286 L76 292 L64 285 L52 292 Z"
      />
      <path fill={INK} d="M112 148 C122 148 132 142 140 134 L144 142 C136 154 124 160 112 162 Z" />
      <ellipse cx={96} cy={110} rx={10} ry={13} fill="#050206" />
      <Eyes x1={92} x2={100} y={110} color={c} />
    </>
  );
}

function DrownedSinger({ c }: { c: string }) {
  return (
    <>
      <g className="lantern">
        <line x1={40} y1={150} x2={38} y2={170} stroke={INK} strokeWidth={2} />
        <path d="M30 170 L46 170 L48 176 L46 194 L30 194 L28 176 Z" fill={INK} />
        <rect className="light" x={32} y={175} width={12} height={16} rx={2} fill={c} />
        <path d="M34 194 L42 194 L38 200 Z" fill={INK} />
      </g>
      <path
        fill={INK}
        d="M58 292 C62 250 60 212 64 172 C66 140 70 110 76 90 C80 70 88 56 98 56 C108 56 114 70 116 90 C122 112 124 140 126 172 C130 212 134 250 138 292 C132 286 126 292 120 286 C114 292 108 286 102 292 C96 286 90 292 84 286 C78 292 72 286 66 292 Z"
      />
      {/* Long wet hair spilling past the veil */}
      <path d="M80 84 C74 120 72 160 76 200 M116 90 C122 130 124 170 120 210" stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" />
      <path fill={INK} d="M70 148 C60 150 50 148 42 144 L40 152 C50 158 62 160 72 160 Z" />
      <ellipse cx={98} cy={84} rx={11} ry={14} fill="#050206" />
      <Eyes x1={94} x2={102} y={86} color={c} />
      <g className="light drips" fill={c}>
        <circle cx={70} cy={286} r={1.6} />
        <circle cx={104} cy={288} r={1.4} />
        <circle cx={124} cy={286} r={1.6} />
      </g>
    </>
  );
}

function ThornDruid({ c }: { c: string }) {
  return (
    <>
      <g stroke={INK} strokeWidth={4.5} strokeLinecap="round" fill="none">
        <path d="M40 292 C43 240 35 200 40 150 C42 120 35 100 42 76" />
        <path d="M40 132 L30 124 M39 108 L51 100 M41 90 L31 82" strokeWidth={2.5} />
      </g>
      <g className="light leaves" fill={c}>
        <ellipse cx={46} cy={70} rx={3} ry={6} transform="rotate(30 46 70)" />
        <ellipse cx={37} cy={70} rx={2.6} ry={5.4} transform="rotate(-35 37 70)" />
        <ellipse cx={42} cy={64} rx={2.4} ry={5} />
      </g>
      <g stroke={INK} strokeWidth={4} strokeLinecap="round" fill="none" className="antlers">
        <path d="M90 106 C84 92 78 84 68 74 M78 86 C72 86 66 82 61 74 M84 94 C80 82 82 72 80 62" />
        <path d="M106 106 C112 92 118 84 128 74 M118 86 C124 86 130 82 135 74 M112 94 C116 82 114 72 116 62" />
      </g>
      <path
        fill={INK}
        d="M44 292 C50 248 56 212 62 180 C66 154 72 136 80 124 C82 112 88 103 98 103 C108 103 114 112 116 124 C124 136 128 154 132 180 C136 212 140 248 146 292 L138 284 L130 292 L120 283 L110 292 L98 284 L86 292 L74 283 L62 292 L52 284 Z"
      />
      <path fill={INK} d="M64 184 C56 182 48 176 43 168 L47 162 C53 168 59 172 68 172 Z" />
      <ellipse cx={98} cy={120} rx={10} ry={12} fill="#050206" />
      <Eyes x1={94} x2={102} y={121} color={c} />
    </>
  );
}

function Star({ x, y, r }: { x: number; y: number; r: number }) {
  return <path d={`M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28} Z`} />;
}

function Astrologer({ c }: { c: string }) {
  return (
    <>
      <line x1={140} y1={292} x2={142} y2={96} stroke={INK} strokeWidth={4.5} strokeLinecap="round" />
      <path className="light" d="M150 70 C140 68 132 76 132 86 C132 96 140 104 150 102 C143 99 139 93 139 86 C139 79 143 73 150 70 Z" fill={c} />
      <path
        fill={INK}
        d="M42 292 C48 250 54 216 60 186 C64 162 70 144 78 134 C80 126 86 122 96 122 C106 122 112 126 114 134 C122 144 128 162 132 186 C136 216 142 250 150 292 Z"
      />
      {/* Star-pricked cloak */}
      <g className="light cloak-stars" fill={c}>
        <Star x={74} y={210} r={4} />
        <Star x={110} y={186} r={3} />
        <Star x={92} y={246} r={4.5} />
        <Star x={124} y={234} r={3} />
        <Star x={66} y={262} r={3} />
      </g>
      <path fill={INK} d="M126 170 C132 168 136 162 140 156 L144 162 C140 172 134 178 126 182 Z" />
      {/* Crooked hat */}
      <path fill={INK} d="M77 124 C82 98 88 72 96 52 C100 40 110 30 124 27 C114 38 109 52 109 66 C110 86 112 106 115 124 Z" />
      <ellipse cx={96} cy={124} rx={33} ry={6} fill={INK} />
      <ellipse cx={96} cy={136} rx={12} ry={10} fill="#050206" />
      <Eyes x1={92} x2={100} y={136} color={c} />
      <g className="light orbit" fill={c}>
        <Star x={126} y={40} r={4} />
        <Star x={90} y={34} r={2.6} />
      </g>
    </>
  );
}

const FIGURES: Record<CovenId, (p: { c: string }) => React.JSX.Element> = {
  ashen: Pyromancer,
  drowned: DrownedSinger,
  thorn: ThornDruid,
  hollow: Astrologer,
};

export function CovenPuppet({ coven, color }: { coven: CovenId; color: string }) {
  const Figure = FIGURES[coven];
  return (
    <svg className={`puppet-svg ${coven}`} viewBox="0 0 180 300" style={{ ['--c' as string]: color }} aria-hidden>
      <defs>
        <radialGradient id={`pool-${coven}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="0.55" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="pool" cx={92} cy={290} rx={78} ry={14} fill={`url(#pool-${coven})`} />
      <g className="figure">
        <Figure c={color} />
      </g>
    </svg>
  );
}
