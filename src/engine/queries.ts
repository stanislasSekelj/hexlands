// Read-only rule queries. The reducer uses these for validation and the UI uses
// them for highlighting legal moves, so both always agree.

import { hasAll } from './bag';
import { TERRAIN_RESOURCE } from './board';
import type { Costs, PactRules } from './config';
import { RESOURCES } from './types';
import type { Building, DevCard, EdgeId, GameState, HexId, PlayerId, PotionId, Resource, ResourceBag, VertexId } from './types';

// ── Pacts ───────────────────────────────────────────────────────────────────
// A pact is read here and nowhere else: the reducer, the list of legal moves,
// the screen and the bots all ask these questions, so a pact that changes an
// answer changes it for all of them at once.

const NO_PACT: PactRules = {};

/** What the player's pact changes; nothing at all for a player without one. */
/** Whether pacts were dealt in secret and still are: each is read by its holder alone until the game ends. */
export function pactsSealed(s: GameState): boolean {
  return s.config.pactsSecret && s.config.pactDeal === 'random' && s.step !== 'gameOver';
}

export function pactRules(s: GameState, p: PlayerId): PactRules {
  const id = s.players[p].pact;
  return id === null ? NO_PACT : (s.config.pacts[id] ?? NO_PACT);
}

/** What the player pays for a purchase. */
export function costOf(s: GameState, p: PlayerId, item: keyof Costs): Partial<ResourceBag> {
  return pactRules(s, p).costs?.[item] ?? s.config.costs[item];
}

/** The player discards on a Wild Surge when holding more cards than this. */
export function discardLimit(s: GameState, p: PlayerId): number {
  return pactRules(s, p).discardLimit ?? s.config.discardLimit;
}

/** Cards one of the player's buildings is paid when a tile of this resource with this number is rolled. */
export function cardsPaid(s: GameState, p: PlayerId, number: number, kind: Building['kind'], resource: Resource): number {
  return cardsPaidUnder(pactRules(s, p), number, kind, resource);
}

/** The same, for the holder of a pact with these rules. */
export function cardsPaidUnder(pact: PactRules, number: number, kind: Building['kind'], resource: Resource): number {
  const base = kind === 'city' ? (pact.academyYield ?? 2) : 1;
  return Math.max(0, base + (pact.yieldByNumber?.[number] ?? 0) + (pact.yieldByResource?.[resource] ?? 0));
}

/** Whether the Shade, standing on this tile, stops it from paying the player. */
export function shadeBlocks(s: GameState, p: PlayerId, hex: HexId): boolean {
  return hex === s.shadeHex && !pactRules(s, p).shadeProof;
}

/** How many rivals the Shade robs when the player moves it. */
export function shadeSteals(s: GameState, p: PlayerId): number {
  return pactRules(s, p).steals ?? 1;
}

/** What an award scores for the player. */
export function awardPoints(s: GameState, p: PlayerId, award: 'longestRoad' | 'largestArmy'): number {
  return pactRules(s, p).awardPoints?.[award] ?? s.config[award].points;
}

/** Whether a trade may bring the player this resource, from the bank or from another player. */
export function mayTradeFor(s: GameState, p: PlayerId, resource: Resource): boolean {
  return !pactRules(s, p).neverTradesFor?.includes(resource);
}

/** Whether the player's pact lets them bargain with other players at all. */
export function mayBargain(s: GameState, p: PlayerId): boolean {
  return !pactRules(s, p).noBargains;
}

/** Whether a bargain with another player may carry this resource to or from the player. The bank is not a player. */
export function mayBargainOver(s: GameState, p: PlayerId, resource: Resource): boolean {
  return !pactRules(s, p).keptFromBargains?.includes(resource);
}

/** Whether the player's pact forbids them a trade with another player in which they would receive `receiving` and hand over `giving`. */
export function pactForbids(s: GameState, p: PlayerId, receiving: ResourceBag, giving: ResourceBag): boolean {
  if (!mayBargain(s, p)) return true;
  return RESOURCES.some((r) => (receiving[r] > 0 && !mayTradeFor(s, p, r)) || ((receiving[r] > 0 || giving[r] > 0) && !mayBargainOver(s, p, r)));
}

/** Points the player needs to win before the fog closes. */
export function pointsToWin(s: GameState, p: PlayerId): number {
  return s.config.victoryPointsToWin + (pactRules(s, p).extraPointsToWin ?? 0);
}

/** Whether the player may still buy Spell Scrolls: a pact can close them for good at the first potion brewed. */
export function mayBuyScrolls(s: GameState, p: PlayerId): boolean {
  return !(pactRules(s, p).potionsEndScrolls && s.players[p].hasBrewed);
}

/** Whether the player could buy a Spell Scroll now: the price, a scroll left in the deck, and no pact against it. */
export function canBuyScroll(s: GameState, p: PlayerId): boolean {
  return s.devDeck.length > 0 && mayBuyScrolls(s, p) && canAfford(s, p, 'devCard');
}

/** Whether ending the turn now would bring the player a card: their pact pays an empty hand, and the bank has a card to give. */
export function emptyHandPays(s: GameState, p: PlayerId): boolean {
  return !!pactRules(s, p).emptyHandCard && handSize(s, p) === 0 && RESOURCES.some((r) => s.bank[r] > 0);
}

/** Why the current player cannot boil a card now, or null if they can. Only a pact lets a player boil. */
export function cannotBoil(s: GameState): string | null {
  const me = s.players[s.currentPlayer];
  const boil = pactRules(s, me.id).boil;
  if (!boil) return 'Your pact does not boil cards';
  if (s.step !== 'actions') return 'Boil after rolling';
  // Turns of the game are counted, so a turn of this player's own is one round of the table.
  if (me.boiledOnTurn !== null && s.turn - me.boiledOnTurn < boil.every * s.players.length) {
    if (me.boiledOnTurn === s.turn) return 'You have boiled a card this turn';
    return boil.every === 2 ? 'You boiled a card on your last turn' : 'You boiled a card too lately';
  }
  if (handSize(s, me.id) === 0) return 'You hold no card to boil';
  return null;
}

/**
 * What a card the current player boils may become, each with its chance:
 * nothing at all (`null`, the card is lost), or a card of another resource
 * the bank still has.
 */
export function boilOutcomes(s: GameState, resource: Resource): { into: Resource | null; chance: number }[] {
  const loss = pactRules(s, s.currentPlayer).boil?.loss ?? 1;
  const others = RESOURCES.filter((r) => r !== resource && s.bank[r] > 0);
  if (others.length === 0 || loss >= 1) return [{ into: null, chance: 1 }];
  return [{ into: null, chance: loss }, ...others.map((into) => ({ into, chance: (1 - loss) / others.length }))];
}

/** Overgrowth: resources the player may claim after a roll that paid them nothing. */
export function overgrowthOptions(s: GameState, p: PlayerId): Resource[] {
  const out = new Set<Resource>();
  s.buildings.forEach((b, v) => {
    if (b?.owner !== p) return;
    for (const h of s.board.vertices[v].hexes) {
      const res = TERRAIN_RESOURCE[s.board.hexes[h].terrain];
      if (res && !shadeBlocks(s, p, h) && s.bank[res] > 0) out.add(res);
    }
  });
  return [...out];
}

// ── Placement ────────────────────────────────────────────────────────────────

/** Distance rule: the vertex is empty and no adjacent vertex has a building. */
export function satisfiesDistanceRule(s: GameState, v: VertexId): boolean {
  if (s.buildings[v]) return false;
  return s.board.vertices[v].neighbors.every((n) => !s.buildings[n]);
}

export function legalSetupSettlements(s: GameState): VertexId[] {
  return s.board.vertices.filter((v) => satisfiesDistanceRule(s, v.id)).map((v) => v.id);
}

export function legalSetupRoads(s: GameState): EdgeId[] {
  const v = s.setup.lastSettlement;
  if (v === null) return [];
  return s.board.vertices[v].edges.filter((e) => s.roads[e] === null);
}

/** A road may extend from a vertex if the player owns a building there, or owns
 *  an adjacent road and no opponent building sits on the vertex. */
function roadCanExtendFrom(s: GameState, p: PlayerId, v: VertexId, exceptEdge: EdgeId): boolean {
  const b = s.buildings[v];
  if (b) return b.owner === p;
  return s.board.vertices[v].edges.some((e) => e !== exceptEdge && s.roads[e] === p);
}

export function isLegalRoad(s: GameState, p: PlayerId, e: EdgeId): boolean {
  if (s.roads[e] !== null) return false;
  const [a, b] = s.board.edges[e].vertices;
  return roadCanExtendFrom(s, p, a, e) || roadCanExtendFrom(s, p, b, e);
}

export function legalRoads(s: GameState, p: PlayerId): EdgeId[] {
  if (s.players[p].piecesLeft.roads <= 0) return [];
  return s.board.edges.filter((e) => isLegalRoad(s, p, e.id)).map((e) => e.id);
}

export function isLegalSettlement(s: GameState, p: PlayerId, v: VertexId): boolean {
  if (!satisfiesDistanceRule(s, v)) return false;
  return s.board.vertices[v].edges.some((e) => s.roads[e] === p);
}

export function legalSettlements(s: GameState, p: PlayerId): VertexId[] {
  if (s.players[p].piecesLeft.settlements <= 0) return [];
  return s.board.vertices.filter((v) => isLegalSettlement(s, p, v.id)).map((v) => v.id);
}

export function legalCities(s: GameState, p: PlayerId): VertexId[] {
  if (s.players[p].piecesLeft.cities <= 0) return [];
  return s.board.vertices
    .filter((v) => s.buildings[v.id]?.owner === p && s.buildings[v.id]?.kind === 'settlement')
    .map((v) => v.id);
}

export function legalShadeHexes(s: GameState): HexId[] {
  return s.board.hexes.filter((h) => h.id !== s.shadeHex).map((h) => h.id);
}

/** Opponents with a building on the hex who hold at least one card and are not warded. */
export function stealCandidates(s: GameState, hex: HexId, thief: PlayerId): PlayerId[] {
  const owners = new Set<PlayerId>();
  for (const v of s.board.hexes[hex].vertices) {
    const b = s.buildings[v];
    if (b && b.owner !== thief && canBeRobbed(s, b.owner)) owners.add(b.owner);
  }
  return [...owners].sort((a, b) => a - b);
}

/** A player can lose a card to the Shade or to Hexbinding Ink: holds one and is not warded. */
export function canBeRobbed(s: GameState, p: PlayerId): boolean {
  return !s.players[p].warded && handSize(s, p) > 0;
}

// ── Potions ─────────────────────────────────────────────────────────────────

/** Rivals the current player could take a card from with Hexbinding Ink. */
export function inkTargets(s: GameState): PlayerId[] {
  return s.players.filter((p) => p.id !== s.currentPlayer && canBeRobbed(s, p.id)).map((p) => p.id);
}

/**
 * The cards of a potion's recipe, any one of which the player may pay to
 * brew it; empty for a player who pays the whole recipe, as everyone does
 * without a pact.
 */
export function brewPayments(s: GameState, p: PlayerId, potion: PotionId): Resource[] {
  if (!pactRules(s, p).potionsForOneCard) return [];
  const recipe = s.config.potionRecipes[potion];
  return RESOURCES.filter((r) => (recipe[r] ?? 0) > 0);
}

/** What the player pays to brew a potion: its recipe, or the one card of it they name where their pact brews for one. */
export function brewCost(s: GameState, p: PlayerId, potion: PotionId, pay?: Resource): Partial<ResourceBag> {
  return pay !== undefined && brewPayments(s, p, potion).includes(pay) ? { [pay]: 1 } : s.config.potionRecipes[potion];
}

/**
 * Why the current player can't brew this potion now, or null if they can.
 * `pay` is the one card a player whose pact brews for one card would give;
 * without it the question is whether they could brew with any.
 */
export function cannotBrew(s: GameState, potion: PotionId, pay?: Resource): string | null {
  const me = s.players[s.currentPlayer];
  if (!s.config.potions) return 'Potions are not part of this game';
  if (s.step !== 'actions') return 'Brew after rolling';
  if (me.potions.length >= s.config.potionHoldLimit) return `You can hold only ${s.config.potionHoldLimit} potions`;
  const single = brewPayments(s, me.id, potion);
  if (single.length === 0) {
    if (pay !== undefined) return 'Your pact does not brew for one card';
    if (!hasAll(me.resources, s.config.potionRecipes[potion])) return 'Not enough resources';
  } else if (pay === undefined) {
    if (!single.some((r) => me.resources[r] > 0)) return 'Not enough resources';
  } else {
    if (!single.includes(pay)) return 'That card is not in the recipe';
    if (me.resources[pay] < 1) return 'Not enough resources';
  }
  return null;
}

/** Why the current player can't drink this potion now, or null if they can. */
export function cannotDrink(s: GameState, potion: PotionId): string | null {
  const me = s.players[s.currentPlayer];
  if (!s.config.potions) return 'Potions are not part of this game';
  if (!me.potions.includes(potion)) return 'You have not brewed that potion';
  if (s.step !== 'actions') return 'Drink after rolling';
  if (s.potionsDrunkThisTurn >= s.config.potionsPerTurn) return 'One potion per turn';
  if (potion === 'hexbindingInk' && inkTargets(s).length === 0) return 'No rival has a card you can take';
  if (potion === 'ashwaterWard' && me.warded) return 'You are already warded';
  if (potion === 'ravensGall' && s.gallActive) return 'The Gall is already working this turn';
  return null;
}

// ── Economy ─────────────────────────────────────────────────────────────────

export function handSize(s: GameState, p: PlayerId): number {
  const r = s.players[p].resources;
  return r.wandwood + r.runestone + r.feathers + r.herbs + r.crystals;
}

export function canAfford(s: GameState, p: PlayerId, item: keyof Costs): boolean {
  return hasAll(s.players[p].resources, costOf(s, p, item));
}

/** Best ratio the player gets when giving this resource to the bank. */
export function tradeRatio(s: GameState, p: PlayerId, give: Resource): number {
  let ratio = s.config.bankTradeRatio;
  const pact = pactRules(s, p);
  if (pact.bankRatio !== undefined) ratio = Math.min(ratio, pact.bankRatio); // Undertow
  const forThis = pact.bankRatioFor?.[give];
  if (forThis !== undefined) ratio = Math.min(ratio, forThis);
  if (s.gallActive && p === s.currentPlayer) ratio = Math.min(ratio, s.config.gallRatio); // Raven's Gall
  for (const h of s.board.harbors) {
    const owns = h.vertices.some((v) => s.buildings[v]?.owner === p);
    if (!owns) continue;
    if (h.kind === 'any' || h.kind === give) ratio = Math.min(ratio, h.ratio);
  }
  return ratio;
}

export function isPlayable(s: GameState, card: DevCard): boolean {
  return card.type !== 'relic' && card.boughtOnTurn < s.turn;
}

/** Whether the current player may play a dev card of this type right now. */
export function canPlayDev(s: GameState, type: DevCard['type']): boolean {
  if (type === 'relic') return false;
  if (s.devCardPlayedThisTurn) return false;
  const p = s.players[s.currentPlayer];
  if (!p.devCards.some((c) => c.type === type && isPlayable(s, c))) return false;
  if (s.step === 'actions') return true;
  if (s.step === 'roll') return type === 'banish' || s.config.devCardsBeforeRoll === 'any';
  return false;
}

// ── Scoring ─────────────────────────────────────────────────────────────────

/**
 * Longest continuous road: a trail (no edge reused) through the player's
 * roads, which cannot pass *through* a vertex holding an opponent's building.
 */
export function longestRoadLength(s: GameState, p: PlayerId): number {
  const owned = new Set<EdgeId>();
  s.roads.forEach((owner, e) => owner === p && owned.add(e));
  if (owned.size === 0) return 0;

  const used = new Set<EdgeId>();
  let best = 0;

  const walk = (v: VertexId, length: number) => {
    if (length > best) best = length;
    for (const e of s.board.vertices[v].edges) {
      if (!owned.has(e) || used.has(e)) continue;
      const [a, b] = s.board.edges[e].vertices;
      const next = a === v ? b : a;
      used.add(e);
      const blocker = s.buildings[next];
      if (blocker && blocker.owner !== p) {
        if (length + 1 > best) best = length + 1;
      } else {
        walk(next, length + 1);
      }
      used.delete(e);
    }
  };

  const starts = new Set<VertexId>();
  owned.forEach((e) => s.board.edges[e].vertices.forEach((v) => starts.add(v)));
  starts.forEach((v) => walk(v, 0));
  return best;
}

export interface ScoreBreakdown {
  towers: number; // each worth 1
  academies: number; // each worth 2
  longestRoad: number; // award points
  largestArmy: number;
  relics: number; // hidden until the end
  fog: number; // points a pact adds when the fog ends the game, and only then
  total: number;
}

/** `atFog` counts the points a pact adds when the fog ends the game: by default, only once it has. */
export function scoreBreakdown(s: GameState, p: PlayerId, atFog: boolean = s.endReason === 'fog'): ScoreBreakdown {
  let towers = 0;
  let academies = 0;
  for (const b of s.buildings) {
    if (b?.owner !== p) continue;
    if (b.kind === 'city') academies++;
    else towers++;
  }
  const longestRoad = s.longestRoad.holder === p ? awardPoints(s, p, 'longestRoad') : 0;
  const largestArmy = s.largestArmy === p ? awardPoints(s, p, 'largestArmy') : 0;
  const relics = s.players[p].devCards.filter((c) => c.type === 'relic').length;
  const fog = atFog ? (pactRules(s, p).fogPoints ?? 0) : 0;
  return { towers, academies, longestRoad, largestArmy, relics, fog, total: towers + 2 * academies + longestRoad + largestArmy + relics + fog };
}

export function victoryPoints(s: GameState, p: PlayerId, includeHidden: boolean): number {
  const b = scoreBreakdown(s, p);
  return includeHidden ? b.total : b.total - b.relics;
}

/**
 * Who holds the valley when the fog closes: the most points, hidden Relics
 * and what a pact adds at the fog included; then the most Academies; a tie
 * after that is shared.
 */
export function fogWinners(s: GameState): PlayerId[] {
  const scored = s.players.map((p) => ({ id: p.id, ...scoreBreakdown(s, p.id, true) }));
  const top = Math.max(...scored.map((x) => x.total));
  const leaders = scored.filter((x) => x.total === top);
  const most = Math.max(...leaders.map((x) => x.academies));
  return leaders.filter((x) => x.academies === most).map((x) => x.id);
}
