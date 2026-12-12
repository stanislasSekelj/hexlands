# Hexlands

![A game of Hexlands in progress: the hex board on a dark table, rival covens' hands at each corner, and the ledger on the right](docs/media/table.jpg)

A dark-fantasy board game for 2–4 players in the browser. Rival covens settle a cursed valley: they gather wandwood, runestone, feathers, herbs and mana crystals, raise Towers and Academies, trade, brew potions in the Cauldron and send the Shade against each other. Every coven is dealt a secret pact that bends the rules for it. The first coven to reach the target score on its own turn wins, unless the Encroaching Fog closes first.

- Play against bots (Easy, Medium, Hard), with friends at one screen, or online with friends on their own devices.
- No accounts and no installs for players: a friend opens a link and sits down.
- Everything runs in the browser: 3D physics dice, sound effects synthesized live, and an original soundtrack.

The full rules are in [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md). How the bots think, and what was measured while tuning them, is in [docs/BOT_DESIGN.md](docs/BOT_DESIGN.md).

## A look at the game

**Cast the dice.** The bone dice are thrown in 3D. Every tile whose number comes up wakes for the rest of the turn, ringed in gold, and sends out a hooded minion for each card it pays.

![The 3D dice rolling across the board, then two tiles waking](docs/media/dice-roll.gif)

| The minions at work on a woken tile | A rival's spectral hand steals a card |
|---|---|
| ![Close-up of woodcutter minions working a forest tile](docs/media/tiles-closeup.gif) | ![A ghostly hand reaches out of the fog and takes a card from the player's hand](docs/media/theft.gif) |

| Choosing the covens | The valley is claimed |
|---|---|
| ![The title screen: four hooded covens under a full moon](docs/media/title.jpg) | ![The end-of-game tally, with each player's points by source and every secret pact revealed](docs/media/end.jpg) |

## Quick start

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/stanislasSekelj/hexlands.git
cd hexlands
npm install
npm run dev
```

Open http://localhost:5173. That's the whole setup for playing on one computer, against bots or with people sharing the screen.

## Playing with friends

There are two ways. In both, one player's browser (the **host**) runs the game, and a small relay passes moves between the browsers.

### On the same network (Wi-Fi or LAN)

```sh
npm run host            # builds the game and serves it on port 5180
npm run host -- 8080    # or on another port
```

The terminal prints your address and the address to give friends (for example `http://192.168.1.20:5180`).

1. Open your address, choose the covens, and set each friend's seat to "a friend".
2. Open the room. The game gives you a link to send.
3. Friends open the link and take their seats.

If friends can't connect on Windows, allow Node.js through the firewall when asked, and set the network to *Private*, not *Public*.

### Over the internet (free, on Cloudflare)

The game and its relay deploy together as one Cloudflare Worker on the free plan. You need a free [Cloudflare account](https://dash.cloudflare.com/sign-up).

```sh
npx wrangler login      # once
npm run deploy          # builds and publishes
```

Wrangler prints the address, `https://hexlands.<your-subdomain>.workers.dev`. Open it, open a room, and send the link. To change the address, change `name` in [wrangler.jsonc](wrangler.jsonc).

To try the Cloudflare version on your own computer first, run `npm run worker`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload, rooms included, at http://localhost:5173 |
| `npm run host` | Builds and serves the game and the relay for your local network |
| `npm run worker` | Runs the Cloudflare version locally (`wrangler dev`) |
| `npm run deploy` | Builds and publishes to Cloudflare |
| `npm test` | Runs the test suite (Vitest) |
| `npm run typecheck` | Type-checks the game, the scripts and the Worker |
| `npm run build` | Type-checks and builds the game into `dist/` |
| `npm run bench` / `eval` / `fit` | Bot tools: speed benchmark, tournaments between bot versions, weight fitting (see [docs/BOT_DESIGN.md](docs/BOT_DESIGN.md)) |

## How it's built

React 19, TypeScript, Vite, three.js with cannon-es for the dice, and the Web Audio API for sound. There's no backend beyond the relay, which knows nothing about the game.

```
src/
  engine/   The rules: a pure reducer, applyAction(state, action) → state. No UI, no I/O.
            view.ts and hidden.ts make the copy of the game each player may see.
  bots/     The bots. They read the engine and nothing else. turn.ts decides which bot moves and when.
  net/      Rooms: the host's side (host.ts), a guest's side (guest.ts), the wire format (wire.ts).
  ui/       React screens, the board, the 3D dice, sound. App.tsx picks local, host or guest.
  content.ts  Every player-facing name, colour and description.
worker/     The relay as a Cloudflare Worker (one Durable Object per room).
scripts/    The relay for Node (relay.mjs), the LAN server (host.mjs), and the bot tools.
public/     Copied into the build as-is. _headers holds the security headers.
docs/       Game design and bot design notes.
```

Dependencies point one way: `ui → net → bots → engine`. The engine imports nothing from the others.

### Multiplayer model

- The host's browser is the only authority. Guests send moves. The host reads each one field by field (`net/actions.ts`), checks it's for the guest's own seat, and lets the engine accept or refuse it.
- Each guest receives only what their seat may see (`engine/view.ts`). Rivals' cards and scrolls are redealt at random with the true counts, and the dice seed is never sent, so a guest can't read hidden cards or predict rolls from network traffic.
- The relay only forwards messages. It caps message sizes and the number of connections per room. A room is claimed by its host's random key, so nobody else can take it over.
- `scripts/relay.mjs` and `worker/relay.ts` implement the same protocol (described at the top of `relay.mjs`). A change to one must be made to the other. `npm test` runs the room tests against the Node relay; set `VITE_TEST_RELAY=ws://127.0.0.1:8787` with `npm run worker` running to run them against the Worker.

### Security notes for whoever hosts

- **Whoever has the link can join.** The room code in the link is the only invitation, so share it only with the people you're playing with. A room has at most 12 connections. During the game, someone new can only take a free seat or the seat of a player who has disconnected.
- **The host is trusted.** The host's browser runs the game, so the host could cheat. Play with people you'd play with at a real table.
- `npm run host` listens on every network interface of your computer and serves only the built game and the relay. Stop it with Ctrl+C when you're done. Don't forward its port to the internet; use the Cloudflare deploy for that.
- The deployed Worker serves the game with a strict Content Security Policy (`public/_headers`). The free plan can't bill you: if someone floods a room, the worst case is that the relay stops for the rest of the day.

## Contributing

Run `npm test` and `npm run typecheck` before sending a change. The rules engine is pure and deterministic from a seed, so a rule change should come with a test in `src/engine/*.test.ts`. Every tunable rule lives in `src/engine/config.ts`, and every name or text a player reads lives in `src/content.ts`.

## License

[MIT](LICENSE). The music and all art and sound in the game are original to this project and are covered by the same licence.
