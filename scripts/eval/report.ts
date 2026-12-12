// Turns the seat records of an eval run into text: a ladder of win rates, a
// profile of how a bot plays, and a short list of what stands out.

import { COVEN_INFO, PACT_INFO, POTION_INFO, RESOURCE_INFO } from '../../src/content';
import { PACTS, POTIONS, RESOURCES, type PactId } from '../../src/engine/types';
import { COVENS } from '../lib/players';
import { TARGETS } from './bots';
import { CHECKPOINTS, type SeatGame } from './observe';

// ── Rules of thumb ──────────────────────────────────────────────────────────
// The lines under "What stands out" come from these thresholds. They are
// judgment calls, not measurements: tune them as the bots get better.

const RULES = {
  /** Affordable Academies or Towers left unbuilt, per game. */
  missedBuilds: 0.05,
  /** Cards lost to Wild Surge discards per game: at most this is fine, at least this is a problem. */
  discards: { fine: 1.5, problem: 4 },
  /** Cards still in hand when the game ends. */
  leftover: { fine: 3, problem: 6 },
  /** Share of a bot's games against itself that the fog ends. */
  fogEndings: { fine: 0.2, problem: 0.4 },
  /** Ley Lines built for each Tower added after setup. Two are the least the distance rule allows. */
  leyLinesPerTower: { fine: 3, problem: 4.5 },
  /** Academies built per game. */
  academies: { fine: 2, problem: 1 },
  /** Share of earned cards given away as the premium on bank trades. */
  bankPremium: 0.15,
  /** Shade moves: shares of all moves. */
  shadeOnSelf: 0.01,
  shadeOnNoRival: 0.05,
  shadeOnLeader: { fine: 0.6, problem: 0.4 },
  /** Rival production blocked, as a share of what the best tile offered. */
  shadeBlock: { fine: 0.85, problem: 0.6 },
  /** Castable scrolls still in hand at the end, per game. */
  scrollsUncast: 0.5,
  /** Dots of the opening corners, as a share of the best corner available at each pick. */
  opening: { fine: 0.92, problem: 0.8 },
  /** Average time per decision, in milliseconds (the design note's ceiling for Hard). */
  decisionMs: 200,
  /** How many standard errors a seat or coven must sit from level before it is called out. */
  balanceZ: 2.58,
};

// ── Small helpers ───────────────────────────────────────────────────────────

type Pick = (r: SeatGame) => number;
const sum = (rs: SeatGame[], f: Pick) => rs.reduce((n, r) => n + f(r), 0);
const avg = (rs: SeatGame[], f: Pick) => sum(rs, f) / rs.length;
const share = (rs: SeatGame[], part: Pick, whole: Pick) => sum(rs, part) / sum(rs, whole);
const cards = (bag: Record<string, number>) => Object.values(bag).reduce((a, b) => a + b, 0);

const n1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const n2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '–');
const pct = (x: number) => (Number.isFinite(x) ? `${(100 * x).toFixed(0)}%` : '–');
const pct1 = (x: number) => (Number.isFinite(x) ? `${(100 * x).toFixed(1)}%` : '–');
const winRate = (rs: SeatGame[]) => avg(rs, (r) => r.win);
/** The 95% Wilson interval of a share measured on n samples. Unlike a plain ± margin it stays honest at 0% and 100%. */
function interval(p: number, n: number, z = 1.96): [number, number] {
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}
const withRange = (rs: SeatGame[]) => {
  const [lo, hi] = interval(winRate(rs), rs.length);
  return `${pct1(winRate(rs))} (${(100 * lo).toFixed(1)} to ${(100 * hi).toFixed(1)})`;
};

const heading = (text: string) => console.log(`\n${text}`);
const line = (label: string, value: string) => console.log(`  ${label.padEnd(44)} ${value}`);

/** Cards a seat earned: everything it gained except what trades handed back. */
const earned: Pick = (r) => cards(r.gained) - r.gained.bank - r.gained.trade - r.gained.boil;
const leftover: Pick = (r) => cards(r.leftover);

// ── Pacts ───────────────────────────────────────────────────────────────────

/** Win rate by the pact a seat held, in games where the rules dealt them. Level is one win in every `players` games. */
function printPacts(rs: SeatGame[]): void {
  const held = PACTS.filter((id) => rs.some((r) => r.pact === id));
  if (held.length === 0) return;
  heading('Win rate by pact held (25% is level; the range is the 95% interval)');
  for (const id of held) {
    const mine = rs.filter((r) => r.pact === id);
    line(PACT_INFO[id].name, `${withRange(mine).padEnd(24)} ${String(mine.length).padStart(5)} games   ${n2(avg(mine, (r) => r.points))} points`);
  }
  const none = rs.filter((r) => r.pact === null);
  if (none.length > 0) line('no pact', `${withRange(none).padEnd(24)} ${String(none.length).padStart(5)} games   ${n2(avg(none, (r) => r.points))} points`);
}

/**
 * One pact measured alone: its holder against three seats with no pact. With
 * the same bot in every seat, anything above or below 25% is the pact's doing.
 */
export function printPactAlone(card: PactId, hero: string, rival: string, games: number, rs: SeatGame[]): void {
  const holder = rs.filter((r) => r.pact === card);
  const others = rs.filter((r) => r.pact !== card);
  heading(`━━ ${PACT_INFO[card].name} alone: one ${hero} bot holds it, three ${rival} bots hold no pact, ${games} games ━━`);
  console.log(`  ${PACT_INFO[card].text}`);
  line('the holder wins', `${withRange(holder)}   (25% is level)`);
  line('points at the end', `${n2(avg(holder, (r) => r.points))} for the holder${others.length ? `, ${n2(avg(others, (r) => r.points))} for a seat without` : ''}`);
  line('average finishing place', n2(avg(holder, (r) => r.rank)));
  line('games ended on points / by the fog', `${pct(1 - avg(holder, (r) => +r.endedByFog))} / ${pct(avg(holder, (r) => +r.endedByFog))}`);
  line('game length', `${n1(avg(holder, (r) => r.gameTurns))} turns`);
  line('cards earned per own turn', `${n2(share(holder, earned, (r) => r.ownTurns))}${others.length ? ` (${n2(share(others, earned, (r) => r.ownTurns))} without)` : ''}`);
  line('built per game', `${n1(avg(holder, (r) => r.towers))} Towers, ${n1(avg(holder, (r) => r.academies))} Academies, ${n1(avg(holder, (r) => r.leyLines))} Ley Lines`);
  line('bank trades / trades with players', `${n1(avg(holder, (r) => r.bankTrades))} / ${n1(avg(holder, (r) => r.tradesSealed))}`);
  line('scrolls bought / potions brewed', `${n1(avg(holder, (r) => r.scrollsBought))} / ${n1(avg(holder, (r) => r.potionsBrewed))}${others.length ? ` (${n1(avg(others, (r) => r.scrollsBought))} / ${n1(avg(others, (r) => r.potionsBrewed))} without)` : ''}`);
  line('cards lost to Wild Surge discards', `${n1(avg(holder, (r) => r.spent.discards))}${others.length ? ` (${n1(avg(others, (r) => r.spent.discards))} without)` : ''}`);
  if (sum(holder, (r) => r.gained.emptyHand) > 0) line('cards for ending a turn with none', n1(avg(holder, (r) => r.gained.emptyHand)));
  if (sum(holder, (r) => r.spent.boil) > 0) line('cards boiled / boiled away', `${n1(avg(holder, (r) => r.spent.boil))} / ${n1(avg(holder, (r) => r.spent.boil - r.gained.boil))}`);
}

// ── The ladder ──────────────────────────────────────────────────────────────

export interface Series {
  hero: string;
  rival: string;
  /** The hero's records only; every seat's when hero and rival are the same bot. */
  records: SeatGame[];
}

export function printLadder(series: Series[]): void {
  const duels = series.filter((x) => x.hero !== x.rival);
  if (duels.length === 0) return;
  const heroes = [...new Set(duels.map((x) => x.hero))];
  const rivals = [...new Set(duels.map((x) => x.rival))];
  heading('Ladder: the row bot in one seat against three of the column bot. 25% is level; the range is the 95% interval.');
  console.log(`  ${''.padEnd(12)}${rivals.map((r) => `vs 3 ${r}`.padStart(26)).join('')}`);
  for (const hero of heroes) {
    const cells = rivals.map((rival) => {
      const found = duels.find((x) => x.hero === hero && x.rival === rival);
      return (found ? withRange(found.records) : '–').padStart(26);
    });
    console.log(`  ${hero.padEnd(12)}${cells.join('')}`);
  }
}

export function printTargets(series: Series[], known: string[]): void {
  heading('Targets from docs/BOT_DESIGN.md');
  for (const t of TARGETS) {
    const label = `${t.hero} vs 3 ${t.rivals}, at least ${pct(t.atLeast)}`;
    const missing = [t.hero, t.rivals].filter((name) => !known.includes(name));
    const found = series.find((x) => x.hero === t.hero && x.rival === t.rivals);
    if (missing.length) line(label, `waiting for a bot named "${missing[0]}"`);
    else if (!found) line(label, 'not played in this run');
    else line(label, `${winRate(found.records) >= t.atLeast ? 'met' : 'MISSED'}: ${withRange(found.records)}`);
  }
}

// ── Rule variants compared ──────────────────────────────────────────────────

export interface RulesRow {
  name: string;
  about: string;
  /** Every seat's record from `games` games with the same bot in all four seats. */
  records: SeatGame[];
}

export function printRulesCompared(bot: string, games: number, rows: RulesRow[]): void {
  heading(`Rule variants compared: four ${bot} bots at a table, ${games} games each on the same boards, seats and coven deals`);
  for (const row of rows) console.log(`  ${row.name.padEnd(20)} ${row.about}`);

  // Each coven sits in exactly one seat per game, so its records are independent games.
  let widest = 0;
  const cell = (rs: SeatGame[]) => {
    const [lo, hi] = interval(winRate(rs), rs.length);
    widest = Math.max(widest, (hi - lo) / 2);
    return pct1(winRate(rs));
  };
  const short = COVENS.map((c) => COVEN_INFO[c].name.replace(/^The /, ''));
  const head = [...short, 'fog endings', 'turns', 'winner on', 'Overgrowth cards', 'Drowned bank trades'];
  const width = (i: number) => Math.max(head[i].length, 7) + 3;

  console.log('');
  console.log(`  ${''.padEnd(20)}${head.map((h, i) => h.padStart(width(i))).join('')}`);
  for (const row of rows) {
    const rs = row.records;
    const thorn = rs.filter((r) => r.coven === 'thorn');
    const drowned = rs.filter((r) => r.coven === 'drowned');
    const winners = rs.filter((r) => r.win > 0);
    const cells = [
      ...COVENS.map((c) => cell(rs.filter((r) => r.coven === c))),
      pct(avg(rs, (r) => +r.endedByFog)),
      n1(avg(rs, (r) => r.gameTurns)),
      n2(avg(winners, (r) => r.points)),
      thorn.length ? n1(avg(thorn, (r) => r.gained.overgrowth)) : '–',
      drowned.length ? `${n1(avg(drowned, (r) => r.bankTrades))} at ${n1(share(drowned, (r) => r.spent.bank, (r) => r.bankTrades))}:1` : '–',
    ];
    console.log(`  ${row.name.padEnd(20)}${cells.map((c, i) => c.padStart(width(i))).join('')}`);
  }
  console.log(`\n  The coven columns are win rates; 25% is level, and each is within ±${(100 * widest).toFixed(1)} points (95%).`);
  console.log('  Overgrowth cards are what the Thorn player takes with the power, per game.');
  console.log('  Drowned bank trades are the trades the Drowned Choir player makes with the bank per game, and what they cost on average.');
}

// ── A bot's profile ─────────────────────────────────────────────────────────

export interface Context {
  /** The bot being profiled, and the bot in the other three seats (the same name for a mirror table). */
  hero: string;
  rival: string;
  games: number;
  /** Points needed to win, for wording. */
  target: number;
  discardLimit: number;
}

export function printProfile(ctx: Context, rs: SeatGame[], duels: Series[]): void {
  const mirror = ctx.hero === ctx.rival;
  const table = mirror ? `four ${ctx.hero} bots at a table` : `one ${ctx.hero} against three ${ctx.rival}`;
  heading(`━━ Profile: ${ctx.hero}, ${table}, ${ctx.games} games (${rs.length} seat records) ━━`);

  const winners = rs.filter((r) => r.win > 0);
  heading('How its games end');
  if (!mirror) line('wins', withRange(rs));
  line('games ended on points / by the fog', `${pct(1 - avg(rs, (r) => +r.endedByFog))} / ${pct(avg(rs, (r) => +r.endedByFog))}`);
  line('game length', `${n1(avg(rs, (r) => r.gameTurns))} turns (${n1(avg(rs, (r) => r.ownTurns))} of its own)`);
  line('points at the end', `${n2(avg(rs, (r) => r.points))} (${winners.length ? n2(avg(winners, (r) => r.points)) : '–'} when it wins)`);
  line('average finishing place', n2(avg(rs, (r) => r.rank)));
  line('win rate by seat, first to act to last', [0, 1, 2, 3].map((seat) => pct(winRate(rs.filter((r) => r.seat === seat)))).join('  '));
  line('win rate by coven', COVENS.map((c) => `${COVEN_INFO[c].name} ${pct(winRate(rs.filter((r) => r.coven === c)))}`).join(', '));
  if (mirror) printPacts(rs);

  heading('Where its points come from, per game');
  line('Towers', n2(avg(rs, (r) => r.pointsFrom.towers)));
  line('Academies', `${n2(avg(rs, (r) => r.pointsFrom.academies))} (${n2(avg(rs, (r) => r.academies))} built)`);
  line('Great Ley Line', `${n2(avg(rs, (r) => r.pointsFrom.greatLeyLine))} (holds it at the end of ${pct(avg(rs, (r) => +(r.pointsFrom.greatLeyLine > 0)))} of games)`);
  line('Archmage', `${n2(avg(rs, (r) => r.pointsFrom.archmage))} (holds it at the end of ${pct(avg(rs, (r) => +(r.pointsFrom.archmage > 0)))} of games)`);
  line('Relics', n2(avg(rs, (r) => r.pointsFrom.relics)));

  heading('Tempo');
  const at = (pickAt: (r: SeatGame) => (number | null)[], i: number) => {
    const reached = rs.filter((r) => pickAt(r)[i] !== null);
    return reached.length ? n1(avg(reached, (r) => pickAt(r)[i]!)) : '–';
  };
  const marks = CHECKPOINTS.join(' / ');
  line(`points after ${marks} own turns`, CHECKPOINTS.map((_, i) => at((r) => r.pointsAt, i)).join(' / '));
  line(`production after ${marks} own turns`, `${CHECKPOINTS.map((_, i) => at((r) => r.dotsAt, i)).join(' / ')} dots (cards per 36 rolls)`);
  line('pieces built after setup', `${n1(avg(rs, (r) => r.leyLines + r.freeLeyLines))} Ley Lines, ${n1(avg(rs, (r) => r.towers))} Towers, ${n1(avg(rs, (r) => r.academies))} Academies`);

  heading('Cards, per game');
  const all = sum(rs, earned);
  const part = (f: Pick) => pct(sum(rs, f) / all);
  line('earned', `${n1(avg(rs, earned))}: ${n1(avg(rs, (r) => r.gained.production))} from rolls, ${n1(avg(rs, (r) => r.gained.shade + r.gained.ink + r.gained.siphon))} taken from rivals, ${n1(avg(rs, (r) => r.gained.setup + r.gained.overgrowth + r.gained.emptyHand + r.gained.conjuration))} other`);
  if (sum(rs, (r) => r.gained.emptyHand) > 0) line('of those, for ending a turn with no cards', n1(avg(rs, (r) => r.gained.emptyHand)));
  line('went to Ley Lines / Towers / Academies', `${part((r) => r.spent.leyLines)} / ${part((r) => r.spent.towers)} / ${part((r) => r.spent.academies)}`);
  line('went to scrolls / potions', `${part((r) => r.spent.scrolls)} / ${part((r) => r.spent.potions)}`);
  line('lost as bank-trade premium', `${part((r) => r.spent.bank - r.gained.bank)} (${n1(avg(rs, (r) => r.bankTrades))} trades at ${n1(share(rs, (r) => r.spent.bank, (r) => r.bankTrades))}:1 on average)`);
  if (sum(rs, (r) => r.spent.boil) > 0) line('lost in the boil', `${part((r) => r.spent.boil - r.gained.boil)} (${n1(avg(rs, (r) => r.spent.boil))} cards boiled, ${n1(avg(rs, (r) => r.spent.boil - r.gained.boil))} of them away)`);
  line('lost to discards / taken by rivals', `${part((r) => r.spent.discards)} / ${part((r) => r.spent.stolen)}`);
  line('net given in trades with players', part((r) => r.spent.trade - r.gained.trade));
  line('still in hand at the end', `${part(leftover)} (${n1(avg(rs, leftover))} cards: ${RESOURCES.map((res) => `${RESOURCE_INFO[res].name} ${n1(avg(rs, (r) => r.leftover[res]))}`).join(', ')})`);

  heading('Turns');
  line('turns with a build or a purchase', pct(share(rs, (r) => r.activeTurns, (r) => r.ownTurns)));
  line('cards in hand when a turn ends', n1(share(rs, (r) => r.handAtTurnEnd, (r) => r.ownTurns)));
  line(`turns ended holding more than ${ctx.discardLimit}`, pct(share(rs, (r) => r.fatTurns, (r) => r.ownTurns)));
  line('Wild Surge discards', `${n2(avg(rs, (r) => r.discardTimes))} times and ${n1(avg(rs, (r) => r.spent.discards))} cards per game`);
  line('turns ended with an affordable Academy / Tower', `${n2(avg(rs, (r) => r.missedAcademy))} / ${n2(avg(rs, (r) => r.missedTower))} per game`);
  line('winning builds passed up', `${sum(rs, (r) => r.missedWin)} in ${rs.length} seat records`);

  heading('The Shade');
  const moves: Pick = (r) => r.shadeMoves;
  line('moves per game', n1(avg(rs, moves)));
  line('landed on the points leader', pct(share(rs, (r) => r.shadeOnLeader, moves)));
  line('landed on a tile with no rival', pct(share(rs, (r) => r.shadeOnNoRival, moves)));
  line('landed on its own tile', pct(share(rs, (r) => r.shadeOnSelf, moves)));
  line('rival production blocked', `${pct(share(rs, (r) => r.shadeBlock, (r) => r.shadeRated))} of what the best tile offered`);

  heading('Tools, per game');
  const hollow = rs.filter((r) => r.coven === 'hollow');
  const thorn = rs.filter((r) => r.coven === 'thorn');
  line('scrolls bought / cast / left uncast', `${n2(avg(rs, (r) => r.scrollsBought))} / ${n2(avg(rs, (r) => r.scrollsCast))} / ${n2(avg(rs, (r) => r.scrollsUncast))}`);
  line('potions brewed / drunk', `${n2(avg(rs, (r) => r.potionsBrewed))} / ${n2(avg(rs, (r) => r.potionsDrunk))}`);
  line('potions drunk, by kind', POTIONS.map((p) => `${POTION_INFO[p].name} ${n2(avg(rs, (r) => r.drunk[p]))}`).join(', '));
  line('trades offered / sealed', `${n2(avg(rs, (r) => r.tradesOffered))} / ${n2(avg(rs, (r) => r.tradesSealed))}`);
  line('Omen rerolls, as the Hollow Stars', hollow.length ? n2(avg(hollow, (r) => r.omens)) : '–');
  line('Overgrowth cards, as the Thorn Covenant', thorn.length ? n1(avg(thorn, (r) => r.gained.overgrowth)) : '–');

  heading('The opening');
  line('numbers on its first two Towers', `${pct(share(rs, (r) => r.openingShare, (r) => r.openingPicks))} of the best corner available at each pick`);
  line('resources touched after setup', `${n1(avg(rs, (r) => r.resourcesCovered))} of 5`);

  printWinsAndLosses(rs);

  heading('Speed');
  const perDecision = share(rs, (r) => r.decisionMs, (r) => r.decisions);
  const slowest = Math.max(...rs.map((r) => r.slowestMs));
  const time = (ms: number) => (ms < 1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(1)} ms`);
  line('time per decision', `${time(perDecision)} on average, ${time(slowest)} at worst`);

  printFindings(ctx, rs, duels, perDecision);
}

// ── Wins against losses ─────────────────────────────────────────────────────

/** The same numbers for the games it won and the games it lost: what goes with winning, not what causes it. */
function printWinsAndLosses(rs: SeatGame[]): void {
  const won = rs.filter((r) => r.win === 1);
  const lost = rs.filter((r) => r.win === 0);
  if (won.length < 30 || lost.length < 30) return;
  heading(`When it wins (${won.length} records) against when it loses (${lost.length})`);
  const row = (label: string, f: Pick, show: (x: number) => string = n1) => line(label, `${show(avg(won, f))} / ${show(avg(lost, f))}`);
  row('production of its two starting Towers, dots', (r) => r.openingDots);
  row('resources touched after setup', (r) => r.resourcesCovered);
  row('cards earned', earned);
  row('cards lost to discards', (r) => r.spent.discards);
  row('cards lost as bank-trade premium', (r) => r.spent.bank - r.gained.bank);
  row('cards taken by rivals', (r) => r.spent.stolen);
  row('Ley Lines built', (r) => r.leyLines + r.freeLeyLines);
  row('Towers built', (r) => r.towers, n2);
  row('Academies built', (r) => r.academies, n2);
  row('scrolls bought', (r) => r.scrollsBought, n2);
  console.log('  (These show what goes with winning, not what causes it.)');
}

// ── What stands out ─────────────────────────────────────────────────────────

function printFindings(ctx: Context, rs: SeatGame[], duels: Series[], decisionMs: number): void {
  const well: string[] = [];
  const badly: string[] = [];
  const balance: string[] = [];
  const mirror = ctx.hero === ctx.rival;

  // Results against other bots.
  for (const d of duels) {
    const [lo, hi] = interval(winRate(d.records), d.records.length);
    const text = `Wins ${withRange(d.records)} of its games against three ${d.rival}.`;
    if (lo > 0.25) well.push(text);
    else if (hi < 0.25) badly.push(text);
    else badly.push(`${text} That is not clearly better than level.`);
  }

  // Unbuilt builds.
  const missed = avg(rs, (r) => r.missedAcademy + r.missedTower);
  if (missed > RULES.missedBuilds) {
    badly.push(`Ends turns with a build it could afford: ${n2(missed)} per game (${n2(avg(rs, (r) => r.missedAcademy))} Academies, ${n2(avg(rs, (r) => r.missedTower))} Towers).`);
  } else {
    well.push(missed === 0 ? 'Never leaves an affordable Academy or Tower unbuilt.' : `Almost never leaves an affordable Academy or Tower unbuilt (${n2(missed)} per game).`);
  }
  const missedWins = sum(rs, (r) => r.missedWin);
  if (missedWins > 0) badly.push(`Passed up a winning build ${missedWins} times in ${rs.length} seat records.`);

  // Discards and hoarding.
  const discarded = avg(rs, (r) => r.spent.discards);
  const fat = share(rs, (r) => r.fatTurns, (r) => r.ownTurns);
  if (discarded >= RULES.discards.problem) {
    badly.push(`Loses ${n1(discarded)} cards a game to Wild Surge discards, and ends ${pct(fat)} of its turns holding more than ${ctx.discardLimit}.`);
  } else if (discarded <= RULES.discards.fine) {
    well.push(`Rarely discards: ${n1(discarded)} cards a game.`);
  }
  const left = avg(rs, leftover);
  if (left >= RULES.leftover.problem) {
    const most = RESOURCES.reduce((a, b) => (sum(rs, (r) => r.leftover[b]) > sum(rs, (r) => r.leftover[a]) ? b : a));
    badly.push(`Finishes with ${n1(left)} unspent cards, mostly ${RESOURCE_INFO[most].name}.`);
  } else if (left <= RULES.leftover.fine) {
    well.push(`Spends what it earns: ${n1(left)} cards left at the end.`);
  }

  // Finishing.
  if (mirror) {
    const fog = avg(rs, (r) => +r.endedByFog);
    const winners = rs.filter((r) => r.win > 0);
    if (fog >= RULES.fogEndings.problem) {
      badly.push(`${pct(fog)} of its games against itself end by the fog, with the winner on ${n1(avg(winners, (r) => r.points))} points: it is too slow to reach ${ctx.target}.`);
    } else if (fog <= RULES.fogEndings.fine) {
      well.push(`Finishes on points: only ${pct(fog)} of its games against itself end by the fog.`);
    }
  }

  // Expansion.
  const towers = avg(rs, (r) => r.towers);
  const perTower = share(rs, (r) => r.leyLines + r.freeLeyLines, (r) => r.towers);
  const onLeyLines = sum(rs, (r) => r.spent.leyLines) / sum(rs, earned);
  if (towers > 0.2 && perTower >= RULES.leyLinesPerTower.problem) {
    badly.push(`Builds ${n1(perTower)} Ley Lines for each new Tower, and ${pct(onLeyLines)} of its cards go to Ley Lines.`);
  } else if (towers > 0.2 && perTower <= RULES.leyLinesPerTower.fine) {
    well.push(`Expands efficiently: ${n1(perTower)} Ley Lines for each new Tower.`);
  }
  const academies = avg(rs, (r) => r.academies);
  if (academies < RULES.academies.problem) badly.push(`Upgrades little: ${n2(academies)} Academies a game.`);
  else if (academies >= RULES.academies.fine) well.push(`Upgrades steadily: ${n2(academies)} Academies a game.`);

  // Trading.
  const premium = sum(rs, (r) => r.spent.bank - r.gained.bank) / sum(rs, earned);
  if (premium > RULES.bankPremium) {
    badly.push(`Gives away ${pct(premium)} of its cards as bank-trade premium: ${n1(avg(rs, (r) => r.bankTrades))} trades a game at ${n1(share(rs, (r) => r.spent.bank, (r) => r.bankTrades))}:1 on average.`);
  }

  // The Shade.
  if (avg(rs, (r) => r.shadeMoves) > 0.5) {
    const moves: Pick = (r) => r.shadeMoves;
    const self = share(rs, (r) => r.shadeOnSelf, moves);
    const empty = share(rs, (r) => r.shadeOnNoRival, moves);
    const leader = share(rs, (r) => r.shadeOnLeader, moves);
    const block = share(rs, (r) => r.shadeBlock, (r) => r.shadeRated);
    if (self > RULES.shadeOnSelf) badly.push(`Puts the Shade on its own tile in ${pct(self)} of its moves.`);
    if (empty > RULES.shadeOnNoRival) badly.push(`Sends the Shade to a tile with no rival on it in ${pct(empty)} of its moves.`);
    if (block < RULES.shadeBlock.problem) badly.push(`Its Shade moves block ${pct(block)} of the rival production the best tile offered.`);
    else if (block >= RULES.shadeBlock.fine) well.push(`Places the Shade well: ${pct(block)} of the rival production the best tile offered.`);
    if (leader < RULES.shadeOnLeader.problem) badly.push(`Its Shade lands on the points leader in only ${pct(leader)} of its moves.`);
    else if (leader >= RULES.shadeOnLeader.fine) well.push(`Aims the Shade at the leader: ${pct(leader)} of its moves.`);
  }

  // Scrolls.
  const uncast = avg(rs, (r) => r.scrollsUncast);
  if (uncast > RULES.scrollsUncast) badly.push(`Ends with ${n2(uncast)} castable scrolls unused per game.`);

  // The opening.
  const opening = share(rs, (r) => r.openingShare, (r) => r.openingPicks);
  if (opening < RULES.opening.problem) badly.push(`Opens on corners with ${pct(opening)} of the best numbers available.`);
  else if (opening >= RULES.opening.fine) well.push(`Opens on strong numbers: ${pct(opening)} of the best corner available at each pick.`);

  // Speed.
  if (decisionMs > RULES.decisionMs) badly.push(`Takes ${decisionMs.toFixed(0)} ms per decision on average, over the ${RULES.decisionMs} ms ceiling.`);

  // Tools it never touches.
  const unused: string[] = [];
  if (sum(rs, (r) => r.scrollsBought) === 0) unused.push('scrolls');
  else if (sum(rs, (r) => r.scrollsCast) === 0) unused.push('casting the scrolls it buys');
  if (sum(rs, (r) => r.potionsBrewed) === 0) unused.push('potions');
  if (sum(rs, (r) => r.tradesOffered) === 0) unused.push('trade offers to players');
  if (sum(rs, (r) => r.tradesSealed) === 0) unused.push('trades with players');
  if (rs.some((r) => r.coven === 'hollow') && sum(rs, (r) => (r.coven === 'hollow' ? r.omens : 0)) === 0) unused.push('Omen rerolls');

  // Seats and covens. With the same bot in every seat, each group holds one seat per game, so a
  // gap here comes from the rules, or from how well this bot uses that coven's power.
  if (mirror) {
    const flag = (label: string, group: SeatGame[], note = '') => {
      if (group.length === 0) return;
      const p = winRate(group);
      const level = RULES.balanceZ * Math.sqrt((0.25 * 0.75) / group.length);
      if (Math.abs(p - 0.25) > level) balance.push(`${label} wins ${pct1(p)} of these games.${note}`);
    };
    const neverRerolls = sum(rs, (r) => (r.coven === 'hollow' ? r.omens : 0)) === 0;
    for (const c of COVENS) {
      const note = c === 'hollow' && neverRerolls ? ' This bot never uses Omen, so it plays them with no power.' : '';
      flag(COVEN_INFO[c].name, rs.filter((r) => r.coven === c), note);
    }
    ['The first seat', 'The second seat', 'The third seat', 'The last seat'].forEach((label, seat) => flag(label, rs.filter((r) => r.seat === seat)));
  }

  heading(`What stands out for ${ctx.hero}`);
  const list = (title: string, mark: string, items: string[]) => {
    if (items.length === 0) return;
    console.log(`  ${title}`);
    for (const item of items) console.log(`    ${mark} ${item}`);
  };
  list('Going well', '+', well);
  list('Going badly', '-', badly);
  if (unused.length) list('Never used', '·', [unused.join(', ')]);
  list('Covens and seats, with the same bot in every seat (25% is level)', '~', balance);
  console.log('  (The thresholds behind these lines are rules of thumb at the top of scripts/eval/report.ts.)');
}
