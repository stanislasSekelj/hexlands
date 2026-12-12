// The game as one seat may see it, for a screen that is not the one running
// the game (see src/net). The copy is a whole, legal position, so everything
// that reads a GameState works on it unchanged; what the seat cannot see has
// been dealt again at random, and keeps only its counts.

import { determinize } from './hidden';
import { pactRules, pactsSealed } from './queries';
import type { GameEvent, GameState, Player, PlayerId } from './types';

/**
 * A copy of `s` for the screen where `seat` is played.
 *
 * Hidden from it (see `determinize`, which does the dealing):
 *   - the seed and the state of the dice, which would give away every roll to come;
 *   - the order of the scroll deck, and which scrolls each rival holds;
 *   - which resources each rival holds, apart from a hand Hexbinding Ink is
 *     reading and the cards an open offer shows;
 *   - the card the Shade or Hexbinding Ink took in a theft between two other players;
 *   - each rival's pact, while pacts are sealed (see `sealed` below).
 * How many cards and scrolls everyone holds stays true, as it is at a table.
 *
 * `controller` is told from that screen's side: `seat` is the person there,
 * and every other person is `remote`.
 *
 * Once the game is over nothing is dealt again: the end shows every Relic.
 */
export function viewFor(s: GameState, seat: PlayerId, random: () => number = Math.random): GameState {
  const v = s.step === 'gameOver' ? { ...s, seed: 0, rngState: 0 } : determinize(s, seat, random);
  v.log = s.log.map((e) => unseen(e, seat));
  v.players = v.players.map((p) => {
    const controller = p.id === seat ? 'person' : p.controller === 'person' ? 'remote' : p.controller;
    const shown = p.id === seat || !pactsSealed(s) ? p : sealed(s, p);
    return controller === shown.controller ? shown : { ...shown, controller };
  });
  return v;
}

/**
 * A rival as a screen may know them while pacts are sealed: with no pact,
 * and with the pieces and rerolls of a player who holds none, since a
 * different supply would name the pact.
 *
 * One pact cannot be kept back: a pact that changes what an award scores is
 * read off the score, which the whole table sees, as soon as its holder
 * takes that award. The screen needs it from then on to count their points.
 */
function sealed(s: GameState, p: Player): Player {
  const rules = pactRules(s, p.id);
  const scored = rules.awardPoints ?? {};
  if ((scored.longestRoad !== undefined && s.longestRoad.holder === p.id) || (scored.largestArmy !== undefined && s.largestArmy === p.id)) return p;
  const supply = { ...s.config.pieces, ...rules.pieces };
  return {
    ...p,
    pact: null,
    omensLeft: 0,
    piecesLeft: {
      roads: p.piecesLeft.roads + s.config.pieces.roads - supply.roads,
      settlements: p.piecesLeft.settlements + s.config.pieces.settlements - supply.settlements,
      cities: p.piecesLeft.cities + s.config.pieces.cities - supply.cities,
    },
  };
}

/** A theft as `seat` may read it: the card is named only to the two players it passed between. */
function unseen(e: GameEvent, seat: PlayerId): GameEvent {
  if ((e.kind !== 'steal' && e.kind !== 'inkTheft') || e.thief === seat || e.victim === seat) return e;
  const { turn, thief, victim } = e;
  return e.kind === 'steal' ? { turn, kind: 'stealUnseen', thief, victim } : { turn, kind: 'inkTheftUnseen', thief, victim };
}
