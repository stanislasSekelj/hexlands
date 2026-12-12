import type { GameState } from './types';

/**
 * A copy of the state that the reducer may edit freely, in about a microsecond.
 * (`structuredClone` took about 500, nearly all of an action's cost.)
 *
 * It makes new arrays and objects only for what the reducer edits in place.
 * Everything else is shared with the state it was copied from and must never
 * be edited in place, here or anywhere else:
 *   - the board and the rules config, fixed once the game starts;
 *   - each building, scroll and logged event, which are replaced, never edited;
 *   - the dice, the setup order, the steal and Overgrowth lists, the Ley Line
 *     lengths, the winners and a trade offer's two bags, which are only ever
 *     assigned whole.
 *
 * A field added to GameState that the reducer edits in place needs a line
 * here. The frozen-state test in prep.test.ts fails if one is forgotten.
 */
export function copyState(s: GameState): GameState {
  return {
    ...s,
    buildings: s.buildings.slice(),
    roads: s.roads.slice(),
    players: s.players.map((p) => ({
      ...p,
      resources: { ...p.resources },
      devCards: p.devCards.slice(),
      potions: p.potions.slice(),
      piecesLeft: { ...p.piecesLeft },
    })),
    bank: { ...s.bank },
    devDeck: s.devDeck.slice(),
    setup: { ...s.setup },
    pendingDiscards: { ...s.pendingDiscards },
    tradeOffer: s.tradeOffer ? { ...s.tradeOffer, responses: { ...s.tradeOffer.responses } } : null,
    longestRoad: { ...s.longestRoad },
    log: s.log.slice(),
  };
}
