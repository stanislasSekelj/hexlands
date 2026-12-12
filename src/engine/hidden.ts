// What one player cannot see, and a way to think ahead without seeing it.

import { copyState } from './copy';
import { emptyBag } from './bag';
import { inkTargets } from './queries';
import { RESOURCES, type DevCardType, type GameState, type PlayerId, type Resource } from './types';

function shuffleInPlace<T>(items: T[], random: () => number): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}

/**
 * The game as `viewer` could imagine it: a copy in which everything they
 * cannot see has been dealt again at random. A bot plans on this copy, so it
 * can try any move, even "roll the dice" or "buy a scroll", and learn nothing
 * it should not know.
 *
 * Redealt, keeping every count the table can see:
 *   - the dice to come (a fresh RNG state);
 *   - the order of the scroll deck, together with rivals' unplayed scrolls;
 *   - which resources each rival holds. How many each holds is public, and so
 *     is the bank, so the cards being dealt are exactly the ones in play.
 * The log is emptied, because a `steal` event names the card that was taken.
 *
 * Two things the viewer does know about a rival's hand are kept:
 *   - while the viewer is drinking Hexbinding Ink, the hands it reads are left
 *     as they are;
 *   - a rival who has an offer open holds at least the cards they offer.
 */
export function determinize(s: GameState, viewer: PlayerId, random: () => number): GameState {
  const v = copyState(s);
  v.log = [];
  v.seed = 0;
  v.rngState = Math.floor(random() * 2 ** 32) | 0;

  const rivals = v.players.filter((p) => p.id !== viewer);

  const scrolls: DevCardType[] = v.devDeck;
  for (const p of rivals) for (const c of p.devCards) scrolls.push(c.type);
  shuffleInPlace(scrolls, random);
  for (const p of rivals) p.devCards = p.devCards.map((c) => ({ ...c, type: scrolls.pop()! }));

  const read = s.step === 'ink' && s.currentPlayer === viewer ? inkTargets(s) : [];
  const unseen = rivals.filter((p) => !read.includes(p.id));
  /** The cards of `p` that an open offer of theirs puts on show. */
  const shown = (p: { id: PlayerId }, r: Resource) => (s.tradeOffer?.from === p.id ? s.tradeOffer.give[r] : 0);
  const cards: Resource[] = [];
  for (const p of unseen) for (const r of RESOURCES) for (let i = shown(p, r); i < p.resources[r]; i++) cards.push(r);
  shuffleInPlace(cards, random);
  for (const p of unseen) {
    const kept = emptyBag();
    let dealt = 0;
    for (const r of RESOURCES) {
      kept[r] = Math.min(p.resources[r], shown(p, r));
      dealt += p.resources[r] - kept[r];
    }
    p.resources = kept;
    for (let i = 0; i < dealt; i++) p.resources[cards.pop()!]++;
  }
  return v;
}

/**
 * The scrolls `viewer` could draw next, each with its chance. They cannot tell
 * the deck from the scrolls rivals hold unplayed, so every card among those is
 * as likely to be on top. Each `view` is `s` with one such card on top of the
 * deck and nothing else the viewer can see changed. Empty when the deck is.
 */
export function scrollDraws(s: GameState, viewer: PlayerId): { view: GameState; chance: number }[] {
  if (s.devDeck.length === 0) return [];
  const counts = new Map<DevCardType, number>();
  let unseen = 0;
  const count = (type: DevCardType) => {
    counts.set(type, (counts.get(type) ?? 0) + 1);
    unseen++;
  };
  s.devDeck.forEach(count);
  for (const p of s.players) if (p.id !== viewer) for (const c of p.devCards) count(c.type);

  const top = s.devDeck.length - 1;
  return [...counts].map(([type, n]) => {
    const view = copyState(s);
    const inDeck = view.devDeck.lastIndexOf(type);
    if (inDeck >= 0) {
      [view.devDeck[inDeck], view.devDeck[top]] = [view.devDeck[top], view.devDeck[inDeck]];
    } else {
      // Only a rival holds one in this deal: let them hold the top card instead.
      const holder = view.players.find((p) => p.id !== viewer && p.devCards.some((c) => c.type === type))!;
      const i = holder.devCards.findIndex((c) => c.type === type);
      holder.devCards[i] = { ...holder.devCards[i], type: view.devDeck[top] };
      view.devDeck[top] = type;
    }
    return { view, chance: n / unseen };
  });
}
