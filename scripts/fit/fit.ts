// Fits the weights of the bots' position score to who went on to win.
//
//   npm run fit -- play <file> [--games <n>] [--seed <n>]   plays games between four Medium bots and writes down,
//                                                            at the start of every turn, what each player's position
//                                                            scores and how that score moves with each weight
//   npm run fit -- solve <file> [<file>...]                  reads those files and prints the weights that would have
//                                                            told the winner from the others best
//
// The method is the one chess programs call Texel tuning. The score of each
// player is turned into a chance of winning (the four chances add to 1), and
// the weights are moved until those chances fit the games' winners as well as
// they can. The score is treated as a straight line in each weight around its
// present value, so a large suggested change is a direction, not a number to
// trust. What it suggests still has to win games in `npm run eval`.

import { chooseAction, evaluate, MEDIUM, type Weights } from '../../src/bots';
import { actingPlayer, applyAction, createGame } from '../../src/engine';
import type { GameState } from '../../src/engine/types';
import { UsageError, type Host } from '../lib/host';
import { COVENS, makeRng } from '../lib/players';

/** The weights fitted: every one that is a single number. */
const NAMES = [
  'production',
  'productionCap',
  'variety',
  'harbor',
  'expansion',
  'expansionDecay',
  'hand',
  'handDecay',
  'card',
  'cardAtRisk',
  'scroll',
  'potion',
  'awardChase',
  'awardDecay',
  'rivalProduction',
  'rivalCard',
  'rivalPoints',
  'leaderFocus',
] as const;
type Name = (typeof NAMES)[number];

/** Things a player cannot change, fitted alongside so they do not pass for the effect of a weight: three covens and three seats. */
const CONTROLS = ['The Drowned Choir', 'The Thorn Covenant', 'The Hollow Stars', 'second seat', 'third seat', 'last seat'];

const PLAYERS = 4;
/** Numbers kept for one player at one moment: the score, how it moves with each weight, and the controls. */
const PER_PLAYER = 1 + NAMES.length + CONTROLS.length;
/** Numbers kept for one moment: the game, how far the fog has closed, each player's share of the win, then the players. */
const ROW = 2 + PLAYERS + PLAYERS * PER_PLAYER;

const BASE: Weights = MEDIUM.weights;
const stepFor = (name: Name) => 0.01 * (Math.abs(BASE[name]) + 0.1);

/** Plays one game between four Medium bots, calling `seen` at the start of every turn. Returns the final state. */
function playGame(seed: number, seen: (s: GameState) => void): GameState {
  // Seats, covens and randomness are dealt as `npm run eval` deals them.
  const rngs = Array.from({ length: PLAYERS }, (_, seat) => makeRng((seed * 4 + seat) ^ 0x51ed270b));
  const deal = makeRng(seed ^ 0x2c1b3c6d);
  const covens = [...COVENS];
  for (let i = covens.length - 1; i > 0; i--) {
    const j = Math.floor(deal() * (i + 1));
    [covens[i], covens[j]] = [covens[j], covens[i]];
  }
  let s: GameState = createGame({ players: covens.map((coven, i) => ({ name: `P${i}`, color: '#000', coven })), seed });
  let turn = -1;
  for (let n = 0; s.step !== 'gameOver'; n++) {
    if (n > 50000) throw new Error(`Game ${seed} did not finish`);
    if (s.step === 'roll' && s.turn !== turn) {
      turn = s.turn;
      seen(s);
    }
    const who = actingPlayer(s)!;
    s = applyAction(s, chooseAction(s, who, MEDIUM, rngs[who]));
  }
  return s;
}

function play(host: Host, file: string, games: number, seed: number): void {
  const rows: number[] = [];
  const t0 = performance.now();
  for (let g = 0; g < games; g++) {
    const id = seed * 100000 + g;
    const mine: number[][] = [];
    const end = playGame(id, (s) => {
      const fog = s.config.fogClock ? s.fogMarks / s.config.fogTrack : 0;
      const row = [id, fog, 0, 0, 0, 0];
      for (const p of s.players) {
        const base = evaluate(s, p.id, BASE);
        row.push(base);
        for (const name of NAMES) {
          const h = stepFor(name);
          row.push((evaluate(s, p.id, { ...BASE, [name]: BASE[name] + h }) - base) / h);
        }
        row.push(p.coven === 'drowned' ? 1 : 0, p.coven === 'thorn' ? 1 : 0, p.coven === 'hollow' ? 1 : 0, p.id === 1 ? 1 : 0, p.id === 2 ? 1 : 0, p.id === 3 ? 1 : 0);
      }
      mine.push(row);
    });
    for (const row of mine) {
      for (const w of end.winners) row[2 + w] = 1 / end.winners.length;
      rows.push(...row);
    }
  }
  host.writeNumbers(file, new Float32Array(rows));
  console.log(`${games} games, ${rows.length / ROW} moments, ${((performance.now() - t0) / 1000).toFixed(0)} s: ${file}`);
}

/** Solves A x = b for a symmetric positive matrix, by elimination. */
function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let top = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[top][c])) top = r;
    [M[c], M[top]] = [M[top], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let k = r + 1; k < n; k++) sum -= M[r][k] * x[k];
    x[r] = sum / M[r][r];
  }
  return x;
}

/**
 * The fit. Each player's chance of winning is the share of exp(their line)
 * among the four, the line being `scale × score + moves · change + controls`.
 * Returns the coefficients of that line, and how well the chances fit.
 */
function fit(data: Float32Array, keep: (game: number, fog: number) => boolean): { beta: number[]; fitBefore: number; fitAfter: number; moments: number } {
  const D = PER_PLAYER;
  const beta = new Array<number>(D).fill(0);
  beta[0] = 1;
  const ridge = 1e-6;
  let fitBefore = 0;
  let fitAfter = 0;
  let moments = 0;
  for (let iter = 0; iter < 25; iter++) {
    const grad = new Array<number>(D).fill(0);
    const hess = Array.from({ length: D }, () => new Array<number>(D).fill(0));
    let logLik = 0;
    moments = 0;
    const p = new Array<number>(PLAYERS).fill(0);
    const mean = new Array<number>(D).fill(0);
    for (let at = 0; at < data.length; at += ROW) {
      if (!keep(data[at], data[at + 1])) continue;
      moments++;
      let top = -Infinity;
      for (let i = 0; i < PLAYERS; i++) {
        let z = 0;
        const x = at + 2 + PLAYERS + i * D;
        for (let k = 0; k < D; k++) z += beta[k] * data[x + k];
        p[i] = z;
        if (z > top) top = z;
      }
      let sum = 0;
      for (let i = 0; i < PLAYERS; i++) sum += p[i] = Math.exp(p[i] - top);
      mean.fill(0);
      for (let i = 0; i < PLAYERS; i++) {
        p[i] /= sum;
        const won = data[at + 2 + i];
        if (won > 0) logLik += won * Math.log(p[i]);
        const x = at + 2 + PLAYERS + i * D;
        for (let k = 0; k < D; k++) {
          grad[k] += (won - p[i]) * data[x + k];
          mean[k] += p[i] * data[x + k];
        }
      }
      for (let i = 0; i < PLAYERS; i++) {
        const x = at + 2 + PLAYERS + i * D;
        for (let a = 0; a < D; a++) {
          const da = data[x + a] - mean[a];
          if (da === 0) continue;
          const row = hess[a];
          for (let b = a; b < D; b++) row[b] += p[i] * da * (data[x + b] - mean[b]);
        }
      }
    }
    for (let a = 0; a < D; a++) {
      for (let b = 0; b < a; b++) hess[a][b] = hess[b][a];
      hess[a][a] += ridge * moments;
    }
    if (iter === 0) fitBefore = logLik / moments;
    fitAfter = logLik / moments;
    const move = solveLinear(hess, grad);
    let size = 0;
    for (let k = 0; k < D; k++) {
      beta[k] += move[k];
      size += Math.abs(move[k]);
    }
    if (size < 1e-7) break;
  }
  return { beta, fitBefore, fitAfter, moments };
}

function solve(host: Host, files: string[]): void {
  const parts = files.map((f) => host.readNumbers(f));
  const data = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    data.set(p, at);
    at += p.length;
  }
  const games = new Set<number>();
  for (let i = 0; i < data.length; i += ROW) games.add(data[i]);
  console.log(`${games.size} games between four Medium bots, ${data.length / ROW} moments (the start of every turn)\n`);

  // The whole fit, the two halves of the games (to see how far a number can be trusted), and three stretches of the game.
  const cuts: [string, (game: number, fog: number) => boolean][] = [
    ['all', () => true],
    ['half A', (g) => g % 2 === 0],
    ['half B', (g) => g % 2 === 1],
    ['fog<1/3', (_, fog) => fog < 1 / 3],
    ['1/3-2/3', (_, fog) => fog >= 1 / 3 && fog < 2 / 3],
    ['fog>2/3', (_, fog) => fog >= 2 / 3],
  ];
  const fits = cuts.map(([, keep]) => fit(data, keep));
  const pad = (s: string, n: number) => s.padStart(n);
  console.log(`${'weight'.padEnd(18)}${pad('now', 8)}${cuts.map(([name]) => pad(name, 10)).join('')}`);
  NAMES.forEach((name, k) => {
    const cells = fits.map((f) => pad((BASE[name] + f.beta[1 + k] / f.beta[0]).toFixed(3), 10));
    console.log(`${name.padEnd(18)}${pad(BASE[name].toFixed(3), 8)}${cells.join('')}`);
  });
  console.log(`\n${'in points of score'.padEnd(26)}${cuts.map(([name]) => pad(name, 10)).join('')}`);
  CONTROLS.forEach((name, k) => {
    console.log(`${name.padEnd(26)}${fits.map((f) => pad((f.beta[1 + NAMES.length + k] / f.beta[0]).toFixed(2), 10)).join('')}`);
  });
  console.log(`\n${'scale'.padEnd(26)}${fits.map((f) => pad(f.beta[0].toFixed(3), 10)).join('')}`);
  console.log(`${'moments'.padEnd(26)}${fits.map((f) => pad(String(f.moments), 10)).join('')}`);
  console.log(`${'fit, score as it is'.padEnd(26)}${fits.map((f) => pad(f.fitBefore.toFixed(4), 10)).join('')}`);
  console.log(`${'fit, weights moved'.padEnd(26)}${fits.map((f) => pad(f.fitAfter.toFixed(4), 10)).join('')}`);
  console.log('\nFit is the average log of the chance given to the winner: -1.386 is a blind guess among four, 0 is certainty.');
  console.log('"Score as it is" uses a scale of 1; the gain from the scale alone is part of the difference.');
}

const USAGE = `Usage: npm run fit -- play <file> [--games <n>] [--seed <n>]
       npm run fit -- solve <file> [<file>...]`;

export function main(args: string[], host: Host): void {
  const [mode, ...rest] = args;
  if (mode === 'play') {
    let file = '';
    let games = 200;
    let seed = 1;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--games') games = Number(rest[++i]);
      else if (rest[i] === '--seed') seed = Number(rest[++i]);
      else file = rest[i];
    }
    if (!file || !Number.isInteger(games) || games < 1 || !Number.isInteger(seed)) throw new UsageError(USAGE);
    play(host, file, games, seed);
  } else if (mode === 'solve' && rest.length > 0) solve(host, rest);
  else throw new UsageError(USAGE);
}
