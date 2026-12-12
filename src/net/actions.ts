// A move that arrived over the wire is whatever the other end sent. This reads
// it into an Action with exactly the fields its kind has, of the right types,
// or turns it away. Whether the move is legal is still the engine's question.

import { POTIONS, RESOURCES, type Action, type PotionId, type Resource, type ResourceBag } from '../engine';

type Raw = Record<string, unknown>;

const index = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1000;
const resource = (v: unknown): v is Resource => RESOURCES.includes(v as Resource);
const potion = (v: unknown): v is PotionId => POTIONS.includes(v as PotionId);
const flag = (v: unknown): v is boolean => typeof v === 'boolean';

function bag(v: unknown): ResourceBag | null {
  if (!v || typeof v !== 'object') return null;
  const out = {} as ResourceBag;
  for (const r of RESOURCES) {
    const n = (v as Raw)[r] ?? 0;
    if (!index(n)) return null;
    out[r] = n;
  }
  return out;
}

// One reader for each kind of move. A kind added to the engine must be added here before this compiles.
const READERS: { [K in Action['type']]: (a: Raw) => Extract<Action, { type: K }> | null } = {
  placeSetupSettlement: (a) => (index(a.vertex) ? { type: 'placeSetupSettlement', vertex: a.vertex } : null),
  placeSetupRoad: (a) => (index(a.edge) ? { type: 'placeSetupRoad', edge: a.edge } : null),
  rollDice: () => ({ type: 'rollDice' }),
  discard: (a) => {
    const resources = bag(a.resources);
    return index(a.player) && resources ? { type: 'discard', player: a.player, resources } : null;
  },
  moveShade: (a) => (index(a.hex) ? { type: 'moveShade', hex: a.hex } : null),
  steal: (a) => (index(a.victim) ? { type: 'steal', victim: a.victim } : null),
  buildRoad: (a) => (index(a.edge) ? { type: 'buildRoad', edge: a.edge } : null),
  buildSettlement: (a) => (index(a.vertex) ? { type: 'buildSettlement', vertex: a.vertex } : null),
  buildCity: (a) => (index(a.vertex) ? { type: 'buildCity', vertex: a.vertex } : null),
  buyDevCard: () => ({ type: 'buyDevCard' }),
  playBanish: () => ({ type: 'playBanish' }),
  playLeyWeaving: () => ({ type: 'playLeyWeaving' }),
  playConjuration: (a) => {
    const r = a.resources;
    return Array.isArray(r) && r.length === 2 && resource(r[0]) && resource(r[1]) ? { type: 'playConjuration', resources: [r[0], r[1]] } : null;
  },
  playSiphon: (a) => (resource(a.resource) ? { type: 'playSiphon', resource: a.resource } : null),
  bankTrade: (a) => (resource(a.give) && resource(a.get) ? { type: 'bankTrade', give: a.give, get: a.get } : null),
  proposeTrade: (a) => {
    const give = bag(a.give);
    const get = bag(a.get);
    return give && get ? { type: 'proposeTrade', give, get } : null;
  },
  respondTrade: (a) =>
    index(a.player) && flag(a.accept) ? { type: 'respondTrade', player: a.player, accept: a.accept, ...(a.unable === true ? { unable: true as const } : {}) } : null,
  confirmTrade: (a) => (index(a.with) ? { type: 'confirmTrade', with: a.with } : null),
  cancelTrade: () => ({ type: 'cancelTrade' }),
  resolveOmen: (a) => (flag(a.reroll) ? { type: 'resolveOmen', reroll: a.reroll } : null),
  claimOvergrowth: (a) => (index(a.player) && resource(a.resource) ? { type: 'claimOvergrowth', player: a.player, resource: a.resource } : null),
  brewPotion: (a) => {
    if (!potion(a.potion) || (a.pay !== undefined && !resource(a.pay))) return null;
    return a.pay === undefined ? { type: 'brewPotion', potion: a.potion } : { type: 'brewPotion', potion: a.potion, pay: a.pay };
  },
  boil: (a) => (resource(a.resource) ? { type: 'boil', resource: a.resource } : null),
  fillEmptyHand: (a) => (resource(a.resource) ? { type: 'fillEmptyHand', resource: a.resource } : null),
  drinkPotion: (a) => (potion(a.potion) ? { type: 'drinkPotion', potion: a.potion } : null),
  takeWithInk: (a) => (index(a.victim) && resource(a.resource) ? { type: 'takeWithInk', victim: a.victim, resource: a.resource } : null),
  endTurn: () => ({ type: 'endTurn' }),
};

export function readAction(raw: unknown): Action | null {
  if (!raw || typeof raw !== 'object') return null;
  const type = (raw as Raw).type;
  if (typeof type !== 'string' || !Object.hasOwn(READERS, type)) return null;
  return READERS[type as Action['type']](raw as Raw);
}
