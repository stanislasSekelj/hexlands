// What the players of a room say to each other. One player's screen, the
// host's, runs the game; everyone else's shows it and sends its moves there.
// The messages travel through a relay that only passes them on (see
// scripts/relay.mjs for its side of the wire, and worker/relay.ts).

import type { Action, CovenId, GameState, PlayerId } from '../engine';
import type { TableEvent } from './table';

/** A seat as the room shows it before the game starts. */
export interface LobbySeat {
  coven: CovenId;
  /** The player's name. Empty for a friend's seat nobody has taken yet. */
  name: string;
  /** Who plays it: someone at the host's screen, a bot, or a friend who joins. */
  by: 'host' | 'bot' | 'friend';
  /** For a friend's seat: whether someone has sat down. */
  taken: boolean;
}

/** A position without the board and the rules, which a game never changes. */
export type Position = Omit<GameState, 'board' | 'config'>;

export type GuestMessage =
  /** Sent on joining, and again whenever the host comes back. `token` is the guest's own secret: it is how the host knows them again after a reload. */
  | { k: 'hello'; token: string; name: string }
  /** Before the game: move to another free seat. */
  | { k: 'sit'; seat: number }
  | { k: 'act'; action: Action }
  /** A creature on the table squashed from this screen (table.ts). */
  | { k: 'table'; e: TableEvent };

export type HostMessage =
  | { k: 'lobby'; seats: LobbySeat[]; you: number | null; points: number }
  /**
   * The game as the guest's seat may see it (engine/view.ts), in full: the
   * answer to a `hello` once the game has begun. `n` counts the moves made
   * since the host opened the game.
   */
  | { k: 'game'; you: PlayerId; n: number; state: GameState }
  /**
   * The position after move `n`, without the two parts that never change. A
   * guest that is sent a number it did not expect has missed a move, and says
   * `hello` again.
   */
  | { k: 'pos'; n: number; state: Position }
  /** The guest's last move was turned away. */
  | { k: 'no'; why: string }
  /** The seats whose players have lost their connection. */
  | { k: 'away'; seats: PlayerId[] }
  /** The game has begun, and this guest has no seat in it. */
  | { k: 'full' }
  /** The host has closed the room. */
  | { k: 'shut' }
  /** A creature crossing the table, or one squashed (table.ts). */
  | { k: 'table'; e: TableEvent };

/** Why the relay closed a connection for good. */
export const CLOSED = { noRoom: 4404, taken: 4403, replaced: 4409, full: 4429 } as const;

// No I, O, 0 or 1: a code is read aloud and typed.
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 5;

function randomText(length: number, letters: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => letters[b % letters.length]).join('');
}

export function newRoomCode(): string {
  return randomText(CODE_LENGTH, CODE_LETTERS);
}

/** A secret nobody could guess: the host's key to a room, a guest's token. */
export function newSecret(): string {
  return randomText(24, 'abcdefghijklmnopqrstuvwxyz0123456789');
}

/** Whether `text` could be a secret newSecret made. The relays check a host's key the same way. */
export function isSecret(text: unknown): text is string {
  return typeof text === 'string' && /^[a-z0-9]{12,64}$/.test(text);
}

/** A code as typed or pasted, or null if it could not be one. */
export function readRoomCode(text: string): string | null {
  const code = text.trim().toUpperCase();
  return new RegExp(`^[A-Z0-9]{4,8}$`).test(code) ? code : null;
}

/** The names a guest may give: short, one line. */
export function cleanName(text: unknown): string {
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 16) : '';
}

/** Where the relay for this page is: beside the page, unless the build names another (VITE_RELAY). */
export function relayOrigin(): string {
  const named = import.meta.env?.VITE_RELAY as string | undefined;
  if (named) return named.replace(/\/$/, '');
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`;
}

export function roomAddress(relay: string, code: string, role: 'host' | 'guest', key?: string): string {
  return `${relay}/room/${code}?role=${role}${key ? `&key=${key}` : ''}`;
}
