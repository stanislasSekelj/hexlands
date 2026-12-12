// Pacts: how they are dealt, and what each one changes. The four that the
// covens used to own (Pyre, Undertow, Overgrowth, Omen) are covered where they
// always were, in game.test.ts, under the `coven` deal.

import { describe, expect, it } from 'vitest';
import { bagTotal, emptyBag } from './bag';
import { TERRAIN_RESOURCE } from './board';
import { DEFAULT_RULES, withPact, type RulesConfig } from './config';
import { applyAction, applyChosenBoil, createGame, resolveRoll, RuleError, upgradeState } from './game';
import { actingPlayer, legalActions } from './legal';
import { boilOutcomes, cannotBoil, cannotBrew, discardLimit, fogWinners, mayBuyScrolls, pactsSealed, pointsToWin, scoreBreakdown, tradeRatio, victoryPoints } from './queries';
import { viewFor } from './view';
import { COVEN_PACT, COVENS, PACTS, RESOURCES, type GameState, type PactId, type Resource, type ResourceBag } from './types';

const seats = (pacts: (PactId | null | undefined)[]) =>
  pacts.map((pact, i) => ({ name: `P${i}`, color: '#000', coven: COVENS[i], ...(pact === undefined ? {} : { pact }) }));

/** A game in the main phase with an empty board and seat 0 to move, each seat holding the pact named for it. */
function table(pacts: (PactId | null)[], rules?: Partial<RulesConfig>): GameState {
  const s = createGame({ players: seats(pacts), seed: 42, rules });
  s.step = 'actions';
  s.turn = 1;
  s.currentPlayer = 0;
  return s;
}

const hand = (cards: Partial<ResourceBag>): ResourceBag => ({ ...emptyBag(), ...cards });
const dice = (n: number): [number, number] => (n <= 7 ? [1, n - 1] : [6, n - 6]);

/** A corner on a tile with this number that touches no other tile with it, and that tile's resource. */
function cornerOn(s: GameState, number: number): { vertex: number; resource: Resource; hex: number } {
  for (const h of s.board.hexes) {
    if (h.number !== number || h.id === s.shadeHex) continue;
    const vertex = h.vertices.find((v) => s.board.vertices[v].hexes.filter((x) => s.board.hexes[x].number === number).length === 1);
    if (vertex !== undefined) return { vertex, resource: TERRAIN_RESOURCE[h.terrain]!, hex: h.id };
  }
  throw new Error(`This board has no corner alone on a ${number}`);
}

/** What a building of seat 0 on a tile with this number is paid when that number is rolled. */
function paid(pact: PactId | null, number: number, kind: 'settlement' | 'city', rules?: Partial<RulesConfig>): number {
  const s = table([pact, null, null], rules);
  const { vertex, resource } = cornerOn(s, number);
  s.buildings[vertex] = { owner: 0, kind };
  s.step = 'roll';
  resolveRoll(s, dice(number));
  return s.players[0].resources[resource];
}

describe('the deal', () => {
  it('gives each player a different pact from the pool', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = createGame({ players: seats([undefined, undefined, undefined, undefined]), seed });
      const held = s.players.map((p) => p.pact);
      expect(new Set(held).size).toBe(4);
      for (const id of held) expect(DEFAULT_RULES.pactPool).toContain(id);
    }
  });

  it('is the same for the same seed, and changes from game to game', () => {
    const deal = (seed: number) => createGame({ players: seats([undefined, undefined, undefined, undefined]), seed }).players.map((p) => p.pact).join();
    expect(deal(7)).toBe(deal(7));
    const deals = new Set(Array.from({ length: 30 }, (_, seed) => deal(seed + 1)));
    expect(deals.size).toBeGreaterThan(20);
  });

  it('deals every pact in the pool about as often as any other', () => {
    const counts = new Map<PactId, number>();
    for (let seed = 1; seed <= 900; seed++) {
      for (const p of createGame({ players: seats([undefined, undefined, undefined, undefined]), seed }).players) counts.set(p.pact!, (counts.get(p.pact!) ?? 0) + 1);
    }
    const expected = (900 * 4) / DEFAULT_RULES.pactPool.length;
    for (const id of DEFAULT_RULES.pactPool) {
      expect(counts.get(id)).toBeGreaterThan(expected * 0.8);
      expect(counts.get(id)).toBeLessThan(expected * 1.2);
    }
  });

  it('leaves the board, the scroll deck and the dice as they would be without pacts', () => {
    const players = seats([undefined, undefined, undefined]);
    const dealt = createGame({ players, seed: 11 });
    const bare = createGame({ players, seed: 11, rules: { pactDeal: 'none' } });
    expect(dealt.board).toEqual(bare.board);
    expect(dealt.devDeck).toEqual(bare.devDeck);
    expect(dealt.rngState).toBe(bare.rngState);
  });

  it("gives each coven its own pact under the 'coven' deal, and nobody one under 'none'", () => {
    const players = seats([undefined, undefined, undefined, undefined]);
    const covens = createGame({ players, seed: 5, rules: { pactDeal: 'coven' } });
    expect(covens.players.map((p) => p.pact)).toEqual(COVENS.map((c) => COVEN_PACT[c]));
    expect(covens.players.map((p) => p.omensLeft)).toEqual([0, 0, 0, 2]);
    const none = createGame({ players, seed: 5, rules: { pactDeal: 'none' } });
    expect(none.players.map((p) => p.pact)).toEqual([null, null, null, null]);
    expect(none.players.map((p) => p.omensLeft)).toEqual([0, 0, 0, 0]);
  });

  it('lets a seat be given a pact by name, and deals that pact to nobody else', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = createGame({ players: seats(['hoard', undefined, null, undefined]), seed });
      expect(s.players[0].pact).toBe('hoard');
      expect(s.players[2].pact).toBeNull();
      expect(s.players[1].pact).not.toBe('hoard');
      expect(s.players[3].pact).not.toBe('hoard');
      expect(s.players[1].pact).not.toBe(s.players[3].pact);
    }
  });

  it('refuses a pool with fewer pacts than players', () => {
    expect(() => createGame({ players: seats([undefined, undefined, undefined]), seed: 1, rules: { pactPool: ['omen', 'hoard'] } })).toThrow(RuleError);
  });

  it('has a line of rules for every pact, and a pool made only of pacts that exist', () => {
    expect(Object.keys(DEFAULT_RULES.pacts).sort()).toEqual([...PACTS].sort());
    for (const id of DEFAULT_RULES.pactPool) expect(PACTS).toContain(id);
    expect(new Set(DEFAULT_RULES.pactPool).size).toBe(DEFAULT_RULES.pactPool.length);
  });

  it('gives a game saved before pacts were dealt the powers its covens had, at the numbers it used', () => {
    const now = createGame({ players: seats([undefined, undefined, undefined, undefined]), seed: 9, rules: { pactDeal: 'coven' } });
    const old = JSON.parse(JSON.stringify(now));
    for (const p of old.players) {
      delete p.pact;
      p.omensLeft = 2; // every player used to carry the count
    }
    for (const key of ['pactDeal', 'pactPool', 'pacts']) delete old.config[key];
    Object.assign(old.config, { covenPowers: true, pyreSteals: 2, undertowRatio: 2, overgrowthRolls: 'any', omenRerolls: 2 });

    const loaded = upgradeState(old);
    expect(loaded.config.pactDeal).toBe('coven');
    expect(loaded.players.map((p) => p.pact)).toEqual(['pyre', 'undertow', 'overgrowth', 'omen']);
    expect(loaded.players.map((p) => p.omensLeft)).toEqual([0, 0, 0, 2]);
    expect(loaded.config.pacts.undertow).toEqual({ bankRatio: 2 });
    expect(loaded.config.pacts.overgrowth).toEqual({ overgrowth: 'any' });
    expect(tradeRatio(loaded, 1, 'herbs')).toBe(2);

    old.config.covenPowers = false;
    const bare = upgradeState(old);
    expect(bare.config.pactDeal).toBe('none');
    expect(bare.players.map((p) => p.pact)).toEqual([null, null, null, null]);
    expect(tradeRatio(bare, 1, 'herbs')).toBe(4);
  });

  it('leaves a game saved with pacts as it was', () => {
    const s = createGame({ players: seats(['spire', null, 'omen']), seed: 9 });
    const loaded = upgradeState(JSON.parse(JSON.stringify(s)));
    expect(loaded.players.map((p) => p.pact)).toEqual(['spire', null, 'omen']);
    expect(loaded.players.map((p) => p.omensLeft)).toEqual([0, 0, 2]);
    expect(loaded.config.pactDeal).toBe('random');
  });
});

describe('Blight', () => {
  const offer = (s: GameState, give: Partial<ResourceBag>, get: Partial<ResourceBag>) => applyAction(s, { type: 'proposeTrade', give: hand(give), get: hand(get) });

  it('trades Mana Crystals with the bank at 2:1, and nothing else', () => {
    const s = table(['blight', null, null]);
    expect(RESOURCES.map((r) => tradeRatio(s, 0, r))).toEqual([4, 4, 4, 4, 2]);
    s.players[0].resources = hand({ crystals: 2 });
    expect(applyAction(s, { type: 'bankTrade', give: 'crystals', get: 'wandwood' }).players[0].resources).toEqual(hand({ wandwood: 1 }));
  });

  it('can never buy Herbs from the bank', () => {
    const s = table(['blight', null, null]);
    s.players[0].resources = hand({ crystals: 4, wandwood: 4 });
    const trades = legalActions(s).filter((a) => a.type === 'bankTrade');
    expect(trades.length).toBeGreaterThan(0);
    expect(trades.some((a) => a.type === 'bankTrade' && a.get === 'herbs')).toBe(false);
    expect(() => applyAction(s, { type: 'bankTrade', give: 'crystals', get: 'herbs' })).toThrow(RuleError);
  });

  it('can never ask another player for Herbs, and is not asked when Herbs are offered', () => {
    const s = table(['blight', null, null]);
    s.players[0].resources = hand({ crystals: 2 });
    expect(() => offer(s, { crystals: 1 }, { herbs: 1 })).toThrow(RuleError);
    expect(offer(s, { crystals: 1 }, { feathers: 1 }).tradeOffer!.responses).toEqual({ 1: 'pending', 2: 'pending' });

    s.currentPlayer = 1;
    s.players[1].resources = hand({ herbs: 1, wandwood: 1 });
    const herbs = offer(s, { herbs: 1 }, { crystals: 1 });
    expect(herbs.tradeOffer!.responses).toEqual({ 0: 'barred', 2: 'pending' });
    expect(() => applyAction(herbs, { type: 'respondTrade', player: 0, accept: true })).toThrow(RuleError);
    expect(() => applyAction(herbs, { type: 'respondTrade', player: 0, accept: false })).toThrow(RuleError);
    expect(legalActions(herbs, 0)).toEqual([]);

    const wood = offer(s, { wandwood: 1 }, { crystals: 1 });
    expect(wood.tradeOffer!.responses).toEqual({ 0: 'pending', 2: 'pending' });
    const sealed = applyAction(applyAction(wood, { type: 'respondTrade', player: 0, accept: true }), { type: 'confirmTrade', with: 0 });
    expect(sealed.players[0].resources).toEqual(hand({ crystals: 1, wandwood: 1 }));
  });
});

describe('Silence', () => {
  it('trades everything with the bank at 2:1', () => {
    const s = table(['silence', null, null]);
    expect(RESOURCES.map((r) => tradeRatio(s, 0, r))).toEqual([2, 2, 2, 2, 2]);
    expect(RESOURCES.map((r) => tradeRatio(s, 1, r))).toEqual([4, 4, 4, 4, 4]);
  });

  it('makes no offer, and is never asked', () => {
    const s = table(['silence', null, null]);
    s.players[0].resources = hand({ wandwood: 1 });
    expect(() => applyAction(s, { type: 'proposeTrade', give: hand({ wandwood: 1 }), get: hand({ herbs: 1 }) })).toThrow(RuleError);

    s.currentPlayer = 1;
    s.players[1].resources = hand({ herbs: 1 });
    const asked = applyAction(s, { type: 'proposeTrade', give: hand({ herbs: 1 }), get: hand({ wandwood: 1 }) });
    expect(asked.tradeOffer!.responses).toEqual({ 0: 'barred', 2: 'pending' });
    expect(() => applyAction(asked, { type: 'respondTrade', player: 0, accept: true })).toThrow(RuleError);
  });
});

describe('Kinship', () => {
  it('is paid by a tile the Shade stands on, when nobody else is', () => {
    const s = table(['kinship', null, null]);
    const { vertex, resource, hex } = cornerOn(s, 9);
    const other = s.board.hexes[hex].vertices.find((v) => v !== vertex && !s.board.vertices[vertex].neighbors.includes(v))!;
    s.buildings[vertex] = { owner: 0, kind: 'settlement' };
    s.buildings[other] = { owner: 1, kind: 'city' };
    s.shadeHex = hex;
    s.step = 'roll';
    resolveRoll(s, dice(9));
    expect(s.players[0].resources[resource]).toBe(1);
    expect(bagTotal(s.players[1].resources)).toBe(0);
  });

  it('moves the Shade and steals nothing', () => {
    let s = table(['kinship', null, null]);
    const { vertex, hex } = cornerOn(s, 9);
    s.buildings[vertex] = { owner: 1, kind: 'settlement' };
    s.players[1].resources = hand({ herbs: 3 });
    s.step = 'moveShade';
    s.resumeStep = 'actions';
    s = applyAction(s, { type: 'moveShade', hex });
    expect(s.step).toBe('actions');
    expect(s.shadeHex).toBe(hex);
    expect(bagTotal(s.players[0].resources)).toBe(0);
    expect(s.players[1].resources.herbs).toBe(3);
  });

  it('scores nothing for the title of Archmage, where anyone else scores two', () => {
    const s = table(['kinship', null, null]);
    s.largestArmy = 0;
    expect(victoryPoints(s, 0, true)).toBe(0);
    expect(scoreBreakdown(s, 0).largestArmy).toBe(0);
    s.largestArmy = 1;
    expect(victoryPoints(s, 1, true)).toBe(2);
  });
});

describe('Wanderlust', () => {
  const withRoadToBuild = (pact: PactId | null) => {
    const s = table([pact, null, null]);
    s.buildings[0] = { owner: 0, kind: 'settlement' };
    s.players[0].resources = hand({ wandwood: 1 });
    return { s, edge: s.board.vertices[0].edges[0] };
  };

  it('pays one Wandwood for a Ley Line, where anyone else pays two cards', () => {
    const { s, edge } = withRoadToBuild('wanderlust');
    const built = applyAction(s, { type: 'buildRoad', edge });
    expect(built.roads[edge]).toBe(0);
    expect(bagTotal(built.players[0].resources)).toBe(0);

    const plain = withRoadToBuild(null);
    expect(() => applyAction(plain.s, { type: 'buildRoad', edge: plain.edge })).toThrow(RuleError);
    expect(legalActions(plain.s).some((a) => a.type === 'buildRoad')).toBe(false);
  });

  it('scores one point for the Great Ley Line, where anyone else scores two', () => {
    const s = table(['wanderlust', null, null]);
    s.longestRoad.holder = 0;
    expect(victoryPoints(s, 0, true)).toBe(1);
    s.longestRoad.holder = 1;
    expect(victoryPoints(s, 1, true)).toBe(2);
  });
});

describe('Crooked Bones', () => {
  it('pays a Tower three cards on a 2, 3, 11 or 12, and nothing on a 6 or 8', () => {
    for (const n of [3, 11]) expect(paid('crookedBones', n, 'settlement')).toBe(3);
    for (const n of [6, 8]) expect(paid('crookedBones', n, 'settlement')).toBe(0);
    for (const n of [4, 5, 9, 10]) expect(paid('crookedBones', n, 'settlement')).toBe(1);
    for (const n of [3, 6, 8, 9, 11]) expect(paid(null, n, 'settlement')).toBe(1);
  });

  it('pays an Academy four cards on those numbers, and one on a 6 or 8', () => {
    expect(paid('crookedBones', 3, 'city')).toBe(4);
    expect(paid('crookedBones', 8, 'city')).toBe(1);
    expect(paid('crookedBones', 9, 'city')).toBe(2);
  });
});

describe('Hoard', () => {
  const surge = (cards: number) => {
    const s = table(['hoard', null, null]);
    s.players[0].resources = hand({ wandwood: cards });
    s.players[1].resources = hand({ wandwood: 8 });
    s.step = 'roll';
    resolveRoll(s, [3, 4]);
    return s;
  };

  it('discards on a Wild Surge only when holding more than 10 cards', () => {
    expect(discardLimit(table(['hoard', null, null]), 0)).toBe(10);
    expect(surge(10).pendingDiscards).toEqual({ 1: 4 });
    expect(surge(11).pendingDiscards).toEqual({ 0: 5, 1: 4 });
  });

  // Hoard's first price, since dropped: the rule stays, for any pact that wants it.
  const stolenTwice = withPact('hoard', { discardLimit: 10, stolenFrom: 2 });

  it('loses one card to the Shade, as anyone does', () => {
    let s = table([null, 'hoard', null]);
    const { vertex, hex } = cornerOn(s, 9);
    s.buildings[vertex] = { owner: 1, kind: 'settlement' };
    s.players[1].resources = hand({ herbs: 3 });
    s.step = 'moveShade';
    s.resumeStep = 'actions';
    s = applyAction(s, { type: 'moveShade', hex });
    expect(s.players[1].resources.herbs).toBe(2);
  });

  it('loses two cards to the Shade under a pact that says so, where anyone else loses one', () => {
    for (const [victim, taken] of [[1, 2], [2, 1]] as const) {
      let s = table([null, 'hoard', null], stolenTwice);
      const { vertex, hex } = cornerOn(s, 9);
      s.buildings[vertex] = { owner: victim, kind: 'settlement' };
      s.players[victim].resources = hand({ herbs: 3 });
      s.step = 'moveShade';
      s.resumeStep = 'actions';
      s = applyAction(s, { type: 'moveShade', hex });
      expect(s.players[0].resources.herbs).toBe(taken);
      expect(s.players[victim].resources.herbs).toBe(3 - taken);
      expect(s.log.filter((e) => e.kind === 'steal')).toHaveLength(taken);
    }
  });

  it('loses its last card and no more, when it holds only one', () => {
    let s = table([null, 'hoard', null], stolenTwice);
    const { vertex, hex } = cornerOn(s, 9);
    s.buildings[vertex] = { owner: 1, kind: 'settlement' };
    s.players[1].resources = hand({ herbs: 1 });
    s.step = 'moveShade';
    s.resumeStep = 'actions';
    s = applyAction(s, { type: 'moveShade', hex });
    expect(s.players[0].resources.herbs).toBe(1);
    expect(s.step).toBe('actions');
  });
});

describe('Spire', () => {
  it('has two Academies to build, each paid three cards', () => {
    const s = table(['spire', null, null]);
    expect(s.players[0].piecesLeft.cities).toBe(2);
    expect(s.players[1].piecesLeft.cities).toBe(DEFAULT_RULES.pieces.cities);
    expect(paid('spire', 9, 'city')).toBe(3);
    expect(paid('spire', 9, 'settlement')).toBe(1);
    expect(paid(null, 9, 'city')).toBe(2);
  });
});

describe('a pact changed in the rules config', () => {
  it('follows the numbers written there, with no change to the engine', () => {
    expect(paid('spire', 9, 'city', withPact('spire', { academyYield: 4 }))).toBe(4);
    expect(discardLimit(table(['hoard', null], withPact('hoard', { discardLimit: 12 })), 0)).toBe(12);
    expect(tradeRatio(table(['silence', null], withPact('silence', { bankRatio: 3, noBargains: true })), 0, 'herbs')).toBe(3);
  });

  it('can ask Overgrowth for a small hand', () => {
    const roll = (cards: number) => {
      const s = table(['overgrowth', null, null], withPact('overgrowth', { overgrowth: 'own', overgrowthMaxHand: 3 }));
      s.buildings[cornerOn(s, 9).vertex] = { owner: 0, kind: 'settlement' };
      s.players[0].resources = hand({ wandwood: cards });
      s.step = 'roll';
      resolveRoll(s, dice(4));
      return s.step;
    };
    expect(roll(3)).toBe('overgrowth');
    expect(roll(4)).toBe('actions');
  });
});

// A dealt pact is its holder's secret. The screens ask `pactsSealed`, and a
// screen in a room is sent a game with the other players' pacts taken out.
describe('a sealed pact', () => {
  const dealt = (rules?: Partial<RulesConfig>) => createGame({ players: seats([undefined, undefined, undefined, undefined]), seed: 7, rules });

  it('is sealed in a game that deals pacts, until the game ends', () => {
    const s = dealt();
    expect(pactsSealed(s)).toBe(true);
    expect(pactsSealed({ ...s, step: 'gameOver' })).toBe(false);
  });

  it('is not sealed when the rules lay pacts face up, or when each coven holds its own', () => {
    expect(pactsSealed(dealt({ pactsSecret: false }))).toBe(false);
    expect(pactsSealed(dealt({ pactDeal: 'coven' }))).toBe(false);
    expect(pactsSealed(dealt({ pactDeal: 'none' }))).toBe(false);
  });

  it('reaches another screen as no pact at all, with the pieces and rerolls of a player who holds none', () => {
    const s = table(['spire', 'omen', 'blight', 'hoard']);
    for (const seat of [0, 1, 2, 3]) {
      const v = viewFor(s, seat);
      expect(v.players.map((p) => p.pact)).toEqual(s.players.map((p) => (p.id === seat ? p.pact : null)));
      for (const p of v.players) {
        if (p.id === seat) {
          expect(p.piecesLeft).toEqual(s.players[seat].piecesLeft);
          expect(p.omensLeft).toBe(s.players[seat].omensLeft);
        } else {
          expect(p.piecesLeft).toEqual({ roads: 15, settlements: 5, cities: 4 });
          expect(p.omensLeft).toBe(0);
        }
      }
      // Nothing else about the players is touched: the same cards in number, and the same people.
      expect(v.players.map((p) => bagTotal(p.resources))).toEqual(s.players.map((p) => bagTotal(p.resources)));
    }
    // The pieces a rival has built still come off the supply the screen is shown.
    const built = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, piecesLeft: { ...p.piecesLeft, cities: 1 } } : p)) };
    expect(viewFor(built, 1).players[0].piecesLeft.cities).toBe(3);
  });

  it('is sent whole once the game is over, and whenever the rules lay pacts face up', () => {
    const s = table(['spire', 'omen', 'blight', 'hoard']);
    expect(viewFor({ ...s, step: 'gameOver', winners: [0] }, 2).players.map((p) => p.pact)).toEqual(['spire', 'omen', 'blight', 'hoard']);
    const open = table(['spire', 'omen', 'blight', 'hoard'], { pactsSecret: false });
    expect(viewFor(open, 2).players.map((p) => p.pact)).toEqual(['spire', 'omen', 'blight', 'hoard']);
  });

  it('is sent with the Great Ley Line, whose single point every screen has to count', () => {
    const s = table(['wanderlust', 'omen', 'blight', 'hoard']);
    expect(viewFor(s, 1).players[0].pact).toBeNull();
    s.longestRoad = { ...s.longestRoad, holder: 0 };
    const v = viewFor(s, 1);
    expect(v.players[0].pact).toBe('wanderlust');
    expect(victoryPoints(v, 0, false)).toBe(victoryPoints(s, 0, false));
    // Without it the screen would count two points where the game counts one.
    expect(victoryPoints({ ...v, players: v.players.map((p) => (p.id === 0 ? { ...p, pact: null } : p)) }, 0, false)).toBe(victoryPoints(s, 0, false) + 1);
  });

  it('is sent with the title of Archmage, when the pact scores that title differently', () => {
    const s = table(['kinship', 'omen', 'spire', 'hoard']);
    expect(viewFor(s, 1).players[0].pact).toBeNull();
    s.largestArmy = 0;
    const v = viewFor(s, 1);
    expect(v.players[0].pact).toBe('kinship');
    expect(victoryPoints(v, 0, false)).toBe(victoryPoints(s, 0, false));
  });

  it('stays face up in a game that was begun before pacts were sealed', () => {
    const saved = JSON.parse(JSON.stringify(dealt())) as GameState;
    delete (saved.config as Partial<RulesConfig>).pactsSecret;
    const s = upgradeState(saved);
    expect(s.config.pactsSecret).toBe(false);
    expect(pactsSealed(s)).toBe(false);
    // A game saved since keeps its seal.
    expect(pactsSealed(upgradeState(JSON.parse(JSON.stringify(dealt())) as GameState))).toBe(true);
  });
});

describe('a pact that needs people at the table', () => {
  const rules: Partial<RulesConfig> = { ...withPact('silence', { bankRatio: 2, noBargains: true, needsPeople: 2 }) };
  const deal = (controllers: ('person' | 'hard')[], seed: number) =>
    createGame({ players: controllers.map((controller, i) => ({ name: `P${i}`, color: '#000', coven: COVENS[i], controller })), seed, rules }).players.map((p) => p.pact);

  it('is dealt only when enough seats are played by people', () => {
    let seen = 0;
    for (let seed = 1; seed <= 60; seed++) {
      expect(deal(['person', 'hard', 'hard', 'hard'], seed)).not.toContain('silence');
      if (deal(['person', 'person', 'hard', 'hard'], seed).includes('silence')) seen++;
    }
    expect(seen).toBeGreaterThan(5);
  });

  it('is still held by a seat that is named it', () => {
    const s = createGame({ players: seats(['silence', null, null]).map((p) => ({ ...p, controller: 'hard' as const })), seed: 3, rules });
    expect(s.players[0].pact).toBe('silence');
  });

  it('leaves a pool too small for the table, and says so', () => {
    const few: Partial<RulesConfig> = { ...rules, pactPool: ['silence', 'omen', 'spire', 'undertow'] };
    expect(() => createGame({ players: seats([undefined, undefined, undefined, undefined]).map((p) => ({ ...p, controller: 'hard' as const })), seed: 1, rules: few })).toThrow(RuleError);
  });
});

describe('Greenfinger', () => {
  /** What a building of seat 0 on a tile of this resource is paid when its number is rolled. */
  const paidOn = (pact: PactId | null, resource: Resource, kind: 'settlement' | 'city'): number => {
    const s = table([pact, null, null]);
    const hex = s.board.hexes.find((h) => h.number !== null && h.number !== 7 && h.id !== s.shadeHex && TERRAIN_RESOURCE[h.terrain] === resource)!;
    const vertex = hex.vertices.find((v) => s.board.vertices[v].hexes.filter((x) => s.board.hexes[x].number === hex.number).length === 1)!;
    s.buildings[vertex] = { owner: 0, kind };
    s.step = 'roll';
    resolveRoll(s, dice(hex.number!));
    return s.players[0].resources[resource];
  };

  it('is paid one card more by its Herb tiles, and one fewer by its Runestone tiles', () => {
    expect(paidOn('greenfinger', 'herbs', 'settlement')).toBe(2);
    expect(paidOn('greenfinger', 'herbs', 'city')).toBe(3);
    expect(paidOn('greenfinger', 'runestone', 'settlement')).toBe(0);
    expect(paidOn('greenfinger', 'runestone', 'city')).toBe(1);
    expect(paidOn('greenfinger', 'wandwood', 'settlement')).toBe(1);
    expect(paidOn(null, 'herbs', 'settlement')).toBe(1);
    expect(paidOn(null, 'runestone', 'settlement')).toBe(1);
  });

  it('gives the bank its Herbs at 2:1, and every other card at the rate anyone has', () => {
    const s = table(['greenfinger', null, null]);
    expect(tradeRatio(s, 0, 'herbs')).toBe(2);
    expect(tradeRatio(s, 0, 'runestone')).toBe(4);
    expect(tradeRatio(s, 1, 'herbs')).toBe(4);
    s.players[0].resources = hand({ herbs: 2 });
    expect(applyAction(s, { type: 'bankTrade', give: 'herbs', get: 'runestone' }).players[0].resources).toMatchObject({ herbs: 0, runestone: 1 });
  });

  it('still bargains over Herbs with other players', () => {
    const s = table(['greenfinger', null, null]);
    s.players[0].resources = hand({ herbs: 1 });
    expect(applyAction(s, { type: 'proposeTrade', give: hand({ herbs: 1 }), get: hand({ runestone: 1 }) }).tradeOffer).not.toBeNull();
  });
});

describe('Walled Garden', () => {
  it('is paid one card more by its Herb tiles, and nothing less elsewhere', () => {
    const s = table(['walledGarden', null, null]);
    const hex = s.board.hexes.find((h) => h.number !== null && h.id !== s.shadeHex && h.terrain === 'gardens')!;
    s.buildings[hex.vertices[0]] = { owner: 0, kind: 'settlement' };
    s.step = 'roll';
    resolveRoll(s, dice(hex.number!));
    expect(s.players[0].resources.herbs).toBeGreaterThanOrEqual(2);
  });

  it('can neither offer Herbs to a player nor ask a player for them', () => {
    const s = table(['walledGarden', null, null]);
    s.players[0].resources = hand({ herbs: 2, wandwood: 2 });
    expect(() => applyAction(s, { type: 'proposeTrade', give: hand({ herbs: 1 }), get: hand({ crystals: 1 }) })).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'proposeTrade', give: hand({ wandwood: 1 }), get: hand({ herbs: 1 }) })).toThrow(RuleError);
    expect(applyAction(s, { type: 'proposeTrade', give: hand({ wandwood: 1 }), get: hand({ crystals: 1 }) }).tradeOffer).not.toBeNull();
  });

  it('is not asked when a rival offers Herbs or asks for them', () => {
    const s = table([null, 'walledGarden', null]);
    s.players[0].resources = hand({ herbs: 1, wandwood: 1 });
    const offers = applyAction(s, { type: 'proposeTrade', give: hand({ herbs: 1 }), get: hand({ crystals: 1 }) });
    expect(offers.tradeOffer!.responses).toEqual({ 1: 'barred', 2: 'pending' });
    const asks = applyAction(s, { type: 'proposeTrade', give: hand({ wandwood: 1 }), get: hand({ herbs: 1 }) });
    expect(asks.tradeOffer!.responses).toEqual({ 1: 'barred', 2: 'pending' });
    const neither = applyAction(s, { type: 'proposeTrade', give: hand({ wandwood: 1 }), get: hand({ crystals: 1 }) });
    expect(neither.tradeOffer!.responses).toEqual({ 1: 'pending', 2: 'pending' });
  });

  it('still trades Herbs with the bank, both ways, and gives them at 2:1', () => {
    const s = table(['walledGarden', null, null]);
    s.players[0].resources = hand({ herbs: 4, wandwood: 4 });
    expect(tradeRatio(s, 0, 'herbs')).toBe(2);
    expect(tradeRatio(s, 0, 'wandwood')).toBe(4);
    const sold = applyAction(s, { type: 'bankTrade', give: 'herbs', get: 'crystals' });
    expect(sold.players[0].resources).toMatchObject({ herbs: 2, crystals: 1 });
    expect(applyAction(s, { type: 'bankTrade', give: 'wandwood', get: 'herbs' }).players[0].resources.herbs).toBe(5);
  });
});

describe('Fogsworn', () => {
  /** Seat 0 with this many Towers on the board, and its turn to play. */
  const withTowers = (pact: PactId | null, towers: number): GameState => {
    const s = table([pact, null, null]);
    let placed = 0;
    for (const v of s.board.vertices) {
      if (placed === towers) break;
      if (s.buildings[v.id] || v.neighbors.some((n) => s.buildings[n])) continue;
      s.buildings[v.id] = { owner: 0, kind: 'settlement' };
      placed++;
    }
    return s;
  };

  it('needs one point more than anyone else to win before the fog closes', () => {
    const target = DEFAULT_RULES.victoryPointsToWin;
    expect(pointsToWin(table(['fogsworn', null, null]), 0)).toBe(target + 1);
    expect(pointsToWin(table(['fogsworn', null, null]), 1)).toBe(target);

    const at = (pact: PactId | null, towers: number) => {
      const s = withTowers(pact, towers);
      s.players[0].resources = hand({ wandwood: 4 });
      return applyAction(s, { type: 'bankTrade', give: 'wandwood', get: 'herbs' });
    };
    expect(at(null, target).step).toBe('gameOver');
    expect(at('fogsworn', target).step).toBe('actions');
    expect(at('fogsworn', target + 1).winners).toEqual([0]);
  });

  it('counts two points more when the fog ends the game, and only then', () => {
    const s = withTowers('fogsworn', 3);
    s.buildings[s.board.vertices.find((v) => !s.buildings[v.id] && v.neighbors.every((n) => !s.buildings[n]))!.id] = { owner: 1, kind: 'city' };
    s.buildings[s.board.vertices.find((v) => !s.buildings[v.id] && v.neighbors.every((n) => !s.buildings[n]))!.id] = { owner: 1, kind: 'city' };
    // Seat 1 leads four points to three while the game goes on.
    expect(victoryPoints(s, 0, true)).toBe(3);
    expect(victoryPoints(s, 1, true)).toBe(4);
    expect(scoreBreakdown(s, 0).fog).toBe(0);
    expect(fogWinners(s)).toEqual([0]);

    s.lastTurnOf = 0;
    const end = applyAction(s, { type: 'endTurn' });
    expect(end.endReason).toBe('fog');
    expect(end.winners).toEqual([0]);
    expect(scoreBreakdown(end, 0)).toMatchObject({ towers: 3, fog: 2, total: 5 });
    expect(scoreBreakdown(end, 1)).toMatchObject({ fog: 0, total: 4 });
    expect(end.log[end.log.length - 1]).toMatchObject({ kind: 'fogEnd', winners: [0], points: 5 });
  });

  it('counts nothing more when the game is won on points', () => {
    const s = withTowers(null, DEFAULT_RULES.victoryPointsToWin);
    s.players[1].pact = 'fogsworn';
    s.players[0].resources = hand({ wandwood: 4 });
    const end = applyAction(s, { type: 'bankTrade', give: 'wandwood', get: 'herbs' });
    expect(end.endReason).toBe('points');
    expect(scoreBreakdown(end, 1).fog).toBe(0);
  });
});

describe('Stillroom', () => {
  const brews = (s: GameState) => legalActions(s).filter((a) => a.type === 'brewPotion');

  it('brews a potion for one card of its recipe, whichever it names', () => {
    const s = table(['stillroom', null, null]);
    s.players[0].resources = hand({ feathers: 1 });
    // Feathers are in three recipes; no recipe is paid in full.
    expect(brews(s)).toEqual([
      { type: 'brewPotion', potion: 'ashwaterWard', pay: 'feathers' },
      { type: 'brewPotion', potion: 'ravensGall', pay: 'feathers' },
      { type: 'brewPotion', potion: 'hexbindingInk', pay: 'feathers' },
    ]);
    const after = applyAction(s, { type: 'brewPotion', potion: 'hexbindingInk', pay: 'feathers' });
    expect(after.players[0].potions).toEqual(['hexbindingInk']);
    expect(bagTotal(after.players[0].resources)).toBe(0);
    expect(after.bank.feathers).toBe(s.bank.feathers + 1);
  });

  it('offers each card of the recipe it holds, and must name one', () => {
    const s = table(['stillroom', null, null]);
    s.players[0].resources = hand({ wandwood: 1, runestone: 1 });
    expect(brews(s).filter((a) => a.type === 'brewPotion' && a.potion === 'graveSalt')).toEqual([
      { type: 'brewPotion', potion: 'graveSalt', pay: 'wandwood' },
      { type: 'brewPotion', potion: 'graveSalt', pay: 'runestone' },
    ]);
    expect(() => applyAction(s, { type: 'brewPotion', potion: 'graveSalt' })).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'brewPotion', potion: 'graveSalt', pay: 'crystals' })).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'brewPotion', potion: 'hexbindingInk', pay: 'feathers' })).toThrow(RuleError);
    expect(cannotBrew(s, 'graveSalt')).toBeNull();
    expect(cannotBrew(s, 'hexbindingInk')).not.toBeNull();
  });

  it('leaves everyone else the whole recipe to pay, and no card to name', () => {
    const s = table([null, 'stillroom', null]);
    s.players[0].resources = hand({ wandwood: 1, runestone: 1 });
    expect(brews(s)).toEqual([{ type: 'brewPotion', potion: 'graveSalt' }]);
    expect(() => applyAction(s, { type: 'brewPotion', potion: 'graveSalt', pay: 'wandwood' })).toThrow(RuleError);
    expect(bagTotal(applyAction(s, { type: 'brewPotion', potion: 'graveSalt' }).players[0].resources)).toBe(0);
  });

  it('buys scrolls until its first potion, and never after', () => {
    const scroll = hand({ feathers: 2, herbs: 1, crystals: 1 });
    let s = table(['stillroom', null, null]);
    s.players[0].resources = { ...scroll };
    expect(mayBuyScrolls(s, 0)).toBe(true);
    expect(legalActions(s).some((a) => a.type === 'buyDevCard')).toBe(true);

    s = applyAction(s, { type: 'brewPotion', potion: 'ashwaterWard', pay: 'feathers' });
    expect(s.players[0].hasBrewed).toBe(true);
    expect(mayBuyScrolls(s, 0)).toBe(false);
    expect(legalActions(s).some((a) => a.type === 'buyDevCard')).toBe(false);
    expect(() => applyAction(s, { type: 'buyDevCard' })).toThrow(RuleError);
    // Drinking the potion does not open them again.
    s = applyAction(s, { type: 'drinkPotion', potion: 'ashwaterWard' });
    expect(() => applyAction(s, { type: 'buyDevCard' })).toThrow(RuleError);
  });

  it('closes the scrolls to nobody else who brews', () => {
    let s = table([null, 'stillroom', null]);
    s.players[0].resources = hand({ wandwood: 1, runestone: 1, feathers: 1, herbs: 1, crystals: 1 });
    s = applyAction(s, { type: 'brewPotion', potion: 'graveSalt' });
    expect(s.players[0].hasBrewed).toBe(true);
    expect(applyAction(s, { type: 'buyDevCard' }).players[0].devCards).toHaveLength(1);
  });

  it('still casts the scrolls it bought before', () => {
    let s = table(['stillroom', null, null]);
    s.players[0].devCards = [{ id: 1, type: 'conjuration', boughtOnTurn: 0 }];
    s.players[0].resources = hand({ feathers: 1 });
    s = applyAction(s, { type: 'brewPotion', potion: 'ashwaterWard', pay: 'feathers' });
    expect(applyAction(s, { type: 'playConjuration', resources: ['herbs', 'herbs'] }).players[0].resources.herbs).toBe(2);
  });
});

describe("Alchemist's Empty Pocket", () => {
  it('takes a card of its choice after ending a turn with none, and then the turn passes', () => {
    const s = table(['emptyPocket', null, null]);
    const ended = applyAction(s, { type: 'endTurn' });
    expect(ended.step).toBe('emptyHand');
    expect(ended.currentPlayer).toBe(0);
    expect(actingPlayer(ended)).toBe(0);
    expect(legalActions(ended)).toEqual(RESOURCES.map((resource) => ({ type: 'fillEmptyHand', resource })));

    const filled = applyAction(ended, { type: 'fillEmptyHand', resource: 'crystals' });
    expect(filled.players[0].resources).toEqual(hand({ crystals: 1 }));
    expect(filled.bank.crystals).toBe(s.bank.crystals - 1);
    expect(filled.step).toBe('roll');
    expect(filled.currentPlayer).toBe(1);
    expect(filled.turn).toBe(s.turn + 1);
    expect(filled.log.some((e) => e.kind === 'emptyHand' && e.player === 0 && e.resource === 'crystals')).toBe(true);
  });

  it('takes nothing with a card in hand, and gives nobody else a card for an empty one', () => {
    const held = table(['emptyPocket', null, null]);
    held.players[0].resources = hand({ herbs: 1 });
    expect(applyAction(held, { type: 'endTurn' }).step).toBe('roll');
    expect(applyAction(table([null, 'emptyPocket', null]), { type: 'endTurn' }).step).toBe('roll');
  });

  it('offers only what the bank has, and passes the turn at once when the bank has nothing', () => {
    const s = table(['emptyPocket', null, null]);
    s.bank = hand({ feathers: 2 });
    expect(legalActions(applyAction(s, { type: 'endTurn' }))).toEqual([{ type: 'fillEmptyHand', resource: 'feathers' }]);
    s.bank = hand({});
    expect(applyAction(s, { type: 'endTurn' }).step).toBe('roll');
  });

  it('ends the game on the last turn of the fog without a card', () => {
    const s = table(['emptyPocket', null, null]);
    s.lastTurnOf = 0;
    expect(applyAction(s, { type: 'endTurn' }).step).toBe('gameOver');
  });

  it('boils a card into another kind or into nothing, by the chances its rule gives', () => {
    const s = table(['emptyPocket', null, null]);
    s.players[0].resources = hand({ herbs: 1 });
    const outcomes = boilOutcomes(s, 'herbs');
    expect(outcomes.map((o) => o.into)).toEqual([null, 'wandwood', 'runestone', 'feathers', 'crystals']);
    expect(outcomes[0].chance).toBeCloseTo(0.3);
    for (const o of outcomes.slice(1)) expect(o.chance).toBeCloseTo(0.175);

    const tally = new Map<Resource | null, number>();
    for (let seed = 1; seed <= 2000; seed++) {
      const after = applyAction({ ...s, rngState: seed * 7919 }, { type: 'boil', resource: 'herbs' });
      const e = after.log[after.log.length - 1];
      if (e.kind !== 'boil') throw new Error('The boil was not logged');
      expect(after.players[0].resources.herbs).toBe(0);
      expect(bagTotal(after.players[0].resources)).toBe(e.into === null ? 0 : 1);
      // Every card is in a hand or in the bank.
      expect(bagTotal(after.bank) + bagTotal(after.players[0].resources)).toBe(bagTotal(s.bank) + 1);
      tally.set(e.into, (tally.get(e.into) ?? 0) + 1);
    }
    expect(tally.get(null)! / 2000).toBeGreaterThan(0.26);
    expect(tally.get(null)! / 2000).toBeLessThan(0.34);
    for (const r of ['wandwood', 'runestone', 'feathers', 'crystals'] as const) expect(tally.get(r)! / 2000).toBeGreaterThan(0.14);
    expect(tally.has('herbs')).toBe(false);
  });

  it('never becomes a card the bank is out of', () => {
    const s = table(['emptyPocket', null, null]);
    s.players[0].resources = hand({ herbs: 1 });
    s.bank = hand({ herbs: 5, crystals: 1 });
    expect(boilOutcomes(s, 'herbs').map((o) => o.into)).toEqual([null, 'crystals']);
    s.bank = hand({ herbs: 5 });
    expect(boilOutcomes(s, 'herbs')).toEqual([{ into: null, chance: 1 }]);
  });

  it('boils on every second turn of its own', () => {
    let s = table(['emptyPocket', null, null]);
    s.players[0].resources = hand({ herbs: 3 });
    expect(cannotBoil(s)).toBeNull();
    expect(legalActions(s).filter((a) => a.type === 'boil')).toEqual([{ type: 'boil', resource: 'herbs' }]);
    s = applyChosenBoil(s, 'herbs', 'wandwood');
    expect(s.players[0].resources).toEqual(hand({ herbs: 2, wandwood: 1 }));
    // Not twice in one turn.
    expect(cannotBoil(s)).not.toBeNull();
    expect(() => applyAction(s, { type: 'boil', resource: 'herbs' })).toThrow(RuleError);

    /** Seat 0's next turn, at its action step. */
    const round = (from: GameState): GameState => {
      let x = applyAction(from, { type: 'endTurn' });
      while (x.currentPlayer !== 0) {
        x.step = 'actions';
        x = applyAction(x, { type: 'endTurn' });
      }
      x.step = 'actions';
      return x;
    };
    s = round(s);
    expect(cannotBoil(s)).not.toBeNull();
    expect(legalActions(s).some((a) => a.type === 'boil')).toBe(false);
    s = round(s);
    expect(cannotBoil(s)).toBeNull();
  });

  it('boils nothing for a player without the pact, and no card the holder lacks', () => {
    const other = table([null, 'emptyPocket', null]);
    other.players[0].resources = hand({ herbs: 1 });
    expect(() => applyAction(other, { type: 'boil', resource: 'herbs' })).toThrow(RuleError);
    const s = table(['emptyPocket', null, null]);
    s.players[0].resources = hand({ herbs: 1 });
    expect(() => applyAction(s, { type: 'boil', resource: 'crystals' })).toThrow(RuleError);
    expect(() => applyChosenBoil(s, 'herbs', 'herbs')).toThrow(RuleError);
  });

  const surge = (cards: number, rules?: Partial<RulesConfig>) => {
    const s = table(['emptyPocket', null, null], rules);
    s.players[0].resources = hand({ wandwood: cards });
    s.players[1].resources = hand({ wandwood: 7 });
    s.step = 'roll';
    resolveRoll(s, [3, 4]);
    return s;
  };

  it('discards above 6 cards on a Wild Surge, where anyone else discards above 7', () => {
    expect(discardLimit(table(['emptyPocket', null, null]), 0)).toBe(6);
    expect(surge(6).pendingDiscards).toEqual({});
    expect(surge(7).pendingDiscards).toEqual({ 0: 3 });
  });

  it('is never asked for half of one card, however low a pact sets the limit', () => {
    const harsh = withPact('emptyPocket', { emptyHandCard: true, discardLimit: 0 });
    expect(surge(1, harsh).pendingDiscards).toEqual({});
    expect(surge(1, harsh).step).toBe('moveShade');
    expect(surge(2, harsh).pendingDiscards).toEqual({ 0: 1 });
    expect(surge(5, harsh).pendingDiscards).toEqual({ 0: 2 });
  });
});

describe('a game saved before these pacts', () => {
  it('gives every player the fields they read', () => {
    const s = table(['omen', null, null]);
    const old = structuredClone(s) as GameState;
    for (const p of old.players) {
      delete (p as Partial<typeof p>).hasBrewed;
      delete (p as Partial<typeof p>).boiledOnTurn;
    }
    const up = upgradeState(old);
    for (const p of up.players) {
      expect(p.hasBrewed).toBe(false);
      expect(p.boiledOnTurn).toBeNull();
    }
  });
});
