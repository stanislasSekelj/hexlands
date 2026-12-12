# Hexlands: Computer Opponents

Research notes and a proposal for bots at three difficulties. Built so far: the engine prep, the arena that measures bots (`npm run eval`), and the bot brain with its three levels, Easy, Medium and Hard (`src/bots/`). Each can be chosen for any coven on the setup screen and plays its turns at the table. Medium and Hard bargain with the other players: they make offers, and judge every offer by the turn it makes possible. Easy and Medium meet their targets. Hard meets one of its two: it wins four games in five against three Easy bots, and it still beats Medium by a few points, not by twenty. The sources and the engine numbers were re-checked on 11 December 2026; the last section says how.

## Recommendation in short

- **One bot brain with three presets,** not three separate bots. Each preset sets the same knobs:
  - how far ahead the bot looks;
  - how much of the position it understands;
  - how much noise goes into its choices.
  
  Strength then rises smoothly from Easy to Hard and can be measured and tuned.
- **No cheating at any level.** No extra cards, no seeing future dice or the scroll deck, and no reading hidden cards the human can't see. Hard is hard because it plays better.
- **The core of every level is an evaluation,** a score for how good a position is for a player. Catanatron, an open-source Catan AI with a published strength ladder, gets its strongest bot from a hand-weighted evaluation with a two-action search on top. Its light Monte Carlo bots lost to that badly. Monte Carlo search does get strong with thousands of playouts per move, which is too slow for a turn in the browser.
- **Hard** was to plan its whole turn and average over the next roll, including what a 7 would cost it. That was built and measured, and it won nothing over Medium's planning. Hard as built is Medium's planning with one weight set in the arena: it spends its cards sooner and buys more scrolls.
  - It wins 29% of its games against three Medium bots, where the target was 45%, and 79% against three Easy bots, where the target was 75%. The second figure was 62% before the bots could bargain. "Hard, measured" says what was tried and what is left to try.
- **Medium and Hard bargain.** A bot that makes offers wins 33% of its games against three that only answer them. "Bargains" says how it is done, and "Bargains, measured" what it is worth.
- **The difficulty gap is proven by a headless bot-vs-bot tournament** before shipping, with target win rates for each level.

## What the research says

| Source | Finding | What it means for us |
|---|---|---|
| Catanatron, an open-source Catan simulator and AI (docs, "Making Catanatron Stronger") | Strength ladder in 1v1 games: alpha-beta two actions deep on a hand-weighted value function beat the plain value-function bot 80%. The value-function bot beat greedy random playouts (n = 25) 90%. Those playouts beat MCTS with 100 simulations 100%. Each figure comes from 25 games, so 80% could be anywhere from about 60% to 90%. The page is undated. | A good evaluation plus a shallow search is the best return, and light Monte Carlo search is weak. The evidence is thin and from 2-player games, so the arena has to confirm it for 4 players. |
| Catanatron `value.py` | The evaluation is a weighted sum: points, production, rivals' production, tiles touched, production reachable by 1 road, buildable corners, road length, how close the hand is to a city or settlement, hand size, discard risk, dev cards, army. Points outweigh everything ("winning is best at all costs"). The weights sit orders of magnitude apart (points 3e14, production 1e8, reach 1e4), so they act as a strict priority order. | A ready template for our features (below). A score on that kind of scale can't be fed to a softmax as it is (see the note under the presets). |
| Catanatron `minimax.py` | Dice and card draws are averaged over their probabilities, not sampled. Depth counts single actions, not turns, and the default is 2. More than 3 levels deep "seems to take much longer". | Average over the 11 dice sums instead of rolling. Our whole-turn search looks further than Catanatron's best bot does, so the arena should check that the extra depth pays. |
| Szita, Chaslot & Spronck, *MCTS in Settlers of Catan* (ACG 2009) | In a simplified game (no hidden information, and the agent never trades with players), MCTS with 1,000 playouts per move was level with the JSettlers robot: it won 27% of 4-player games against three of them. With 10,000 playouts it won 49%. Seeding the tree with "virtual wins" for building moves helped considerably. Biasing the playouts toward building made play significantly worse. An expert human still beat it with confidence. | MCTS works, but only with thousands of playouts per move. Our engine would play about 900 random games a second after the copy fix below, so that is seconds per move. A possible later step, not the base. |
| JSettlers, as described in Carleton's "Evolvers of Catan" report (2021) | The classic Catan robot scores each choice by its estimated number of turns to win. The student team replaced that estimate with a formula evolved by genetic programming. Their best formula won a little over 25% of 4-player games against the stock "smart" robots, which is level, and did poorly against the "fast" ones. | "Turns to win" is natural to compare with the fog clock. The report is not evidence that an evolved evaluation beats a hand-built one. |
| Wu et al., *On Strength Adjustment for MCTS-Based Programs* (AAAI 2019) | Weaken an MCTS program by picking moves with a softmax over their simulation counts, after dropping any move with less than a tenth of the best move's count. Tested on Go. | Easy picks among decent moves, never absurd ones. It loses by being shortsighted, not by being random. Our bots have no simulation counts, so the softmax runs on evaluation scores. That is our adaptation, not something the paper tested. |
| McIlroy-Young et al. 2020, the Maia chess paper | Chess engines weakened by a depth limit do not play like people of the same strength. | Depth alone is a poor difficulty dial. The levels differ in what they understand as well as how deep they look. |
| Jacob et al. 2022, *KL-Regularized Search* | Search that is kept close to a policy learned from human games predicts human moves better, and plays stronger, than that policy alone (chess, Go, Diplomacy). | Background for a later "plays like a person" mode. It needs recorded human games, which we don't have. |
| Cowling, Powley & Whitehouse 2012, *Information Set MCTS* | For hidden information, either search sampled complete states (determinization) or search over information sets. Determinization has known flaws (strategy fusion, non-locality). | What a bot can't see is small: rivals' scroll types, the deck order and, if hands are hidden, the cards the ledger doesn't name (thefts between rivals, discards). Light determinization is enough for a shallow search. |
| Gendre & Kaneko 2020, *Playing Catan with Cross-dimensional Neural Network* | A reinforcement-learning agent beat JSettlers for the first time: 56.5% of 2-player games without trading, after about five weeks of training on a 32-core machine with two GPUs. | Learning works for Catan, at a cost far out of proportion to this project. Our rules differ, so nothing pre-trained applies. |

### How far the evidence goes

- **Supported:**
  - an evaluation with a shallow search beats light Monte Carlo search (Catanatron, small 1v1 samples);
  - MCTS becomes strong only at thousands of playouts per move (Szita et al.);
  - a softmax with a cut-off weakens a bot without making it absurd (Wu et al., in Go, on simulation counts);
  - a depth limit alone doesn't make play human-like (Maia, in chess).
- **Borrowed practice, not a tested result:** averaging over the dice instead of sampling them. Catanatron does it; no source here compares the two.
- **Not supported by any source here:**
  - that self-play tuning improves on hand-set weights. Catanatron suggests it and reports no result; the Carleton team's evolved formula only drew level;
  - that a whole-turn search beats a two-action search;
  - the win-rate targets below.
  
  These are bets for the arena to settle, and the plan keeps a fallback for each.

## What the engine already gives us

A pure reducer (`applyAction`), legal-move queries that the UI also uses, a seeded RNG in the state and JSON-only state. That is close to ideal: a bot can try a move on a copy, score it and throw it away.

Five things needed work first. All five are done (see the build order); the numbers below are what the work was decided on.

1. **Speed.** Measured by `npm run bench` on 40 seeded four-player games per policy, before the change. The absolute numbers depend on the machine; the ratios are what matter:

   | Measure | Result |
   |---|---|
   | `applyAction` mid-game | about **500 µs** per action |
   | `structuredClone` of the full state | about 500 µs, so the copy is nearly all of it |
   | `structuredClone` without the board and the log | about 45 µs |
   | A hand-written copy that shares the board | **about 1 µs or less**, with or without the log |
   | `applyAction` using that hand-written copy | about **3–6 µs** per action |

   `structuredClone` itself is the cost, far more than the amount of data. The board never changes after generation, so a hand-written copy can share it and make new arrays and objects only for what the reducer edits: buildings, roads, players, the bank, the deck and the few pending lists. With that copy in place of `structuredClone`, the same seeded games reach identical final states and each action costs roughly **100 times less**.

   The reducer now uses that copy (`copyState` in `src/engine/copy.ts`). `npm run eval` printed the same report, digit for digit, before and after the switch.

   The log can stay. Its events are never edited, so copying the array of up to 300 of them adds a fraction of a microsecond. No separate simulation mode is needed.

   The risk of a hand-written copy is a field added to `GameState` later and forgotten: it would be shared between states and silently edited. A test that plays seeded games with every earlier state deep-frozen catches that (`src/engine/prep.test.ts`), and the benchmark runs the same check.

2. **Peeking.** The RNG state and the scroll deck's order sit inside `GameState`. A bot that simulates "roll the dice" on the real state gets the *actual* next roll; buying a scroll shows the actual next card. Every simulation must start from a *determinized* copy:
   - a fresh random seed;
   - the scroll deck reshuffled;
   - rivals' unplayed scrolls redealt from the cards not yet seen, since a Relic stays hidden;
   - if hands are hidden (see Fairness), any rival cards the bot can't account for redealt as well.

   The event log is a second leak. A `steal` event records which card was taken, while the ledger on screen only says that a card was stolen. Bots must not read that field.

3. **Decisions outside your turn.** Discards and trade responses can belong to someone other than `currentPlayer`. So can Overgrowth claims, but only when the rules give the Overgrowth pact `overgrowth: 'any'`. The bot driver has to ask "who must act now?":
   - players in `pendingDiscards`;
   - players in `pendingOvergrowth`;
   - players with a pending response to an open trade;
   - otherwise, the current player.

4. **No move list.** There was no `legalActions(state, player)`. It is now assembled from the existing queries, and a test checks it against the rules: every listed move must be accepted, and no move outside the list may be. Offers to other players are kept out of the list and handled on their own, because their number is unbounded.

5. **Choosing a roll.** Averaging over the 11 dice sums needs a way to apply a chosen roll. There was only `resolveRoll`, a test hook that edits the state it is given and skips the Omen choice. `applyChosenRoll` is the proper one.

One more finding, from 2,000 seeded four-player games per policy:

| Players | Games ended by the fog | Average length |
|---|---|---|
| Four that pick uniformly among their legal moves | 99.8% | 73 turns |
| Four that build the best thing they can afford, with no plan | 63% | 65 turns |

Random players almost never reach 10 points; the winner averages 4. A builder with no plan at all ends over a third of its games on points, and its winner averages 7.9. It opens on the corners with the best numbers, then each turn builds an Academy if it can, else a Tower, else a Ley Line when it has nowhere to put a Tower, else buys a scroll, trading with the bank toward the next build. So the fog decides most games between crude players, and how often a bot finishes on points is a fair measure of its play. Easy should do better than that builder, and the arena reports the share of fog endings so this can be checked instead of assumed.

## The bot brain

### What is built

The brain is three files in `src/bots/`:

| File | What it holds |
|---|---|
| `evaluate.ts` | The evaluation: one function that scores a position for a player, in points |
| `brain.ts` | `chooseAction(state, player, preset, random)`: the move a bot makes, chosen one at a time or as the first move of a planned turn |
| `presets.ts` | The levels: the evaluation's weights and the settings of the choice |

A bot is a function from a position to a move and keeps nothing between moves. Easy chooses one move at a time:

1. Ask the engine for the legal moves. If there is only one, play it.
2. Deal the hidden cards again (`determinize`), so nothing below can read a rival's hand or the next scroll.
3. Score each move by the position the engine's reducer says it leads to. A move that opens a choice of its own (where the Shade goes, whom to rob, where a free Ley Line goes) is scored with its best follow-up.
4. Score a bank trade by the best purchase it leads to that the hand could not make before. Easy looks one trade ahead; the setting allows more.
5. Score rolling and ending the turn as standing still, so a move has to improve the position to be made.
6. Take the best move or, with choice noise, one of the moves within a margin of the best.

Medium does the same at every step but one. In its action step it plans the whole turn first:

1. Try the turn's moves in every order, depth first and the best-looking move first, up to six moves deep. A position reached twice is scored once.
2. A move is one action carried through the choices it opens, such as where the Shade goes and whom to rob. Each of those is settled by the score.
3. Bank trades enter only as chains that end in a purchase the hand could not make before, and only as the shortest chain to each purchase. Medium chains two trades.
4. Chance ends a plan.
   - Buying a scroll is worth the average over the scrolls the bot could draw, each weighted by its share of the scrolls the bot has not seen (`scrollDraws` in `src/engine/hidden.ts`).
   - Boiling a card (Alchemist's Empty Pocket) is worth the average over what the card can become, each outcome weighted by its chance, with the card boiling away among them (`boilOutcomes` in `src/engine/queries.ts`, `weighed` in `src/bots/brain.ts`).
   - A theft is scored on one deal of the hidden cards.
5. Every plan is scored after its turn has ended. Raven's Gall lasts one turn, so it is worth only what was built with it. In the last round under the fog, a plan is worth who wins. A choice the engine asks for as the turn ends (the card an empty hand brings, under Alchemist's Empty Pocket) is made inside that scoring, so a plan that empties the hand is credited with the best card it could take.
6. Stop after scoring 200 positions, and play the first move of the best plan found. A plan has to beat ending the turn at once.

The bot plans again before every move. So once a scroll is drawn or a card stolen, the rest of the turn is planned around the real one.

Three choices have a small routine of their own:

- **A discard** goes card by card, each time the card the position misses least.
- **An Omen reroll** is worth the average over the 11 sums. It is taken when that beats the roll on the table by more than a saved Omen is worth.
- **An offer from another player** is taken when the bot is better off with the trade than without, by more than its `tradeMargin`. "Bargains" below says how that is judged, and how a bot makes offers of its own. The cards on offer stay with the player who offers them when the hidden cards are dealt again, since the whole table knows that player holds them.

Hard uses Medium's search unchanged. It differs in two places:

- **One weight.** The hand's closeness to a purchase counts 0.35 where Medium counts 0.5. Cards held toward a build are worth less to it, so it spends sooner, and what it spends on is mostly scrolls. Holding the price of a scroll and two cards short of an Academy, Medium keeps the cards and Hard buys the scroll.
- **Bargains.** It takes no offer from a player within two points of winning and seals none with one (`tradeGuard`), counting only the points on the table. And where Medium makes one offer in a turn, Hard follows a refusal with a second.

From the plan below, the evaluation has points, production with resource weights, variety, harbors, expansion, the hand's distance to each purchase, the discard risk, awards, held scrolls and potions, rivals weighted toward the leader, and the fog. Medium adds the whole-turn search. Three more things were planned for Hard, built, measured and taken out again because they won nothing: the look past the turn, the plan of the turn after, and an opening tried with the rest of the setup played out. "How Hard's numbers were set" has the figures.

### Bargains

Medium and Hard trade with the other players, people and bots alike. Easy answers offers and makes none.

**What a trade is worth.** A bot that plans judges a trade by the turn it makes possible: it plans its best turn with the cards the trade would leave it, plans its best turn with the cards it has, and takes the difference (`turnWorth` in `brain.ts`). The plan is the turn search above, on a budget of 60 positions.

- A card that completes a purchase is then worth the purchase. By the score of the hand alone it was worth almost nothing: a swap that completed the price of a scroll rated 0.01.
- When the offer comes on another player's turn, the bot plans the turn it would have with those cards if it were to move now.
- Easy does not plan, so it scores the position as it stands, with and without the trade.

**Answering.** A bot answers an offer in this order:

1. If it does not hold the cards asked for, it refuses and says so. The engine records that answer as `unable`, apart from `declined`, and accepts it only from a player who truly lacks the cards. The table shows it as "has none to give".
2. Hard refuses a player within two points of winning.
3. Otherwise it accepts when the trade is worth more than `tradeMargin`: anything at all for Easy, 0.1 of a point for Medium, 0.07 for Hard.

**Offering.** A bot thinks of an offer at the point where it would otherwise end its turn or pay the bank. Whatever it can build from its own hand it builds first.

1. It looks for a card that opens something: one more of it would allow a kind of move the hand does not allow now (a build, a scroll, a potion), and would make its turn better by more than `offerMargin`, 0.05 of a point. It cannot see who holds that card, so it asks the table, as a person does.
2. It offers one card for it: the card whose loss leaves it the best turn.
3. The others answer. With several takers it seals with the one the cards help least: fewest points on the table, then fewest cards. Hard seals with nobody within two points of winning.
4. If nobody takes it, Medium withdraws the offer and plays on. Hard makes one more:
   - two cards for the same one, if a player who holds it said no;
   - or one card for another card it could use, if nobody holds the first.
5. A sealed trade may be followed by another offer in the same turn. An offer nobody took is never made again: the engine counts the turn's untaken offers (`offersUntaken`), and a bot opens no new line of bargaining once that count is above zero.
6. It makes no offer when no other player holds a card.

A bank trade is still planned inside the turn search. The offer comes first because a card from a player costs one card and the bank asks three or four.

### At the table

Each player carries a `controller`: `'person'`, or a bot level (`'easy'`, `'medium'` or `'hard'`). It is stored on the player, not in the rules config, and the reducer never reads it. A save from before bots loads with a person in every seat.

- **Setup screen.** Under each chosen coven's name there are two lines: "played by a person", then "or a bot: easy, medium, hard". The choice is remembered per coven. Every seat may be a bot, which makes a game to watch.
- **The driver.** `GameScreen` holds one effect. When the game waits for a bot (`botToAct` in `src/ui/seats.ts`) and no dice are falling, it waits a moment, asks `chooseAction` for a move, and sends it through the same `dispatch` a person's click uses. So the dice fall, the sounds play and the game saves exactly as for a person.
  - A bot never waits for a person: when both owe a discard, or both have an offer to answer, the bot goes first.
  - The pause is 0.65 to 1.15 seconds per move. The hourglass in the ledger's corner ("Fast bots") cuts it to 0.14 seconds, and is remembered.
  - Every level thinks on the page's main thread. Over three whole games played in the browser, a Medium bot took under 1 ms for an average decision and 8 ms for its slowest; a Hard bot about 1 ms and 15 ms. That was before they bargained. Weighing an offer costs more: in the arena a Hard bot now takes 1.3 ms for an average decision and 92 ms for its slowest, still far under the pause.
- **What the ledger shows.** On a bot's turn the roll button, the price list and "End turn" are gone, the board has no targets, and the hint reads "<name> is thinking…". The scoresheet marks each bot's row.
- **Hands.** A bot's cards, scrolls and Relics are never shown, and on its turn the turn head counts only its points on the table. If exactly one person plays, the "holds" section shows that person's cards all game long. With several people it shows the current person's cards, as before, and nobody's during a bot's turn.
- **Trades.** A person's offer goes to bots too. A bot answers by itself, at once and without the usual pause; the person then seals the deal with whoever accepted. A bot that lacks the cards shows as "has none to give", in plain ink beside the red "declined".
  - A bot's offer comes to a person as the same note a person's offer does, "A bargain is offered", with Accept and Decline. The ledger writes each offer out: "Jory offers 1 Wandwood for 1 Feathers."
  - If the person does not hold the cards a bot asks for, the screen answers "has none" for them and shows no note. A bot may offer every turn, and a note with nothing to decide would only be in the way. Only the bot reads that answer: no screen shows the answers to a bot's offer.

### The record of a game

To see afterwards how a bot came by its cards, every move at the table is recorded (`src/ui/record.ts`). When the game ends, the final tally has "Save the game record", which saves `hexlands-game-<seed>.json`.

| In the file | What it holds |
|---|---|
| `players` | Who sat where, who played each seat, the points, and each hand when recording began and at the end |
| `cardsByMove` | For each player and each kind of move, the cards gained and lost over the game. `by` says whether the player made those moves or a rival did |
| `moves` | One line per move: who made it, the `action` sent to the engine, the ledger's `text`, the change to each player's `cards`, and the `hands` of those players afterwards |
| `rules` | The rules config the game was played under |

- **Reading it.** To find where a player's Mana Crystals came from, read their `cardsByMove` lines, then search `moves` for their name and `crystals`. A roll's cards are under `rollDice`, a stolen card under `moveShade` or `steal`, and so on.
- **Two things to know.** The Hollow Stars' own rolls pay out under `resolveOmen`, the move that settles the Omen, while they have an Omen left. And the file names each stolen card, which the ledger does not, so it is offered only once the game is over.
- **Nothing in it is specific to a rule.** A move's effects are read off the positions before and after it, and the totals are grouped by the move's own type. A new kind of move appears by itself.
- **Where it is kept.** Beside the saved game, in the browser's storage, so it survives a reload. A game saved before records existed gets a record from the turn it is continued in, and its file says `"complete": false`.
- A complete file is enough to play the game again: send each move's `action`, in order, to a new game with the same seed, players and rules.

### The evaluation: what a position is worth

A weighted sum. The weights are set by hand first; self-play tuning is tried afterwards (see Proving the scaling).

| Feature | Notes for Hexlands |
|---|---|
| Points | Towers, Academies, awards, own Relics. Dominant weight. |
| Production | Expected cards per roll. The odds of a number out of 36 are its "dots": 2 and 12 have 1, 3 and 11 have 2, 4 and 10 have 3, 5 and 9 have 4, 6 and 8 have 5. Academies count double, and the Shade's tile counts zero. |
| Resource weighting | Runestone and Crystals come from only 3 tiles each, so they are worth more. An Academy (2 Herbs + 3 Crystals) and a Tower (four different cards) want different mixes. |
| Variety | A bonus for producing all five. |
| Harbors | A 2:1 harbor counts only if you produce that resource. Any 3:1 harbor is worthless to the Drowned Choir. |
| Expansion | Free corners reachable with 0, 1 or 2 Ley Lines, weighted by how good the best one is. Towers left in supply (5). |
| Hand | How close the hand is to the next build. A penalty above 7 cards, scaled by the chance of a 7 before your next turn. Exposure to theft. |
| Awards | Progress toward the Great Ley Line and Archmage, and how much the bot is threatened there. |
| Held items | Scrolls in hand. Potions, worth what they would do in the current position. For a player whose first potion will close the scrolls (Stillroom), the scrolls still open count for something until then (`scrollsOpen`). |
| Rivals | Subtract the strongest rival's value, and weigh each rival's production by how far ahead of the table they are. More of either was tried for Hard and won nothing. |
| Pacts | Nothing names a pact. Production, the worth of a corner and the gain from an Academy are counted per player from `cardsPaid()`, so Crooked Bones and Spire change them; the Shade's tile counts for a player it does not block (Kinship); costs, the discard limit and award points come from the engine's answers for that player. A resource no trade can bring (Blight's Herbs) weighs more in production, and costs dearly when the player produces none. Points that only the fog brings a player (Fogsworn) count by how likely the fog is to end the game, and a lead is measured against each player's own target. |
| Fog | As the fog track fills, shift weight from long-term production to points now. Once the fog has closed, count only points, with Academies as the tiebreak. |

### Decisions specific to Hexlands

- **Opening placement** is widely held to matter more than any other single choice in Catan.
  - Score each corner on production, resource weight, variety, recipe coverage, harbor fit and coven fit.
  - The second Tower should complete the first and pays out its starting cards.
  - The setup road points toward the best next spot.
  - Predicting what rivals will take next in the snake order (the last player places twice in a row) was tried for Hard and won nothing.
- **Moving the Shade:** block the tile that costs rivals the most, weighted toward the leader, and never your own tile unless forced.
  - Steal from the player whose card helps you most; the Ashen Circle picks two.
  - A Banishing Charm before rolling is right when the Shade sits on your best tile.
- **Discards:** keep the subset of cards that scores best. There are few enough to try them all: at most 330 ways to discard 7 from a hand of 15.
- **Scrolls:**
  - Buying one competes with Academies for Herbs and Crystals.
  - Conjuration takes the two cards that finish a build.
  - Siphon takes the resource that yields the most of what the bot needs.
  - Ley Weaving reaches a new spot or the Great Ley Line.
  - Banishing Charms race for Archmage.
- **Potions** (face up, so their threats are visible):
  - Grave Salt frees your own tile or blocks the leader.
  - Ashwater Ward is drunk at the end of the turn when the hand is worth protecting and rivals hold scrolls or a Hexbinding Ink.
  - Raven's Gall is drunk when 2:1 trades finish a build this turn.
  - Hexbinding Ink takes the card that completes a build, preferably from the leader.
- **Coven powers:**
  - Omen (Hollow Stars): compare the value of the current roll with the average over all 36 rerolls, minus what keeping the Omen is worth.
  - Overgrowth (Thorn Covenant): claim the resource that scores best. It pays only when the Thorn player's own roll gives them nothing, about 6 cards a game for the no-plan builder, so it should not bend where they settle. Touching one tile of each resource keeps every claim open.
  - Pyre (Ashen Circle) makes scrolls and Archmage worth more.
  - Undertow (Drowned Choir) makes raw volume worth more than variety.
- **Trades with people:**
  - Accept when the bot's score rises by more than a margin and the trade doesn't hand the leader the game.
  - Bots propose at most one or two simple offers per turn, aimed at their next build, never a stream of them.
  - Among several takers, deal with the least threatening one.
- **Winning:** if the bot can reach the target this turn, it does. The whole-turn search also finds wins that need a bank trade first.

### Turn planning

A Hexlands turn is several actions: trade, build, brew, drink, cast. Picking the best single action at a time misses plans like "trade 4:1, then build". So:

- **Turn search:** from the start of the action phase, try sequences of the bot's own actions within the turn. Merge identical outcomes, score each end-of-turn state, and play the best sequence.
  - Re-plan after anything random, such as a scroll draw or a theft.
  - Cap the number of end states at a few hundred and keep the best found. A rich hand late in the game can branch into thousands of plans.
- **Look past the turn (planned for Hard):** for each candidate end-of-turn state, average over the 11 possible sums of the next roll. A 7 includes discards and the next rival's likely Shade move.
  - This prices the risk of holding 9 cards, or of leaving the Shade where it hurts.
  - Built, measured and dropped: it won nothing. See the end of this section.

**As built for Medium.** The search goes depth first under a budget of positions scored, in place of a cap on end states, and the bot plans again before every move, not only after something random. `npm run bench` measures it on four Medium bots over 40 seeded games:

| Planning a turn | Measured |
|---|---|
| Plans made per game, all four bots | 119 |
| Positions scored per plan | 79 on average; half the plans score 34 or fewer |
| Plans the budget of 200 cuts short | 25% |
| Time per plan | 1.6 ms on average, 20 ms for the slowest |

- The budget is checked between moves, so a plan can run a little over it. The largest scored 228 positions.
- A larger budget won nothing that could be measured. See "How Medium's numbers were set".

**Looking past the turn, as tried for Hard.** The search kept every ending it found, then judged the best of them a second time: the turn ended, a round of dice played out for every player (each roll's discards, the roller's likely Shade move and theft included, rivals building nothing), and the position scored where the bot was next free to act, on average over a sample of rounds. A second version planned the bot's next turn from each of those positions on a small budget, in place of scoring them as they stood. Each is one bot against three Medium bots:

| The bot | Wins against three Medium | Time per decision |
|---|---|---|
| Medium's search alone | 24.6% (1,000 games) | 2.0 ms |
| Looking past the turn: the best 6 endings over 18 rounds of dice | 25.5% (3,000 games) | 7.2 ms |
| The same over 36 rounds, or with the best 12 endings | 26.3%, 26.2% (2,000 games each) | 10.5 ms, 8.9 ms |
| Hard's weights, Medium's search alone | 29.1% (1,000 games) | 23.5 ms |
| Hard's weights, and the turn after planned on 40 positions from each of 10 rounds | 29.2% (1,000 games, the same boards) | 186 ms |

- The two halves of the table were timed on different days of load, so compare the times within a half only. In the second half the machine ran twenty games at once.
- Neither version won anything that 1,000 to 3,000 games can show, at 3.5 and 8 times the thinking time. The second would also have needed a Web Worker: its slowest decisions took over a second.
- It did what it was built to do. The bot that looked past its turn lost 2.2 cards a game to Wild Surge discards, where the same bot without the look lost 3.8, and it drank the Ashwater Ward in one game in three, where the others drink it in one game in fifty. That did not turn into wins.
- So Hard plans one turn, as Medium does, and runs on the main thread.

## Difficulty presets

| Knob | Easy | Medium | Hard |
|---|---|---|---|
| Opening placement | Scored like any other move: the numbers and what they yield. Blind to harbors and variety, so it chases high numbers like a beginner | Scored like any other move, by everything Medium sees: variety, harbors and room to grow as well | As Medium. Trying the best corners with the rest of the setup played out won nothing and was dropped |
| Planning | One action at a time; a bank trade is judged by the purchase it leads to | Whole-turn search, up to six moves deep, with bank trades chained two deep | Medium's search, unchanged |
| Choice noise | Softmax over move scores, limited to moves within a set margin of the best | None: always the best move it finds | None, as Medium |
| What it understands | Points, production, its hand, its rivals, and half of what room to grow is worth | Plus harbors, variety, awards, and more than the full weight on room to grow | What Medium sees; cards held toward a build count 0.35 in place of 0.5, so it spends sooner and buys more scrolls |
| The Shade | Goes where rivals lose the most production, the leader's counting for more, and robs whoever holds the most useful card | The same, with no noise | As Medium |
| Trading with you | Generous: accepts anything that helps the position as it stands | Accepts a trade that makes its turn better by more than a tenth of a point | As ready as Medium (its threshold is 0.07, since its score rates a hand lower); takes none from a player within two points of winning |
| Proposing trades | Never | One card for the card that opens a purchase. One refusal ends it for the turn | The same, and after a refusal a second offer: two cards for the same one, or one card for another |
| Scrolls and potions | Each is scored like any other move, one at a time; it sees no worth in the Ward and drinks one only when its noise picks it | Scored inside the turn search; a scroll purchase by the average draw | As Medium |
| Coven power | Scored like any other move; an Omen reroll against the average roll, with a fifth of a point kept back for a saved Omen | The same, inside the turn search; it keeps almost nothing back for a saved Omen | As Medium |
| Discards | Card by card, the one it misses least | The same, by everything Medium sees | As Medium |

**Choice noise needs a scale.** A weighted sum has no natural unit and can be negative, so a cut-off such as "within 70% of the best" means nothing until the scores are put on one. The noise works on each move's gap to the best move, measured in points: the gap divided by the weight of one point. Easy's margin and temperature were tuned in the arena until it hit its targets. Medium ended with no noise at all: "How Medium's numbers were set" shows what noise costs a bot that plans.

All levels share the same thinking delay, about 0.6–1.2 s per visible action, so people can follow them. The lit hand drums its fingers while a bot thinks. A "fast bots" switch can skip the delay.

## When a rule changes

The rules are still moving, so the bot is built to hold no copy of them. It gets everything from the engine:

| What the bot needs | Where it comes from |
|---|---|
| Which moves it may make | `legalActions()`, the engine's own list |
| What a move leads to | The engine's reducer, run on a copy of the game in which the hidden cards are dealt again |
| What things cost, and what a trade costs | `costOf()` and `tradeRatio()`, which answer for one player, read each time a position is scored |
| What a pact changes for the player who holds it | The engine's questions about one player: `costOf`, `tradeRatio`, `cardsPaid`, `shadeBlocks`, `discardLimit`, `awardPoints`, `mayTradeFor`, `mayBargain` |
| When the game ends | The points to win and the fog track, read from the rules config |

What is written in the bot is taste, not rules: how much a dot of production, a card in hand or a rival's lead should count (`src/bots/presets.ts`). So a rule change reaches the bot in one of four ways:

| The change | Example | Work on the bot |
|---|---|---|
| A number in the rules config | Undertow at 2:1 instead of 3:1; a Tower that costs less; 12 points to win | None. The next game is played by the new number. |
| A new pact made of rules the engine already has | Blight: Mana Crystals at 2:1 with the bank, and no trade for Herbs | None. A pact is a line of `pacts` in the rules config and a sentence in `src/content.ts`. |
| A pact with a kind of rule the engine lacks | A pact that changes what a scroll does | One field in `PactRules`, read where the engine applies it. The bot follows through the reducer; the evaluation needs a line only if the pact changes what a position is worth before any move is made. |
| When, or for whom, a power applies | Overgrowth narrowed to the Thorn player's own roll | None. The change is made in the engine, and the bot's moves and their outcomes come from there. |
| A new kind of move | A fifth potion; a power with a choice to make | One entry in `legalActions()`, which the engine's tests check against the rules. The bot then tries the move like any other, and takes it when the position it leads to scores better. |
| A new kind of thing to own, whose worth shows in none of points, production, cards, scrolls or potions | A token that pays out later | One more line in the evaluation, with a weight. |

Two honest limits:

- **The shape of a turn is written into the bot.** It treats rolling and ending the turn as standing still, looks for bank trades that lead to a purchase, plans a turn as its own moves up to the one that ends it, picks discards card by card, and weighs an Omen reroll against the average roll. None of that names a coven, a card or a price, but a change to how a turn runs (not to what a power does) would touch `src/bots/brain.ts`.
- **The weights were tuned under today's rules.** After a large change the bot still plays legally and sensibly, but it may no longer be at its best. `npm run eval -- easy --set <weight>=<value>` (or `medium`) tries a new value without editing anything, and the eval's profile says which powers the bot uses and which coven wins.

**Measured on Undertow.** Its ratio is one number in the rules config, `pacts.undertow.bankRatio` (it was `undertowRatio` when this was measured, in the game where each coven had its own power). Four Easy bots at a table, 2,000 games per ratio on the same boards, seats and coven deals, and not a line of the bot changed between the rows:

| Undertow | Drowned Choir wins | Its bank trades a game | Thorn | Ashen | Hollow |
|---|---|---|---|---|---|
| 4:1, the same as everyone | 16.8% | 5.4 at 3.3:1 | 40.2% | 23.5% | 19.5% |
| **3:1, the rule today** | 20.7% | 7.5 at 2.9:1 | 37.7% | 22.3% | 19.3% |
| 2:1 | 33.0% | 15.7 at 2.0:1 | 31.5% | 21.3% | 14.2% |

- Each win rate is within ±2.1 points.
- The bot follows the rule by itself. At 2:1 it trades twice as often and wins 33% of its games instead of 21%; at 4:1 it trades less and leans on harbors and Raven's Gall, which is why its average stays under 4:1.
- The no-plan builder reads the same change very differently: the Drowned Choir wins 20.7%, 34.3% and 70.2% of its games in the three rows (4,000 games each). It trades toward whatever it cannot afford, so a cheaper bank flatters it. A rule is best judged on the strongest bot there is.
- `npm run eval -- easy --rules covens,undertow-2,undertow-4` prints this table. A rule that is not yet a number in the config can be tried the same way, as a variant in `scripts/eval/variants.ts`.

`src/bots/bots.test.ts` holds both levels to this. Each plays whole games under 21 changed sets of rules (other costs, other ratios, no pacts, pacts dealt at random, no potions, no fog, an empty scroll deck, two players), and is checked to trade at a changed Undertow ratio and to build at a changed price. One test changes a potion's recipe and watches Medium brew it, drink it and build with it in the same turn.

## Proving the scaling

A headless arena, `npm run eval`, plays seeded games in Node. It exists, with the two baseline bots, Easy and Medium in it; a new bot joins by adding one line to `scripts/eval/bots.ts`. The bot's seat rotates and covens are dealt at random. Every matchup starts game by game from the same seeds, so a run repeats exactly and bots are compared on the same boards, seats and coven deals. It prints three things:

- **A ladder:** each bot in one seat against three of each other bot, with a 95% interval.
- **These targets,** each marked met, missed or waiting for its bot.
- **A profile of each bot,** from four of it at one table, ending in a short list of what goes well and badly:
  - how its games end, and where its points come from;
  - where its cards go: builds, bank-trade premium, discards, thefts, and what is left unspent;
  - turns that ended with an affordable build left unbuilt;
  - where it sends the Shade;
  - which scrolls, potions, trades and coven powers it uses;
  - its opening corners;
  - the main numbers again, split into the games it won and the games it lost;
  - time per decision.

`npm run eval -- <bot>` profiles one bot, and `--vs <bot>` seats it against three of another. `--rules <variant>` plays under a rule variant from `scripts/eval/variants.ts`, and `--rules standard,<variant>` compares variants in one table. `--set <name>=<value>` changes numbers in a bot's preset for that run only, which is how a weight is tried before it is kept.

Two options measure a pact. `--card <pact>` gives the pact to the profiled bot alone, in a seat that rotates, while the three other seats hold none: the holder's win rate against 25% is what the pact is worth by itself. `--pact <pact>:<rule>=<value>[,...]` replaces a pact's rules for the run (`--pact silence:bankRatio=3,noBargains=true`), so a boon or a price is tried before it is written into the rules config. With four of one bot at a table and pacts dealt, the profile ends in a table of win rate by pact held.

Proposed targets, where a random seat in a 4-player game wins 25%:

| Matchup (4 players) | Target |
|---|---|
| Easy vs 3 random-legal-move bots | Easy wins ≥ 85% |
| Easy vs 3 no-plan builders | Easy wins ≥ 40% (Easy isn't brainless) |
| Medium vs 3 Easy | Medium wins ≥ 55% (met: 60% before the bots bargained, 77% since) |
| Hard vs 3 Medium | Hard wins ≥ 45% (not met: 29%) |
| Hard vs 3 Easy | Hard wins ≥ 75% (met since the bots bargain: 79%; it was 62%) |

The no-plan builder from the benchmark above wins 86.2% of its games against three random bots (88.3% on the eval's own 1,000 boards). So the first row is nearly free and doesn't show that Easy plays with any sense; the second row does. With 1,000 games per matchup the margin of error is about ±3 points, enough to tell these gaps apart.

**Before and after bargaining.** Every table from here to "Bargains, measured" was measured before Medium and Hard could bargain, when no bot made an offer. They are kept as they were, because they show how each number was set. The three target matchups and the table of four Hard bots were played again afterwards; "Bargains, measured" and "What each coven power is worth" have those.

**What the builder's profile says Easy must do better.** Four no-plan builders at a table, 1,000 games:

| Where the builder loses ground | Measured |
|---|---|
| Too slow to win | 61% of games end by the fog, with the winner on 7.8 points |
| Bank trades | 30% of the cards it earns go as premium: 7.8 trades a game at 3.4:1 on average |
| Discards | 18% of its cards, 11.3 a game, lost to Wild Surges; it ends 11% of its turns holding more than 7 |
| Unspent cards | 5.8 left in hand when the game ends |
| The Shade | Its moves block 36% of the rival production the best tile offered, and 21% land on a tile with no rival |
| Never used | Potions, trades with players, Omen rerolls |

It does two things right: it never ends a turn with an affordable Academy or Tower unbuilt, and it opens on the best numbers. It spends 14% of its cards on Ley Lines, 7% on Towers and 17% on Academies, so close to half of what it earns is wasted on premium and discards. A bot that spends before a 7 takes the cards, trades less, and aims the Shade should beat it clearly, which is what the 40% target asks.

**Easy, measured.** 1,000 games per matchup, on the same boards as the builder's numbers:

| Matchup | Result | Target |
|---|---|---|
| Easy vs 3 random | 97.5% (96.3 to 98.3) | at least 85%: met |
| Easy vs 3 no-plan builders | 49.8% (46.7 to 52.9) | at least 40%: met |
| A no-plan builder vs 3 Easy | 10.7% (8.9 to 12.8) | |
| A random player vs 3 Easy | 0.1% | |

The builder's list again, beside four Easy bots at a table:

| | No-plan builder | Easy |
|---|---|---|
| Cards lost as bank-trade premium | 30%: 7.8 trades at 3.4:1 | 24%: 6.4 trades at 3.2:1 |
| Cards lost to Wild Surge discards | 18%, 11.3 a game | 9%, 5.1 a game |
| Turns ended holding more than 7 | 11% | 1% |
| Rival production its Shade blocks, against the best tile | 36% | 78% |
| Shade moves onto a tile with no rival | 21% | 1% |
| Potions and Omen rerolls | Never | 2.8 potions brewed a game; 1.5 rerolls a game as the Hollow Stars |
| Games ended by the fog | 61% | 67% |
| Winner's points | 7.8 | 7.7 |

- Easy wins by wasting less: half the discards, fewer bank trades, and a Shade that lands on the points leader in 84% of its moves.
- It is no quicker to 10 points. Two thirds of its games against itself end by the fog. Four bots that each aim the Shade at the leader may hold one another back; planning a whole turn, which is Medium's job, is the other likely gain.
- It still gives a quarter of its cards to the bank, and puts the Shade on its own tile in 4% of its moves, which is the price of its choice noise.
- It decides in about 0.15 ms on average. A full `npm run eval`, with Medium in it, takes about 17 minutes on one core.

**How Easy's numbers were set.** Each line is one bot in 600 games against three no-plan builders, so each win rate is within about ±4 points. `--set` changes a preset's numbers for one run, and twelve runs fit side by side on the development machine.

| The bot | Wins against three builders |
|---|---|
| The first weights, by guesswork, always taking its best move | 66% |
| A held scroll counted as 0.45 of a point instead of 0.3 | 53% |
| A held scroll counted as 0.15 | 70% |
| A card in hand counted as 0.06 of a point instead of 0.03 | 63% |
| The weights kept (`FULL` in `src/bots/presets.ts`), always taking its best move | 71% |
| The same, blind to harbors, variety, awards and room to grow | 57% |
| **Easy:** blind to harbors, variety and awards, half-sighted on room to grow, one bank trade at a time, and a little choice noise | 52% |
| Easy with twice the noise | 24% |

- What a held scroll and a held card are worth moved the result most. Set too high, the bot hoards them instead of building.
- Production, the rival terms, the trade depth and the award chase each moved it by less than the margin of error.
- Easy is weakened in two ways. Taking away what it sees costs about 14 points and leaves every move defensible. Its light noise costs about 5 more.
- Noise is a steep dial. Twice Easy's noise drops it to 24%, below level against the builders, and puts the Shade on the bot's own tile in 9% of its moves, against 4% for Easy and 2% with no noise. So the noise is kept light.
- Easy sits above its 40% target on purpose. Had Medium not reached 55% against three of it, Easy's noise could have risen a little; somewhere between its margin of 0.2 and twice that, 52% turns into 24%. Medium reached its target with Easy left as it is.

**Medium, measured.** 1,000 games per matchup, on the same boards as Easy's numbers:

| Matchup | Result | Target |
|---|---|---|
| Medium vs 3 Easy | 59.9% (56.8 to 62.9) | at least 55%: met |
| Medium vs 3 no-plan builders | 82.8% (80.3 to 85.0) | |
| Medium vs 3 random | 99.6% (99.0 to 99.8) | |
| Easy vs 3 Medium | 6.6% (5.3 to 8.3) | |
| A no-plan builder vs 3 Medium | 2.0% (1.3 to 3.1) | |

On two more sets of 1,000 boards Medium won 62.0% and 60.0% against three Easy bots. That is 60.6% over 3,000 games, within about ±2 points.

Four Easy bots at a table, beside four Medium bots:

| | Easy | Medium |
|---|---|---|
| Games ended by the fog | 67% | 55% |
| Winner's points | 7.7 | 8.4 |
| Built after setup, per bot | 2.8 Ley Lines, 1.1 Towers, 1.6 Academies | 4.1 Ley Lines, 1.5 Towers, 1.5 Academies |
| Cards lost as bank-trade premium | 24%: 6.4 trades at 3.2:1 | 17%: 4.9 trades at 3.0:1 |
| Cards lost to Wild Surge discards | 9%, 5.1 a game | 6%, 3.7 a game |
| Rival production its Shade blocks, against the best tile | 78% | 88% |
| Shade moves onto its own tile | 4% | 0% |
| Potions drunk a game | 2.5: Raven's Gall 0.9, Hexbinding Ink 0.7, the Ward 0.7, Grave Salt 0.3 | 2.6: Hexbinding Ink 1.0, Grave Salt 0.9, Raven's Gall 0.6, the Ward almost never |
| Omen rerolls a game, as the Hollow Stars | 1.5 | 2.0, both of its Omens |
| Time per decision | 0.14 ms on average, 18 ms at worst | 0.7 ms on average, 79 ms at worst |

- Planning makes Medium thriftier and quicker. From about the same cards it builds half again as many Ley Lines as Easy and a third more Towers, pays the bank nearly a third less premium, and loses a quarter fewer cards to Wild Surges.
- More of its games end on points, 45% against Easy's 33%. Over half still end by the fog, with the winner on 8.4.
- Against three Easy bots it wins with every coven, but far from evenly. Over the three sets of boards: the Thorn Covenant 75 to 80%, the Ashen Circle 61 to 64%, the Drowned Choir 50 to 55%, the Hollow Stars 48 to 52%.
- It ends 0.07 turns a game with a Tower it could afford left unbuilt, where Easy ends none. Whether it is saving the cards for something better or the budget cut the plan short was not looked into.
- It almost never drinks the Ward. The Ward has no weight at this level, and none at Hard: giving it one made Hard drink it in six games of ten and win no more.

**How Medium's numbers were set.** Each line is one bot in 1,000 games against three Easy bots, so each win rate is within about ±3 points. The first line had 600 games.

| The bot | Wins against three Easy |
|---|---|
| Sees the whole position and always takes its best move, one move at a time | 49% |
| The same, planning its whole turn on a budget of 400 positions | 57.2% |
| Planning, with a quarter of Easy's choice noise | 50.1% |
| Planning, with half of Easy's choice noise | 49.9% |
| A budget of 100 positions, or of 1,500 | 57.0%, 58.6% |
| Plans three moves deep in place of six | 58.5% |
| Bank trades chained one deep, or three, in place of two | 56.8%, 57.5% |
| The hand's closeness to a purchase counted at 0.7 in place of 0.5 | 51.5% |
| A saved Omen held to be worth 0.05 of a point in place of 0.2 | 59.5% |
| The award chase at 0.4 in place of 0.25 | 60.1% |
| Room to grow at 0.45 in place of 0.3 | 58.7% |
| Rivals' production at 0.3 in place of 0.55 | 58.9% |

One set of boards cannot tell most of these apart, so the candidates were played on three, 3,000 games each and within about ±2 points:

| The bot | Wins against three Easy |
|---|---|
| The first planning preset | 56.5% |
| With the Omen and the award chase changed | 59.0% |
| With room to grow and rivals' production changed as well, on a budget of 400 positions | 60.6% |
| **Medium:** the same on a budget of 200 positions | 60.6% |

- Planning is worth about 8 points against Easy. Sight and steadiness alone leave a bot at 49%.
- Choice noise takes all of that back. A quarter of Easy's noise puts a planning bot at 50%. The noisy bot brews a potion more a game and buys fewer scrolls; the rest of the cost does not show in its profile. So Medium has no noise.
- The size of the search hardly matters. A budget of 100 to 1,500 positions, three to six moves deep, and one to three chained trades all land within the margin of error. The budget was set at 200 for the browser's sake: the same 60.6% as at 400, at a third of the time per decision in those runs (0.8 ms on average against 2.6 ms).
- The Omen was the clearest single find. Holding a saved Omen to be worth a fifth of a point, Medium rerolled 0.4 times a game as the Hollow Stars and won 42% of its games with them. At a twentieth it uses both Omens and wins about half.
- The three weights are Medium's own. Each alone is inside the margin of error; together with the Omen they stand about 4 points above the first preset over 3,000 games, which is about three standard errors. `FULL`, which Easy's weights come from, is unchanged, so Easy's tables above still hold.
- Other weights were tried at one or two other values each and moved nothing beyond the margin: a held scroll, a held card, a card at risk, harbors, the Ward, and rivals' production counted higher.

**Hard, measured.** One Hard bot against three of a lower level:

| Matchup | Result | Target |
|---|---|---|
| Hard vs 3 Medium | 28.9% over 4,000 games (27.5 to 30.3) | at least 45%: missed |
| Hard vs 3 Easy | 61.9% over 3,000 games (60.2 to 63.7) | at least 75%: missed |
| Medium vs 3 Easy, for comparison | 60.6% over 3,000 games | |
| Hard vs 3 Medium, coven powers off | 26.5% over 2,000 games (24.6 to 28.4) | |
| Medium vs 3 Hard | 22.9% (20.4 to 25.6) | |
| Easy vs 3 Hard | 7.0% (5.6 to 8.7) | |
| Hard vs 3 no-plan builders | 82.6% (80.1 to 84.8) | |

- Against three Medium bots it won 29.8%, 30.7% and 26.1% on three sets of 1,000 boards, and 29.1% on ten more sets of 100. Against three Easy bots, 62.6%, 62.9% and 60.3%.
- Hard is a little stronger than Medium and no more. It wins 29 games in 100 against three Medium bots, where a fourth Medium would win 25, and a Medium among three Hard bots wins 23. Against three Easy bots or three builders it does about what Medium does.
- With coven powers off its edge over Medium shrinks to a point and a half, which 2,000 games cannot tell from none.
- Four Hard bots at a table play as four Medium bots do: 62 turns, 56% of games ended by the fog, 17% of the cards lost to the bank. The covens are further apart: the Thorn Covenant wins 45%, the Ashen Circle 23%, the Drowned Choir 17% and the Hollow Stars 15%. The last seat wins 27%.

What it does differently, on the same 1,000 boards and in the same seat among three Medium bots:

| | Medium in that seat | Hard |
|---|---|---|
| Wins | 24.6% | 29.8% |
| Points at the end | 6.14 | 6.38 |
| Scrolls bought, and cast | 2.2, 1.6 | 2.9, 2.0 |
| Points from Relics | 0.43 | 0.61 |
| Holds the Archmage at the end | 11% of games | 17% |
| Academies built | 1.5 | 1.3 |
| Cards lost to Wild Surge discards | 7% | 5% |
| Cards in hand when a turn ends | 3.3 | 3.0 |
| Cards lost as bank-trade premium | 17% | 17% |
| Wins as Thorn, Ashen, Drowned, Hollow | 39%, 27%, 18%, 14% | 48%, 27%, 25%, 20% |

**How Hard's numbers were set.** Three things were tried: looking further ahead, a better opening, and the weights. Only the weights won games. Each line is one bot against three Medium bots over 1,000 games on the same boards, within about ±3 points; Medium in that seat wins 24.6%.

| The bot | Wins against three Medium |
|---|---|
| Looks past its turn, then also plans the turn after | no gain: see "Turn planning" |
| Plans on a budget of 800 positions, eight moves deep | 25.6% |
| The hand's closeness to a purchase at 0.35 in place of 0.5; at 0.25 | 29.8%; 27.5% |
| Production at 0.05 or 0.035 in place of 0.075; at 0.11 | 27.1%, 27.1%; 21.4% |
| A held scroll at 0.3 or 0.45 in place of 0.15; at 0.05 | 27.6%, 26.3%; 21.0% |
| Rivals' production at 0.1 in place of 0.3 | 25.8% |
| The award chase at 0.65 in place of 0.4 | 26.7% |
| The production cap at 6 in place of 9 | 25.1% |
| A held card at 0 with a card at risk at 0.02; a held card at 0.06 | 24.3%; 23.3% |
| A held potion at 0; harbors at 0.5; room to grow at 0.7 | 24.0%; 24.0%; 23.8% |
| Variety at 0.22; a rival's held card at 0.08 | 23.4%; 22.6% |

The changes that helped were then played together, on three sets of boards (3,000 games, within about ±2 points):

| The bot | Wins against three Medium |
|---|---|
| **Hard:** the hand at 0.35 | 28.9% |
| The hand at 0.35 and production at 0.05 | 29.3% |
| The hand at 0.35 and a held scroll at 0.3 | 28.7% |
| All three, on one set of boards | 26.4% |
| The hand at 0.35 and a held potion at 0 | 28.6% |
| The same, and the Ward worth 0.03 a card held | 26.9% |

With the hand at 0.35, sixteen more changes were tried on one set of boards, where the hand at 0.35 alone wins 29.8%:

| On top of the hand at 0.35 | Wins against three Medium |
|---|---|
| Harbors at 2.5 | 30.9% |
| A budget of 600 positions, eight moves deep, three trades chained | 29.6% |
| The top rival's points at 0.6; the leader's focus at 0.5 | 29.6%; 29.5% |
| The award decay at 0.75; room to grow at 0.3; the production cap at 13 | 29.4%; 29.3%; 29.2% |
| The opening tried with the rest of the setup played out; the expansion decay at 0.75 | 29.0%; 29.0% |
| The hand decay at 0.5, or at 0.75 | 27.9%, 27.0% |
| The award chase at 0.65; rivals' production at 0.1 | 27.0%; 26.8% |
| A held potion at 0.12; a card at risk at 0.25; variety at 0 | 25.9%; 25.9%; 25.8% |

- The three changes that helped on their own all do one thing: the bot buys more scrolls. A lower weight on the hand makes cards kept for a build worth less, less production makes points worth more beside it, and a dearer scroll speaks for itself. Together they overshoot: the bot that had all three put 21% of its cards into scrolls and won less.
- After that one change the weights are flat. Nothing in the last table stands clear of the 29.8% it started from.
- Looking further ahead won nothing, at 3.5 to 8 times the thinking time, and nor did a larger search. The table under "Turn planning" has those runs.
- The opening search tried the bot's eight best corners with the rest of the setup played out, every player in turn taking the corner that scored best for them, and kept the corner whose finished setup scored best. It won as often as picking the corner as the board stands.
- Hard brews about 0.2 potions a game that it never drinks. With a held potion worth nothing it brews only what it drinks and wins as often, so the weight was left alone. Giving the Ward a weight on top of that made it drink the Ward in six games of ten, and it won no more.
- No bot made an offer when these numbers were set, so the arena could not measure how Hard answers one. `tradeGuard` is set by judgement; `tradeMargin` was first set by judgement at 0.2 and was wrong. The next two sections have the measurements that replaced it.

**Offers from people, before the bots bargained.** A bot then accepted an offer when its score of the position with the trade beat its score without it by more than `tradeMargin`, and no bot made an offer of its own. Two recorded games of people against Hard bots had 15 offers and 32 answers from Hard bots, every one a refusal:

- In 21 of the 32 the bot did not hold the cards asked for. The table shows that as a refusal like any other.
- In 6 the trade would have left the bot no better off or worse, by its own score.
- In 5 it would have gained, by at most 0.19, under the 0.2 Hard then asked. One of those gave it the fourth card of a Tower.

To see how far that goes, 40 games of four Hard bots were played, and at the start of every turn each one-for-one and two-for-one offer the player to move could make from its hand was put to the three others. A bot held the card asked for 45% of the time. Of the offers it could take:

| The bot's rule | One for one | Two for one |
|---|---|---|
| Any gain at all (Easy's rule) | 50% | 76% |
| Hard's score, a gain over 0.2 (Hard as first built) | 0.8% | 9% |
| Hard's score, a gain over 0.1 | 9% | 32% |
| Hard's score, a gain over 0.07 | 15% | 42% |
| Medium's score, a gain over 0.1 | 15% | 38% |

- Hard at 0.2 had switched accepting off: 99 one-for-one offers in 100 are worth less than that to it. Its score rates a hand at 0.35 where Medium's rates it at 0.5, so the same trade shows it seven tenths of the gain, and its threshold was twice Medium's.
- At 0.07 it accepted as often as Medium did. In the two recorded games it would have taken two of the eleven offers it could take. Both were put to the corrected bot through the code the table uses, and it accepted them on each of 20 deals of the hidden cards.
- The score a bot answered by was the one it plans with, and it rates a hand by how near it is to a purchase, not by what the bot could buy with it on its next turn. A swap that completed the price of a scroll was worth 0.01 to Hard by that score.
- Three things were missing: an offer judged by the turn it makes possible, a bot that makes offers, and a refusal that says "I have none" when that is the reason. All three are built now.

**Bargains, measured.** Medium and Hard now make offers, judge every offer by the turn it makes possible, and say when they hold none of the cards ("Bargains", above). One bot against three, 1,000 games per line on the first set of boards:

| Matchup | Before | With bargaining | Target |
|---|---|---|---|
| Medium vs 3 Easy | 59.9% | 76.8% (74.0 to 79.3) | at least 55%: met |
| Hard vs 3 Easy | 62.6% | 79.1% (76.5 to 81.6) | at least 75%: met |
| Hard vs 3 Medium | 29.8% | 29.1% (26.4 to 32.0) | at least 45%: missed |
| Hard vs 3 Hard that make no offers | | 33.0% (30.2 to 36.0) | |
| Hard that makes no offers vs 3 Hard | | 21.3% (18.8 to 23.9) | |
| Medium vs 3 Medium that make no offers | | 30.9% (28.1 to 33.8) | |
| Hard vs 3 Medium that make no offers | | 36.4% (33.5 to 39.4) | |

- **Offering wins games.** A Hard bot that makes offers, among three that only answer them, wins 33%, where 25% is level. A Hard bot that only answers, among three that offer, wins 21%. That is more than the weight that made Hard what it is, which was worth about 4 points.
- **Easy pays for it.** Easy makes no offers and takes any trade that helps it at all, so Medium and Hard each win 17 points more against it than they did. Hard's target against Easy is met.
- **Between Medium and Hard nothing moved.** Both bargain, and Hard's second offer and its guard win it nothing that 1,000 games can show.
- **If only Hard made offers,** it would win 36% against three Medium bots in place of 29%: the last row. That is a way to space the two levels, short of the 45% target. Medium would then answer offers and make none, as Easy does.

Four Hard bots at a table, 1,000 games before and 1,000 after:

| Per bot, per game | Before | With bargaining |
|---|---|---|
| Offers made | 0 | 16.5 |
| Trades with players it is part of | 0 | 5.7 |
| Bank trades | 4.8 | 3.7 |
| Cards lost to the bank as premium | 17% | 12% |
| Games ended by the fog | 56% | 46% |
| Game length | 62 turns | 60 turns |
| Time per decision | 0.6 ms, 44 ms at worst | 1.3 ms, 92 ms at worst |

- The table makes about 66 offers and seals about 11 trades a game: one offer in six finds a taker.
- A third of the bank's premium went: the cards a bot used to pay the bank four for one now come from a player one for one. Games are a little faster, and fewer are left to the fog.
- The cards given and received in trades come out even for a Hard bot among its like. Against three Easy bots it gives 2% more than it gets, in two-for-one offers, and wins far more.

**What a person will see.** A Hard bot that makes no offers was put in one seat as a stand-in for a person, on 24 games:

| At the table | Offers from the bots, per game | Of which the person holds the cards asked for | Bot turns that bring a note |
|---|---|---|---|
| Three Hard bots | 55 | 23 | about one in three |
| Three Medium bots | 38 | 16 | about one in three |

- The note comes up only for an offer the person can take, so a game against three Hard bots has about 23 of them. If that is too many, `offers` and `offerMargin` in `presets.ts` are the two numbers to turn: fewer offers a turn, or only for a card worth more.

**How ready a bot is to take an offer.** Measured as under "Offers from people", on 16 games of four Hard bots: at every third turn, each one-for-one and two-for-one offer the player to move could make was put to the three others. A bot held the card asked for 40% of the time. Of the offers it could take:

| The bot's rule | One for one | Two for one |
|---|---|---|
| Easy: any gain, by the position as it stands | 45% | 75% |
| Medium before: the hand as it stands, a gain over 0.1 | 12% | 38% |
| Hard before: the hand as it stands, a gain over 0.07 | 12% | 42% |
| **Medium now: the turn the trade allows, a gain over 0.1** | 17% | 49% |
| **Hard now: the turn the trade allows, a gain over 0.07** | 18% | 55% |

- These are all the offers a hand could make, most of which a player would not think of. A bot takes about half again as many as it did.
- The two recorded games, with the bot as it is now: of the 32 answers, 21 read "has none to give". Of the 11 offers a bot could take it accepts 4, each on all 20 deals of the hidden cards, and declines 7.

**What each coven power is worth.** Four Hard bots that bargain, one of each coven, 2,000 games per rule set: two sets of 1,000 boards, the same boards, seats and coven deals for every rule set. Each share is within about ±2 points. In each row but the first two, one power is switched off and the other three stay.

| Rules | Thorn Covenant (Overgrowth) | Ashen Circle (Pyre) | Hollow Stars (Omen) | Drowned Choir (Undertow) |
|---|---|---|---|---|
| **As they are** | 40% | 24% | 19% | 17% |
| No coven powers at all | 26% | 23% | 25% | 26% |
| Overgrowth never pays | **19%** | 35% | 23% | 23% |
| Pyre steals one card, as everyone does | 45% | **15%** | 20% | 19% |
| No Omen rerolls | 40% | 26% | **16%** | 17% |
| Undertow at 4:1, as everyone | 42% | 24% | 19% | **15%** |

What a power wins its coven is its share with the power less its share without:

| Power | Worth | What it brings a game |
|---|---|---|
| Overgrowth | 21 points | 5.7 cards of the Thorn player's choosing, a tenth of the 56 a bot earns |
| Pyre | 8 points | a second stolen card on each of about 5 Shade moves |
| Omen | 3 points | 2 rerolls |
| Undertow | 2 to 3 points | one card saved on each of about 4 bank trades |

- **Overgrowth is worth more than twice Pyre, and about seven times Omen or Undertow.** The Thorn Covenant wins 40 games in 100 where a level table gives 25.
- Omen and Undertow are each worth about what 2,000 games can just tell from nothing. With either, a coven wins fewer games than it would at a table with no powers at all, because of what the Thorn Covenant takes.
- With Overgrowth off, the Ashen Circle leads with 35%. Pyre is the second strongest power, so narrowing Overgrowth alone hands the lead to the Ashen Circle.
- With no powers the four covens win 23 to 26%, and the four seats 24 to 26% under the rules as they are: nothing but the powers sets the covens apart.
- The two sets of boards agree: on the rules as they are the Thorn Covenant won 41.5% and 38.6%, and with Overgrowth off 18.4% and 20.4%.
- Bargaining took a little off the top. Before it, four Hard bots gave the Thorn Covenant 45%, the Ashen Circle 23%, the Drowned Choir 17% and the Hollow Stars 15%, over 1,000 games.
- Four Medium bots that bargain give the same picture over 1,000 games: 40%, 26%, 18% for the Hollow Stars and 17% for the Drowned Choir.
- A better bot makes more of Overgrowth: the Thorn Covenant wins 30% with four no-plan builders, 38% with four Easy bots, and about 40% with four Medium or Hard bots. People are likely to make at least as much of it as Hard does.
- Nothing was changed. What to do about it is a rules question, noted under "Balance watch" in GAME_DESIGN.md.

**Weights fitted to the winners.** `npm run fit` tries to set the weights without playing a match for each: the method chess programs call Texel tuning. It records 3,000 games between four Medium bots (185,254 moments, one at the start of every turn), turns the four players' scores at each moment into chances of winning, and moves the weights until those chances fit who won. Its suggestions were then played in the arena:

| Weight | Now | The fit suggests | In the arena |
|---|---|---|---|
| A held scroll | 0.15 | 0.63 | Higher is better up to about 0.3: 27.6% |
| The hand's closeness to a purchase | 0.5 | 0.48 | The fit sees nothing to change. Lowering it was the arena's best find |
| The award chase | 0.4 | 0.64 | 26.7% alone, and a loss on top of Hard's weight |
| Variety | 0.1 | 0.23 | 23.4% |
| A held card, and a card at risk | 0.03, 0.1 | about 0 for both | 24.3% |
| A rival's held card | 0.02 | 0.09 | 22.6% |
| The production cap | 9 | 5.8 | 25.1% |

- One suggestion of seven held up. A weight that helps to tell the winner from the others is not a weight that picks better moves: winners hold scrolls and have chased awards, and it does not follow that chasing them harder wins.
- The fitted weights do predict better. The average log of the chance given to the winner rises from -1.157 to -1.025, where -1.386 is a blind guess among four.
- The two halves of the games agree on most weights, so the suggestions are not noise. They answer a different question.
- The arena stays the judge. A weight is kept only when a bot playing by it wins more.

**Why the targets look out of reach for this kind of bot.**

- Search is not what Medium lacks. A turn planned 200 or 800 positions deep, the next roll, and the turn after all win the same.
- The weights give one find worth 4 points, then nothing.
- What decides a game is cards. With four Medium bots at a table the Thorn Covenant wins 41%, on the strength of about six Overgrowth cards a game. A bot earns about 57 cards a game, four in five from the dice, and no choice of move makes the dice pay more.
- The one large sum a bot left on the table was the bank's premium: 17% of its cards, about ten a game, at every level from Medium up. A person gets round the bank by trading with the table, and no bot could, since none made an offer.
- That was the next thing tried, and it held up: offers are built, the premium is down to 12%, and a bot that offers beats three that do not by 8 points. It did not move Hard past Medium, because Medium offers too ("Bargains, measured").

The arena doubles as a balance tool for the open questions in the game design, and it has settled one. Overgrowth first paid on every player's empty roll. Under that rule, with four no-plan builders at a table, the coven decided most games:

| Coven | Wins (25% is level) | Note |
|---|---|---|
| Thorn Covenant | 58% | Overgrowth brought them 22 cards a game; the average seat got 52 from rolls |
| Drowned Choir | 21% | |
| Ashen Circle | 11% | The builder moves the Shade at random, so Pyre is undersold |
| Hollow Stars | 11% | The builder never rerolls, so it plays them with no power |

One crude bot probably overstates the gap, since a better bot should get more from Pyre and Omen. But 22 extra cards is a large edge at any skill.

**Narrower Overgrowth rules, measured.** Four no-plan builders, 4,000 games per rule on the same boards, seats and coven deals. Each win rate is within ±1.5 points. The own-roll rule was adopted on 11 December 2026 and is what the engine plays: `overgrowth: 'own'` in the Overgrowth pact's rules (`overgrowthRolls` at the time). Setting it to `'any'` brings the first rule back. The other rows exist only as eval variants.

| Overgrowth pays on | Thorn | Drowned | Ashen | Hollow | Overgrowth cards a game | Fog endings |
|---|---|---|---|---|---|---|
| every player's empty roll (the first rule) | 58.6% | 20.6% | 10.6% | 10.1% | 22.3 | 49% |
| every player's roll of 5, 6, 8 or 9 | 38.7% | 29.8% | 16.3% | 15.2% | 11.8 | 57% |
| every player's roll of 6 or 8 (the fallback first planned) | 29.7% | 34.9% | 18.1% | 17.3% | 6.7 | 61% |
| **the Thorn player's own roll (adopted)** | 29.6% | 34.3% | 18.9% | 17.3% | 6.1 | 61% |
| never | 19.0% | 39.7% | 20.9% | 20.4% | 0 | 64% |
| control: no coven powers at all | 25.0% | 24.0% | 25.9% | 25.1% | 0 | 67% |

- The control row is level, so the eval itself favours no coven or seat.
- The fallback and the own-roll rule land in the same place: Thorn near 30%, a little behind the Drowned Choir.
- 25% is not the fair mark for this bot. It gets nothing from Pyre or Omen, so Ashen and Hollow sit below level in every row, and it trades with the bank 7 to 8 times a game, which flatters Undertow.
- The fallback has a higher ceiling than the builder shows. About 18 rolls a game are a 6 or an 8. The builder opens on those numbers, so it collects on only 6.7 of them; a player who settles away from 6s and 8s would collect on nearly all.
- The own-roll rule pays at most once per own turn at any player count, and never interrupts a rival's turn. The fallback pays on every player's roll, so it is worth less with fewer players.
- That is why own roll was chosen: the same measured strength as the fallback, and much harder to push.
- The engine's own-roll rule and the eval variant that first measured it give the same table to the last digit.

Still open:
- Is the Thorn Covenant still too strong? With four Easy bots it wins 38%, against 30% with four builders, and with four Medium bots 41%. A better bot picks its Overgrowth card by what it needs, so the same 6 or so cards a game are worth more to it.
- The Drowned Choir is not the strong coven the builder made it look. With four Easy bots, which trade less, it wins 21%, a little under level, and with four Medium bots 18%. The table under "When a rule changes" shows what 2:1 would do.
- Are two Omens enough? With four Medium bots, which spend both, the Hollow Stars win 15%, the least of the four covens. The Ashen Circle wins 26%.
- With four Medium bots the last seat wins 29% of the games, where the others win 23 to 25%. Easy shows no such lean. The fit under "Weights fitted to the winners" puts the last seat's edge at about a tenth of a point.
- Is Pyre too strong once a bot aims the Shade?
- Does Raven's Gall undercut the Drowned Choir?
- Is `fogTrack` set right?

**Pacts, measured.** Since 12 December 2026 the game deals each player a pact (GAME_DESIGN.md, "Pacts"), and the tables above this one describe the game before that, which `--rules covens` still plays. Two measurements, both with four Hard bots that bargain:

- **Alone:** `npm run eval -- hard --card <pact> --games 1000`. One seat holds the pact, the seat rotating, and the three others hold none. The holder's win rate against 25% is what the pact is worth by itself. Each rate is within about ±3 points.
- **Dealt:** `npm run eval -- hard --vs hard --rules every-pact --games 1000 --seed <1, 2 or 3>`, pooled. All eleven pacts are in the pool, so each is held in about 1,090 of the 3,000 games, beside three rivals who hold others. Each rate is within about ±2.7 points.

| Pact | Alone | Dealt | Points at the end, dealt | What the holder does differently, alone |
|---|---|---|---|---|
| Overgrowth | 47.5% | 46.1% | 7.66 | earns 4.20 cards a turn of its own, where a seat without earns 3.54 |
| Pyre | 37.6% | 31.4% | 6.85 | earns 3.85 cards a turn |
| Spire | 31.2% | 29.5% | 6.56 | earns 4.14 cards a turn from Academies paid three |
| Wanderlust | 32.9% | 29.2% | 6.68 | |
| Kinship | 37.4% | 28.5% | 6.69 | earns 3.73 cards a turn; the Shade never costs it a roll |
| Omen | 28.4% | 24.1% | 6.42 | |
| Silence | 29.0% | 23.2% | 6.41 | 10.7 bank trades a game and no trade with a player |
| Undertow | 29.7% | 22.9% | 6.41 | 4.9 bank trades a game |
| Crooked Bones | 21.4% | 19.0% | 6.05 | settles on 2s, 3s, 11s and 12s, and on no 6 or 8 |
| Blight | 16.7% | 13.2% | 5.71 | builds 0.9 Academies a game (1.5 without); always settles on Herbs |
| Hoard | 8.7% | 7.6% | 5.09 | earns 3.26 cards a turn (3.76 without) and builds 1.2 Towers and 0.9 Academies |

- A pact with no price wins more than 25% alone, as it must: Omen and Undertow, the two weakest powers of the old game, sit at 28 to 30%. Dealt, where every rival holds a pact too, they fall to 23 or 24%.
- **Hoard loses to the table, not to its own play.** Three rivals who each gain two cards by sending the Shade to it do so, which costs it the cards and the rolls on that tile. Its boon, three more cards held through a Wild Surge, is small beside that.
- **Blight is short of Herbs, not of sense.** The bot settles on Herbs in every game, and still builds four Academies in ten where a seat without builds seven.
- Kinship is worth 12 points alone and 3 or 4 dealt: its price, a Shade that steals nothing, weighs more when rivals are stronger.
- The bots are not told what a pact is. They follow each through the engine's answers (see "When a rule changes"), and the evaluation counts production and prices per player. Whether the evaluation plays Blight and Hoard as well as it could has not been tested apart from these figures.
- The bots read every rival's pact, which is sealed from people (GAME_DESIGN.md). That is why Hoard is punished from the first turn.

**Boons and prices, taken apart.** The same measurement alone, 600 games a row, with a pact's rules replaced for the run by `--pact` (each rate within about ±3.5 points). The pacts that end near level when dealt win 28 to 33% alone, so that is the band to aim a pact at.

| Pact, as tried | Holder wins alone | Against the pact as written |
|---|---|---|
| Hoard, the boon alone: discard only above 10 cards | 31.2% | 8.7% |
| Hoard, never discards, loses two cards to the Shade | 8.8% | |
| Hoard, never discards, the Shade steals nothing for it | 20.1% | |
| Blight, the boon alone: Mana Crystals at 2:1 | 27.2% | 16.7% |
| Blight, with every other bank trade at 3:1 as well | 20.3% | |
| Kinship, the boon alone: the Shade never stops its tiles | 54.5% | 37.4% |
| Pyre, and a Wild Surge makes it discard above 5 cards | 31.2% | 37.6% |
| Overgrowth, only when it holds 3 cards or fewer | 32.3% | 47.5% |
| Overgrowth, and a Wild Surge makes it discard above 5 cards | 41.2% | |

- **A boon and a price are worth very different amounts.** Mana Crystals at 2:1 is worth 2 points of win rate and never trading for Herbs costs 10. Holding ten cards through a Wild Surge is worth 6, and losing two cards to each theft costs 22. A Shade that never stops your tiles is worth 30, the largest boon measured, and a Shade that steals nothing for you costs 17.
- **Being a better target costs more than the cards.** Never discarding does nothing for Hoard while it loses two cards a theft: the rate is 8.8% with the larger boon and 8.7% with the smaller.
- Pyre with a discard above 5 cards, and Overgrowth for a hand of 3 or fewer, both land in the band.

A third round, the same way, on the three pacts still under the band:

| Pact, as tried | Holder wins alone |
|---|---|
| Blight, Mana Crystals at 1:1, no trade for Herbs | 20.1% |
| Blight, every bank trade at 2:1, no trade for Herbs | 21.9% |
| Hoard, never discards, and nothing else | 32.4% |
| Hoard, never discards, makes no bargains with players | 22.6% |
| Hoard, discards above 10 cards, makes no bargains with players | 21.4% |
| Crooked Bones, with 4s and 10s paying one card more as well | 28.6% |
| Crooked Bones, 2s, 3s, 11s and 12s paying two cards more | 27.0% |

- **No trading boon buys back the Herbs.** With Mana Crystals at 1:1 the Blight holder builds 2.1 Towers and 5.6 Ley Lines a game and 0.6 Academies: it spends its Mana Crystals as any card it likes, and the Academy that needs two Herbs waits. Every bank trade at 2:1 does no better.
- Making no bargains costs about 10 points, as much as never trading for Herbs. That puts Silence's boon, every bank trade at 2:1, near 10 points as well.
- Never discarding is worth no more than discarding above 10 cards (32.4% against 31.2%): the bots seldom hold more than ten.
- Either lift brings Crooked Bones to the edge of the band.

**The pool settled** (rounds four to twelve, 12 December 2026). The list that rounds two and three pointed to was dealt (Pyre with its discard above 5, Overgrowth for a hand of 3 or fewer, Hoard with its boon alone, Crooked Bones paying two more), and five new pacts were measured alone and tuned. The same two measurements as above: alone over 600 games (±3.5 points) unless marked, and dealt over 3,000 games of the pool of fifteen, each pact held in about 800 (±3 points). The dealt games were played with the rules `config.ts` has, but for Greenfinger, which took its 2:1 bank rate for Herbs just after them.

| Pact, as it stands | Alone | Dealt |
|---|---|---|
| Wanderlust | 32.9% (1,000 games) | 28.7% |
| Overgrowth, for a hand of 3 or fewer | 32.3% | 28.0% |
| Hoard, the boon alone | 31.2% | 27.2% |
| Omen | 28.4% (1,000 games) | 27.2% |
| Alchemist's Empty Pocket, discarding above 6 cards | 28.9% | 26.7% |
| Spire | 31.2% (1,000 games) | 26.7% |
| Kinship, with an Archmage title worth nothing | 32.5% | 25.5% |
| Silence | 29.0% (1,000 games) | 25.4% |
| Stillroom | 28.4% | 24.9% |
| Fogsworn | 30.4% | 24.3% |
| Walled Garden, with Herbs at 2:1 with the bank | 28.9% | 23.5% |
| Pyre, discarding above 5 cards | 31.2% | 23.3% |
| Undertow | 29.7% (1,000 games) | 22.9% |
| Crooked Bones, paying two cards more | 27.0% | 21.7% |
| Greenfinger, before its 2:1 bank rate for Herbs | 21.7% | 19.0% |
| Greenfinger, with it, as it stands | 25.1% | |

- Fourteen of the fifteen fall between 21.7% and 28.7% dealt. Games end on points 56% of the time and by the fog 44%, after about 60 turns.
- Greenfinger was the one pact outside. Its 2:1 bank rate for Herbs was chosen after these games; alone it lifts the pact from 21.7% to 25.1%, which still leaves it the weakest of the pool.

What was tried on the way, each alone over 600 games:

| Pact, as tried | Holder wins alone |
|---|---|
| Kinship as it was: the Shade steals nothing for it | 37.4% (1,000 games) |
| Kinship, and it discards above 5 cards | 29.4% |
| Kinship, and the Archmage title is worth nothing | 32.5% |
| Alchemist's Empty Pocket, the empty-hand card alone | 32.5% |
| …with the boil, 30 in 100 boiling away, and no price | 35.5% |
| …with the boil, 50 in 100 boiling away, and no price | 33.7% |
| …and it discards above 6 cards | 28.9% |
| …above 5 cards | 27.8% |
| …above 4 cards | 18.6% |
| …above 3 cards | 17.0% |
| …half its hand at any size | 10.7% |
| …half its hand at any size, without the boil | 9.3% |
| Stillroom, the bot's `scrollsOpen` at 0 / 1 / 3 / 6 / 10 | 25.6% / 26.2% / 28.4% / 25.2% / 22.0% |
| Walled Garden as first written: Gardens pay one more, no Herbs in a bargain | 22.2% |
| Walled Garden, the boon alone | 27.5% |
| Walled Garden, Gardens paying two more | 21.6% |
| Walled Garden, with Herbs at 3:1 with the bank | 22.6% |
| Walled Garden, with Herbs at 2:1 with the bank | 28.9% |
| Greenfinger: Gardens pay one more, Quarries one fewer | 21.7% |
| Greenfinger, Gardens paying two more | 20.3% |
| Greenfinger, with Herbs at 2:1 with the bank | 25.1% |
| Greenfinger, Gardens paying two more and Herbs at 2:1 | 25.0% |
| Greenfinger, the price on the Hunting Grounds instead | 14.8% |
| Greenfinger, the price on the Crystal tiles instead | 17.1% |
| Blight, with one bot weight changed (`locked`, `barren`, `lockedShort`, six values) | 10.4% to 19.1% |

- **More of one resource is worth little, and less of one costs a great deal.** A Garden paying one card more is worth 2 or 3 points of win rate, and paying two more is worth no more than one: the holder earns 4.3 cards a turn where a seat without earns 3.6, and wins no more often, because the spare Herbs leave four at a time. A tile type paying one card fewer costs 6 points on Rune Quarries, 10 on Crystal tiles and 13 on the Hunting Grounds.
- **A price must not close the way out that the boon needs.** Walled Garden's boon makes spare Herbs and its price forbids passing them to a player. A 2:1 rate with the bank gives them a way out, and is worth 7 points.
- **A discard limit is a steep price for a player who is paid for an empty hand.** Above 5 and above 6 cards cost the Empty Pocket about 7 points; above 4 costs 17. The boil adds 1 to 3 points to the empty-hand card, within what 600 games can tell apart.
- **No weight rescues Blight.** It is out of the pool, with its rules kept.
- `scrollsOpen` is what a Stillroom holder who has not yet brewed counts for the scrolls still open to it. At 0 the bot brews at once and gives the scrolls up for nothing; at 10 it never brews. It is 3 in every preset.
- The arena's card accounting learned three things in these rounds: a card boiled, a card taken for an empty hand, and a potion brewed for one card. The first Stillroom and Empty Pocket runs stopped on that check and were run again.

## Options for Hard

| Option | Strength | Cost | Verdict |
|---|---|---|---|
| Turn search plus the next roll on a hand-weighted evaluation | Expected strong: it is the recipe of Catanatron's best bot. Measured here, it won nothing over the turn search alone | 7 ms a decision in the arena for the next roll, 186 ms with the turn after planned | **Built, measured, dropped** |
| Weights tuned in the arena | Measured: about 4 points against three Medium bots, from one weight | None at the table | **Built: this is Hard** |
| Bots that offer trades, to people and to each other | Measured: a Hard bot that offers wins 33% against three that only answer, and the bank's premium falls from 17% of a bot's cards to 12%. Against Medium, which offers too, Hard wins what it did | 1.3 ms a decision in place of 0.6 | **Built, for Medium and Hard** |
| Information-set MCTS with rollouts guided by the Medium policy | Possibly stronger with a big budget. Szita's MCTS needed 1,000 playouts a move to match JSettlers and 10,000 to beat it | High. Our engine plays about 900 random games a second on one core after the copy fix, and guided rollouts are slower, so that is 1–10 s or more per move | Later, if at all. Measuring it would cost days: a rollout bot plays a game in minutes, and a win rate needs a thousand games |
| Reinforcement learning or a neural network | Proven in research: Gendre & Kaneko's agent beat JSettlers | Very high: weeks of GPU training for a simpler 2-player game, plus a training pipeline and the model's size | No |

## Fairness and feel

- Bots read only what a person at the table could see: the board, the ledger, potions and hand sizes.
  - Hidden both ways, as built: the screen never shows a bot's hand, and no bot reads a rival's hand. It deals the hidden cards again before it thinks, so it knows only the counts, and the cards a rival has put in an open offer.
  - Between people the shared screen still shows the current player's hand and scrolls on their turn. Bots treat those as hidden all the same (see Peeking).
  - No level tracks the cards the ledger has shown. Each deals every hidden card again before it thinks.
  - A bot offers without knowing who holds the card it asks for, and it treats a person and a bot alike: who it seals with is decided by points and cards on the table.
- Each player has a controller: a person, or a bot level. Easy, Medium and Hard exist. Each bot can have its own level, which allows mixed tables and practice against one Hard rival.
- The setup screen has a "played by" choice for each chosen coven (see "At the table").

## Build order

1. **Engine prep:** done, in `src/engine/`.
   - `copy.ts`: the hand-written state copy that shares the board. The reducer uses it, and a test plays seeded games with every earlier state frozen.
   - `legal.ts`: `legalActions()`, and `actingPlayer()` for who must act.
   - `hidden.ts`: `determinize()`.
   - `applyChosenRoll()` in `game.ts`: a roll of the bot's choosing, for averaging over the dice.
2. **The arena, with two baseline bots** (random moves, and the no-plan builder): built, as `npm run eval`.
3. **The bot brain and Easy:** built, in `src/bots/`, measured in the arena, and playable: the setup screen's "played by" choice, and bots that take their turns at the table at a pace a person can follow.
4. **Medium:** built. The same brain with a whole-turn search and no choice noise, measured in the arena and playable from the setup screen.
5. **Hard:** built, and short of its targets. Medium's search with one weight set in the arena and stricter answers to offers, playable from the setup screen. The look past the turn was built and dropped.
6. **Bots that bargain:** built. Medium and Hard make offers to people and to each other, every offer is judged by the turn it makes possible, and a refusal says when the bot has none of the cards.

## Open questions

- Bots' hands are hidden as built, which makes card counting and Hexbinding Ink matter. Is that wanted, or should a bot's hand show on its turn as a person's does?
- Should bots treat a rival's scrolls as hidden even on the shared screen, where everyone sees them on that rival's turn? This note assumes yes.
- The wording says "bot" ("or a bot: easy, medium, hard", "played by a medium bot"). If the theme wants its own word, it is a few strings in `CONTROLLER_INFO` in `src/content.ts` and one in the setup screen.
- Hard is only a little stronger than Medium: it wins 29% against three, where the target is 45%. Its target against Easy is met since the bots bargain. Three ways on: lower the target to what Hard does; space the levels by giving Medium a little choice noise; or let only Hard make offers. "Bargains, measured" has what the last would do.
- A person at a table of three Hard bots is shown about 23 offers a game. Is that the right amount? `offers` and `offerMargin` set it.
- Easy takes any offer that helps it at all, and loses far more to Medium and Hard since they bargain. Should it ask for a little more?
- The bots read every rival's pact, though pacts are sealed from people. Should they be blind to them? Blind, a bot has no memory to learn a pact with, so it would repeat a wasted move every turn. GAME_DESIGN.md has the question.
- Greenfinger won 19% of dealt games before it took the 2:1 bank rate for Herbs, and 25% alone with it ("The pool settled"). It is still the weakest pact of the pool.
- In the game before pacts, the Thorn Covenant wins 40% of the games between four Hard bots, and Overgrowth is worth more than the three other powers together. "What each coven power is worth" has the figures; the choice of what to change is a rules question, noted in GAME_DESIGN.md.
- Medium takes its best move every time, where the first plan gave it a little noise. Noise light enough to notice costs it its target (see "How Medium's numbers were set"). Does it feel too mechanical to play against?

## Sources

- Catanatron: [repository](https://github.com/bcollazo/catanatron), [docs](https://docs.catanatron.com/), [value.py](https://github.com/bcollazo/catanatron/blob/main/catanatron/catanatron/players/value.py), [minimax.py](https://github.com/bcollazo/catanatron/blob/main/catanatron/catanatron/players/minimax.py)
- Szita, Chaslot & Spronck, Monte-Carlo Tree Search in Settlers of Catan (ACG 2009, published 2010): [Springer](https://link.springer.com/doi/10.1007/978-3-642-12993-3_3), [open copy](https://www.spronck.net/pubs/ACG12Szita.pdf)
- Driss & Cazenave, [Deep Catan](https://www.lamsade.dauphine.fr/~cazenave/papers/DeepCatan.pdf) (2022), which combines MCTS with a neural network and summarizes the earlier Catan work
- [Evolvers of Catan technical documentation](https://cs.carleton.edu/cs_comps/2021/game-ai/Final-Results/Evolvers-of-Catan-Website/files/Evolvers-of-Catan-Technical-Documentation.pdf) (Carleton, 2021), on JSettlers' turns-to-win estimate and the evolved replacement
- Gendre & Kaneko, [Playing Catan with Cross-dimensional Neural Network](https://arxiv.org/abs/2008.07079) (2020)
- Wu, Wu, Liu, Guei & Wei, [On strength adjustment for MCTS-based programs](https://object.cloud.sdsc.edu/v1/AUTH_da4962d3368042ac8337e2dfdd3e7bf3/ml-papers-txt/AAAI/2019/on_strength_adjustment_for_mctsbased_programs__dad61f16.txt) (AAAI 2019)
- McIlroy-Young, Sen, Kleinberg & Anderson, [Aligning Superhuman AI with Human Behavior: Chess as a Model System](https://arxiv.org/abs/2006.01855) (2020)
- Jacob et al., [Modeling Strong and Human-Like Gameplay with KL-Regularized Search](https://arxiv.org/pdf/2112.07544) (2022)
- Cowling, Powley & Whitehouse, [Information Set Monte Carlo Tree Search](https://eprints.whiterose.ac.uk/75048/1/CowlingPowleyWhitehouse2012.pdf) (2012)
- [Agents of Change](https://arxiv.org/html/2506.04651v2) (2025), which uses Catanatron's alpha-beta bot as its benchmark
- Chess Programming Wiki: [SPSA](https://www.chessprogramming.org/SPSA) and the [sequential probability ratio test](https://www.chessprogramming.org/Sequential_Probability_Ratio_Test)

## How this was checked

- **Sources.** Every source above was read on 11 December 2026 and each finding compared with its own text. Szita et al. was read through the open copy, since the Springer page is paywalled. Two were not read:
  - Thomas's 2003 JSettlers thesis. JSettlers is described here through the Carleton report.
  - Sephton et al. 2015, which the first draft cited for strength adjustment. Its page would not load, so that row now rests on Wu et al. alone.
- **Engine numbers.** `npm run bench` prints the engine numbers in this note; the code is in `scripts/bench/` and `scripts/lib/`. It plays 40 seeded games per policy for the timings and 2,000 for game length and win rates.
  - The outcomes are seeded, so the shares and averages repeat exactly. The timings were taken in Node 26 on the development machine.
  - The speed table was measured before the reducer switched to the hand-written copy, with the old and the new reducer side by side: 80 seeded games reached identical final states on both. Since the switch there is one reducer, and the benchmark times that one. It still plays 40 games with every earlier state frozen, and `npm run eval` printed the same report before and after the switch.
- **Engine prep.** `src/engine/prep.test.ts` checks the copy (frozen-state games), the move list (every listed move is accepted by the rules and no other move is, across random games that reach every step of a turn), the chosen roll, the redeal of hidden cards (public counts unchanged, the viewer's own cards untouched, an open offer's cards left with the player who offers them), and the scroll draws (one per kind of unseen scroll, chances that add up to 1, nothing visible changed).
- **Bot numbers.** `npm run eval` prints the ladder, the targets, and the builder's and Easy's profiles quoted under "Proving the scaling"; the code is in `scripts/eval/`. It plays 1,000 seeded games per matchup, and two runs give the same report apart from the timings.
  - The tuning table comes from `npm run eval -- easy --vs builder --games 600 --set <name>=<value>`. Two of its rows were run a second time after the preset file was rewritten, and gave the same figures to the digit.
  - The Undertow table comes from `npm run eval -- easy --rules covens,undertow-2,undertow-4 --games 2000` (the variant was called `standard` until pacts were dealt), and the builder's row from the same command with `builder` and 4,000 games.
  - The Medium tables come from the same full run, from `npm run eval -- medium --vs easy --seed 2` and `--seed 3` for the two other sets of boards, and from `--set <name>=<value>` runs for the tuning tables.
  - Easy's and Medium's timings come from that full run of 12 December 2026, with a few other runs sharing the machine. The win rates do not depend on that.
  - The full run reproduced every figure in Easy's tables to the digit, after the brain was rewritten to plan.
- **The bot.** `src/bots/bots.test.ts` plays whole games with only legal moves under today's rules and under 21 changed sets of rules, with two, three and four players, and checks that the bot takes a win when one is on the table. It does all of that for Easy, for Medium and for Hard.
  - For the planning it sets up single turns: a purchase two bank trades away, a win three moves away, a potion brewed and drunk to make a build possible, a scroll judged by the average draw (the same choice on 40 deals of the hidden cards), and an offer accepted when it helps and refused when it takes a card the bot is saving. Those turns are played with the bot's own offers switched off, since they are about what it does alone.
  - For the bargaining it sets up twelve more: the offer of a spare card for the card an Academy lacks, sealed with the player who accepts and followed by the build; no offer when no card would open a purchase, and none when nobody else holds a card; "has none" from every level; an offer withdrawn when nobody takes it, with no second one from Medium; Hard's two cards for one after a refusal; no offer ever repeated; nothing sealed with a player two points from winning; an offer taken because it allows a scroll next turn, which the hand's score alone turned down; and whole games in which Medium and Hard offer and seal trades.
  - `src/engine/game.test.ts` checks the rules of an offer: "has none" is accepted only from a player who lacks the cards, the turn's untaken offers are counted and a sealed one leaves the count, and an old save loads with a count of none.
  - Easy plays exactly as it did before the brain learned to plan: `npm run eval -- easy --vs builder --games 200` printed the same report before and after, apart from the timings.
  - Hard has four single turns of its own: it buys a scroll with cards Medium keeps for an Academy, it still builds what it can afford first, it takes no offer from a player two points from winning, and it takes an offer that brings an Academy a card nearer while refusing the same swap the other way.
  - The Overgrowth table comes from `npm run eval -- builder --games 4000 --rules overgrowth-any-roll,overgrowth-5-9,overgrowth-6-8,covens,overgrowth-off,no-powers`.
  - Every bench and eval number in this note was run again after the Overgrowth rule changed, except the first coven table, which shows the first rule.
  - The eval accounts for every card: in each game, what each player gained less what they spent must equal what they hold at the end, or the run stops. It held for all 12,000 seats of the first run.
  - The lines under "What stands out" come from thresholds that are rules of thumb, listed at the top of `scripts/eval/report.ts`.
- **At the table.** `src/ui/seats.test.ts` checks who the screen lets a bot move for (its own turn, a discard or an offer on someone else's, never after the game ends), whose hand is on show, the pause, and that an old save loads with people in every seat. In the browser, on 12 December 2026: a game as one person against two Easy bots (setup, a bot's turns, an Overgrowth claim, an offer both bots accepted and one deal sealed, the fast switch), then a game with four bots that ran to the fog's close after 56 turns and showed the final tally. No console errors in either.
  - The record: `src/ui/record.test.ts` plays whole games between bots and checks that the record has every move, that the hands at the start plus the recorded changes give the hands at the end, that the totals add up the same way, and that the actions alone play the same game again. In the browser, a game of two Medium bots was reloaded twice on the way and its file read back at the end: 197 moves, marked complete, every card accounted for.
  - For Medium, the same day: the two-line choice on the setup screen; a game of one Easy and two Medium bots watched for 31 turns; a two-player game as a person against a Medium bot, with an offer the bot declined by itself; and three whole games of four Medium bots run inside the page for the timings. No console errors.
  - For Hard, the same day: the three levels on the setup screen's bot line, which still fits its column; a game of four Hard bots started and watched for three turns; and three whole games of four Hard bots run inside the page for the timings. No console errors.
- **Hard's numbers.** Each line of Hard's tables is `npm run eval -- hard --vs medium --games 1000 --seed <n> --set <name>=<value>`; the three sets of boards are seeds 1, 2 and 3, and the ten sets of 100 are seeds 11 to 20. The rows for the look past the turn and the opening search were run with that code in the brain, before it was taken out.
  - After it was taken out, Hard's three runs against Medium gave 29.8%, 30.7% and 26.1% again, to the digit, and the full run of `npm run eval` gave every Easy and Medium figure in this note again, with Hard's rows beside them.
  - The first offers table is a test written for the purpose and not kept: 40 seeded games of four Hard bots (seeds 101 to 140), 81,900 answers to one-for-one offers and 43,524 to two-for-one. A first run on 24 other games gave the same shares within a point.
  - The second, under "Bargains, measured", is the same test on 16 games (seeds 9000 to 9015) at every third turn: 4,134 answers to one-for-one offers and 5,155 to two-for-one, each put to five rules. The count of offers a person would see is a third such test, on 24 games (seeds 7000 to 7023).
  - The fit is `npm run fit -- play <file> --games 500 --seed <n>`, six times, then `npm run fit -- solve <files>`; the code is in `scripts/fit/`. It also fits the two halves of the games apart, which is where "the two halves agree" comes from.
- **Bargaining.** Each line of the first table under "Bargains, measured" is `npm run eval -- <bot> --vs <rival> --games 1000`; `hard-quiet` and `medium-quiet` are the same bots with `offers` at 0. The table of four Hard bots is `npm run eval -- hard --vs hard --games 1000`, and its timings come from 40 games played with nothing else running.
  - The pact table is the two commands under "Pacts, measured", run on 12 December 2026: eleven runs of 1,000 games alone, on seed 1, and three of 1,000 dealt. The arena's card accounting held in every game.
  - "The pool settled" is the same two commands on the same day: `--card <pact>` over 600 games on seed 1, with `--pact` replacing a pact's rules for a run and `--set scrollsOpen=<n>` for the Stillroom rows, and `hard --vs hard --rules standard --games 1000` on seeds 1, 2 and 3 for the dealt column, run after the last change to `config.ts`. The card accounting held in every game of those runs.
  - The coven table is `npm run eval -- hard --vs hard --games 1000 --seed <1 or 2> --rules <variant>` for `covens` (then called `standard`), `no-powers`, `overgrowth-off`, `pyre-off`, `omen-off` and `undertow-4`, the two seeds averaged. The eval prints a coven's share to the whole point unless it is far from level, so a pooled share can be half a point out. The Medium line is `npm run eval -- medium --vs medium --games 1000`.
  - In the browser, on 12 December 2026, on games set up for the purpose: a Hard bot's offer accepted, sealed by the bot and followed by its build; a second one declined, after which the bot made no further offer that turn; an offer for a card the person did not hold, which brought no note and was answered for them; and a person's offer answered by three bots with "has none to give", "accepted" and "declined". No console errors. The first run of this check found a bot repeating an offer it had just withdrawn; that is fixed and has a test.
- **Games against people.** Two recorded games of people against Hard bots were played again from their records with the engine: the same 284 and 265 moves gave the same final scores. Each offer in them was then put to the bot as it is now. They are two games, and say nothing about a win rate.
- **Not measured:** how any level fares against people. Every win rate in this note is bot against bot.
