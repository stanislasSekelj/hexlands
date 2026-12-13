// A host and its guests, talking through the real relay on a local port.

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { serveRelay } from '../../scripts/relay.mjs';
import { actingPlayer, actionPlayer, bagTotal, createGame, isBot, legalActions, type Action, type GameState, type PlayerId } from '../engine';
import type { After } from './clock';
import { GuestRoom } from './guest';
import { HostRoom, type HostOptions, type RoomInfo, type TableSeat } from './host';
import type { Session } from './session';
import type { TableEvent } from './table';
import { newSecret } from './wire';

// With VITE_TEST_RELAY set (ws://host:port) the same tests run against a relay
// that is already up somewhere: the Cloudflare one, under `npm run worker`.
const elsewhere = import.meta.env.VITE_TEST_RELAY as string | undefined;
let relay: { port: number; close(): Promise<void> } | undefined;
let url = elsewhere ?? '';
beforeAll(async () => {
  if (elsewhere) return;
  relay = await serveRelay();
  url = `ws://127.0.0.1:${relay.port}`;
});
afterAll(() => relay?.close());

const open: { close(): void }[] = [];
afterEach(() => {
  for (const room of open.splice(0)) room.close();
});

async function until(what: string, test: () => boolean, ms = 4000): Promise<void> {
  const start = Date.now();
  while (!test()) {
    if (Date.now() - start > ms) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 4));
  }
}

// The bots do not wait in a test.
const soon: After = (_ms, run) => {
  const timer = setTimeout(run, 0);
  return () => clearTimeout(timer);
};

function host(options: Partial<HostOptions> = {}) {
  const moves: { by: PlayerId; action: Action }[] = [];
  const room = new HostRoom({
    relay: url,
    onApplied: (prev, action) => moves.push({ by: actionPlayer(prev, action), action }),
    after: soon,
    pace: () => 0,
    ...options,
  });
  open.push(room);
  return { room, moves };
}

function guest(code: string, name: string, token = newSecret()) {
  const room = new GuestRoom({ relay: url, code, token, name });
  const heard = { positions: 0, refused: [] as string[] };
  room.listen({ position: () => heard.positions++, refused: (why) => heard.refused.push(why) });
  open.push(room);
  return { room, heard, token };
}

const THREE: TableSeat[] = [
  { coven: 'ashen', name: 'Grizel', by: 'host' },
  { coven: 'drowned', name: '', by: 'friend' },
  { coven: 'thorn', name: '', by: 'friend' },
];

function newGame(room: HostRoom, seed = 7): GameState {
  return createGame({
    seed,
    players: room.seats.map((s) => ({
      name: s.name,
      color: '#000',
      coven: s.coven,
      controller: s.by === 'host' ? 'person' : s.by === 'friend' ? 'remote' : 'easy',
    })),
  });
}

/** A table of three with both friends seated and the game begun. */
async function seated(options: Partial<HostOptions> = {}) {
  const h = host(options);
  h.room.setTable(THREE, 10);
  await until('the room to open', () => h.room.live);
  const a = guest(h.room.code, 'Jory');
  await until('the first friend to sit', () => a.room.lobby?.you === 1);
  const b = guest(h.room.code, 'Absalom');
  await until('the second friend to sit', () => b.room.lobby?.you === 2);
  h.room.begin(newGame(h.room));
  await until('the game to reach both', () => a.room.phase === 'game' && b.room.phase === 'game');
  return { h, a, b };
}

/** Something legal for whoever must move: the last choice while building, which is to end the turn, so the game moves on. */
function someMove(s: GameState, who: PlayerId): Action {
  const legal = legalActions(s, who);
  return s.step === 'actions' ? legal[legal.length - 1] : legal[0];
}

describe('a room before the game', () => {
  it('seats friends as they come, and frees the seat of one who leaves', async () => {
    const h = host();
    h.room.setTable(THREE, 10);
    await until('the room to open', () => h.room.live);

    const a = guest(h.room.code, 'Jory');
    await until('the first friend to sit', () => a.room.lobby?.you === 1);
    const b = guest(h.room.code, '  Absalom   of the  Thorn and more ');
    await until('the second friend to sit', () => b.room.lobby?.you === 2);
    expect(h.room.seats.map((s) => [s.name, s.by, s.taken])).toEqual([
      ['Grizel', 'host', true],
      ['Jory', 'friend', true],
      ['Absalom of the T', 'friend', true],
    ]);
    expect(a.room.lobby?.points).toBe(10);

    const c = guest(h.room.code, 'Temperance');
    await until('the third to be told there is no seat', () => c.room.phase === 'lobby');
    expect(c.room.lobby?.you).toBeNull();

    a.room.close();
    await until('the freed seat to go to the one waiting', () => c.room.lobby?.you === 1);
    expect(h.room.seats[1].name).toBe('Temperance');
  });

  it('lets a friend move to another free seat, and follows the host changing the table', async () => {
    const h = host();
    h.room.setTable(THREE, 10);
    await until('the room to open', () => h.room.live);
    const a = guest(h.room.code, 'Jory');
    await until('the friend to sit', () => a.room.lobby?.you === 1);

    a.room.sit(2);
    await until('the friend to move', () => a.room.lobby?.you === 2);
    expect(h.room.seats.map((s) => s.taken)).toEqual([true, false, true]);

    // The host gives the friend's seat to a bot: the friend moves to the one left.
    h.room.setTable([THREE[0], THREE[1], { coven: 'thorn', name: 'Absalom', by: 'bot' }], 13);
    await until('the friend to be moved', () => a.room.lobby?.you === 1 && a.room.lobby.points === 13);
  });

  it('tells a guest when no room is open under a code', async () => {
    const lost = guest('ZZZZZ', 'Jory');
    await until('the guest to be turned away', () => lost.room.phase === 'over');
    expect(lost.room.end).toBe('noRoom');
  });
});

describe('a game in a room', () => {
  it('sends each guest the game as their own seat sees it', async () => {
    const { h, a, b } = await seated();
    expect([a.room.you, b.room.you]).toEqual([1, 2]);
    expect(h.room.state.players.map((p) => p.controller)).toEqual(['person', 'remote', 'remote']);
    expect(a.room.state.players.map((p) => p.controller)).toEqual(['remote', 'person', 'remote']);
    expect(b.room.state.players.map((p) => p.name)).toEqual(['Grizel', 'Jory', 'Absalom']);
    expect(a.room.state.seed).toBe(0);
    expect(a.room.state.rngState).not.toBe(h.room.state.rngState);
  });

  it('plays on from every screen, each seeing its own cards and only the number of the others', async () => {
    const { h, a, b } = await seated();
    const screens: Session[] = [h.room, a.room, b.room];
    for (let i = 0; i < 90 && h.room.state.step !== 'gameOver'; i++) {
      const who = actingPlayer(h.room.state)!;
      // Each player chooses from what their own screen shows.
      screens[who].play(someMove(screens[who].state, who));
      await until(`move ${i + 1} to be made`, () => h.moves.length === i + 1);
      await until(`move ${i + 1} to reach the guests`, () => a.heard.positions === i + 1 && b.heard.positions === i + 1);
    }
    expect(a.heard.refused.concat(b.heard.refused)).toEqual([]);
    expect(h.room.state.turn).toBeGreaterThan(3);

    const truth = h.room.state;
    for (const g of [a.room, b.room]) {
      const seen = g.state;
      expect(seen.buildings).toEqual(truth.buildings);
      expect(seen.roads).toEqual(truth.roads);
      expect(seen.bank).toEqual(truth.bank);
      expect(seen.board).toEqual(truth.board);
      expect(seen.players[g.you!].resources).toEqual(truth.players[g.you!].resources);
      expect(seen.players[g.you!].devCards).toEqual(truth.players[g.you!].devCards);
      expect(seen.players.map((p) => bagTotal(p.resources))).toEqual(truth.players.map((p) => bagTotal(p.resources)));
      expect(seen.log.length).toBe(truth.log.length);
    }
    // Ninety moves, each there and back: quick against a relay in this process, slow against one across the network.
  }, 30_000);

  it('turns away a move from the wrong seat, one the rules forbid, and one it cannot read', async () => {
    const { h, a, b } = await seated();
    // Let the host's seat play until a friend is to move.
    while (actingPlayer(h.room.state) === 0) h.room.play(someMove(h.room.state, 0));
    const made = h.moves.length;
    const who = actingPlayer(h.room.state)!;
    const [mover, other] = who === 1 ? [a, b] : [b, a];

    other.room.play(someMove(h.room.state, who));
    await until('the wrong seat to be told', () => other.heard.refused.length === 1);
    expect(other.heard.refused[0]).toBe('That is not yours to do.');

    mover.room.play({ type: 'endTurn' });
    await until('the illegal move to be told', () => mover.heard.refused.length === 1);

    mover.room.play({ type: 'summonDragon' } as unknown as Action);
    await until('the unreadable move to be told', () => mover.heard.refused.length === 2);
    expect(mover.heard.refused[1]).toBe('That move could not be read.');

    expect(h.moves.length).toBe(made);
  });

  it('plays the bots itself', async () => {
    const h = host();
    h.room.setTable([THREE[0], THREE[1], { coven: 'thorn', name: 'Absalom', by: 'bot' }], 10);
    await until('the room to open', () => h.room.live);
    const a = guest(h.room.code, 'Jory');
    await until('the friend to sit', () => a.room.lobby?.you === 1);
    h.room.begin(newGame(h.room));
    await until('the game to reach the friend', () => a.room.phase === 'game');

    const screens: Session[] = [h.room, a.room];
    for (let i = 0; i < 40; i++) {
      // Wait for a person's move to be wanted, and for the friend's screen to have caught up.
      await until('a person to be asked', () => {
        const who = actingPlayer(h.room.state);
        return who !== null && !isBot(h.room.state.players[who].controller) && a.heard.positions === h.moves.length;
      });
      const who = actingPlayer(h.room.state)!;
      const made = h.moves.length;
      screens[who].play(someMove(screens[who].state, who));
      await until('the move to be made', () => h.moves.length > made);
    }
    expect(h.moves.filter((m) => m.by === 2).length).toBeGreaterThan(4);
    expect(a.heard.refused).toEqual([]);
  });
});

describe('the creatures on the table', () => {
  it('sends the host\'s creatures to every guest, and a squash to everyone else under the squasher\'s own seat', async () => {
    const { h, a, b } = await seated();
    const heard = { host: [] as TableEvent[], a: [] as TableEvent[], b: [] as TableEvent[] };
    h.room.listen({ table: (e) => heard.host.push(e) });
    a.room.listen({ table: (e) => heard.a.push(e) });
    b.room.listen({ table: (e) => heard.b.push(e) });

    h.room.tell({ k: 'critter', id: 4, kind: 'rat', lane: 6, reverse: false, duration: 5.5 });
    await until('the creature to reach both', () => heard.a.length === 1 && heard.b.length === 1);
    expect(heard.b[0]).toEqual({ k: 'critter', id: 4, kind: 'rat', lane: 6, reverse: false, duration: 5.5 });

    // Jory claims to be the host's seat: the host knows better.
    a.room.tell({ k: 'squash', id: 4, n: 1, x: 7, y: 55, by: 0 });
    await until('the squash to reach the host and the other friend', () => heard.host.length === 1 && heard.b.length === 2);
    expect(heard.host[0]).toEqual({ k: 'squash', id: 4, n: 1, x: 7, y: 55, by: 1 });
    expect(heard.b[1]).toEqual(heard.host[0]);

    // A second friend squashing the same time over, or another creature, is not passed on.
    b.room.tell({ k: 'squash', id: 4, n: 1, x: 7, y: 55, by: 2 });
    b.room.tell({ k: 'squash', id: 3, n: 1, x: 7, y: 55, by: 2 });
    h.room.tell({ k: 'squash', id: 4, n: 1, x: 7, y: 55, by: 0 });
    await new Promise((r) => setTimeout(r, 150));
    expect(heard.host).toHaveLength(1);
    expect(heard.b).toHaveLength(2);
  });
});

describe('coming and going', () => {
  it('keeps a seat for the friend who left, and has none for a stranger', async () => {
    const { h, a, b } = await seated();
    a.room.close();
    await until('the host to see the friend gone', () => h.room.away.join() === '1');
    await until('the other friend to be told', () => b.room.away.join() === '1');

    const back = guest(h.room.code, 'Jory', a.token);
    await until('the friend to be back in the game', () => back.room.phase === 'game');
    expect(back.room.you).toBe(1);
    await until('the host to see them back', () => h.room.away.length === 0);

    const stranger = guest(h.room.code, 'Nobody');
    await until('the stranger to be turned away', () => stranger.room.phase === 'over');
    expect(stranger.room.end).toBe('tableFull');
  });

  it('lets someone new take the seat of a friend who has gone', async () => {
    const { h, b } = await seated();
    b.room.close();
    await until('the host to see the friend gone', () => h.room.away.join() === '2');
    const other = guest(h.room.code, 'Absalom on another computer');
    await until('the newcomer to be given the seat', () => other.room.phase === 'game');
    expect(other.room.you).toBe(2);
    expect(other.room.state.players[2].controller).toBe('person');
  });

  it('lets a host who left open the same game again, with the friends still waiting', async () => {
    let info: RoomInfo | null = null;
    const { h, a, b } = await seated({ onInfo: (i) => (info = JSON.parse(JSON.stringify(i)) as RoomInfo) });
    while (actingPlayer(h.room.state) === 0) h.room.play(someMove(h.room.state, 0));
    await until('the friends to see the host move', () => a.heard.positions === h.moves.length && b.heard.positions === h.moves.length);
    const saved = JSON.parse(JSON.stringify(h.room.state)) as GameState;

    h.room.close();
    await until('the friends to see the host gone', () => !a.room.live && !b.room.live);
    expect(a.room.phase).toBe('game');

    const again = host({ saved: info });
    expect(again.room.code).toBe(h.room.code);
    again.room.resume(saved);
    await until('the friends to have the game again', () => a.room.epoch === 2 && b.room.epoch === 2);
    expect([a.room.you, b.room.you, a.room.live]).toEqual([1, 2, true]);

    // And the game goes on.
    const who = actingPlayer(saved)!;
    const mover = who === 1 ? a : b;
    mover.room.play(someMove(mover.room.state, who));
    await until('the friend to move in the reopened game', () => again.moves.length === 1);
  });

  it('stops hosting from one tab when another opens the same game', async () => {
    const { h, a } = await seated();
    const second = host({ saved: h.room.info() });
    second.room.resume(h.room.state);
    await until('the first tab to be told', () => h.room.replaced);
    expect(h.room.live).toBe(false);
    await until('the friend to follow the second', () => a.room.epoch === 2 && a.room.live);
  });

  it('tells the friends when the host closes the table for good', async () => {
    const { h, a } = await seated();
    h.room.close(true);
    await until('the friend to be told', () => a.room.phase === 'over');
    expect(a.room.end).toBe('shut');
  });
});
