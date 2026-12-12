import { describe, expect, it } from 'vitest';
import { applyAction, bagTotal, createGame, legalActions, viewFor, type DevCardType, type GameState } from './index';

const COVENS = ['ashen', 'drowned', 'thorn', 'hollow'] as const;

function table(seed: number, people = 3): GameState {
  return createGame({
    seed,
    players: COVENS.slice(0, people).map((coven, i) => ({ name: `P${i}`, color: '#000', coven, controller: i === 0 ? 'person' : 'remote' })),
  });
}

/** Plays the first legal move, `moves` times or until the game ends. */
function play(s: GameState, moves: number): GameState {
  for (let i = 0; i < moves && s.step !== 'gameOver'; i++) s = applyAction(s, legalActions(s)[0]);
  return s;
}

/** A game in which everyone holds cards and scrolls, so there is something to hide. */
function midGame(seed = 5): GameState {
  const s = structuredClone(play(table(seed), 60));
  const scrolls: DevCardType[] = ['relic', 'banish', 'siphon'];
  s.players.forEach((p, i) => {
    p.resources = { wandwood: 2 + i, runestone: 1, feathers: i, herbs: 3, crystals: 0 };
    p.devCards = scrolls.slice(0, i + 1).map((type, n) => ({ id: 100 + 10 * i + n, type, boughtOnTurn: 1 }));
  });
  return s;
}

const fixed = () => 0.37;

describe('viewFor', () => {
  it('keeps what the seat can see, and every count the table can see', () => {
    const s = midGame();
    const v = viewFor(s, 1, fixed);
    expect(v.players[1].resources).toEqual(s.players[1].resources);
    expect(v.players[1].devCards).toEqual(s.players[1].devCards);
    for (const p of s.players) {
      expect(bagTotal(v.players[p.id].resources)).toBe(bagTotal(p.resources));
      expect(v.players[p.id].devCards.map((c) => [c.id, c.boughtOnTurn])).toEqual(p.devCards.map((c) => [c.id, c.boughtOnTurn]));
      expect(v.players[p.id].potions).toEqual(p.potions);
    }
    expect(v.devDeck).toHaveLength(s.devDeck.length);
    expect(v.bank).toEqual(s.bank);
    expect(v.board).toBe(s.board);
    expect(v.buildings).toEqual(s.buildings);
    expect(v.roads).toEqual(s.roads);
    expect(v.logSeq).toBe(s.logSeq);
    expect(v.log).toHaveLength(s.log.length);
  });

  it('gives away neither the dice to come nor the seed', () => {
    const s = midGame();
    const v = viewFor(s, 0, fixed);
    expect(v.seed).toBe(0);
    expect(v.rngState).not.toBe(s.rngState);
    // The same position, seen twice, holds different dice: nothing of the real ones is in it.
    expect(viewFor(s, 0, () => 0.11).rngState).not.toBe(v.rngState);
  });

  it('deals rivals’ cards again, so a hand in the copy says nothing about the real one', () => {
    const s = midGame();
    const hands = new Set<string>();
    const scrolls = new Set<string>();
    let n = 0;
    const random = () => ((n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 40; i++) {
      const v = viewFor(s, 0, random);
      hands.add(JSON.stringify(v.players[2].resources));
      scrolls.add(v.players[2].devCards.map((c) => c.type).join());
    }
    expect(hands.size).toBeGreaterThan(1);
    expect(scrolls.size).toBeGreaterThan(1);
  });

  it('names the seat as the person at that screen, and other people as remote', () => {
    const s = midGame();
    expect(viewFor(s, 0, fixed).players.map((p) => p.controller)).toEqual(['person', 'remote', 'remote']);
    expect(viewFor(s, 2, fixed).players.map((p) => p.controller)).toEqual(['remote', 'remote', 'person']);
    const withBot = structuredClone(s);
    withBot.players[1].controller = 'easy';
    expect(viewFor(withBot, 2, fixed).players.map((p) => p.controller)).toEqual(['remote', 'easy', 'person']);
  });

  it('shows a stolen card only to the two players it passed between', () => {
    const s = midGame();
    s.log = [...s.log, { turn: s.turn, kind: 'steal', thief: 0, victim: 1, resource: 'herbs' }];
    const last = (seat: number) => viewFor(s, seat, fixed).log.at(-1);
    expect(last(0)).toEqual({ turn: s.turn, kind: 'steal', thief: 0, victim: 1, resource: 'herbs' });
    expect(last(1)).toEqual({ turn: s.turn, kind: 'steal', thief: 0, victim: 1, resource: 'herbs' });
    expect(last(2)).toEqual({ turn: s.turn, kind: 'stealUnseen', thief: 0, victim: 1 });
    expect(JSON.stringify(last(2))).not.toContain('herbs');
  });

  it('shows the card Hexbinding Ink took only to those two, likewise', () => {
    const s = midGame();
    s.log = [...s.log, { turn: s.turn, kind: 'inkTheft', thief: 0, victim: 1, resource: 'herbs' }];
    const last = (seat: number) => viewFor(s, seat, fixed).log.at(-1);
    expect(last(0)).toEqual({ turn: s.turn, kind: 'inkTheft', thief: 0, victim: 1, resource: 'herbs' });
    expect(last(1)).toEqual({ turn: s.turn, kind: 'inkTheft', thief: 0, victim: 1, resource: 'herbs' });
    expect(last(2)).toEqual({ turn: s.turn, kind: 'inkTheftUnseen', thief: 0, victim: 1 });
    expect(JSON.stringify(last(2))).not.toContain('herbs');
  });

  it('leaves the hands Hexbinding Ink is reading as they are, for the drinker only', () => {
    const s = midGame();
    s.step = 'ink';
    s.currentPlayer = 0;
    expect(viewFor(s, 0, fixed).players[2].resources).toEqual(s.players[2].resources);
    expect(viewFor(s, 0, fixed).players[1].resources).toEqual(s.players[1].resources);
  });

  it('turns every card face up once the game is over', () => {
    const s = midGame();
    s.step = 'gameOver';
    s.winners = [0];
    const v = viewFor(s, 1, fixed);
    expect(v.players.map((p) => p.devCards)).toEqual(s.players.map((p) => p.devCards));
    expect(v.rngState).toBe(0);
  });

  it('does not touch the game it copies', () => {
    const s = midGame();
    const before = JSON.stringify(s);
    viewFor(s, 1, fixed);
    expect(JSON.stringify(s)).toBe(before);
  });
});
