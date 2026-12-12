import { memo } from 'react';
import { RESOURCE_INFO, TERRAIN_INFO } from '../content';
import type { Awake } from './board/awake';
import { AcademyShape, GRAIN, HEX_SIZE, LeyRod, NumberToken, ShadeFigure, TerrainMotif, TowerShape } from './board/pieces';
import { TileSky, TileWorkers, WorkScene, type WorkerSpec } from './board/TileLife';
import { hash01, mix } from './color';
import { ResourceGlyph } from './ResourceIcon';
import { axialToPixel, type GameState, type Hex } from '../engine';

const S = HEX_SIZE;

/** Board geometry shared with the fog layer beneath the board. */
export const BOARD_S = S;
/** Circumradius of the board's frame, in hex sizes. The ring between it and the island is the fog. */
export const BOARD_FRAME = 5.8;
const R = BOARD_FRAME * S;
export const BOARD_VIEW = { x: -R - 10, y: -R * 0.88 - 10, w: 2 * R + 20, h: 2 * R * 0.88 + 20 };

export interface BoardTargets {
  vertices?: number[];
  edges?: number[];
  hexes?: number[];
  /** What a vertex click would place, for the hover preview. */
  preview?: 'settlement' | 'city';
}

interface Props {
  state: GameState;
  targets: BoardTargets;
  onPick: (kind: 'vertex' | 'edge' | 'hex', id: number) => void;
  highlightNumber: number | null;
  /** Tiles a roll has woken, with the workers it sent out. */
  awake: Awake | null;
}

const center = (h: Hex) => {
  const p = axialToPixel(h.q, h.r);
  return { x: p.x * S, y: p.y * S };
};
const vpos = (s: GameState, v: number) => ({ x: s.board.vertices[v].x * S, y: s.board.vertices[v].y * S });

function hexPoints(cx: number, cy: number, size: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${cx + size * Math.cos(a)},${cy + size * Math.sin(a)}`;
  }).join(' ');
}

export function frameHexPoints(r: number): string {
  return Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * 60 * i;
    return `${r * Math.cos(a)},${r * Math.sin(a)}`;
  }).join(' ');
}

function BoardImpl({ state: s, targets, onPick, highlightNumber, awake }: Props) {
  const awakeTiles = new Map((awake?.tiles ?? []).map((t) => [t.hex, t]));
  const vb = `${BOARD_VIEW.x} ${BOARD_VIEW.y} ${BOARD_VIEW.w} ${BOARD_VIEW.h}`;
  const playerColor = (p: number) => s.players[p].color;
  const targetVerts = new Set(targets.vertices ?? []);
  const targetEdges = new Set(targets.edges ?? []);
  const targetHexes = new Set(targets.hexes ?? []);
  const current = s.players[s.currentPlayer];
  /** A woken tile's workers, each with its owner's colour and the building it walks out from. */
  const workerSpecs = (workers: Awake['tiles'][number]['workers'], c: { x: number; y: number }): WorkerSpec[] =>
    workers.map((w) => {
      const p = vpos(s, w.vertex);
      return { color: s.players[w.player].color, from: { x: p.x - c.x, y: p.y - c.y } };
    });

  return (
    <svg className="board" viewBox={vb} preserveAspectRatio="xMidYMid meet">
      <defs>
        {/* For tile scenes, in each tile's own coordinates. */}
        <clipPath id="tileClip">
          <polygon points={hexPoints(0, 0, S * 0.97)} />
        </clipPath>
        {Object.entries(TERRAIN_INFO).map(([k, t]) => (
          <radialGradient key={k} id={`t-${k}`} cx="50%" cy="40%" r="70%">
            <stop offset="0%" stopColor={t.base} />
            <stop offset="100%" stopColor={t.dark} />
          </radialGradient>
        ))}
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="leyGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="3" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <pattern id="printGrain" width="200" height="200" patternUnits="userSpaceOnUse">
          <image href={GRAIN} width="200" height="200" />
        </pattern>
        <clipPath id="island">
          {s.board.hexes.map((h) => {
            const c = center(h);
            return <polygon key={h.id} points={hexPoints(c.x, c.y, S * 0.99)} />;
          })}
        </clipPath>
        <filter id="seamBlur" x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
        <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
        {s.players.map((p, i) => {
          const light = mix(p.color, '#f1e4c6', 0.32);
          const base = mix(p.color, '#2a1d16', 0.22);
          const dark = mix(p.color, '#0d0806', 0.62);
          return (
            <g key={i}>
              <linearGradient id={`pc-${i}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={mix(base, dark, 0.4)} />
                <stop offset="24%" stopColor={light} />
                <stop offset="58%" stopColor={base} />
                <stop offset="100%" stopColor={dark} />
              </linearGradient>
              <linearGradient id={`pcv-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={light} />
                <stop offset="48%" stopColor={base} />
                <stop offset="100%" stopColor={dark} />
              </linearGradient>
            </g>
          );
        })}
        <linearGradient id="obsidian" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#06050a" />
          <stop offset="24%" stopColor="#3d3650" />
          <stop offset="46%" stopColor="#17131f" />
          <stop offset="100%" stopColor="#020203" />
        </linearGradient>
        <radialGradient id="obsidianTop" cx="0.36" cy="0.32" r="0.8">
          <stop offset="0%" stopColor="#5a5262" />
          <stop offset="100%" stopColor="#1a161e" />
        </radialGradient>
        <linearGradient id="obsidianSide" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0b090e" />
          <stop offset="30%" stopColor="#2a2530" />
          <stop offset="100%" stopColor="#040306" />
        </linearGradient>
        <radialGradient id="lanternHalo">
          <stop offset="0%" stopColor="#d6ec9c" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#d6ec9c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lanternPool">
          <stop offset="0%" stopColor="#c9e38a" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#c9e38a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* The frame's rim. The fog inside it is its own layer, beneath this SVG (see AbyssFog). */}
      <polygon points={frameHexPoints(R)} fill="none" stroke="#1d1823" strokeWidth={9} strokeLinejoin="round" />
      <polygon points={frameHexPoints(R - 3.5)} fill="none" stroke="#4a4156" strokeOpacity={0.55} strokeWidth={1} />
      <polygon points={frameHexPoints(R - 12)} fill="none" stroke="#5a5068" strokeOpacity={0.5} strokeWidth={1} strokeDasharray="2 6" />

      {/* Island shore */}
      {s.board.hexes.map((h) => {
        const c = center(h);
        return <polygon key={`shore-${h.id}`} points={hexPoints(c.x, c.y, S * 1.12)} fill="#2b241d" />;
      })}

      {/* Harbors */}
      {s.board.harbors.map((hb) => {
        const [a, b] = hb.vertices.map((v) => vpos(s, v));
        const hex = s.board.hexes[s.board.edges[hb.edge].hexes[0]];
        const c = center(hex);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const len = Math.hypot(mx - c.x, my - c.y);
        const tx = mx + ((mx - c.x) / len) * S * 0.62;
        const ty = my + ((my - c.y) / len) * S * 0.62;
        const ring = hb.kind === 'any' ? '#b7a98a' : RESOURCE_INFO[hb.kind].color;
        return (
          <g key={`harbor-${hb.id}`}>
            <line x1={a.x} y1={a.y} x2={tx} y2={ty} stroke="#4a3e30" strokeWidth={4} />
            <line x1={b.x} y1={b.y} x2={tx} y2={ty} stroke="#4a3e30" strokeWidth={4} />
            <circle cx={tx + 1} cy={ty + 2.2} r={S * 0.27} fill="#000" opacity={0.5} filter="url(#soft)" />
            <circle cx={tx} cy={ty} r={S * 0.27} fill="#120f16" stroke={ring} strokeWidth={2} />
            {hb.kind === 'any' ? (
              <text x={tx} y={ty - 1} textAnchor="middle" fontSize={12} fill="#b7a98a" dominantBaseline="middle">
                ✦
              </text>
            ) : (
              <ResourceGlyph r={hb.kind} x={tx} y={ty - 3} size={14} />
            )}
            <text x={tx} y={ty + 10} textAnchor="middle" fontSize={9} fill="#d3c8ad" fontWeight={700}>
              {hb.ratio}:1
            </text>
          </g>
        );
      })}

      {/* Tiles: printed terrain, then soft seams and grain over the whole island */}
      {s.board.hexes.map((h) => {
        const c = center(h);
        const tone = hash01(h.id, 99);
        return (
          <g key={`hex-${h.id}`} className={awakeTiles.has(h.id) ? `tile awake${awake!.leaving ? ' leaving' : ''}` : 'tile'}>
            <polygon points={hexPoints(c.x, c.y, S * 0.99)} fill={`url(#t-${h.terrain})`} />
            <polygon points={hexPoints(c.x, c.y, S * 0.99)} fill={tone > 0.5 ? '#fff' : '#000'} opacity={0.02 + tone * 0.04} />
            <g transform={`translate(${c.x},${c.y})`}>
              {/* Keyed to the roll, so a tile woken twice in a row fades again. */}
              <g className="motif" key={awakeTiles.has(h.id) ? `motif-${awake!.key}` : 'motif'}>
                <TerrainMotif terrain={h.terrain} id={h.id} />
              </g>
              {awakeTiles.has(h.id) && (
                <g key={`scene-${awake!.key}`} className={awake!.leaving ? 'work-scene leaving' : 'work-scene'}>
                  <WorkScene terrain={h.terrain} id={h.id} />
                </g>
              )}
            </g>
          </g>
        );
      })}
      <g clipPath="url(#island)" pointerEvents="none">
        <g filter="url(#seamBlur)">
          {s.board.hexes.map((h) => {
            const c = center(h);
            return <polygon key={h.id} points={hexPoints(c.x, c.y, S * 0.99)} fill="none" stroke="#000" strokeOpacity={0.6} strokeWidth={7} />;
          })}
        </g>
      </g>
      {/* Blends with the tiles below, so it must not sit inside the clipped (isolated) group.
          Shaped by its own outline rather than clipped to #island: Chrome draws a blended,
          clipped layer's edge column unclipped, a pale line along the island's bounding box. */}
      <path
        d={s.board.hexes.map((h) => `M${hexPoints(center(h).x, center(h).y, S * 0.99).split(' ').join('L')}Z`).join('')}
        fill="url(#printGrain)"
        style={{ mixBlendMode: 'overlay' }}
        opacity={0.9}
        pointerEvents="none"
      />
      {s.board.hexes.map((h) => {
        const c = center(h);
        return <polygon key={`seam-${h.id}`} points={hexPoints(c.x, c.y, S * 0.99)} fill="none" stroke="#1a140f" strokeOpacity={0.7} strokeWidth={1.2} pointerEvents="none" />;
      })}
      {s.board.hexes.map((h) => {
        const c = center(h);
        const lit = highlightNumber !== null && h.number === highlightNumber && h.id !== s.shadeHex;
        return (
          <g key={`over-${h.id}`}>
            {lit && <polygon className="lit" points={hexPoints(c.x, c.y, S * 0.9)} fill="none" stroke="#f3c969" strokeWidth={4} />}
            {h.id === s.shadeHex && <polygon points={hexPoints(c.x, c.y, S * 0.99)} fill="#000" opacity={0.42} />}
            {h.number !== null && (
              <g transform={`translate(${c.x},${c.y})`}>
                <NumberToken n={h.number} dim={h.id === s.shadeHex} />
              </g>
            )}
          </g>
        );
      })}

      {/* Workers come out from under their buildings, so they sit below them. */}
      {awake?.tiles.map((t) => {
        const h = s.board.hexes[t.hex];
        const c = center(h);
        return (
          <g key={`life-${awake.key}-${t.hex}`} transform={`translate(${c.x},${c.y})`}>
            <TileWorkers terrain={h.terrain} id={h.id} leaving={!!awake.leaving} workers={workerSpecs(t.workers, c)} />
          </g>
        );
      })}

      {/* Ley lines */}
      {s.roads.map((owner, e) => {
        if (owner === null) return null;
        const [a, b] = s.board.edges[e].vertices.map((v) => vpos(s, v));
        const k = 0.17;
        return (
          <LeyRod
            key={`road-${e}`}
            x1={a.x + (b.x - a.x) * k}
            y1={a.y + (b.y - a.y) * k}
            x2={b.x + (a.x - b.x) * k}
            y2={b.y + (a.y - b.y) * k}
            pid={owner}
            color={playerColor(owner)}
          />
        );
      })}

      {/* Shade */}
      {(() => {
        const c = center(s.board.hexes[s.shadeHex]);
        const hasNumber = s.board.hexes[s.shadeHex].number !== null;
        return (
          <g transform={`translate(${c.x + (hasNumber ? -S * 0.38 : 0)},${c.y - (hasNumber ? S * 0.12 : 0)})`}>
            <ShadeFigure />
          </g>
        );
      })()}

      {/* Towers & academies */}
      {s.buildings.map((b, v) => {
        if (!b) return null;
        const p = vpos(s, v);
        return (
          <g key={`b-${v}`} transform={`translate(${p.x},${p.y})`}>
            {b.kind === 'city' ? <AcademyShape pid={b.owner} /> : <TowerShape pid={b.owner} />}
          </g>
        );
      })}

      {/* The hunt's griffin and its arrows are in the air, above every piece. */}
      {awake?.tiles.map((t) => {
        const h = s.board.hexes[t.hex];
        if (h.terrain !== 'meadows') return null;
        const c = center(h);
        return (
          <g key={`sky-${awake.key}-${t.hex}`} transform={`translate(${c.x},${c.y})`}>
            <TileSky terrain={h.terrain} id={h.id} leaving={!!awake.leaving} workers={workerSpecs(t.workers, c)} />
          </g>
        );
      })}

      {/* Interactive targets */}
      {s.board.hexes
        .filter((h) => targetHexes.has(h.id))
        .map((h) => {
          const c = center(h);
          return (
            <polygon
              key={`th-${h.id}`}
              className="target-hex"
              points={hexPoints(c.x, c.y, S * 0.9)}
              onClick={() => onPick('hex', h.id)}
            />
          );
        })}
      {[...targetEdges].map((e) => {
        const [a, b] = s.board.edges[e].vertices.map((v) => vpos(s, v));
        return (
          <g key={`te-${e}`} className="target-edge" onClick={() => onPick('edge', e)}>
            <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={18} />
            <line
              className="target-edge-line"
              x1={a.x + (b.x - a.x) * 0.2}
              y1={a.y + (b.y - a.y) * 0.2}
              x2={b.x + (a.x - b.x) * 0.2}
              y2={b.y + (a.y - b.y) * 0.2}
              stroke={current.color}
              strokeWidth={5}
              strokeLinecap="round"
              strokeDasharray="3 6"
            />
          </g>
        );
      })}
      {[...targetVerts].map((v) => {
        const p = vpos(s, v);
        return (
          <g key={`tv-${v}`} className="target-vertex" onClick={() => onPick('vertex', v)}>
            <circle cx={p.x} cy={p.y} r={15} fill="transparent" />
            <circle className="target-vertex-ring" cx={p.x} cy={p.y} r={4.5} fill="#0b060d" stroke={current.color} strokeWidth={1.6} />
            <g className="target-vertex-ghost" transform={`translate(${p.x},${p.y})`}>
              {targets.preview === 'city' ? <AcademyShape pid={s.currentPlayer} /> : <TowerShape pid={s.currentPlayer} />}
            </g>
          </g>
        );
      })}

    </svg>
  );
}

export const Board = memo(BoardImpl);
