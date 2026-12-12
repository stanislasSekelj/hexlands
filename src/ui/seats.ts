// Who is at this screen: whose cards the ledger shows, and whom the screen waits for.
// Which bot moves, and when, is src/bots/turn.ts.

import { isBot as botPlays, pactsSealed, type GameState, type Player, type PlayerId } from '../engine';

/**
 * Whose cards the ledger shows. On a person's turn, theirs. On a bot's turn,
 * the cards of the only person at the table, so they can plan while they wait.
 * With several people, or none, a bot's turn shows nobody's: a bot's hand and
 * its Relics stay hidden, as a rival's would be across a real table.
 */
export function handOnShow(s: GameState): Player | null {
  const current = s.players[s.currentPlayer];
  if (current.controller === 'person') return current;
  const people = s.players.filter((p) => p.controller === 'person');
  return people.length === 1 ? people[0] : null;
}

/** Whether the seat is played at this screen. In a room, other people's seats are `remote`. */
export function isHere(p: Player): boolean {
  return p.controller === 'person';
}

/**
 * Whether this screen shows `p`'s pact. A sealed pact is read only at the
 * screen where its holder sits: people at one screen see each other's, as
 * they see each other's cards, and never a bot's or a distant player's. A
 * table of bots alone has nobody to keep a pact from, and shows them all.
 */
export function pactOnShow(s: GameState, p: Player): boolean {
  if (p.pact === null) return false;
  return !pactsSealed(s) || isHere(p) || s.players.every((x) => botPlays(x.controller));
}

/**
 * The player the screen waits for when nobody at it is asked to move: a bot,
 * or a person at another screen. Null when someone here is asked, or the game
 * is over. An offer does not count: the player whose turn it is can still
 * act while the others think it over.
 */
export function awaited(s: GameState): Player | null {
  if (s.step === 'gameOver') return null;
  const asked = s.step === 'discard' ? Object.keys(s.pendingDiscards).map(Number) : s.step === 'overgrowth' ? s.pendingOvergrowth : [s.currentPlayer];
  return asked.some((id) => isHere(s.players[id])) ? null : s.players[asked[0]];
}

/** The first of `asked` who is at this screen: the one a dialog is put to. */
export function askedHere(s: GameState, asked: PlayerId[]): PlayerId | null {
  return asked.find((id) => isHere(s.players[id])) ?? null;
}

/** The person here who has yet to answer an offer made from another screen, if any. */
export function offeredHere(s: GameState): PlayerId | null {
  const offer = s.tradeOffer;
  if (!offer || isHere(s.players[offer.from])) return null;
  return s.players.find((p) => isHere(p) && offer.responses[p.id] === 'pending')?.id ?? null;
}

const FAST_BOTS_KEY = 'hexlands.fastBots';

/** Whether the bots were asked to play fast (the ledger's pace button). */
export function fastBots(): boolean {
  return localStorage.getItem(FAST_BOTS_KEY) === '1';
}

export function setFastBots(fast: boolean): void {
  localStorage.setItem(FAST_BOTS_KEY, fast ? '1' : '0');
}
