// The two baseline players, and the small pieces every script needs to seat
// bots at a table. Real bots are measured against these (see docs/BOT_DESIGN.md).

import * as Q from '../../src/engine/queries';
import { RESOURCES, type Action, type GameState, type PlayerId, type ResourceBag } from '../../src/engine/types';

export type Rng = () => number;

/**
 * A bot decides for `me`, the player who must act now (see `actingPlayer` in the engine). That is
 * usually the current player, but a discard, an Overgrowth claim or an answer
 * to a trade offer can belong to someone else. `rnd` is randomness of the
 * bot's own, so it never touches the game's.
 */
export type Bot = (s: GameState, me: PlayerId, rnd: Rng) => Action;

export const COVENS = ['ashen', 'drowned', 'thorn', 'hollow'] as const;

/** The chances out of 36 of rolling each number. */
export const DOTS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

export function makeRng(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T>(rnd: Rng, xs: T[]): T => xs[Math.floor(rnd() * xs.length)];

/** The dots of the tiles around a corner. */
export function dots(s: GameState, v: number): number {
  let n = 0;
  for (const h of s.board.vertices[v].hexes) {
    const num = s.board.hexes[h].number;
    if (num !== null) n += DOTS[num];
  }
  return n;
}

const bestByDots = (s: GameState, vs: number[]) => vs.reduce((a, b) => (dots(s, b) > dots(s, a) ? b : a));

/** Discards from the most plentiful resource first. */
function discardBag(s: GameState, p: PlayerId, owed: number): ResourceBag {
  const have = { ...s.players[p].resources };
  const out: ResourceBag = { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 };
  for (let i = 0; i < owed; i++) {
    const r = RESOURCES.reduce((a, b) => (have[b] > have[a] ? b : a));
    have[r]--;
    out[r]++;
  }
  return out;
}

/** Everything outside the roll and the action phase, played the same way by both baselines. */
function forcedAction(s: GameState, me: PlayerId, rnd: Rng, bestNumbers: boolean): Action | null {
  if (s.tradeOffer?.responses[me] === 'pending') return { type: 'respondTrade', player: me, accept: false };
  switch (s.step) {
    case 'setupSettlement': {
      const vs = Q.legalSetupSettlements(s);
      return { type: 'placeSetupSettlement', vertex: bestNumbers ? bestByDots(s, vs) : pick(rnd, vs) };
    }
    case 'setupRoad':
      return { type: 'placeSetupRoad', edge: pick(rnd, Q.legalSetupRoads(s)) };
    case 'omen':
      return { type: 'resolveOmen', reroll: false };
    case 'overgrowth':
      return { type: 'claimOvergrowth', player: me, resource: pick(rnd, Q.overgrowthOptions(s, me)) };
    case 'discard':
      return { type: 'discard', player: me, resources: discardBag(s, me, s.pendingDiscards[me]) };
    case 'moveShade': {
      const hexes = Q.legalShadeHexes(s);
      const notMine = hexes.filter((h) => !s.board.hexes[h].vertices.some((v) => s.buildings[v]?.owner === me));
      return { type: 'moveShade', hex: pick(rnd, notMine.length ? notMine : hexes) };
    }
    case 'steal':
      return { type: 'steal', victim: pick(rnd, s.stealCandidates) };
    case 'freeRoads':
      return { type: 'buildRoad', edge: pick(rnd, Q.legalRoads(s, me)) };
    case 'ink': {
      const victim = pick(rnd, Q.inkTargets(s));
      const held = RESOURCES.filter((r) => s.players[victim].resources[r] > 0);
      return { type: 'takeWithInk', victim, resource: pick(rnd, held) };
    }
    default:
      return null;
  }
}

function bankTrades(s: GameState, me: PlayerId): Action[] {
  const hand = s.players[me].resources;
  const out: Action[] = [];
  for (const give of RESOURCES) {
    if (hand[give] < Q.tradeRatio(s, me, give)) continue;
    for (const get of RESOURCES) if (get !== give && s.bank[get] > 0) out.push({ type: 'bankTrade', give, get });
  }
  return out;
}

/** Picks uniformly among the legal moves of the action phase. No trades with players, no potions. */
export const randomMoves: Bot = (s, me, rnd) => {
  const forced = forcedAction(s, me, rnd, false);
  if (forced) return forced;
  if (s.step === 'roll') return { type: 'rollDice' };
  const acts: Action[] = [{ type: 'endTurn' }];
  if (Q.canAfford(s, me, 'city')) for (const v of Q.legalCities(s, me)) acts.push({ type: 'buildCity', vertex: v });
  if (Q.canAfford(s, me, 'settlement')) for (const v of Q.legalSettlements(s, me)) acts.push({ type: 'buildSettlement', vertex: v });
  if (Q.canAfford(s, me, 'road')) for (const e of Q.legalRoads(s, me)) acts.push({ type: 'buildRoad', edge: e });
  if (Q.canBuyScroll(s, me)) acts.push({ type: 'buyDevCard' });
  acts.push(...bankTrades(s, me));
  if (Q.canPlayDev(s, 'banish')) acts.push({ type: 'playBanish' });
  return pick(rnd, acts);
};

/**
 * The no-plan builder. It opens on the corners with the best numbers, then
 * each turn builds an Academy if it can, else a Tower, else a Ley Line when it
 * has nowhere to put a Tower, else buys a scroll, trading with the bank toward
 * the next build. It never looks ahead and never scores a position.
 */
export const noPlanBuilder: Bot = (s, me, rnd) => {
  const forced = forcedAction(s, me, rnd, true);
  if (forced) return forced;
  if (s.step === 'roll') return { type: 'rollDice' };
  const hand = s.players[me];

  const cities = Q.legalCities(s, me);
  const spots = Q.legalSettlements(s, me);
  const roads = Q.legalRoads(s, me);
  if (cities.length && Q.canAfford(s, me, 'city')) return { type: 'buildCity', vertex: bestByDots(s, cities) };
  if (spots.length && Q.canAfford(s, me, 'settlement')) return { type: 'buildSettlement', vertex: bestByDots(s, spots) };
  if (Q.canPlayDev(s, 'banish')) return { type: 'playBanish' };
  const wantRoad = spots.length === 0 && roads.length > 0 && hand.piecesLeft.settlements > 0;
  if (wantRoad && Q.canAfford(s, me, 'road')) return { type: 'buildRoad', edge: pick(rnd, roads) };

  // Trade toward the next build with whatever is surplus to it.
  const costs = s.config.costs;
  const goal = cities.length ? costs.city : spots.length ? costs.settlement : wantRoad ? costs.road : costs.devCard;
  const need = RESOURCES.filter((r) => (goal[r] ?? 0) > hand.resources[r] && s.bank[r] > 0);
  if (need.length) {
    for (const give of RESOURCES) {
      const spare = hand.resources[give] - (goal[give] ?? 0);
      if (spare >= Q.tradeRatio(s, me, give)) return { type: 'bankTrade', give, get: need[0] };
    }
  }
  if (!cities.length && !spots.length && Q.canBuyScroll(s, me)) return { type: 'buyDevCard' };
  return { type: 'endTurn' };
};
