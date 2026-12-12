import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalActions, viewFor, withPact, type Controller, type GameEvent, type GameState, type PlayerId } from '../engine';
import { formatEvent } from './format';
import { theftsIn } from './theft';

// Who may see what when a card is stolen. A scene with `cards` shows the
// victim's whole hand face up, so it may only ever play on the screen of the
// victim, and only when nobody else is sitting at that screen.

const COVENS = ['ashen', 'drowned', 'thorn', 'hollow'] as const;

function rng(seed: number) {
  let x = seed >>> 0;
  return () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

interface Seen {
  event: Extract<GameEvent, { kind: 'steal' | 'inkTheft' }>;
  /** The scenes each screen plays for it. The screen that runs the game is -1; a friend's is their seat. */
  screens: Map<PlayerId | -1, ReturnType<typeof theftsIn>>;
}

/** Plays games at random and collects every theft, with what each screen at the table makes of it. */
function thefts(controllers: Controller[], games = 12): Seen[] {
  const out: Seen[] = [];
  const friends = controllers.flatMap((c, i) => (c === 'remote' ? [i] : []));
  for (let seed = 1; seed <= games; seed++) {
    const random = rng(seed);
    let s: GameState = createGame({ seed, players: controllers.map((controller, i) => ({ name: `P${i}`, color: '#000', coven: COVENS[i], controller })), rules: { pactDeal: 'coven' } });
    for (let i = 0; i < 1200 && s.step !== 'gameOver'; i++) {
      const moves = legalActions(s);
      const prev = s;
      s = applyAction(s, moves[Math.floor(random() * moves.length)]);
      const made = s.logSeq - prev.logSeq;
      const fresh = (g: GameState) => g.log.slice(Math.max(0, g.log.length - made));
      const events = fresh(s).filter((e): e is Seen['event'] => e.kind === 'steal' || e.kind === 'inkTheft');
      if (events.length === 0) continue;
      const screens = new Map<PlayerId | -1, ReturnType<typeof theftsIn>>([[-1, theftsIn(s, fresh(s))]]);
      for (const seat of friends) {
        const view = viewFor(s, seat);
        screens.set(seat, theftsIn(view, fresh(view)));
      }
      for (const event of events) out.push({ event, screens });
    }
  }
  return out;
}

const scenesOf = (seen: Seen, screen: PlayerId | -1) => (seen.screens.get(screen) ?? []).filter((t) => t.thief === seen.event.thief && t.victim === seen.event.victim);

describe('a theft in a room', () => {
  // The host plays seat 0 at the screen that runs the game; seats 1 and 2 are friends at their own; seat 3 is a bot.
  const all = thefts(['person', 'remote', 'remote', 'easy']);
  const screenOf = (seat: PlayerId) => (seat === 0 ? -1 : seat);

  it('happens often enough to be worth testing', () => {
    expect(all.filter((t) => t.event.thief === 3).length).toBeGreaterThan(10);
    expect(all.filter((t) => t.event.thief !== 3 && t.event.victim !== 3).length).toBeGreaterThan(10);
  });

  it('plays nothing on the screen of a player it does not concern', () => {
    for (const t of all) {
      for (const screen of [0, 1, 2].filter((seat) => seat !== t.event.thief && seat !== t.event.victim).map(screenOf)) {
        expect(scenesOf(t, screen), `${t.event.kind} ${t.event.thief}->${t.event.victim} on screen ${screen}`).toEqual([]);
      }
    }
  });

  it('shows a hand face up to its owner alone', () => {
    for (const t of all) {
      for (const [screen, scenes] of t.screens) {
        for (const scene of scenes) if (scene.cards) expect(screenOf(scene.victim), `${t.event.kind} ${scene.thief}->${scene.victim}`).toBe(screen);
      }
    }
  });

  it('shows the victim of a bot their own cards being taken', () => {
    for (const t of all.filter((x) => x.event.thief === 3)) {
      const scenes = scenesOf(t, screenOf(t.event.victim));
      expect(scenes.map((x) => x.mode)).toEqual(['taken']);
      expect(scenes[0].cards).toHaveLength(scenes[0].count);
    }
  });

  it('does not send a third screen the card that was taken', () => {
    // Every theft a friend's screen is ever sent with its card is one they took part in: the rest name no card.
    const random = rng(7);
    let s: GameState = createGame({ seed: 7, players: (['person', 'remote', 'remote', 'easy'] as const).map((controller, i) => ({ name: `P${i}`, color: '#000', coven: COVENS[i], controller })), rules: { pactDeal: 'coven' } });
    let checked = 0;
    for (let i = 0; i < 1200 && s.step !== 'gameOver'; i++) {
      const moves = legalActions(s);
      s = applyAction(s, moves[Math.floor(random() * moves.length)]);
      for (const seat of [1, 2]) {
        for (const e of viewFor(s, seat).log) {
          if (e.kind !== 'steal' && e.kind !== 'inkTheft') continue;
          expect([e.thief, e.victim]).toContain(seat);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('the ledger in a room', () => {
  // Seat 0 hosts, seat 1 is a friend at their own screen, seats 2 and 3 are bots. A bot's Hexbinding Ink robs each person in turn.
  const table = (controllers: Controller[]) => createGame({ seed: 3, players: controllers.map((controller, i) => ({ name: `P${i}`, color: '#000', coven: COVENS[i], controller })), rules: { pactDeal: 'coven' } });
  const fromHost: GameEvent = { turn: 1, kind: 'inkTheft', thief: 2, victim: 0, resource: 'herbs' };
  const fromFriend: GameEvent = { turn: 1, kind: 'inkTheft', thief: 2, victim: 1, resource: 'herbs' };
  const host = { ...table(['person', 'remote', 'easy', 'easy']), log: [fromHost, fromFriend] };
  const friend = viewFor(host, 1);

  it('names the card Hexbinding Ink took to its victim', () => {
    expect(formatEvent(host, host.log[0])).toBe('P2’s ink took 1 Herbs from P0.');
    expect(formatEvent(friend, friend.log[1])).toBe('P2’s ink took 1 Herbs from P1.');
  });

  it('names it to nobody else, at the screen that runs the game or at a friend’s', () => {
    expect(formatEvent(host, host.log[1])).toBe('P2’s ink took a card from P1.');
    expect(formatEvent(friend, friend.log[0])).toBe('P2’s ink took a card from P0.');
    expect(JSON.stringify(friend.log[0])).not.toContain('herbs');
  });

  it('names it as before when the whole table shares one screen', () => {
    const shared = table(['person', 'person', 'easy', 'easy']);
    expect(formatEvent(shared, { turn: 1, kind: 'inkTheft', thief: 2, victim: 3, resource: 'herbs' })).toBe('P2’s ink took 1 Herbs from P3.');
  });
});

describe('a theft with several people at one screen', () => {
  const all = thefts(['person', 'person', 'easy']);

  it('never turns a hand face up', () => {
    expect(all.length).toBeGreaterThan(10);
    for (const t of all) for (const scene of scenesOf(t, -1)) expect(scene.cards, `${t.event.kind} ${scene.thief}->${scene.victim}`).toBeNull();
  });
});

describe('a theft from the only person at the screen', () => {
  const all = thefts(['person', 'easy', 'easy']).filter((t) => t.event.victim === 0);

  it('shows them their own cards', () => {
    expect(all.length).toBeGreaterThan(5);
    for (const t of all) expect(scenesOf(t, -1)[0].cards).not.toBeNull();
  });
});

describe('a theft of two cards from one hand (a pact that lets the Shade take two)', () => {
  it('plays a scene for each card, the hand one card smaller in the second', () => {
    const before = createGame({
      seed: 5,
      rules: withPact('hoard', { stolenFrom: 2 }),
      players: [
        { name: 'P0', color: '#000', coven: 'ashen', controller: 'person', pact: 'hoard' },
        { name: 'P1', color: '#000', coven: 'drowned', controller: 'easy', pact: null },
      ],
    });
    const hex = before.board.hexes.find((h) => h.number !== null && h.id !== before.shadeHex)!;
    before.buildings[hex.vertices[0]] = { owner: 0, kind: 'settlement' };
    before.players[0].resources = { wandwood: 1, runestone: 1, feathers: 1, herbs: 0, crystals: 0 };
    before.turn = 1;
    before.currentPlayer = 1;
    before.step = 'moveShade';
    before.resumeStep = 'actions';

    const after = applyAction(before, { type: 'moveShade', hex: hex.id });
    const scenes = theftsIn(after, after.log.slice(before.log.length));
    expect(scenes.map((x) => x.mode)).toEqual(['taken', 'taken']);
    expect(scenes.map((x) => x.count)).toEqual([3, 2]);
    expect(scenes.map((x) => x.cards?.length)).toEqual([3, 2]);
    // The second scene's hand is the first's with the first card gone.
    const left = [...scenes[0].cards!];
    left.splice(left.indexOf(scenes[0].resource), 1);
    expect(scenes[1].cards).toEqual(left);
  });
});
