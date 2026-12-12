// ─────────────────────────────────────────────────────────────────────────────
// Entity model. Everything here is plain, JSON-serializable data so a game can
// be saved, replayed, sent over a network, or diffed for undo.
// Display names / colors live in src/content.ts, never here.
// ─────────────────────────────────────────────────────────────────────────────

export type Resource = 'wandwood' | 'runestone' | 'feathers' | 'herbs' | 'crystals';
export const RESOURCES: readonly Resource[] = ['wandwood', 'runestone', 'feathers', 'herbs', 'crystals'];

export type Terrain = 'woods' | 'quarry' | 'meadows' | 'gardens' | 'caverns' | 'mire';

export type ResourceBag = Record<Resource, number>;

export type DevCardType = 'banish' | 'leyWeaving' | 'conjuration' | 'siphon' | 'relic';

export type PlayerId = number;

/** Brewed in the Cauldron; each bends one rule for a moment (see config potionRecipes). */
export type PotionId = 'graveSalt' | 'ashwaterWard' | 'ravensGall' | 'hexbindingInk';
export const POTIONS: readonly PotionId[] = ['graveSalt', 'ashwaterWard', 'ravensGall', 'hexbindingInk'];

/** Player factions: a name, a colour and a seal. Under the `coven` deal each also brings the pact it always had. */
export type CovenId = 'ashen' | 'drowned' | 'thorn' | 'hollow';
export const COVENS: readonly CovenId[] = ['ashen', 'drowned', 'thorn', 'hollow'];

/**
 * A pact bends the rules for the one player who holds it, for the whole game:
 * a boon, and usually a price. What each one changes is data in the rules
 * config (`pacts`), and who holds which is settled when the game is made
 * (`pactDeal`). The first four are the powers the covens used to own.
 */
export type PactId =
  | 'pyre'
  | 'undertow'
  | 'overgrowth'
  | 'omen'
  | 'blight'
  | 'silence'
  | 'kinship'
  | 'wanderlust'
  | 'crookedBones'
  | 'hoard'
  | 'spire'
  | 'fogsworn'
  | 'stillroom'
  | 'greenfinger'
  | 'walledGarden'
  | 'emptyPocket';
export const PACTS: readonly PactId[] = [
  'pyre',
  'undertow',
  'overgrowth',
  'omen',
  'blight',
  'silence',
  'kinship',
  'wanderlust',
  'crookedBones',
  'hoard',
  'spire',
  'fogsworn',
  'stillroom',
  'greenfinger',
  'walledGarden',
  'emptyPocket',
];
/** The pact each coven holds when pacts are not dealt at random. */
export const COVEN_PACT: Record<CovenId, PactId> = { ashen: 'pyre', drowned: 'undertow', thorn: 'overgrowth', hollow: 'omen' };
export type HexId = number;
export type VertexId = number;
export type EdgeId = number;

// ── Board topology (fixed once the board is generated) ──────────────────────

export interface Hex {
  id: HexId;
  q: number; // axial coordinates, pointy-top
  r: number;
  terrain: Terrain;
  number: number | null; // production number token, null for mire
  vertices: VertexId[]; // 6 corners, clockwise from upper-right
  edges: EdgeId[]; // 6 sides
}

/** An intersection where settlements and cities are built. */
export interface Vertex {
  id: VertexId;
  x: number; // unit-size pixel position (hex size = 1), for rendering
  y: number;
  hexes: HexId[]; // 1–3 adjacent tiles
  edges: EdgeId[]; // 2–3 adjacent paths
  neighbors: VertexId[]; // vertices one edge away (distance rule)
  harbor: number | null; // harbor id if this vertex grants a trade ratio
}

/** A path between two vertices where roads are built. */
export interface Edge {
  id: EdgeId;
  vertices: [VertexId, VertexId];
  hexes: HexId[]; // 1 (coast) or 2
}

export type HarborKind = Resource | 'any';

export interface Harbor {
  id: number;
  kind: HarborKind;
  ratio: number; // e.g. 3 for "any 3:1", 2 for a specific resource
  edge: EdgeId;
  vertices: [VertexId, VertexId];
}

export interface Board {
  hexes: Hex[];
  vertices: Vertex[];
  edges: Edge[];
  harbors: Harbor[];
}

// ── Pieces & players ────────────────────────────────────────────────────────

export interface Building {
  owner: PlayerId;
  kind: 'settlement' | 'city';
}

export interface DevCard {
  id: number;
  type: DevCardType;
  boughtOnTurn: number; // cannot be played on the turn it was bought
}

/** The bot levels that exist, weakest first. A level is added here when it is built (see src/bots/presets.ts). */
export type BotLevel = 'easy' | 'medium' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard'];
/**
 * Who plays a seat: a person at this screen, a person at another screen (in a
 * game played over a room, see src/net), or a bot of that level. `remote` is
 * told from each screen's own side: the copy of the game a screen is given
 * marks the seats played there as `person` and other people's as `remote`.
 */
export type Controller = 'person' | 'remote' | BotLevel;
/** Whether a bot plays the seat. */
export function isBot(controller: Controller): controller is BotLevel {
  return controller !== 'person' && controller !== 'remote';
}

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  /** Not a rule, and the reducer never reads it: the screen uses it to know when to let a bot move. */
  controller: Controller;
  resources: ResourceBag;
  devCards: DevCard[]; // unplayed cards in hand (incl. hidden victory points)
  coven: CovenId;
  /** The pact this player holds, read by them alone while pacts are sealed; null in a game without pacts. */
  pact: PactId | null;
  banishesCast: number;
  omensLeft: number; // Omen: rerolls remaining
  potions: PotionId[]; // brewed and not yet drunk; everyone can see them
  warded: boolean; // Ashwater Ward: nothing can be taken from them until their next turn
  /** Whether they have ever brewed a potion: a pact (Stillroom) closes the scrolls to its holder from then on. */
  hasBrewed: boolean;
  /** The turn of the game on which they last boiled a card (Alchemist's Empty Pocket); null if never. */
  boiledOnTurn: number | null;
  piecesLeft: { roads: number; settlements: number; cities: number };
}

// ── Turn structure ──────────────────────────────────────────────────────────

/**
 * The state machine. Every action is only legal in specific steps.
 *
 *  setupSettlement → setupRoad → (next player, snake order) … → roll
 *  roll ─(7)→ discard? → moveShade → steal? → actions
 *  roll ─(2-6,8-12)→ actions
 *  actions → endTurn → roll (next player)
 *  banish card: roll|actions → moveShade → steal? → back to where it was played
 *  road building card: roll|actions → freeRoads → back
 *  Grave Salt: actions → moveShade (no theft) → actions
 *  Hexbinding Ink: actions → ink → actions
 *  a pact that pays an empty hand: actions → endTurn holding no cards → emptyHand → roll (next player)
 */
export type Step =
  | 'setupSettlement'
  | 'setupRoad'
  | 'roll'
  | 'discard'
  | 'moveShade'
  | 'steal'
  | 'actions'
  | 'freeRoads'
  | 'omen' // Omen: keep or reroll the dice just rolled
  | 'overgrowth' // Overgrowth: claim a resource after a roll that paid them nothing
  | 'ink' // Hexbinding Ink: pick a rival and the card to take
  | 'emptyHand' // a pact: the player ended their turn holding no cards, and takes one from the bank
  | 'gameOver';

export interface TradeOffer {
  from: PlayerId;
  give: ResourceBag; // what the proposer gives
  get: ResourceBag; // what the proposer wants
  /**
   * `unable` is a refusal that says why: that player does not hold the cards
   * asked for. `barred` is set when the offer is made, and never changes: that
   * player's pact forbids them the trade, so they are not asked.
   */
  responses: Record<PlayerId, 'pending' | 'accepted' | 'declined' | 'unable' | 'barred'>;
}

export interface GameState {
  version: 1;
  config: import('./config').RulesConfig;
  seed: number;
  rngState: number;

  board: Board;
  buildings: (Building | null)[]; // indexed by VertexId
  roads: (PlayerId | null)[]; // indexed by EdgeId
  shadeHex: HexId;

  players: Player[];
  bank: ResourceBag;
  devDeck: DevCardType[]; // top of deck = last element
  nextDevCardId: number;

  turn: number; // 0 during setup, then 1, 2, 3…
  currentPlayer: PlayerId;
  step: Step;
  setup: { order: PlayerId[]; index: number; lastSettlement: VertexId | null };
  resumeStep: 'roll' | 'actions' | null; // where to go after shade / free roads

  dice: [number, number] | null;
  rollCount: number;
  pendingDiscards: Record<PlayerId, number>;
  stealCandidates: PlayerId[];
  stealsLeft: number; // rivals the Shade may still rob on this move (Pyre robs two)
  pendingOvergrowth: PlayerId[];
  freeRoadsLeft: number;
  devCardPlayedThisTurn: boolean;
  potionsDrunkThisTurn: number;
  gallActive: boolean; // Raven's Gall: the current player's bank trades improve this turn
  shadeQuiet: boolean; // Grave Salt: this Shade move steals nothing
  tradeOffer: TradeOffer | null;
  /** Offers the current player has made this turn that nobody has taken, the open one included. A bot stops asking after a few; a person may ask as often as they like. */
  offersUntaken: number;

  longestRoad: { holder: PlayerId | null; lengths: number[] };
  largestArmy: PlayerId | null;
  /** The Encroaching Fog: marks so far (see fogTrack in the rules). */
  fogMarks: number;
  /** Once the fog has closed, the game ends after this player's turn. */
  lastTurnOf: PlayerId | null;
  /** More than one when the fog ends a game in a tie nothing breaks. */
  winners: PlayerId[];
  endReason: 'points' | 'fog' | null;

  log: GameEvent[]; // most recent events (capped)
  logSeq: number; // total events ever logged, for detecting new ones
}

// ── Events (structured log; the UI turns them into text) ────────────────────

export type GameEvent = { turn: number } & (
  | { kind: 'gameStart' }
  | { kind: 'mainPhase' }
  | { kind: 'turnStart'; player: PlayerId }
  | { kind: 'build'; player: PlayerId; piece: 'road' | 'settlement' | 'city'; free: boolean }
  | { kind: 'setupResources'; player: PlayerId; gained: ResourceBag }
  | { kind: 'roll'; player: PlayerId; dice: [number, number] }
  | { kind: 'produce'; gains: { player: PlayerId; gained: ResourceBag }[] }
  | { kind: 'shortage'; resource: Resource }
  | { kind: 'discard'; player: PlayerId; count: number }
  | { kind: 'shadeMoved'; player: PlayerId; hex: HexId }
  | { kind: 'steal'; thief: PlayerId; victim: PlayerId; resource: Resource }
  // A `steal` as a third player sees it: the card is known only to the two it
  // passed between. The engine never logs this; engine/view.ts puts it in the
  // copy of the game made for that player's screen.
  | { kind: 'stealUnseen'; thief: PlayerId; victim: PlayerId }
  | { kind: 'buyDev'; player: PlayerId }
  | { kind: 'playDev'; player: PlayerId; card: DevCardType }
  | { kind: 'siphon'; player: PlayerId; resource: Resource; total: number }
  | { kind: 'conjuration'; player: PlayerId; resources: [Resource, Resource] }
  | { kind: 'bankTrade'; player: PlayerId; give: Resource; count: number; get: Resource }
  | { kind: 'tradeProposed'; player: PlayerId; give?: ResourceBag; get?: ResourceBag } // the bags are missing in saves from before bots made offers
  | { kind: 'playerTrade'; from: PlayerId; to: PlayerId; give: ResourceBag; get: ResourceBag }
  | { kind: 'award'; award: 'longestRoad' | 'largestArmy'; player: PlayerId | null }
  | { kind: 'power'; player: PlayerId; power: 'pyre' | 'omen' | 'overgrowth'; resource?: Resource }
  // A card boiled under a pact: `into` is what it became, or null when it was lost.
  | { kind: 'boil'; player: PlayerId; resource: Resource; into: Resource | null }
  // The card a pact gives a player who ended their turn holding none.
  | { kind: 'emptyHand'; player: PlayerId; resource: Resource }
  | { kind: 'brew'; player: PlayerId; potion: PotionId }
  | { kind: 'drink'; player: PlayerId; potion: PotionId }
  | { kind: 'inkTheft'; thief: PlayerId; victim: PlayerId; resource: Resource }
  // An `inkTheft` as a third player sees it, as `stealUnseen` is to `steal`.
  | { kind: 'inkTheftUnseen'; thief: PlayerId; victim: PlayerId }
  | { kind: 'win'; player: PlayerId }
  | { kind: 'fogRises'; marks: number; of: number }
  | { kind: 'fogClosed'; lastPlayer: PlayerId }
  | { kind: 'fogEnd'; winners: PlayerId[]; points: number }
);

// ── Actions (the only way state changes) ────────────────────────────────────

export type Action =
  | { type: 'placeSetupSettlement'; vertex: VertexId }
  | { type: 'placeSetupRoad'; edge: EdgeId }
  | { type: 'rollDice' }
  | { type: 'discard'; player: PlayerId; resources: ResourceBag }
  | { type: 'moveShade'; hex: HexId }
  | { type: 'steal'; victim: PlayerId }
  | { type: 'buildRoad'; edge: EdgeId }
  | { type: 'buildSettlement'; vertex: VertexId }
  | { type: 'buildCity'; vertex: VertexId }
  | { type: 'buyDevCard' }
  | { type: 'playBanish' }
  | { type: 'playLeyWeaving' }
  | { type: 'playConjuration'; resources: [Resource, Resource] }
  | { type: 'playSiphon'; resource: Resource }
  | { type: 'bankTrade'; give: Resource; get: Resource }
  | { type: 'proposeTrade'; give: ResourceBag; get: ResourceBag }
  /** `unable` goes with a refusal, to say the player does not hold the cards. It is refused when they do. */
  | { type: 'respondTrade'; player: PlayerId; accept: boolean; unable?: true }
  | { type: 'confirmTrade'; with: PlayerId }
  | { type: 'cancelTrade' }
  | { type: 'resolveOmen'; reroll: boolean }
  | { type: 'claimOvergrowth'; player: PlayerId; resource: Resource }
  /** `pay` is given only by a player whose pact brews for one card of the recipe: it names that card. */
  | { type: 'brewPotion'; potion: PotionId; pay?: Resource }
  | { type: 'boil'; resource: Resource }
  | { type: 'fillEmptyHand'; resource: Resource }
  | { type: 'drinkPotion'; potion: PotionId }
  | { type: 'takeWithInk'; victim: PlayerId; resource: Resource }
  | { type: 'endTurn' };
