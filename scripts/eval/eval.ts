// The bot eval: seats bots at seeded tables, then reports who wins and how
// each bot plays, so it is clear what to work on next.
//
//   npm run eval                                         every bot: the ladder, then a profile of each
//   npm run eval -- builder                              one bot against all the others, and its profile
//   npm run eval -- builder --vs random                  its profile when seated against three of another bot
//   npm run eval -- builder --games 200                  fewer games (the default is 1000 per matchup)
//   npm run eval -- builder --seed 7                     a different sample of boards and dice
//   npm run eval -- easy --set scroll=0.2,margin=0       the bot with some of its preset's numbers changed
//   npm run eval -- builder --rules no-powers            play under a rule variant
//   npm run eval -- builder --rules standard,no-powers   compare rule variants
//   npm run eval -- hard --card silence                  one seat holds that pact, the other three hold none
//   npm run eval -- hard --card silence --pact silence:bankRatio=3,noBargains=true    the same, with the pact's rules replaced for the run
//
// Bots are registered by name in bots.ts, rule variants in variants.ts. Game g
// of every matchup and every variant starts from the same seed, so two runs
// repeat exactly, and bots and rules are compared on the same boards, seats
// and coven deals. The dice match only until two games first differ.

import { DEFAULT_RULES, type PactRules } from '../../src/engine/config';
import { applyAction, createGame } from '../../src/engine/game';
import { actingPlayer } from '../../src/engine/legal';
import { PACTS, type Action, type GameState, type PactId } from '../../src/engine/types';
import { UsageError, type Host, type Reducer } from '../lib/host';
import { COVENS, makeRng, type Bot } from '../lib/players';
import { BOTS } from './bots';
import { Observer, type SeatGame } from './observe';
import { printLadder, printPactAlone, printProfile, printRulesCompared, printTargets, type Series } from './report';
import { VARIANTS, type Variant } from './variants';

interface Options {
  hero: string | null;
  vs: string | null;
  games: number;
  seed: number;
  rules: string[];
  /** A pact to measure alone: one seat holds it, and the other three hold none. */
  card: PactId | null;
  /** Pacts whose rules are replaced for this run, to try a boon or a price before it is written into the rules config. */
  pact: Partial<Record<PactId, PactRules>>;
  /** Settings to change on the profiled bot, for trying a tuning without editing its preset. */
  set: Record<string, number>;
}

/** Every rule a pact can carry. The type makes this list fail to compile when `PactRules` gains a rule it lacks. */
const PACT_FIELDS = Object.keys({
  bankRatio: true, bankRatioFor: true, neverTradesFor: true, noBargains: true, steals: true, stolenFrom: true, shadeProof: true, discardLimit: true,
  rerolls: true, overgrowth: true, overgrowthMaxHand: true, costs: true, awardPoints: true, yieldByNumber: true, academyYield: true, pieces: true,
  yieldByResource: true, keptFromBargains: true, fogPoints: true, extraPointsToWin: true, potionsForOneCard: true, potionsEndScrolls: true,
  emptyHandCard: true, boil: true, needsPeople: true,
} satisfies Record<keyof PactRules, true>);

const USAGE = `Usage: npm run eval [-- <bot>] [--vs <bot>] [--games <n>] [--seed <n>] [--set <name>=<n>[,...]] [--rules <variant>[,<variant>...]] [--card <pact>] [--pact <pact>:<rule>=<value>[,...]]
Bots: ${Object.keys(BOTS).join(', ')}
Rule variants: ${Object.keys(VARIANTS).join(', ')}
Pacts: ${PACTS.join(', ')}
Pact rules: ${PACT_FIELDS.join(', ')}`;

/**
 * `silence:bankRatio=3,noBargains=true` is the whole of Silence for this run. A dot goes into a rule
 * (`costs.road.wandwood=1`, `yieldByNumber.6=-1`, `boil.loss=0.5`) and a plus joins a list (`neverTradesFor=herbs+crystals`).
 */
function parsePact(text: string): [PactId, PactRules] {
  const [id, body = ''] = text.split(':');
  if (!(PACTS as readonly string[]).includes(id)) throw new UsageError(`There is no pact named "${id}".\n${USAGE}`);
  const rules: Record<string, unknown> = {};
  for (const pair of body.split(',').filter(Boolean)) {
    const [path, raw] = pair.split('=');
    const keys = (path ?? '').split('.');
    if (raw === undefined || !(PACT_FIELDS as readonly string[]).includes(keys[0])) throw new UsageError(`--pact takes <pact>:<rule>=<value> pairs, and "${pair}" is not one.\n${USAGE}`);
    const value = raw === 'true' ? true : raw === 'false' ? false : Number.isFinite(Number(raw)) ? Number(raw) : keys[0] === 'neverTradesFor' || keys[0] === 'keptFromBargains' ? raw.split('+') : raw;
    let at = rules;
    for (const key of keys.slice(0, -1)) at = (at[key] ??= {}) as Record<string, unknown>;
    at[keys[keys.length - 1]] = value;
  }
  return [id as PactId, rules as PactRules];
}

function parse(args: string[]): Options {
  const o: Options = { hero: null, vs: null, games: 1000, seed: 1, rules: ['standard'], card: null, pact: {}, set: {} };
  const known = (name: string) => {
    if (!(name in BOTS)) throw new UsageError(`There is no bot named "${name}".\n${USAGE}`);
    return name;
  };
  const whole = (flag: string, value: string | undefined) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1) throw new UsageError(`${flag} needs a whole number above zero.\n${USAGE}`);
    return n;
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--vs') o.vs = known(args[++i] ?? '');
    else if (arg === '--games') o.games = whole(arg, args[++i]);
    else if (arg === '--seed') o.seed = whole(arg, args[++i]);
    else if (arg === '--card') {
      const name = args[++i] ?? '';
      if (!(PACTS as readonly string[]).includes(name)) throw new UsageError(`There is no pact named "${name}".\n${USAGE}`);
      o.card = name as PactId;
    }
    else if (arg === '--pact') {
      const [id, rules] = parsePact(args[++i] ?? '');
      o.pact[id] = rules;
    }
    else if (arg === '--set') {
      for (const pair of (args[++i] ?? '').split(',')) {
        const [name, value] = pair.split('=');
        if (!name || value === undefined || !Number.isFinite(Number(value))) throw new UsageError(`--set takes name=number pairs.\n${USAGE}`);
        o.set[name] = Number(value);
      }
    } else if (arg === '--rules') {
      o.rules = (args[++i] ?? '').split(',');
      for (const name of o.rules) if (!(name in VARIANTS)) throw new UsageError(`There is no rule variant named "${name}".\n${USAGE}`);
      if (new Set(o.rules).size !== o.rules.length) throw new UsageError(`--rules names a variant twice.\n${USAGE}`);
    }
    else if (arg.startsWith('-') || o.hero !== null) throw new UsageError(USAGE);
    else o.hero = known(arg);
  }
  if (o.vs && !o.hero) throw new UsageError(`--vs needs a bot to profile.\n${USAGE}`);
  if (Object.keys(o.set).length > 0) {
    if (!o.hero) throw new UsageError(`--set needs a bot to change.\n${USAGE}`);
    const tuned = BOTS[o.hero].tuned;
    if (!tuned) throw new UsageError(`The ${o.hero} bot has no settings to change.`);
    tuned(o.set); // fails now, with the list of settings, if a name is wrong
  }
  if (o.card && (!o.hero || o.rules.length > 1)) throw new UsageError(`--card needs a bot to hold the pact, and one rule variant.\n${USAGE}`);
  if (o.vs && o.rules.length > 1) throw new UsageError(`Rule variants are compared with the same bot in every seat, so --vs does not apply.\n${USAGE}`);
  return o;
}

/** Plays one game with these bots in seat order and returns a record for every seat. */
function playGame(names: string[], table: Bot[], reduce: Reducer, variant: Variant, seed: number, alone?: { card: PactId; seat: number }): SeatGame[] {
  // Each seat has randomness of its own, so one bot's choices never shift another's luck.
  const rngs = names.map((_, seat) => makeRng((seed * 4 + seat) ^ 0x51ed270b));
  // Covens are dealt at random, so no coven is tied to a seat.
  const deal = makeRng(seed ^ 0x2c1b3c6d);
  const covens = [...COVENS];
  for (let i = covens.length - 1; i > 0; i--) {
    const j = Math.floor(deal() * (i + 1));
    [covens[i], covens[j]] = [covens[j], covens[i]];
  }

  // A pact measured alone is held by one seat, and the others hold none; otherwise the rules deal them.
  const pact = (seat: number) => (alone ? { pact: seat === alone.seat ? alone.card : null } : {});
  let s: GameState = createGame({ players: covens.map((coven, i) => ({ name: `P${i}`, color: '#000', coven, ...pact(i) })), seed, rules: variant.rules });
  const watch = new Observer(s);
  let actions = 0;
  while (s.step !== 'gameOver') {
    if (++actions > 50000) throw new Error(`Game ${seed} did not finish: a bot is going round in circles.`);
    const who = actingPlayer(s)!;
    const t0 = performance.now();
    const action: Action = table[who](s, who, rngs[who]);
    watch.decided(who, performance.now() - t0);
    watch.before(s, action);
    let next: GameState;
    try {
      next = reduce(s, action);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      throw new Error(`The ${names[who]} bot made an illegal move in game ${seed} (seat ${who}, step ${s.step}): ${JSON.stringify(action)}: ${why}`);
    }
    watch.after(s, next);
    s = next;
  }
  return watch.finish(s);
}

export function main(args: string[], host: Host): void {
  const o = parse(args);
  const names = Object.keys(BOTS);
  const started = performance.now();

  console.log(`Hexlands bot eval: ${o.games} seeded games per matchup, seed ${o.seed}, Node ${host.node}`);
  for (const name of names) console.log(`  ${name.padEnd(10)} ${BOTS[name].about}`);

  // `--set` changes the profiled bot wherever it sits as the hero; the bots it meets keep their presets.
  const changed = o.hero && Object.keys(o.set).length > 0 ? BOTS[o.hero].tuned!(o.set) : null;
  if (changed) console.log(`Settings changed on ${o.hero}: ${Object.entries(o.set).map(([k, v]) => `${k} = ${v}`).join(', ')}`);

  // `--pact` replaces a pact's rules under every variant played.
  const tried = Object.entries(o.pact) as [PactId, PactRules][];
  for (const [id, rules] of tried) console.log(`Pact rules tried: ${id} = ${JSON.stringify(rules)}`);

  // One series is `games` games of a hero against three of a rival, the hero's seat rotating.
  const play = (hero: string, rival: string, given: Variant): SeatGame[] => {
    const variant: Variant = tried.length === 0 ? given : { ...given, rules: { ...given.rules, pacts: { ...(given.rules?.pacts ?? DEFAULT_RULES.pacts), ...o.pact } } };
    const reduce = variant.wrap ? variant.wrap(applyAction) : applyAction;
    const heroBot = changed && hero === o.hero ? changed : BOTS[hero].bot;
    // With the same bot in every seat, a changed bot fills them all.
    const rivalBot = hero === rival ? heroBot : BOTS[rival].bot;
    const records: SeatGame[] = [];
    for (let g = 0; g < o.games; g++) {
      const heroSeat = g % 4;
      const names = [0, 1, 2, 3].map((seat) => (seat === heroSeat ? hero : rival));
      const table = [0, 1, 2, 3].map((seat) => (seat === heroSeat ? heroBot : rivalBot));
      const seats = playGame(names, table, reduce, variant, o.seed * 1_000_003 + g, o.card ? { card: o.card, seat: heroSeat } : undefined);
      if (hero === rival) records.push(...seats);
      else records.push(seats[heroSeat]);
    }
    return records;
  };

  // Several rule variants: put four of each bot at a table under each, and compare.
  if (o.rules.length > 1) {
    const bots = o.hero ? [o.hero] : names.filter((name) => BOTS[name].profile);
    for (const bot of bots) {
      const rows = o.rules.map((name) => ({ name, about: VARIANTS[name].about, records: play(bot, bot, VARIANTS[name]) }));
      printRulesCompared(bot, o.games, rows);
    }
    console.log(`\nDone in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
    return;
  }

  const variant = VARIANTS[o.rules[0]];
  if (o.rules[0] !== 'standard') console.log(`Rules: ${variant.about}`);

  // One pact alone: the hero holds it in a seat that rotates, against three of the rival (the same bot unless --vs says otherwise) with no pact.
  if (o.card) {
    const rival = o.vs ?? o.hero!;
    printPactAlone(o.card, o.hero!, rival, o.games, play(o.hero!, rival, variant));
    console.log(`\nDone in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
    return;
  }
  const played = new Map<string, Series>();
  const series = (hero: string, rival: string): Series => {
    const key = `${hero} ${rival}`;
    let found = played.get(key);
    if (!found) {
      found = { hero, rival, records: play(hero, rival, variant) };
      played.set(key, found);
    }
    return found;
  };

  const heroes = o.hero ? [o.hero] : names;
  const rivalsOf = (hero: string) => (o.vs ? [o.vs] : names).filter((name) => name !== hero);
  for (const hero of heroes) for (const rival of rivalsOf(hero)) series(hero, rival);
  printLadder([...played.values()]);
  printTargets([...played.values()], names);

  const rules = { target: DEFAULT_RULES.victoryPointsToWin, discardLimit: DEFAULT_RULES.discardLimit };
  for (const hero of heroes) {
    if (!o.hero && !BOTS[hero].profile) continue;
    const rival = o.vs ?? hero;
    const duels = [...played.values()].filter((x) => x.hero === hero && x.rival !== hero);
    printProfile({ hero, rival, games: o.games, ...rules }, series(hero, rival).records, duels);
  }

  console.log(`\nDone in ${((performance.now() - started) / 1000).toFixed(1)} s.`);
}
