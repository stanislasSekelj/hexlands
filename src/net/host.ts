// The host's side of a room: the screen that runs the game for everyone at
// the table. Before the game it seats the friends who join. Once it begins it
// takes their moves, makes them, and sends each of them the game as their own
// seat may see it (engine/view.ts). The bots are played here too.

import { botDelay, botToAct, chooseAction, PRESETS } from '../bots';
import { actionPlayer, applyAction, isBot, RuleError, viewFor, type Action, type CovenId, type GameState, type Player, type PlayerId } from '../engine';
import { readAction } from './actions';
import { after as hiddenTabClock, type After } from './clock';
import { openLink, type Link } from './link';
import type { OnApplied, Session, SessionListener } from './session';
import { readTableEvent, type TableEvent } from './table';
import { cleanName, CLOSED, isSecret, newRoomCode, newSecret, roomAddress, type GuestMessage, type HostMessage, type LobbySeat, type Position } from './wire';

/** A seat as the host has set the table: `name` is used unless a friend plays it, who brings their own. */
export interface TableSeat {
  coven: CovenId;
  name: string;
  by: LobbySeat['by'];
}

/** What a host keeps to open the same room again: after a reload, or to continue a saved game. */
export interface RoomInfo {
  code: string;
  key: string;
  /** For each seat of the game, the token of the friend who holds it; null for the other seats. */
  owners: (string | null)[];
}

export interface HostOptions {
  /** The relay's address, as relayOrigin() gives it. */
  relay: string;
  /** Called with every move made, whoever made it. */
  onApplied: OnApplied;
  /** The room of a saved game, to open it again under the same code. */
  saved?: RoomInfo | null;
  /** Called when `info()` has changed, to save it. */
  onInfo?: (info: RoomInfo) => void;
  /** How long `bot` thinks before its move in `s`, in milliseconds. By default bots/turn.ts botDelay at the normal pace. */
  pace?: (s: GameState, bot: Player) => number;
  /** The timer the bots wait on. */
  after?: After;
}

interface Member {
  token: string;
  name: string;
  /** The relay's name for their connection; null while they are away. */
  id: string | null;
}

// A move the table has to watch before the next one can be followed: the dice
// have to land, a theft has to play out. The bots wait that much longer.
const DICE_MS = 2600;
const THEFT_MS = 3000;

function showTime(action: Action, prev: GameState, next: GameState): number {
  if (next.rollCount > prev.rollCount) return DICE_MS;
  if ((action.type === 'steal' || action.type === 'takeWithInk') && !isBot(prev.players[action.victim].controller)) return THEFT_MS;
  return 0;
}

function slim(s: GameState): Position {
  const { board: _board, config: _config, ...rest } = s;
  return rest;
}

/** A guest's message as read here: a move that could not be read is null. */
type Heard = Exclude<GuestMessage, { k: 'act' }> | { k: 'act'; action: Action | null };

/** What a guest sent, read with nothing taken on trust; null if it is not a message. */
function readGuestMessage(d: unknown): Heard | null {
  if (!d || typeof d !== 'object') return null;
  const m = d as Record<string, unknown>;
  if (m.k === 'hello') {
    return isSecret(m.token) ? { k: 'hello', token: m.token, name: cleanName(m.name) } : null;
  }
  if (m.k === 'sit') return Number.isInteger(m.seat) ? { k: 'sit', seat: m.seat as number } : null;
  // A move that cannot be read is still answered, so the guest's screen is not left waiting.
  if (m.k === 'act') return { k: 'act', action: readAction(m.action) };
  // A guest only squashes: the creatures are sent out from here.
  if (m.k === 'table') {
    const e = readTableEvent(m.e);
    return e?.k === 'squash' ? { k: 'table', e } : null;
  }
  return null;
}

export class HostRoom implements Session {
  readonly kind = 'host';
  code: string;
  live = false;
  /** True once this room cannot be hosted from here any more: the same game was opened in another tab or window. */
  replaced = false;
  away: PlayerId[] = [];
  /** Before the game: the table as the friends see it. */
  seats: LobbySeat[] = [];

  private readonly key: string;
  private link!: Link;
  private readonly listeners = new Set<SessionListener>();
  private readonly members = new Map<string, Member>(); // by token, in the order they first came
  private readonly conns = new Map<string, string>(); // the relay's name for a connection → token
  private table: TableSeat[] = [];
  private points = 0;
  private readonly sitting = new Map<CovenId, string>(); // before the game: seat → token
  private game: GameState | null = null;
  private owners: (string | null)[];
  private n = 0;
  private cancelBot: (() => void) | null = null;
  private closed = false;
  /** The creature on the table now, and how many times it has been squashed, and when last. */
  private critter = { id: -1, n: 0, at: 0 };

  constructor(private readonly options: HostOptions) {
    this.code = options.saved?.code ?? newRoomCode();
    this.key = options.saved?.key ?? newSecret();
    this.owners = options.saved?.owners ?? [];
    this.connect();
  }

  // ── The session the host's own screen plays through ───────────────────────

  get state(): GameState {
    if (!this.game) throw new Error('The game has not begun.');
    return this.game;
  }

  get lost(): boolean {
    return this.replaced;
  }

  play(action: Action): void {
    this.apply(action);
  }

  listen(listener: SessionListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Sends a creature out across every screen, or tells them it was squashed here. */
  tell(event: TableEvent): void {
    if (!this.game) return;
    if (event.k === 'critter') this.critter = { id: event.id, n: 0, at: 0 };
    else if (event.id !== this.critter.id || event.n <= this.critter.n) return;
    else this.critter = { id: event.id, n: event.n, at: Date.now() };
    this.broadcast({ k: 'table', e: event });
  }

  // ── Before the game ───────────────────────────────────────────────────────

  /** Sets the table: which seats there are, and which of them wait for a friend. */
  setTable(table: TableSeat[], points: number): void {
    if (this.game) return;
    this.table = table;
    this.points = points;
    this.seatEveryone();
    this.sendLobby();
  }

  /** Begins the game. Each `remote` seat goes to the friend sitting at its coven. */
  begin(state: GameState): void {
    this.owners = state.players.map((p) => (p.controller === 'remote' ? (this.sitting.get(p.coven) ?? null) : null));
    this.start(state);
  }

  /** Opens a saved game again. The friends who held its seats take them back as they return. */
  resume(state: GameState): void {
    if (this.owners.length !== state.players.length) this.owners = state.players.map(() => null);
    this.start(state);
  }

  info(): RoomInfo {
    return { code: this.code, key: this.key, owners: this.owners };
  }

  /**
   * Leaves the room. With `forGood` the guests are told the table is closed;
   * without it they wait, and find the game again if the host continues it.
   */
  close(forGood = false): void {
    this.closed = true;
    this.cancelBot?.();
    if (forGood) this.broadcast({ k: 'shut' });
    this.link.close();
    this.live = false;
    this.listeners.clear();
  }

  // ── The line ──────────────────────────────────────────────────────────────

  private connect(): void {
    this.link = openLink(roomAddress(this.options.relay, this.code, 'host', this.key), {
      open: () => {
        // Whoever was here may have gone while the line was down, and the relay
        // could not say so. Every guest says hello again when the host is back.
        this.conns.clear();
        for (const m of this.members.values()) m.id = null;
        this.live = true;
        this.refresh();
      },
      message: (m) => this.receive(m),
      down: (code, final) => {
        this.live = false;
        if (final && code === CLOSED.taken && !this.closed) {
          // Someone else's room has this code. Take another: the friends are known by their tokens, not by the code.
          this.code = newRoomCode();
          this.options.onInfo?.(this.info());
          this.connect();
        } else if (final) {
          this.replaced = true;
          this.cancelBot?.();
        }
        this.refresh();
      },
    });
  }

  private send(id: string, message: HostMessage): void {
    this.link.send({ to: id, d: message });
  }

  private broadcast(message: HostMessage): void {
    this.link.send({ to: '*', d: message });
  }

  private receive(frame: unknown): void {
    if (!frame || typeof frame !== 'object') return;
    const { from, d, left } = frame as { from?: unknown; d?: unknown; left?: unknown };
    if (typeof left === 'string') return this.gone(left);
    if (typeof from !== 'string') return;
    const message = readGuestMessage(d);
    if (!message) return;
    if (message.k === 'hello') this.hello(from, message.token, message.name);
    else if (message.k === 'sit') this.sit(from, message.seat);
    else if (message.k === 'table') this.squashed(from, message.e);
    else this.act(from, message.action);
  }

  // ── Who is here ───────────────────────────────────────────────────────────

  private hello(from: string, token: string, name: string): void {
    const before = this.conns.get(from);
    if (before && before !== token) this.members.get(before)!.id = null;
    let member = this.members.get(token);
    if (!member) {
      this.forgetStrangers();
      this.members.set(token, (member = { token, name: '', id: null }));
    }
    // The same person from a second tab: the first is no longer them.
    if (member.id && member.id !== from) this.conns.delete(member.id);
    member.id = from;
    member.name = name || member.name || 'A friend';
    this.conns.set(from, token);

    if (!this.game) {
      this.seatEveryone();
      return this.sendLobby();
    }
    this.admit(member);
    this.refresh();
    if (this.away.length > 0) this.send(from, { k: 'away', seats: this.away });
  }

  private gone(id: string): void {
    const token = this.conns.get(id);
    if (!token) return;
    this.conns.delete(id);
    const member = this.members.get(token);
    if (member?.id === id) member.id = null;
    if (this.game) return this.refresh();
    this.seatEveryone();
    this.sendLobby();
  }

  /** People who came once, hold no seat and have gone are forgotten, so the list cannot grow without end. */
  private forgetStrangers(): void {
    if (this.members.size < 40) return;
    for (const m of this.members.values()) if (!m.id && !this.owners.includes(m.token)) this.members.delete(m.token);
  }

  private memberAt(id: string): Member | null {
    return this.members.get(this.conns.get(id) ?? '') ?? null;
  }

  private here(token: string | null): boolean {
    return !!this.members.get(token ?? '')?.id;
  }

  private refresh(): void {
    this.seats = this.table.map((seat) => {
      if (seat.by !== 'friend') return { ...seat, taken: true };
      const member = this.members.get(this.sitting.get(seat.coven) ?? '');
      return { coven: seat.coven, name: member?.name ?? '', by: 'friend', taken: !!member };
    });
    const game = this.game;
    const away = game ? game.players.filter((p) => p.controller === 'remote' && !this.here(this.owners[p.id])).map((p) => p.id) : [];
    if (away.join() !== this.away.join()) {
      this.away = away;
      this.broadcast({ k: 'away', seats: away });
    }
    for (const l of [...this.listeners]) l.status?.();
  }

  // ── Seats before the game ─────────────────────────────────────────────────

  /** Frees the seats of those who left or whose seat is gone, then seats whoever stands, first come first. */
  private seatEveryone(): void {
    const open = this.table.filter((s) => s.by === 'friend').map((s) => s.coven);
    for (const [coven, token] of this.sitting) if (!open.includes(coven) || !this.here(token)) this.sitting.delete(coven);
    const seated = new Set(this.sitting.values());
    for (const m of this.members.values()) {
      if (!m.id || seated.has(m.token)) continue;
      const free = open.find((coven) => !this.sitting.has(coven));
      if (!free) break;
      this.sitting.set(free, m.token);
    }
  }

  private sit(from: string, index: number): void {
    const member = this.memberAt(from);
    const seat = this.table[index];
    if (this.game || !member || !seat || seat.by !== 'friend' || this.sitting.has(seat.coven)) return;
    for (const [coven, token] of this.sitting) if (token === member.token) this.sitting.delete(coven);
    this.sitting.set(seat.coven, member.token);
    this.sendLobby();
  }

  /** Tells the screen here and every friend how the table stands. */
  private sendLobby(): void {
    this.refresh();
    for (const m of this.members.values()) {
      if (!m.id) continue;
      const you = this.table.findIndex((s) => this.sitting.get(s.coven) === m.token);
      this.send(m.id, { k: 'lobby', seats: this.seats, you: you === -1 ? null : you, points: this.points });
    }
  }

  // ── The game ──────────────────────────────────────────────────────────────

  private start(state: GameState): void {
    this.game = state;
    this.n = 0;
    this.sitting.clear();
    this.options.onInfo?.(this.info());
    for (const m of this.members.values()) if (m.id) this.admit(m);
    this.refresh();
    this.wakeBots(0);
  }

  /** Gives a guest the game: their own seat, or one that is free, or word that there is none. */
  private admit(member: Member): void {
    const game = this.game;
    if (!game || !member.id) return;
    let seat = this.owners.indexOf(member.token);
    if (seat === -1) {
      // A seat nobody holds; failing that, one whose player has gone, so someone who lost their browser can come back on another.
      const friends = game.players.filter((p) => p.controller === 'remote');
      const free = friends.find((p) => this.owners[p.id] === null) ?? friends.find((p) => !this.here(this.owners[p.id]));
      if (!free) return this.send(member.id, { k: 'full' });
      seat = free.id;
      this.owners[seat] = member.token;
      this.options.onInfo?.(this.info());
    }
    this.send(member.id, { k: 'game', you: seat, n: this.n, state: viewFor(game, seat) });
  }

  private act(from: string, action: Action | null): void {
    const game = this.game;
    const member = this.memberAt(from);
    const seat = member ? this.owners.indexOf(member.token) : -1;
    if (!game || seat === -1) return;
    const no = (why: string) => this.send(from, { k: 'no', why });
    if (!action) return no('That move could not be read.');
    if (actionPlayer(game, action) !== seat) return no('That is not yours to do.');
    try {
      this.apply(action);
    } catch (e) {
      if (!(e instanceof RuleError)) console.error(e);
      no(e instanceof RuleError ? e.message : 'That move could not be made.');
    }
  }

  private apply(action: Action): void {
    const prev = this.state;
    const next = applyAction(prev, action);
    this.game = next;
    this.n++;
    this.options.onApplied(prev, action, next);
    for (const l of [...this.listeners]) l.position?.(next, action);
    for (const [id, token] of this.conns) {
      const seat = this.owners.indexOf(token);
      if (seat !== -1) this.send(id, { k: 'pos', n: this.n, state: slim(viewFor(next, seat)) });
    }
    this.wakeBots(showTime(action, prev, next));
  }

  /**
   * A guest squashed the creature on the table: the first to squash it each
   * time wins, and everyone else is shown their hand doing it.
   */
  private squashed(from: string, e: TableEvent): void {
    const member = this.memberAt(from);
    const seat = member ? this.owners.indexOf(member.token) : -1;
    const c = this.critter;
    if (!this.game || seat === -1 || e.k !== 'squash' || e.id !== c.id || e.n !== c.n + 1 || Date.now() - c.at < 300) return;
    const event: TableEvent = { ...e, by: seat };
    this.critter = { id: c.id, n: e.n, at: Date.now() };
    this.broadcast({ k: 'table', e: event });
    for (const l of [...this.listeners]) l.table?.(event);
  }

  /** If the game now waits for a bot, lets it move once it has thought and the table has seen the last move. */
  private wakeBots(showing: number): void {
    this.cancelBot?.();
    this.cancelBot = null;
    const game = this.game;
    const bot = game && botToAct(game);
    if (!game || !bot || this.closed || this.replaced) return;
    const level = bot.controller;
    if (!isBot(level)) return;
    const wait = this.options.after ?? hiddenTabClock;
    const think = this.options.pace ?? ((s: GameState, p: Player) => botDelay(s, p, false));
    this.cancelBot = wait(think(game, bot) + showing, () => {
      this.cancelBot = null;
      if (this.game === game) this.apply(chooseAction(game, bot.id, PRESETS[level], Math.random));
    });
  }
}
