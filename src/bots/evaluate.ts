// What a position is worth to one player, in points: a hand-weighted sum.
//
// Nothing here states a rule. Costs, trade ratios, the points to win, the
// discard limit and the fog track are read from the state's rules config or
// asked of the engine's queries, so changing a rule changes the judgement
// without touching this file. That holds for pacts too: what a tile pays a
// player, what they pay for a purchase and what they may trade for are asked
// player by player. What is written here is taste: how much a dot of
// production, a card in hand or a rival's lead should count.

import * as Q from '../engine/queries';
import { TERRAIN_RESOURCE } from '../engine/board';
import type { PactRules } from '../engine/config';
import { RESOURCES, type Board, type GameState, type PlayerId, type ResourceBag } from '../engine/types';

/** The chances out of 36 of rolling each number. */
const DOTS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
/** What is left of a prize that is still `short` steps away, when each step keeps `decay` of it. */
const near = (short: number, decay: number) => (short <= 0 ? 1 : short > 8 ? 0 : decay ** short);
/** A position that wins the game outweighs everything else. */
export const WIN = 1000;

export interface Weights {
  /** One dot of production (a 1-in-36 chance of a card each roll), early in the game. */
  production: number;
  /** Dots of one resource above this count are worth only what trading them away brings. */
  productionCap: number;
  /** Each different resource produced. */
  variety: number;
  /** A harbor on a corner, in dots. */
  harbor: number;
  /** The best corner the player could still claim, as a share of what a Tower there would be worth. */
  expansion: number;
  /** How much of that survives each Ley Line still needed to reach the corner. */
  expansionDecay: number;
  /** The hand's progress toward purchases, as a share of what they would be worth. */
  hand: number;
  /** How much of a purchase's worth the hand keeps for each card it is still short of it. */
  handDecay: number;
  /** How much the second, third and fourth nearest purchases count beside the nearest. */
  handRanks: number[];
  /** One card in hand, whatever it is for. */
  card: number;
  /** One card that a Wild Surge would take, should a 7 come before the next turn. */
  cardAtRisk: number;
  /** An unplayed scroll that is not a Relic. */
  scroll: number;
  /** A brewed potion. */
  potion: number;
  /** Being warded, per card in hand. */
  ward: number;
  /** The chase for an award, as a share of its points, when it is there for the taking. */
  awardChase: number;
  /** How much of that is kept for each Ley Line or Banishing Charm still needed. */
  awardDecay: number;
  /** A rival's production, against one's own. */
  rivalProduction: number;
  /** A card in a rival's hand. */
  rivalCard: number;
  /** A point on the leading rival's score. */
  rivalPoints: number;
  /** How much more a rival counts for each point they are ahead of the table's average. */
  leaderFocus: number;
  /** How much more a dot of production counts when it is of a resource no trade can bring the player (a pact such as Blight). */
  locked: number;
  /** What producing none of such a resource costs, in points, early in the game. */
  barren: number;
  /** How many cards short a purchase counts for each card of such a resource it lacks: only the dice can bring it. */
  lockedShort: number;
  /** What the scrolls still to buy are worth, early in the game, to a player whose pact closes them at their first potion (Stillroom). */
  scrollsOpen: number;
}

interface BoardInfo {
  /** Per tile: its dots, and the index of its resource in RESOURCES (-1 for none). */
  hexDots: number[];
  hexRes: number[];
  /** Per resource: how much a dot of it is worth, about 1 on average. */
  weight: number[];
  /** What each tile pays the holder of each pact (see Pay); a player without one is the empty rules. */
  pay: WeakMap<PactRules, Pay>;
}

/**
 * What the board pays one player. A pact can change how many cards a number
 * pays, so this is worked out for the rules of the pact they hold.
 */
interface Pay {
  /** Per tile: its dots times the cards it pays a Tower, and an Academy. */
  tower: number[];
  academy: number[];
  /** Per corner: what a Tower there brings, in dots weighted by resource. */
  corner: number[];
  /** Per corner: what turning that Tower into an Academy adds. */
  upgrade: number[];
}

const boards = new WeakMap<Board, BoardInfo>();

/** Facts about the board that never change during a game, worked out once. */
function boardInfo(s: GameState): BoardInfo {
  const known = boards.get(s.board);
  if (known) return known;

  const hexDots = s.board.hexes.map((h) => (h.number === null ? 0 : DOTS[h.number]));
  const hexRes = s.board.hexes.map((h) => {
    const r = TERRAIN_RESOURCE[h.terrain];
    return r ? RESOURCES.indexOf(r) : -1;
  });

  // A resource is worth more when purchases ask for a lot of it and the board yields little.
  const supply = RESOURCES.map(() => 0);
  hexRes.forEach((r, h) => {
    if (r >= 0) supply[r] += hexDots[h];
  });
  const costs = s.config.costs;
  const demand = RESOURCES.map((r) => (costs.city[r] ?? 0) + (costs.settlement[r] ?? 0) + ((costs.road[r] ?? 0) + (costs.devCard[r] ?? 0)) / 2);
  const raw = RESOURCES.map((_, i) => Math.sqrt((demand[i] + 0.5) / Math.max(1, supply[i])));
  const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
  const weight = raw.map((x) => x / mean);

  const info = { hexDots, hexRes, weight, pay: new WeakMap<PactRules, Pay>() };
  boards.set(s.board, info);
  return info;
}

/** What the board pays the holder of `pact`, worked out once for each pact in a game. */
function payUnder(s: GameState, info: BoardInfo, pact: PactRules): Pay {
  const known = info.pay.get(pact);
  if (known) return known;
  const per = (kind: 'settlement' | 'city') =>
    s.board.hexes.map((h, i) => (h.number === null || info.hexRes[i] < 0 ? 0 : info.hexDots[i] * Q.cardsPaidUnder(pact, h.number, kind, RESOURCES[info.hexRes[i]])));
  const tower = per('settlement');
  const academy = per('city');
  const weighted = (dots: (h: number) => number) =>
    s.board.vertices.map((v) => {
      let q = 0;
      for (const h of v.hexes) if (info.hexRes[h] >= 0) q += dots(h) * info.weight[info.hexRes[h]];
      return q;
    });
  const pay = { tower, academy, corner: weighted((h) => tower[h]), upgrade: weighted((h) => academy[h] - tower[h]) };
  info.pay.set(pact, pay);
  return pay;
}

/** How many more Ley Lines the player needs before they could build on each corner; 9 for out of reach. */
function roadsToReach(s: GameState, me: PlayerId): number[] {
  const far = 9;
  const dist = s.board.vertices.map(() => far);
  let frontier: number[] = [];
  s.board.vertices.forEach((v) => {
    const b = s.buildings[v.id];
    const mine = b ? b.owner === me : v.edges.some((e) => s.roads[e] === me);
    if (mine) {
      dist[v.id] = 0;
      frontier.push(v.id);
    }
  });
  for (let d = 1; d <= 3 && frontier.length > 0; d++) {
    const next: number[] = [];
    for (const a of frontier) {
      for (const e of s.board.vertices[a].edges) {
        if (s.roads[e] !== null) continue;
        const [x, y] = s.board.edges[e].vertices;
        const b = x === a ? y : x;
        if (dist[b] !== far) continue;
        dist[b] = d;
        // A rival's building ends the line there.
        if (!s.buildings[b]) next.push(b);
      }
    }
    frontier = next;
  }
  return dist;
}

/**
 * Cards still missing for a purchase once every spare card has been traded at
 * the bank. A resource the player's pact lets no trade bring (`locked`) can
 * only come from the dice, so each card of it that is missing counts for more.
 */
function cardsShort(hand: ResourceBag, cost: Partial<ResourceBag>, ratios: number[], locked: boolean[], lockedShort: number): number {
  let need = 0;
  let stuck = 0;
  let trades = 0;
  RESOURCES.forEach((r, i) => {
    const c = cost[r] ?? 0;
    if (hand[r] >= c) trades += Math.floor((hand[r] - c) / ratios[i]);
    else if (locked[i]) stuck += c - hand[r];
    else need += c - hand[r];
  });
  return Math.max(0, need - trades) + lockedShort * stuck;
}

export function evaluate(s: GameState, me: PlayerId, w: Weights): number {
  if (s.step === 'gameOver') return s.winners.includes(me) ? WIN / s.winners.length : -WIN;

  const info = boardInfo(s);
  const config = s.config;
  const players = s.players;
  const self = players[me];
  const pacts = players.map((p) => Q.pactRules(s, p.id));
  const pay = pacts.map((pact) => payUnder(s, info, pact));
  const mine = pay[me];
  /** What a corner is worth to build on: what its tiles would pay this player, and its harbor. */
  const quality = (v: number) => mine.corner[v] + (s.board.vertices[v].harbor === null ? 0 : w.harbor);

  // ── Points, and how much of the game is left ───────────────────────────────
  const fog = config.fogClock ? s.fogMarks / config.fogTrack : 0;
  // What a pact adds when the fog ends the game counts for the chance that it will: about one game in two, and surer as the track fills.
  const fogShare = config.fogClock ? 0.5 + 0.5 * fog : 0;
  /** How near the nearest player is to winning on points, each measured against what their own pact asks of them. */
  let lead = 0;
  const points = players.map((p) => {
    const shown = Q.victoryPoints(s, p.id, p.id === me);
    lead = Math.max(lead, shown / Q.pointsToWin(s, p.id));
    const atFog = pacts[p.id].fogPoints;
    return atFog ? shown + atFog * fogShare : shown;
  });
  const future = Math.max(0.2, 1 - Math.max(lead, fog));
  const dot = w.production * future;

  // ── Production ─────────────────────────────────────────────────────────────
  const made = players.map(() => RESOURCES.map(() => 0));
  let bestUpgrade = -1;
  s.buildings.forEach((b, v) => {
    if (!b) return;
    const paid = b.kind === 'city' ? pay[b.owner].academy : pay[b.owner].tower;
    const shadeProof = pacts[b.owner].shadeProof;
    for (const h of s.board.vertices[v].hexes) {
      const r = info.hexRes[h];
      if (r >= 0 && (h !== s.shadeHex || shadeProof)) made[b.owner][r] += paid[h];
    }
    if (b.owner === me && b.kind === 'settlement' && mine.upgrade[v] > bestUpgrade) bestUpgrade = mine.upgrade[v];
  });

  const ratios = RESOURCES.map((r) => Q.tradeRatio(s, me, r));
  /** Resources no trade can bring this player: what they need of them, they must produce. */
  const locked = RESOURCES.map((r) => !Q.mayTradeFor(s, me, r));
  let value = points[me];
  let kinds = 0;
  made[me].forEach((dots, r) => {
    if (dots > 0) kinds++;
    else if (locked[r]) value -= w.barren * future;
    // Past the cap a resource is mostly trade goods, so a better ratio keeps more of its worth.
    const over = Math.max(0, dots - w.productionCap);
    value += dot * info.weight[r] * (locked[r] ? w.locked : 1) * (dots - over + over * Math.min(1, 1.6 / ratios[r]));
  });
  value += w.variety * future * kinds;

  // ── Rivals ─────────────────────────────────────────────────────────────────
  const average = points.reduce((a, b) => a + b, 0) / points.length;
  let topRival = 0;
  for (const p of players) {
    if (p.id === me) continue;
    const focus = Math.min(2, Math.max(0.5, 1 + w.leaderFocus * (points[p.id] - average)));
    let theirs = 0;
    made[p.id].forEach((dots, r) => (theirs += dots * info.weight[r]));
    value -= focus * (w.rivalProduction * dot * theirs + w.rivalCard * Q.handSize(s, p.id));
    if (points[p.id] > topRival) topRival = points[p.id];
  }
  value -= w.rivalPoints * topRival;

  // ── Room to grow ───────────────────────────────────────────────────────────
  const pieces = self.piecesLeft;
  let bestSpot = -1; // the best corner to build on now
  let bestReach = 0; // the best corner within reach, discounted by its distance
  let reachDistance = 0;
  if (pieces.settlements > 0) {
    const dist = roadsToReach(s, me);
    for (let v = 0; v < dist.length; v++) {
      const d = dist[v];
      if (d > 3 || !Q.satisfiesDistanceRule(s, v)) continue;
      if (d === 0 && s.turn > 0 && !Q.isLegalSettlement(s, me, v)) continue;
      const worth = (1 + dot * quality(v)) * w.expansionDecay ** d;
      if (worth > bestReach) {
        bestReach = worth;
        reachDistance = d;
      }
      if (d === 0 && quality(v) > bestSpot) bestSpot = quality(v);
    }
    value += w.expansion * bestReach;
  }

  // ── The hand: how close it is to something worth buying ────────────────────
  const hand = self.resources;
  const goals: number[] = [];
  const close = (item: 'road' | 'settlement' | 'city' | 'devCard') => near(cardsShort(hand, Q.costOf(s, me, item), ratios, locked, w.lockedShort), w.handDecay);
  if (pieces.cities > 0 && bestUpgrade >= 0) goals.push((1 + dot * bestUpgrade) * close('city'));
  if (bestSpot >= 0) goals.push((1 + dot * bestSpot) * close('settlement'));
  if (pieces.roads > 0 && reachDistance > 0) {
    // A Ley Line is worth the step it takes toward the best corner.
    const step = w.expansion * bestReach * (1 / w.expansionDecay - 1);
    goals.push(step * close('road'));
  }
  if (s.devDeck.length > 0 && Q.mayBuyScrolls(s, me)) {
    const deck = Object.values(config.devDeck).reduce((a, b) => a + b, 0);
    const relics = deck > 0 ? config.devDeck.relic / deck : 0;
    goals.push((relics + (1 - relics) * w.scroll) * close('devCard'));
  }
  goals.sort((a, b) => b - a);
  goals.forEach((g, i) => (value += w.hand * g * (i === 0 ? 1 : (w.handRanks[i - 1] ?? 0))));

  let cards = 0;
  RESOURCES.forEach((r, i) => {
    cards += hand[r];
    value += w.card * info.weight[i] * hand[r];
  });
  if (cards > Q.discardLimit(s, me)) {
    // A 7 before this player's next turn costs half the hand.
    const seven = 1 - (30 / 36) ** players.length;
    value -= w.cardAtRisk * seven * Math.floor(cards / 2);
  }
  if (self.warded) value += w.ward * cards;

  // ── Things held, and awards within reach ───────────────────────────────────
  for (const c of self.devCards) if (c.type !== 'relic') value += w.scroll;
  value += w.potion * self.potions.length;
  // A pact that closes the scrolls at the first potion: until then, the scrolls still to buy are worth something.
  if (pacts[me].potionsEndScrolls && !self.hasBrewed && s.devDeck.length > 0) value += w.scrollsOpen * future;

  if (s.longestRoad.holder !== me) {
    const lengths = s.longestRoad.lengths;
    let rival = 0;
    lengths.forEach((n, p) => {
      if (p !== me && n > rival) rival = n;
    });
    const short = Math.max(config.longestRoad.minLength, rival + 1) - lengths[me];
    value += w.awardChase * Q.awardPoints(s, me, 'longestRoad') * near(short, w.awardDecay);
  }
  if (s.largestArmy !== me) {
    const holder = s.largestArmy === null ? 0 : players[s.largestArmy].banishesCast + 1;
    const short = Math.max(config.largestArmy.minBanishes, holder) - self.banishesCast;
    value += w.awardChase * Q.awardPoints(s, me, 'largestArmy') * near(short, w.awardDecay);
  }

  return value;
}
