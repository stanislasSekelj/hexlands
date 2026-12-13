// All player-facing names, colors and descriptions. Rename anything here; the
// engine only knows the ids.

import type { Controller, CovenId, DevCardType, PactId, PotionId, Resource, Step, Terrain } from './engine';

export const GAME_TITLE = 'Hexlands';
export const GAME_SUBTITLE = 'A game of covens, curses and claimed ground';

/** The book of rules (rules.html), opened from the game in a tab of its own. */
export const RULES_URL = `${import.meta.env.BASE_URL}rules.html`;

/** color: on the dark board; ink: drawn on paper */
export const RESOURCE_INFO: Record<Resource, { name: string; color: string; ink: string }> = {
  wandwood: { name: 'Wandwood', color: '#6e8a5a', ink: '#3d5a2a' },
  runestone: { name: 'Runestone', color: '#a2764a', ink: '#7a4820' },
  feathers: { name: 'Feathers', color: '#c9c1ad', ink: '#5e5444' },
  herbs: { name: 'Herbs', color: '#7fae8f', ink: '#25664a' },
  crystals: { name: 'Mana Crystals', color: '#9a7be0', ink: '#55389a' },
};

export const TERRAIN_INFO: Record<Terrain, { name: string; base: string; dark: string; accent: string }> = {
  woods: { name: 'Whispering Woods', base: '#1d3024', dark: '#0e1a12', accent: '#35553f' },
  quarry: { name: 'Rune Quarry', base: '#45362d', dark: '#2a1f19', accent: '#c47a3c' },
  // The id stays 'meadows' so saved games keep working; the tile was renamed on 2026-12-11.
  meadows: { name: 'Hunting Grounds', base: '#56462a', dark: '#2f2513', accent: '#dccfb2' },
  gardens: { name: 'Moonlit Gardens', base: '#25413c', dark: '#142824', accent: '#c6dccf' },
  caverns: { name: 'Crystal Caverns', base: '#26232f', dark: '#15131b', accent: '#9a7be0' },
  mire: { name: 'Cursed Mire', base: '#2b2620', dark: '#1a1612', accent: '#5b513f' },
};

export const DEV_INFO: Record<DevCardType, { name: string; text: string }> = {
  banish: { name: 'Banishing Charm', text: 'Move the Shade and steal a card.' },
  leyWeaving: { name: 'Ley Weaving', text: 'Weave two Ley Lines for free.' },
  conjuration: { name: 'Conjuration', text: 'Take any 2 resources from the bank.' },
  siphon: { name: 'Siphon', text: 'Name a resource. Every rival gives you all of theirs.' },
  relic: { name: 'Ancient Relic', text: 'Worth 1 hidden point.' },
};

/** liquid: the brew's colour in its vial */
export const POTION_INFO: Record<PotionId, { name: string; text: string; liquid: string }> = {
  graveSalt: { name: 'Grave Salt', text: 'Move the Shade to any tile, without stealing.', liquid: '#d9d1bb' },
  ashwaterWard: {
    name: 'Ashwater Ward',
    text: 'Until your next turn, nothing can be taken from you: not by the Shade, Pyre, Siphon or Hexbinding Ink.',
    liquid: '#7d93a0',
  },
  ravensGall: { name: "Raven's Gall", text: 'Your bank trades are 2:1 for the rest of this turn.', liquid: '#4a3a5e' },
  hexbindingInk: { name: 'Hexbinding Ink', text: "Look at a rival's hand and take the card you want.", liquid: '#1f2c4f' },
};

/** color: light on the dark board; ink: written on paper, and the seal's wax */
export const COVEN_INFO: Record<CovenId, { name: string; color: string; ink: string }> = {
  ashen: { name: 'The Ashen Circle', color: '#c2412d', ink: '#8e2618' },
  drowned: { name: 'The Drowned Choir', color: '#2a9a96', ink: '#165c59' },
  thorn: { name: 'The Thorn Covenant', color: '#7c9a3c', ink: '#4a5f1d' },
  hollow: { name: 'The Hollow Stars', color: '#9467d1', ink: '#55368c' },
};

/** What the people at the table call the thing each player is dealt. */
export const PACT_WORD = { one: 'pact', many: 'pacts' } as const;

/**
 * A pact as its holder reads it: one sentence, the boon first and then its
 * price. The numbers in a sentence are the ones in the rules config
 * (`pacts` in src/engine/config.ts): change one there and reword it here.
 */
export const PACT_INFO: Record<PactId, { name: string; text: string }> = {
  pyre: { name: 'Pyre', text: 'When you move the Shade, steal from two rivals instead of one, but a Wild Surge makes you discard above 5 cards, not 7.' },
  undertow: { name: 'Undertow', text: 'Every bank trade is 3:1 for you.' },
  overgrowth: { name: 'Overgrowth', text: 'When your own roll (not 7) pays you nothing and you hold 3 cards or fewer, take 1 resource from a tile you touch.' },
  omen: { name: 'Omen', text: 'Twice per game, after rolling, you may reroll the dice.' },
  blight: { name: 'Blight', text: 'Your Mana Crystals trade with the bank at 2:1, but no trade can ever bring you Herbs.' },
  silence: { name: 'Silence', text: 'Every bank trade is 2:1 for you, but you make no bargains with other players.' },
  kinship: { name: 'Kinship', text: 'The Shade never stops your tiles from paying, but it steals nothing for you, and the title of Archmage is worth nothing to you.' },
  wanderlust: { name: 'Wanderlust', text: 'Your Ley Lines cost only 1 Wandwood, but the Great Ley Line is worth 1 point to you, not 2.' },
  crookedBones: { name: 'Crooked Bones', text: 'Your tiles numbered 2, 3, 11 and 12 pay two cards more, but your 6s and 8s pay one card fewer.' },
  hoard: { name: 'Hoard', text: 'A Wild Surge makes you discard only above 10 cards, not 7.' },
  spire: { name: 'Spire', text: 'Your Academies are paid 3 cards, not 2, but you can build only two of them.' },
  fogsworn: { name: 'Fogsworn', text: 'When the fog ends the game you count 2 points more, but to win before it closes you need 1 point more than your rivals do.' },
  stillroom: { name: 'Stillroom', text: 'A potion costs you one card of its recipe, whichever you choose, but once you have brewed a potion you can never buy a Spell Scroll again.' },
  greenfinger: { name: 'Greenfinger', text: 'Your Moonlit Gardens pay one card more and your Herbs trade with the bank at 2:1, but your Rune Quarries pay one card fewer.' },
  walledGarden: { name: 'Walled Garden', text: 'Your Moonlit Gardens pay one card more and your Herbs trade with the bank at 2:1, but no bargain with another player can give or bring you Herbs.' },
  emptyPocket: {
    name: 'Alchemist’s Empty Pocket',
    text: 'End your turn holding no cards and you take one of your choice. On every second turn you may boil a card: it becomes another kind, or boils away. But a Wild Surge makes you discard above 6 cards, not 7.',
  },
};

/**
 * Who plays a seat. `name` finishes the sentence "played by …"; `note` marks
 * a bot on the scoresheet; `level` is the one word the setup screen offers.
 */
export const CONTROLLER_INFO: Record<Controller, { name: string; note: string | null; level: string | null }> = {
  person: { name: 'a person', note: null, level: null },
  remote: { name: 'a friend', note: null, level: null },
  easy: { name: 'an easy bot', note: 'easy bot', level: 'easy' },
  medium: { name: 'a medium bot', note: 'medium bot', level: 'medium' },
  hard: { name: 'a hard bot', note: 'hard bot', level: 'hard' },
};

export const PIECE_INFO = {
  road: { name: 'Ley Line' },
  settlement: { name: 'Tower', plural: 'Towers' },
  city: { name: 'Academy', plural: 'Academies' },
  devCard: { name: 'Spell Scroll' },
} as const;

export const AWARD_INFO = {
  longestRoad: { name: 'Great Ley Line', text: 'Longest unbroken chain of Ley Lines (5+).' },
  largestArmy: { name: 'Archmage', text: 'Most Banishing Charms cast (3+).' },
} as const;

export const SHADE_NAME = 'the Shade';

export const STEP_HINT: Record<Step, string> = {
  setupSettlement: 'Raise a Tower on a free corner.',
  setupRoad: 'Draw a Ley Line from your new Tower.',
  roll: 'Cast the bones.',
  omen: 'Read the omen: keep this roll, or cast again?',
  overgrowth: 'Overgrowth claims its due.',
  discard: 'Wild Surge! Those holding too much must discard half.',
  moveShade: 'Send the Shade to a new tile.',
  steal: 'Choose whom the Shade robs.',
  actions: 'Build, trade, or end your turn.',
  freeRoads: 'Weave your free Ley Lines.',
  ink: 'The ink reads your rivals’ hands. Choose the card it takes.',
  emptyHand: 'An empty pocket fills itself. Choose the card it brings.',
  gameOver: 'The valley has a new master.',
};
