// When a bot moves: which bot the game waits for, and how long it thinks
// first. Both the screen that runs a local game and the host of a room drive
// the bots with these, so the two tables keep the same pace.

import { actingPlayer, isBot as botPlays, type GameState, type Player, type PlayerId } from '../engine';

/**
 * The bot the game is waiting for, or null when it waits for a person or is
 * over. Discards and answers to an offer may come in any order, so a bot never
 * waits for a person to go first.
 */
export function botToAct(s: GameState): Player | null {
  // A person at another screen (`remote`) is not a bot: the game waits for them.
  const isBot = (id: PlayerId) => botPlays(s.players[id].controller);
  if (s.step === 'gameOver') return null;
  if (s.step === 'discard') {
    const id = Object.keys(s.pendingDiscards).map(Number).find(isBot);
    return id === undefined ? null : s.players[id];
  }
  const offer = s.tradeOffer;
  const answering = offer && s.players.find((p) => offer.responses[p.id] === 'pending' && isBot(p.id));
  if (answering) return answering;
  const who = actingPlayer(s);
  return who !== null && isBot(who) ? s.players[who] : null;
}

/** How long a bot waits before each move, in milliseconds, so a person can follow it. */
export function thinkingTime(fast: boolean, random: () => number = Math.random): number {
  return fast ? 140 : 650 + random() * 500;
}

/**
 * How long `bot` thinks before its next move in `s`. An answer to an offer
 * comes at once: three bots thinking one after another would hold the table up.
 */
export function botDelay(s: GameState, bot: Player, fast: boolean, random: () => number = Math.random): number {
  return thinkingTime(fast || s.tradeOffer?.responses[bot.id] === 'pending', random);
}
