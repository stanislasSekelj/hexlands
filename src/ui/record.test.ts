import { describe, expect, it } from 'vitest';
import { chooseAction, PRESETS } from '../bots';
import { actingPlayer, applyAction, createGame, isBot, RESOURCES, type Action, type Controller } from '../engine';
import { addMove, continues, recordFile, recordMove, recordText, startRecord, type GameRecord } from './record';

/** A small seeded generator, so a failing game can be played again. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEATS: { name: string; coven: 'ashen' | 'drowned' | 'thorn' | 'hollow'; controller: Controller }[] = [
  { name: 'Ada', coven: 'ashen', controller: 'medium' },
  { name: 'Bram', coven: 'drowned', controller: 'easy' },
  { name: 'Cole', coven: 'thorn', controller: 'easy' },
  { name: 'Dara', coven: 'hollow', controller: 'medium' },
];

const table = (seed: number, names = SEATS.map((p) => p.name)) =>
  createGame({ seed, players: SEATS.map((p, i) => ({ ...p, name: names[i], color: '#000' })), rules: { pactDeal: 'coven' } });

/** A whole game between bots, recorded from move `recordFrom` on, the way the game screen records it. */
function play(seed: number, recordFrom = 0, names?: string[]) {
  const first = table(seed, names);
  const random = seeded(seed + 5);
  const actions: Action[] = [];
  let record: GameRecord | null = null;
  let s = first;
  for (let n = 0; s.step !== 'gameOver'; n++) {
    if (n > 30000) throw new Error('The game did not end');
    if (n === recordFrom) record = startRecord(s, n === 0);
    const who = actingPlayer(s)!;
    const level = s.players[who].controller;
    if (!isBot(level)) throw new Error('Only bots sit at this table');
    const action = chooseAction(s, who, PRESETS[level], random);
    const next = applyAction(s, action);
    actions.push(action);
    if (record) addMove(record, recordMove(s, action, next), next);
    s = next;
  }
  return { first, end: s, record: record!, actions };
}

const game = play(4);
const file = recordFile(game.record, game.end, '2026-12-12T00:00:00.000Z');

describe('the record of a game', () => {
  it('has every move, and every event the log gained', () => {
    const { record, actions, first, end } = game;
    expect(record.moves.map((m) => m.action)).toEqual(actions);
    expect(record.moves.reduce((n, m) => n + m.events.length, 0)).toBe(end.logSeq - first.logSeq);
  });

  it('accounts for every card: the hands at the start and the changes give the hands at the end', () => {
    const { record, end } = game;
    for (const p of end.players) {
      for (const r of RESOURCES) {
        const changes = record.moves.reduce((n, m) => n + (m.cards[p.id]?.[r] ?? 0), 0);
        expect(record.start.hands[p.id][r] + changes).toBe(p.resources[r]);
      }
    }
  });

  it('plays the same game again from its actions', () => {
    let s = table(4);
    for (const m of game.record.moves) s = applyAction(s, m.action);
    expect(s).toEqual(game.end);
  });

  it('names who made each move, also when it is not their turn', () => {
    const { record, first } = game;
    // Replay, to know whose turn each move was made in.
    let s = first;
    let offTurn = 0;
    for (const m of record.moves) {
      if ('player' in m.action) expect(m.player).toBe(m.action.player);
      else expect(m.player).toBe(actingPlayer(s));
      if (m.player !== s.currentPlayer) offTurn++;
      s = applyAction(s, m.action);
    }
    expect(record.moves.some((m) => m.action.type === 'discard')).toBe(true);
    expect(offTurn).toBeGreaterThan(0);
  });

  it('goes on from the saved game it was kept beside, and from no other', () => {
    const { record, first, end } = game;
    const stored = JSON.parse(JSON.stringify(record)) as GameRecord;
    expect(continues(stored, end)).toBe(true);
    expect(continues(stored, first)).toBe(false);
    expect(continues(stored, { ...end, seed: end.seed + 1 })).toBe(false);
  });
});

describe('the file', () => {
  const hand = (name: string) => file.players.find((p) => p.name === name)!;

  it('says how the game ended and who sat where', () => {
    const { end } = game;
    expect(file.complete).toBe(true);
    expect(file.seed).toBe(4);
    expect(file.result).toEqual({ endedBy: end.endReason, winners: end.winners.map((id) => SEATS[id].name), turns: end.turn });
    expect(file.players.map((p) => [p.name, p.coven, p.playedBy])).toEqual(SEATS.map((p) => [p.name, p.coven, p.controller]));
    expect(file.players.filter((p) => p.won).map((p) => p.id)).toEqual(end.winners);
    for (const p of end.players) expect(hand(p.name).cardsAtEnd).toEqual(p.resources);
  });

  it('adds up, for each player and each kind of move, the cards gained and lost', () => {
    for (const p of file.players) {
      const rows = file.cardsByMove.filter((row) => row.player === p.name);
      for (const r of RESOURCES) {
        const gained = rows.reduce((n, row) => n + (row.gained[r] ?? 0), 0);
        const lost = rows.reduce((n, row) => n + (row.lost[r] ?? 0), 0);
        expect(p.cardsAtStart[r] + gained - lost).toBe(p.cardsAtEnd[r]);
      }
      // Rolls pay everyone, whoever cast the dice, and nobody loses a card to one.
      const rolls = rows.filter((row) => row.move === 'rollDice');
      expect(rolls.map((row) => row.by).sort()).toEqual(['a rival', 'self']);
      for (const row of rolls) {
        expect(Object.keys(row.gained).length).toBeGreaterThan(0);
        expect(row.lost).toEqual({});
      }
      // What a player builds and trades is their own doing.
      for (const row of rows) if (/^(build|bankTrade|brew|buyDev)/.test(row.move)) expect(row.by).toBe('self');
    }
    const moves = new Set(file.cardsByMove.map((row) => row.move));
    for (const kind of ['placeSetupSettlement', 'rollDice', 'bankTrade', 'buildRoad', 'discard'] as const) expect(moves.has(kind)).toBe(true);
  });

  it("shows, after each move, the hands of the players whose cards it changed", () => {
    const last: Record<string, unknown> = {};
    for (const m of file.moves) {
      expect(Object.keys(m.hands)).toEqual(Object.keys(m.cards));
      Object.assign(last, m.hands);
    }
    for (const p of file.players) expect(last[p.name]).toEqual(p.cardsAtEnd);
  });

  it('carries the ledger’s line for a move, and the card a theft took', () => {
    const roll = file.moves.find((m) => m.action.type === 'rollDice')!;
    expect(roll.text[0]).toMatch(/cast \d \+ \d = \d+/);
    const theft = file.moves.find((m) => m.events.some((e) => e.kind === 'steal'));
    expect(theft).toBeDefined();
    const taken = theft!.events.find((e) => e.kind === 'steal')!;
    if (taken.kind !== 'steal') throw new Error('unreachable');
    expect(theft!.cards[SEATS[taken.thief].name][taken.resource]).toBe(1);
    expect(theft!.cards[SEATS[taken.victim].name][taken.resource]).toBe(-1);
  });

  it('is written as JSON with one line for each move', () => {
    const text = recordText(file);
    expect(JSON.parse(text)).toEqual(JSON.parse(JSON.stringify(file)));
    expect(text.split('\n').filter((line) => line.startsWith('    {"n":'))).toHaveLength(file.moves.length);
    expect(text.split('\n').filter((line) => line.startsWith('    {"player":'))).toHaveLength(file.cardsByMove.length);
  });
});

describe('a record that begins after the game did', () => {
  const late = play(4, 60);
  const partial = recordFile(late.record, late.end, '2026-12-12T00:00:00.000Z');

  it('says so, and still accounts for every card from where it begins', () => {
    expect(partial.complete).toBe(false);
    expect(partial.moves).toHaveLength(late.actions.length - 60);
    expect(partial.recordedFromTurn).toBe(late.record.start.turn);
    expect(partial.about.join(' ')).toMatch(/begins after the game did/);
    for (const p of partial.players) {
      const rows = partial.cardsByMove.filter((row) => row.player === p.name);
      for (const r of RESOURCES) {
        const net = rows.reduce((n, row) => n + (row.gained[r] ?? 0) - (row.lost[r] ?? 0), 0);
        expect(p.cardsAtStart[r] + net).toBe(p.cardsAtEnd[r]);
      }
    }
  });
});

describe('players who share a name', () => {
  it('are told apart by their coven', () => {
    const twins = play(4, 0, ['Ada', 'Bram', 'Ada', 'Dara']);
    const doc = recordFile(twins.record, twins.end, '2026-12-12T00:00:00.000Z');
    expect(doc.players.map((p) => p.name)).toEqual(['Ada (The Ashen Circle)', 'Bram', 'Ada (The Thorn Covenant)', 'Dara']);
    expect(new Set(doc.cardsByMove.map((row) => row.player)).size).toBe(4);
  });
});
