// Watches one game and records, for every seat, what the player there did:
// where its cards came from and went, how it used its turns, how it moved the
// Shade, and how it ended up. The report is built from these records.

import { TERRAIN_RESOURCE } from '../../src/engine/board';
import * as Q from '../../src/engine/queries';
import {
  RESOURCES,
  type Action,
  type CovenId,
  type GameEvent,
  type GameState,
  type HexId,
  type PactId,
  type PlayerId,
  type PotionId,
  type Resource,
  type ResourceBag,
} from '../../src/engine/types';
import { DOTS, dots } from '../lib/players';

/** Own-turn counts at which points and production are sampled. */
export const CHECKPOINTS: readonly number[] = [5, 10, 15];

// `boil` is on both lists: a card put in to boil is spent, and the card it became, if it became one, is gained.
export const SOURCES = ['production', 'setup', 'overgrowth', 'emptyHand', 'shade', 'ink', 'siphon', 'conjuration', 'bank', 'trade', 'boil'] as const;
export const SINKS = ['leyLines', 'towers', 'academies', 'scrolls', 'potions', 'bank', 'trade', 'discards', 'stolen', 'boil'] as const;
export type Source = (typeof SOURCES)[number];
export type Sink = (typeof SINKS)[number];

/** One seat's record of one game. Counts are for that game unless marked as a sum. */
export interface SeatGame {
  seat: PlayerId;
  coven: CovenId;
  /** The pact the seat held; null in a game without pacts. */
  pact: PactId | null;

  // How it ended.
  win: number; // 1, or a share of a tied fog ending
  points: number; // hidden Relics included
  rank: number; // 1 = most points
  endedByFog: boolean;
  gameTurns: number;
  pointsFrom: { towers: number; academies: number; greatLeyLine: number; archmage: number; relics: number };

  // Turns.
  ownTurns: number;
  activeTurns: number; // turns with a build, a scroll bought or a potion brewed
  fatTurns: number; // turns ended holding more than the discard limit
  handAtTurnEnd: number; // sum over own turns
  discardTimes: number;
  missedAcademy: number; // turns ended with an Academy both legal and affordable
  missedTower: number;
  missedWin: number; // ...when that build would have reached the target

  // Pieces built after setup.
  leyLines: number;
  freeLeyLines: number;
  towers: number;
  academies: number;

  // Cards.
  gained: Record<Source, number>;
  spent: Record<Sink, number>;
  leftover: ResourceBag;
  bankTrades: number;

  // The Shade.
  shadeMoves: number;
  shadeOnLeader: number; // landed on a tile of the rival with the most visible points
  shadeOnNoRival: number;
  shadeOnSelf: number;
  shadeBlock: number; // sum over rated moves of: rival production blocked / the most any tile offered
  shadeRated: number;

  // Tools.
  scrollsBought: number;
  scrollsCast: number;
  scrollsUncast: number; // castable scrolls still in hand at the end
  potionsBrewed: number;
  potionsDrunk: number;
  drunk: Record<PotionId, number>; // potions drunk, by kind
  tradesOffered: number;
  tradesSealed: number;
  omens: number;

  // The opening.
  openingShare: number; // sum over setup picks of: dots taken / dots of the best legal corner
  openingPicks: number;
  resourcesCovered: number; // distinct resources touched after setup
  openingDots: number; // production of the two starting Towers, in dots

  // Tempo, at each checkpoint; null when the game ended first.
  pointsAt: (number | null)[];
  dotsAt: (number | null)[];

  // Speed.
  decisions: number;
  decisionMs: number;
  slowestMs: number;
}

const total = (bag: Partial<ResourceBag>): number => {
  let n = 0;
  for (const r of RESOURCES) n += bag[r] ?? 0;
  return n;
};

/** Expected cards per 36 rolls from a player's buildings, ignoring the Shade. */
export function production(s: GameState, p: PlayerId): number {
  let n = 0;
  s.buildings.forEach((b, v) => {
    if (b?.owner === p) n += dots(s, v) * (b.kind === 'city' ? 2 : 1);
  });
  return n;
}

/** What the Shade on this tile costs the mover's rivals, in dots. */
function blockValue(s: GameState, hex: HexId, mover: PlayerId): number {
  const h = s.board.hexes[hex];
  if (h.number === null) return 0;
  let weight = 0;
  for (const v of h.vertices) {
    const b = s.buildings[v];
    if (b && b.owner !== mover) weight += b.kind === 'city' ? 2 : 1;
  }
  return weight * DOTS[h.number];
}

function newSeat(seat: PlayerId, coven: CovenId, pact: PactId | null): SeatGame {
  const zero = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  return {
    seat,
    coven,
    pact,
    win: 0,
    points: 0,
    rank: 0,
    endedByFog: false,
    gameTurns: 0,
    pointsFrom: { towers: 0, academies: 0, greatLeyLine: 0, archmage: 0, relics: 0 },
    ownTurns: 0,
    activeTurns: 0,
    fatTurns: 0,
    handAtTurnEnd: 0,
    discardTimes: 0,
    missedAcademy: 0,
    missedTower: 0,
    missedWin: 0,
    leyLines: 0,
    freeLeyLines: 0,
    towers: 0,
    academies: 0,
    gained: zero(SOURCES),
    spent: zero(SINKS),
    leftover: { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 },
    bankTrades: 0,
    shadeMoves: 0,
    shadeOnLeader: 0,
    shadeOnNoRival: 0,
    shadeOnSelf: 0,
    shadeBlock: 0,
    shadeRated: 0,
    scrollsBought: 0,
    scrollsCast: 0,
    scrollsUncast: 0,
    potionsBrewed: 0,
    potionsDrunk: 0,
    drunk: { graveSalt: 0, ashwaterWard: 0, ravensGall: 0, hexbindingInk: 0 },
    tradesOffered: 0,
    tradesSealed: 0,
    omens: 0,
    openingShare: 0,
    openingPicks: 0,
    resourcesCovered: 0,
    openingDots: 0,
    pointsAt: CHECKPOINTS.map(() => null),
    dotsAt: CHECKPOINTS.map(() => null),
    decisions: 0,
    decisionMs: 0,
    slowestMs: 0,
  };
}

export class Observer {
  private readonly seats: SeatGame[];
  /** Whether each player has built or bought anything this turn. */
  private readonly active: boolean[];

  constructor(start: GameState) {
    this.seats = start.players.map((p) => newSeat(p.id, p.coven, p.pact));
    this.active = start.players.map(() => false);
  }

  /** A bot took this long to choose. */
  decided(who: PlayerId, ms: number): void {
    const seat = this.seats[who];
    seat.decisions++;
    seat.decisionMs += ms;
    if (ms > seat.slowestMs) seat.slowestMs = ms;
  }

  /** Call with the state an action is about to be applied to. */
  before(s: GameState, action: Action): void {
    if (action.type === 'placeSetupSettlement') {
      let best = 0;
      for (const v of Q.legalSetupSettlements(s)) best = Math.max(best, dots(s, v));
      const seat = this.seats[s.currentPlayer];
      if (best > 0) {
        seat.openingShare += dots(s, action.vertex) / best;
        seat.openingPicks++;
      }
    } else if (action.type === 'endTurn') {
      this.turnEnds(s, s.currentPlayer, true);
    }
  }

  /** Call with the states either side of an action. */
  after(prev: GameState, next: GameState): void {
    const fresh = next.logSeq - prev.logSeq;
    if (fresh > 0) for (const e of next.log.slice(-fresh)) this.event(e, prev, next);

    if (prev.turn === 0 && next.turn === 1) {
      // Setup is over: count the resources each player touches.
      for (const seat of this.seats) {
        const touched = new Set<Resource>();
        next.buildings.forEach((b, v) => {
          if (b?.owner !== seat.seat) return;
          for (const h of next.board.vertices[v].hexes) {
            const res = TERRAIN_RESOURCE[next.board.hexes[h].terrain];
            if (res) touched.add(res);
          }
        });
        seat.resourcesCovered = touched.size;
        seat.openingDots = production(next, seat.seat);
      }
    }
  }

  /** Call once with the final state. Returns one record per seat. */
  finish(end: GameState): SeatGame[] {
    // A win on points ends the game mid-turn, so that turn never reached `endTurn`.
    if (end.endReason === 'points') this.turnEnds(end, end.currentPlayer, false);

    const points = end.players.map((p) => Q.victoryPoints(end, p.id, true));
    for (const seat of this.seats) {
      const p = end.players[seat.seat];
      const score = Q.scoreBreakdown(end, p.id);
      seat.win = end.winners.includes(p.id) ? 1 / end.winners.length : 0;
      seat.points = score.total;
      seat.rank = 1 + points.filter((x) => x > score.total).length;
      seat.endedByFog = end.endReason === 'fog';
      seat.gameTurns = end.turn;
      seat.pointsFrom = {
        towers: score.towers,
        academies: 2 * score.academies,
        greatLeyLine: score.longestRoad,
        archmage: score.largestArmy,
        relics: score.relics,
      };
      seat.scrollsUncast = p.devCards.filter((c) => c.type !== 'relic').length;
      seat.leftover = { ...p.resources };

      // Every card must be accounted for, or the report would quietly mislead.
      const cardsIn = SOURCES.reduce((n, k) => n + seat.gained[k], 0);
      const cardsOut = SINKS.reduce((n, k) => n + seat.spent[k], 0);
      if (cardsIn - cardsOut !== total(p.resources)) {
        throw new Error(
          `Card accounting is off for seat ${seat.seat}: gained ${cardsIn}, spent ${cardsOut}, holds ${total(p.resources)}. ` +
            'An engine change has added a way to gain or lose cards that observe.ts does not know about.',
        );
      }
    }
    return this.seats;
  }

  private turnEnds(s: GameState, p: PlayerId, couldStillBuild: boolean): void {
    const seat = this.seats[p];
    seat.ownTurns++;
    if (this.active[p]) seat.activeTurns++;
    this.active[p] = false;

    const hand = Q.handSize(s, p);
    seat.handAtTurnEnd += hand;
    if (hand > Q.discardLimit(s, p)) seat.fatTurns++;

    if (couldStillBuild) {
      const academy = Q.canAfford(s, p, 'city') && Q.legalCities(s, p).length > 0;
      const tower = Q.canAfford(s, p, 'settlement') && Q.legalSettlements(s, p).length > 0;
      if (academy) seat.missedAcademy++;
      if (tower) seat.missedTower++;
      if ((academy || tower) && Q.victoryPoints(s, p, true) + 1 >= s.config.victoryPointsToWin) seat.missedWin++;
    }

    const i = CHECKPOINTS.indexOf(seat.ownTurns);
    if (i >= 0) {
      seat.pointsAt[i] = Q.victoryPoints(s, p, true);
      seat.dotsAt[i] = production(s, p);
    }
  }

  private event(e: GameEvent, prev: GameState, next: GameState): void {
    const seats = this.seats;
    switch (e.kind) {
      case 'build': {
        if (e.turn === 0) break; // setup pieces are not choices about spending
        const seat = seats[e.player];
        this.active[e.player] = true;
        if (e.piece === 'road') {
          if (e.free) seat.freeLeyLines++;
          else {
            seat.leyLines++;
            seat.spent.leyLines += total(Q.costOf(prev, e.player, 'road'));
          }
        } else if (e.piece === 'settlement') {
          seat.towers++;
          seat.spent.towers += total(Q.costOf(prev, e.player, 'settlement'));
        } else {
          seat.academies++;
          seat.spent.academies += total(Q.costOf(prev, e.player, 'city'));
        }
        break;
      }
      case 'setupResources':
        seats[e.player].gained.setup += total(e.gained);
        break;
      case 'produce':
        for (const g of e.gains) seats[g.player].gained.production += total(g.gained);
        break;
      case 'discard':
        seats[e.player].spent.discards += e.count;
        seats[e.player].discardTimes++;
        break;
      case 'shadeMoved':
        this.shadeMoved(e.player, e.hex, prev);
        break;
      case 'steal':
        seats[e.thief].gained.shade++;
        seats[e.victim].spent.stolen++;
        break;
      case 'buyDev':
        seats[e.player].scrollsBought++;
        seats[e.player].spent.scrolls += total(Q.costOf(prev, e.player, 'devCard'));
        this.active[e.player] = true;
        break;
      case 'playDev':
        seats[e.player].scrollsCast++;
        break;
      case 'siphon':
        seats[e.player].gained.siphon += e.total;
        for (const rival of prev.players) {
          if (rival.id === e.player) continue;
          seats[rival.id].spent.stolen += rival.resources[e.resource] - next.players[rival.id].resources[e.resource];
        }
        break;
      case 'conjuration':
        seats[e.player].gained.conjuration += e.resources.length;
        break;
      case 'bankTrade':
        seats[e.player].gained.bank++;
        seats[e.player].spent.bank += e.count;
        seats[e.player].bankTrades++;
        break;
      case 'tradeProposed':
        seats[e.player].tradesOffered++;
        break;
      case 'playerTrade':
        seats[e.from].spent.trade += total(e.give);
        seats[e.from].gained.trade += total(e.get);
        seats[e.to].spent.trade += total(e.get);
        seats[e.to].gained.trade += total(e.give);
        seats[e.from].tradesSealed++;
        seats[e.to].tradesSealed++;
        break;
      case 'power':
        if (e.power === 'omen') seats[e.player].omens++;
        if (e.power === 'overgrowth') seats[e.player].gained.overgrowth++;
        break;
      case 'brew':
        seats[e.player].potionsBrewed++;
        // What the hand lost, not the recipe: a pact can brew for one card of it.
        seats[e.player].spent.potions += total(prev.players[e.player].resources) - total(next.players[e.player].resources);
        this.active[e.player] = true;
        break;
      case 'boil':
        seats[e.player].spent.boil++;
        if (e.into !== null) seats[e.player].gained.boil++;
        this.active[e.player] = true;
        break;
      case 'emptyHand':
        seats[e.player].gained.emptyHand++;
        break;
      case 'drink':
        seats[e.player].potionsDrunk++;
        seats[e.player].drunk[e.potion]++;
        break;
      case 'inkTheft':
        seats[e.thief].gained.ink++;
        seats[e.victim].spent.stolen++;
        break;
      default:
        break;
    }
  }

  private shadeMoved(mover: PlayerId, hex: HexId, prev: GameState): void {
    const seat = this.seats[mover];
    seat.shadeMoves++;

    const owners = new Set<PlayerId>();
    for (const v of prev.board.hexes[hex].vertices) {
      const b = prev.buildings[v];
      if (b) owners.add(b.owner);
    }
    if (owners.has(mover)) seat.shadeOnSelf++;
    const rivals = [...owners].filter((p) => p !== mover);
    if (rivals.length === 0) seat.shadeOnNoRival++;

    let top = -1;
    for (const p of prev.players) if (p.id !== mover) top = Math.max(top, Q.victoryPoints(prev, p.id, false));
    if (rivals.some((p) => Q.victoryPoints(prev, p, false) === top)) seat.shadeOnLeader++;

    let best = 0;
    for (const h of prev.board.hexes) if (h.id !== prev.shadeHex) best = Math.max(best, blockValue(prev, h.id, mover));
    if (best > 0) {
      seat.shadeBlock += blockValue(prev, hex, mover) / best;
      seat.shadeRated++;
    }
  }
}
