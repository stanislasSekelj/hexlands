// The pages of the book of rules, in order. Names, costs, counts and pact
// sentences come from src/content.ts and the rules config, so the book says
// what the game does; a rule changed there changes here.

import type { ReactNode } from 'react';
import { AWARD_INFO, DEV_INFO, GAME_SUBTITLE, GAME_TITLE, PACT_INFO, PIECE_INFO, POTION_INFO, RESOURCE_INFO, TERRAIN_INFO } from '../content';
import { DEFAULT_RULES, GAME_LENGTHS, type GameLength } from '../engine/config';
import { COVENS, POTIONS, RESOURCES, type DevCardType, type PactId, type Terrain } from '../engine';
import { Cost, ResourceIcon } from '../ui/ResourceIcon';
import { CovenSeal } from '../ui/ledger/CovenSeal';
import { ToolIcon } from '../ui/ledger/InkIcons';
import { PotionVial } from '../ui/ledger/PotionVial';
import { Chapter, Fleuron, Flourish, Note, Plate, TileSwatch, Token, media } from './parts';

const R = DEFAULT_RULES;
const LENGTHS: { id: GameLength; name: string }[] = [
  { id: 'short', name: 'Short' },
  { id: 'standard', name: 'Standard' },
  { id: 'long', name: 'Long' },
];
const lengthsText = (pick: (l: GameLength) => number) => LENGTHS.map((l) => pick(l.id)).join(', ').replace(/, (\d+)$/, ' or $1');
const deckSize = Object.values(R.devDeck).reduce((a, b) => a + b, 0);
const tileCount = Object.values(R.terrainPool).reduce((a, b) => a + b, 0);

export interface PageDef {
  key: string;
  /** The running head over a right-hand page: its chapter. */
  head?: string;
  /** A page printed edge to edge, without heads or a folio. */
  bare?: boolean;
  className?: string;
  body: () => ReactNode;
}

export interface ChapterDef {
  n: number;
  title: string;
  /** The word on its thumb tab. */
  tab: string;
  /** The key of its first page. */
  page: string;
}

export const CHAPTERS: ChapterDef[] = [
  { n: 1, title: 'The Valley', tab: 'Valley', page: 'valley' },
  { n: 2, title: 'Setting Up', tab: 'Setup', page: 'setup' },
  { n: 3, title: 'A Turn', tab: 'Turn', page: 'turn' },
  { n: 4, title: 'Building', tab: 'Build', page: 'build' },
  { n: 5, title: 'Trading', tab: 'Trade', page: 'trade' },
  { n: 6, title: 'Scrolls and Potions', tab: 'Scrolls', page: 'scrolls' },
  { n: 7, title: 'Pacts', tab: 'Pacts', page: 'pacts' },
  { n: 8, title: 'Winning', tab: 'Winning', page: 'winning' },
];

/** The pages after the chapters, listed in the contents and on the tabs too. */
export const BACK_MATTER = [
  { title: 'A Turn at a Glance', tab: 'Glance', page: 'glance' },
  { title: 'Words of the Valley', tab: 'Words', page: 'words' },
];

const chapterOf = (n: number) => CHAPTERS[n - 1].title;

// ── Pacts, grouped by what they bend ─────────────────────────────────────────

const PACT_GROUPS: { title: string; pacts: PactId[] }[] = [
  { title: 'Pacts of the market', pacts: ['silence', 'undertow', 'greenfinger', 'walledGarden'] },
  { title: 'Pacts of the Shade and the bones', pacts: ['kinship', 'pyre', 'omen', 'crookedBones', 'hoard'] },
  { title: 'Pacts of stone and line', pacts: ['wanderlust', 'spire', 'overgrowth'] },
  { title: 'Pacts of the Cauldron and the fog', pacts: ['stillroom', 'emptyPocket', 'fogsworn'] },
];

/** How the rules read a pact, where its sentence leaves a question. */
const PACT_GLOSS: Partial<Record<PactId, string>> = {
  kinship: 'Rivals on the Shade’s tile still collect nothing. You still move the Shade; it just takes no card for you. You may still win the title of Archmage, if only to keep it from a rival.',
  omen: 'Only the roll that stands can mark the fog.',
  crookedBones: 'A Tower on a 6 or an 8 collects nothing, an Academy there one card. A Tower on a 2 collects three.',
  spire: 'You have two Academy pieces, not four.',
  wanderlust: 'The Great Ley Line is still yours to take and to lose; only its worth changes.',
  overgrowth: 'Choose the card from any tile your Towers or Academies touch.',
  greenfinger: 'A Tower on a Rune Quarry collects nothing, an Academy there one card.',
  walledGarden: 'The bank still trades your Herbs, at 2:1. A scroll, a theft or a roll still brings them.',
  stillroom: 'Scrolls stay open until your first potion, so you choose when to pay the price, or whether. Scrolls already in hand can still be cast.',
  emptyPocket: 'A boiled card is lost 30 times in 100; otherwise it comes out as one of the other four kinds. Your End turn button tells you when the empty pocket will fill.',
  fogsworn: 'The 2 points count only in the tally the fog brings, never toward the target. Your own target is one higher, and your ledger shows it.',
};

function PactList({ groups }: { groups: typeof PACT_GROUPS }) {
  return (
    <>
      {groups.map((g) => (
        <section key={g.title} className="pact-group">
          <h4>{g.title}</h4>
          <dl className="pacts">
            {g.pacts.map((id) => (
              <div key={id} className="pact">
                <dt>{PACT_INFO[id].name}</dt>
                <dd>
                  {PACT_INFO[id].text}
                  {PACT_GLOSS[id] && <span className="gloss"> {PACT_GLOSS[id]}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </>
  );
}

// Any pact in the pool that no group names is still printed, at the end.
const grouped = new Set(PACT_GROUPS.flatMap((g) => g.pacts));
const ungrouped = R.pactPool.filter((p) => !grouped.has(p));
const pactGroups = (from: number, to: number) => {
  const groups = PACT_GROUPS.slice(from, to).map((g) => ({ ...g, pacts: g.pacts.filter((p) => R.pactPool.includes(p)) }));
  if (to >= PACT_GROUPS.length && ungrouped.length) groups.push({ title: 'Other pacts', pacts: ungrouped });
  return groups;
};

// ── The table, with its parts numbered ───────────────────────────────────────

const CALLOUTS: { x: number; y: number; text: ReactNode }[] = [
  { x: 33.5, y: 35.5, text: 'The valley: nineteen tiles, each with its number' },
  { x: 61.8, y: 69.5, text: 'A harbor, and the trade it offers' },
  { x: 53.5, y: 28.5, text: 'The Shade, on the tile it robs' },
  { x: 9.5, y: 85, text: 'Your hand, with your cards face down beneath it' },
  { x: 66.5, y: 8, text: 'A rival’s hand: count the cards it holds' },
  { x: 75.6, y: 5.3, text: 'The turn, and the fog track' },
  { x: 75.6, y: 23, text: 'What you can do now' },
  { x: 75.6, y: 46, text: 'Your cards, scrolls and your pact' },
  { x: 75.6, y: 68, text: 'The scoresheet' },
];

function TablePlate() {
  return (
    <>
      <Plate n="I" img={media('table.jpg')} alt="A game in progress: the board on a dark oak table, a hand at each corner and the ledger on the right" ratio={16 / 9} caption="The table in the middle of a game.">
        {CALLOUTS.map((c, i) => (
          <span key={i} className="callout" style={{ left: `${c.x}%`, top: `${c.y}%` }} aria-hidden>
            {i + 1}
          </span>
        ))}
      </Plate>
      <ol className="legend">
        {CALLOUTS.map((c, i) => (
          <li key={i}>
            <span className="callout-key">{i + 1}</span> {c.text}
          </li>
        ))}
      </ol>
    </>
  );
}

/**
 * The book was opened in a tab of its own, beside the game: closing it goes
 * back to the table. A tab the browser will not let a page close (one opened
 * from an address typed in) goes to the game instead.
 */
function CloseBook() {
  const close = () => {
    window.close();
    setTimeout(() => {
      if (!window.closed) location.href = import.meta.env.BASE_URL;
    }, 250);
  };
  return (
    <button className="close-book" onClick={close}>
      Close the book
    </button>
  );
}

// ── The pages ────────────────────────────────────────────────────────────────

const TILES = (Object.keys(R.terrainPool) as Terrain[]).filter((t) => R.terrainPool[t] > 0);
const TILE_YIELD: Record<Terrain, (typeof RESOURCES)[number] | null> = {
  woods: 'wandwood',
  quarry: 'runestone',
  meadows: 'feathers',
  gardens: 'herbs',
  caverns: 'crystals',
  mire: null,
};
const SCROLLS = Object.keys(R.devDeck) as DevCardType[];

export const PAGES: PageDef[] = [
  {
    key: 'endpaper',
    bare: true,
    className: 'endpaper',
    body: () => (
      <div className="bookplate">
        <p className="ex">Ex Libris</p>
        <Flourish />
        <p>This book belongs to the coven of</p>
        <p className="blank-line" />
        <p className="small">who swore on it before the first Tower was raised.</p>
      </div>
    ),
  },
  {
    key: 'title',
    bare: true,
    className: 'title-page',
    body: () => (
      <div className="title-block">
        <p className="above">The Book of Rules of</p>
        <h1>{GAME_TITLE}</h1>
        <p className="subtitle">{GAME_SUBTITLE}</p>
        <Flourish wide />
        <figure className="frontispiece">
          <img src={media('frontispiece.jpg')} alt="Hooded covens on a ridge under a full moon, cut as shadow puppets" />
        </figure>
        <p className="for">For two to four covens, at one screen or at many</p>
        <p className="how">
          Turn the leaves with the arrow keys, the corners of the pages, or the tabs at the book’s edge.
        </p>
      </div>
    ),
  },
  {
    key: 'contents',
    head: 'Contents',
    body: () => null, // filled in by the book, which knows the page numbers
  },
  {
    key: 'valley',
    head: chapterOf(1),
    body: () => (
      <>
        <Chapter n={1} title={chapterOf(1)} />
        <p className="lead">
          Rival covens have come to a cursed valley to claim it. Each raises {PIECE_INFO.settlement.plural} on the corners of its tiles, draws {PIECE_INFO.road.name}s
          between them, and turns its {PIECE_INFO.settlement.plural} into {PIECE_INFO.city.plural}. The tiles pay in five resources: wandwood, runestone, feathers,
          herbs and mana crystals. With them a coven builds, trades, buys Spell Scrolls and brews potions in the Cauldron.
        </p>
        <h3>The aim</h3>
        <p>
          Points come from {PIECE_INFO.settlement.plural} (1 each), {PIECE_INFO.city.plural} (2 each), two awards (2 each) and hidden Relics (1 each). The first coven to
          hold <b>{R.victoryPointsToWin} points</b> on its own turn wins at once, in a standard game. But every rolled 7 thickens the Encroaching Fog, and when
          the fog closes, the game ends with whoever leads.
        </p>
        <h3>Every coven bends the rules</h3>
        <p>As the game begins, each player is dealt a secret pact: a boon, most often with a price, known only to its holder until the end.</p>
        <h3>What lies on the table</h3>
        <ul className="inventory">
          <li>{tileCount} tiles, in rows of 3, 4, 5, 4 and 3, each but one with a number;</li>
          <li>9 harbors on the coast;</li>
          <li>
            for each coven, {R.pieces.roads} {PIECE_INFO.road.name}s, {R.pieces.settlements} {PIECE_INFO.settlement.plural} and {R.pieces.cities} {PIECE_INFO.city.plural};
          </li>
          <li>a deck of {deckSize} Spell Scrolls, and the Cauldron’s four potions;</li>
          <li>the Shade, a pair of bone dice, and the fog track.</li>
        </ul>
        <Note>The game keeps every count for you: the bank, the dice, the scores. This book tells you what it is counting.</Note>
      </>
    ),
  },
  {
    key: 'table',
    head: chapterOf(1),
    body: () => (
      <>
        <h3 className="first">The table at a glance</h3>
        <TablePlate />
        <p className="after-plate">
          Each player’s hand reaches in from a corner, and the one whose turn it is drums its fingers. The ledger on the right is yours: whose turn it is, what
          you may do, what you hold, how the covens stand, and what has just happened.
        </p>
        <h3>The ledger’s tools</h3>
        <ul className="tools-list">
          <li>
            <ToolIcon tool="sound" size={22} /> The volume of the music and of the effects.
          </li>
          <li>
            <ToolIcon tool="bell" size={22} /> All sound on or off.
          </li>
          <li>
            <ToolIcon tool="pace" size={22} /> The bots’ pace: slow enough to follow, or fast.
          </li>
          <li>
            <ToolIcon tool="rules" size={22} /> This book, in a tab of its own.
          </li>
          <li>
            <ToolIcon tool="leave" size={22} /> Leave the table; the game stays saved.
          </li>
        </ul>
      </>
    ),
  },
  {
    key: 'land',
    head: chapterOf(1),
    body: () => (
      <>
        <h3 className="first">The land and what it yields</h3>
        <table className="tiles">
          <tbody>
            {TILES.map((t) => {
              const r = TILE_YIELD[t];
              return (
                <tr key={t}>
                  <td className="sw">
                    <TileSwatch terrain={t} />
                  </td>
                  <td className="name">
                    {TERRAIN_INFO[t].name} <span className="faded">×{R.terrainPool[t]}</span>
                  </td>
                  <td className="yield">
                    {r ? (
                      <>
                        <ResourceIcon r={r} size={18} ink /> {RESOURCE_INFO[r].name}
                      </>
                    ) : (
                      <span className="faded">nothing; the Shade starts here</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p>
          Tiles, numbers and harbors are shuffled for every game. Each tile but the Mire carries a number from 2 to 12; when the dice show it, the tile pays.
        </p>
        <div className="tokens">
          {[2, 3, 4, 5, 6, 8, 9, 10, 11, 12].map((n) => (
            <Token key={n} n={n} />
          ))}
        </div>
        <p>
          The dots under a number show how often it comes up: a 6 or an 8, printed red, five times in thirty-six rolls; a 2 or a 12 only once. Two red numbers
          never touch.
        </p>
        <h3>Harbors</h3>
        <Plate n="II" img={media('harbor.jpg')} alt="A round harbor token on the coast, showing a feather and 2:1, with two short piers running to the corners beside it" ratio={533 / 347} width={0.42} float="right" caption="A feather harbor: 2 Feathers for any 1." />
        <p>
          A harbor serves the two corners beside it. A {PIECE_INFO.settlement.name} or an {PIECE_INFO.city.name} on one of them gives its owner a better rate with
          the bank: 3 cards of a kind for 1 at the four common harbors, marked 3:1, or 2 for 1 at the five harbors that show a resource, for that resource alone.
        </p>
      </>
    ),
  },
  {
    key: 'setup',
    head: chapterOf(2),
    body: () => (
      <>
        <Chapter n={2} title={chapterOf(2)} />
        <p className="lead">
          On the title screen, choose two to four covens by clicking their figures. They take their turns in the order you choose them; <i>Shuffle turn order</i>{' '}
          mixes it. Under each, say who plays it: a person at this screen, a friend at another screen, or a bot, easy, medium or hard.
        </p>
        <Plate n="III" img={media('covens.jpg')} alt="The title screen: three of the four hooded covens chosen, numbered in turn order, each with who plays it underneath" ratio={1100 / 611} width={0.64} caption="Three covens chosen: Grizel played by a person, Jory by an easy bot, Temperance by a medium one." />
        <p className="center small faded">A coven is a name, a colour and a seal. It carries no rule of its own.</p>
        <h3>How long a game</h3>
        <table className="ledger-table">
          <thead>
            <tr>
              <th />
              <th>Points to win</th>
              <th>The fog closes after</th>
            </tr>
          </thead>
          <tbody>
            {LENGTHS.map((l) => (
              <tr key={l.id}>
                <td className="name">{l.name}</td>
                <td>{GAME_LENGTHS[l.id].victoryPointsToWin}</td>
                <td>{GAME_LENGTHS[l.id].fogTrack} Wild Surges</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          Each valley is shuffled at random. A <i>board seed</i> deals one again: note the seed of a board you liked, to play it once more.
        </p>
        <Note>Friends at other screens need a room: choose “a friend” for their seats, open the room, and send them the link it gives you.</Note>
      </>
    ),
  },
  {
    key: 'first-towers',
    head: chapterOf(2),
    body: () => (
      <>
        <h3 className="first">The pacts are dealt</h3>
        <Plate n="IV" img={media('pact-note.jpg')} alt="A paper note headed Your pact, naming Wanderlust and what it does" ratio={1100 / 534} width={0.6} caption="Your pact, shown to you alone before the first Tower." />
        <p>
          Each player is dealt a pact. A note shows you yours, and from then on it is written in your ledger, under your cards. The others see only <i>a sealed pact</i>{' '}
          beside your name. The Seventh Chapter lists them all.
        </p>
        <h3>The first Towers</h3>
        <p>
          Each coven places a {PIECE_INFO.settlement.name} and a {PIECE_INFO.road.name}, and then a second pair, in snake order: first to last, then back from last
          to first. A {PIECE_INFO.settlement.name} stands on a free corner at least two paths from any other; its {PIECE_INFO.road.name} runs from it along any path.
          Your second {PIECE_INFO.settlement.name} pays at once one card from each tile it touches.
        </p>
        <Plate n="V" img={media('setup.jpg')} film={media('setup.webm')} alt="Grizel places a red Tower and a Ley Line beside it, then the bots place theirs" ratio={980 / 880} width={0.5} float="left" caption="Grizel raises her first Tower and draws its Ley Line; the bots follow." />
        <p>Click a corner to raise the Tower there, then one of the paths that light up beside it.</p>
      </>
    ),
  },
  {
    key: 'turn',
    head: chapterOf(3),
    body: () => (
      <>
        <Chapter n={3} title={chapterOf(3)} />
        <p className="lead">Your turn has three parts.</p>
        <ol className="steps">
          <li>
            <b>Roll the bones.</b> <i>Cast the dice</i>, or cast a Banishing Charm first if you hold one.
          </li>
          <li>
            <b>Act,</b> in any order, as often as you can pay: build, trade, cast one Spell Scroll, brew potions and drink one.
          </li>
          <li>
            <b>End your turn.</b>
          </li>
        </ol>
        <Plate n="VI" img={media('roll.jpg')} film={media('roll.webm')} alt="The bone dice tumble across the board and show an 8; two Moonlit Gardens marked 8 light up in gold" ratio={980 / 880} width={0.5} float="right" caption="An 8 is rolled. Both gardens marked 8 wake, and every building on them is paid." />
        <h3>Gathering</h3>
        <p>
          Every {PIECE_INFO.settlement.name} and {PIECE_INFO.city.name} touching a tile whose number was rolled collects from that tile: a{' '}
          {PIECE_INFO.settlement.name} one card, an {PIECE_INFO.city.name} two. Rivals collect on your roll, and you on theirs. The tile where the Shade stands pays
          nobody.
        </p>
        <p>
          <b>When the bank runs short.</b> The bank holds {R.bankPerResource} of each resource. If it cannot pay everyone owed one, nobody gets it, unless only one
          player is owed it: they take what is left.
        </p>
      </>
    ),
  },
  {
    key: 'wake',
    head: chapterOf(3),
    body: () => (
      <>
        <h3 className="first">The tiles wake</h3>
        <Plate n="VII" img={media('closeup.jpg')} film={media('closeup.webm')} alt="Close-up of two woken garden tiles: hooded workers in their covens' colours cut moonflowers with sickles" ratio={4 / 3} caption="Hooded workers harvest the woken gardens: two for an Academy, one for a Tower." />
        <p>
          Each tile whose number came up wakes for the rest of the turn, ringed in gold, so anyone can see what was rolled. For every card it pays, a hooded worker
          in its owner’s colour walks out of the building that earned it. When the turn ends they carry the haul home, and the tiles sleep again.
        </p>
        <h3>Reading the dice</h3>
        <p>
          Two dice make 7 more often than any other number: one roll in six. That is why no tile carries it, and why it brings the Wild Surge, told over the page.
        </p>
        <Note>Bots think for a moment before each move. The hourglass at the top of the ledger makes them play fast.</Note>
      </>
    ),
  },
  {
    key: 'surge',
    head: chapterOf(3),
    body: () => (
      <>
        <h3 className="first">The Wild Surge: a rolled 7</h3>
        <p>A 7 pays nobody. Instead, in this order:</p>
        <ol className="steps tight">
          <li>Everyone holding more than {R.discardLimit} cards discards half of them, rounded down. Each chooses which.</li>
          <li>You move the Shade to any other tile.</li>
          <li>You rob one rival with a building on that tile: you draw a card at random from their hand.</li>
          <li>A mark is added to the fog track.</li>
        </ol>
        <Plate n="VIII" img={media('surge.jpg')} film={media('surge.webm')} alt="The dice show a 7. The Shade moves to a new tile, and a spectral hand draws a card from a rival's fan of cards" ratio={980 / 880} width={0.74} caption="A 7. Grizel sends the Shade among her rivals, chooses whom to rob, and draws a card from Temperance’s hand." />
        <p>The Shade stays where it is put, and its tile pays nothing until it is moved again.</p>
        <p>
          A <b>Banishing Charm</b> moves the Shade and robs in the same way, without the discard or the mark on the fog track. It may be cast before you roll.
        </p>
      </>
    ),
  },
  {
    key: 'build',
    head: chapterOf(4),
    body: () => (
      <>
        <Chapter n={4} title={chapterOf(4)} />
        <table className="prices">
          <tbody>
            {(
              [
                ['road', `Joins your network`],
                ['settlement', `1 point; collects 1`],
                ['city', `2 points; collects 2`],
                ['devCard', `Draw a Spell Scroll`],
              ] as const
            ).map(([piece, what]) => (
              <tr key={piece}>
                <td className="name">{PIECE_INFO[piece].name}</td>
                <td className="leader" />
                <td className="cost-cell">
                  <Cost cost={R.costs[piece]} size={19} />
                </td>
                <td className="what">{what}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="rules-list">
          <li>
            A <b>{PIECE_INFO.road.name}</b> runs along a free path that touches your own {PIECE_INFO.road.name}s or buildings.
          </li>
          <li>
            A <b>{PIECE_INFO.settlement.name}</b> stands on a free corner that your {PIECE_INFO.road.name}s reach, at least two paths from every other building.
          </li>
          <li>
            An <b>{PIECE_INFO.city.name}</b> is raised over one of your {PIECE_INFO.settlement.plural}, which comes back to you to build again.
          </li>
          <li>
            Pieces are few: {R.pieces.roads} {PIECE_INFO.road.name}s, {R.pieces.settlements} {PIECE_INFO.settlement.plural} and {R.pieces.cities}{' '}
            {PIECE_INFO.city.plural}. When a kind runs out, you can build no more of it.
          </li>
        </ul>
        <Plate n="IX" img={media('build.jpg')} film={media('build.webm')} alt="Grizel picks Tower in the ledger's price list, and a new Tower appears on the board" ratio={960 / 540} width={0.74} caption="Choose a piece in the price list, then a lit spot on the board." />
      </>
    ),
  },
  {
    key: 'points',
    head: chapterOf(4),
    body: () => (
      <>
        <h3 className="first">Points</h3>
        <table className="ledger-table points">
          <tbody>
            <tr>
              <td className="name">Each {PIECE_INFO.settlement.name}</td>
              <td>1</td>
            </tr>
            <tr>
              <td className="name">Each {PIECE_INFO.city.name}</td>
              <td>2</td>
            </tr>
            <tr>
              <td className="name">The {AWARD_INFO.longestRoad.name}</td>
              <td>{R.longestRoad.points}</td>
            </tr>
            <tr>
              <td className="name">The title of {AWARD_INFO.largestArmy.name}</td>
              <td>{R.largestArmy.points}</td>
            </tr>
            <tr>
              <td className="name">Each Ancient Relic, kept hidden</td>
              <td>1</td>
            </tr>
          </tbody>
        </table>
        <h3>The two awards</h3>
        <p>
          <b>The {AWARD_INFO.longestRoad.name}</b> goes to the longest unbroken chain of {PIECE_INFO.road.name}s, at least {R.longestRoad.minLength} long. A rival’s
          building on a corner of your chain cuts it there. A chain that only equals the holder’s takes nothing: the award passes to a longer one.
        </p>
        <p>
          <b>The title of {AWARD_INFO.largestArmy.name}</b> goes to whoever has cast the most Banishing Charms, at least {R.largestArmy.minBanishes}. It passes
          only to someone who has cast more.
        </p>
        <h3>The scoresheet</h3>
        <Plate n="X" img={media('scoresheet.jpg')} alt="The scoresheet: Grizel with her pact Overgrowth, Jory and Absalom each with a sealed pact; Absalom holds the Great Ley Line" ratio={693 / 760} width={0.42} float="right" caption="Your pact by your name; a rival’s sealed." />
        <p>
          The ledger keeps a line for each coven: points, cards in hand, scrolls, potions, Banishing Charms cast and longest {PIECE_INFO.road.name}, with any award
          noted under the name. A rival’s hidden Relics are not in the points you see.
        </p>
        <p>The pointing hand marks whose turn it is. Under each rival’s name you read only <i>a sealed pact</i>; under yours, your own.</p>
      </>
    ),
  },
  {
    key: 'trade',
    head: chapterOf(5),
    body: () => (
      <>
        <Chapter n={5} title={chapterOf(5)} />
        <p className="lead">You trade on your own turn, after you roll, as much as you like. Open <i>Bargain</i> in your ledger.</p>
        <Plate n="XI" img={media('bargain.jpg')} alt="The Bargains note, with the bank: each resource you can give and its rate, and the five you can get" ratio={1100 / 745} width={0.52} float="right" caption="The bank’s side: what you give, at your rate, and what you get." />
        <h3>With the bank</h3>
        <p>
          Give {R.bankTradeRatio} cards of one kind for one of any other. A harbor you have built on does better: 3 for 1 at a common harbor, 2 for 1 in its own
          resource at the others.
        </p>
        <h3>With other players</h3>
        <p>
          Say what you give and what you want. Every rival answers, accepting or declining, and you seal the bargain with one who accepted. Bots make offers of their
          own on their turns:
        </p>
        <Plate n="XII" img={media('offer.jpg')} alt="A note: A bargain is offered. Temperance offers one feather for one crystal. Accept or Decline" ratio={920 / 372} width={0.6} caption="A bargain offered on a rival’s turn." />
        <p className="small faded">A pact can forbid a trade. A player whose pact forbids it is shown as bound by their pact.</p>
      </>
    ),
  },
  {
    key: 'scrolls',
    head: chapterOf(6),
    body: () => (
      <>
        <Chapter n={6} title={chapterOf(6)} />
        <p className="lead">
          A Spell Scroll costs <Cost cost={R.costs.devCard} size={17} />. You draw the top of a deck of {deckSize}:
        </p>
        <table className="ledger-table scrolls">
          <tbody>
            {SCROLLS.map((d) => (
              <tr key={d}>
                <td className="qty">{R.devDeck[d]}</td>
                <td className="name">{DEV_INFO[d].name}</td>
                <td className="text">{DEV_INFO[d].text}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="rules-list">
          <li>Cast at most {R.devCardsPerTurn === 1 ? 'one scroll' : `${R.devCardsPerTurn} scrolls`} a turn, and never one bought on the same turn.</li>
          <li>Only a Banishing Charm may be cast before you roll.</li>
          <li>
            An Ancient Relic is never cast. It stays in your hand, unseen by your rivals, and counts toward your score: it can win you the game on your turn.
          </li>
        </ul>
        <Plate n="XIII" img={media('holdings.jpg')} alt="The ledger listing a hand: three wandwood, two runestone, two feathers, three herbs, three crystals, then scrolls and a potion, then the pact" ratio={693 / 592} width={0.5} float="right" caption="What you hold, in your ledger, with a cast or a drink beside each." />
        <p>
          Scrolls and potions are used from the list of what you hold. A scroll that may not be cast yet shows its word faded.
        </p>
      </>
    ),
  },
  {
    key: 'cauldron',
    head: chapterOf(6),
    body: () => (
      <>
        <h3 className="first">The Cauldron</h3>
        <p>Potions turn spare cards into a moment’s advantage. Their recipes use the resources that pile up once you stop spreading out.</p>
        <table className="potions">
          <tbody>
            {POTIONS.map((p) => (
              <tr key={p}>
                <td className="vial">
                  <PotionVial potion={p} size={30} />
                </td>
                <td>
                  <div className="potion-head">
                    <b>{POTION_INFO[p].name}</b>
                    <Cost cost={R.potionRecipes[p]} size={16} />
                  </div>
                  <div className="text">{POTION_INFO[p].text}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="rules-list">
          <li>Brew after you roll. Hold at most {R.potionHoldLimit}; potions stand in plain sight.</li>
          <li>Drink at most {R.potionsPerTurn === 1 ? 'one' : R.potionsPerTurn} a turn, after rolling, even one brewed that turn. It does not count as your scroll.</li>
          <li>Potions never score.</li>
          <li>The Ward does not spare you a Wild Surge’s discard.</li>
        </ul>
        <Plate n="XIV" img={media('cauldron.jpg')} alt="The Cauldron note: four potions with their recipes and a Brew button each" ratio={1100 / 837} width={0.54} caption="The Cauldron, opened from Brew a potion in the price list." />
      </>
    ),
  },
  {
    key: 'pacts',
    head: chapterOf(7),
    body: () => (
      <>
        <Chapter n={7} title={chapterOf(7)} />
        <p className="lead">
          As the game begins, each player is dealt one pact at random from {R.pactPool.length}. No two players hold the same one. A pact binds its holder alone,
          from the first Tower to the last turn.
        </p>
        <p>
          <b>A pact is a secret.</b> You read only your own. Every pact is turned face up in the final tally.
        </p>
        <p>
          <b>Only its name is hidden.</b> A 2:1 trade with the bank, a second roll, a Ley Line bought for one card: what a pact does happens in front of everyone.
          Working out what a rival holds is part of the game.
        </p>
        <p className="small faded">Two people sharing a screen see each other’s pacts, as they see each other’s cards.</p>
        <PactList groups={pactGroups(0, 1)} />
      </>
    ),
  },
  {
    key: 'pacts-2',
    head: chapterOf(7),
    body: () => <PactList groups={pactGroups(1, 3)} />,
  },
  {
    key: 'pacts-3',
    head: chapterOf(7),
    body: () => (
      <>
        <PactList groups={pactGroups(3, 4)} />
        <h3>Reading a rival’s pact</h3>
        <p>Watch the table. A pact shows itself in what it lets a player do:</p>
        <ul className="rules-list signs">
          <li>bank trades at 2:1 or 3:1 with no harbor to explain them, turn after turn;</li>
          <li>a roll cast again, or a 7 that robs two players;</li>
          <li>a Shade that robs nobody, or a tile that pays its holder under the Shade;</li>
          <li>Ley Lines laid for a single card, or no bargains offered or taken.</li>
        </ul>
        <p className="small faded">A potion can fake a sign for a turn: Raven’s Gall makes any player’s bank trades 2:1.</p>
      </>
    ),
  },
  {
    key: 'winning',
    head: chapterOf(8),
    body: () => (
      <>
        <Chapter n={8} title={chapterOf(8)} />
        <p className="lead">There are two ways the valley is claimed.</p>
        <h3>On points</h3>
        <p>
          The first coven to hold the target on its own turn wins at once: {lengthsText((l) => GAME_LENGTHS[l].victoryPointsToWin)} points, as chosen at setup.
          Hidden Relics count. Points held on a rival’s turn win nothing until your own.
        </p>
        <h3>When the fog closes</h3>
        <p>Every rolled 7 adds a mark to the fog track, beside the turn at the top of the ledger. A Banishing Charm adds none.</p>
        <Plate n="XV" img={media('fog-tally.jpg')} alt="The top of the ledger: Turn 84, and the fog track with twelve marks" ratio={693 / 75} width={0.66} caption="The fog track, full at twelve marks." />
        <p>
          The ring of fog around the valley thickens with each mark. When the track is full, after {lengthsText((l) => GAME_LENGTHS[l].fogTrack)} Wild Surges, the
          fog closes. The round plays out, so that everyone has had the same number of turns: the last turn is the one before the first player’s.
        </p>
        <p>
          Then the highest score wins, Relics included. A tie goes to the coven with more {PIECE_INFO.city.plural}; if that ties too, they share the valley.
          Reaching the target in that last round still wins at once.
        </p>
      </>
    ),
  },
  {
    key: 'tally',
    head: chapterOf(8),
    body: () => (
      <>
        <h3 className="first">The final tally</h3>
        <Plate n="XVI" img={media('tally.jpg')} alt="The fog has closed. Grizel and Absalom share the valley. A table of each player's points by source, with every pact named" ratio={1280 / 1072} caption="The fog has closed. Grizel and Absalom finish on 8 points with one Academy each, and share the valley." />
        <p>
          The tally shows each coven’s points by where they came from, and turns every pact face up. Grizel’s three Relics, hidden all game, count now, and her
          Fogsworn pact scores 2 in the fog’s column.
        </p>
        <p className="small faded">
          <i>Save the game record</i> keeps a file of every move, to look back on.
        </p>
        <Fleuron />
      </>
    ),
  },
  {
    key: 'glance',
    head: 'A Turn at a Glance',
    className: 'reference',
    body: () => (
      <>
        <h3 className="first center">A Turn at a Glance</h3>
        <Flourish />
        <dl className="glance">
          <dt>Roll</dt>
          <dd>
            Each building on a tile with the number collects: a Tower 1, an Academy 2. Not the Shade’s tile.
          </dd>
          <dt>A 7</dt>
          <dd>Above {R.discardLimit} cards, discard half. Move the Shade, rob a rival there. Mark the fog.</dd>
          <dt>Build</dt>
          <dd className="price-lines">
            {(['road', 'settlement', 'city', 'devCard'] as const).map((p) => (
              <span key={p}>
                <span className="nm">{PIECE_INFO[p].name}</span> <Cost cost={R.costs[p]} size={15} />
              </span>
            ))}
          </dd>
          <dt>Trade</dt>
          <dd>Bank {R.bankTradeRatio}:1, a common harbor 3:1, a resource harbor 2:1. Rivals: offer, they answer, you seal.</dd>
          <dt>Scrolls</dt>
          <dd>One a turn, not the turn bought. Only a Banishing Charm before the roll.</dd>
          <dt>Potions</dt>
          <dd>
            Brew after the roll; hold {R.potionHoldLimit}; drink {R.potionsPerTurn} a turn.
          </dd>
          <dt>Points</dt>
          <dd>
            Tower 1, Academy 2, {AWARD_INFO.longestRoad.name} {R.longestRoad.points} ({R.longestRoad.minLength}+), {AWARD_INFO.largestArmy.name}{' '}
            {R.largestArmy.points} ({R.largestArmy.minBanishes}+ Charms), Relic 1.
          </dd>
          <dt>Win</dt>
          <dd>The target on your own turn; or, when the fog closes, the most points. Ties: most Academies, then shared.</dd>
        </dl>
        <table className="ledger-table compact">
          <thead>
            <tr>
              <th />
              {LENGTHS.map((l) => (
                <th key={l.id}>{l.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="name">Points to win</td>
              {LENGTHS.map((l) => (
                <td key={l.id}>{GAME_LENGTHS[l.id].victoryPointsToWin}</td>
              ))}
            </tr>
            <tr>
              <td className="name">Fog marks</td>
              {LENGTHS.map((l) => (
                <td key={l.id}>{GAME_LENGTHS[l.id].fogTrack}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </>
    ),
  },
  {
    key: 'words',
    head: 'Words of the Valley',
    body: () => (
      <>
        <h3 className="first center">Words of the Valley</h3>
        <Flourish />
        <dl className="words">
          <dt>{PIECE_INFO.city.name}</dt>
          <dd>A Tower grown greater: 2 points, and paid twice.</dd>
          <dt>{AWARD_INFO.largestArmy.name}</dt>
          <dd>The title for the most Banishing Charms cast, {R.largestArmy.minBanishes} or more.</dd>
          <dt>{DEV_INFO.banish.name}</dt>
          <dd>The commonest scroll: move the Shade and rob.</dd>
          <dt>Bargain</dt>
          <dd>A trade, with the bank or with a rival.</dd>
          <dt>The Encroaching Fog</dt>
          <dd>The doom clock. Each 7 marks it; when it is full, the game ends after the round.</dd>
          <dt>{AWARD_INFO.longestRoad.name}</dt>
          <dd>The award for the longest chain of Ley Lines, {R.longestRoad.minLength} or more.</dd>
          <dt>Harbor</dt>
          <dd>A place on the coast that betters your bank rate.</dd>
          <dt>{PIECE_INFO.road.name}</dt>
          <dd>A road of power along a path; your network grows by them.</dd>
          <dt>Pact</dt>
          <dd>The secret rule each player is dealt.</dd>
          <dt>Relic</dt>
          <dd>The Ancient Relic, a scroll worth one hidden point.</dd>
          <dt>Round</dt>
          <dd>One turn for every player, from the first player on.</dd>
          <dt>The Shade</dt>
          <dd>The obsidian figure that robs, and stops its tile paying.</dd>
          <dt>{PIECE_INFO.settlement.name}</dt>
          <dd>Your first building on a corner: 1 point, paid once.</dd>
          <dt>Wild Surge</dt>
          <dd>A rolled 7.</dd>
        </dl>
      </>
    ),
  },
  {
    key: 'colophon',
    bare: true,
    className: 'colophon',
    body: () => (
      <div className="colophon-block">
        <div className="seals" aria-hidden>
          {COVENS.map((c) => (
            <CovenSeal key={c} coven={c} size={40} />
          ))}
        </div>
        <Fleuron />
        <p className="explicit">Here ends the Book of Rules.</p>
        <p>May your Towers stand when the fog comes.</p>
        <CloseBook />
      </div>
    ),
  },
];
