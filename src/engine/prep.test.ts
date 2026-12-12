// Tests for the parts of the engine that bots lean on: the fast state copy,
// the list of legal moves, the chosen roll, the hidden-card view and the
// scrolls that could be drawn.

import { describe, expect, it } from 'vitest';
import { bagTotal } from './bag';
import { copyState } from './copy';
import { applyAction, applyChosenRoll, createGame, whyIllegal } from './game';
import { determinize, scrollDraws } from './hidden';
import { actingPlayer, discardOptions, legalActions } from './legal';
import { handSize } from './queries';
import { nextFloat } from './rng';
import { POTIONS, RESOURCES, type Action, type CovenId, type GameState } from './types';

const COVENS: CovenId[] = ['ashen', 'drowned', 'thorn', 'hollow'];
const newGame = (seed: number, rules?: Parameters<typeof createGame>[0]['rules']) =>
  createGame({ players: COVENS.map((coven, i) => ({ name: `P${i}`, color: '#000', coven })), seed, rules: { pactDeal: 'coven', ...rules } });

function deepFreeze(x: unknown): void {
  if (x === null || typeof x !== 'object' || Object.isFrozen(x)) return;
  Object.freeze(x);
  for (const v of Object.values(x)) deepFreeze(v);
}

/** Plays a whole game by picking uniformly among the legal moves, calling `visit` before each one. */
function randomGame(seed: number, visit: (s: GameState, legal: Action[], n: number) => void = () => {}): GameState {
  const rng = { rngState: seed * 7919 + 1 };
  let s = newGame(seed);
  for (let n = 0; s.step !== 'gameOver'; n++) {
    if (n > 60000) throw new Error('The game did not finish');
    const legal = legalActions(s);
    expect(legal.length).toBeGreaterThan(0);
    visit(s, legal, n);
    s = applyAction(s, legal[Math.floor(nextFloat(rng) * legal.length)]);
  }
  return s;
}

describe('copyState', () => {
  it('lets whole games run with every earlier state frozen', () => {
    // An edit in place to anything the copy shares would throw here.
    for (const seed of [1, 2, 3, 4]) {
      const end = randomGame(seed, (s) => deepFreeze(s));
      expect(end.step).toBe('gameOver');
    }
  });

  it('leaves the state it copied untouched', () => {
    randomGame(5, (s, legal, n) => {
      if (n % 25 !== 0) return;
      const before = JSON.stringify(s);
      for (const a of legal.slice(0, 12)) applyAction(s, a);
      expect(JSON.stringify(s)).toBe(before);
    });
  });

  it('copies every value', () => {
    randomGame(6, (s, _legal, n) => {
      if (n % 200 === 0) expect(copyState(s)).toEqual(s);
    });
  });
});

describe('legalActions', () => {
  /** Every action worth probing in a state, discards and trade offers aside. */
  function universe(s: GameState): Action[] {
    const out: Action[] = [{ type: 'rollDice' }, { type: 'buyDevCard' }, { type: 'playBanish' }, { type: 'playLeyWeaving' }, { type: 'endTurn' }];
    for (const v of s.board.vertices) {
      out.push({ type: 'placeSetupSettlement', vertex: v.id }, { type: 'buildSettlement', vertex: v.id }, { type: 'buildCity', vertex: v.id });
    }
    for (const e of s.board.edges) out.push({ type: 'placeSetupRoad', edge: e.id }, { type: 'buildRoad', edge: e.id });
    for (const h of s.board.hexes) out.push({ type: 'moveShade', hex: h.id });
    for (const reroll of [false, true]) out.push({ type: 'resolveOmen', reroll });
    for (const potion of POTIONS) out.push({ type: 'brewPotion', potion }, { type: 'drinkPotion', potion });
    RESOURCES.forEach((a, i) => {
      out.push({ type: 'playSiphon', resource: a });
      for (const b of RESOURCES.slice(i)) out.push({ type: 'playConjuration', resources: [a, b] });
      for (const b of RESOURCES) out.push({ type: 'bankTrade', give: a, get: b });
      for (const p of s.players) {
        out.push({ type: 'claimOvergrowth', player: p.id, resource: a }, { type: 'takeWithInk', victim: p.id, resource: a });
      }
    });
    for (const p of s.players) out.push({ type: 'steal', victim: p.id });
    return out;
  }
  const key = (a: Action) => JSON.stringify(a);

  it('lists exactly the actions the reducer accepts', () => {
    let probed = 0;
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      randomGame(seed, (s, legal, n) => {
        if (n % 3 !== 0 || s.step === 'discard') return;
        const listed = new Set(s.players.flatMap((p) => legalActions(s, p.id)).map(key));
        const accepted = new Set(universe(s).filter((a) => whyIllegal(s, a) === null).map(key));
        expect([...listed].sort()).toEqual([...accepted].sort());
        expect(legal.map(key).every((k) => listed.has(k))).toBe(true);
        probed++;
      });
    }
    expect(probed).toBeGreaterThan(300);
  }, 60_000); // about 400,000 probes: a second or two on a quiet machine, far more on a busy one

  it('reaches every kind of step in random play', () => {
    const steps = ['setupSettlement', 'setupRoad', 'roll', 'omen', 'overgrowth', 'discard', 'moveShade', 'steal', 'actions', 'freeRoads', 'ink'];
    const seen = new Set<string>();
    for (let seed = 100; seed < 400 && steps.some((step) => !seen.has(step)); seed++) randomGame(seed, (s) => seen.add(s.step));
    for (const step of steps) expect(seen).toContain(step);
  });

  it('lists every way to discard, and only those', () => {
    const hand = { wandwood: 3, runestone: 0, feathers: 2, herbs: 1, crystals: 4 };
    const options = discardOptions(hand, 5);
    expect(new Set(options.map((o) => JSON.stringify(o))).size).toBe(options.length);
    for (const o of options) {
      expect(bagTotal(o)).toBe(5);
      for (const r of RESOURCES) expect(o[r]).toBeLessThanOrEqual(hand[r]);
    }
    // Counted by hand: bags of 5 from piles of 3, 0, 2, 1 and 4.
    let count = 0;
    for (let a = 0; a <= 3; a++) for (let c = 0; c <= 2; c++) for (let d = 0; d <= 1; d++) if (5 - a - c - d >= 0 && 5 - a - c - d <= 4) count++;
    expect(options).toHaveLength(count);
  });

  it('gives the turn to whoever must discard or answer a trade', () => {
    let s = newGame(31);
    while (s.step !== 'roll') s = applyAction(s, legalActions(s)[0]);
    const rich = copyState(s);
    rich.players[2].resources.wandwood = 9;
    const seven = applyChosenRoll(rich, [3, 4]);
    expect(seven.step).toBe('discard');
    expect(actingPlayer(seven)).toBe(2);
    expect(legalActions(seven, seven.currentPlayer)).toEqual([]);

    const hands = copyState(s);
    hands.step = 'actions';
    hands.players[hands.currentPlayer].resources.herbs = 1;
    const offered = applyAction(hands, {
      type: 'proposeTrade',
      give: { wandwood: 0, runestone: 0, feathers: 0, herbs: 1, crystals: 0 },
      get: { wandwood: 1, runestone: 0, feathers: 0, herbs: 0, crystals: 0 },
    });
    const first = actingPlayer(offered)!;
    expect(first).not.toBe(offered.currentPlayer);
    expect(legalActions(offered, first).some((a) => a.type === 'respondTrade' && !a.accept)).toBe(true);
    expect(legalActions(offered, offered.currentPlayer)).toContainEqual({ type: 'cancelTrade' });
  });
});

describe('applyChosenRoll', () => {
  /** A game just after setup, in the roll step, with this coven to roll. */
  function atRoll(roller: CovenId): GameState {
    let s = newGame(41);
    while (s.step !== 'roll') s = applyAction(s, legalActions(s)[0]);
    const ready = copyState(s);
    ready.currentPlayer = COVENS.indexOf(roller);
    return ready;
  }

  it('rolls the dice it is given and leaves the RNG alone', () => {
    const s = atRoll('ashen');
    const next = applyChosenRoll(s, [2, 6]);
    expect(next.dice).toEqual([2, 6]);
    expect(next.rollCount).toBe(s.rollCount + 1);
    expect(next.rngState).toBe(s.rngState);
    expect(next.step).not.toBe('roll');
  });

  it('offers the Hollow Stars their Omen, and rerolls with chosen dice', () => {
    const s = atRoll('hollow');
    const rolled = applyChosenRoll(s, [1, 1]);
    expect(rolled.step).toBe('omen');
    const again = applyChosenRoll(rolled, [6, 6]);
    expect(again.dice).toEqual([6, 6]);
    expect(again.players[again.currentPlayer].omensLeft).toBe(s.players[s.currentPlayer].omensLeft - 1);
    expect(again.step).not.toBe('omen');
  });

  it('refuses outside the roll and omen steps, and refuses impossible dice', () => {
    const s = atRoll('ashen');
    expect(() => applyChosenRoll(s, [0, 7])).toThrow();
    expect(() => applyChosenRoll(applyChosenRoll(s, [2, 2]), [2, 2])).toThrow();
  });
});

describe('determinize', () => {
  const scrollsOf = (s: GameState, ids: number[]) =>
    [...s.devDeck, ...ids.flatMap((id) => s.players[id].devCards.map((c) => c.type))].sort();

  it('keeps every count the table can see, and the viewer’s own cards', () => {
    let checked = 0;
    randomGame(51, (s, _legal, n) => {
      if (n % 10 !== 0 || s.turn < 5) return;
      deepFreeze(s);
      const viewer = n % s.players.length;
      const rng = { rngState: n };
      const v = determinize(s, viewer, () => nextFloat(rng));
      const rivals = s.players.filter((p) => p.id !== viewer).map((p) => p.id);

      expect(v.players[viewer]).toEqual(s.players[viewer]);
      expect(v.bank).toEqual(s.bank);
      expect(v.buildings).toEqual(s.buildings);
      expect(v.log).toEqual([]);
      for (const id of rivals) {
        expect(handSize(v, id)).toBe(handSize(s, id));
        expect(v.players[id].devCards).toHaveLength(s.players[id].devCards.length);
      }
      for (const r of RESOURCES) {
        const held = (g: GameState) => rivals.reduce((sum, id) => sum + g.players[id].resources[r], 0);
        expect(held(v)).toBe(held(s));
      }
      expect(v.devDeck).toHaveLength(s.devDeck.length);
      expect(scrollsOf(v, rivals)).toEqual(scrollsOf(s, rivals));
      checked++;
    });
    expect(checked).toBeGreaterThan(10);
  });

  it('deals the hidden cards differently from one call to the next', () => {
    let s = randomGame(52, () => {});
    // Take a mid-game state instead of the finished one.
    s = newGame(52);
    const rng = { rngState: 99 };
    for (let n = 0; n < 900 && s.step !== 'gameOver'; n++) {
      const legal = legalActions(s);
      s = applyAction(s, legal[Math.floor(nextFloat(rng) * legal.length)]);
    }
    const views = [1, 2, 3, 4, 5, 6].map((seed) => {
      const r = { rngState: seed };
      return determinize(s, 0, () => nextFloat(r));
    });
    expect(new Set(views.map((v) => v.rngState)).size).toBeGreaterThan(1);
    expect(new Set(views.map((v) => JSON.stringify(v.devDeck))).size).toBeGreaterThan(1);
  });

  it('leaves the hands Hexbinding Ink is reading as they are', () => {
    let s = newGame(53);
    while (s.step !== 'roll') s = applyAction(s, legalActions(s)[0]);
    const g = copyState(s);
    g.step = 'actions';
    g.players[g.currentPlayer].potions = ['hexbindingInk'];
    g.players.forEach((p, i) => {
      if (p.id !== g.currentPlayer) p.resources = { wandwood: i, runestone: 1, feathers: 0, herbs: 2, crystals: 0 };
    });
    const ink = applyAction(g, { type: 'drinkPotion', potion: 'hexbindingInk' });
    expect(ink.step).toBe('ink');
    const r = { rngState: 7 };
    const v = determinize(ink, ink.currentPlayer, () => nextFloat(r));
    for (const p of ink.players) expect(v.players[p.id].resources).toEqual(p.resources);
    for (const a of legalActions(ink)) expect(whyIllegal(v, a)).toBeNull();
  });

  it('leaves the cards of an open offer with the player who offers them', () => {
    let s = newGame(54);
    while (s.step !== 'roll') s = applyAction(s, legalActions(s)[0]);
    const g = copyState(applyChosenRoll(s, [1, 1]));
    expect(g.step).toBe('actions');
    const from = g.currentPlayer;
    g.players.forEach((p) => (p.resources = { wandwood: 2, runestone: 2, feathers: 2, herbs: 2, crystals: p.id === from ? 1 : 0 }));
    const none = { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 };
    const offer = applyAction(g, { type: 'proposeTrade', give: { ...none, crystals: 1 }, get: { ...none, herbs: 1 } });

    const viewer = (from + 1) % offer.players.length;
    for (let seed = 1; seed <= 30; seed++) {
      const r = { rngState: seed };
      const v = determinize(offer, viewer, () => nextFloat(r));
      // The one Mana Crystal on the table is the one on offer, so the deal can still be sealed.
      expect(v.players[from].resources.crystals).toBe(1);
      expect(handSize(v, from)).toBe(handSize(offer, from));
      const sealed = applyAction(applyAction(v, { type: 'respondTrade', player: viewer, accept: true }), { type: 'confirmTrade', with: viewer });
      expect(sealed.players[viewer].resources.crystals).toBe(1);
    }
  });
});

describe('scrollDraws', () => {
  it('lists each scroll the viewer could draw, with chances that add up to 1', () => {
    let checked = 0;
    randomGame(55, (s, _legal, n) => {
      if (n % 25 !== 0 || s.turn < 5 || s.devDeck.length === 0) return;
      deepFreeze(s);
      const viewer = s.currentPlayer;
      const draws = scrollDraws(s, viewer);
      const unseen = [...s.devDeck, ...s.players.filter((p) => p.id !== viewer).flatMap((p) => p.devCards.map((c) => c.type))];

      expect(draws.reduce((sum, d) => sum + d.chance, 0)).toBeCloseTo(1);
      expect(draws.map((d) => d.view.devDeck[d.view.devDeck.length - 1]).sort()).toEqual([...new Set(unseen)].sort());
      for (const d of draws) {
        const top = d.view.devDeck[d.view.devDeck.length - 1];
        expect(d.chance).toBeCloseTo(unseen.filter((t) => t === top).length / unseen.length);
        // Nothing the viewer can see has changed: the deck's size, each rival's count, their own scrolls.
        expect(d.view.devDeck).toHaveLength(s.devDeck.length);
        for (const p of s.players) expect(d.view.players[p.id].devCards).toHaveLength(p.devCards.length);
        expect(d.view.players[viewer].devCards).toEqual(s.players[viewer].devCards);
        expect([...d.view.devDeck, ...d.view.players.filter((p) => p.id !== viewer).flatMap((p) => p.devCards.map((c) => c.type))].sort()).toEqual([...unseen].sort());
      }
      checked++;
    });
    expect(checked).toBeGreaterThan(3);
  });

  it('is empty when the deck is', () => {
    let s = newGame(56);
    while (s.step !== 'roll') s = applyAction(s, legalActions(s)[0]);
    expect(scrollDraws({ ...s, devDeck: [] }, 0)).toEqual([]);
  });
});
