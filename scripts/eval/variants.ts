// Rule variants the eval can play, to measure a rule change before deciding on
// it. Pick one with `--rules <name>`, or compare several with
// `--rules standard,<name>,<name>`.
//
// A variant changes the rules in one of two ways. `rules` overrides values the
// rules config already has. `wrap` is for a rule the config cannot switch yet:
// it wraps the reducer and edits the state it returns, so the engine stays
// untouched while the idea is only being measured. A variant that is adopted
// should move into the engine as a config value, and its `wrap` be deleted.

import { DEFAULT_RULES, withPact, type RulesConfig } from '../../src/engine/config';
import type { PlayerId } from '../../src/engine/types';
import type { Reducer } from '../lib/host';

export interface Variant {
  about: string;
  rules?: Partial<RulesConfig>;
  wrap?: (reduce: Reducer) => Reducer;
}

/**
 * Overgrowth pays only when `allow` says so. With the pact set to 'any' the
 * engine offers the claim after every roll that gave its holder nothing;
 * this withdraws the offer before anyone acts on it, which is what a narrower
 * rule would do.
 */
function overgrowthWhen(allow: (sum: number, claimant: PlayerId, roller: PlayerId) => boolean) {
  return (reduce: Reducer): Reducer =>
    (prev, action) => {
      const next = reduce(prev, action);
      if (next.step !== 'overgrowth' || prev.step === 'overgrowth' || !next.dice) return next;
      const sum = next.dice[0] + next.dice[1];
      const pending = next.pendingOvergrowth.filter((p) => allow(sum, p, next.currentPlayer));
      if (pending.length === next.pendingOvergrowth.length) return next;
      return { ...next, pendingOvergrowth: pending, step: pending.length > 0 ? 'overgrowth' : 'actions' };
    };
}

/** The game as it was before pacts were dealt: each coven holds the pact it always had. */
const COVEN = { pactDeal: 'coven' } as const;

export const VARIANTS: Record<string, Variant> = {
  standard: { about: 'the rules as they are (each player is dealt a pact at random from the pool)' },
  'no-powers': {
    about: 'no pacts at all (a control: every seat and coven should win 25%)',
    rules: { pactDeal: 'none' },
  },
  covens: {
    about: 'each coven holds the pact it always had: Pyre, Undertow, Overgrowth, Omen (the game before pacts were dealt)',
    rules: COVEN,
  },
  'every-pact': {
    about: 'pacts dealt from every pact there is, the ones left out of the pool included',
    rules: { pactPool: Object.keys(DEFAULT_RULES.pacts) as RulesConfig['pactPool'] },
  },

  // Undertow at other ratios: a number in the rules config, changed with no
  // change to any bot. They show how a bot's play follows a rule.
  'undertow-2': {
    about: 'covens, with Undertow trading with the bank at 2:1 instead of 3:1',
    rules: { ...COVEN, ...withPact('undertow', { bankRatio: 2 }) },
  },
  'undertow-4': {
    about: 'covens, with Undertow trading at 4:1, the same as everyone (the Drowned Choir with no power)',
    rules: { ...COVEN, ...withPact('undertow', { bankRatio: 4 }) },
  },

  // Overgrowth rules that were measured on 11 December 2026 and not adopted.
  // They stay so the table in docs/BOT_DESIGN.md can be reproduced.
  'overgrowth-any-roll': {
    about: "covens, with Overgrowth on every player's empty roll (the first rule)",
    rules: { ...COVEN, ...withPact('overgrowth', { overgrowth: 'any' }) },
  },
  'overgrowth-6-8': {
    about: "covens, with Overgrowth on every player's roll of 6 or 8",
    rules: { ...COVEN, ...withPact('overgrowth', { overgrowth: 'any' }) },
    wrap: overgrowthWhen((sum) => sum === 6 || sum === 8),
  },
  'overgrowth-5-9': {
    about: "covens, with Overgrowth on every player's roll of 5, 6, 8 or 9",
    rules: { ...COVEN, ...withPact('overgrowth', { overgrowth: 'any' }) },
    wrap: overgrowthWhen((sum) => sum >= 5 && sum <= 9),
  },
  'overgrowth-off': {
    about: 'covens, with Overgrowth never paying (the Thorn Covenant with no power)',
    rules: { ...COVEN, ...withPact('overgrowth', {}) },
  },

  // Each of the other powers switched off alone, to see what it is worth.
  'pyre-off': {
    about: 'covens, with Pyre stealing one card, as everyone does (the Ashen Circle with no power)',
    rules: { ...COVEN, ...withPact('pyre', {}) },
  },
  'omen-off': {
    about: 'covens, with no Omen rerolls (the Hollow Stars with no power)',
    rules: { ...COVEN, ...withPact('omen', {}) },
  },
};
