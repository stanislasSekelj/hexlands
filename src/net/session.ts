// A game as the screen meets it: somewhere to send a move, and a stream of
// positions to show. The screen does not know whether the game runs here for
// this screen alone, here for a room, or on a friend's computer.

import { applyAction, type Action, type GameState, type PlayerId } from '../engine';
import type { TableEvent } from './table';

export interface SessionListener {
  /** A new position. `action` is the move that led to it, when this screen runs the game; null for a guest. */
  position?(next: GameState, action: Action | null): void;
  /** A move sent to the host was turned away. */
  refused?(why: string): void;
  /** `away`, `live` or `room` changed. */
  status?(): void;
  /** In a room: something happened on the table at another screen (table.ts). */
  table?(event: TableEvent): void;
}

export interface Session {
  /** `local`: one screen, no room. `host`: this screen runs the game for a room. `guest`: the host does. */
  readonly kind: 'local' | 'host' | 'guest';
  /** The position now. For a guest, as their seat may see it. */
  readonly state: GameState;
  /** In a room: the seats whose players have lost their connection. */
  readonly away: readonly PlayerId[];
  /** In a room: false while this screen cannot reach it (for a guest, also while the host is gone). */
  readonly live: boolean;
  /** In a room: true once this screen is out of it for good (the same game was opened to host somewhere else). */
  readonly lost: boolean;
  /** In a room: its code, to show and to invite with. */
  readonly code: string | null;
  /**
   * Makes a move. Where the game runs here it is applied at once, and an
   * illegal one throws the engine's RuleError. A guest's is sent to the host:
   * the answer is a new position, or `refused`.
   */
  play(action: Action): void;
  /** In a room: tells the other screens what happened on the table here. Absent on a screen alone. */
  tell?(event: TableEvent): void;
  listen(listener: SessionListener): () => void;
}

/** Called with every move made where the game runs, to save it and add it to the record. */
export type OnApplied = (prev: GameState, action: Action, next: GameState) => void;

/** A game on this screen alone. */
export function localSession(initial: GameState, onApplied: OnApplied): Session {
  let state = initial;
  const listeners = new Set<SessionListener>();
  return {
    kind: 'local',
    get state() {
      return state;
    },
    away: [],
    live: true,
    lost: false,
    code: null,
    play(action) {
      const prev = state;
      state = applyAction(prev, action);
      onApplied(prev, action, state);
      for (const l of [...listeners]) l.position?.(state, action);
    },
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
