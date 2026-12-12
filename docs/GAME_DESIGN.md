# Hexlands — Game Design

Rival covens settle a cursed valley, raising Towers that grow into Academies.
First coven to **10 points** on its own turn rules the valley, unless the fog closes first.

## Winning

- **On points:** reach the target on your own turn and you win at once. Hidden Relics count.
- **The Encroaching Fog:** every rolled 7 adds a mark to the fog track. Banishing Charms don't add marks, and an Omen reroll counts only the roll that stands.
  - When the track is full, the fog closes. The round plays out, so everyone has had the same number of turns; the last turn is the one before the first player's.
  - Then the most points wins, Relics included. A tie goes to the most Academies; a tie after that is shared.
  - Reaching the target during that last round still wins at once.
- **Game length,** chosen at setup:

| Length | Points to win | Fog track |
|---|---|---|
| Short | 8 | 9 |
| Standard | 10 | 12 |
| Long | 12 | 15 |

About one roll in six is a 7, so a standard 4-player game sees roughly 10–13. A track of 12 should close only in slower games; tune `fogTrack` after playtests.

On screen, the fog track is a tally in the ledger's header, and the fog ring around the board thickens with every mark: the gaps close, the shore mist reaches further, the distant fires drown and flashes come more often. The end note tallies each player's points by source and turns hidden Relics face up.

Switch: `fogClock` in `config.ts`.

Tone: dark and sinister: near-black palette, bone and ember accents, low bells,
whispers and bone-dice sounds (all synthesized live in the browser).

## Where things live

| What | File |
|---|---|
| Entities and actions | `src/engine/types.ts` |
| Every tunable rule | `src/engine/config.ts` (`DEFAULT_RULES`) |
| Rules (pure reducer) | `src/engine/game.ts` (`applyAction`) |
| Legal moves and scoring | `src/engine/queries.ts` |
| Board generation | `src/engine/board.ts` |
| Names, colors, flavor text | `src/content.ts` |
| Rule tests | `src/engine/game.test.ts` (`npm test`) |
| The record of a game, saved as JSON | `src/ui/record.ts` |

## Board

19 tiles in rows of 3-4-5-4-3, with 54 corners, 72 paths and 9 harbors (4 × "any 3:1", 5 × resource 2:1).
Terrain and numbers are shuffled from a seed, and 6/8 tokens never touch.

| Tile (×count) | Resource |
|---|---|
| Whispering Woods ×4 | Wandwood |
| Rune Quarry ×3 | Runestone |
| Hunting Grounds ×4 | Feathers (griffins are hunted for them) |
| Moonlit Gardens ×4 | Herbs |
| Crystal Caverns ×3 | Mana Crystals |
| Cursed Mire ×1 | — (the Shade starts here) |

**Tiles wake when rolled.** After a roll (not a 7), every tile with that number, unless the Shade sits on it, swaps its printed motif for a working scene. The tiles stay awake, ringed in gold, for the rest of the turn, so anyone can see what was rolled. Each card the tile pays sends one hooded minion, in its owner's colour, out from the building that earned it: a Tower sends one, an Academy two, with at most six per tile. A card the bank couldn't pay sends nobody. The minions work flat out for a few strokes, then settle to a steady pace. When the turn ends, they walk home carrying the haul and the tiles go back to sleep. A game reloaded mid-turn wakes its tiles again.

| Tile | Scene | Work |
|---|---|---|
| Crystal Caverns | Timber-framed mine mouth, ore cart | Picks into crystal clusters, violet shards |
| Whispering Woods | Log pile, stump with an axe | Axes into pines and felled trunks, wood chips |
| Rune Quarry | Cut stone face with a door-sized rune | Hammers on rune blocks, which flare |
| Moonlit Gardens | Harvest basket of moonflowers | Sickles through flower bushes, rising petals |
| Hunting Grounds | Hide of stretched skins | A griffin laps the sky, drawn above every piece on the board, with its shadow on the ground below; each archer turns to face it and leads the shot, the arrow flies over the towers, and the first hit each lap knocks a feather loose |

The Mire never wakes. With reduced motion, the scene shows and the minions stand at their work. The code is in `src/ui/board/` (`awake.ts` picks the tiles and workers, `TileLife.tsx` draws them), with the timing under "Tile life" in `styles.css`.

## Pieces

| Piece | Cost | Effect |
|---|---|---|
| Ley Line (×15) | Wandwood + Runestone | Connects your network |
| Tower (×5) | Wandwood + Runestone + Feathers + Herbs | 1 point, collects 1 |
| Academy (×4) | 2 Herbs + 3 Crystals, replaces a Tower | 2 points, collects 2 |
| Spell Scroll (×25) | Feathers + Herbs + Crystals | Draw a scroll |

**Awards (2 points each):**
- **Great Ley Line:** the longest unbroken chain of 5+ Ley Lines. A rival's Tower cuts the chain, and the holder keeps the award on a tie.
- **Archmage:** the most Banishing Charms cast, 3 or more.

## Spell Scrolls

| Scroll | × | Effect |
|---|---|---|
| Banishing Charm | 14 | Move the Shade and steal. Can be cast before rolling. |
| Ley Weaving | 2 | Two free Ley Lines |
| Conjuration | 2 | Take any 2 resources from the bank |
| Siphon | 2 | Every rival gives you all of one resource |
| Ancient Relic | 5 | Hidden 1 point |

You can cast at most one scroll per turn, and never on the turn you bought it.

## The Cauldron (potions)

Potions turn surplus cards into a moment of advantage. Recipes mostly use Wandwood, Runestone and Feathers,
the resources that pile up once you stop expanding, so brewing doesn't compete with Academies for Herbs.

| Potion | Recipe | Effect |
|---|---|---|
| Grave Salt | Wandwood + Runestone | Move the Shade to any tile, without stealing |
| Ashwater Ward | Runestone + Feathers | Until your next turn, nothing can be taken from you: no Shade steal, Pyre, Siphon or Hexbinding Ink |
| Raven's Gall | Wandwood + Feathers | Your bank trades are 2:1 for the rest of this turn |
| Hexbinding Ink | Feathers + Mana Crystals | Look at a rival's hand and take the card you want |

- Brew after rolling, like buying a scroll. Hold at most **2**; potions are face up, so everyone sees them.
- Drink at most **1 per turn**, after rolling, even on the turn you brewed it. It doesn't use up your scroll for the turn.
- Potions never score, and none copies a pact for good. Raven's Gall gives for one turn what Silence gives for the game.
- The Ward does **not** spare you a Wild Surge discard: the discard is the game's brake on hoarding.
- Switch: `potions` in `config.ts`; recipes, limits and the Gall's ratio are tunable there too.

## Turn

1. **Roll.**
   - On a **7 (Wild Surge)**, everyone holding more than 7 cards discards half. You then move the Shade and steal a card.
   - On any other number, every Tower or Academy touching a tile with that number collects from it. The Shade's tile pays nothing.
   - **Bank shortage:** if the bank can't pay everyone owed a resource, nobody gets it. The exception is when only one player is owed it; they take what's left.
2. **Act** in any order:
   - build;
   - trade with the bank (4:1, or better at a harbor), or with rivals (offer → accept → seal);
   - cast one scroll;
   - brew potions, and drink one.
3. **End your turn.**

**Setup:** two rounds in snake order (1-2-3-4-4-3-2-1). Your second Tower pays one card from each tile it touches.

## Covens

The Ashen Circle, the Drowned Choir, the Thorn Covenant and the Hollow Stars. A coven is a name, a colour, a seal and a figure at the table; since 12 December 2026 it carries no rule of its own. Players pick covens at setup, each coven once per game.

## Pacts

"Pact" and the names of the seven new ones are working names.

As the game begins, each player is dealt one pact at random from the pool. No two players hold the same one. A pact binds the player who holds it from the first Tower to the last turn, and nobody else.

**A pact is its holder's secret** (12 December 2026). Each player reads only their own: in a note before the first Tower is placed, and in their ledger from then on. On the scoresheet a rival's line reads "a sealed pact". All of them turn face up in the final tally.

- What a pact does is not hidden, only its name. A 2:1 trade with the bank, a second roll, a Ley Line bought for one card or two cards lost to the Shade happen in front of the table, and the ledger records them like any other move. Working out what a rival holds is part of the game.
- A screen shows the pacts of the people sitting at it. Two people at one screen see each other's, as they see each other's cards; in a room each screen shows one. A bot's pact is never shown, except at a table of bots alone.
- A screen in a room is not sent the other players' pacts at all, as it is not sent their cards. One exception: Wanderlust's holder is sent with their pact once they hold the Great Ley Line, because every screen has to count that Ley Line as one point, and the score has already told the table.
- A rival whose pact forbids them an offer is shown as "bound by their pact".
- The bots read every pact from the first turn, since they play from the whole game on the screen that runs it. A person learns the same by watching. Whether to blind the bots is open (see the backlog).

Most pacts are a boon with a price, in one sentence:

| Pact | What it says |
|---|---|
| **Blight** | Your Mana Crystals trade with the bank at 2:1, but no trade can ever bring you Herbs |
| **Silence** | Every bank trade is 2:1 for you, but you make no bargains with other players |
| **Kinship** | The Shade never stops your tiles from paying, but it steals nothing for you |
| **Wanderlust** | Your Ley Lines cost only 1 Wandwood, but the Great Ley Line is worth 1 point to you, not 2 |
| **Crooked Bones** | Your tiles numbered 2, 3, 11 and 12 pay one card more, but your 6s and 8s pay one card fewer |
| **Hoard** | A Wild Surge makes you discard only above 10 cards, but the Shade steals two cards from you, not one |
| **Spire** | Your Academies are paid 3 cards, not 2, but you can build only two of them |

The four powers the covens used to hold are pacts too, with no price:

| Pact | What it says | Once held by |
|---|---|---|
| **Pyre** | When you move the Shade, steal from two rivals instead of one | The Ashen Circle |
| **Undertow** | Every bank trade is 3:1 for you | The Drowned Choir |
| **Overgrowth** | When your own roll (not 7) pays you nothing, take 1 resource from a tile you touch | The Thorn Covenant |
| **Omen** | Twice per game, after rolling, you may reroll the dice | The Hollow Stars |

How the rules read them:

- **A trade a pact forbids** is never offered. The bank does not list it. In a bargain, a rival the trade is forbidden to is not asked, and the table shows them as "bound by" their pact. Blight stops trades only: a scroll, a theft or a roll can still bring Herbs.
- **Kinship:** the holder's Towers and Academies collect from the Shade's tile; rivals on that tile still get nothing. The holder still moves the Shade on a Wild Surge or with a Banishing Charm, and takes no card.
- **Crooked Bones** adds to or takes from each building's pay: a Tower on a 6 or an 8 collects nothing and an Academy there collects 1; a Tower on a 2 collects 2 and an Academy 3.
- **Hoard:** each Shade theft takes two cards, one after the other, each drawn at random. Hexbinding Ink still takes one. Ashwater Ward protects as before.
- **Spire:** the holder has two Academy pieces, not four.
- **Wanderlust:** the price list shows the holder's own price. The Great Ley Line is still taken and lost as before; only its points differ.
- **The deal has its own shuffle,** so a seed gives the same board, scroll deck and dice whatever the pacts.

Switches, all in `config.ts`:

- `pactDeal`: `'random'` deals from the pool, `'coven'` gives each coven the power it used to hold (the game as it was), `'none'` plays with no pacts.
- `pactsSecret`: on, each player reads only their own pact, as above. Off, the whole table reads every pact from a note at the start and on the scoresheet. It applies to dealt pacts only: a coven's own power is named by the coven.
- `pactPool`: the pacts that may be dealt. A pact left out of the pool keeps its rules and can be put back with one word.
- `pacts`: what each pact does, as numbers and switches (`PactRules`). The engine reads these and never a pact's name, so a new pact made of rules it already has is one line here and one sentence in `content.ts`.
- A saved game or a record from before pacts loads as a `'coven'` game, with each coven's old power. A game begun in the hour when dealt pacts lay face up goes on face up.

## Open questions / backlog

- **Annexes:** one add-on per building that gives a passive power. Proposed for v1 but not built yet.
- **Potions:** built (the Cauldron). Watch whether Hexbinding Ink feels too mean, and whether Raven's Gall undercuts the Drowned Choir.
- **Grand Works** and **Wild Surge event cards:** later ideas.
- **The Rite** (a last round once someone reaches the target) and **the fog swallowing coastal tiles** were proposed with the fog clock and set aside. The second could become an "advanced" switch if the fog clock plays well.
- **Ambitions** (secret goals worth 2 points) wait for a "pass the device" screen, since hands are visible on the shared screen.
- **Pacts, first measurement** (12 December 2026, four Hard bots that bargain; BOT_DESIGN.md has the method under "Pacts, measured"). 25% is a level share of wins. "Alone" is one holder among three players with no pact; "dealt" is every pact in the pool, each held in about 1,090 of 3,000 games.

  | Pact | Alone | Dealt | |
  |---|---|---|---|
  | Overgrowth | 47.5% | 46.1% | No price. Out of the pool. |
  | Pyre | 37.6% | 31.4% | No price. Out of the pool. |
  | Spire | 31.2% | 29.5% | |
  | Wanderlust | 32.9% | 29.2% | |
  | Kinship | 37.4% | 28.5% | Strong alone; the price weighs more once rivals hold pacts too. |
  | Omen | 28.4% | 24.1% | |
  | Silence | 29.0% | 23.2% | 10.7 bank trades a game, where others make about 4. |
  | Undertow | 29.7% | 22.9% | |
  | Crooked Bones | 21.4% | 19.0% | |
  | Blight | 16.7% | 13.2% | Too weak. Every purchase but a Ley Line needs Herbs, and it builds 0.9 Academies a game where others build 1.5. |
  | Hoard | 8.7% | 7.6% | Far too weak. Every rival sends the Shade to it for two cards, and it earns 13% fewer cards. |

  - Seven of the nine pacts in the pool fall between 19% and 30% when dealt. Blight and Hoard do not, and are being measured again with other boons and prices before the pool is settled.
  - The bots know every pact from the first turn. With pacts sealed, people learn Hoard's weakness at the first theft and Kinship's at the first roll on the Shade's tile, so the figures should hold after a few turns of a game between people; nothing here measures people.
- **Should the bots be blind to rivals' pacts?** They read them today. Blind, a bot would send the Shade to a Kinship holder's tile, or offer trades to a Silence holder, until it learned otherwise, and it has no memory to learn with. Both ways are fair to argue: the bots see no hidden cards, and a pact is hidden too.
- **Balance watch (the covens' own powers, before pacts were dealt):**
  - Pyre may be strong. Fallback: Pyre only on a rolled 7, not on a Banishing Charm.
  - Overgrowth was narrowed on 11 December 2026. It first paid on every player's empty roll, and the Thorn Covenant won 59% of four-player bot games. On the Thorn player's own roll only, it wins about 30%. The first rule is still there as `overgrowthRolls: 'any'` in the rules config. The measurements are in BOT_DESIGN.md, under "Proving the scaling".
  - Measured again on 12 December 2026 with the strongest bots, four Hard bots that bargain, over 2,000 games: the Thorn Covenant wins 40%, the Ashen Circle 24%, the Hollow Stars 19% and the Drowned Choir 17%. With each power switched off alone, Overgrowth is worth 21 points of win rate to its coven, Pyre 8, Omen 3 and Undertow 2 to 3. With Overgrowth off the Ashen Circle leads at 35%. BOT_DESIGN.md has the table, under "What each coven power is worth". Nothing has been changed yet. Ways on, each of which the arena can measure before it is built:
    - narrow Overgrowth again: a number of uses a game, as Omen has, or fewer rolls that pay. It is the smallest change, and by itself it leaves Pyre on top;
    - lift Omen and Undertow: more rerolls, Undertow at 2:1 (which took the Drowned Choir from 21% to 33% with four Easy bots). Every coven then feels stronger, and games get faster;
    - both, in small steps, which is the likeliest to end near level and the most to tune.
  - The older measurements, with weaker bots: the two bots disagree about what is strong. With the crude no-plan builder, Undertow leads at about 34%. With the Easy bot, which trades less and picks its Overgrowth card with care, the Thorn Covenant leads at about 38% and the Drowned Choir wins about 21%. Watch the Thorn Covenant first. BOT_DESIGN.md has both tables, and one for Undertow at 2:1 and 4:1.
- **Shared screen:** the current player's hand is visible to everyone. Consider a "pass the device" screen between turns. A bot's hand is never shown; with one person at the table, that person's hand stays on show through the bots' turns.
- **Cards at the table:** each player's cards lie face down in a fan under their hand at the seat, so anyone can count them. A Shade theft is played out over the table: a person who robs draws a card from the victim's face-down fan, held out by the victim's hand. The engine has already drawn at random, and since the backs are alike and the fan has no order, the card picked simply shows that draw. When a bot robs a person (by the Shade or with Hexbinding Ink), the person's fan rises at the foot of the screen, face up if theirs is the hand on show, and the bot's hand reaches in and takes the card. Bots wait while a theft plays out.
- **Computer opponents:** any coven can be played by an Easy, a Medium or a Hard bot, chosen on the setup screen ("played by a person", "or a bot: easy, medium, hard"). Medium and Hard make offers of their own, to people and to each other; Easy only answers. Hard is only a little stronger than Medium so far. BOT_DESIGN.md has the design and the measurements.
- **Refusing an offer:** a refusal can say that the player holds none of the cards asked for. The table shows that as "has none to give", apart from "declined". A bot always says which it is. When a bot asks a person for cards they do not hold, the screen gives that answer for them and shows no note. A person asked by another person declines as before, and gives no reason.
- **Game record:** every move is recorded beside the saved game. When the game ends, the final tally offers "Save the game record": a JSON file with each move, what it did to each player's cards, and the totals by kind of move. BOT_DESIGN.md says how to read it.
- **Before rolling:** only the Banishing Charm may be cast (`devCardsBeforeRoll`).
- **Later:** online play, a 5–6 player board.
