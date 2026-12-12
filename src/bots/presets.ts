// The difficulty levels. Each is the same bot with different settings: what it
// values, how far it plans, and how often it strays from its best move. The
// numbers were found with `npm run eval -- <level> --vs <rival> --set
// <name>=<value>`, which tries a value without editing this file; the results
// are in docs/BOT_DESIGN.md.

import type { BotLevel } from '../engine/types';
import type { Preset } from './brain';
import type { Weights } from './evaluate';

/**
 * What a bot that understands the whole position values, in points. Tuned
 * with the choice noise off: a bot playing by these alone wins about 70% of
 * its games against three no-plan builders.
 */
const FULL: Weights = {
  production: 0.075,
  productionCap: 9,
  variety: 0.1,
  harbor: 1.5,
  expansion: 0.3,
  expansionDecay: 0.6,
  hand: 0.5,
  handDecay: 0.62,
  handRanks: [0.35, 0.15, 0.05],
  card: 0.03,
  cardAtRisk: 0.1,
  scroll: 0.15,
  potion: 0.05,
  ward: 0,
  awardChase: 0.25,
  awardDecay: 0.6,
  rivalProduction: 0.55,
  rivalCard: 0.02,
  rivalPoints: 0.3,
  leaderFocus: 0.25,
  locked: 1.5,
  barren: 2.5,
  lockedShort: 2,
  scrollsOpen: 1,
};

/**
 * Easy sees points, production, its own hand and its rivals. It is blind to
 * harbors, to variety and to the awards, sees only half of what room to grow
 * is worth, and takes one bank trade at a time. Among moves that look about
 * as good, it does not always take the best.
 */
export const EASY: Preset = {
  name: 'easy',
  weights: { ...FULL, harbor: 0, variety: 0, awardChase: 0, expansion: 0.15 },
  tradeDepth: 1,
  tradeBudget: 60,
  planBudget: 0,
  planDepth: 0,
  margin: 0.2,
  temperature: 0.07,
  beforeRoll: 0.2,
  omenReserve: 0.2,
  tradeMargin: 0,
  tradeGuard: 0,
  offers: 0,
  offerMargin: 0,
  offerBudget: 0,
};

/**
 * Medium sees the whole position and plans its whole turn: the builds,
 * scrolls, potions and bank trades its cards allow, in any order, ended where
 * the position is best. It always takes the best move it finds; once a bot
 * plans, even a little choice noise costs it more than the planning gains.
 *
 * Three weights differ from `FULL`, which was set for a bot that does not
 * plan: it chases the awards harder, cares more for room to grow, and less
 * for what its rivals produce. It also spends its Omens instead of saving them.
 *
 * It bargains: one offer a turn, a spare card for a card that opens a
 * purchase, and every offer made to it judged by the turn it would allow.
 */
export const MEDIUM: Preset = {
  name: 'medium',
  weights: { ...FULL, awardChase: 0.4, expansion: 0.45, rivalProduction: 0.3 },
  tradeDepth: 2,
  tradeBudget: 60,
  planBudget: 200,
  planDepth: 6,
  margin: 0,
  temperature: 0,
  beforeRoll: 0.2,
  omenReserve: 0.05,
  tradeMargin: 0.1,
  tradeGuard: 0,
  offers: 1,
  offerMargin: 0.05,
  offerBudget: 60,
};

/**
 * Hard is Medium's search with a different sense of what cards in the hand
 * are worth. Medium rates a hand by how near it is to a build and waits for
 * it; Hard rates that less, so it spends sooner, and what it spends on is
 * mostly scrolls: it buys about a third more of them and holds the Archmage
 * award half again as often. Against three Medium bots that wins it 29 games
 * in 100, where 25 is level. Looking further ahead won nothing more (see
 * docs/BOT_DESIGN.md, "How Hard's numbers were set").
 *
 * In a bargain it differs from Medium in three ways. A refusal is followed
 * by a second offer: two cards for the same one, or one card for another.
 * It trades with nobody two points from winning. And its margin for taking
 * an offer is lower because its score rates a hand lower, so the same trade
 * shows it a smaller gain; that leaves it as ready as Medium. (At 0.2 it
 * took fewer than one fair offer in a hundred.)
 */
export const HARD: Preset = {
  ...MEDIUM,
  name: 'hard',
  weights: { ...MEDIUM.weights, hand: 0.35 },
  tradeMargin: 0.07,
  tradeGuard: 2,
  offers: 2,
};

/** One preset for each level a seat can be given. */
export const PRESETS: Record<BotLevel, Preset> = { easy: EASY, medium: MEDIUM, hard: HARD };
