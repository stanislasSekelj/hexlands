// How a bot chooses a move.
//
// It never works a rule out for itself. It asks the engine what it may do
// (`legalActions`), tries each move on a copy of the game in which everything
// it cannot see has been dealt again (`determinize`), lets the engine's own
// reducer say what the move leads to, and scores the result (`evaluate`).
// So when a rule changes, the bot's moves and their outcomes change with it.
//
// A level that plans (`planBudget` above 0) does this for whole turns: in its
// action step it tries the moves it could make one after another, and starts
// the turn that ends in the best position. It plans again before every move,
// so a plan never outlives a card it did not expect.
//
// Such a level also bargains. A trade with another player, offered to it or
// by it, is worth the difference between the turn it could play with the
// trade and the turn it could play without (`turnWorth`).

import { emptyBag, hasAll } from '../engine/bag';
import { applyAction, applyChosenBoil, applyChosenRoll, RuleError } from '../engine/game';
import { copyState } from '../engine/copy';
import { determinize, scrollDraws } from '../engine/hidden';
import { actingPlayer, legalActions } from '../engine/legal';
import { boilOutcomes, handSize, mayBargain, mayBargainOver, mayTradeFor, pactForbids, pointsToWin, victoryPoints } from '../engine/queries';
import { RESOURCES, type Action, type GameState, type PlayerId, type Resource, type ResourceBag, type TradeOffer } from '../engine/types';
import { evaluate, WIN, type Weights } from './evaluate';

export interface Preset {
  name: string;
  weights: Weights;
  /** Bank trades the bot will chain to reach something it could not otherwise buy this turn. */
  tradeDepth: number;
  /** Purchases it will score from one position while chaining trades. */
  tradeBudget: number;
  /** Positions it will score while planning a whole turn. At 0 it plans nothing and takes one move at a time. */
  planBudget: number;
  /** Moves in a row it will plan. */
  planDepth: number;
  /** Choice noise: it picks among the moves within `margin` points of the best, favouring the better ones. */
  margin: number;
  /** How flat that choice is. 0 always takes the best move. */
  temperature: number;
  /** How much better a scroll cast before rolling must be than simply rolling. */
  beforeRoll: number;
  /** What an unused Omen is worth, so a reroll has to beat the roll by this much. */
  omenReserve: number;
  /** How much a trade offered by another player must help before the bot accepts it. */
  tradeMargin: number;
  /** It trades with no player this few points, or fewer, from winning. At 0 it trades with anyone. */
  tradeGuard: number;
  /** Offers it will see refused in one turn before it stops asking: the first, then a better one or one for another card. At 0 it makes none. */
  offers: number;
  /** How much better its turn must be with a trade than without, before it offers that trade. */
  offerMargin: number;
  /** Positions it will score to see what a trade does for a turn. At 0 it scores the position as it stands. */
  offerBudget: number;
}

/** What one decision took, for the benchmark. Filled in only when a turn was planned. */
export interface Trace {
  /** Positions scored. */
  scored: number;
  /** Whether the plan was cut short by its budget. */
  cut: boolean;
}

interface Candidate {
  action: Action;
  value: number;
}

/** Where a move comes to rest, and what that is worth. */
interface Rest {
  state: GameState;
  value: number;
}

type Score = (s: GameState) => number;

/** One dice pair for each sum, with the sum's chances out of 36. */
const ROLLS: [[number, number], number][] = [
  [[1, 1], 1], [[1, 2], 2], [[1, 3], 3], [[1, 4], 4], [[1, 5], 5], [[1, 6], 6],
  [[2, 6], 5], [[3, 6], 4], [[4, 6], 3], [[5, 6], 2], [[6, 6], 1],
]; // prettier-ignore

const key = (a: Action) => JSON.stringify(a);

/**
 * A move is finished when the game waits for someone else, or is back at a
 * point where this player chooses freely again. Until then the choices it
 * opens (where the Shade goes, whom to rob, where a free Ley Line goes) are
 * part of the same move. A discard is left out: it has too many options to
 * try here, and its own chooser handles it.
 */
function atRest(s: GameState, me: PlayerId): boolean {
  return s.step === 'actions' || s.step === 'roll' || s.step === 'discard' || s.step === 'gameOver' || actingPlayer(s) !== me;
}

/** Carries a move through the choices it opens, taking the best-scoring one each time. */
function follow(s: GameState, me: PlayerId, score: Score, depth: number): Rest {
  if (!atRest(s, me)) {
    const options = legalActions(s, me);
    // Follow a choice inside a choice only when it is a small one, such as whom to rob.
    if (options.length > 0 && !(depth >= 1 && options.length > 4) && depth < 3) {
      let best: Rest | null = null;
      for (const a of options) {
        const rest = result(s, me, a, score, depth + 1);
        if (rest && (!best || rest.value > best.value)) best = rest;
      }
      if (best) return best;
    }
  }
  return { state: s, value: score(s) };
}

/** What taking `action` in `s` leads to, or null when the engine refuses the move. */
function result(s: GameState, me: PlayerId, action: Action, score: Score, depth = 0): Rest | null {
  let next: GameState;
  try {
    next = applyAction(s, action);
  } catch (e) {
    if (e instanceof RuleError) return null;
    throw e;
  }
  return follow(next, me, score, depth);
}

/**
 * A move the game settles by chance, weighed over everything it could come
 * to, as the Omen's reroll is; null for a move that leaves nothing to chance
 * or whose chances are dealt with elsewhere. A boiled card is such a move.
 */
function weighed(s: GameState, me: PlayerId, action: Action, score: Score): number | null {
  if (action.type !== 'boil') return null;
  let value = 0;
  for (const o of boilOutcomes(s, action.resource)) value += o.chance * follow(applyChosenBoil(s, action.resource, o.into), me, score, 0).value;
  return value;
}

/**
 * Bank trades that lead somewhere: each chain of up to `tradeDepth` trades
 * after which something can be bought that could not be bought before
 * (`already` holds what could). A trade is never worth making for its own
 * sake, and a purchase is tried only by the shortest chains that reach it.
 * `found` is called with each such purchase, the position to make it from,
 * and the first trade of the chain.
 */
function tradeChains(
  s: GameState,
  me: PlayerId,
  preset: Preset,
  already: Set<string>,
  found: (after: GameState, purchase: Action, first: Action) => void,
): void {
  const seen = new Set<string>();
  let budget = preset.tradeBudget;
  let frontier: { s: GameState; first: Action | null; got: Resource[] }[] = [{ s, first: null, got: [] }];

  for (let depth = 0; depth < preset.tradeDepth && budget > 0; depth++) {
    const next: typeof frontier = [];
    const reached: string[] = [];
    for (const node of frontier) {
      for (const trade of legalActions(node.s, me)) {
        if (trade.type !== 'bankTrade' || node.got.includes(trade.give)) continue;
        const after = applyAction(node.s, trade);
        const hand = RESOURCES.map((r) => after.players[me].resources[r]).join();
        if (seen.has(hand)) continue;
        seen.add(hand);
        const first = node.first ?? trade;
        for (const a of legalActions(after, me)) {
          if (a.type === 'bankTrade' || a.type === 'endTurn' || a.type === 'boil' || already.has(key(a))) continue;
          if (budget-- <= 0) break;
          found(after, a, first);
          reached.push(key(a));
        }
        next.push({ s: after, first, got: [...node.got, trade.get] });
      }
    }
    for (const k of reached) already.add(k);
    frontier = next;
  }
}

// ── Planning a whole turn ────────────────────────────────────────────────────

/** One turn being planned. */
interface Turn {
  me: PlayerId;
  preset: Preset;
  /** Scores a position as if the turn ended there, and counts it against the budget. */
  score: Score;
  /** Positions it may still score before it stops looking further. */
  budget: number;
  /** The best ending found from each position searched so far. */
  best: Map<string, number>;
}

/** One move of a planned turn. */
interface Step {
  /** The action that starts the move. For a purchase reached by bank trades, that is the first trade. */
  first: Action;
  /** Where the move comes to rest, when the turn can be planned on from there. */
  state: GameState | null;
  value: number;
}

/** Two positions are the same when everything but the log is. The board and the rules never change within a game. */
const stateKey = (s: GameState) => JSON.stringify({ ...s, board: undefined, config: undefined, log: undefined });

/**
 * What a position is worth if the turn stops there. In this player's action
 * step that means after ending the turn, so nothing that lasts only for the
 * turn is counted, and a turn that ends the game is scored by how it ends.
 */
function turnEnd(s: GameState, me: PlayerId, w: Weights): number {
  if (s.step !== 'actions' || s.currentPlayer !== me) return evaluate(s, me, w);
  let after: GameState;
  try {
    after = applyAction(s, { type: 'endTurn' });
  } catch (e) {
    if (e instanceof RuleError) return evaluate(s, me, w);
    throw e;
  }
  // A pact may leave the player a choice once the turn is over (the card an empty hand brings): the best one is taken.
  const value = follow(after, me, (x) => evaluate(x, me, w), 0).value;
  // Among endings that all lose the game, the better position still counts.
  return after.step === 'gameOver' && value < 0 ? value + evaluate(s, me, w) : value;
}

/** What `action` leads to as one move of a planned turn that starts with `first`. */
function turnStep(s: GameState, action: Action, first: Action, t: Turn): Step {
  if (action.type === 'buyDevCard') {
    // Which scroll comes is a matter of chance: take the average over what it could be, and plan no further.
    const draws = scrollDraws(s, t.me);
    if (draws.length > 0) {
      let value = 0;
      for (const draw of draws) value += draw.chance * (result(draw.view, t.me, action, t.score)?.value ?? -Infinity);
      return { first, state: null, value };
    }
  }
  const odds = weighed(s, t.me, action, t.score);
  if (odds !== null) return { first, state: null, value: odds };
  const rest = result(s, t.me, action, t.score);
  if (!rest) return { first, state: null, value: -Infinity };
  // The turn is planned on only where this player is free to act again, and only
  // if nothing was left to chance on the way: a stolen card could be any card.
  const goesOn = rest.state.step === 'actions' && rest.state.currentPlayer === t.me && rest.state.rngState === s.rngState;
  return { first, state: goesOn ? rest.state : null, value: rest.value };
}

/**
 * Every move open in `s`, best first: each action with the choices it opens,
 * and each purchase a chain of bank trades leads to. With `all` unset it
 * stops listing once the budget is spent.
 */
function turnSteps(s: GameState, t: Turn, all: boolean): Step[] {
  const options = legalActions(s, t.me);
  const out: Step[] = [];
  for (const action of options) {
    if (!all && t.budget <= 0) break;
    if (action.type !== 'endTurn' && action.type !== 'bankTrade') out.push(turnStep(s, action, action, t));
  }
  if (t.preset.tradeDepth > 0 && (all || t.budget > 0)) {
    const already = new Set(options.map(key));
    tradeChains(s, t.me, t.preset, already, (after, purchase, first) => out.push(turnStep(after, purchase, first, t)));
  }
  return out.sort((a, b) => b.value - a.value);
}

/** The best position this player can end the turn in from `s`, which is worth `here` if they stop now. */
function bestEnding(s: GameState, here: number, depth: number, t: Turn): number {
  const k = stateKey(s);
  const known = t.best.get(k);
  if (known !== undefined) return known;

  let best = here;
  t.best.set(k, best);
  if (depth < t.preset.planDepth && t.budget > 0) {
    for (const step of turnSteps(s, t, false)) {
      const value = step.state ? bestEnding(step.state, step.value, depth + 1, t) : step.value;
      if (value > best) best = value;
    }
    t.best.set(k, best);
  }
  return best;
}

/** The moves that can start this turn, each worth the best turn found that starts with it. */
function planTurn(view: GameState, me: PlayerId, preset: Preset, trace?: Trace): Candidate[] {
  const w = preset.weights;
  const t: Turn = {
    me,
    preset,
    budget: preset.planBudget,
    best: new Map(),
    score: (s) => {
      t.budget--;
      return turnEnd(s, me, w);
    },
  };

  const starts = new Map<string, Candidate>();
  const stay = t.score(view);
  for (const step of turnSteps(view, t, true)) {
    const value = step.state ? bestEnding(step.state, step.value, 1, t) : step.value;
    const known = starts.get(key(step.first));
    if (!known) starts.set(key(step.first), { action: step.first, value });
    else if (value > known.value) known.value = value;
  }

  if (trace) {
    trace.scored = preset.planBudget - t.budget;
    trace.cut = t.budget <= 0;
  }
  // Ending the turn comes last, so a move that does as well is preferred: a win now over a win at the end of the round.
  return [...starts.values(), { action: { type: 'endTurn' }, value: stay }];
}

// ── Choices with a routine of their own ──────────────────────────────────────

/** Discards one card at a time, each time the one whose loss hurts least. */
function chooseDiscard(view: GameState, me: PlayerId, owed: number, w: Weights): Action {
  const s = copyState(view);
  const hand = s.players[me].resources;
  const resources = { wandwood: 0, runestone: 0, feathers: 0, herbs: 0, crystals: 0 };
  for (let i = 0; i < owed; i++) {
    let best: Resource | null = null;
    let bestValue = -Infinity;
    for (const r of RESOURCES) {
      if (hand[r] === 0) continue;
      hand[r]--;
      const value = evaluate(s, me, w);
      hand[r]++;
      if (value > bestValue) {
        bestValue = value;
        best = r;
      }
    }
    hand[best!]--;
    resources[best!]++;
  }
  return { type: 'discard', player: me, resources };
}

/** The Omen: keep the roll, or take the average of every roll it could become. */
function omenChoices(view: GameState, me: PlayerId, preset: Preset, score: Score): Candidate[] {
  const keep: Action = { type: 'resolveOmen', reroll: false };
  let reroll = 0;
  for (const [dice, chances] of ROLLS) reroll += (chances / 36) * follow(applyChosenRoll(view, dice), me, score, 0).value;
  return [
    { action: keep, value: result(view, me, keep, score)?.value ?? -Infinity },
    { action: { type: 'resolveOmen', reroll: true }, value: reroll - preset.omenReserve },
  ];
}

// ── Bargains with the other players ─────────────────────────────────────────

/**
 * What `me` could make of the position if the turn were theirs to play now:
 * the best ending of a short planned turn. A trade is judged by this, with it
 * and without it, so a card counts for what it lets the bot do, and not only
 * for how near it brings a purchase. A level that does not plan scores the
 * position as it stands.
 */
function turnWorth(view: GameState, me: PlayerId, preset: Preset): number {
  if (preset.planBudget <= 0 || preset.offerBudget <= 0) return evaluate(view, me, preset.weights);
  let s = view;
  if (s.step !== 'actions' || s.currentPlayer !== me || s.tradeOffer) {
    s = copyState(view);
    s.step = 'actions';
    s.currentPlayer = me;
    s.tradeOffer = null;
    s.devCardPlayedThisTurn = false;
    s.potionsDrunkThisTurn = 0;
    s.gallActive = false;
  }
  let best = -Infinity;
  for (const c of planTurn(s, me, { ...preset, planBudget: preset.offerBudget })) if (c.value > best) best = c.value;
  return best;
}

/** Whether `player` is too near a win to be traded with. Only the points on the table count: the rest is hidden. */
function nearWin(s: GameState, player: PlayerId, preset: Preset): boolean {
  return pointsToWin(s, player) - victoryPoints(s, player, false) <= preset.tradeGuard;
}

/** An answer to another player's offer. */
function tradeAnswer(view: GameState, me: PlayerId, preset: Preset): Action {
  const offer = view.tradeOffer!;
  const decline: Action = { type: 'respondTrade', player: me, accept: false };
  // With none of the cards to give, it says so, as a player at a table would.
  if (!hasAll(view.players[me].resources, offer.get)) return { ...decline, unable: true };
  // Whatever the cards, a trade with a player about to win helps them win.
  if (nearWin(view, offer.from, preset)) return decline;
  let traded: GameState;
  try {
    const accepted = applyAction(view, { type: 'respondTrade', player: me, accept: true });
    traded = applyAction(accepted, { type: 'confirmTrade', with: me });
  } catch (e) {
    if (e instanceof RuleError) return decline;
    throw e;
  }
  const gain = turnWorth(traded, me, preset) - turnWorth(view, me, preset);
  return gain > preset.tradeMargin ? { type: 'respondTrade', player: me, accept: true } : decline;
}

/** An offer the bot could make, and how much better its turn would be for it. */
interface Bargain {
  give: ResourceBag;
  get: ResourceBag;
  gain: number;
}

const bag = (cards: Partial<ResourceBag>): ResourceBag => ({ ...emptyBag(), ...cards });

/** `view` with `me` holding `give` fewer and `get` more: what a trade leaves the bot with, whoever takes it. */
function afterSwap(view: GameState, me: PlayerId, give: Partial<ResourceBag>, get: Partial<ResourceBag>): GameState {
  const s = copyState(view);
  const hand = s.players[me].resources;
  for (const r of RESOURCES) hand[r] += (get[r] ?? 0) - (give[r] ?? 0);
  return s;
}

/** The kinds of move open to `me`, whatever they are: an offer is worth thinking about when one more card opens a new kind. */
function kinds(s: GameState, me: PlayerId): Set<string> {
  const out = new Set<string>();
  for (const a of legalActions(s, me)) out.add('potion' in a ? a.type + a.potion : a.type);
  return out;
}

/** The cards one more of which would open a purchase and make the turn better by more than `offerMargin`, best first. */
function wants(view: GameState, me: PlayerId, preset: Preset, base: number): Resource[] {
  const now = kinds(view, me);
  const found: { r: Resource; worth: number }[] = [];
  for (const r of RESOURCES) {
    if (!mayTradeFor(view, me, r) || !mayBargainOver(view, me, r)) continue; // its pact forbids it that card in a trade, or in a bargain
    const more = afterSwap(view, me, {}, { [r]: 1 });
    let opens = false;
    for (const k of kinds(more, me)) if (!now.has(k)) opens = true;
    if (!opens) continue;
    const worth = turnWorth(more, me, preset) - base;
    if (worth > preset.offerMargin) found.push({ r, worth });
  }
  return found.sort((a, b) => b.worth - a.worth).map((f) => f.r);
}

/** The offers of `size` cards for one `get` that leave the bot a better turn, best first. */
function bargainsFor(view: GameState, me: PlayerId, preset: Preset, base: number, get: Resource, size: 1 | 2): Bargain[] {
  const hand = view.players[me].resources;
  const gives: Partial<ResourceBag>[] = [];
  RESOURCES.forEach((a, i) => {
    // A card its pact keeps out of every bargain is not its to offer.
    if (a === get || hand[a] === 0 || !mayBargainOver(view, me, a)) return;
    if (size === 1) gives.push({ [a]: 1 });
    else {
      if (hand[a] >= 2) gives.push({ [a]: 2 });
      for (const b of RESOURCES.slice(i + 1)) if (b !== get && hand[b] > 0 && mayBargainOver(view, me, b)) gives.push({ [a]: 1, [b]: 1 });
    }
  });
  const out: Bargain[] = [];
  for (const give of gives) {
    // An offer that every rival's pact forbids them is not worth making.
    if (!view.players.some((p) => p.id !== me && !pactForbids(view, p.id, bag(give), bag({ [get]: 1 })))) continue;
    const gain = turnWorth(afterSwap(view, me, give, { [get]: 1 }), me, preset) - base;
    if (gain > preset.offerMargin) out.push({ give: bag(give), get: bag({ [get]: 1 }), gain });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

/**
 * The offer to make next, or null when none is worth making. The first asks
 * for the card the turn most needs, one card for one. After an offer nobody
 * took (`refused`), it gives two cards for the same one if somebody could
 * have taken it, and asks for another card if nobody holds that one.
 */
function nextOffer(view: GameState, me: PlayerId, preset: Preset, refused: TradeOffer | null): Bargain | null {
  // The table can count every hand and read every pact: with no card held by anyone who may bargain, there is nobody to ask.
  if (!mayBargain(view, me)) return null;
  if (!view.players.some((p) => p.id !== me && handSize(view, p.id) > 0 && mayBargain(view, p.id))) return null;
  const plain = view.tradeOffer ? { ...view, tradeOffer: null } : view;
  const base = turnWorth(plain, me, preset);
  const wanted = wants(plain, me, preset, base);
  if (refused) {
    const asked = RESOURCES.filter((r) => refused.get[r] > 0);
    const someoneCould = plain.players.some((p) => refused.responses[p.id] === 'declined');
    if (someoneCould && asked.length === 1 && wanted.includes(asked[0])) {
      const sweeter = bargainsFor(plain, me, preset, base, asked[0], 2)[0];
      if (sweeter) return sweeter;
    }
  }
  for (const get of wanted.slice(0, 2)) {
    if (refused && refused.get[get] > 0) continue;
    const best = bargainsFor(plain, me, preset, base, get, 1)[0];
    if (best) return best;
  }
  return null;
}

/** What to do with the bot's own offer once the others have answered: seal it, try another, or withdraw it. */
function settleOffer(s: GameState, view: GameState, me: PlayerId, preset: Preset, offer: TradeOffer): Action {
  const takers = s.players.filter((p) => offer.responses[p.id] === 'accepted' && !nearWin(s, p.id, preset));
  if (takers.length > 0) {
    // With several takers, the one the cards help least: fewest points on the table, then fewest cards.
    takers.sort((a, b) => victoryPoints(s, a.id, false) - victoryPoints(s, b.id, false) || handSize(s, a.id) - handSize(s, b.id));
    return { type: 'confirmTrade', with: takers[0].id };
  }
  // The follow-up to a refusal is made here, with the refused offer at hand, so that the same offer is never made twice.
  if (s.offersUntaken < preset.offers) {
    const next = nextOffer(view, me, preset, offer);
    if (next) return { type: 'proposeTrade', give: next.give, get: next.get };
  }
  return { type: 'cancelTrade' };
}

/** Picks among the moves close to the best one, favouring the better. */
function pick(candidates: Candidate[], preset: Preset, random: () => number): Action {
  let best = candidates[0];
  for (const c of candidates) if (c.value > best.value) best = c;
  if (best.value >= WIN / 8 || preset.temperature <= 0) return best.action;

  const close = candidates.filter((c) => c.value >= best.value - preset.margin);
  const weights = close.map((c) => Math.exp((c.value - best.value) / preset.temperature));
  let roll = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < close.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return close[i].action;
  }
  return best.action;
}

/** The move `me` makes in `s`. `random` is the bot's own randomness, never the game's. */
export function chooseAction(s: GameState, me: PlayerId, preset: Preset, random: () => number, trace?: Trace): Action {
  const options = legalActions(s, me);
  if (options.length === 0) throw new Error(`The game is not waiting for player ${me}`);
  const answering = s.tradeOffer?.responses[me] === 'pending';
  // With one move open there is nothing to choose, unless it is an offer to answer (it may say why it refuses)
  // or a turn in which it may still make one: a hand that buys nothing is when a bargain is most needed.
  // A new line of bargaining opens only while nothing it asked this turn has gone untaken: a sealed trade may be followed by another.
  const mayOffer = s.step === 'actions' && s.currentPlayer === me && preset.planBudget > 0 && preset.offers > 0 && s.offersUntaken === 0 && mayBargain(s, me);
  if (options.length === 1 && !answering && !mayOffer) return options[0];

  const w = preset.weights;
  const view = determinize(s, me, random);
  const score: Score = (x) => evaluate(x, me, w);

  if (s.step === 'discard') return chooseDiscard(view, me, s.pendingDiscards[me], w);
  if (answering) return tradeAnswer(view, me, preset);
  if (s.step === 'omen') return pick(omenChoices(view, me, preset, score), preset, random);
  if (s.step === 'actions' && preset.planBudget > 0) {
    const mine = s.tradeOffer?.from === me ? s.tradeOffer : null;
    if (mine) return settleOffer(s, view, me, preset, mine);
    const move = options.length === 1 ? options[0] : pick(planTurn(view, me, preset, trace), preset, random);
    // It bargains when it would otherwise stop or pay the bank's price: whatever it can build by itself, it builds first.
    if (mayOffer && (move.type === 'endTurn' || move.type === 'bankTrade')) {
      const offer = nextOffer(view, me, preset, null);
      if (offer) return { type: 'proposeTrade', give: offer.give, get: offer.get };
    }
    return move;
  }

  const candidates: Candidate[] = [];
  const stay = score(view);
  for (const action of options) {
    // Rolling and ending the turn hand the game to chance or to a rival, so they
    // are scored as staying put. A bank trade is scored through what it leads to.
    if (action.type === 'endTurn') candidates.push({ action, value: stay });
    else if (action.type === 'rollDice') candidates.push({ action, value: stay + preset.beforeRoll });
    else candidates.push({ action, value: weighed(view, me, action, score) ?? result(view, me, action, score)?.value ?? -Infinity });
  }
  if (s.step === 'actions' && preset.tradeDepth > 0) {
    tradeChains(view, me, preset, new Set(options.map(key)), (after, purchase, first) =>
      candidates.push({ action: first, value: result(after, me, purchase, score)?.value ?? -Infinity }),
    );
  }
  return pick(candidates, preset, random);
}
