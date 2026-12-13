// What happens on the table that is not part of the game: a creature crossing
// it, and a player squashing one. In a room the host's screen decides when a
// creature comes, so everyone sees the same one, and passes on who squashed it.

import type { PlayerId } from '../engine';

export type CritterKind = 'rat' | 'beetle';

export type TableEvent =
  /** A creature sets off. `lane` is in % of the table across its path; `duration` in seconds. */
  | { k: 'critter'; id: number; kind: CritterKind; lane: number; reverse: boolean; duration: number }
  /**
   * Creature `id` squashed for the `n`th time, at `x`, `y` (% of the table's
   * width and height), by the player at seat `by`.
   */
  | { k: 'squash'; id: number; n: number; x: number; y: number; by: PlayerId };

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const int = (v: unknown, lo: number, hi: number): number | null => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : null);

/** A table event as sent, read with nothing taken on trust; null if it is not one. */
export function readTableEvent(d: unknown): TableEvent | null {
  if (!d || typeof d !== 'object') return null;
  const m = d as Record<string, unknown>;
  if (m.k === 'critter') {
    const id = int(m.id, 0, 1e9);
    const lane = num(m.lane, 0, 100);
    const duration = num(m.duration, 1, 120);
    if (id === null || lane === null || duration === null || (m.kind !== 'rat' && m.kind !== 'beetle')) return null;
    return { k: 'critter', id, kind: m.kind, lane, reverse: m.reverse === true, duration };
  }
  if (m.k === 'squash') {
    const id = int(m.id, 0, 1e9);
    const n = int(m.n, 1, 1e6);
    const x = num(m.x, -10, 110);
    const y = num(m.y, -10, 110);
    const by = int(m.by, 0, 7);
    if (id === null || n === null || x === null || y === null || by === null) return null;
    return { k: 'squash', id, n, x, y, by };
  }
  return null;
}
