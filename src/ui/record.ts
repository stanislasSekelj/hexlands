// The record of a game: every move made at the table, and what it did to each
// player's cards. It is kept beside the saved game, and when the game ends it
// can be saved as a JSON file, to see afterwards where a player's cards came
// from.
//
// Nothing here knows a rule. A move is whatever was sent to the engine, its
// effects are read off the positions before and after, and the totals are
// grouped by the move's own type. So a new kind of move shows up by itself.

import { COVEN_INFO } from '../content';
import {
  actingPlayer,
  RESOURCES,
  victoryPoints,
  type Action,
  type GameEvent,
  type GameState,
  type PlayerId,
  type Resource,
  type ResourceBag,
} from '../engine';
import { formatEvent } from './format';

type Cards = Partial<Record<Resource, number>>;

/** One move, as it is stored while the game is played. */
export interface Move {
  turn: number;
  step: GameState['step'];
  /** Who made the move. Not always the player whose turn it is: a discard, an answer to an offer. */
  player: PlayerId;
  action: Action;
  /** What the game's log gained. */
  events: GameEvent[];
  /** The change in each player's cards, by player id. A player with no change is left out. */
  cards: Record<number, Cards>;
}

export interface GameRecord {
  version: 1;
  seed: number;
  /** False when recording began after the game did, as for a game saved before records were kept. */
  fromStart: boolean;
  /** The turn recording began in, and each player's cards then. */
  start: { turn: number; hands: ResourceBag[] };
  /** The game's count of logged events after the last move here. A saved game with another count has gone on without this record. */
  logSeq: number;
  moves: Move[];
}

/** A new record, beginning at this position. */
export function startRecord(s: GameState, fromStart: boolean): GameRecord {
  return {
    version: 1,
    seed: s.seed,
    fromStart,
    start: { turn: s.turn, hands: s.players.map((p) => ({ ...p.resources })) },
    logSeq: s.logSeq,
    moves: [],
  };
}

/** Whether this record ends exactly where the game stands, so the next move can be added to it. */
export function continues(record: GameRecord, s: GameState): boolean {
  return record.version === 1 && record.seed === s.seed && record.logSeq === s.logSeq && Array.isArray(record.moves);
}

/** What one move did, read off the positions before and after it. */
export function recordMove(prev: GameState, action: Action, next: GameState): Move {
  const cards: Record<number, Cards> = {};
  for (const p of next.players) {
    const change: Cards = {};
    for (const r of RESOURCES) {
      const d = p.resources[r] - prev.players[p.id].resources[r];
      if (d !== 0) change[r] = d;
    }
    if (Object.keys(change).length > 0) cards[p.id] = change;
  }
  return {
    turn: prev.turn,
    step: prev.step,
    player: 'player' in action ? action.player : (actingPlayer(prev) ?? prev.currentPlayer),
    action,
    events: next.log.slice(Math.max(0, next.log.length - (next.logSeq - prev.logSeq))),
    cards,
  };
}

/** Adds a move to the record. `next` is the position the move led to. */
export function addMove(record: GameRecord, move: Move, next: GameState): void {
  record.moves.push(move);
  record.logSeq = next.logSeq;
}

// ── The file ────────────────────────────────────────────────────────────────

/** One line of the totals: what one kind of move brought a player, and cost them, over the game. */
export interface CardsByMove {
  player: string;
  move: Action['type'];
  /** Whether the player made those moves, or a rival did: a roll pays everyone, and a theft has two sides. */
  by: 'self' | 'a rival';
  /** How many such moves changed this player's cards. */
  times: number;
  gained: Cards;
  lost: Cards;
}

export interface RecordFile {
  game: 'Hexlands';
  exported: string;
  about: string[];
  /** False when the record begins after the game did. */
  complete: boolean;
  recordedFromTurn: number;
  seed: number;
  result: { endedBy: GameState['endReason']; winners: string[]; turns: number };
  players: {
    id: PlayerId;
    name: string;
    coven: string;
    /** The pact the player held, by its id in the rules; null in a game without pacts. */
    pact: string | null;
    playedBy: string;
    points: number;
    won: boolean;
    cardsAtStart: ResourceBag;
    cardsAtEnd: ResourceBag;
  }[];
  cardsByMove: CardsByMove[];
  rules: GameState['config'];
  moves: {
    n: number;
    turn: number;
    step: GameState['step'];
    player: string;
    action: Action;
    /** The ledger's own lines for this move. */
    text: string[];
    /** The change in each player's cards. */
    cards: Record<string, Cards>;
    /** What those players held after the move. */
    hands: Record<string, ResourceBag>;
    events: GameEvent[];
  }[];
}

/** Each player's name, with the coven added where two players share a name. */
function labels(s: GameState): string[] {
  return s.players.map((p) =>
    s.players.some((q) => q.id !== p.id && q.name === p.name) ? `${p.name} (${COVEN_INFO[p.coven].name})` : p.name,
  );
}

/** The record as the document that is saved: players by name, running hands, and the totals. */
export function recordFile(record: GameRecord, s: GameState, exported: string): RecordFile {
  const label = labels(s);
  const hands = record.start.hands.map((h) => ({ ...h }));
  const totals = new Map<string, CardsByMove>();

  const moves = record.moves.map((m, i) => {
    const cards: Record<string, Cards> = {};
    const after: Record<string, ResourceBag> = {};
    for (const [id, change] of Object.entries(m.cards)) {
      const who = label[Number(id)];
      const by = Number(id) === m.player ? 'self' : 'a rival';
      const key = `${id}:${m.action.type}:${by}`;
      const row = totals.get(key) ?? { player: who, move: m.action.type, by, times: 0, gained: {}, lost: {} };
      totals.set(key, row);
      row.times++;
      for (const r of RESOURCES) {
        const d = change[r] ?? 0;
        if (d === 0) continue;
        hands[Number(id)][r] += d;
        const side = d > 0 ? row.gained : row.lost;
        side[r] = (side[r] ?? 0) + Math.abs(d);
      }
      cards[who] = change;
      after[who] = { ...hands[Number(id)] };
    }
    return {
      n: i + 1,
      turn: m.turn,
      step: m.step,
      player: label[m.player],
      action: m.action,
      text: m.events.map((e) => formatEvent(s, e)).filter((line): line is string => line !== null),
      cards,
      hands: after,
      events: m.events,
    };
  });

  const order = (row: CardsByMove) => label.indexOf(row.player);
  return {
    game: 'Hexlands',
    exported,
    about: [
      'Every move of one game, in the order it was made.',
      "In a move, 'cards' is the change the move made to each player's cards, and 'hands' is what those players held after it.",
      "'cardsByMove' adds those changes up for each player and each kind of move: where a player's cards came from, and where they went. 'by' says whether the player made those moves or a rival did.",
      "'text' is what the ledger showed. It does not name a stolen card; 'cards' does.",
      record.fromStart
        ? "Sending each move's 'action' to a new game with this seed, these rules and these players, in order, plays the same game again."
        : 'This record begins after the game did, so the moves before it are missing.',
    ],
    complete: record.fromStart,
    recordedFromTurn: record.start.turn,
    seed: s.seed,
    result: { endedBy: s.endReason, winners: s.winners.map((id) => label[id]), turns: s.turn },
    players: s.players.map((p) => ({
      id: p.id,
      name: label[p.id],
      coven: p.coven,
      pact: p.pact,
      playedBy: p.controller,
      points: victoryPoints(s, p.id, true),
      won: s.winners.includes(p.id),
      cardsAtStart: record.start.hands[p.id],
      cardsAtEnd: { ...p.resources },
    })),
    cardsByMove: [...totals.values()].sort((a, b) => order(a) - order(b)),
    rules: s.config,
    moves,
  };
}

/**
 * The document as text: JSON with one line for each player, each total and
 * each move, so the file can be read, and searched, line by line.
 */
export function recordText(file: RecordFile): string {
  const line = (v: unknown) => JSON.stringify(v);
  const value = (v: unknown): string => {
    if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => `    ${line(x)}`).join(',\n')}\n  ]` : '[]';
    if (v !== null && typeof v === 'object') {
      const entries = Object.entries(v);
      return entries.length ? `{\n${entries.map(([k, x]) => `    ${line(k)}: ${line(x)}`).join(',\n')}\n  }` : '{}';
    }
    return line(v);
  };
  return `{\n${Object.entries(file)
    .map(([k, v]) => `  ${line(k)}: ${value(v)}`)
    .join(',\n')}\n}\n`;
}
