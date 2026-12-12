// Which thefts the table stops to show, and what each scene needs to know.
//
// The engine settles a theft at once: the Shade's draw is random. The scene
// plays it out afterwards. A person who robs draws a card from the victim's
// face-down fan; since the backs are all alike and the fan is in no order, any
// card they pick is as good as the engine's draw, so the scene simply shows
// them that card. A person a bot robs sees the bot's hand take it from theirs.

import { bagTotal, RESOURCES, type GameEvent, type GameState, type PlayerId, type Resource, type ResourceBag } from '../engine';
import { handOnShow } from './seats';

export interface Theft {
  key: number;
  /** `draw`: a person picks a card from the victim's fan. `taken`: a bot's hand takes one from a person's. */
  mode: 'draw' | 'taken';
  thief: PlayerId;
  victim: PlayerId;
  resource: Resource;
  /** How many cards the victim held before. */
  count: number;
  /** The victim's cards before, in order, when the screen may show them; otherwise null. */
  cards: Resource[] | null;
}

/** The scenes for the thefts among `events`, which led to `s`. */
export function theftsIn(s: GameState, events: GameEvent[]): Omit<Theft, 'key'>[] {
  const person = (id: PlayerId) => s.players[id].controller === 'person';
  const out: Omit<Theft, 'key'>[] = [];
  // Walked from the last theft back, so that each scene knows the hands as they were just before it:
  // a hand can lose more than one card in a move (Hoard), and a thief can be robbed in turn.
  const hands = new Map<PlayerId, ResourceBag>();
  const handOf = (id: PlayerId) => hands.get(id) ?? hands.set(id, { ...s.players[id].resources }).get(id)!;
  for (const e of [...events].reverse()) {
    if (e.kind !== 'steal' && e.kind !== 'inkTheft') continue;
    const before = handOf(e.victim);
    before[e.resource]++;
    handOf(e.thief)[e.resource]--;
    const base = { thief: e.thief, victim: e.victim, resource: e.resource, count: bagTotal(before) };
    if (e.kind === 'steal' && person(e.thief)) {
      out.unshift({ ...base, mode: 'draw', cards: null });
    } else if (!person(e.thief) && person(e.victim)) {
      // Face up only to the one person the screen shows cards to.
      const shown = handOnShow(s)?.id === e.victim;
      out.unshift({ ...base, mode: 'taken', cards: shown ? RESOURCES.flatMap((r) => Array<Resource>(before[r]).fill(r)) : null });
    }
  }
  return out;
}

/** How many cards a player holds as the table shows it: thefts still playing out have not moved yet. */
export function cardsOnShow(total: number, id: PlayerId, thefts: Theft[]): number {
  return thefts.reduce((n, t) => n + (t.victim === id ? 1 : 0) - (t.thief === id ? 1 : 0), total);
}

/** A player's cards as the ledger shows them, likewise. */
export function resourcesOnShow(bag: ResourceBag, id: PlayerId, thefts: Theft[]): ResourceBag {
  const shown = { ...bag };
  for (const t of thefts) {
    if (t.victim === id) shown[t.resource]++;
    if (t.thief === id) shown[t.resource]--;
  }
  return shown;
}
