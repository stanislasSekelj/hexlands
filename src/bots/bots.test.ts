import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, GAME_LENGTHS, withPact, type RulesConfig } from '../engine/config';
import { hasAll } from '../engine/bag';
import { applyAction, applyChosenRoll, createGame } from '../engine/game';
import { actingPlayer, legalActions } from '../engine/legal';
import * as Q from '../engine/queries';
import { BOT_LEVELS, PACTS, type Action, type CovenId, type GameState, type PactId, type Resource, type ResourceBag } from '../engine/types';
import { chooseAction, EASY, evaluate, HARD, MEDIUM, PRESETS, type Preset, type Trace } from './index';

const COVENS: CovenId[] = ['drowned', 'ashen', 'thorn', 'hollow'];

/** A small seeded generator, so a failing game can be played again. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const newGame = (rules: Partial<RulesConfig>, seed: number, players = 4) =>
  // Each coven holds the pact it always had, unless the rules of a test say otherwise.
  createGame({ players: COVENS.slice(0, players).map((coven, i) => ({ name: `P${i}`, color: '#000', coven })), seed, rules: { pactDeal: 'coven', ...rules } });

/** Plays a whole game with one level of the bot in every seat. An illegal move throws in the reducer. */
function play(preset: Preset, rules: Partial<RulesConfig>, seed: number, players = 4): { end: GameState; used: Set<Action['type']> } {
  let s = newGame(rules, seed, players);
  const random = seeded(seed + 17);
  const used = new Set<Action['type']>();
  for (let n = 0; s.step !== 'gameOver'; n++) {
    if (n > 30000) throw new Error('The game did not end');
    const who = actingPlayer(s)!;
    const action = chooseAction(s, who, preset, random);
    used.add(action.type);
    s = applyAction(s, action);
  }
  return { end: s, used };
}

it('has a preset for every level a seat can be given', () => {
  expect(Object.keys(PRESETS).sort()).toEqual([...BOT_LEVELS].sort());
  for (const level of BOT_LEVELS) expect(PRESETS[level].name).toBe(level);
});

describe.each([EASY, MEDIUM, HARD])('the $name bot, under the rules as they are', (preset) => {
  it('plays whole games to the end with legal moves only', () => {
    const used = new Set<Action['type']>();
    for (const seed of [1, 2, 3]) {
      const game = play(preset, {}, seed);
      expect(game.end.winners.length).toBeGreaterThan(0);
      for (const type of game.used) used.add(type);
    }
    // It reaches for every part of the game the rules give it.
    for (const type of ['buildRoad', 'buildSettlement', 'buildCity', 'buyDevCard', 'playBanish', 'bankTrade', 'moveShade', 'steal', 'discard'] as const) {
      expect(used, type).toContain(type);
    }
  }, 60_000);

  it('plays with two and with three players', () => {
    expect(play(preset, {}, 5, 2).end.step).toBe('gameOver');
    expect(play(preset, {}, 6, 3).end.step).toBe('gameOver');
  });

  it('takes a win when one is on the table', () => {
    // Find a turn on which some move wins the game outright, and check the bot plays one.
    // Some games are won by a roll or a drawn Relic instead, so look through a few.
    let found = false;
    for (let seed = 11; seed < 20 && !found; seed++) {
      let s = newGame({ victoryPointsToWin: 4 }, seed);
      const random = seeded(3);
      for (let n = 0; s.step !== 'gameOver' && n < 5000 && !found; n++) {
        const who = actingPlayer(s)!;
        const winning = legalActions(s, who).filter((a) => {
          if (a.type === 'rollDice' || a.type === 'buyDevCard' || a.type === 'resolveOmen') return false; // chance decides those
          const next = applyAction(s, a);
          return next.step === 'gameOver' && next.winners.includes(who);
        });
        const action = chooseAction(s, who, preset, random);
        if (winning.length > 0) {
          found = true;
          expect(winning).toContainEqual(action);
        }
        s = applyAction(s, action);
      }
    }
    expect(found).toBe(true);
  });
});

/**
 * The Drowned Choir player at their first turn, after a roll that paid nobody,
 * holding `hand(spare)`. `spare` is a resource they have no harbor for, so
 * only the bank's ratio and Undertow set its price. The same position under
 * any rules: the setup is played by a fixed rule, not by the bot.
 */
function firstTurn(rules: Partial<RulesConfig>, hand: (spare: Resource) => Partial<ResourceBag>): { s: GameState; spare: Resource } {
  let s = newGame(rules, 7);
  while (s.step === 'setupSettlement' || s.step === 'setupRoad') s = applyAction(s, legalActions(s)[0]);
  expect(s.currentPlayer).toBe(0);
  expect(s.players[0].coven).toBe('drowned');
  s = applyChosenRoll(s, [1, 1]);
  expect(s.step).toBe('actions');

  const spare = (['wandwood', 'runestone', 'feathers'] as const).find(
    (r) => Q.tradeRatio({ ...s, config: { ...s.config, ...withPact('undertow', {}, s.config.pacts) } }, 0, r) === s.config.bankTradeRatio,
  )!;
  expect(spare).toBeDefined();
  const resources = { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, ...hand(spare) };
  const players = s.players.map((p) => (p.id === 0 ? { ...p, resources } : p));
  return { s: { ...s, players }, spare };
}

/** An Academy less one Mana Crystal, and two spare cards. */
const oneCrystalShort = (rules: Partial<RulesConfig>) => firstTurn(rules, (spare) => ({ herbs: 2, crystals: 2, [spare]: 2 }));

/** The moves a bot makes from `s` until it ends its turn or the game. */
function turnOf(s: GameState, preset: Preset, random: () => number): { moves: Action[]; end: GameState } {
  const me = s.currentPlayer;
  const moves: Action[] = [];
  while (s.step !== 'gameOver' && s.currentPlayer === me && moves.length < 40) {
    const action = chooseAction(s, actingPlayer(s)!, preset, random);
    moves.push(action);
    s = applyAction(s, action);
  }
  return { moves, end: s };
}

// The bot holds no rule of its own: it asks the engine what is legal, lets the
// reducer say what a move leads to, and reads costs and ratios from the config.
// So the same bot, unchanged, has to play any game the rules config describes.
describe.each([EASY, MEDIUM, HARD])('the $name bot, when the rules change', (preset) => {
  const variants: [string, Partial<RulesConfig>][] = [
    ['Undertow at 2:1', withPact('undertow', { bankRatio: 2 })],
    ['Undertow at 4:1', withPact('undertow', { bankRatio: 4 })],
    ['no pacts', { pactDeal: 'none' }],
    ['Pyre steals from three, no Omen rerolls', { pacts: { ...DEFAULT_RULES.pacts, pyre: { steals: 3 }, omen: { rerolls: 0 } } }],
    ['five Omen rerolls', withPact('omen', { rerolls: 5 })],
    ["Overgrowth on every player's roll", withPact('overgrowth', { overgrowth: 'any' })],
    ['pacts dealt at random', { pactDeal: 'random' }],
    ['pacts dealt from the ones with a price', { pactDeal: 'random', pactPool: ['blight', 'silence', 'kinship', 'wanderlust', 'crookedBones', 'hoard', 'spire'] }],
    ['no potions', { potions: false }],
    ['other potion recipes, three a turn', { potionRecipes: { graveSalt: { herbs: 1 }, ashwaterWard: { crystals: 2 }, ravensGall: { wandwood: 2, herbs: 1 }, hexbindingInk: { runestone: 1 } }, potionsPerTurn: 3, potionHoldLimit: 4, gallRatio: 1 }],
    ['no fog', { fogClock: false }],
    ['a short game', GAME_LENGTHS.short],
    ['a long game', GAME_LENGTHS.long],
    ['bank trades at 3:1 for everyone, discards above 5', { bankTradeRatio: 3, discardLimit: 5 }],
    ['bank trades at 6:1', { bankTradeRatio: 6, ...withPact('undertow', { bankRatio: 5 }) }],
    ['other costs', { costs: { road: { wandwood: 2 }, settlement: { runestone: 2, feathers: 1 }, city: { herbs: 3, crystals: 1, wandwood: 1 }, devCard: { runestone: 1, crystals: 1 } } }],
    ['a deck of Relics only', { devDeck: { banish: 0, leyWeaving: 0, conjuration: 0, siphon: 0, relic: 12 } }],
    ['a deck with no Relics, any scroll before the roll, two a turn', { devDeck: { banish: 6, leyWeaving: 6, conjuration: 6, siphon: 6, relic: 0 }, devCardsBeforeRoll: 'any', devCardsPerTurn: 2 }],
    ['an empty deck', { devDeck: { banish: 0, leyWeaving: 0, conjuration: 0, siphon: 0, relic: 0 } }],
    ['few pieces and a small bank', { pieces: { roads: 6, settlements: 3, cities: 2 }, bankPerResource: 8, victoryPointsToWin: 7 }],
    ['awards that are easy to take', { longestRoad: { minLength: 3, points: 3 }, largestArmy: { minBanishes: 1, points: 1 } }],
  ];

  it.each(variants)('plays a whole game with %s', (_name, rules) => {
    const { end } = play(preset, rules, 40);
    expect(end.step).toBe('gameOver');
    expect(end.winners.length).toBeGreaterThan(0);
  });

  // These turns are about what the rules allow the bot alone, so it makes no offer to the table on the way.
  const steady: Preset = { ...preset, temperature: 0, offers: 0 };

  it('trades at the new Undertow ratio, with no change to the bot', () => {
    // At 2:1 the two spare cards buy the missing crystal, and the bot sees it.
    const cheap = oneCrystalShort(withPact('undertow', { bankRatio: 2 }));
    const trade = chooseAction(cheap.s, 0, steady, seeded(1));
    expect(trade).toEqual({ type: 'bankTrade', give: cheap.spare, get: 'crystals' });
    const build = chooseAction(applyAction(cheap.s, trade), 0, steady, seeded(1));
    expect(build.type).toBe('buildCity');

    // At 3:1 the same hand cannot trade, and the bot does not try.
    const dear = oneCrystalShort(withPact('undertow', { bankRatio: 3 }));
    expect(dear.spare).toBe(cheap.spare);
    const other = chooseAction(dear.s, 0, steady, seeded(1));
    expect(other.type).not.toBe('bankTrade');
    expect(other.type).not.toBe('buildCity');
  });

  it('values the same hand by what the rules let it buy', () => {
    const cheap = oneCrystalShort(withPact('undertow', { bankRatio: 2 }));
    const dear = oneCrystalShort(withPact('undertow', { bankRatio: 3 }));
    expect(evaluate(cheap.s, 0, preset.weights)).toBeGreaterThan(evaluate(dear.s, 0, preset.weights));
  });

  it('builds at a new price, with no change to the bot', () => {
    // An Academy now costs exactly what the hand holds: the bot builds it at once.
    const inReach = oneCrystalShort({ costs: { ...DEFAULT_RULES.costs, city: { herbs: 2, crystals: 2 } } });
    expect(chooseAction(inReach.s, 0, steady, seeded(1)).type).toBe('buildCity');
  });
});

describe('a bot that plans its whole turn', () => {
  const quiet: Preset = { ...EASY, temperature: 0 };
  /** Medium planning with its own cards and the bank: no offer to the table first. */
  const alone: Preset = { ...MEDIUM, offers: 0 };
  // An Academy less two Mana Crystals, and six spare cards: two bank trades away at Undertow's 3:1.
  const twoTradesAway = (rules: Partial<RulesConfig>) => firstTurn({ potions: false, ...rules }, (spare) => ({ herbs: 2, crystals: 1, [spare]: 6 }));

  it('reaches a purchase that is two bank trades away', () => {
    const { s } = twoTradesAway({});
    const planned = turnOf(s, alone, seeded(1));
    expect(planned.moves.map((a) => a.type)).toEqual(['bankTrade', 'bankTrade', 'buildCity', 'endTurn']);

    // A bot that looks one trade ahead sees nothing to trade for.
    const unplanned = turnOf(s, quiet, seeded(1));
    expect(unplanned.moves.map((a) => a.type)).not.toContain('buildCity');
  });

  it('takes a win that is three moves away', () => {
    const { s } = twoTradesAway({ victoryPointsToWin: 3 });
    const { end } = turnOf(s, alone, seeded(1));
    expect(end.step).toBe('gameOver');
    expect(end.winners).toEqual([0]);
  });

  it('brews and drinks a potion when that is what makes a build possible', () => {
    // Four spare cards are one trade at 3:1. With Raven's Gall at 2:1 they are two, once a pair of other cards has paid for the potion.
    const recipe = { ...DEFAULT_RULES.potionRecipes, ravensGall: { herbs: 1 } };
    const { s } = firstTurn({ potionRecipes: recipe }, (spare) => ({ herbs: 3, crystals: 1, [spare]: 4 }));
    const { moves, end } = turnOf(s, alone, seeded(1));
    expect(moves.map((a) => a.type)).toEqual(['brewPotion', 'drinkPotion', 'bankTrade', 'bankTrade', 'buildCity', 'endTurn']);
    expect(end.buildings.filter((b) => b?.owner === 0 && b.kind === 'city')).toHaveLength(1);
  });

  it('judges a scroll by the average draw, not by the one card it imagines on top', () => {
    // The hand buys a scroll and nothing else. Whatever the bot decides, it decides the same however the hidden cards are dealt.
    const { s } = firstTurn({ potions: false }, () => DEFAULT_RULES.costs.devCard);
    const choices = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) choices.add(chooseAction(s, 0, alone, seeded(seed)).type);
    expect(choices.size).toBe(1);
  });

  it('accepts an offer of the card its Academy lacks, and keeps the cards it is saving', () => {
    // The next player holds a Mana Crystal and offers it for one of the bot's spare cards.
    const { s: mine, spare } = oneCrystalShort({});
    let s = applyChosenRoll(applyAction(mine, { type: 'endTurn' }), [1, 1]);
    const one = (r: Resource): ResourceBag => ({ wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, [r]: 1 });
    s = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, resources: mine.players[0].resources } : p.id === 1 ? { ...p, resources: { ...one('crystals'), [spare]: 1 } } : p)) };

    const helps = applyAction(s, { type: 'proposeTrade', give: one('crystals'), get: one(spare) });
    expect(chooseAction(helps, 0, MEDIUM, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: true });

    const hurts = applyAction(s, { type: 'proposeTrade', give: one(spare), get: one('crystals') });
    expect(chooseAction(hurts, 0, MEDIUM, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: false });
  });

  it('takes no offer from a player about to win, when it is set to guard against that', () => {
    // The same helpful offer, in a game to 4 points: the player who makes it has 2.
    const { s: mine, spare } = oneCrystalShort({ victoryPointsToWin: 4 });
    let s = applyChosenRoll(applyAction(mine, { type: 'endTurn' }), [1, 1]);
    const one = (r: Resource): ResourceBag => ({ wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, [r]: 1 });
    s = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, resources: mine.players[0].resources } : p.id === 1 ? { ...p, resources: { ...one('crystals'), [spare]: 1 } } : p)) };
    const offer = applyAction(s, { type: 'proposeTrade', give: one('crystals'), get: one(spare) });

    expect(chooseAction(offer, 0, MEDIUM, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: true });
    expect(chooseAction(offer, 0, { ...MEDIUM, tradeGuard: 1 }, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: true });
    expect(chooseAction(offer, 0, { ...MEDIUM, tradeGuard: 2 }, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: false });
  });

  it('reports how much it looked at', () => {
    const { s } = twoTradesAway({});
    const trace: Trace = { scored: 0, cut: false };
    chooseAction(s, 0, alone, seeded(1), trace);
    expect(trace.scored).toBeGreaterThan(2);
    expect(trace.scored).toBeLessThanOrEqual(MEDIUM.planBudget);
    expect(trace.cut).toBe(false);
  });
});

describe('the hard bot', () => {
  it('buys a scroll with cards Medium keeps for an Academy', () => {
    // The price of a scroll exactly, and two cards short of an Academy.
    const { s } = firstTurn({ potions: false }, () => ({ feathers: 1, herbs: 1, crystals: 2 }));
    expect(turnOf(s, { ...MEDIUM, offers: 0 }, seeded(1)).moves.map((a) => a.type)).toEqual(['endTurn']);
    expect(turnOf(s, { ...HARD, offers: 0 }, seeded(1)).moves.map((a) => a.type)).toEqual(['buyDevCard', 'endTurn']);
  });

  it('still builds what it can afford before anything else', () => {
    const { s } = firstTurn({ potions: false }, () => ({ feathers: 1, herbs: 2, crystals: 3, wandwood: 1 }));
    expect(turnOf(s, { ...HARD, offers: 0 }, seeded(1)).moves.map((a) => a.type)).toEqual(['buildCity', 'endTurn']);
  });

  it('takes no offer from a player two points from winning', () => {
    const { s: mine, spare } = oneCrystalShort({ victoryPointsToWin: 4 });
    let s = applyChosenRoll(applyAction(mine, { type: 'endTurn' }), [1, 1]);
    const one = (r: Resource): ResourceBag => ({ wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, [r]: 1 });
    s = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, resources: mine.players[0].resources } : p.id === 1 ? { ...p, resources: { ...one('crystals'), [spare]: 1 } } : p)) };
    const offer = applyAction(s, { type: 'proposeTrade', give: one('crystals'), get: one(spare) });
    expect(chooseAction(offer, 0, HARD, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: false });
  });

  it('takes an offer that brings an Academy a card nearer, and refuses the same swap the other way', () => {
    // Two Mana Crystals short of an Academy, with one card it has no use for.
    const { s: mine, spare } = firstTurn({}, (r) => ({ herbs: 2, crystals: 1, [r]: 1 }));
    let s = applyChosenRoll(applyAction(mine, { type: 'endTurn' }), [1, 1]);
    const one = (r: Resource): ResourceBag => ({ wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, [r]: 1 });
    s = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, resources: mine.players[0].resources } : p.id === 1 ? { ...p, resources: { ...one('crystals'), [spare]: 1 } } : p)) };

    const nearer = applyAction(s, { type: 'proposeTrade', give: one('crystals'), get: one(spare) });
    expect(chooseAction(nearer, 0, HARD, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: true });
    // Asking twice Medium's gain, as Hard first did, turned this down, and nearly every other offer with it.
    expect(chooseAction(nearer, 0, { ...HARD, tradeMargin: 0.2 }, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: false });

    const further = applyAction(s, { type: 'proposeTrade', give: one(spare), get: one('crystals') });
    expect(chooseAction(further, 0, HARD, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: false });
  });
});

describe('a bot that bargains', () => {
  const one = (r: Resource): ResourceBag => ({ wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, [r]: 1 });
  const none: ResourceBag = { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 };
  /** The bot, one Mana Crystal short of an Academy with two spare cards it cannot yet take to the bank. Player 1 holds `theirs`; the others nothing. */
  const short = (theirs: Partial<ResourceBag>, rules: Partial<RulesConfig> = {}) => {
    const { s, spare } = oneCrystalShort({ potions: false, ...rules });
    return { spare, s: { ...s, players: s.players.map((p) => (p.id === 0 ? p : { ...p, resources: p.id === 1 ? { ...none, ...theirs } : none })) } };
  };
  const answers = (s: GameState, said: Record<number, 'accept' | 'decline' | 'unable'>): GameState => {
    for (const [id, a] of Object.entries(said)) s = applyAction(s, { type: 'respondTrade', player: Number(id), accept: a === 'accept', ...(a === 'unable' ? { unable: true as const } : {}) });
    return s;
  };

  it('offers a spare card for the one its Academy lacks, takes it from the player who accepts, and builds', () => {
    const { s, spare } = short({ crystals: 1 });
    const offer = chooseAction(s, 0, MEDIUM, seeded(1));
    expect(offer).toEqual({ type: 'proposeTrade', give: one(spare), get: one('crystals') });

    const answered = answers(applyAction(s, offer), { 1: 'accept', 2: 'unable', 3: 'unable' });
    const seal = chooseAction(answered, 0, MEDIUM, seeded(1));
    expect(seal).toEqual({ type: 'confirmTrade', with: 1 });
    expect(chooseAction(applyAction(answered, seal), 0, MEDIUM, seeded(1)).type).toBe('buildCity');
  });

  it('makes no offer when no card would open a purchase', () => {
    // Two cards short of anything, and nothing a single card would buy.
    const { s } = firstTurn({ potions: false }, () => ({ herbs: 1 }));
    expect(chooseAction(s, 0, HARD, seeded(1)).type).not.toBe('proposeTrade');
  });

  it('says so when it holds none of the cards asked for', () => {
    const { s: mine } = short({});
    let s = applyChosenRoll(applyAction(mine, { type: 'endTurn' }), [1, 1]);
    s = { ...s, players: s.players.map((p) => (p.id === 1 ? { ...p, resources: one('herbs') } : p.id === 0 ? { ...p, resources: one('herbs') } : p)) };
    const offer = applyAction(s, { type: 'proposeTrade', give: one('herbs'), get: one('feathers') });
    for (const preset of [EASY, MEDIUM, HARD]) {
      const answer = chooseAction(offer, 0, preset, seeded(1));
      expect(answer).toEqual({ type: 'respondTrade', player: 0, accept: false, unable: true });
      expect(applyAction(offer, answer).tradeOffer!.responses[0]).toBe('unable');
    }
  });

  it('withdraws an offer nobody took, and at Medium makes no second one that turn', () => {
    const { s } = short({ crystals: 1 });
    const refused = answers(applyAction(s, chooseAction(s, 0, MEDIUM, seeded(1))), { 1: 'decline', 2: 'unable', 3: 'unable' });
    expect(chooseAction(refused, 0, MEDIUM, seeded(1))).toEqual({ type: 'cancelTrade' });
    const after = applyAction(refused, { type: 'cancelTrade' });
    expect(after.offersUntaken).toBe(1);
    expect(chooseAction(after, 0, MEDIUM, seeded(1)).type).not.toBe('proposeTrade');
  });

  it('at Hard gives two cards for the same one when a player who could have taken it said no', () => {
    const { s, spare } = short({ crystals: 1 });
    const refused = answers(applyAction(s, chooseAction(s, 0, HARD, seeded(1))), { 1: 'decline', 2: 'unable', 3: 'unable' });
    expect(chooseAction(refused, 0, HARD, seeded(1))).toEqual({ type: 'proposeTrade', give: { ...none, [spare]: 2 }, get: one('crystals') });
  });

  it('at Hard does not repeat an offer it has withdrawn', () => {
    // One spare card only, so there is nothing to add to a refused offer.
    const { s: lean, spare } = firstTurn({ potions: false }, (r) => ({ herbs: 2, crystals: 2, [r]: 1 }));
    let s: GameState = { ...lean, players: lean.players.map((p) => (p.id === 0 ? p : { ...p, resources: p.id === 1 ? one('crystals') : none })) };
    const offers: Action[] = [];
    for (let n = 0; n < 12 && s.currentPlayer === 0; n++) {
      const move = chooseAction(s, 0, HARD, seeded(1));
      s = applyAction(s, move);
      if (move.type === 'proposeTrade') {
        offers.push(move);
        s = answers(s, { 1: hasAll(s.players[1].resources, move.get) ? 'decline' : 'unable', 2: 'unable', 3: 'unable' });
      }
    }
    // The card its Academy lacks first, then another it could use, and after two refusals no more.
    expect(offers[0]).toEqual({ type: 'proposeTrade', give: one(spare), get: one('crystals') });
    expect(offers).toHaveLength(2);
    expect(offers[1]).not.toEqual(offers[0]);
    expect(s.currentPlayer).not.toBe(0);
  });

  it('at Hard asks no more for a card that nobody holds', () => {
    const { s } = short({ herbs: 1 });
    const refused = answers(applyAction(s, chooseAction(s, 0, HARD, seeded(1))), { 1: 'unable', 2: 'unable', 3: 'unable' });
    expect(chooseAction(refused, 0, HARD, seeded(1))).toEqual({ type: 'cancelTrade' });
  });

  it('makes no offer when nobody else holds a card', () => {
    const { s } = short({});
    expect(chooseAction(s, 0, HARD, seeded(1)).type).not.toBe('proposeTrade');
    expect(chooseAction(s, 0, MEDIUM, seeded(1)).type).not.toBe('proposeTrade');
  });

  it('seals no trade with a player two points from winning', () => {
    // In a game to four points every rival starts two points from winning.
    const { s } = short({ crystals: 1 }, { victoryPointsToWin: 4 });
    const open = applyAction(s, { type: 'proposeTrade', give: { ...none, herbs: 1 }, get: one('crystals') });
    const taken = answers(open, { 1: 'accept', 2: 'unable', 3: 'unable' });
    expect(chooseAction(taken, 0, HARD, seeded(1)).type).not.toBe('confirmTrade');
    // Medium has no such guard.
    expect(chooseAction(taken, 0, MEDIUM, seeded(1))).toEqual({ type: 'confirmTrade', with: 1 });
  });

  it('takes a card that lets it buy a scroll next turn, which its score of the hand alone rates at almost nothing', () => {
    const { s: mine, spare } = firstTurn({ potions: false }, (r) => ({ herbs: 1, crystals: 1, [r]: 1 }));
    let s = applyChosenRoll(applyAction(mine, { type: 'endTurn' }), [1, 1]);
    s = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, resources: mine.players[0].resources } : p.id === 1 ? { ...p, resources: one('feathers') } : p)) };
    const offer = applyAction(s, { type: 'proposeTrade', give: one('feathers'), get: one(spare) });
    expect(chooseAction(offer, 0, HARD, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: true });
    // Judged by the hand as it stands, as before, it turned this down.
    expect(chooseAction(offer, 0, { ...HARD, offerBudget: 0 }, seeded(1))).toEqual({ type: 'respondTrade', player: 0, accept: false });
  });

  it.each([MEDIUM, HARD])('trades with the other bots in a whole game ($name)', (preset) => {
    const { end, used } = play(preset, {}, 12);
    expect(end.step).toBe('gameOver');
    expect(used).toContain('proposeTrade');
    expect(used).toContain('confirmTrade');
  });
});

// A pact changes what the engine answers for one player. The bot asks the
// engine for everything it weighs, so it follows a pact it was never told about.
describe('a bot that holds a pact', () => {
  const withPactAt = (s: GameState, seat: number, pact: PactId | null): GameState => ({ ...s, players: s.players.map((p) => (p.id === seat ? { ...p, pact } : p)) });
  /** The first Towers and Ley Lines of a game between Hard bots in which only `seat` holds a pact. */
  const afterSetup = (seed: number, pact: PactId | null, seat: number): GameState => {
    let s = createGame({ seed, players: COVENS.map((coven, i) => ({ name: `P${i}`, color: '#000', coven, pact: i === seat ? pact : null })) });
    const random = seeded(seed + 17);
    while (s.turn === 0) s = applyAction(s, chooseAction(s, actingPlayer(s)!, HARD, random));
    return s;
  };
  /** The tiles with a number that `seat` has a building on. */
  const tilesOf = (s: GameState, seat: number) =>
    s.buildings.flatMap((b, v) => (b?.owner === seat ? s.board.vertices[v].hexes.map((h) => s.board.hexes[h]).filter((h) => h.number !== null) : []));

  it('settles on Herbs when Blight lets no trade bring them', () => {
    for (let seed = 1; seed <= 16; seed++) {
      const s = afterSetup(seed, 'blight', seed % 4);
      expect(tilesOf(s, seed % 4).some((h) => h.terrain === 'gardens'), `seed ${seed}`).toBe(true);
    }
  });

  it('settles away from the 6s and 8s that Crooked Bones pays nothing for', () => {
    const count = (pact: PactId | null, numbers: number[]) => {
      let n = 0;
      for (let seed = 1; seed <= 16; seed++) n += tilesOf(afterSetup(seed, pact, seed % 4), seed % 4).filter((h) => numbers.includes(h.number!)).length;
      return n;
    };
    // A 6 or 8 beside two tiles it wants is still a corner worth having, so a few remain.
    expect(count('crookedBones', [6, 8])).toBeLessThan(count(null, [6, 8]) / 4);
    // It takes the numbers nobody else wants, which pay it three cards.
    expect(count('crookedBones', [2, 3, 11, 12])).toBeGreaterThan(count(null, [2, 3, 11, 12]) * 1.4);
  });

  it('settles away from the Rune Quarries that pay Greenfinger nothing, and no further from the Gardens', () => {
    const count = (pact: PactId | null, terrain: string) => {
      let n = 0;
      for (let seed = 1; seed <= 16; seed++) n += tilesOf(afterSetup(seed, pact, seed % 4), seed % 4).filter((h) => h.terrain === terrain).length;
      return n;
    };
    expect(count('greenfinger', 'quarry')).toBeLessThan(count(null, 'quarry') / 4);
    expect(count('greenfinger', 'gardens')).toBeGreaterThanOrEqual(count(null, 'gardens'));
  });

  it('counts on the two points Fogsworn brings at the fog, and on the point more it needs before', () => {
    const s = afterSetup(3, null, 0);
    const sworn = withPactAt(s, 0, 'fogsworn');
    // Early on the fog is one ending in two: the pact is worth about a point.
    const early = evaluate(sworn, 0, HARD.weights) - evaluate(s, 0, HARD.weights);
    expect(early).toBeGreaterThan(0.5);
    expect(early).toBeLessThan(1.5);
    // A rival sees the same points on the holder's side of the table.
    expect(evaluate(sworn, 1, HARD.weights)).toBeLessThan(evaluate(s, 1, HARD.weights));
    // With the fog nearly closed they are all but certain.
    const late = { ...s, fogMarks: s.config.fogTrack - 1 };
    expect(evaluate(withPactAt(late, 0, 'fogsworn'), 0, HARD.weights) - evaluate(late, 0, HARD.weights)).toBeGreaterThan(early);
    expect(Q.pointsToWin(sworn, 0)).toBe(Q.pointsToWin(sworn, 1) + 1);
  });

  it('ends a turn it cannot use with an empty hand, and takes the card that turn would have needed', () => {
    const { s: base } = firstTurn({ potions: false, pactDeal: 'none' }, () => ({}));
    const s = withPactAt(base, 0, 'emptyPocket');
    expect(chooseAction(s, 0, HARD, seeded(1))).toEqual({ type: 'endTurn' });
    const ended = applyAction(s, { type: 'endTurn' });
    expect(ended.step).toBe('emptyHand');
    for (const preset of [EASY, MEDIUM, HARD]) {
      const take = chooseAction(ended, 0, preset, seeded(1));
      expect(take.type).toBe('fillEmptyHand');
      expect(applyAction(ended, take).currentPlayer).toBe(1);
    }
  });

  it('uses what its pact alone lets it do, over whole games', () => {
    const playWith = (pact: PactId, seed: number) => {
      let s = createGame({ seed, players: COVENS.map((coven, i) => ({ name: `P${i}`, color: '#000', coven, pact: i === 0 ? pact : null })) });
      const random = seeded(seed + 17);
      const made: Action[] = [];
      for (let n = 0; s.step !== 'gameOver'; n++) {
        if (n > 30000) throw new Error('The game did not end');
        const who = actingPlayer(s)!;
        const action = chooseAction(s, who, HARD, random);
        if (who === 0) made.push(action);
        s = applyAction(s, action);
      }
      return made;
    };
    const pocket = [31, 32, 33].flatMap((seed) => playWith('emptyPocket', seed));
    expect(pocket.some((a) => a.type === 'fillEmptyHand')).toBe(true);
    expect(pocket.some((a) => a.type === 'boil')).toBe(true);
    const still = [31, 32, 33].flatMap((seed) => playWith('stillroom', seed));
    expect(still.some((a) => a.type === 'brewPotion' && a.pay !== undefined)).toBe(true);
    // Every potion it brewed, it named one card for.
    expect(still.some((a) => a.type === 'brewPotion' && a.pay === undefined)).toBe(false);
  }, 120_000);

  it('does not mind the Shade on its tiles under Kinship', () => {
    const s = afterSetup(3, null, 0);
    const mine = tilesOf(s, 0).find((h) => h.vertices.every((v) => !s.buildings[v] || s.buildings[v]!.owner === 0))!;
    expect(mine).toBeDefined();
    const blocked = { ...s, shadeHex: mine.id };
    expect(evaluate(blocked, 0, HARD.weights)).toBeLessThan(evaluate(s, 0, HARD.weights));
    expect(evaluate(withPactAt(blocked, 0, 'kinship'), 0, HARD.weights)).toBe(evaluate(withPactAt(s, 0, 'kinship'), 0, HARD.weights));
  });

  it('holds nine cards without fear of a Wild Surge under Hoard', () => {
    const s = afterSetup(3, null, 0);
    const rich = { ...s, players: s.players.map((p) => (p.id === 0 ? { ...p, resources: { wandwood: 3, runestone: 2, feathers: 2, herbs: 1, crystals: 1 } } : p)) };
    expect(evaluate(withPactAt(rich, 0, 'hoard'), 0, HARD.weights)).toBeGreaterThan(evaluate(rich, 0, HARD.weights));
  });

  it('asks nobody for a card its pact forbids it, and nobody whose pact forbids them the trade', () => {
    const one = (r: Resource): ResourceBag => ({ wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0, [r]: 1 });
    // A Spell Scroll short of its Herbs, with cards to spare and nothing else one card away; player 1 holds the Herbs.
    const { s: base } = firstTurn({ potions: false, pactDeal: 'none' }, () => ({ feathers: 2, crystals: 2 }));
    const empty: ResourceBag = { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 };
    const s = { ...base, players: base.players.map((p) => (p.id === 0 ? p : { ...p, resources: p.id === 1 ? one('herbs') : empty })) };
    const offer = chooseAction(s, 0, HARD, seeded(1));
    expect(offer.type).toBe('proposeTrade');
    expect(offer.type === 'proposeTrade' && offer.get).toEqual(one('herbs'));
    // Blight: no trade can bring it Herbs, so it does not ask.
    expect(chooseAction(withPactAt(s, 0, 'blight'), 0, HARD, seeded(1)).type).not.toBe('proposeTrade');
    // Silence on the only rival with a card: there is nobody to ask.
    expect(chooseAction(withPactAt(s, 1, 'silence'), 0, HARD, seeded(1)).type).not.toBe('proposeTrade');
    // Silence on itself: it makes no offer at all.
    expect(chooseAction(withPactAt(s, 0, 'silence'), 0, HARD, seeded(1)).type).not.toBe('proposeTrade');
  });

  it.each([EASY, MEDIUM, HARD])('plays whole games in which every pact is dealt ($name)', (preset) => {
    const held = new Set<PactId | null>();
    for (const seed of [21, 22, 23, 24, 25, 26]) {
      const { end } = play(preset, { pactDeal: 'random', pactPool: [...PACTS] }, seed);
      expect(end.step).toBe('gameOver');
      for (const p of end.players) held.add(p.pact);
    }
    expect(held.size).toBeGreaterThan(8);
  }, 120_000);
});
