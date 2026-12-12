// The bots the eval knows by name. To evaluate a new bot, add a line here and
// run `npm run eval -- <name>`.

import { chooseAction, EASY, HARD, MEDIUM, type Preset } from '../../src/bots';
import { UsageError } from '../lib/host';
import { noPlanBuilder, randomMoves, type Bot } from '../lib/players';

export interface Entry {
  bot: Bot;
  about: string;
  /** Whether a plain `npm run eval` prints a full profile of it. */
  profile: boolean;
  /** The same bot with some of its settings changed, for `--set`. */
  tuned?: (settings: Record<string, number>) => Bot;
}

/** A preset with numbers replaced by name: any of its weights, or a number of its own such as `margin`. */
function withSettings(base: Preset, settings: Record<string, number>): Preset {
  const preset = { ...base, weights: { ...base.weights } };
  const own = preset as unknown as Record<string, unknown>;
  const weights = preset.weights as unknown as Record<string, unknown>;
  for (const [name, value] of Object.entries(settings)) {
    if (typeof weights[name] === 'number') weights[name] = value;
    else if (typeof own[name] === 'number') own[name] = value;
    else {
      const known = [...Object.keys(weights), ...Object.keys(own)].filter((k) => typeof (weights[k] ?? own[k]) === 'number');
      throw new UsageError(`The ${base.name} bot has no setting named "${name}". It has: ${known.join(', ')}`);
    }
  }
  return preset;
}

const real = (preset: Preset): Bot => (s, me, rnd) => chooseAction(s, me, preset, rnd);

export const BOTS: Record<string, Entry> = {
  random: { bot: randomMoves, about: 'picks uniformly among its legal moves', profile: false },
  builder: { bot: noPlanBuilder, about: 'builds the best thing it can afford, with no plan', profile: true },
  easy: { bot: real(EASY), about: 'the Easy preset of the real bot', profile: true, tuned: (settings) => real(withSettings(EASY, settings)) },
  medium: { bot: real(MEDIUM), about: 'the Medium preset: the whole position, and a whole turn planned', profile: true, tuned: (settings) => real(withSettings(MEDIUM, settings)) },
  hard: { bot: real(HARD), about: 'the Hard preset: Medium\'s planning, spending sooner and buying more scrolls', profile: true, tuned: (settings) => real(withSettings(HARD, settings)) },
  // The same two levels making no offers of their own, as they were before bots bargained: what a bargaining bot is measured against.
  'medium-quiet': { bot: real({ ...MEDIUM, offers: 0 }), about: 'Medium making no offers (it still answers them)', profile: false, tuned: (settings) => real(withSettings({ ...MEDIUM, offers: 0 }, settings)) },
  'hard-quiet': { bot: real({ ...HARD, offers: 0 }), about: 'Hard making no offers (it still answers them)', profile: false, tuned: (settings) => real(withSettings({ ...HARD, offers: 0 }, settings)) },
};

/** The win rates proposed in docs/BOT_DESIGN.md: one `hero` against three `rivals`. */
export const TARGETS: { hero: string; rivals: string; atLeast: number }[] = [
  { hero: 'easy', rivals: 'random', atLeast: 0.85 },
  { hero: 'easy', rivals: 'builder', atLeast: 0.4 },
  { hero: 'medium', rivals: 'easy', atLeast: 0.55 },
  { hero: 'hard', rivals: 'medium', atLeast: 0.45 },
  { hero: 'hard', rivals: 'easy', atLeast: 0.75 },
];
