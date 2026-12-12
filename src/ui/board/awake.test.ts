import { describe, expect, it } from 'vitest';
import { applyAction, createGame, resolveRoll, type GameState } from '../../engine';
import { rollSettled, wakeTiles } from './awake';

function game(): GameState {
  const s = createGame({
    players: [
      { name: 'A', color: '#000', coven: 'ashen' },
      { name: 'B', color: '#000', coven: 'drowned' },
    ],
    seed: 5,
  });
  s.step = 'roll';
  s.turn = 1;
  s.currentPlayer = 0;
  return s;
}

/** Rolls the given total, as two dice, and returns the events it logged. */
function roll(s: GameState, total: number) {
  const seq = s.logSeq;
  resolveRoll(s, [Math.min(6, total - 1), total - Math.min(6, total - 1)]);
  return s.log.slice(s.log.length - (s.logSeq - seq));
}

describe('waking tiles', () => {
  it('sends one worker per card, from the building that earned it', () => {
    const s = game();
    const hex = s.board.hexes.find((h) => h.number === 8 && h.id !== s.shadeHex)!;
    s.buildings[hex.vertices[0]] = { owner: 0, kind: 'settlement' };
    s.buildings[hex.vertices[3]] = { owner: 1, kind: 'city' };
    const woken = wakeTiles(s, roll(s, 8))!;
    const tile = woken.tiles.find((t) => t.hex === hex.id)!;
    expect(tile.workers).toEqual([
      { player: 0, vertex: hex.vertices[0] },
      { player: 1, vertex: hex.vertices[3] },
      { player: 1, vertex: hex.vertices[3] },
    ]);
  });

  it('wakes empty tiles too, but not the one under the Shade, and nothing on a 7', () => {
    const s = game();
    const tiles = s.board.hexes.filter((h) => h.number === 6);
    s.shadeHex = tiles[0].id;
    const woken = wakeTiles(s, roll(s, 6))!;
    expect(woken.tiles.map((t) => t.hex)).toEqual(tiles.slice(1).map((h) => h.id));
    expect(woken.tiles.every((t) => t.workers.length === 0)).toBe(true);

    const seven = game();
    expect(wakeTiles(seven, roll(seven, 7))).toBeNull();
  });

  it('knows when a roll has settled', () => {
    const s = game();
    const after = applyAction(s, { type: 'rollDice' });
    expect(rollSettled(s, after)).toBe(after.step !== 'omen');
    expect(rollSettled(after, applyAction(after, { type: 'endTurn' }))).toBe(false);
  });
});
