// A guest's side of a room: the game runs on the host's screen, and this one
// shows the copy the host sends for its seat and sends its own moves back.

import type { Action, GameState, PlayerId } from '../engine';
import { openLink, type Link } from './link';
import type { Session, SessionListener } from './session';
import { readTableEvent, type TableEvent } from './table';
import { CLOSED, roomAddress, type GuestMessage, type HostMessage, type LobbySeat } from './wire';

/**
 * Why a guest is out of the room for good. `noRoom`: no room is open under
 * the code. `roomFull`: too many people are connected to it. `tableFull`: the
 * game has no seat for them. `shut`: the host closed the table.
 */
export type GuestEnd = 'noRoom' | 'roomFull' | 'tableFull' | 'shut';

export interface GuestOptions {
  /** The relay's address, as relayOrigin() gives it. */
  relay: string;
  code: string;
  /** This guest's own secret (wire.ts newSecret), kept by their browser: the host knows them by it when they come back. */
  token: string;
  name: string;
}

export interface Lobby {
  seats: LobbySeat[];
  /** The seat the guest has been given, if any. */
  you: number | null;
  points: number;
}

const RETRY_MS = 4000;

export class GuestRoom implements Session {
  readonly kind = 'guest';
  readonly code: string;
  /** `joining` until the host answers, then the `lobby` before the game or the `game`; `over` when `end` says why. */
  phase: 'joining' | 'lobby' | 'game' | 'over' = 'joining';
  end: GuestEnd | null = null;
  lobby: Lobby | null = null;
  /** The seat played from this screen, once the game has begun. */
  you: PlayerId | null = null;
  away: PlayerId[] = [];
  /** False while the host cannot be reached. */
  live = false;
  /**
   * Counts the times the host sent the game whole instead of move by move:
   * on joining, and after either side lost the line. A screen showing the
   * game starts again from `state` when this changes.
   */
  epoch = 0;

  private link!: Link;
  private name: string;
  private game: GameState | null = null;
  private n = -1;
  private answered = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private readonly listeners = new Set<SessionListener>();

  constructor(private readonly options: GuestOptions) {
    this.code = options.code;
    this.name = options.name;
    this.connect();
  }

  get state(): GameState {
    if (!this.game) throw new Error('The game has not begun.');
    return this.game;
  }

  get lost(): boolean {
    return this.phase === 'over';
  }

  /** Sends a move to the host. The answer is a new position, or `refused`. */
  play(action: Action): void {
    if (!this.live) {
      for (const l of [...this.listeners]) l.refused?.('The host cannot be reached. Nothing was sent.');
      return;
    }
    this.say({ k: 'act', action });
  }

  listen(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Tells the host, and through it the table, that a creature was squashed here. */
  tell(event: TableEvent): void {
    if (this.live && this.phase === 'game' && event.k === 'squash') this.say({ k: 'table', e: event });
  }

  /** Before the game: moves to another free seat. */
  sit(seat: number): void {
    this.say({ k: 'sit', seat });
  }

  /** Before the game: changes the name the table sees. */
  rename(name: string): void {
    this.name = name;
    this.hello();
  }

  close(): void {
    clearTimeout(this.retry);
    this.link.close();
    this.live = false;
    this.listeners.clear();
  }

  private connect(): void {
    this.link = openLink(roomAddress(this.options.relay, this.code, 'guest'), {
      // The relay speaks first: it says whether the host is there.
      open: () => {},
      message: (m) => this.receive(m),
      down: (code, final) => {
        this.live = false;
        if (final && code === CLOSED.noRoom && this.answered) {
          // The relay has forgotten a room this guest was in: it was restarted, or everyone was away at once. The host may open it again.
          this.retry = setTimeout(() => this.connect(), RETRY_MS);
        } else if (final) {
          this.finish(code === CLOSED.full ? 'roomFull' : 'noRoom');
        }
        this.changed();
      },
    });
  }

  private say(message: GuestMessage): void {
    this.link.send(message);
  }

  private hello(): void {
    this.say({ k: 'hello', token: this.options.token, name: this.name });
  }

  private changed(): void {
    for (const l of [...this.listeners]) l.status?.();
  }

  private finish(end: GuestEnd): void {
    this.phase = 'over';
    this.end = end;
    this.live = false;
    clearTimeout(this.retry);
    this.link.close();
  }

  private receive(frame: unknown): void {
    if (!frame || typeof frame !== 'object') return;
    const { host, d } = frame as { host?: unknown; d?: unknown };
    if (typeof host === 'boolean') {
      this.live = host;
      if (host) this.hello();
      return this.changed();
    }
    if (d && typeof d === 'object' && typeof (d as { k?: unknown }).k === 'string') this.heard(d as HostMessage);
  }

  // The host runs the game, so what it says is taken as said.
  private heard(m: HostMessage): void {
    this.answered = true;
    switch (m.k) {
      case 'lobby':
        this.phase = 'lobby';
        this.lobby = { seats: m.seats, you: m.you, points: m.points };
        break;
      case 'game':
        this.phase = 'game';
        this.game = m.state;
        this.you = m.you;
        this.n = m.n;
        this.epoch++;
        break;
      case 'pos': {
        const before = this.game;
        // A move went missing: ask for the game whole.
        if (!before || m.n !== this.n + 1) return this.hello();
        this.n = m.n;
        const next: GameState = { ...m.state, board: before.board, config: before.config };
        this.game = next;
        for (const l of [...this.listeners]) l.position?.(next, null);
        return;
      }
      case 'no':
        for (const l of [...this.listeners]) l.refused?.(m.why);
        return;
      case 'away':
        this.away = m.seats;
        break;
      case 'full':
        this.finish('tableFull');
        break;
      case 'shut':
        this.finish('shut');
        break;
      case 'table': {
        const e = readTableEvent(m.e);
        if (e) for (const l of [...this.listeners]) l.table?.(e);
        return;
      }
    }
    this.changed();
  }
}
