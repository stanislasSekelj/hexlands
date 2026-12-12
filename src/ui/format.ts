import { AWARD_INFO, DEV_INFO, PACT_INFO, PIECE_INFO, POTION_INFO, RESOURCE_INFO, SHADE_NAME, TERRAIN_INFO } from '../content';
import { bagEntries, type GameEvent, type GameState, type ResourceBag } from '../engine';

export function bagText(bag: Partial<ResourceBag>): string {
  const parts = bagEntries(bag).map(([r, n]) => `${n} ${RESOURCE_INFO[r].name}`);
  return parts.length ? parts.join(', ') : 'nothing';
}

/**
 * Whether this screen may name a card that passed between two players. At a
 * table that shares one screen, as ever. In a room, only where one of the two
 * sits: the screen that runs the game knows every card, and must not tell.
 */
function witnessed(s: GameState, a: number, b: number): boolean {
  const here = (id: number) => s.players[id].controller === 'person';
  return here(a) || here(b) || !s.players.some((p) => p.controller === 'remote');
}

/** Returns null for events that should not appear in the chronicle. */
export function formatEvent(s: GameState, e: GameEvent): string | null {
  const name = (p: number) => s.players[p].name;
  switch (e.kind) {
    case 'gameStart':
      return 'The covens gather at the edge of the valley…';
    case 'mainPhase':
      return 'The towers stand. The game begins.';
    case 'turnStart':
      return `${name(e.player)}'s turn begins.`;
    case 'build':
      return `${name(e.player)} raised a ${PIECE_INFO[e.piece].name}${e.free ? ' (free)' : ''}.`;
    case 'setupResources':
      return `${name(e.player)} gathers ${bagText(e.gained)}.`;
    case 'roll':
      return `${name(e.player)} cast ${e.dice[0]} + ${e.dice[1]} = ${e.dice[0] + e.dice[1]}.`;
    case 'produce':
      return e.gains.map((g) => `${name(g.player)} +${bagText(g.gained)}`).join('; ');
    case 'shortage':
      return `The bank has too little ${RESOURCE_INFO[e.resource].name}: nobody receives any.`;
    case 'discard':
      return `${name(e.player)} lost ${e.count} cards to the Wild Surge.`;
    case 'shadeMoved':
      return `${name(e.player)} sent ${SHADE_NAME} to the ${TERRAIN_INFO[s.board.hexes[e.hex].terrain].name}.`;
    case 'steal':
    case 'stealUnseen':
      return `${SHADE_NAME[0].toUpperCase() + SHADE_NAME.slice(1)} stole a card from ${name(e.victim)} for ${name(e.thief)}.`;
    case 'buyDev':
      return `${name(e.player)} acquired a ${PIECE_INFO.devCard.name}.`;
    case 'playDev':
      return `${name(e.player)} cast ${DEV_INFO[e.card].name}.`;
    case 'siphon':
      return `${name(e.player)} siphoned ${e.total} ${RESOURCE_INFO[e.resource].name} from every rival.`;
    case 'conjuration':
      return `${name(e.player)} conjured ${e.resources.map((r) => RESOURCE_INFO[r].name).join(' and ')}.`;
    case 'bankTrade':
      return `${name(e.player)} traded ${e.count} ${RESOURCE_INFO[e.give].name} for 1 ${RESOURCE_INFO[e.get].name}.`;
    case 'tradeProposed':
      return e.give && e.get ? `${name(e.player)} offers ${bagText(e.give)} for ${bagText(e.get)}.` : `${name(e.player)} offers a bargain.`;
    case 'playerTrade':
      return `${name(e.from)} gave ${bagText(e.give)} to ${name(e.to)} for ${bagText(e.get)}.`;
    case 'award':
      return e.player === null
        ? `The ${AWARD_INFO[e.award].name} is unclaimed.`
        : `${name(e.player)} claims the ${AWARD_INFO[e.award].name}!`;
    case 'power': {
      const extra = e.resource ? ` (${RESOURCE_INFO[e.resource].name})` : '';
      return `${name(e.player)} invokes ${PACT_INFO[e.power].name}${extra}.`;
    }
    case 'boil':
      return e.into === null
        ? `${name(e.player)} boiled 1 ${RESOURCE_INFO[e.resource].name}, and it boiled away.`
        : `${name(e.player)} boiled 1 ${RESOURCE_INFO[e.resource].name} into 1 ${RESOURCE_INFO[e.into].name}.`;
    case 'emptyHand':
      return `${name(e.player)} ended the turn with empty pockets, and found 1 ${RESOURCE_INFO[e.resource].name} in them.`;
    case 'brew':
      return `${name(e.player)} brewed ${POTION_INFO[e.potion].name}.`;
    case 'drink':
      return `${name(e.player)} drank ${POTION_INFO[e.potion].name}.`;
    case 'inkTheft':
      if (witnessed(s, e.thief, e.victim)) return `${name(e.thief)}’s ink took 1 ${RESOURCE_INFO[e.resource].name} from ${name(e.victim)}.`;
      return `${name(e.thief)}’s ink took a card from ${name(e.victim)}.`;
    case 'inkTheftUnseen':
      return `${name(e.thief)}’s ink took a card from ${name(e.victim)}.`;
    case 'win':
      return `${name(e.player)} rules the valley.`;
    case 'fogRises':
      return `The fog rises: ${e.marks} of ${e.of}.`;
    case 'fogClosed':
      return `The fog has closed. The round plays out; ${name(e.lastPlayer)} has the last turn.`;
    case 'fogEnd':
      return e.winners.length === 1
        ? `The fog ends the game. ${name(e.winners[0])} holds the valley with ${e.points} points.`
        : `The fog ends the game. ${e.winners.map(name).join(' and ')} share the valley with ${e.points} points each.`;
  }
}
