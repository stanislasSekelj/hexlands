// The old oak table the board rests on: planks with grain, a scorched ritual
// ring under the board, candle wax, and a pool of candlelight fading into dark.

import { memo } from 'react';

const PLANK = 118; // plank width in viewBox units

function TableSurfaceImpl() {
  const seams = Array.from({ length: 10 }, (_, i) => i * PLANK + 40);
  return (
    <svg className="table-surface" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        {/* Long horizontal grain: stretched fractal noise turned into dark streaks. */}
        <filter id="woodGrain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.0022 0.11" numOctaves="4" seed="11" result="n" />
          <feColorMatrix
            in="n"
            values="0 0 0 0 0.05
                    0 0 0 0 0.025
                    0 0 0 0 0.015
                    0 0 0 1.9 -0.78"
          />
        </filter>
        <filter id="woodKnots" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="turbulence" baseFrequency="0.006 0.02" numOctaves="2" seed="4" />
          <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.2  0 0 0 0 0.11  0 0 0 0.9 -0.42" />
        </filter>
        <radialGradient id="candlelight" cx="40%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#ffb469" stopOpacity="0.30" />
          <stop offset="45%" stopColor="#d9763a" stopOpacity="0.10" />
          <stop offset="100%" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="tableVignette" cx="50%" cy="50%" r="72%">
          <stop offset="45%" stopColor="#050204" stopOpacity="0" />
          <stop offset="100%" stopColor="#050204" stopOpacity="0.92" />
        </radialGradient>
      </defs>

      <rect width="1600" height="1000" fill="#2e1c13" />
      <rect width="1600" height="1000" filter="url(#woodKnots)" />
      <rect width="1600" height="1000" filter="url(#woodGrain)" />

      {/* Plank seams: a dark gap with a faint worn highlight below it. */}
      {seams.map((y, i) => (
        <g key={i}>
          <rect x={0} y={y} width={1600} height={3} fill="#0f0806" opacity={0.85} />
          <rect x={0} y={y + 3} width={1600} height={1.5} fill="#7a5134" opacity={0.18} />
          {/* staggered butt joints */}
          <rect x={(i * 563) % 1500} y={y - PLANK + 3} width={3} height={PLANK - 3} fill="#0f0806" opacity={0.7} />
          <circle cx={((i * 563) % 1500) - 14} cy={y - PLANK / 2} r={2.4} fill="#120906" opacity={0.8} />
          <circle cx={((i * 563) % 1500) + 17} cy={y - PLANK / 2} r={2.4} fill="#120906" opacity={0.8} />
        </g>
      ))}

      {/* Scorched ritual ring, mostly hidden under the board. */}
      <g fill="none" stroke="#0d0504" opacity={0.55}>
        <circle cx={800} cy={500} r={455} strokeWidth={10} />
        <circle cx={800} cy={500} r={478} strokeWidth={2} strokeDasharray="2 14" />
      </g>

      {/* Old candle wax */}
      <g fill="#cdbb98" opacity={0.55}>
        <path d="M232 176 C246 168 268 172 270 184 C272 196 256 202 244 198 C236 206 222 204 220 194 C214 186 222 178 232 176 Z" />
        <circle cx={286} cy={190} r={4} />
        <path d="M1358 808 C1372 800 1390 806 1390 818 C1390 828 1376 832 1366 828 C1356 834 1344 828 1346 818 C1346 812 1350 808 1358 808 Z" />
      </g>

      <rect className="candle-pool" width="1600" height="1000" fill="url(#candlelight)" />
      <rect width="1600" height="1000" fill="url(#tableVignette)" />
    </svg>
  );
}

export const TableSurface = memo(TableSurfaceImpl);
