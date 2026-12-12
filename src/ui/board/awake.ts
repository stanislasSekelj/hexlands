// Which tiles wake after a roll, and who comes out to work them.

import { TERRAIN_RESOURCE, type GameEvent, type GameState, type HexId, type PlayerId, type VertexId } from '../../engine';

/**
 * Tiles stay awake for the whole turn, as a record of what was rolled. When the
 * turn ends the minions walk home, which takes this long (ms; see "Tile life"
 * in styles.css), and then the tiles go back to sleep.
 */
export const LEAVE_MS = 1500;
/** More workers than this would crowd a tile. */
const MAX_WORKERS = 6;

export interface AwakeTile {
  hex: HexId;
  /** One per card the roll paid from this tile, each from the building that earned it. */
  workers: { player: PlayerId; vertex: VertexId }[];
}

export interface Awake {
  key: number; // the roll that woke them
  tiles: AwakeTile[];
  /** The turn is over and the minions are on their way home. */
  leaving?: boolean;
}

/**
 * Every tile with the rolled number wakes, unless the Shade sits on it. A player
 * whose card the bank could not pay sends nobody.
 */
export function wakeTiles(next: GameState, fresh: GameEvent[]): Awake | null {
  if (!next.dice) return null;
  const sum = next.dice[0] + next.dice[1];
  if (sum === 7) return null;
  const produced = fresh.find((e) => e.kind === 'produce');
  const paid = (p: PlayerId, r: NonNullable<(typeof TERRAIN_RESOURCE)[keyof typeof TERRAIN_RESOURCE]>) =>
    produced?.kind === 'produce' && produced.gains.some((g) => g.player === p && g.gained[r] > 0);

  const tiles = next.board.hexes
    .filter((h) => h.number === sum && h.id !== next.shadeHex)
    .map((h) => {
      const res = TERRAIN_RESOURCE[h.terrain];
      const workers: AwakeTile['workers'] = [];
      for (const v of h.vertices) {
        const b = next.buildings[v];
        if (!b || !res || !paid(b.owner, res)) continue;
        for (let k = 0; k < (b.kind === 'city' ? 2 : 1); k++) workers.push({ player: b.owner, vertex: v });
      }
      return { hex: h.id, workers: workers.slice(0, MAX_WORKERS) };
    });
  return tiles.length ? { key: next.rollCount, tiles } : null;
}

/** On loading a save mid-turn, wake the tiles of the roll already made. */
export function wakeFromSave(s: GameState): Awake | null {
  if (!s.dice || s.step === 'roll' || s.step === 'omen') return null;
  let at = s.log.length - 1;
  while (at >= 0 && s.log[at].kind !== 'roll') at--;
  return wakeTiles(s, at < 0 ? [] : s.log.slice(at + 1));
}

/** A roll has settled when the game leaves the roll (or Omen) step with dice on the table. */
export function rollSettled(prev: GameState, next: GameState): boolean {
  const rolling = (st: GameState['step']) => st === 'roll' || st === 'omen';
  return rolling(prev.step) && !rolling(next.step) && next.dice !== null;
}
