import type { DevCardType, PactId, PotionId, Resource, ResourceBag, Terrain } from './types';

export type Costs = {
  road: Partial<ResourceBag>;
  settlement: Partial<ResourceBag>;
  city: Partial<ResourceBag>;
  devCard: Partial<ResourceBag>;
};

/**
 * What one pact changes for the player who holds it. Every field is optional
 * and independent, and the engine reads the fields, never a pact's name: a
 * new pact, or a new price on an old one, is a line of data in `pacts` below.
 */
export interface PactRules {
  /** The holder's bank trades cost this many cards, whatever they give. */
  bankRatio?: number;
  /** The holder's bank trades cost this many cards when they give this resource. */
  bankRatioFor?: Partial<Record<Resource, number>>;
  /** Resources the holder can never receive in a trade, from the bank or from a player. */
  neverTradesFor?: Resource[];
  /** The holder makes no offers to other players and can take none. */
  noBargains?: boolean;
  /** Rivals the Shade robs when the holder moves it: 1 without a pact, 0 for nobody. */
  steals?: number;
  /** Cards the Shade takes from the holder when it robs them: 1 without a pact. */
  stolenFrom?: number;
  /** The Shade does not stop the holder's tiles from paying. */
  shadeProof?: boolean;
  /** The holder discards on a Wild Surge only when holding more than this. */
  discardLimit?: number;
  /** Times in a game the holder may roll again after seeing their own roll. */
  rerolls?: number;
  /**
   * A roll that pays the holder nothing lets them take one card from a tile
   * they touch: after their 'own' roll only, or after 'any' player's. 'any'
   * was the first rule, under which its holder won 59% of four-player bot
   * games (see docs/BOT_DESIGN.md).
   */
  overgrowth?: 'own' | 'any';
  /** Overgrowth pays only while the holder has this many cards or fewer. */
  overgrowthMaxHand?: number;
  /** What the holder pays, where it differs from the price list. */
  costs?: Partial<Costs>;
  /** What an award scores for the holder, where it differs. */
  awardPoints?: { longestRoad?: number; largestArmy?: number };
  /** Cards added to what each of the holder's buildings is paid, by the number rolled. May be negative; a building is never paid less than nothing. */
  yieldByNumber?: Partial<Record<number, number>>;
  /** Cards one of the holder's Academies is paid: 2 without a pact. */
  academyYield?: number;
  /** Pieces the holder starts with, where they differ. */
  pieces?: Partial<{ roads: number; settlements: number; cities: number }>;
  /** Cards added to what each of the holder's buildings is paid, by the tile's resource. May be negative, as `yieldByNumber`. */
  yieldByResource?: Partial<Record<Resource, number>>;
  /** Resources the holder can neither give nor take in a bargain with another player. The bank still trades them. */
  keptFromBargains?: Resource[];
  /** Points added to the holder's score when the fog ends the game. */
  fogPoints?: number;
  /** Points the holder needs to win before the fog closes, on top of what everyone needs. */
  extraPointsToWin?: number;
  /** The holder brews a potion for one card of its recipe, whichever of them they choose. */
  potionsForOneCard?: boolean;
  /** Once the holder has brewed a potion, they can buy no Spell Scroll for the rest of the game. */
  potionsEndScrolls?: boolean;
  /** Ending a turn holding no cards lets the holder take one card of their choice from the bank. */
  emptyHandCard?: boolean;
  /**
   * The holder may boil one card on every `every`th turn of theirs. With
   * chance `loss` the card is lost; otherwise it becomes a card of another
   * resource, drawn at random.
   */
  boil?: { every: number; loss: number };
  /** A random deal gives this pact out only when at least this many seats are played by people: its boon or its price needs them. */
  needsPeople?: number;
}

/**
 * Every tunable rule lives here. A game stores its own copy, so variants
 * (e.g. 12-point games, no-adjacent-6/8 off) never need code changes.
 */
export interface RulesConfig {
  victoryPointsToWin: number;
  /** Players holding MORE than this many cards discard half on a 7. */
  discardLimit: number;
  bankPerResource: number;
  pieces: { roads: number; settlements: number; cities: number };
  costs: Costs;
  devDeck: Record<DevCardType, number>;
  longestRoad: { minLength: number; points: number };
  largestArmy: { minBanishes: number; points: number };
  terrainPool: Record<Terrain, number>;
  numberTokens: number[];
  /** Reshuffle number tokens until no two 6/8 tokens touch. */
  separateRedNumbers: boolean;
  shuffleHarbors: boolean;
  bankTradeRatio: number;
  /** Which dev cards may be played before rolling the dice. */
  devCardsBeforeRoll: 'banishOnly' | 'any';
  /** Max dev cards (excluding victory points) playable per turn. */
  devCardsPerTurn: number;
  /**
   * How players come by a pact. 'random' deals each player a different one
   * from `pactPool` when the game is made. 'coven' gives each coven the pact it always had
   * (Pyre, Undertow, Overgrowth, Omen), which is the game as it was before
   * pacts were dealt. 'none' plays without them.
   */
  pactDeal: 'random' | 'coven' | 'none';
  /** The pacts a random deal draws from. It needs at least one for each player. */
  pactPool: PactId[];
  /**
   * Whether a dealt pact is its holder's secret: each player reads only their
   * own, and all of them turn face up when the game ends. Off, the whole
   * table reads every pact from the start. A coven's own pact ('coven') is
   * never a secret, since the coven names it.
   */
  pactsSecret: boolean;
  /** What each pact changes (see PactRules). A pact left out of the pool keeps its line here, so it can be put back. */
  pacts: Record<PactId, PactRules>;
  /** The Cauldron. Potions use mostly the resources that pile up late in a game. */
  potions: boolean;
  potionRecipes: Record<PotionId, Partial<ResourceBag>>;
  /** Most potions one player may hold at once. */
  potionHoldLimit: number;
  potionsPerTurn: number;
  /** Raven's Gall: bank trade ratio for the rest of the turn. */
  gallRatio: number;
  /**
   * The Encroaching Fog: every rolled 7 adds a mark to the fog track. When the
   * track is full, the round plays out and the highest score wins.
   */
  fogClock: boolean;
  /** Marks until the fog closes. */
  fogTrack: number;
}

export const DEFAULT_RULES: RulesConfig = {
  victoryPointsToWin: 10,
  discardLimit: 7,
  bankPerResource: 19,
  pieces: { roads: 15, settlements: 5, cities: 4 },
  costs: {
    road: { wandwood: 1, runestone: 1 },
    settlement: { wandwood: 1, runestone: 1, feathers: 1, herbs: 1 },
    city: { herbs: 2, crystals: 3 },
    devCard: { feathers: 1, herbs: 1, crystals: 1 },
  },
  devDeck: { banish: 14, leyWeaving: 2, conjuration: 2, siphon: 2, relic: 5 },
  longestRoad: { minLength: 5, points: 2 },
  largestArmy: { minBanishes: 3, points: 2 },
  terrainPool: { woods: 4, quarry: 3, meadows: 4, gardens: 4, caverns: 3, mire: 1 },
  numberTokens: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  separateRedNumbers: true,
  shuffleHarbors: true,
  bankTradeRatio: 4,
  devCardsBeforeRoll: 'banishOnly',
  devCardsPerTurn: 1,
  pactDeal: 'random',
  pactsSecret: true,
  pactPool: [
    'pyre',
    'undertow',
    'overgrowth',
    'omen',
    'silence',
    'kinship',
    'wanderlust',
    'crookedBones',
    'hoard',
    'spire',
    'fogsworn',
    'stillroom',
    'greenfinger',
    'walledGarden',
    'emptyPocket',
  ],
  // The numbers were set by measurement: see "Pacts, measured" in docs/BOT_DESIGN.md.
  pacts: {
    // The four the covens used to own. Pyre and Overgrowth each gained a limit: as the covens had them, they won too often.
    pyre: { steals: 2, discardLimit: 5 },
    undertow: { bankRatio: 3 },
    overgrowth: { overgrowth: 'own', overgrowthMaxHand: 3 },
    omen: { rerolls: 2 },
    // Each of these is a boon, most of them with a price.
    silence: { bankRatio: 2, noBargains: true },
    kinship: { shadeProof: true, steals: 0, awardPoints: { largestArmy: 0 } },
    wanderlust: { costs: { road: { wandwood: 1 } }, awardPoints: { longestRoad: 1 } },
    crookedBones: { yieldByNumber: { 2: 2, 3: 2, 11: 2, 12: 2, 6: -1, 8: -1 } },
    hoard: { discardLimit: 10 },
    spire: { academyYield: 3, pieces: { cities: 2 } },
    fogsworn: { fogPoints: 2, extraPointsToWin: 1 },
    stillroom: { potionsForOneCard: true, potionsEndScrolls: true },
    greenfinger: { yieldByResource: { herbs: 1, runestone: -1 }, bankRatioFor: { herbs: 2 } },
    walledGarden: { yieldByResource: { herbs: 1 }, bankRatioFor: { herbs: 2 }, keptFromBargains: ['herbs'] },
    emptyPocket: { emptyHandCard: true, boil: { every: 2, loss: 0.3 }, discardLimit: 6 },
    // Left out of the pool: no trading boon made up for its price, and Walled Garden took its place.
    blight: { bankRatioFor: { crystals: 2 }, neverTradesFor: ['herbs'] },
  },
  potions: true,
  potionRecipes: {
    graveSalt: { wandwood: 1, runestone: 1 },
    ashwaterWard: { runestone: 1, feathers: 1 },
    ravensGall: { wandwood: 1, feathers: 1 },
    hexbindingInk: { feathers: 1, crystals: 1 },
  },
  potionHoldLimit: 2,
  potionsPerTurn: 1,
  gallRatio: 2,
  fogClock: true,
  fogTrack: 12,
};

/** The rules with one pact's line changed, for a variant or a test: `{ ...withPact('pyre', { steals: 3 }) }`. */
export function withPact(id: PactId, rules: PactRules, base: RulesConfig['pacts'] = DEFAULT_RULES.pacts): Pick<RulesConfig, 'pacts'> {
  return { pacts: { ...base, [id]: rules } };
}

export type GameLength = 'short' | 'standard' | 'long';

/** The lengths offered at setup: the points to win, and how long the fog takes to close. */
export const GAME_LENGTHS: Record<GameLength, Pick<RulesConfig, 'victoryPointsToWin' | 'fogTrack'>> = {
  short: { victoryPointsToWin: 8, fogTrack: 9 },
  standard: { victoryPointsToWin: 10, fogTrack: 12 },
  long: { victoryPointsToWin: 12, fogTrack: 15 },
};
