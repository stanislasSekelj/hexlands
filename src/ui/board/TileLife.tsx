// A tile's working life. When a roll wakes a tile, its printed motif gives way
// to a scene (a mine, a woodcutters' clearing, a quarry face, a hunt, a moonlit
// harvest), and small hooded minions in their owners' colours walk out from the
// buildings that earned the cards, work the tile, and carry the haul home.
//
// Geometry is in board units, around the tile's centre: a pointy-top hex of
// radius 60 (Board's S), with the number token covering r 18 in the middle.
// The timing (walk in, work, walk home) lives in styles.css under "Tile life",
// tuned to LEAVE_MS in awake.ts. Three layers: the scene under the tokens
// (WorkScene), the workers under the buildings (TileWorkers), and what flies
// above every piece (TileSky).

import { RESOURCE_INFO, TERRAIN_INFO } from '../../content';
import { TERRAIN_RESOURCE, type Terrain } from '../../engine';
import { hash01, mix } from '../color';

type Working = Exclude<Terrain, 'mire'>;
type Tool = 'pick' | 'axe' | 'hammer' | 'sickle' | 'bow';

const TOOL: Record<Working, Tool> = {
  caverns: 'pick',
  woods: 'axe',
  quarry: 'hammer',
  gardens: 'sickle',
  meadows: 'bow',
};
/** One stroke of the tool, in seconds (the bow is slower: draw, hold, loose). */
const CYCLE: Record<Exclude<Tool, 'bow'>, number> = { pick: 1.1, axe: 1.2, hammer: 0.9, sickle: 1.0 };

/**
 * The hunt. The griffin laps the sky over the tile on an ellipse (seen from the
 * side: rightward along the far arc, back along the near one), from `start` s,
 * `lap` s a round, `height` above its shadow on the ground. Each archer looses
 * once a lap, aimed where the griffin will be when the arrow gets there. "The
 * hunt" in styles.css uses the same numbers: a bow looses at `loose` of its lap,
 * and its arrow reaches the mark `flight` s later.
 */
const HUNT = { cx: 0, cy: -50, rx: 34, ry: 7, height: 30, lap: 6, start: 1.2, loose: 0.2, flight: 0.36 };

/** Where the griffin is, `t` s into its lap. */
function griffinAt(t: number) {
  const a = (2 * Math.PI * t) / HUNT.lap;
  return { x: HUNT.cx - HUNT.rx * Math.cos(a), y: HUNT.cy - HUNT.ry * Math.sin(a) };
}

const METAL = '#b9b1a3';
const HAFT = '#4e3825';

/** Where minions stand, facing the work in front of them (which sits 12 units further along). */
const STATIONS = [
  { x: -29, y: 6, face: -1 },
  { x: 29, y: 6, face: 1 },
  { x: -20, y: 34, face: -1 },
  { x: 20, y: 34, face: 1 },
  { x: -23, y: -21, face: -1 },
  { x: 23, y: -21, face: 1 },
] as const;
const REACH = 12;
/** After arriving (at 1.5 s) the minions work flat out this long, then settle to a steady pace; see "Tile life" in styles.css. */
const BURST_SECONDS = 4.5;

// ── The scene, printed under the grain like the motif it replaces ──────────

export function WorkScene({ terrain, id }: { terrain: Terrain; id: number }) {
  if (terrain === 'mire') return null;
  return (
    <g clipPath="url(#tileClip)">
      <Landmark terrain={terrain} />
      {STATIONS.map((st, i) => (
        <g key={i} transform={`translate(${st.x + st.face * REACH},${st.y})`}>
          <WorkTarget terrain={terrain} face={st.face} small={i >= 4} seed={hash01(id, i, 5)} />
        </g>
      ))}
    </g>
  );
}

function Landmark({ terrain }: { terrain: Working }) {
  const t = TERRAIN_INFO[terrain];
  switch (terrain) {
    case 'caverns':
      return (
        <>
          {/* The mine mouth, propped with timber, lit from inside. */}
          <path d="M-22,-24 C-20,-44 -9,-53 0,-53 C9,-53 20,-44 22,-24 Z" fill="#1c1824" />
          <path d="M-22,-24 C-20,-44 -9,-53 0,-53 C-6,-48 -12,-38 -14,-24 Z" fill="#fff" opacity={0.04} />
          <path d="M-9,-24 L-9,-37 C-9,-44 9,-44 9,-37 L9,-24 Z" fill="#06050a" />
          <ellipse className="mine-glow" cx={0} cy={-29} rx={7} ry={4.5} fill={t.accent} opacity={0.5} filter="url(#glow)" />
          <rect x={-11} y={-40} width={2.4} height={16} fill="#5a4028" />
          <rect x={8.6} y={-40} width={2.4} height={16} fill="#5a4028" />
          <rect x={-13} y={-42.4} width={26} height={3} rx={0.6} fill="#6b4c30" />
          {/* A cart of crystals on the way out. */}
          <path d="M-12,49 L12,49" stroke="#3a3540" strokeWidth={1} />
          <path d="M-9,39 L9,39 L7,46 L-7,46 Z" fill="#3b2d22" stroke="#1a130d" strokeWidth={0.8} />
          <path
            d="M-6,39 L-4,33 L-2,39 Z M-1,39 L1.5,31 L3.5,39 Z M4,39 L5.5,35 L7,39 Z"
            fill={t.accent}
            opacity={0.85}
            filter="url(#glow)"
          />
          <circle cx={-4.5} cy={47} r={2} fill="#1a130d" />
          <circle cx={4.5} cy={47} r={2} fill="#1a130d" />
        </>
      );
    case 'woods':
      return (
        <>
          {/* Cut logs, stacked. */}
          {[
            [-8, -30],
            [4, -30],
            [-2, -36],
          ].map(([x, y], k) => (
            <g key={k} transform={`translate(${x},${y})`}>
              <rect x={-12} y={-3} width={14} height={6} rx={2.6} fill="#3d2a1b" />
              <ellipse cx={2} cy={0} rx={2.4} ry={3} fill="#b08a5a" />
              <ellipse cx={2} cy={0} rx={1.2} ry={1.6} fill="none" stroke="#7a5a36" strokeWidth={0.6} />
            </g>
          ))}
          {/* A stump with the axe left in it. */}
          <ellipse cx={0} cy={47} rx={7} ry={2} fill="#000" opacity={0.4} />
          <path d="M-6,47 L-6,41 L6,41 L6,47 Z" fill="#2e1f14" />
          <ellipse cx={0} cy={41} rx={6} ry={2.2} fill="#b08a5a" />
          <path d="M1,41 L8,33" stroke={HAFT} strokeWidth={1.4} />
          <path d="M-1,42 L1.5,38.5 L4,40.5 Z" fill={METAL} />
        </>
      );
    case 'quarry':
      return (
        <>
          {/* The cut face, with a rune the size of a door. */}
          <path d="M-22,-24 L-22,-36 L-11,-36 L-11,-47 L11,-47 L11,-39 L22,-39 L22,-24 Z" fill="#2c221b" stroke="#17110d" strokeWidth={1} />
          <path d="M-22,-36 L-11,-36 M-11,-47 L11,-47 M11,-39 L22,-39" stroke="#6b5544" strokeWidth={1.2} />
          <path
            className="rune-pulse"
            d="M-5,-43 L0,-31 L5,-43 M0,-31 L0,-26"
            stroke={t.accent}
            strokeWidth={2}
            fill="none"
            filter="url(#glow)"
          />
          {/* Cut stones waiting to be hauled. */}
          <path
            d="M-10,47 L-10,41 L-2,40 L-1,47 Z M0,47 L0,42 L8,41.5 L9,47 Z M-5,41 L-5,36 L3,35.5 L3.5,41 Z"
            fill="#3b2f27"
            stroke="#1a1310"
            strokeWidth={0.8}
          />
        </>
      );
    case 'gardens':
      return (
        <>
          {/* A harvest basket, heaped with moonflowers. */}
          <path d="M-13,-35 L13,-35 L10,-23 L-10,-23 Z" fill="#5e4428" stroke="#2c1f12" strokeWidth={0.8} />
          <path d="M-12,-31 L12,-31 M-11,-27 L11,-27 M-6,-35 L-5,-23 M0,-35 L0,-23 M6,-35 L5,-23" stroke="#3a2a17" strokeWidth={0.7} />
          {[-8, -3, 3, 8, 0].map((x, k) => (
            <Flower key={k} x={x} y={k === 4 ? -40 : -36.5} size={0.75} t={t} />
          ))}
          {[-9, 0, 9].map((x, k) => (
            <Flower key={`b${k}`} x={x} y={44 - (k % 2) * 3} size={0.8} t={t} />
          ))}
        </>
      );
    case 'meadows':
      return (
        <>
          {/* A hunters' hide of stretched skins. */}
          <path d="M-15,-24 L0,-47 L15,-24 Z" fill="#3a2c18" stroke="#1d150b" strokeWidth={0.9} />
          <path d="M0,-47 L5,-24 L-5,-24 Z" fill="#120d07" />
          <path d="M-3,-51 L3,-43 M3,-51 L-3,-43" stroke={HAFT} strokeWidth={1.2} />
          <path d="M-9,-33 L-7,-31 M8,-34 L10,-31" stroke={t.accent} strokeWidth={0.6} opacity={0.5} />
          {/* Feathers already gathered. */}
          {[-7, 0, 7].map((x, k) => (
            <path
              key={k}
              transform={`translate(${x},${45 - k}) rotate(${60 + k * 35}) scale(0.7)`}
              d="M0,10 C-5,3 -4.5,-7 0,-11 C4.5,-7 5,3 0,10 M0,12 L0,-9"
              stroke={t.accent}
              strokeWidth={1.1}
              fill={t.accent}
              fillOpacity={0.2}
              opacity={0.75}
            />
          ))}
        </>
      );
  }
}

function Flower({ x, y, size, t }: { x: number; y: number; size: number; t: { accent: string } }) {
  return (
    <g transform={`translate(${x},${y}) scale(${size})`}>
      {Array.from({ length: 5 }, (_, k) => (
        <ellipse key={k} cx={0} cy={-3.6} rx={1.9} ry={3.4} fill={t.accent} opacity={0.85} transform={`rotate(${72 * k})`} />
      ))}
      <circle r={1.6} fill="#efe6b0" />
    </g>
  );
}

/** What a minion works on, standing on the ground line (y = 0). */
function WorkTarget({ terrain, face, small, seed }: { terrain: Working; face: number; small: boolean; seed: number }) {
  const t = TERRAIN_INFO[terrain];
  const shadow = (rx: number) => <ellipse cx={0} cy={0.6} rx={rx} ry={1.8} fill="#000" opacity={0.4} />;
  switch (terrain) {
    case 'caverns':
      return (
        <g transform={`scale(${small ? 0.8 : 1})`}>
          {shadow(7)}
          <path d="M-1,0 L-3.6,-6 L-0.6,-16 L1.8,-6 Z" fill={t.accent} opacity={0.92} filter="url(#glow)" />
          <path d="M-0.6,-16 L1.8,-6 L-1,0 Z" fill="#fff" opacity={0.28} />
          <path d="M2,0 L1.6,-5 L5.4,-10.5 L5.8,-4 Z" fill={t.accent} opacity={0.82} filter="url(#glow)" />
          <path d="M-3,0 L-7,-3 L-8.4,-8.5 L-4,-4.2 Z" fill={t.accent} opacity={0.76} filter="url(#glow)" />
        </g>
      );
    case 'woods':
      if (small) {
        // A felled trunk, being cut into lengths.
        return (
          <g>
            {shadow(9)}
            <rect x={-9} y={-5} width={18} height={5} rx={2.4} fill="#3d2a1b" />
            <ellipse cx={face * 9} cy={-2.5} rx={1.8} ry={2.5} fill="#b08a5a" />
            <path d={`M${-face * 2},-5 L${-face * 0.5},-2.6 L${face},-5 Z`} fill="#b08a5a" />
          </g>
        );
      }
      return (
        <g>
          {shadow(6)}
          {/* Lighter than the printed pines, so the tree being felled stands out. */}
          <rect x={-1.8} y={-12} width={3.6} height={12} fill="#4a3322" />
          <path d={`M${-face * 1.8},-5 L${-face * 0.1},-3.4 L${-face * 1.8},-1.8 Z`} fill="#c9a06a" />
          <path d="M0,-36 L8.5,-17 L-8.5,-17 Z" fill="#2b4a35" stroke="#08100a" strokeWidth={0.7} />
          <path d="M0,-36 L8.5,-17 L0,-17 Z" fill="#6f9a74" opacity={0.3 + seed * 0.12} />
          <path d="M0,-28 L10,-10 L-10,-10 Z" fill="#2b4a35" stroke="#08100a" strokeWidth={0.7} />
          <path d="M0,-28 L10,-10 L0,-10 Z" fill="#6f9a74" opacity={0.24 + seed * 0.12} />
        </g>
      );
    case 'quarry':
      return (
        <g transform={`scale(${small ? 0.85 : 1})`}>
          {shadow(7)}
          <path d="M-6.5,0 L-6,-10 L5,-11.5 L6.5,0 Z" fill="#3b2f27" stroke="#1a1310" strokeWidth={0.8} />
          <path d="M-6,-10 L5,-11.5 L6.5,-9 L-5,-8 Z" fill="#fff" opacity={0.07} />
          <path d="M-2,-8.4 L0.5,-4 L3,-8.4 M0.5,-4 L0.5,-1.4" stroke={t.accent} strokeWidth={1.1} fill="none" opacity={0.65} />
        </g>
      );
    case 'gardens':
      return (
        <g transform={`scale(${small ? 0.85 : 1})`}>
          {shadow(6)}
          <path
            d="M0,0 C-1,-4 -3,-7 -4,-10 M0,0 C0.5,-5 1,-9 1,-13 M0,0 C1.5,-3 3,-5 4.5,-7.5"
            stroke={t.dark}
            strokeWidth={1.4}
            fill="none"
          />
          <path d="M-1,-4 C-4,-5 -5,-3 -5,-2 C-3,-2 -2,-3 -1,-4 Z M1,-6 C4,-7 5,-5 5,-4 C3,-4 2,-5 1,-6 Z" fill={t.dark} />
          <Flower x={-4} y={-10.5} size={0.72} t={t} />
          <Flower x={1} y={-13.5} size={0.8} t={t} />
          <Flower x={4.6} y={-8} size={0.62} t={t} />
        </g>
      );
    case 'meadows':
      return (
        <g transform={`scale(${small ? 0.85 : 1})`}>
          {shadow(6)}
          <path
            d="M-1,0 C-2,-6 -5,-9 -9,-11 M-3.4,-5 L-6.5,-2.5 M-5.6,-8.2 L-8.4,-5.4 M1,0 C1.5,-7 4,-11 8,-14 M3,-6.4 L6.4,-5.2 M5.2,-10.2 L8.4,-9.4"
            stroke={t.dark}
            strokeWidth={1.6}
            strokeLinecap="round"
            fill="none"
          />
        </g>
      );
  }
}

// ── The workers, above the tokens and below the buildings they come from ─────

export interface WorkerSpec {
  color: string;
  /** The building that earned the card, relative to the tile's centre. */
  from: { x: number; y: number };
}

interface TileLifeProps {
  terrain: Terrain;
  id: number;
  workers: WorkerSpec[];
  leaving: boolean;
}

/** Each worker takes the free station nearest its building, so few paths cross. */
function place(workers: WorkerSpec[]) {
  const free = STATIONS.map((_, i) => i);
  return workers.map((w) => {
    free.sort((a, b) => dist(STATIONS[a], w.from) - dist(STATIONS[b], w.from));
    return { w, st: STATIONS[free.shift()!] };
  });
}

const aimAll = (placed: ReturnType<typeof place>, id: number) => placed.map(({ st }, i) => aimShot(st, i, hash01(id, i, 11)));

/** Lines an archer's draw and loose up with the griffin's lap (--shot in styles.css). */
const shotTiming = (shot: Shot) => ({ ['--shot' as string]: `${(HUNT.start + shot.loosed - HUNT.loose * HUNT.lap).toFixed(2)}s` });

/** On the ground: the workers, and on the hunting grounds the griffin's shadow. */
export function TileWorkers({ terrain, id, workers, leaving }: TileLifeProps) {
  if (terrain === 'mire') return null;
  const tool = TOOL[terrain];
  const res = TERRAIN_RESOURCE[terrain]!;
  const haul = RESOURCE_INFO[res].color;

  const placed = place(workers);
  const shots = tool === 'bow' ? aimAll(placed, id) : [];

  return (
    <g className={leaving ? 'tile-life leaving' : 'tile-life'} pointerEvents="none">
      {terrain === 'meadows' && <GriffinShadow />}
      {placed.map(({ w, st }, i) => {
        const shot = shots[i];
        let timing: Record<string, string | number>;
        if (shot) {
          timing = shotTiming(shot);
        } else {
          const cyc = CYCLE[tool as Exclude<Tool, 'bow'>];
          const phase = hash01(id, i, 11) * cyc;
          // Strokes in the first burst of work, before they settle to a steady pace.
          const strokes = Math.max(1, Math.floor((BURST_SECONDS - phase) / cyc));
          timing = { '--cyc': `${cyc}s`, '--phase': `${phase.toFixed(2)}s`, '--n': strokes };
        }
        return (
          <g key={i} transform={`translate(${st.x},${st.y})`} style={timing}>
            <Sparks terrain={terrain} face={st.face} seed={hash01(id, i, 13)} />
            <g
              className="minion-walk"
              style={{
                ['--fx' as string]: `${(w.from.x - st.x).toFixed(1)}px`,
                ['--fy' as string]: `${(w.from.y - st.y).toFixed(1)}px`,
              }}
            >
              <g transform={`scale(${shot ? shot.face : st.face},1)`}>
                <Minion color={w.color} tool={tool} haul={haul} aim={shot} />
              </g>
            </g>
          </g>
        );
      })}
    </g>
  );
}

/**
 * In the air, drawn above every piece on the board: the griffin, each arrow once
 * it leaves the bow, and the feather the first hit of a lap knocks loose.
 */
export function TileSky({ terrain, id, workers, leaving }: TileLifeProps) {
  if (terrain !== 'meadows') return null;
  const shots = aimAll(place(workers), id);
  return (
    <g className={leaving ? 'tile-life leaving' : 'tile-life'} pointerEvents="none">
      {shots.map((shot, i) => (
        <g
          key={i}
          transform={`translate(${shot.from.x.toFixed(1)},${shot.from.y.toFixed(1)}) rotate(${shot.heading.toFixed(1)}) scale(${MINION_SCALE})`}
          style={shotTiming(shot)}
        >
          <Arrow className="arrow-fly" reach={shot.reach} />
        </g>
      ))}
      <Griffin />
      {shots[0] && <LooseFeather at={shots[0].hit} when={HUNT.start + shots[0].loosed + HUNT.flight} />}
    </g>
  );
}

const MINION_SCALE = 1.12;
const SHOULDER = { x: 1.6, y: -7.4 };

interface Shot {
  /** When the arrow leaves the bow, in s into the griffin's lap. */
  loosed: number;
  /** Where the arrow meets the griffin, around the tile's centre. */
  hit: { x: number; y: number };
  face: 1 | -1;
  /** The bow's angle and the arrow's flight to the griffin, in the minion's own frame. */
  angle: number;
  reach: number;
  /** Where the arrow is loosed (the archer's shoulder) and its heading, around the tile's centre. */
  from: { x: number; y: number };
  heading: number;
}

/** Turns an archer at its station towards the griffin, and leads the shot. */
function aimShot(st: { x: number; y: number }, i: number, seed: number): Shot {
  // Spread the archers around the lap, all after they have arrived. An archer
  // with the griffin right overhead waits for it to come round the far side.
  let loosed = (0.2 + 0.75 * ((i * 0.382 + 0.06 * seed) % 1)) * HUNT.lap;
  let hit = griffinAt(loosed + HUNT.flight);
  if (dist(hit, st) < 36) {
    loosed += HUNT.lap / 2;
    hit = griffinAt(loosed + HUNT.flight);
  }
  const face = hit.x >= st.x ? 1 : -1;
  const from = { x: st.x + face * SHOULDER.x * MINION_SCALE, y: st.y + SHOULDER.y * MINION_SCALE };
  const dx = (hit.x - from.x) * face;
  const dy = hit.y - from.y;
  return {
    loosed,
    hit,
    face,
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    reach: Math.hypot(dx, dy) / MINION_SCALE,
    from,
    heading: (Math.atan2(dy, dx * face) * 180) / Math.PI,
  };
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

/** A hooded minion, feet at the origin, facing right. */
function Minion({ color, tool, haul, aim }: { color: string; tool: Tool; haul: string; aim?: Shot }) {
  const shade = mix(color, '#000000', 0.5);
  const hood = mix(color, '#000000', 0.28);
  return (
    <g transform={`scale(${MINION_SCALE})`}>
      <ellipse cx={0} cy={0.6} rx={5.4} ry={1.7} fill="#000" opacity={0.45} />
      <g className="minion-bob">
        <path d="M-4.6,0.4 C-5.4,-5 -4.2,-9.6 0,-10.8 C4.2,-9.6 5.4,-5 4.6,0.4 Z" fill={color} stroke={shade} strokeWidth={0.8} />
        <path d="M-4.6,0.4 C-5.4,-5 -4.2,-9.6 0,-10.8 C-2,-8 -2.6,-4 -1.6,0.4 Z" fill={shade} opacity={0.55} />
        <path d="M-2.8,-14.6 L-6.6,-17.8 L-1.2,-16.4 Z" fill={hood} />
        <path d="M-3.8,-10.8 C-4.6,-14.6 -2.4,-17 1,-16.6 C4.4,-16.2 5.4,-13 4.6,-10.2 C2.6,-9 -1.6,-9.2 -3.8,-10.8 Z" fill={hood} />
        <ellipse cx={2} cy={-12.6} rx={2.1} ry={2.3} fill="#0d0907" />
        <circle cx={1.3} cy={-12.8} r={0.5} fill="#f6e7a6" />
        <circle cx={2.9} cy={-12.8} r={0.5} fill="#f6e7a6" />
        <g transform={`translate(${SHOULDER.x},${SHOULDER.y})`}>
          {tool === 'bow' ? <Bow angle={aim?.angle ?? -52} /> : <Swing tool={tool} shade={shade} />}
        </g>
        {/* The haul, carried home on the walk back. */}
        <path className="minion-haul" d="M0,-24 L2.6,-20.6 L0,-17.4 L-2.6,-20.6 Z" fill={haul} stroke="#120d09" strokeWidth={0.7} />
      </g>
    </g>
  );
}

function Swing({ tool, shade }: { tool: Exclude<Tool, 'bow'>; shade: string }) {
  return (
    <g className="minion-swing">
      <path d="M0,0 L3.6,0.4" stroke={shade} strokeWidth={2.4} strokeLinecap="round" />
      <path d="M2,0.3 L11.4,0.6" stroke={HAFT} strokeWidth={1.2} strokeLinecap="round" />
      {tool === 'pick' && <path d="M9.6,-4.6 Q13.2,0.6 9.6,5.6" stroke={METAL} strokeWidth={1.4} fill="none" strokeLinecap="round" />}
      {tool === 'axe' && <path d="M9.6,0 L13,0 C14.4,2.2 14,4.8 11.8,6.2 C11.8,3.8 11,2 9.6,1.2 Z" fill={METAL} />}
      {tool === 'hammer' && <rect x={10.2} y={-2.8} width={3.6} height={6.4} rx={0.6} fill="#6d6255" stroke="#2a231c" strokeWidth={0.6} />}
      {tool === 'sickle' && <path d="M10.6,0 C15.4,0.4 16.4,5.6 12.8,8.4 C14.2,5.6 13.2,2.4 10.6,1.4 Z" fill={METAL} />}
    </g>
  );
}

/**
 * Held out at arm's length toward the griffin: the limbs curve back toward the
 * archer, and the string is drawn to the shoulder (the origin). The arrow sits
 * nocked here until it is loosed; its flight is drawn in the sky (TileSky).
 */
function Bow({ angle }: { angle: number }) {
  return (
    <g transform={`rotate(${angle.toFixed(1)})`}>
      <path d="M0,0 L8.4,0" stroke="#3a2a1a" strokeWidth={2.2} strokeLinecap="round" />
      {/* Pale yew on a dark edge, so it shows on the brown hunting ground. */}
      <path d="M5.2,-7.4 Q11.6,0 5.2,7.4" stroke="#1d150b" strokeWidth={2.2} fill="none" strokeLinecap="round" />
      <path d="M5.2,-7.4 Q11.6,0 5.2,7.4" stroke="#c9a877" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      <path className="string-rest" d="M5.2,-7.4 L5.2,7.4" stroke="#d9ccb0" strokeWidth={0.45} />
      <path className="string-drawn" d="M5.2,-7.4 L-0.6,0 L5.2,7.4" stroke="#d9ccb0" strokeWidth={0.45} fill="none" />
      <Arrow className="arrow-nocked" />
    </g>
  );
}

/** The arrow's length, nock to tip. */
const ARROW = 14.4;

/**
 * An arrow along +x, nock at the origin. Given `reach` (how far the griffin is),
 * it flies until its head sinks into the griffin, then on out of sight behind it.
 */
function Arrow({ className, reach }: { className: string; reach?: number }) {
  const flight =
    reach === undefined
      ? undefined
      : { ['--reach' as string]: `${(reach - ARROW + 2.4).toFixed(1)}px`, ['--past' as string]: `${(reach - ARROW + 9).toFixed(1)}px` };
  return (
    <g className={className} style={flight}>
      <path d="M-0.6,0 L13,0" stroke="#e2d3b0" strokeWidth={0.8} />
      <path d="M14.4,0 L12.3,-1.3 L12.3,1.3 Z" fill={METAL} />
      <path d="M-0.4,0 L-1.8,-1.6 M-0.4,0 L-1.8,1.6 M1,0 L-0.4,-1.6 M1,0 L-0.4,1.6" stroke="#d9ccb0" strokeWidth={0.6} />
    </g>
  );
}

/** What flies off the work at each stroke, timed to the swing. */
function Sparks({ terrain, face, seed }: { terrain: Working; face: number; seed: number }) {
  const at = face * REACH;
  const style = (_k: number, dx: number, dy: number) => ({
    ['--sx' as string]: `${(face * dx).toFixed(1)}px`,
    ['--sy' as string]: `${dy.toFixed(1)}px`,
  });
  const spread = [
    [7 + seed * 4, -9],
    [3 + seed * 3, -13],
    [10, -4 - seed * 4],
  ];
  switch (terrain) {
    case 'caverns':
      return (
        <g transform={`translate(${at},-6)`}>
          <circle className="spark flash" r={5} fill="#d9c8ff" filter="url(#glow)" style={style(0, 0, 0)} />
          {spread.map(([dx, dy], k) => (
            <path key={k} className="spark" d="M0,-1.8 L1.1,0 L0,1.8 L-1.1,0 Z" fill="#cdb9ff" style={style(k, dx, dy)} />
          ))}
        </g>
      );
    case 'woods':
      return (
        <g transform={`translate(${at - face * 1.5},-4)`}>
          {spread.map(([dx, dy], k) => (
            <rect key={k} className="spark" x={-1} y={-0.5} width={2} height={1} fill="#c49a62" style={style(k, -dx * 0.6, dy * 0.7)} />
          ))}
        </g>
      );
    case 'quarry':
      return (
        <g transform={`translate(${at},-5)`}>
          <path
            className="spark flash"
            d="M-2,-3.4 L0.5,1 L3,-3.4 M0.5,1 L0.5,3.6"
            stroke="#ffb066"
            strokeWidth={1.6}
            fill="none"
            filter="url(#glow)"
            style={style(0, 0, 0)}
          />
          {spread.map(([dx, dy], k) => (
            <circle key={k} className="spark dust" r={1.9} fill="#8a7a6a" style={style(k, -dx * 0.5, dy * 0.4)} />
          ))}
        </g>
      );
    case 'gardens':
      return (
        <g transform={`translate(${at},-10)`}>
          {spread.map(([dx, dy], k) => (
            <ellipse key={k} className="spark petal" rx={1.5} ry={0.8} fill="#e4efe6" style={style(k, dx * 0.6, dy * 1.4)} />
          ))}
        </g>
      );
    case 'meadows':
      return null; // the arrows fly from the bow
  }
}

/** A griffin lapping the sky over the hunting grounds (see HUNT). */
function Griffin() {
  return (
    <g transform={`translate(${HUNT.cx},${HUNT.cy})`}>
      <g className="griffin-wrap">
        <g className="griffin-x">
          <g className="griffin-y">
            <g className="griffin">
              {/* A pale rim, so the silhouette holds against dark ground. */}
              <g transform="scale(1.35)" stroke="#dccfb2" strokeWidth={0.35} strokeOpacity={0.55}>
                <path className="wing far" d="M-1,-1 C-4,-7 -9,-8 -12,-5 C-8,-4 -5,-2 -1,1 Z" fill="#120c07" />
                <ellipse cx={1} cy={0} rx={6} ry={2.4} fill="#2a1f14" />
                <path d="M-4.6,0 L-9,2.4 L-8,0 L-9.6,-1.6 Z" fill="#2a1f14" />
                <circle cx={5.6} cy={-0.8} r={1.6} fill="#e6dcc4" stroke="none" />
                <path d="M6.5,-1.4 L9.6,-0.2 L6.5,1 Z" fill="#c9a24a" stroke="none" />
                <path className="wing" d="M-1,-1 C-5,-9 -12,-10 -16,-6 C-11,-5 -6,-3 -1,1 Z" fill="#1a130c" />
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

/**
 * The griffin's shadow, `HUNT.height` straight below it on the ground. It moves
 * with the griffin (same lap, same timing) and narrows as the wings beat, so the
 * griffin reads as flying high over the pieces.
 */
function GriffinShadow() {
  return (
    <g transform={`translate(${HUNT.cx},${HUNT.cy + HUNT.height})`}>
      <g className="griffin-wrap">
        <g className="griffin-x">
          <g className="griffin-y">
            <ellipse className="griffin-shadow" rx={12} ry={3.2} fill="#000" opacity={0.5} filter="url(#soft)" />
          </g>
        </g>
      </g>
    </g>
  );
}

/** Falls from where an arrow meets the griffin, once a lap. */
function LooseFeather({ at, when }: { at: { x: number; y: number }; when: number }) {
  return (
    <g transform={`translate(${at.x.toFixed(1)},${at.y.toFixed(1)})`}>
      <path
        className="griffin-feather"
        style={{ ['--at' as string]: `${when.toFixed(2)}s` }}
        d="M0,4 C-2,1 -1.8,-3 0,-4.4 C1.8,-3 2,1 0,4 M0,4.8 L0,-3.6"
        stroke="#dccfb2"
        strokeWidth={0.6}
        fill="#dccfb2"
        fillOpacity={0.3}
      />
    </g>
  );
}
