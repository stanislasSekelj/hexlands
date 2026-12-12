import { describe, expect, it } from 'vitest';
import { bagTotal, emptyBag } from './bag';
import { TERRAIN_RESOURCE } from './board';
import { applyAction, createGame, resolveRoll, RuleError, upgradeState } from './game';
import { GAME_LENGTHS, withPact } from './config';
import { cannotDrink, legalSetupRoads, legalSetupSettlements, longestRoadLength, tradeRatio } from './queries';
import type { CovenId, GameState, Resource } from './types';

const PLAYERS = (covens: CovenId[]) =>
  covens.map((coven, i) => ({ name: `P${i}`, color: '#000', coven }));

function newGame(covens: CovenId[] = ['ashen', 'drowned', 'thorn'], seed = 42): GameState {
  // Each coven holds the pact it always had: these tests were written for that game, and it is still one the rules can play.
  return createGame({ players: PLAYERS(covens), seed, rules: { pactDeal: 'coven' } });
}

/** A game in the main phase with an empty board, for hand-built scenarios. */
function blankGame(covens?: CovenId[]): GameState {
  const s = newGame(covens);
  s.step = 'actions';
  s.turn = 1;
  s.currentPlayer = 0;
  return s;
}

function producingHex(s: GameState) {
  return s.board.hexes.find((h) => h.number !== null && h.id !== s.shadeHex)!;
}

describe('board', () => {
  it('has the classic topology', () => {
    const s = newGame();
    expect(s.board.hexes).toHaveLength(19);
    expect(s.board.vertices).toHaveLength(54);
    expect(s.board.edges).toHaveLength(72);
    expect(s.board.edges.filter((e) => e.hexes.length === 1)).toHaveLength(30);
    expect(s.board.harbors).toHaveLength(9);
  });

  it('never lets two harbors share a corner', () => {
    const s = newGame();
    const corners = s.board.harbors.flatMap((h) => h.vertices);
    expect(new Set(corners).size).toBe(corners.length);
  });

  it('starts the Shade on the mire, which has no number', () => {
    const s = newGame();
    const mire = s.board.hexes[s.shadeHex];
    expect(mire.terrain).toBe('mire');
    expect(mire.number).toBeNull();
  });

  it('is reproducible from a seed', () => {
    expect(newGame(undefined, 7).board).toEqual(newGame(undefined, 7).board);
  });
});

describe('setup', () => {
  it('runs in snake order and pays out for the second tower', () => {
    let s = newGame();
    const order: number[] = [];
    while (s.step !== 'roll') {
      if (s.step === 'setupSettlement') {
        order.push(s.currentPlayer);
        s = applyAction(s, { type: 'placeSetupSettlement', vertex: legalSetupSettlements(s)[0] });
      } else {
        s = applyAction(s, { type: 'placeSetupRoad', edge: legalSetupRoads(s)[0] });
      }
    }
    expect(order).toEqual([0, 1, 2, 2, 1, 0]);
    expect(s.turn).toBe(1);
    expect(s.currentPlayer).toBe(0);
    const total = s.players.reduce((n, p) => n + bagTotal(p.resources), 0);
    expect(total).toBeGreaterThan(0);
  });

  it('enforces the distance rule', () => {
    let s = newGame();
    const v = legalSetupSettlements(s)[0];
    s = applyAction(s, { type: 'placeSetupSettlement', vertex: v });
    s = applyAction(s, { type: 'placeSetupRoad', edge: legalSetupRoads(s)[0] });
    const neighbor = s.board.vertices[v].neighbors[0];
    expect(() => applyAction(s, { type: 'placeSetupSettlement', vertex: neighbor })).toThrow(RuleError);
  });
});

describe('production', () => {
  it('pays 1 per tower and 2 per academy, and the Shade blocks a tile', () => {
    const s = blankGame();
    const hex = producingHex(s);
    const res = TERRAIN_RESOURCE[hex.terrain]!;
    s.buildings[hex.vertices[0]] = { owner: 1, kind: 'settlement' };
    s.buildings[hex.vertices[2]] = { owner: 2, kind: 'city' };
    s.step = 'roll';
    const n = hex.number!;
    const dice: [number, number] = n <= 7 ? [1, n - 1] : [6, n - 6];
    resolveRoll(s, dice);
    expect(s.players[1].resources[res]).toBeGreaterThanOrEqual(1);
    expect(s.players[2].resources[res]).toBeGreaterThanOrEqual(2);

    const blocked = blankGame();
    blocked.buildings[hex.vertices[0]] = { owner: 1, kind: 'settlement' };
    blocked.shadeHex = hex.id;
    blocked.step = 'roll';
    resolveRoll(blocked, dice);
    expect(blocked.players[1].resources[res]).toBe(0);
  });

  it('pays nobody when the bank cannot cover several players', () => {
    const s = blankGame();
    const hex = producingHex(s);
    const res = TERRAIN_RESOURCE[hex.terrain]!;
    s.buildings[hex.vertices[0]] = { owner: 1, kind: 'city' };
    s.buildings[hex.vertices[3]] = { owner: 2, kind: 'city' };
    s.bank[res] = 3;
    s.step = 'roll';
    const n = hex.number!;
    resolveRoll(s, n <= 7 ? [1, n - 1] : [6, n - 6]);
    expect(s.players[1].resources[res]).toBe(0);
    expect(s.players[2].resources[res]).toBe(0);
    expect(s.bank[res]).toBe(3);
  });
});

describe('wild surge (7)', () => {
  it('makes players over the limit discard half', () => {
    let s = blankGame(['drowned', 'thorn', 'hollow']);
    s.players[1].resources = { ...emptyBag(), herbs: 9 };
    s.step = 'roll';
    resolveRoll(s, [3, 4]);
    expect(s.step).toBe('discard');
    expect(s.pendingDiscards).toEqual({ 1: 4 });
    expect(() =>
      applyAction(s, { type: 'discard', player: 1, resources: { ...emptyBag(), herbs: 3 } }),
    ).toThrow(RuleError);
    s = applyAction(s, { type: 'discard', player: 1, resources: { ...emptyBag(), herbs: 4 } });
    expect(s.step).toBe('moveShade');
  });
});

describe('scoring', () => {
  it('awards the Great Ley Line at 5 and an opponent tower can cut it', () => {
    let s = blankGame();
    // Walk a chain of 5 connected edges.
    const path: number[] = [];
    const verts: number[] = [];
    let v = s.board.hexes[9].vertices[0];
    verts.push(v);
    while (path.length < 5) {
      const e = s.board.vertices[v].edges.find((id) => !path.includes(id) && !s.board.edges[id].vertices.some((x) => x !== v && verts.includes(x)))!;
      path.push(e);
      v = s.board.edges[e].vertices.find((x) => x !== v)!;
      verts.push(v);
    }
    path.forEach((e) => (s.roads[e] = 0));
    s.buildings[verts[0]] = { owner: 0, kind: 'settlement' };
    expect(longestRoadLength(s, 0)).toBe(5);

    // Rebuild the last road via the reducer to trigger the award.
    s.roads[path[4]] = null;
    s.players[0].resources = { ...emptyBag(), wandwood: 1, runestone: 1 };
    s = applyAction(s, { type: 'buildRoad', edge: path[4] });
    expect(s.longestRoad.holder).toBe(0);

    // An opponent tower in the middle cuts the road into 2 + 3.
    s.buildings[verts[2]] = { owner: 1, kind: 'settlement' };
    s.players[0].resources = { ...emptyBag(), wandwood: 1, runestone: 1 };
    const extra = s.board.vertices[verts[5]].edges.find((e) => s.roads[e] === null);
    if (extra !== undefined) {
      s = applyAction(s, { type: 'buildRoad', edge: extra });
      expect(longestRoadLength(s, 0)).toBe(4);
      expect(s.longestRoad.holder).toBeNull();
    }
  });

  it('forbids playing a scroll on the turn it was bought', () => {
    let s = blankGame();
    s.devDeck.push('banish');
    s.players[0].resources = { ...emptyBag(), feathers: 1, herbs: 1, crystals: 1 };
    s = applyAction(s, { type: 'buyDevCard' });
    expect(() => applyAction(s, { type: 'playBanish' })).toThrow(/bought/);
  });
});

describe('coven powers', () => {
  it('Undertow: the Drowned Choir trades with the bank at 3:1', () => {
    const s = blankGame(['drowned', 'thorn', 'hollow']);
    expect(tradeRatio(s, 0, 'herbs')).toBe(3);
    expect(tradeRatio(s, 1, 'herbs')).toBe(4);
  });

  it('Pyre: the Ashen Circle steals from two players', () => {
    let s = blankGame(['ashen', 'drowned', 'thorn']);
    const hex = producingHex(s);
    s.buildings[hex.vertices[0]] = { owner: 1, kind: 'settlement' };
    s.buildings[hex.vertices[3]] = { owner: 2, kind: 'settlement' };
    s.players[1].resources = { ...emptyBag(), herbs: 2 };
    s.players[2].resources = { ...emptyBag(), crystals: 2 };
    s.step = 'moveShade';
    s.resumeStep = 'actions';
    s = applyAction(s, { type: 'moveShade', hex: hex.id });
    expect(bagTotal(s.players[0].resources)).toBe(2);
    expect(s.step).toBe('actions');
  });

  it('Omen: the Hollow Stars may reroll twice per game', () => {
    let s = blankGame(['hollow', 'drowned', 'thorn']);
    s.step = 'roll';
    s = applyAction(s, { type: 'rollDice' });
    expect(s.step).toBe('omen');
    s = applyAction(s, { type: 'resolveOmen', reroll: true });
    expect(s.players[0].omensLeft).toBe(1);
    expect(s.step).not.toBe('omen');
  });

  /**
   * The Thorn Covenant is player 1, with one tower. Player `roller` rolls a
   * number that tower does not touch, so the roll pays the Thorn player nothing.
   */
  function emptyRollForThorn(roller: number, rules?: Parameters<typeof createGame>[0]['rules']) {
    const s = createGame({ players: PLAYERS(['drowned', 'thorn', 'hollow']), seed: 42, rules: { pactDeal: 'coven', ...rules } });
    const hex = producingHex(s);
    s.buildings[hex.vertices[0]] = { owner: 1, kind: 'settlement' };
    const touched = s.board.vertices[hex.vertices[0]].hexes.map((x) => s.board.hexes[x].number);
    const n = s.board.hexes.find((h) => h.number !== null && !touched.includes(h.number))!.number!;
    s.turn = 1;
    s.currentPlayer = roller;
    s.step = 'roll';
    resolveRoll(s, n <= 7 ? [1, n - 1] : [6, n - 6]);
    return { s, res: TERRAIN_RESOURCE[hex.terrain] as Resource };
  }

  it('Overgrowth: the Thorn Covenant claims a resource after its own empty roll', () => {
    const { s: rolled, res } = emptyRollForThorn(1);
    expect(rolled.step).toBe('overgrowth');
    expect(rolled.pendingOvergrowth).toEqual([1]);
    const s = applyAction(rolled, { type: 'claimOvergrowth', player: 1, resource: res });
    expect(s.players[1].resources[res]).toBe(1);
    expect(s.step).toBe('actions');
  });

  it("Overgrowth: a rival's empty roll pays the Thorn Covenant nothing", () => {
    const { s } = emptyRollForThorn(0);
    expect(s.step).toBe('actions');
    expect(s.pendingOvergrowth).toEqual([]);
    expect(bagTotal(s.players[1].resources)).toBe(0);
  });

  it("Overgrowth: when the pact says 'any', a rival's empty roll pays out too", () => {
    const { s: rolled, res } = emptyRollForThorn(0, withPact('overgrowth', { overgrowth: 'any' }));
    expect(rolled.step).toBe('overgrowth');
    expect(rolled.pendingOvergrowth).toEqual([1]);
    const s = applyAction(rolled, { type: 'claimOvergrowth', player: 1, resource: res });
    expect(s.players[1].resources[res]).toBe(1);
    expect(s.step).toBe('actions');
  });
});

describe('the Cauldron', () => {
  /** Player 0 holds the given potion, in the actions step of turn 1. */
  function withPotion(potion: GameState['players'][number]['potions'][number], covens?: CovenId[]): GameState {
    const s = blankGame(covens);
    s.players[0].potions = [potion];
    return s;
  }

  it('brews from the recipe, up to two potions held', () => {
    let s = blankGame();
    s.players[0].resources = { ...emptyBag(), wandwood: 3, runestone: 3 };
    s = applyAction(s, { type: 'brewPotion', potion: 'graveSalt' });
    expect(s.players[0].resources).toEqual({ ...emptyBag(), wandwood: 2, runestone: 2 });
    expect(s.players[0].potions).toEqual(['graveSalt']);
    s = applyAction(s, { type: 'brewPotion', potion: 'graveSalt' });
    expect(() => applyAction(s, { type: 'brewPotion', potion: 'graveSalt' })).toThrow(/only 2/);
    expect(() => applyAction(blankGame(), { type: 'brewPotion', potion: 'hexbindingInk' })).toThrow(/Not enough/);

    const before = blankGame();
    before.step = 'roll';
    before.players[0].resources = { ...emptyBag(), wandwood: 1, runestone: 1 };
    expect(() => applyAction(before, { type: 'brewPotion', potion: 'graveSalt' })).toThrow(/after rolling/);
  });

  it('allows one potion per turn, drunk even on the turn it was brewed', () => {
    let s = blankGame();
    s.players[0].resources = { ...emptyBag(), wandwood: 2, runestone: 1, feathers: 1 };
    s = applyAction(s, { type: 'brewPotion', potion: 'ravensGall' });
    s = applyAction(s, { type: 'brewPotion', potion: 'graveSalt' });
    s = applyAction(s, { type: 'drinkPotion', potion: 'ravensGall' });
    expect(() => applyAction(s, { type: 'drinkPotion', potion: 'graveSalt' })).toThrow(/One potion per turn/);
  });

  it('Grave Salt moves the Shade without a theft, even for the Ashen Circle', () => {
    let s = withPotion('graveSalt', ['ashen', 'drowned', 'thorn']);
    const hex = producingHex(s);
    s.buildings[hex.vertices[0]] = { owner: 1, kind: 'settlement' };
    s.players[1].resources = { ...emptyBag(), herbs: 3 };
    s = applyAction(s, { type: 'drinkPotion', potion: 'graveSalt' });
    expect(s.step).toBe('moveShade');
    s = applyAction(s, { type: 'moveShade', hex: hex.id });
    expect(s.shadeHex).toBe(hex.id);
    expect(s.players[1].resources.herbs).toBe(3);
    expect(s.step).toBe('actions');
    expect(s.shadeQuiet).toBe(false);
  });

  it('Ashwater Ward stops the Shade, Pyre and Siphon until the drinker\'s next turn', () => {
    let s = withPotion('ashwaterWard', ['drowned', 'ashen', 'thorn']);
    s.players[0].resources = { ...emptyBag(), herbs: 4 };
    s = applyAction(s, { type: 'drinkPotion', potion: 'ashwaterWard' });
    expect(s.players[0].warded).toBe(true);

    // On the Ashen Circle's turn, the Shade lands on the warded player's tile.
    s = applyAction(s, { type: 'endTurn' });
    const hex = producingHex(s);
    s.buildings[hex.vertices[0]] = { owner: 0, kind: 'settlement' };
    s.step = 'moveShade';
    s.resumeStep = 'actions';
    s = applyAction(s, { type: 'moveShade', hex: hex.id });
    expect(s.players[0].resources.herbs).toBe(4);

    // Siphon takes nothing from them either.
    s.players[1].devCards.push({ id: 99, type: 'siphon', boughtOnTurn: 0 });
    s = applyAction(s, { type: 'playSiphon', resource: 'herbs' });
    expect(s.players[0].resources.herbs).toBe(4);

    // The Ward ends when the drinker's own turn comes round again.
    s = applyAction(s, { type: 'endTurn' });
    s.step = 'actions';
    s = applyAction(s, { type: 'endTurn' });
    expect(s.currentPlayer).toBe(0);
    expect(s.players[0].warded).toBe(false);
  });

  it('Ashwater Ward does not spare its drinker from a Wild Surge discard', () => {
    const s = blankGame(['drowned', 'thorn', 'hollow']);
    s.players[1].resources = { ...emptyBag(), herbs: 10 };
    s.players[1].warded = true;
    s.step = 'roll';
    resolveRoll(s, [3, 4]);
    expect(s.pendingDiscards).toEqual({ 1: 5 });
  });

  it("Raven's Gall makes bank trades 2:1 for the rest of the turn", () => {
    let s = withPotion('ravensGall', ['thorn', 'drowned', 'hollow']);
    expect(tradeRatio(s, 0, 'herbs')).toBe(4);
    s = applyAction(s, { type: 'drinkPotion', potion: 'ravensGall' });
    expect(tradeRatio(s, 0, 'herbs')).toBe(2);
    expect(tradeRatio(s, 1, 'herbs')).toBe(3); // other players keep their own ratio
    s = applyAction(s, { type: 'endTurn' });
    expect(tradeRatio(s, 0, 'herbs')).toBe(4);
  });

  it('Hexbinding Ink takes the chosen card from a rival who is not warded', () => {
    let s = withPotion('hexbindingInk');
    s.players[1].resources = { ...emptyBag(), crystals: 1, herbs: 2 };
    s.players[2].resources = { ...emptyBag(), wandwood: 1 };
    s.players[2].warded = true;
    s = applyAction(s, { type: 'drinkPotion', potion: 'hexbindingInk' });
    expect(s.step).toBe('ink');
    expect(() => applyAction(s, { type: 'takeWithInk', victim: 2, resource: 'wandwood' })).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'takeWithInk', victim: 1, resource: 'feathers' })).toThrow(/none/);
    s = applyAction(s, { type: 'takeWithInk', victim: 1, resource: 'crystals' });
    expect(s.players[0].resources.crystals).toBe(1);
    expect(s.players[1].resources.crystals).toBe(0);
    expect(s.step).toBe('actions');
  });

  it('cannot drink Hexbinding Ink when no rival has a card to take', () => {
    const s = withPotion('hexbindingInk');
    expect(cannotDrink(s, 'hexbindingInk')).toMatch(/No rival/);
  });

  it('can be switched off', () => {
    const s = createGame({ players: PLAYERS(['ashen', 'drowned']), seed: 3, rules: { pactDeal: 'coven', potions: false } });
    s.step = 'actions';
    s.turn = 1;
    s.players[0].resources = { ...emptyBag(), wandwood: 1, runestone: 1 };
    expect(() => applyAction(s, { type: 'brewPotion', potion: 'graveSalt' })).toThrow(/not part/);
  });

  it('upgrades a save from before the Cauldron', () => {
    const old = blankGame() as unknown as Record<string, unknown>;
    const cfg = { ...(old.config as Record<string, unknown>) };
    delete cfg.potions;
    delete cfg.potionRecipes;
    old.config = cfg;
    delete old.potionsDrunkThisTurn;
    delete old.gallActive;
    delete old.shadeQuiet;
    for (const p of old.players as Record<string, unknown>[]) {
      delete p.potions;
      delete p.warded;
    }
    let s = upgradeState(old as unknown as GameState);
    expect(s.config.potions).toBe(true);
    s.players[0].resources = { ...emptyBag(), wandwood: 1, runestone: 1 };
    s = applyAction(s, { type: 'brewPotion', potion: 'graveSalt' });
    expect(s.players[0].potions).toEqual(['graveSalt']);
  });
});

describe('offers between players', () => {
  const offer = () => {
    const s = blankGame(['drowned', 'thorn', 'hollow']);
    s.players[0].resources = { ...emptyBag(), herbs: 2 };
    s.players[1].resources = { ...emptyBag(), feathers: 1 };
    return applyAction(s, { type: 'proposeTrade', give: { ...emptyBag(), herbs: 1 }, get: { ...emptyBag(), feathers: 1 } });
  };

  it('lets a refusal say that the player holds none of the cards, when that is true', () => {
    let s = offer();
    // Player 2 holds no Feathers and may say so; player 1 holds one and may not.
    expect(() => applyAction(s, { type: 'respondTrade', player: 1, accept: false, unable: true })).toThrow(RuleError);
    expect(() => applyAction(s, { type: 'respondTrade', player: 2, accept: true, unable: true })).toThrow(RuleError);
    s = applyAction(s, { type: 'respondTrade', player: 2, accept: false, unable: true });
    s = applyAction(s, { type: 'respondTrade', player: 1, accept: false });
    expect(s.tradeOffer!.responses).toEqual({ 1: 'declined', 2: 'unable' });
  });

  it('counts the offers of a turn that nobody took, and writes each offer into the log', () => {
    let s = offer();
    expect(s.offersUntaken).toBe(1);
    expect(s.log.at(-1)).toMatchObject({ kind: 'tradeProposed', player: 0, give: { herbs: 1 }, get: { feathers: 1 } });
    s = applyAction(s, { type: 'cancelTrade' });
    expect(s.offersUntaken).toBe(1);
    s = applyAction(s, { type: 'proposeTrade', give: { ...emptyBag(), herbs: 2 }, get: { ...emptyBag(), feathers: 1 } });
    expect(s.offersUntaken).toBe(2);
    // A sealed offer was taken, so it leaves the count.
    s = applyAction(s, { type: 'respondTrade', player: 1, accept: true });
    s = applyAction(s, { type: 'confirmTrade', with: 1 });
    expect(s.offersUntaken).toBe(1);
    s = applyAction(s, { type: 'endTurn' });
    expect(s.offersUntaken).toBe(0);
    expect(s.tradeOffer).toBeNull();
  });

  it('gives a save from before the count a count of none', () => {
    const old = structuredClone(blankGame()) as Partial<GameState>;
    delete old.offersUntaken;
    expect(upgradeState(old as GameState).offersUntaken).toBe(0);
  });
});

describe('the Encroaching Fog', () => {
  /** Gives a player towers and academies on otherwise empty corners. */
  function build(s: GameState, owner: number, towers: number, academies: number) {
    let v = s.buildings.findIndex((b) => b === null);
    for (let i = 0; i < towers + academies; i++) {
      while (s.buildings[v] !== null) v++;
      s.buildings[v] = { owner, kind: i < towers ? 'settlement' : 'city' };
    }
  }

  /** Rolls a 7 for the current player and settles the Shade quietly. */
  function rollSeven(s: GameState): GameState {
    s.step = 'roll';
    resolveRoll(s, [3, 4]);
    s.pendingDiscards = {};
    s.step = 'actions';
    return s;
  }

  it('marks the track on every rolled 7, and only then', () => {
    const s = blankGame();
    s.step = 'roll';
    resolveRoll(s, [2, 4]);
    expect(s.fogMarks).toBe(0);
    rollSeven(s);
    expect(s.fogMarks).toBe(1);
    expect(s.log.at(-1)).toMatchObject({ kind: 'fogRises', marks: 1, of: 12 });

    // A Banishing Charm moves the Shade without a roll, so the fog stays put.
    const b = blankGame();
    b.players[0].devCards.push({ id: 99, type: 'banish', boughtOnTurn: 0 });
    const after = applyAction(b, { type: 'playBanish' });
    expect(after.fogMarks).toBe(0);
  });

  it('plays out the round once it closes, then the highest score wins', () => {
    let s = blankGame(); // three players, player 0 goes first
    s.fogMarks = 11;
    build(s, 0, 2, 0);
    build(s, 1, 1, 2);
    build(s, 2, 3, 0);
    s = applyAction(s, { type: 'endTurn' }); // player 1's turn
    rollSeven(s);
    expect(s.fogMarks).toBe(12);
    expect(s.lastTurnOf).toBe(2);
    s = applyAction(s, { type: 'endTurn' });
    expect(s.step).toBe('roll'); // player 2 still gets a turn
    s.step = 'actions';
    s = applyAction(s, { type: 'endTurn' });
    expect(s.step).toBe('gameOver');
    expect(s.endReason).toBe('fog');
    expect(s.winners).toEqual([1]);
    expect(s.log.at(-1)).toMatchObject({ kind: 'fogEnd', winners: [1], points: 5 });
  });

  it('ends at once when the last player in the round rolls the closing 7', () => {
    let s = blankGame();
    s.fogMarks = 11;
    s.currentPlayer = 2;
    rollSeven(s);
    expect(s.lastTurnOf).toBe(2);
    s = applyAction(s, { type: 'endTurn' });
    expect(s.step).toBe('gameOver');
  });

  it('still lets a player win on points during the last round', () => {
    let s = blankGame();
    s.fogMarks = 12;
    s.lastTurnOf = 2;
    build(s, 0, 4, 3); // 10 points
    s.players[0].resources = { ...emptyBag(), feathers: 1, herbs: 1, crystals: 1 };
    s = applyAction(s, { type: 'buyDevCard' }); // any action ends a game won on points
    expect(s.endReason).toBe('points');
    expect(s.winners).toEqual([0]);
  });

  it('counts hidden Relics, breaks ties on Academies, and shares what is left', () => {
    let s = blankGame();
    s.lastTurnOf = 0;
    build(s, 0, 4, 0);
    build(s, 1, 0, 2);
    s.players[2].devCards.push({ id: 90, type: 'relic', boughtOnTurn: 0 }, { id: 91, type: 'relic', boughtOnTurn: 0 });
    build(s, 2, 2, 0);
    s = applyAction(s, { type: 'endTurn' });
    expect(s.winners).toEqual([1]); // all on 4; player 1 has the Academies

    let t = blankGame();
    t.lastTurnOf = 0;
    build(t, 0, 1, 1);
    build(t, 1, 1, 1);
    t = applyAction(t, { type: 'endTurn' });
    expect(t.winners).toEqual([0, 1]);
  });

  it('can be switched off', () => {
    const s = createGame({ players: PLAYERS(['ashen', 'drowned']), seed: 3, rules: { pactDeal: 'coven', fogClock: false } });
    s.step = 'roll';
    s.turn = 1;
    resolveRoll(s, [3, 4]);
    expect(s.fogMarks).toBe(0);
  });

  it('offers three game lengths', () => {
    const s = createGame({ players: PLAYERS(['ashen', 'drowned']), seed: 3, rules: { pactDeal: 'coven', ...GAME_LENGTHS.short } });
    expect(s.config.victoryPointsToWin).toBe(8);
    expect(s.config.fogTrack).toBe(9);
  });
});
