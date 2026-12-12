// The rules engine: a pure reducer. applyAction(state, action) returns a NEW
// state or throws RuleError explaining why the action is illegal.

import { bagOf, bagTotal, emptyBag, hasAll, isValidBag, transfer } from './bag';
import { generateBoard, TERRAIN_RESOURCE } from './board';
import { DEFAULT_RULES, type RulesConfig } from './config';
import { copyState } from './copy';
import {
  fogWinners,
  boilOutcomes,
  brewCost,
  brewPayments,
  cannotBoil,
  cannotBrew,
  emptyHandPays,
  mayBuyScrolls,
  pointsToWin,
  cannotDrink,
  canPlayDev,
  cardsPaid,
  costOf,
  discardLimit,
  handSize,
  inkTargets,
  mayBargain,
  mayTradeFor,
  pactForbids,
  pactRules,
  shadeBlocks,
  shadeSteals,
  overgrowthOptions,
  isLegalRoad,
  isLegalSettlement,
  isPlayable,
  legalRoads,
  legalSetupRoads,
  longestRoadLength,
  satisfiesDistanceRule,
  stealCandidates,
  tradeRatio,
  victoryPoints,
} from './queries';
import { nextFloat, nextInt, randomSeed, shuffle } from './rng';
import {
  COVEN_PACT,
  RESOURCES,
  isBot,
  type Action,
  type Controller,
  type CovenId,
  type DevCardType,
  type GameEvent,
  type GameState,
  type PactId,
  type Player,
  type PlayerId,
  type Resource,
  type ResourceBag,
  type TradeOffer,
} from './types';

export class RuleError extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RuleError(message);
}

// ── Setup ───────────────────────────────────────────────────────────────────

export interface NewGameOptions {
  /**
   * `controller` defaults to a person. A `pact` named here is the one that
   * seat holds (null for none), whatever the rules would have dealt it.
   */
  players: { name: string; color: string; coven: CovenId; controller?: Controller; pact?: PactId | null }[];
  seed?: number;
  rules?: Partial<RulesConfig>;
}

export function createGame(options: NewGameOptions): GameState {
  const config: RulesConfig = { ...DEFAULT_RULES, ...options.rules };
  const seed = options.seed ?? randomSeed();
  const rng = { rngState: seed };
  check(options.players.length >= 2 && options.players.length <= 4, 'This board supports 2–4 players');
  check(
    new Set(options.players.map((p) => p.coven)).size === options.players.length,
    'Each player needs a different coven',
  );

  const board = generateBoard(config, rng);
  const deck: DevCardType[] = [];
  for (const [type, count] of Object.entries(config.devDeck) as [DevCardType, number][]) {
    for (let i = 0; i < count; i++) deck.push(type);
  }

  const pacts = dealPacts(config, options.players, seed);
  const players: Player[] = options.players.map((p, id) => {
    const pact = pacts[id];
    const rules = pact === null ? {} : config.pacts[pact];
    return {
      id,
      name: p.name,
      color: p.color,
      controller: p.controller ?? 'person',
      resources: emptyBag(),
      devCards: [],
      coven: p.coven,
      pact,
      banishesCast: 0,
      omensLeft: rules.rerolls ?? 0,
      potions: [],
      warded: false,
      hasBrewed: false,
      boiledOnTurn: null,
      piecesLeft: { ...config.pieces, ...rules.pieces },
    };
  });
  const forward = players.map((p) => p.id);
  const mire = board.hexes.find((h) => h.terrain === 'mire') ?? board.hexes[0];

  const state: GameState = {
    version: 1,
    config,
    seed,
    rngState: rng.rngState,
    board,
    buildings: board.vertices.map(() => null),
    roads: board.edges.map(() => null),
    shadeHex: mire.id,
    players,
    bank: bagOf(Object.fromEntries(RESOURCES.map((r) => [r, config.bankPerResource]))),
    devDeck: [],
    nextDevCardId: 1,
    turn: 0,
    currentPlayer: forward[0],
    step: 'setupSettlement',
    setup: { order: [...forward, ...[...forward].reverse()], index: 0, lastSettlement: null },
    resumeStep: null,
    dice: null,
    rollCount: 0,
    pendingDiscards: {},
    stealCandidates: [],
    stealsLeft: 0,
    pendingOvergrowth: [],
    freeRoadsLeft: 0,
    devCardPlayedThisTurn: false,
    potionsDrunkThisTurn: 0,
    gallActive: false,
    shadeQuiet: false,
    tradeOffer: null,
    offersUntaken: 0,
    longestRoad: { holder: null, lengths: players.map(() => 0) },
    largestArmy: null,
    fogMarks: 0,
    lastTurnOf: null,
    winners: [],
    endReason: null,
    log: [],
    logSeq: 0,
  };
  state.devDeck = shuffle(state, deck);
  log(state, { kind: 'gameStart' });
  return state;
}

/**
 * Who holds which pact. A random deal has dice of its own, made from the
 * seed, so the board, the scroll deck and every roll of a game are the same
 * however its pacts were dealt. A pact that needs people at the table
 * (`needsPeople`) stays out of a deal with too few of them: a seat that is
 * named a pact gets it all the same.
 */
function dealPacts(config: RulesConfig, seats: NewGameOptions['players'], seed: number): (PactId | null)[] {
  if (config.pactDeal !== 'random') {
    return seats.map((p) => (p.pact !== undefined ? p.pact : config.pactDeal === 'coven' ? COVEN_PACT[p.coven] : null));
  }
  const named = seats.map((p) => p.pact);
  const people = seats.filter((p) => !isBot(p.controller ?? 'person')).length;
  const dealt = config.pactPool.filter((id) => !named.includes(id) && (config.pacts[id]?.needsPeople ?? 0) <= people);
  const pool = shuffle({ rngState: seed ^ 0x3c6ef372 }, dealt);
  check(pool.length >= named.filter((id) => id === undefined).length, 'The pact pool needs a pact for every player');
  return named.map((id) => (id !== undefined ? id : pool.pop()!));
}

// ── Reducer ─────────────────────────────────────────────────────────────────

const MAX_LOG = 300;

function log(s: GameState, event: DistributiveOmit<GameEvent, 'turn'>): void {
  s.log.push({ turn: s.turn, ...event } as GameEvent);
  s.logSeq++;
  if (s.log.length > MAX_LOG) s.log.splice(0, s.log.length - MAX_LOG);
}
type DistributiveOmit<T, K extends keyof never> = T extends unknown ? Omit<T, K> : never;

function requireStep(s: GameState, ...steps: GameState['step'][]): void {
  check(steps.includes(s.step), `Not allowed right now (current step: ${s.step})`);
}

export function applyAction(prev: GameState, action: Action): GameState {
  check(prev.step !== 'gameOver', 'The game is over');
  const s = copyState(prev);
  const me = s.players[s.currentPlayer];

  switch (action.type) {
    // ── Setup ────────────────────────────────────────────────────────────
    case 'placeSetupSettlement': {
      requireStep(s, 'setupSettlement');
      check(satisfiesDistanceRule(s, action.vertex), 'Too close to another building (distance rule)');
      placeBuilding(s, me, action.vertex, 'settlement', true);
      s.setup.lastSettlement = action.vertex;
      // Second round of setup: collect one of each adjacent resource.
      if (s.setup.index >= s.players.length) {
        const gained = emptyBag();
        for (const h of s.board.vertices[action.vertex].hexes) {
          const res = TERRAIN_RESOURCE[s.board.hexes[h].terrain];
          if (res && s.bank[res] > 0) gained[res]++;
        }
        transfer(s.bank, me.resources, gained);
        log(s, { kind: 'setupResources', player: me.id, gained });
      }
      s.step = 'setupRoad';
      break;
    }

    case 'placeSetupRoad': {
      requireStep(s, 'setupRoad');
      check(legalSetupRoads(s).includes(action.edge), 'The road must touch the settlement you just placed');
      placeRoad(s, me, action.edge, true);
      s.setup.index++;
      s.setup.lastSettlement = null;
      if (s.setup.index < s.setup.order.length) {
        s.currentPlayer = s.setup.order[s.setup.index];
        s.step = 'setupSettlement';
      } else {
        s.turn = 1;
        s.currentPlayer = s.setup.order[0];
        s.step = 'roll';
        log(s, { kind: 'mainPhase' });
        log(s, { kind: 'turnStart', player: s.currentPlayer });
      }
      break;
    }

    // ── Rolling & the shade ─────────────────────────────────────────────
    case 'rollDice': {
      requireStep(s, 'roll');
      firstRoll(s, rollTwoDice(s));
      break;
    }

    case 'resolveOmen': {
      requireStep(s, 'omen');
      if (action.reroll) reroll(s, rollTwoDice(s));
      else settleRoll(s);
      break;
    }

    case 'claimOvergrowth': {
      requireStep(s, 'overgrowth');
      check(s.pendingOvergrowth.includes(action.player), 'That player cannot claim Overgrowth now');
      check(overgrowthOptions(s, action.player).includes(action.resource), 'You do not touch that resource');
      const gained = emptyBag();
      gained[action.resource] = 1;
      transfer(s.bank, s.players[action.player].resources, gained);
      log(s, { kind: 'power', player: action.player, power: 'overgrowth', resource: action.resource });
      s.pendingOvergrowth = s.pendingOvergrowth.filter((p) => p !== action.player);
      if (s.pendingOvergrowth.length === 0) s.step = 'actions';
      break;
    }

    case 'discard': {
      requireStep(s, 'discard');
      const owed = s.pendingDiscards[action.player];
      check(owed, 'This player does not need to discard');
      check(isValidBag(action.resources), 'Invalid resources');
      check(bagTotal(action.resources) === owed, `Must discard exactly ${owed} cards`);
      const p = s.players[action.player];
      check(hasAll(p.resources, action.resources), 'Cannot discard cards you do not have');
      transfer(p.resources, s.bank, action.resources);
      delete s.pendingDiscards[action.player];
      log(s, { kind: 'discard', player: p.id, count: owed });
      if (Object.keys(s.pendingDiscards).length === 0) s.step = 'moveShade';
      break;
    }

    case 'moveShade': {
      requireStep(s, 'moveShade');
      check(s.board.hexes[action.hex], 'No such tile');
      check(action.hex !== s.shadeHex, 'The shade must move to a different tile');
      s.shadeHex = action.hex;
      log(s, { kind: 'shadeMoved', player: me.id, hex: action.hex });
      if (s.shadeQuiet) {
        finishShade(s); // Grave Salt moves the Shade without a theft
        break;
      }
      const victims = stealCandidates(s, action.hex, me.id);
      // One rival, unless a pact says otherwise: Pyre robs two, Kinship robs nobody.
      s.stealsLeft = shadeSteals(s, me.id);
      if (s.stealsLeft > 1 && victims.length > 1) log(s, { kind: 'power', player: me.id, power: 'pyre' });
      if (victims.length <= s.stealsLeft) {
        for (const v of victims) steal(s, me.id, v);
        finishShade(s);
      } else if (s.stealsLeft <= 0) {
        finishShade(s);
      } else {
        s.stealCandidates = victims;
        s.step = 'steal';
      }
      break;
    }

    case 'steal': {
      requireStep(s, 'steal');
      check(s.stealCandidates.includes(action.victim), 'You cannot steal from that player');
      steal(s, me.id, action.victim);
      s.stealsLeft--;
      s.stealCandidates = s.stealCandidates.filter((p) => p !== action.victim);
      if (s.stealsLeft > 0 && s.stealCandidates.length > s.stealsLeft) break; // choose again
      for (const v of s.stealCandidates) if (s.stealsLeft-- > 0) steal(s, me.id, v);
      finishShade(s);
      break;
    }

    // ── Building ─────────────────────────────────────────────────────────
    case 'buildRoad': {
      requireStep(s, 'actions', 'freeRoads');
      check(me.piecesLeft.roads > 0, 'No roads left');
      check(isLegalRoad(s, me.id, action.edge), 'A road must connect to your own road or building');
      const free = s.step === 'freeRoads';
      if (!free) pay(s, me, costOf(s, me.id, 'road'));
      placeRoad(s, me, action.edge, free);
      if (free) {
        s.freeRoadsLeft--;
        if (s.freeRoadsLeft <= 0 || legalRoads(s, me.id).length === 0) {
          s.freeRoadsLeft = 0;
          s.step = s.resumeStep ?? 'actions';
          s.resumeStep = null;
        }
      }
      break;
    }

    case 'buildSettlement': {
      requireStep(s, 'actions');
      check(me.piecesLeft.settlements > 0, 'No settlements left');
      check(
        isLegalSettlement(s, me.id, action.vertex),
        'A settlement needs one of your roads and no building on an adjacent corner',
      );
      pay(s, me, costOf(s, me.id, 'settlement'));
      placeBuilding(s, me, action.vertex, 'settlement', false);
      break;
    }

    case 'buildCity': {
      requireStep(s, 'actions');
      const b = s.buildings[action.vertex];
      check(b?.owner === me.id && b.kind === 'settlement', 'A city must replace one of your settlements');
      check(me.piecesLeft.cities > 0, 'No cities left');
      pay(s, me, costOf(s, me.id, 'city'));
      placeBuilding(s, me, action.vertex, 'city', false);
      break;
    }

    // ── Development cards ────────────────────────────────────────────────
    case 'buyDevCard': {
      requireStep(s, 'actions');
      check(s.devDeck.length > 0, 'The development deck is empty');
      check(mayBuyScrolls(s, me.id), 'Your pact closed the scrolls to you when you brewed your first potion');
      pay(s, me, costOf(s, me.id, 'devCard'));
      const type = s.devDeck.pop()!;
      me.devCards.push({ id: s.nextDevCardId++, type, boughtOnTurn: s.turn });
      log(s, { kind: 'buyDev', player: me.id });
      break;
    }

    case 'playBanish': {
      useDevCard(s, 'banish');
      me.banishesCast++;
      updateLargestArmy(s);
      s.resumeStep = s.step === 'roll' ? 'roll' : 'actions';
      s.step = 'moveShade';
      break;
    }

    case 'playLeyWeaving': {
      check(legalRoads(s, me.id).length > 0, 'You have nowhere to build a road');
      useDevCard(s, 'leyWeaving');
      s.freeRoadsLeft = Math.min(2, me.piecesLeft.roads);
      s.resumeStep = s.step === 'roll' ? 'roll' : 'actions';
      s.step = 'freeRoads';
      break;
    }

    case 'playConjuration': {
      const want = emptyBag();
      for (const r of action.resources) {
        check(RESOURCES.includes(r), 'Invalid resource');
        want[r]++;
      }
      check(hasAll(s.bank, want), 'The bank does not have those resources');
      useDevCard(s, 'conjuration');
      transfer(s.bank, me.resources, want);
      log(s, { kind: 'conjuration', player: me.id, resources: action.resources });
      break;
    }

    case 'playSiphon': {
      check(RESOURCES.includes(action.resource), 'Invalid resource');
      useDevCard(s, 'siphon');
      let total = 0;
      for (const p of s.players) {
        if (p.id === me.id || p.warded) continue; // Ashwater Ward
        total += p.resources[action.resource];
        me.resources[action.resource] += p.resources[action.resource];
        p.resources[action.resource] = 0;
      }
      log(s, { kind: 'siphon', player: me.id, resource: action.resource, total });
      break;
    }

    // ── The Cauldron ─────────────────────────────────────────────────────
    case 'brewPotion': {
      const why = cannotBrew(s, action.potion, action.pay);
      check(why === null, why ?? '');
      check(action.pay !== undefined || brewPayments(s, me.id, action.potion).length === 0, 'Name the card you pay');
      pay(s, me, brewCost(s, me.id, action.potion, action.pay));
      me.potions.push(action.potion);
      me.hasBrewed = true;
      log(s, { kind: 'brew', player: me.id, potion: action.potion });
      break;
    }

    // ── A pact's own moves ───────────────────────────────────────────────
    case 'boil': {
      const why = cannotBoil(s);
      check(why === null, why ?? '');
      check(me.resources[action.resource] > 0, 'You do not hold that card');
      const outcomes = boilOutcomes(s, action.resource);
      let roll = nextFloat(s);
      let into = outcomes[outcomes.length - 1].into;
      for (const o of outcomes) {
        roll -= o.chance;
        if (roll < 0) {
          into = o.into;
          break;
        }
      }
      boilInto(s, me, action.resource, into);
      break;
    }

    case 'fillEmptyHand': {
      requireStep(s, 'emptyHand');
      check(s.bank[action.resource] > 0, 'The bank is out of that resource');
      s.bank[action.resource]--;
      me.resources[action.resource]++;
      log(s, { kind: 'emptyHand', player: me.id, resource: action.resource });
      passTurn(s);
      break;
    }

    case 'drinkPotion': {
      const why = cannotDrink(s, action.potion);
      check(why === null, why ?? '');
      me.potions.splice(me.potions.indexOf(action.potion), 1);
      s.potionsDrunkThisTurn++;
      log(s, { kind: 'drink', player: me.id, potion: action.potion });
      switch (action.potion) {
        case 'graveSalt':
          s.shadeQuiet = true;
          s.resumeStep = 'actions';
          s.step = 'moveShade';
          break;
        case 'ashwaterWard':
          me.warded = true;
          break;
        case 'ravensGall':
          s.gallActive = true;
          break;
        case 'hexbindingInk':
          s.step = 'ink';
          break;
      }
      break;
    }

    case 'takeWithInk': {
      requireStep(s, 'ink');
      check(inkTargets(s).includes(action.victim), 'You cannot take from that player');
      const victim = s.players[action.victim];
      check(victim.resources[action.resource] > 0, `${victim.name} has none of that`);
      victim.resources[action.resource]--;
      me.resources[action.resource]++;
      log(s, { kind: 'inkTheft', thief: me.id, victim: victim.id, resource: action.resource });
      s.step = 'actions';
      break;
    }

    // ── Trading ──────────────────────────────────────────────────────────
    case 'bankTrade': {
      requireStep(s, 'actions');
      check(action.give !== action.get, 'Pick two different resources');
      check(mayTradeFor(s, me.id, action.get), 'Your pact forbids you to trade for that resource');
      const ratio = tradeRatio(s, me.id, action.give);
      check(me.resources[action.give] >= ratio, `You need ${ratio} of that resource`);
      check(s.bank[action.get] > 0, 'The bank is out of that resource');
      const given = emptyBag();
      given[action.give] = ratio;
      const received = emptyBag();
      received[action.get] = 1;
      transfer(me.resources, s.bank, given);
      transfer(s.bank, me.resources, received);
      log(s, { kind: 'bankTrade', player: me.id, give: action.give, count: ratio, get: action.get });
      break;
    }

    case 'proposeTrade': {
      requireStep(s, 'actions');
      check(isValidBag(action.give) && isValidBag(action.get), 'Invalid offer');
      check(bagTotal(action.give) > 0 && bagTotal(action.get) > 0, 'Both sides of a trade need cards');
      check(
        RESOURCES.every((r) => !(action.give[r] > 0 && action.get[r] > 0)),
        'Cannot give and receive the same resource',
      );
      check(hasAll(me.resources, action.give), 'You do not have what you are offering');
      check(mayBargain(s, me.id), 'Your pact forbids bargains with other players');
      const give = bagOf(action.give);
      const get = bagOf(action.get);
      check(!pactForbids(s, me.id, get, give), 'Your pact forbids you that trade');
      // A rival whose pact forbids them the trade is not asked.
      const responses: TradeOffer['responses'] = {};
      for (const p of s.players) if (p.id !== me.id) responses[p.id] = pactForbids(s, p.id, give, get) ? 'barred' : 'pending';
      s.tradeOffer = { from: me.id, give, get, responses };
      s.offersUntaken++;
      log(s, { kind: 'tradeProposed', player: me.id, give: s.tradeOffer.give, get: s.tradeOffer.get });
      break;
    }

    case 'respondTrade': {
      const offer = s.tradeOffer;
      check(offer, 'There is no open trade offer');
      check(action.player in offer.responses, 'That player cannot respond to this offer');
      check(offer.responses[action.player] !== 'barred', "That player's pact forbids them this trade");
      const able = hasAll(s.players[action.player].resources, offer.get);
      if (action.accept) check(able, 'That player lacks the requested cards');
      // Saying so is a choice, and has to be true: it tells the table something about a hidden hand.
      if (action.unable) check(!action.accept && !able, 'That player holds the requested cards');
      offer.responses[action.player] = action.accept ? 'accepted' : action.unable ? 'unable' : 'declined';
      break;
    }

    case 'confirmTrade': {
      requireStep(s, 'actions');
      const offer = s.tradeOffer;
      check(offer, 'There is no open trade offer');
      check(offer.responses[action.with] === 'accepted', 'That player has not accepted');
      const other = s.players[action.with];
      check(hasAll(me.resources, offer.give), 'You no longer have what you offered');
      check(hasAll(other.resources, offer.get), `${other.name} no longer has the requested cards`);
      transfer(me.resources, other.resources, offer.give);
      transfer(other.resources, me.resources, offer.get);
      log(s, { kind: 'playerTrade', from: me.id, to: other.id, give: offer.give, get: offer.get });
      s.tradeOffer = null;
      s.offersUntaken = Math.max(0, s.offersUntaken - 1);
      break;
    }

    case 'cancelTrade': {
      check(s.tradeOffer, 'There is no open trade offer');
      s.tradeOffer = null;
      break;
    }

    // ── Turn ─────────────────────────────────────────────────────────────
    case 'endTurn': {
      requireStep(s, 'actions');
      if (s.lastTurnOf === me.id) {
        endByFog(s);
        break;
      }
      s.tradeOffer = null;
      // A pact that pays an empty hand: the turn is over, and passes once its player has taken their card.
      if (emptyHandPays(s, me.id)) s.step = 'emptyHand';
      else passTurn(s);
      break;
    }

    default: {
      const never: never = action;
      throw new RuleError(`Unknown action ${(never as { type: string }).type}`);
    }
  }

  checkWinner(s);
  return s;
}

/**
 * Brings a saved game from an older build up to date: rules added since then
 * take their defaults, and new per-player and per-turn fields start empty.
 */
export function upgradeState(saved: GameState): GameState {
  const s = structuredClone(saved);
  s.config = { ...DEFAULT_RULES, ...s.config };
  // A game saved before pacts were dealt: each coven keeps the power it had, at the numbers that game used.
  const old = saved.config as Partial<{
    pactDeal: RulesConfig['pactDeal'];
    covenPowers: boolean;
    pyreSteals: number;
    undertowRatio: number;
    overgrowthRolls: 'own' | 'any';
    omenRerolls: number;
  }>;
  if (old.pactDeal === undefined) {
    s.config.pactDeal = old.covenPowers === false ? 'none' : 'coven';
    s.config.pacts = {
      ...s.config.pacts,
      pyre: { steals: old.pyreSteals ?? 2 },
      undertow: { bankRatio: old.undertowRatio ?? 3 },
      overgrowth: { overgrowth: old.overgrowthRolls ?? 'own' },
      omen: { rerolls: old.omenRerolls ?? 2 },
    };
  }
  // A game begun while every dealt pact lay face up goes on that way.
  if ((saved.config as { pactsSecret?: boolean }).pactsSecret === undefined) s.config.pactsSecret = false;
  for (const p of s.players) {
    p.potions ??= [];
    p.warded ??= false;
    p.hasBrewed ??= false;
    p.boiledOnTurn ??= null;
    p.controller ??= 'person';
    if (p.pact === undefined) {
      p.pact = s.config.pactDeal === 'none' ? null : COVEN_PACT[p.coven];
      // Every player used to carry the reroll count; only the holder of Omen could spend it.
      if (p.pact !== 'omen') p.omensLeft = 0;
    }
  }
  s.potionsDrunkThisTurn ??= 0;
  s.gallActive ??= false;
  s.shadeQuiet ??= false;
  s.offersUntaken ??= 0;
  s.fogMarks ??= 0;
  s.lastTurnOf ??= null;
  s.winners ??= [];
  s.endReason ??= null;
  return s;
}

/** Returns an error message if the action is illegal, or null if it is allowed. */
export function whyIllegal(state: GameState, action: Action): string | null {
  try {
    applyAction(state, action);
    return null;
  } catch (e) {
    if (e instanceof RuleError) return e.message;
    throw e;
  }
}

// ── Helpers (mutate the cloned state) ───────────────────────────────────────

function pay(s: GameState, p: Player, cost: Partial<ResourceBag>): void {
  check(hasAll(p.resources, cost), 'Not enough resources');
  transfer(p.resources, s.bank, cost);
}

function placeBuilding(s: GameState, p: Player, v: number, kind: 'settlement' | 'city', free: boolean): void {
  if (kind === 'settlement') {
    check(p.piecesLeft.settlements > 0, 'No settlements left');
    p.piecesLeft.settlements--;
  } else {
    p.piecesLeft.cities--;
    p.piecesLeft.settlements++; // the settlement piece returns to the supply
  }
  s.buildings[v] = { owner: p.id, kind };
  log(s, { kind: 'build', player: p.id, piece: kind, free });
  // A new settlement can cut an opponent's road in two.
  if (kind === 'settlement') updateLongestRoad(s);
}

function placeRoad(s: GameState, p: Player, e: number, free: boolean): void {
  check(p.piecesLeft.roads > 0, 'No roads left');
  p.piecesLeft.roads--;
  s.roads[e] = p.id;
  log(s, { kind: 'build', player: p.id, piece: 'road', free });
  updateLongestRoad(s);
}

/** Hands the game to the next player. */
function passTurn(s: GameState): void {
  s.tradeOffer = null;
  s.offersUntaken = 0;
  s.dice = null;
  s.devCardPlayedThisTurn = false;
  s.potionsDrunkThisTurn = 0;
  s.gallActive = false;
  s.turn++;
  s.currentPlayer = (s.currentPlayer + 1) % s.players.length;
  s.players[s.currentPlayer].warded = false; // a Ward lasts until its drinker's next turn
  s.step = 'roll';
  log(s, { kind: 'turnStart', player: s.currentPlayer });
}

/** A boiled card goes back to the bank, and what it became, if anything, comes out of it. */
function boilInto(s: GameState, p: Player, resource: Resource, into: Resource | null): void {
  p.resources[resource]--;
  s.bank[resource]++;
  if (into !== null) {
    s.bank[into]--;
    p.resources[into]++;
  }
  p.boiledOnTurn = s.turn;
  log(s, { kind: 'boil', player: p.id, resource, into });
}

/**
 * Boils a card with a chosen result, for bots that weigh every outcome
 * instead of sampling one: `boil` as the current player would play it, except
 * that the card becomes `into` (null: it is lost) and the game's RNG is not
 * touched.
 */
export function applyChosenBoil(prev: GameState, resource: Resource, into: Resource | null): GameState {
  const why = cannotBoil(prev);
  check(why === null, why ?? '');
  check(prev.players[prev.currentPlayer].resources[resource] > 0, 'You do not hold that card');
  check(boilOutcomes(prev, resource).some((o) => o.into === into), 'That card cannot become that');
  const s = copyState(prev);
  boilInto(s, s.players[s.currentPlayer], resource, into);
  return s;
}

function rollTwoDice(s: GameState): [number, number] {
  return [nextInt(s, 6) + 1, nextInt(s, 6) + 1];
}

function recordRoll(s: GameState, dice: [number, number]): void {
  s.dice = dice;
  s.rollCount++;
  log(s, { kind: 'roll', player: s.currentPlayer, dice });
}

/** The turn's first roll. A player with rerolls left (Omen) may roll again before it takes effect. */
function firstRoll(s: GameState, dice: [number, number]): void {
  const me = s.players[s.currentPlayer];
  recordRoll(s, dice);
  if (me.omensLeft > 0) s.step = 'omen';
  else settleRoll(s);
}

/** An Omen reroll: it costs an omen, and the new roll stands. */
function reroll(s: GameState, dice: [number, number]): void {
  const me = s.players[s.currentPlayer];
  check(me.omensLeft > 0, 'No omens left');
  me.omensLeft--;
  log(s, { kind: 'power', player: me.id, power: 'omen' });
  recordRoll(s, dice);
  settleRoll(s);
}

/**
 * Rolls with a chosen result, for bots that weigh every roll instead of
 * sampling one. In the roll step it is `rollDice` with these dice; in the omen
 * step it is a reroll that lands on them. Nothing else differs from the real
 * actions, and the game's RNG is not touched.
 */
export function applyChosenRoll(prev: GameState, dice: [number, number]): GameState {
  check(prev.step === 'roll' || prev.step === 'omen', `Not allowed right now (current step: ${prev.step})`);
  check(dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6), 'Each die shows 1 to 6');
  const s = copyState(prev);
  if (s.step === 'omen') reroll(s, [dice[0], dice[1]]);
  else firstRoll(s, [dice[0], dice[1]]);
  checkWinner(s);
  return s;
}

/** Exposed for tests: resolve a roll with known dice (skips the Omen choice). */
export function resolveRoll(s: GameState, dice: [number, number]): void {
  recordRoll(s, dice);
  settleRoll(s);
}

function settleRoll(s: GameState): void {
  const sum = s.dice![0] + s.dice![1];

  if (sum === 7) {
    advanceFog(s);
    s.pendingDiscards = {};
    for (const p of s.players) {
      const n = handSize(s, p.id);
      // Half of one card is no card: a pact can set the limit below two.
      if (n > discardLimit(s, p.id) && n >= 2) s.pendingDiscards[p.id] = Math.floor(n / 2);
    }
    s.resumeStep = 'actions';
    s.step = Object.keys(s.pendingDiscards).length > 0 ? 'discard' : 'moveShade';
    return;
  }

  const gains = produce(s, sum);
  // Overgrowth: a roll that pays its holder nothing lets them claim from a tile they touch.
  // Only their own roll counts, unless the pact says every roll does; it may also ask for a small hand.
  s.pendingOvergrowth = s.players
    .filter((p) => {
      const pact = pactRules(s, p.id);
      if (!pact.overgrowth || gains.has(p.id)) return false;
      if (pact.overgrowth === 'own' && p.id !== s.currentPlayer) return false;
      if (pact.overgrowthMaxHand !== undefined && handSize(s, p.id) > pact.overgrowthMaxHand) return false;
      return overgrowthOptions(s, p.id).length > 0;
    })
    .map((p) => p.id);
  s.step = s.pendingOvergrowth.length > 0 ? 'overgrowth' : 'actions';
}

/**
 * Pays out resources for a roll. If the bank cannot cover everyone owed a
 * resource, nobody receives it — unless only one player is owed it, in which
 * case they take whatever is left.
 */
function produce(s: GameState, sum: number): Map<PlayerId, ResourceBag> {
  const owed = new Map<Resource, Map<PlayerId, number>>();
  for (const hex of s.board.hexes) {
    if (hex.number !== sum) continue;
    const res = TERRAIN_RESOURCE[hex.terrain];
    if (!res) continue;
    for (const v of hex.vertices) {
      const b = s.buildings[v];
      if (!b || shadeBlocks(s, b.owner, hex.id)) continue;
      const cards = cardsPaid(s, b.owner, sum, b.kind, res);
      if (cards === 0) continue;
      const byPlayer = owed.get(res) ?? new Map<PlayerId, number>();
      byPlayer.set(b.owner, (byPlayer.get(b.owner) ?? 0) + cards);
      owed.set(res, byPlayer);
    }
  }

  const gains = new Map<PlayerId, ResourceBag>();
  for (const [res, byPlayer] of owed) {
    const total = [...byPlayer.values()].reduce((a, b) => a + b, 0);
    if (total > s.bank[res]) {
      if (byPlayer.size > 1) {
        log(s, { kind: 'shortage', resource: res });
        continue;
      }
      const [only] = byPlayer.keys();
      byPlayer.set(only, s.bank[res]);
      if (s.bank[res] === 0) continue;
    }
    for (const [pid, n] of byPlayer) {
      s.bank[res] -= n;
      s.players[pid].resources[res] += n;
      const g = gains.get(pid) ?? emptyBag();
      g[res] += n;
      gains.set(pid, g);
    }
  }
  if (gains.size > 0) {
    log(s, {
      kind: 'produce',
      gains: [...gains.entries()].map(([player, gained]) => ({ player, gained })),
    });
  }
  return gains;
}

function steal(s: GameState, thief: PlayerId, victim: PlayerId): void {
  const v = s.players[victim];
  // One card at random, unless the victim's pact (Hoard) lets the Shade take more.
  for (let owed = pactRules(s, victim).stolenFrom ?? 1; owed > 0; owed--) {
    const cards: Resource[] = [];
    for (const r of RESOURCES) for (let i = 0; i < v.resources[r]; i++) cards.push(r);
    if (cards.length === 0) return;
    const res = cards[nextInt(s, cards.length)];
    v.resources[res]--;
    s.players[thief].resources[res]++;
    log(s, { kind: 'steal', thief, victim, resource: res });
  }
}

function finishShade(s: GameState): void {
  s.stealCandidates = [];
  s.stealsLeft = 0;
  s.shadeQuiet = false;
  s.step = s.resumeStep ?? 'actions';
  s.resumeStep = null;
}

function useDevCard(s: GameState, type: DevCardType): void {
  check(canPlayDev(s, type), cannotPlayReason(s, type));
  const me = s.players[s.currentPlayer];
  const idx = me.devCards.findIndex((c) => c.type === type && isPlayable(s, c));
  me.devCards.splice(idx, 1);
  s.devCardPlayedThisTurn = true;
  log(s, { kind: 'playDev', player: me.id, card: type });
}

function cannotPlayReason(s: GameState, type: DevCardType): string {
  if (s.devCardPlayedThisTurn) return 'Only one development card per turn';
  const me = s.players[s.currentPlayer];
  if (!me.devCards.some((c) => c.type === type)) return 'You do not have that card';
  if (!me.devCards.some((c) => c.type === type && isPlayable(s, c))) {
    return 'Cards cannot be played on the turn they were bought';
  }
  if (s.step === 'roll') return 'Only the banish card can be played before rolling';
  return 'Not allowed right now';
}

function updateLongestRoad(s: GameState): void {
  const lengths = s.players.map((p) => longestRoadLength(s, p.id));
  s.longestRoad.lengths = lengths;
  const min = s.config.longestRoad.minLength;
  const best = Math.max(...lengths);
  const holder = s.longestRoad.holder;
  const leaders = s.players.filter((p) => lengths[p.id] === best && best >= min).map((p) => p.id);

  let next: PlayerId | null;
  if (holder !== null && lengths[holder] >= min && lengths[holder] === best) {
    next = holder; // the holder keeps it on a tie
  } else {
    next = leaders.length === 1 ? leaders[0] : null; // a tie sets the card aside
  }
  if (next !== holder) {
    s.longestRoad.holder = next;
    log(s, { kind: 'award', award: 'longestRoad', player: next });
  }
}

function updateLargestArmy(s: GameState): void {
  const me = s.players[s.currentPlayer];
  if (me.banishesCast < s.config.largestArmy.minBanishes) return;
  const holder = s.largestArmy;
  if (holder === me.id) return;
  if (holder === null || me.banishesCast > s.players[holder].banishesCast) {
    s.largestArmy = me.id;
    log(s, { kind: 'award', award: 'largestArmy', player: me.id });
  }
}

/** You can only win during your own turn. */
function checkWinner(s: GameState): void {
  if (s.turn === 0 || s.step === 'gameOver') return;
  const p = s.currentPlayer;
  if (victoryPoints(s, p, true) >= pointsToWin(s, p)) {
    s.winners = [p];
    s.endReason = 'points';
    s.step = 'gameOver';
    s.tradeOffer = null;
    log(s, { kind: 'win', player: p });
  }
}

/**
 * A rolled 7 marks the fog track. When it fills, the round plays out so that
 * everyone has had the same number of turns: the last turn is the one before
 * the first player's.
 */
function advanceFog(s: GameState): void {
  if (!s.config.fogClock || s.fogMarks >= s.config.fogTrack) return;
  s.fogMarks++;
  log(s, { kind: 'fogRises', marks: s.fogMarks, of: s.config.fogTrack });
  if (s.fogMarks === s.config.fogTrack) {
    const first = s.setup.order[0];
    s.lastTurnOf = (first - 1 + s.players.length) % s.players.length;
    log(s, { kind: 'fogClosed', lastPlayer: s.lastTurnOf });
  }
}

function endByFog(s: GameState): void {
  // The reason is set first: from here on a score counts what a pact adds at the fog.
  s.endReason = 'fog';
  s.winners = fogWinners(s);
  s.step = 'gameOver';
  s.tradeOffer = null;
  log(s, { kind: 'fogEnd', winners: s.winners, points: victoryPoints(s, s.winners[0], true) });
}
