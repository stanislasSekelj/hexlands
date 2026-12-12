import { describe, expect, it } from 'vitest';
import { applyAction, applyChosenRoll, createGame, legalActions, upgradeState, viewFor, type Controller, type GameState, type RulesConfig } from '../engine';
import { botToAct, thinkingTime } from '../bots';
import { handOnShow, pactOnShow } from './seats';

const table = (controllers: Controller[]): GameState =>
  createGame({
    seed: 3,
    players: controllers.map((controller, i) => ({
      name: `P${i}`,
      color: '#000',
      coven: (['ashen', 'drowned', 'thorn', 'hollow'] as const)[i],
      controller,
    })),
    rules: { pactDeal: 'coven' },
  });

/** Plays the first legal move until the setup is over. */
function afterSetup(s: GameState): GameState {
  while (s.step === 'setupSettlement' || s.step === 'setupRoad') s = applyAction(s, legalActions(s)[0]);
  return s;
}

describe('who plays a seat', () => {
  it('is a person unless the setup says otherwise, and old saves load as people', () => {
    const s = createGame({ seed: 1, players: [{ name: 'A', color: '#000', coven: 'ashen' }, { name: 'B', color: '#000', coven: 'thorn', controller: 'easy' }] });
    expect(s.players.map((p) => p.controller)).toEqual(['person', 'easy']);

    const old = JSON.parse(JSON.stringify(s)) as GameState;
    for (const p of old.players) delete (p as Partial<typeof p>).controller;
    expect(upgradeState(old).players.map((p) => p.controller)).toEqual(['person', 'person']);
  });

  it('survives every move', () => {
    const s = afterSetup(table(['person', 'easy', 'easy']));
    expect(s.players.map((p) => p.controller)).toEqual(['person', 'easy', 'easy']);
  });
});

describe('botToAct', () => {
  it('names the bot only while the game waits for one', () => {
    let s = table(['person', 'easy']);
    expect(botToAct(s)).toBeNull(); // the person places first
    s = applyAction(s, legalActions(s)[0]);
    s = applyAction(s, legalActions(s)[0]);
    expect(botToAct(s)?.id).toBe(1);
  });

  it('names a bot that must discard on a person\'s turn', () => {
    let s = afterSetup(table(['person', 'easy']));
    expect(s.currentPlayer).toBe(0);
    const rich = { wandwood: 3, runestone: 3, feathers: 2, herbs: 0, crystals: 0 };
    s = { ...s, players: s.players.map((p) => (p.id === 1 ? { ...p, resources: rich } : p)) };
    s = applyChosenRoll(s, [3, 4]);
    expect(s.step).toBe('discard');
    expect(botToAct(s)?.id).toBe(1);
  });

  it('lets a bot discard, and answer an offer, before a person who is also asked', () => {
    let s = afterSetup(table(['person', 'person', 'easy']));
    const rich = { wandwood: 3, runestone: 3, feathers: 2, herbs: 0, crystals: 0 };
    s = { ...s, players: s.players.map((p) => (p.id === 0 ? p : { ...p, resources: rich })) };

    const surge = applyChosenRoll(s, [3, 4]);
    expect(Object.keys(surge.pendingDiscards)).toEqual(['1', '2']);
    expect(botToAct(surge)?.id).toBe(2);

    let offer = applyChosenRoll(s, [1, 1]);
    offer = { ...offer, players: offer.players.map((p) => (p.id === 0 ? { ...p, resources: rich } : p)) };
    offer = applyAction(offer, { type: 'proposeTrade', give: { wandwood: 1, runestone: 0, feathers: 0, herbs: 0, crystals: 0 }, get: { wandwood: 0, runestone: 1, feathers: 0, herbs: 0, crystals: 0 } });
    expect(botToAct(offer)?.id).toBe(2);
    const answered = applyAction(offer, { type: 'respondTrade', player: 2, accept: true });
    expect(botToAct(answered)).toBeNull(); // only the person is still to answer
  });

  it('is nobody once the game is over', () => {
    const s = { ...table(['easy', 'easy']), step: 'gameOver' as const };
    expect(botToAct(s)).toBeNull();
  });
});

describe('handOnShow', () => {
  it("shows the current player's cards on a person's turn", () => {
    const s = table(['person', 'person', 'easy']);
    expect(handOnShow(s)?.id).toBe(0);
    expect(handOnShow({ ...s, currentPlayer: 1 })?.id).toBe(1);
  });

  it("shows the one person's cards during a bot's turn", () => {
    const s = table(['easy', 'person', 'easy']);
    expect(handOnShow(s)?.id).toBe(1);
    expect(handOnShow({ ...s, currentPlayer: 2 })?.id).toBe(1);
  });

  it("shows nobody's cards during a bot's turn when several people play, or none", () => {
    expect(handOnShow({ ...table(['person', 'person', 'easy']), currentPlayer: 2 })).toBeNull();
    expect(handOnShow(table(['easy', 'easy']))).toBeNull();
  });
});

describe('thinkingTime', () => {
  it('is long enough to follow, and short when bots play fast', () => {
    expect(thinkingTime(false, () => 0)).toBe(650);
    expect(thinkingTime(false, () => 1)).toBe(1150);
    expect(thinkingTime(true)).toBeLessThan(200);
  });
});

describe('whose pact a screen shows', () => {
  const dealt = (controllers: Controller[], rules: Partial<RulesConfig> = {}): GameState =>
    createGame({ seed: 3, players: controllers.map((controller, i) => ({ name: `P${i}`, color: '#000', coven: (['ashen', 'drowned', 'thorn', 'hollow'] as const)[i], controller })), rules });
  const shown = (s: GameState) => s.players.map((p) => pactOnShow(s, p));

  it('is the pact of the person sitting at it, and no bot\'s', () => {
    expect(shown(dealt(['person', 'hard', 'easy']))).toEqual([true, false, false]);
  });

  it('is nobody else\'s on a screen in a room, where the others are sent without theirs', () => {
    const s = dealt(['person', 'person', 'hard']);
    const guest = viewFor(s, 1);
    expect(guest.players.map((p) => p.controller)).toEqual(['remote', 'person', 'hard']);
    expect(shown(guest)).toEqual([false, true, false]);
    expect(guest.players.map((p) => p.pact !== null)).toEqual([false, true, false]);
  });

  it('is each other\'s for people who share a screen, as their cards are', () => {
    expect(shown(dealt(['person', 'person', 'hard']))).toEqual([true, true, false]);
  });

  it('is everyone\'s at a table of bots, and everyone\'s once the game is over', () => {
    expect(shown(dealt(['hard', 'hard', 'easy']))).toEqual([true, true, true]);
    expect(shown({ ...dealt(['person', 'hard', 'easy']), step: 'gameOver' })).toEqual([true, true, true]);
  });

  it('is everyone\'s when the rules lay pacts face up, or give each coven its own', () => {
    expect(shown(dealt(['person', 'hard', 'easy'], { pactsSecret: false }))).toEqual([true, true, true]);
    expect(shown(dealt(['person', 'hard', 'easy'], { pactDeal: 'coven' }))).toEqual([true, true, true]);
  });

  it('is nobody\'s in a game without pacts', () => {
    expect(shown(dealt(['person', 'hard'], { pactDeal: 'none' }))).toEqual([false, false]);
  });
});
