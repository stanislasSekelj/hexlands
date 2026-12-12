// Who must act, and everything they may do. Bots choose from this list, so a
// rule change reaches them through the engine and never has to be written twice.

import { emptyBag, hasAll } from './bag';
import {
  brewPayments,
  canAfford,
  canBuyScroll,
  cannotBoil,
  cannotBrew,
  cannotDrink,
  canPlayDev,
  inkTargets,
  legalCities,
  legalRoads,
  legalSettlements,
  legalSetupRoads,
  legalSetupSettlements,
  legalShadeHexes,
  mayTradeFor,
  overgrowthOptions,
  tradeRatio,
} from './queries';
import { POTIONS, RESOURCES, type Action, type GameState, type PlayerId, type ResourceBag } from './types';

/**
 * The player the game is waiting for, or null once it is over. That is usually
 * the current player, but a discard, an Overgrowth claim or an answer to a
 * trade offer can belong to someone else.
 */
export function actingPlayer(s: GameState): PlayerId | null {
  if (s.step === 'gameOver') return null;
  if (s.step === 'discard') return Number(Object.keys(s.pendingDiscards)[0]);
  if (s.step === 'overgrowth') return s.pendingOvergrowth[0];
  const offer = s.tradeOffer;
  if (offer) for (const p of s.players) if (offer.responses[p.id] === 'pending') return p.id;
  return s.currentPlayer;
}

/**
 * Whose move an action is. A discard, an Overgrowth claim and an answer to an
 * offer name their player; every other move belongs to the player whose turn
 * it is. A game played over a room uses this to turn away a move sent from the
 * wrong seat (see src/net).
 */
export function actionPlayer(s: GameState, action: Action): PlayerId {
  return 'player' in action ? action.player : s.currentPlayer;
}

/** Every way to discard `owed` cards from a hand. */
export function discardOptions(hand: ResourceBag, owed: number): ResourceBag[] {
  const out: ResourceBag[] = [];
  const bag = emptyBag();
  const fill = (i: number, left: number) => {
    const r = RESOURCES[i];
    if (i === RESOURCES.length - 1) {
      if (left > hand[r]) return;
      bag[r] = left;
      out.push({ ...bag });
      return;
    }
    for (let n = Math.min(left, hand[r]); n >= 0; n--) {
      bag[r] = n;
      fill(i + 1, left - n);
    }
  };
  fill(0, owed);
  return out;
}

/** Scrolls the current player may cast in this step, with every choice each one offers. */
function scrollActions(s: GameState, me: PlayerId, out: Action[]): void {
  if (canPlayDev(s, 'banish')) out.push({ type: 'playBanish' });
  if (canPlayDev(s, 'leyWeaving') && legalRoads(s, me).length > 0) out.push({ type: 'playLeyWeaving' });
  if (canPlayDev(s, 'conjuration')) {
    RESOURCES.forEach((a, i) => {
      for (const b of RESOURCES.slice(i)) {
        if (s.bank[a] >= (a === b ? 2 : 1) && s.bank[b] >= 1) out.push({ type: 'playConjuration', resources: [a, b] });
      }
    });
  }
  if (canPlayDev(s, 'siphon')) for (const r of RESOURCES) out.push({ type: 'playSiphon', resource: r });
}

/**
 * Every action `player` may take now; empty when the game is not waiting for
 * them. Two kinds are left out because their number has no useful bound:
 * `proposeTrade` (any bags at all), and the answers to someone else's turn
 * that the engine accepts at any time (`respondTrade` once answered,
 * `cancelTrade` by anyone but the proposer).
 */
export function legalActions(s: GameState, player: PlayerId | null = actingPlayer(s)): Action[] {
  const out: Action[] = [];
  if (player === null || s.step === 'gameOver') return out;

  if (s.step === 'discard') {
    const owed = s.pendingDiscards[player];
    if (owed) for (const resources of discardOptions(s.players[player].resources, owed)) out.push({ type: 'discard', player, resources });
    return out;
  }
  if (s.step === 'overgrowth') {
    if (s.pendingOvergrowth.includes(player)) {
      for (const resource of overgrowthOptions(s, player)) out.push({ type: 'claimOvergrowth', player, resource });
    }
    return out;
  }

  const offer = s.tradeOffer;
  if (offer && offer.responses[player] === 'pending') {
    if (hasAll(s.players[player].resources, offer.get)) out.push({ type: 'respondTrade', player, accept: true });
    out.push({ type: 'respondTrade', player, accept: false });
  }
  if (player !== s.currentPlayer) return out;

  switch (s.step) {
    case 'setupSettlement':
      for (const vertex of legalSetupSettlements(s)) out.push({ type: 'placeSetupSettlement', vertex });
      break;
    case 'setupRoad':
      for (const edge of legalSetupRoads(s)) out.push({ type: 'placeSetupRoad', edge });
      break;
    case 'roll':
      out.push({ type: 'rollDice' });
      scrollActions(s, player, out);
      break;
    case 'omen':
      out.push({ type: 'resolveOmen', reroll: false });
      if (s.players[player].omensLeft > 0) out.push({ type: 'resolveOmen', reroll: true });
      break;
    case 'moveShade':
      for (const hex of legalShadeHexes(s)) out.push({ type: 'moveShade', hex });
      break;
    case 'steal':
      for (const victim of s.stealCandidates) out.push({ type: 'steal', victim });
      break;
    case 'freeRoads':
      for (const edge of legalRoads(s, player)) out.push({ type: 'buildRoad', edge });
      break;
    case 'emptyHand':
      for (const resource of RESOURCES) if (s.bank[resource] > 0) out.push({ type: 'fillEmptyHand', resource });
      break;
    case 'ink':
      for (const victim of inkTargets(s)) {
        for (const resource of RESOURCES) if (s.players[victim].resources[resource] > 0) out.push({ type: 'takeWithInk', victim, resource });
      }
      break;
    case 'actions': {
      if (canAfford(s, player, 'city')) for (const vertex of legalCities(s, player)) out.push({ type: 'buildCity', vertex });
      if (canAfford(s, player, 'settlement')) for (const vertex of legalSettlements(s, player)) out.push({ type: 'buildSettlement', vertex });
      if (canAfford(s, player, 'road')) for (const edge of legalRoads(s, player)) out.push({ type: 'buildRoad', edge });
      if (canBuyScroll(s, player)) out.push({ type: 'buyDevCard' });
      scrollActions(s, player, out);
      const hand = s.players[player].resources;
      for (const potion of POTIONS) {
        if (cannotBrew(s, potion) === null) {
          // A pact that brews for one card of the recipe makes each card its holder could pay a move of its own.
          const single = brewPayments(s, player, potion);
          if (single.length === 0) out.push({ type: 'brewPotion', potion });
          else for (const pay of single) if (hand[pay] > 0) out.push({ type: 'brewPotion', potion, pay });
        }
        if (cannotDrink(s, potion) === null) out.push({ type: 'drinkPotion', potion });
      }
      if (cannotBoil(s) === null) for (const resource of RESOURCES) if (hand[resource] > 0) out.push({ type: 'boil', resource });
      for (const give of RESOURCES) {
        if (hand[give] < tradeRatio(s, player, give)) continue;
        for (const get of RESOURCES) if (get !== give && s.bank[get] > 0 && mayTradeFor(s, player, get)) out.push({ type: 'bankTrade', give, get });
      }
      if (offer && offer.from === player) {
        for (const p of s.players) if (offer.responses[p.id] === 'accepted') out.push({ type: 'confirmTrade', with: p.id });
        out.push({ type: 'cancelTrade' });
      }
      out.push({ type: 'endTurn' });
      break;
    }
    default:
      break;
  }
  return out;
}
