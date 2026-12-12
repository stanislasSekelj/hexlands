// The engine benchmark behind the numbers in docs/BOT_DESIGN.md.
// Run it with `npm run bench` (or `npm run bench -- 200` for a quick pass).
//
// Game outcomes are seeded, so the shares and averages repeat exactly on any
// machine. The timings depend on the machine; their ratios are what matter.

import { applyAction, createGame } from '../../src/engine/game';
import * as Q from '../../src/engine/queries';
import type { Action, GameState } from '../../src/engine/types';
import { chooseAction, EASY, evaluate, MEDIUM, type Trace } from '../../src/bots';
import { copyState } from '../../src/engine/copy';
import { actingPlayer } from '../../src/engine/legal';
import { UsageError, type Host, type Reducer } from '../lib/host';
import { COVENS, makeRng, noPlanBuilder, randomMoves, type Bot, type Rng } from '../lib/players';

// ── Playing games ───────────────────────────────────────────────────────────

/** One game. All seats share one RNG, which keeps these outcomes the ones quoted in the design note. */
function playGame(table: Bot[], step: Reducer, seed: number, rnd: Rng): { end: GameState; actions: number } {
  let s = createGame({ players: COVENS.map((coven, i) => ({ name: `P${i}`, color: '#000', coven })), seed });
  let actions = 0;
  while (s.step !== 'gameOver') {
    if (++actions > 50000) throw new Error(`Game ${seed} did not finish`);
    const who = actingPlayer(s)!;
    s = step(s, table[who](s, who, rnd));
  }
  return { end: s, actions };
}

const four = (bot: Bot) => [bot, bot, bot, bot];
const topPoints = (s: GameState) => Math.max(...s.players.map((p) => Q.victoryPoints(s, p.id, true)));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Wraps a reducer to time each action from turn 20 on, keeping some of the states it produces. */
function stopwatch(reduce: Reducer, samples?: GameState[]) {
  const watch = {
    ms: 0,
    count: 0,
    step: (s: GameState, a: Action): GameState => {
      if (s.turn < 20) return reduce(s, a);
      const t0 = performance.now();
      const next = reduce(s, a);
      watch.ms += performance.now() - t0;
      watch.count++;
      if (samples && watch.count % 40 === 0 && samples.length < 400) samples.push(next);
      return next;
    },
  };
  return watch;
}

function deepFreeze(x: unknown): void {
  if (x === null || typeof x !== 'object' || Object.isFrozen(x)) return;
  Object.freeze(x);
  for (const v of Object.values(x)) deepFreeze(v);
}

// ── Reporting ───────────────────────────────────────────────────────────────

const us = (microseconds: number) => `${microseconds < 10 ? microseconds.toFixed(2) : microseconds.toFixed(0)} µs`;
const pct = (share: number) => `${(100 * share).toFixed(1)}%`;
const row = (label: string, value: string) => console.log(`  ${label.padEnd(50)} ${value.padStart(10)}`);
const heading = (text: string) => console.log(`\n${text}`);

// Results stay referenced for a moment, so the engine can't skip the work being timed.
const keep: unknown[] = new Array(64);

function timeEach<T>(label: string, items: T[], fn: (item: T) => unknown, reps: number): void {
  let n = 0;
  for (const item of items) keep[n++ & 63] = fn(item); // warm-up
  const t0 = performance.now();
  for (let r = 0; r < reps; r++) for (const item of items) keep[n++ & 63] = fn(item);
  row(label, us(((performance.now() - t0) * 1000) / (reps * items.length)));
}

// ── The benchmark ───────────────────────────────────────────────────────────

export function main(args: string[], { node }: Host): void {
  const games = Number(args[0] ?? 2000);
  if (args.length > 1 || !Number.isInteger(games) || games < 1) {
    throw new UsageError('Usage: npm run bench [-- <games per policy>]');
  }
  console.log(`Hexlands engine benchmark, Node ${node}`);

  const policies: [string, Bot][] = [
    ['random moves', randomMoves],
    ['no-plan builder', noPlanBuilder],
  ];
  const seeded = (policy: Bot, step: Reducer, seed0: number, g: number) =>
    playGame(four(policy), step, seed0 + g, makeRng(seed0 + g * 7919));
  const TIMED_GAMES = 40;

  // The order matters. The frozen-state check comes last: frozen states look
  // different to the JIT, and once the engine's code has met them every later
  // timing runs two to three times slower.

  // Let the JIT settle before timing anything.
  for (const [, policy] of policies) for (let g = 0; g < 20; g++) seeded(policy, applyAction, 9000, g);

  // 1. How games end when all four seats play the same way.
  heading(`How games end: ${games} seeded games per policy`);
  console.log(`  ${'four players of'.padEnd(18)}${'fog endings'.padStart(12)}${'turns'.padStart(8)}${"winner's points".padStart(17)}${'games/s'.padStart(9)}`);
  for (const [name, policy] of policies) {
    let fog = 0;
    const turns: number[] = [];
    const top: number[] = [];
    const t0 = performance.now();
    for (let g = 0; g < games; g++) {
      const { end } = seeded(policy, applyAction, 1000, g);
      if (end.endReason === 'fog') fog++;
      turns.push(end.turn);
      top.push(topPoints(end));
    }
    const perSecond = games / ((performance.now() - t0) / 1000);
    console.log(
      `  ${name.padEnd(18)}${pct(fog / games).padStart(12)}${mean(turns).toFixed(1).padStart(8)}${mean(top).toFixed(2).padStart(17)}${perSecond.toFixed(0).padStart(9)}`,
    );
  }

  // 2. One no-plan builder against three random players, its seat rotating.
  heading(`Baseline: one no-plan builder against three random players, ${games} seeded games`);
  let wins = 0;
  for (let g = 0; g < games; g++) {
    const seat = g % 4;
    const table = [0, 1, 2, 3].map((i) => (i === seat ? noPlanBuilder : randomMoves));
    const { end } = playGame(table, applyAction, 200000 + g, makeRng(31 + g));
    if (end.winners.includes(seat)) wins += 1 / end.winners.length; // a shared win counts as a share
  }
  row('the builder wins', pct(wins / games));

  // 3. One action, timed from turn 20 on.
  const samples: GameState[] = [];
  const speed: [string, string][] = [];
  for (const [name, policy] of policies) {
    const watch = stopwatch(applyAction, policy === noPlanBuilder ? samples : undefined);
    for (let g = 0; g < TIMED_GAMES; g++) seeded(policy, watch.step, 1000, g);
    speed.push([`applyAction (${name})`, us((watch.ms * 1000) / watch.count)]);
  }
  heading(`One action: ${TIMED_GAMES} seeded games per policy, actions from turn 20 on`);
  for (const [label, value] of speed) row(label, value);

  // 4. What copying a state costs, against what the reducer used before.
  heading(`Copying a state: ${samples.length} mid-game states, log of ${mean(samples.map((s) => s.log.length)).toFixed(0)} events on average`);
  const emptyLog = samples.map((s) => ({ ...s, log: [] }));
  timeEach('copyState, as the reducer does it', samples, copyState, 2000);
  timeEach('copyState with an empty log', emptyLog, copyState, 2000);
  timeEach('structuredClone, as the reducer did it before', samples, (s) => structuredClone(s), 20);
  timeEach('structuredClone without the board and the log', samples, (s) => structuredClone({ ...s, board: undefined, log: [] }), 20);

  // 5. What a bot pays to score a position, and two of the queries it leans on.
  heading('Scoring a position, per state');
  timeEach("one evaluation, with Easy's weights", samples, (s) => evaluate(s, s.currentPlayer, EASY.weights), 500);
  timeEach('Ley Line lengths, all four players', samples, (s) => s.players.map((p) => Q.longestRoadLength(s, p.id)), 200);
  timeEach('legal Ley Lines and corners, all four players', samples, (s) => s.players.map((p) => [Q.legalRoads(s, p.id), Q.legalSettlements(s, p.id)]), 200);

  // 6. What planning a whole turn costs: four Medium bots, every decision in their action step.
  // The bot plans again before each move, so one turn is several plans.
  const scored: number[] = [];
  const took: number[] = [];
  let cut = 0;
  for (let g = 0; g < TIMED_GAMES; g++) {
    const rnd = makeRng(5000 + g * 7919);
    let s = createGame({ players: COVENS.map((coven, i) => ({ name: `P${i}`, color: '#000', coven })), seed: 5000 + g });
    while (s.step !== 'gameOver') {
      const trace: Trace = { scored: 0, cut: false };
      const t0 = performance.now();
      const action = chooseAction(s, actingPlayer(s)!, MEDIUM, rnd, trace);
      if (trace.scored > 0) {
        took.push(performance.now() - t0);
        scored.push(trace.scored);
        if (trace.cut) cut++;
      }
      s = applyAction(s, action);
    }
  }
  const sorted = [...scored].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  heading(`Planning a turn: four Medium bots, ${TIMED_GAMES} seeded games, a budget of ${MEDIUM.planBudget} positions`);
  row('plans made per game, all four bots', (scored.length / TIMED_GAMES).toFixed(0));
  row('positions scored per plan, on average', mean(scored).toFixed(0));
  row('half the plans score at most', String(at(0.5)));
  row('19 plans in 20 score at most', String(at(0.95)));
  row('the largest plan scores', String(sorted[sorted.length - 1]));
  row('plans cut short by the budget', pct(cut / scored.length));
  row('time per plan, on average', `${mean(took).toFixed(2)} ms`);
  row('time for the slowest plan', `${Math.max(...took).toFixed(0)} ms`);

  // 7. Whole games with every earlier state frozen: an edit in place to anything a copy shares would throw.
  let frozenGames = 0;
  let frozenError = '';
  try {
    for (; frozenGames < TIMED_GAMES; frozenGames++) {
      seeded(noPlanBuilder, (s, a) => (deepFreeze(s), applyAction(s, a)), 1000, frozenGames);
    }
  } catch (e) {
    frozenError = e instanceof Error ? e.message : String(e);
  }
  heading('Safety of the copy');
  row('games played with every earlier state frozen', frozenError ? 'FAILED' : `${frozenGames} of ${TIMED_GAMES}`);
  if (frozenError) console.log(`  The copy shares something the reducer edits: ${frozenError}`);
}
