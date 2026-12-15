# Board Games Online: design

Board Games Online is a hub of browser board games, built like its sister project Card Games
Online: an npm-workspaces monorepo with one pure engine package per game, one Cloudflare Worker
(Durable Objects, WebSocket rooms) for online play, and one static Vite + Preact site on GitHub
Pages with a hash-routed hub. Every game has online rooms, quick play with drop-in/drop-out bots,
and a solo mode against bots that runs entirely in the browser. All names, text and art are
original.

The first game is **Some Up Ship** (id `some-up-ship`, package `@bgo/some-up-ship-engine`), an
unofficial re-implementation of the rules of a 2013 satirical board game. Its original title
appears only in the credit line (README game section and `GAME_META.credit`, shown in the game's
footer). Everywhere else (UI, code, comments, commits) it is "Some Up Ship".

The second game is **Art** (id `art`, package `@bgo/art-engine`), an auction game whose rules are
inspired by a 1970 board game; its original title appears only in `GAME_META.credit` (game footer)
and the README credit. See the "Art" section at the end of this document.

The third game is **Skyline** (id `skyline`, package `@bgo/skyline-engine`), an unofficial
recreation of the rules of a 2009 city-building property game; its original title appears only in
`GAME_META.credit` (Home and How to play footer) and the README credit. See the "Skyline" section
at the end of this document.

The fourth game is **Life Lanes** (id `life-lanes`, package `@bgo/life-lanes-engine`), an unofficial
recreation of the rules of a 2007 life-themed spin-and-move game; its original title appears only
in `GAME_META.credit` (game footer) and the README credit. See the "Life Lanes" section at the end.

The fifth game is **Three Tiers** (id `three-tiers`, package `@bgo/three-tiers-engine`), an unofficial
recreation of the rules of a 1990s three-level property board game; its original title appears only
in `GAME_META.credit` (Home and How to play footer) and the README credit. See the "Three Tiers"
section at the end of this document.

Status: **phase 1** (this document, root scaffolding, the engine with tests) and **phase 2** (the
worker) are done. **Phase 3** (web) is specified in the last sections and is built from
this document.

## Repository layout

```
package.json                   workspaces: packages/*, apps/*; scripts test, typecheck, dev, dev:web, dev:worker
tsconfig.base.json             shared compiler options (strict, ES2022, Bundler resolution, noEmit)
packages/some-up-ship-engine   @bgo/some-up-ship-engine: pure TypeScript rules, bots, mini-games, protocol types
  src/types.ts                   game contract: state, actions, pending decisions, events, views
  src/protocol.ts                WebSocket + HTTP contract (incl. real-time dare messages)
  src/constants.ts               every number, plus HOUSE_RULES (all defaults for unknown rules)
  src/meta.ts                    GAME_META: id, name, tagline, player range, credit line
  src/board.ts                   44 spaces, home bases
  src/stocks.ts                  6 companies, market strip, needle bounce, stock-card display split
  src/realEstate.ts              4 deeds        src/trophies.ts   8 trophies
  src/cards.ts                   32 Hustle cards (text + effect data)
  src/rules.ts                   pure calculations (prices, net worth, tax, lease, pill amount...)
  src/game.ts                    createGame / applyAction / isLegal / toAct (the turn engine)
  src/legal.ts                   legalActions (representative enumeration)
  src/view.ts                    viewFor
  src/bot.ts                     chooseBotAction (easy / normal / hard)
  src/botDelay.ts                bot pacing shared by worker and solo
  src/minigames/                 one file per dare kind + registry.ts (sessions, simulateDare)
  test/                          vitest (120 s timeout; vitest.config.mjs)
packages/art-engine            @bgo/art-engine: Art rules, bots, protocol types (see "Art" below)
packages/skyline-engine        @bgo/skyline-engine: Skyline board data, rules, bots, protocol types (see "Skyline" below)
packages/three-tiers-engine    @bgo/three-tiers-engine: Three Tiers (see "Three Tiers" below)
apps/worker                    Cloudflare Worker: SusRoom, SusLobby, /api/some-up-ship/...; ArtRoom, ArtLobby, /api/art/...;
                               SkylineRoom, SkylineLobby, /api/skyline/...; TiersRoom, TiersLobby, /api/three-tiers/...; /api/stats
apps/web                       Vite + Preact: hub, games/registry.ts, games/some-up-ship/, games/art/, games/skyline/, games/three-tiers/

packages/life-lanes-engine     @bgo/life-lanes-engine: Life Lanes (see "Life Lanes" below)
apps/worker                    Cloudflare Worker: SusRoom, SusLobby, /api/some-up-ship/...; ArtRoom, ArtLobby, /api/art/...; LifeRoom, LifeLobby, /api/life-lanes/...; /api/stats
apps/web                       Vite + Preact: hub, games/registry.ts, games/some-up-ship/, games/art/, games/life-lanes/
docs/DESIGN.md                 this file
```

Tooling (copied from the sister project): TypeScript 7 (`tsc -v` = 7.x), vitest with
`testTimeout: 120_000` (CI runners are slow), engine tsconfig has `"lib": ["ES2022"], "types": []`
(no DOM, no Node), `clone()` (JSON round-trip) instead of `structuredClone`, mulberry32 RNG whose
state is stored in the game state, no `Math.random` in the engine (bots take an `rng` argument).
Bot timing asserts must be skipped when `CI` is set.

Commands:

```sh
npm install
npm test                                     # engine tests
npm run typecheck                            # tsc -p each package and app
npm run smoke                                # worker smoke test (needs a running worker, see Phase 2)
```

When adding a package, add it to the root `test` and `typecheck` scripts.

## Routing and hub (phase 3)

Hash routing (Pages needs no rewrites). `#/` is the hub. `#/<gameId>/...` is handed to the game
named in `apps/web/src/games/registry.ts`: `app.tsx` finds the `GameEntry`, calls its `load()`
(a dynamic `import()`, so each game is its own chunk) and renders the default export with
`{ path, query }`. Some Up Ship routes: `#/some-up-ship` (home), `#/some-up-ship/room/CODE`,
`#/some-up-ship/solo?n=3&level=normal` (`levels=` per bot optional). `document.title` is "Board
Games Online" on the hub and "Some Up Ship — Board Games Online" in the game.

The hub shows one card per `GameEntry` (`id`, `name`, `tagline`, `players`, `route`, `Thumb`,
`statsKey`, `load`), with a live badge from `GET /api/stats` (fetched on load and every 10 s while
visible; hidden if the request fails). Footer: AI disclosure and GitHub link.

## Adding a new game

1. **Engine:** `packages/<id>-engine` (`@bgo/<id>-engine`), pure rules, bots, protocol types, tests;
   add it to the root `test` and `typecheck` scripts.
2. **Web:** `apps/web/src/games/<id>/` with `index.tsx` (default export taking `{ path, query }`,
   does its own sub-routing, imports its own `style.css`), `Thumb.tsx`, `routes.ts`. Links start
   with `#/<id>`. Use `../../shared/*` only; never import from another game.
3. **Registry:** one `GameEntry` in `apps/web/src/games/registry.ts`.
4. **Worker:** own Durable Object classes (declared in `wrangler.toml` with their own migration
   tag, exported from `src/index.ts`, added to `Env`), routes under `/api/<id>/...`, and an entry in
   `GET /api/stats` as `games["<id>"] = { playersOnline, joinable }` from a cheap lobby DO call.
5. **Tests and docs:** engine tests, a smoke script `apps/worker/scripts/smoke-<id>.mjs` (Some Up Ship's is `smoke.mjs`), a README
   section with any credits, and the AI disclosure kept in the README.

Parallel agents conflict only in shared registration files (`index.ts`, `env.ts`,
`wrangler.toml`, `registry.ts`, package.json files, README, this file): resolve by keeping both
sides; give each agent its own migration tag and dev ports up front.

---

## Some Up Ship rules (authoritative for `packages/some-up-ship-engine`)

All numbers live in `src/constants.ts` and the data files; this section explains them.

### Components

- **Board:** a ring of 44 spaces (4 corners + 10 per side), indices 0..43 clockwise starting at the
  bottom-left corner (`src/board.ts`). Each space prints a **needle move** (Up n / Down n) and an
  **arrow** (direction of the next move from that space: `cw` = index + 1, `ccw` = index - 1, or
  `both` on Payday, where the player chooses).
- **Companies** (`src/stocks.ts`), each with a linear price row on the market strip:

  | id | Name | Colour | Price at needle p | Range |
  |---|---|---|---|---|
  | glitterpit | Glitterpit Mining | yellow | 106 - 4p | 30..182 |
  | tincan | Tin Can Records | green | 67 - 3p | 10..124 |
  | flopbuster | Flopbuster Pictures | charcoal | 67 + 3p | 10..124 |
  | blandco | Blandco Holdings | purple | 39 - p | 20..58 |
  | boxwell | Boxwell Supply | blue | 56 + 2p | 18..94 |
  | skyhigh | Skyhigh Air | orange | 106 + 4p | 30..182 |

- **Market needle:** one marker for all six rows, position p in -19..19 (39 columns, 0 = start,
  p > 0 = "Up"). Moving past an end bounces: the remaining steps count back the other way
  (`moveNeedle`).
- **Shares:** 1,450 per company (the stock-card set is 30×1, 4×10, 4×20, 2×50, 2×100, 2×500).
  Shares are integers per player; the Bank's supply is 1,450 minus all holdings, and nothing can
  be bought (or received) beyond it. Cards are display only (`shareCards()`).
- **Money:** unlimited Bank. Each player starts with **$5,000**. The **Jackpot Jar** starts with
  **$2,000**.
- **Deeds** (`src/realEstate.ts`); lease by stories built (ground, 1, 2, 3, penthouse = 4+):

  | id | Name | Space | Price | Leases | Per story | Mortgage |
  |---|---|---|---|---|---|---|
  | penthouse | Penthouse Plaza Realty | 4 | 1,100 | 490/590/840/1,010/1,260 | 190 | 550 |
  | ladder | Ladder & Sons Construction | 16 | 1,000 | 450/550/800/950/1,100 | 150 | 500 |
  | blueprint | Blueprint Bros. Architects | 26 | 900 | 410/510/760/890/940 | 110 | 450 |
  | monolith | Monolith Holdings | 37 | 1,250 | 550/650/900/1,100/1,500 | 250 | 625 |

  16 story blocks in total. Lease multiplier by deeds the owner holds: 1×, 2×, 3×, 5× (for 4).
- **Trophies** (`src/trophies.ts`), 8, interchangeable: Private Submarine, Volcano Lair, Moon
  Crater Naming Rights, Twelve-Foot Self-Portrait, Racehorse Named After You, Vintage Rocket
  Collection, Celebrity Chef on Retainer, Diamond-Studded Yacht.
- **Hustle cards:** 32 (`src/cards.ts`, listed below).
- **Home bases** (one per seat, 2 players use opposite corners): seat 0 Duchess Penny Pinchworth
  (bottom-left, enters on 43), seat 1 Bud Lunchpail (top-right, 21), seat 2 Slick Vinnie Velour
  (top-left, 10), seat 3 Thaddeus Goldworthy IV (bottom-right, 32).
- **Bust badge:** worn after going bankrupt (for the rest of the game; cosmetic plus charity).
- **Bitter Pill:** one per player per game (metaphorical).

### The 44 spaces

| Idx | Type | Name | Dividend | Needle | Arrow |
|---|---|---|---|---|---|
| 0 | meltdown (corner) | Market Meltdown | | Down 15 | cw |
| 1 | trophyShop | Trophy Shop | | Up 3 | cw |
| 2 | meeting | Glitterpit Mining Board Meeting | | Up 1 | cw |
| 3 | company | Blandco Holdings | 9 | Up 3 | cw |
| 4 | realEstate | Penthouse Plaza Realty | | Up 4 | cw |
| 5 | meeting | Flopbuster Pictures Board Meeting | | Up 2 | cw |
| 6 | company | Tin Can Records | 12 | Up 3 | ccw |
| 7 | showdown | Showdown | | Down 4 | ccw |
| 8 | hustle | Hustle | | Down 2 | cw |
| 9 | meeting | Skyhigh Air Board Meeting | | Up 1 | ccw |
| 10 | company (Vinnie's entry) | Boxwell Supply | 5 | Down 4 | cw |
| 11 | audit (corner) | Audit Day | | Up 15 | cw |
| 12 | company | Flopbuster Pictures | 10 | Up 2 | cw |
| 13 | company | Tin Can Records | 3 | Down 1 | cw |
| 14 | trophyShop | Trophy Shop | | Down 3 | ccw |
| 15 | openMarket | Open Market | | Down 2 | cw |
| 16 | realEstate | Ladder & Sons Construction | | Up 2 | cw |
| 17 | company | Glitterpit Mining | 13 | Down 4 | cw |
| 18 | hustle | Hustle | | Down 1 | cw |
| 19 | company | Skyhigh Air | 4 | Up 2 | cw |
| 20 | meeting | Boxwell Supply Board Meeting | | Down 3 | cw |
| 21 | company (Bud's entry) | Tin Can Records | 6 | Down 2 | cw |
| 22 | highRoller (corner) | High Roller Lounge | | Down 15 | cw |
| 23 | company | Blandco Holdings | 4 | Up 1 | cw |
| 24 | company | Flopbuster Pictures | 7 | Down 1 | ccw |
| 25 | trophyShop | Trophy Shop | | Down 4 | cw |
| 26 | realEstate | Blueprint Bros. Architects | | Down 1 | cw |
| 27 | hustle | Hustle | | Down 1 | cw |
| 28 | company | Boxwell Supply | 9 | Up 2 | cw |
| 29 | jackpot | Jackpot Jar | | Down 1 | cw |
| 30 | company | Glitterpit Mining | 4 | Up 2 | cw |
| 31 | meeting | Blandco Holdings Board Meeting | | Down 1 | cw |
| 32 | company (Thaddeus's entry) | Skyhigh Air | 14 | Up 3 | ccw |
| 33 | middleman (corner) | Middleman's Cut | | Up 15 | cw |
| 34 | company | Flopbuster Pictures | 6 | Up 1 | ccw |
| 35 | company | Blandco Holdings | 4 | Up 2 | cw |
| 36 | trophyShop | Trophy Shop | | Down 2 | cw |
| 37 | realEstate | Monolith Holdings | | Down 2 | ccw |
| 38 | payday | Payday | | none | both |
| 39 | company | Skyhigh Air | 11 | Down 1 | cw |
| 40 | hustle | Hustle | | Down 4 | cw |
| 41 | company | Glitterpit Mining | 4 | Up 2 | cw |
| 42 | meeting | Tin Can Records Board Meeting | | Down 1 | cw |
| 43 | company (Duchess's entry) | Boxwell Supply | 5 | Up 2 | cw |

Totals: 18 company spaces (3 per company), 6 Board Meetings (1 per company), 4 deeds, 4 Trophy
Shops, 4 Hustle, Open Market, Showdown, Jackpot Jar, Payday, 4 corners.

### Turn

1. **Before rolling** (pending `preRoll`) the player may, in any order and any number of times:
   sell shares to the Bank at the **current board price** (`sellStock`), build stories (`build`),
   mortgage (`mortgage`) or lift a mortgage (`unmortgage`), redeem a hocked trophy (`redeem`),
   play Corporate Raider (`raid`), and declare victory (`declare`). Then `roll`.
2. **Roll two dice** and move that many spaces in the direction of the arrow of the space you
   stand on. On Payday you choose the direction (`roll { dir }`). From a home base (start of the
   game, after bankruptcy) the base's entry space counts as step 1 and **its** arrow sets the
   direction for the rest of the move. Pawns may share spaces.
3. **Passing** Payday (any space of the path except the last) pays $1,000; **landing** on it also
   pays $1,000.
4. **On landing**, the needle moves by the space's Up/Down number (corners move it 15), then the
   space is resolved (below). Prices used on the space are the post-move prices.
5. Debts created by the landing are paid (see Paying). If the player went bankrupt, the turn ends.
6. **Doubles:** roll again (pending `preRoll` again, so selling is allowed again), with no cap.
   Whenever **anyone** rolls doubles, every Bust-badge player who has received less than $2,000
   charity since going bankrupt gets $1,000 from the Bank.
7. Otherwise the player gets pending `turnEnd`: the same voluntary actions except selling shares
   (build, mortgage, unmortgage, redeem, raid, declare), then `endTurn`. Play passes to the left
   (seat + 1). A player with `skipTurns > 0` loses that turn (counter decremented, event `skipTurn`).

### Spaces

- **Company space:** if you already hold shares of that company, the Bank pays you the printed
  dividend × the shares you held on landing. Then either buy any number of that company's shares
  at the post-move price (`buyShares { company, shares >= 1 }`, one purchase) or `decline`, which
  **draws a Hustle card**.
- **Board Meeting:** `attend` = buy 1 share at the board price, roll one die, and receive
  roll × (all your shares of that company, including the new one) additional shares (capped by the
  Bank's supply). No dividend. `decline` draws a Hustle card.
- **Deed:** unowned: `buyDeed` at its price, or `decline` and it goes to **auction** (start $750,
  the lander may not bid). Owned by another player: pay the lease (stories capped at 4) × the
  owner's multiplier, unless the deed is mortgaged or **you own the single tallest building**
  (strictly more stories than any building of any other owner; ties exempt nobody). Your own deed:
  nothing.
- **Trophy Shop** (if trophies remain in the Bank): `buyTrophy { trophy }` for $2,000, or `decline`
  and the first unsold trophy goes to **auction** (start $1,500, the lander may not bid).
- **Open Market:** buy any number of shares of any companies at board price (`buyShares`
  repeatedly), then `done`. Bank only.
- **Hustle:** draw a card.
- **Market Meltdown / Middleman's Cut:** pay $10 per share you hold (all companies) to the Jar.
- **Audit Day:** pay 20% (rounded down) of cash + unmortgaged deeds at list (price + stories ×
  per-story price) + unhocked trophies at $2,000 each, to the Jar. Shares are not taxed.
- **Jackpot Jar:** take the whole Jar (landing only).
- **Payday:** $1,000; choose the direction of your next move.
- **High Roller Lounge:** `bankBet { stake }`: you roll two dice, then the Bank rolls two; higher
  wins (ties re-roll); a win is paid by the Bank, a loss goes to the Jar. Or `challenge
  { opponents, stake }`: each invited opponent (in seat order) accepts or declines (`respond`); an
  opponent who cannot cover the stake declines automatically. Everyone in rolls two dice, highest
  takes the pot (each other player pays the winner the stake; ties for the top re-roll). Or
  `decline`. Stakes are money, 1..your cash.
- **Showdown:** `challenge { opponents, stake }`: the chosen opponents **must** play. Everyone
  rolls one die (ties for the top re-roll); every other participant owes the winner the stake (paid
  through the normal debt process, so it can force sales or bankruptcy). Stake 1..challenger's
  cash, money only. Or `decline`.

### Auctions

Bidding goes round the table from the lander's left, skipping the lander. Each bidder either
`bid { amount }` (first bid at least the start price, then at least high + $50, never above their
cash) or `pass` (out for good). Players who cannot afford the minimum are dropped automatically.
The last bidder standing pays the Bank; with no bids the item stays unsold. Cash only.

### Paying debts, forced sales, bankruptcy

Every payment that might fail is a **debt** `{ from, to (seat | bank | jar), amount, reason,
waivable }` queued and processed in order:

- If the debtor holds a **Loophole** and the debt is a fine, fee or tax (`waivable`), they decide
  (pending `raise`): `useLoophole` (pay nothing, card returns to the deck) or pay.
- If cash covers it, it is paid immediately.
- If cash plus everything they could raise (`liquidationValue`) cannot cover it, the debtor goes
  **bankrupt** right away.
- Otherwise pending `raise`: `sellStock` (forced sale at the company's **lowest** board price),
  `mortgage`, `hock` (a trophy, $1,000), and `pay` once cash covers it (paid automatically as soon
  as cash covers it when no Loophole choice exists).

**Mortgage:** value = half the deed price + half the stories' cost; no leases and no tax while
mortgaged; no building on it; lift it for value + 10% (rounded up). **Hock:** $1,000 per trophy,
only while raising cash; redeem any time on your turn for $2,200; hocked trophies are not taxed.

**Bankruptcy:** all cash, shares, deeds (stories return to the box), trophies and keeper cards
go back to the Bank (creditors get nothing); the pawn goes back to its home base; the player wears
the Bust badge for the rest of the game and keeps playing (charity, see Turn step 6). Any further
debts of that player are dropped.

### Hustle cards

Our wording is in `src/cards.ts`. Effects (fines go to the Jar; "waivable" = Loophole works):

| id | Title | Effect |
|---|---|---|
| regatta | Smooth Sailing | +$1,000 |
| photoFinish | Photo Finish | +$1,500 |
| elbows | Elbows on the Table | duel: Arm Wrestle vs 1 opponent, $1,000 |
| serialBluffer | Serial Bluffer | duel: Bluff Poker vs 1 opponent or all, $1,000 |
| gala | Gala of Generosity | give the Bank half (rounded down) of cash, of each holding, of trophies and of deeds |
| golfCarts | Carbon Footprint | pay $1,000 fine, or Push-Up Penance (fail = pay the fine) |
| goodTiming | Suspiciously Good Timing | pay $1,000 fine, or skip your next turn |
| knuckles | Bare-Knuckle Boardroom | duel: Knuckles vs 1 opponent, $2,000 |
| roommate | Old Roommate | buy any number of Skyhigh Air shares at $30 |
| allThumbs | All Thumbs | duel: Thumb War vs 1 opponent, $500 |
| raider | Corporate Raider | keeper: on your turn buy some or all of one opponent's shares (any companies) at each company's lowest board price, paid to that opponent |
| mismatchedSocks | Mismatched Socks | skip your next turn, or pay $750 fine |
| unblinking | Unblinking Ambition | duel: Staring Contest vs 1 opponent, $1,000 |
| lostWallet | Good Samaritan | +$1,000 |
| companySong | Company Song | One-Foot Anthem (fail = skip your next turn), or skip your next turn |
| loophole | Loophole | keeper: cancels one fine, fee or tax |
| softLanding | Soft Landing | sell all your Blandco shares at $58 |
| memoryLane | Memory Lane | duel: Alphabet Chain vs 1 or more opponents, $1,000 |
| doubleOrNothing | Double or Nothing | optional: pick a holding, coin flip: heads lose it all, tails double it (capped by supply) |
| jetpack | Jetpack Rental | move to any space; it is resolved as a landing (needle, effect), no Payday for passing |
| lever | Hand on the Lever | move the needle 20 up or down (your choice) |
| badHaircut | Bad Haircut | sell all of your most valuable holding (at board price) at its lowest board price |
| switcheroo | Switcheroo | swap everything with the player on your left (cash, shares, deeds, trophies, keepers, pawn, home base, badge, charity, skip counter, used pill) |
| earlyPayday | Payday Came Early | +$1,000 |
| rockPaperShares | Rock, Paper, Shares | duel: Rock-Paper-Scissors vs 1 opponent, $1,000 |
| surpriseDividend | Surprise Dividend | +$1,000 |
| towed | Valet Trouble | pay $500 fine |
| rumourMill | Rumour Mill | needle Up 5 |
| coldFeet | Cold Feet | needle Down 5 |
| perfectTiming | Perfect Timing | optional: sell all of one holding at its highest board price |
| officePool | Office Pool | +$1,000 |
| viralCat | Viral Video | +$1,000 |

Draw from the top; non-keepers go to the bottom; keepers are held face up (public) until used,
then go to the bottom. A **duel** card asks the drawer to `challenge { opponents }` (no stake; the
card sets it), then a **dare** starts (next section). In a duel each loser pays each winner the
stake (as debts); with no winners or no losers (a draw) nothing is paid. Penance cards use
`choose { option }` with the card's options (`pay` / `skip` / `penance` / `perform`).

### Dares (real-time mini-games)

When a card starts a mini-game the engine sets pending `{ kind: "dare", seat: HOST, dare }`,
`dare = { id, kind, mode: "duel" | "penance", challenger, participants, stake, failPenalty, card,
seed, timeLimitMs }`. The turn engine waits; only the host may then submit
`{ type: "dareResult", winners: number[] }` (seats; `applyAction(state, HOST, ...)`, HOST = -1).
Duel: losers = participants not in winners; each loser owes each winner `stake`. Penance: the
challenger succeeded iff they are in `winners`; on failure `pay` adds a waivable fine of `stake`
to the Jar, `skip` adds a skipped turn.

The mini-games themselves are NOT part of the turn engine. Each lives in
`src/minigames/<kind>.ts` as a deterministic fixed-step simulation (`MiniGame` interface in
`src/minigames/types.ts`): `init(players, seed)`, `parseInput(raw)` (validates untrusted input),
`input(state, p, input)`, `step(state)` (one tick = `TICK_MS` = 50 ms), `timeout(state)`,
`view(state, p)` (hides secrets), `bot(state, p, level, rng)`. Participant index p is the position
in `dare.participants` (0 = challenger). `registry.ts` wraps them as sessions
(`startSession`, `sessionInput`, `sessionStep`, `sessionBots`, `sessionView`, `sessionWinners`)
and `simulateDare(dare, levels)` runs a whole dare with bots (used when every participant is a
bot, and in tests). Every game has a hard tick cap (`maxTicks`); `dare.timeLimitMs` = cap × 50 ms
+ 5 s grace.

| kind | Players | Inputs | How it plays | Win | Timeout result |
|---|---|---|---|---|---|
| armWrestle | 2 | `pull {amount}` = absolute drag distance along the arm (scrubbing back and forth) | 3 s countdown, then each tick power = pull (capped 30/tick) × stamina factor; stamina drains with power, recovers at rest; angle moves by the power difference | angle reaches ±100 (pin) | whoever is ahead by > 5, else draw |
| thumbWar | 2 | `move {x}`, `pin`, `wiggle` | thumbs slide at limited speed; `pin` works if within 0.1 and not cooling down (miss = cooldown); pinned player escapes with 10 wiggles (1 per tick) | hold a pin 1.5 s | more total pin time, else draw |
| knuckles | 2 | `strike`, `feint` (attacker), `dodge` (defender) | wind-up 450 ms (strike) or 200 ms (feint), indistinguishable to the defender; dodge a strike = attack passes; dodge with nothing coming or during a feint = flinch, free hit; no strike within 3 s = attack passes | 5 hits | more hits, else draw |
| staringContest | 2 | `hold`, `release`, `moved` | press and hold during the 3 s countdown; afterwards any release or reported movement/click/key is a blink; seeded distractions appear | the other blinks first (or isn't holding at go) | draw (30 s) |
| bluffPoker | 2-4 | `bid {count, digit}`, `challenge` | each sees only their own 8-digit serial; bids must rise (count, then digit rank 2..9, 0, 1); when all others challenge in a row, reveal; 15 s per turn (timeout = challenge, or opening bid) | true bid: bidder; false: everyone else | resolve the standing bid, else draw |
| alphabetChain | 2-4 | `pick {word}` | on your turn recite the hidden chain word by word from 4 options per letter, then add the next letter's word from 3 options; 8 s per pick; a miss knocks you out | last one standing | everyone still in (draw if nobody out) |
| rps | 2 | `throw {hand}` | hidden throws, 5 s per round, no throw = round lost, ties replay | first to 2 | more round wins, else draw |
| pushUp | 1 | `tap` | 2 s countdown, 10 s to tap 50 times (one tap counted per tick) | 25 push-ups | fail |
| oneFootAnthem | 1 | `lean {x}` (-1..1) | an unstable tilt with growing seeded gusts; lean to counter; 12 s anthem | stay up | success if still standing |

Bot strategies (per level easy/normal/hard): arm wrestle = pull strength and stamina pacing;
thumb war = chase/flee, pin and wiggle rates; knuckles = feint rate, reaction delay (3-10 / 3-8 /
4-7 ticks), miss chance; staring = blink hazard per tick (doubled on distraction ticks); bluff
poker = binomial estimate from its own serial only, with noise; alphabet = per-word recall
accuracy 90 / 95.5 / 98.5%; rps = random / beat-most-frequent / beat-the-switch; push-up = tap
rate; anthem = PD controller with noise. Bots receive the full mini-game state on the host but
each strategy uses only what that player could know.

### Declaring victory and the Bitter Pill

- **Net worth** = cash + shares at board price + property cash-out + trophy cash-out.
  Property cash-out, per unmortgaged deed: (3× / 5× / 10× / 15× its price, by how many
  unmortgaged deeds you own: 1 / 2 / 3 / 4) + the stories' cost. Trophy cash-out per unhocked
  trophy by count: 1 = $5,000, 2 = $7,500 each, 3 = $10,000, 4 = $12,500, 5 = $15,000, 6+ =
  $20,000 each. Mortgaged deeds and hocked trophies count zero.
- On your turn (`preRoll` or `turnEnd`), with net worth ≥ **$100,000** (`config.target`), you may
  `declare`. The other players who still hold their pill and have something to lose are asked in
  turn order from your left (pending `pill`): `swallow` or `pass`.
- **Swallow:** the swallower's pill amount = cash + shares at board price + unmortgaged deeds at
  list + unhocked trophies at $2,000. They go bankrupt (Bust badge) and their pill is used. The
  declarer pays the same amount to the Bank, collected automatically: cash, then shares at board
  price (highest-priced company first), then the trophies/deeds whose loss lowers net worth least
  per dollar of list value. If even that is not enough, the declarer goes bankrupt too.
- After each answer the declarer's net worth is re-checked: below the target, the declaration
  fails and the turn continues where it was (or ends if the declarer went bankrupt); otherwise the
  next player is asked. When nobody is left to ask, the declarer **wins**.
- **Stalemate valve:** when `turnCount` reaches `config.maxTurns` (default 600) the game ends and
  the player with the highest net worth wins (`endReason: "stalemate"`).

### House rules (defaults for everything the published rules leave open)

All in `src/constants.ts` (`HOUSE_RULES` and the marked constants) so they can be reviewed and
changed in one place:

1. First player: random from the seed (instead of "who carries the most real cash").
2. 2-4 players; seats get home bases Duchess, Bud, Vinnie, Thaddeus in that order.
3. Bank money is unlimited; shares are integers capped at 1,450 per company.
4. The two unseen deed tables (Penthouse Plaza, Blueprint Bros.) are linear interpolations by
   price through the two known tables, rounded to $10; mortgage = half the price.
5. Trophies 7 and 8 are worth $20,000 each (the six-trophy value).
6. Tallest-building exemption needs a unique owner of the tallest building (ties: nobody exempt).
7. Mortgaged deeds and hocked trophies count zero in net worth, tax, pill amounts and the
   cash-out deed count; the lease multiplier counts all deeds owned.
8. Unbought deeds/trophies always go to auction; minimum raise $50; the trophy auctioned is the
   first unsold one.
9. Declining a Board Meeting draws a Hustle card (like declining a company space).
10. Open Market buys from the Bank only.
11. Showdown and High Roller stakes are money only, capped by the challenger's cash; High Roller
    invitations are accept/decline only.
12. On bankruptcy no creditor is paid (everything goes to the Bank).
13. Bitter Pill: the declarer's payment is collected automatically (see above); players with a
    pill amount of 0 are not asked; pills are answered one at a time in seat order.
14. Doubles: unlimited re-rolls. Stalemate valve at 600 turns.
15. Keepers (Corporate Raider, Loophole) are public. Only those two are keepers.
16. The 8 undocumented Hustle cards: Rock, Paper, Shares; Surprise Dividend ($1,000); Valet
    Trouble ($500 fine); Rumour Mill (Up 5); Cold Feet (Down 5); Perfect Timing (sell one holding
    at its highest price); Office Pool and Viral Video (two more $1,000 windfalls).
17. Payday Came Early pays $1,000 without moving; Hand on the Lever moves the needle 20; Double or
    Nothing is optional; Jetpack Rental resolves the destination space.
18. Switcheroo swaps only the drawer with the player on their left.
19. Gala of Generosity: hocked trophies are given first, then the most recently bought;
    mortgaged deeds first, then the cheapest.
20. Bad Haircut picks the holding with the highest value at the current board price.
21. Physical dares are replaced by the real-time mini-games above; the dropped crude dare became
    Mismatched Socks (skip a turn or pay $750).
22. Free-form trades and side deals between players are not modelled (open item).

## Engine API (`packages/some-up-ship-engine/src/index.ts`)

```ts
export * from "./types"; export * from "./protocol"; export * from "./constants";
export const GAME_META;                                              // id, name, tagline, min/maxPlayers, credit
export const SPACES, HOMES, HOME_ORDER, COMPANIES, COMPANY_IDS, DEEDS, DEED_IDS, TROPHIES, TROPHY_IDS, HUSTLE_CARDS, CARDS;
export function createGame(config: GameConfig): ApplyResult;           // { numPlayers 2..4, seed, target?, maxTurns? }
export function applyAction(state: GameState, seat: number, action: Action): ApplyResult; // throws RuleError; seat HOST (-1) for dareResult
export function isLegal(state: GameState, seat: number, action: Action): boolean;
export function legalActions(stateOrView, seat: number): Action[];    // representative sizes for amounts; [] for dares
export function toAct(state: GameState): number | null;                // seat on the clock, HOST during a dare, null when over
export function viewFor(state: GameState, seat: number | null): PlayerView; // all public except deck order and RNG
export function netWorth(table, seat): number; // + stockValue, taxDue, pillAmount, leaseDue, tallestOwner, liquidationValue, ...
export function priceAt(company, needle): number; lowestPrice; highestPrice; moveNeedle; stripRow; shareCards;
export class RuleError extends Error { code: string }
export function chooseBotAction(view: PlayerView, level: "easy" | "normal" | "hard", rng?: () => number): Action;
export function botDelayMs(lastEvents, prevActorWasBot, rng?): number;
export function mulberry32(seed: number): () => number;
// mini-games
export const MINIGAMES: Record<DareKind, MiniGame>; DARE_NAMES; TICK_MS;
export function startSession(dare): DareSession; sessionInput(sess, seat, raw): boolean; sessionStep(sess): void;
export function sessionBots(sess, bots: { seat, level }[], rng): void; sessionView(sess, seat | null): unknown;
export function sessionWinners(sess): number[]; simulateDare(dare, levels, seed?): number[]; dareTimeLimitMs(kind): number;
export * as minigames from "./minigames";                             // per-game modules, constants and view types
```

The engine is **pure and immutable** (`applyAction` clones the input), deterministic given the
seed (the RNG state lives in `GameState.rngState`), never uses `Math.random`. State flow: a single
`pending` decision (who acts and what kind of decision), a debt queue, and a small continuation
stack (`todo`: `endLanding`, `pillNext`). Bots see only a `PlayerView`. All bot levels are
heuristics well under 1 ms per decision (no search), so every level may run on the Worker.

`PlayerView.pending` tells the client which controls to show; `legalActions(view, seat)` lists the
choices (amount pickers should allow any integer in range: `isLegal` on the server is the exact
check). Events (`GameEvent`) explain each change for animation and the action log.

## Mini-game protocol (summary; the authoritative comments are in `src/protocol.ts`)

- Server -> all: `dareStart { dare, tickMs: 50, startsAt, deadline }` (`startsAt` = now +
  `DARE_LEAD_MS` 2.5 s; `deadline` = startsAt + dare.timeLimitMs).
- Participant -> server: `dareInput { dareId, input }`; validated with `parseInput`; ignored from
  non-participants, for an old `dareId`, or beyond `DARE_MAX_INPUTS_PER_TICK` (4) per player per
  tick. Applied at the current tick.
- Server: advance one `step` per 50 ms of wall time since `startsAt` (catch up lazily on each input
  and on a ~100 ms timer while the dare runs), inject bot inputs (`sessionBots`) for bot seats and
  for away/disconnected humans (normal level).
- Server -> each recipient: `dareTick { dareId, tick, view }` every `DARE_BROADCAST_TICKS` (2)
  ticks with `sessionView(session, seat)`; spectators get `view(state, null)`.
- End: when `state.over`, or at `deadline` (use `sessionWinners`, which applies the timeout
  fallback), send `dareEnd { dareId, winners, reason }`, then apply
  `{ type: "dareResult", winners }` as HOST and broadcast `state`.
- If every participant is a bot, skip the real-time session: `simulateDare(dare, levels)` and apply
  the result after a short pause (about 2 s, so humans see the dare happen).
- Solo mode: the browser does the same with a local 50 ms timer.
- Client input mapping: arm wrestle sends the absolute pointer movement along the arm since the
  last send (about every 50 ms); thumb war sends the thumb's target x (0..1) and taps; knuckles
  taps; staring contest sends `hold` on pointerdown/keydown, `release` on up, `moved` on
  pointermove beyond a few pixels, wheel, key presses or blur; bluff poker/alphabet/rps are
  buttons; push-up taps; anthem sends the lean from pointer/tilt (-1..1) when it changes.

---

## Phase 2: Worker (apps/worker) — built

- Package `@bgo/worker`, Cloudflare Worker named **`boardgamesonline`** (`apps/worker/wrangler.toml`,
  `compatibility_date = "2025-09-01"`), free plan with SQLite-backed Durable Objects. `[vars]` has
  only `ALLOWED_ORIGINS = "http://localhost:5173"`; production origins are passed at deploy time.
- Files: `src/index.ts` (routing, CORS), `src/env.ts`, `src/util.ts` (room codes, `sanitizeText`,
  `validPlayerId`, origins), `src/some-up-ship/room.ts` (`SusRoom`), `src/some-up-ship/lobby.ts`
  (`SusLobby`), `src/some-up-ship/parse.ts` (strict action parser).
- Durable Objects: **`SusRoom`** (one per room code, `idFromName(code)`) and **`SusLobby`** (single
  instance, `idFromName("lobby")`), bindings `SUS_ROOM` / `SUS_LOBBY`, migration tag `v1`
  (`new_sqlite_classes`). Art's `ArtRoom` / `ArtLobby` use migration `v2`, Skyline's `SkylineRoom` / `SkylineLobby` `v3`; Three Tiers' `TiersRoom` / `TiersLobby` use `v5` (`v4` is Life Lanes); the next game takes `v6`.
- Routes (CORS from `ALLOWED_ORIGINS`, comma-separated, `*` allowed; WebSocket upgrades from other
  origins get 403):
  - `GET /` health text.
  - `GET /api/stats` -> `{ games: { "some-up-ship": { playersOnline, joinable } } }` (one
    `SusLobby.stats()` call; a game is omitted if its call fails).
  - `POST /api/some-up-ship/quickplay` body `{ playerId?, fresh?, numPlayers? }` -> `{ code }`.
    Joins the public room with a free bot seat and the most connected humans (reserving the seat
    for 30 s), else creates a fresh 4-seat public room full of bots and starts it at once.
    `fresh: true` always creates one (with `numPlayers`, default 4).
  - `GET /api/some-up-ship/lobby` -> `{ joinable, playersOnline }`.
  - `POST /api/some-up-ship/rooms` body `{ playerId?, isPublic, numPlayers, botLevel? }` -> `{ code }`
    (lobby status; the creator is host and has seat 0 reserved).
  - `GET /api/some-up-ship/rooms/:code` -> `RoomInfo` (404 if missing or a malformed code).
  - `GET /api/some-up-ship/rooms/:code/ws` -> WebSocket (Hibernation API), messages in `protocol.ts`.
  - Bad `playerId` / `numPlayers` (not 2..4) / `botLevel` -> 400.
- Quick play and `playersOnline` only count seated humans with an open socket (`isJoinable`: public,
  lobby or playing, a free bot seat, at least one connected human). Summaries older than 15 min
  are ignored.
- `SusRoom` (same behaviour as the sister project's rooms):
  - Seats 2-4 (`config { numPlayers }` in the lobby, host only), host = creator (reassigned when
    they leave), per-seat bot levels easy/normal/hard (`seatLevel`, `config { botLevel }`; private
    rooms only, also mid-game); public rooms give every bot a random hidden level (re-rolled per
    new bot and on rematch).
  - `hello { playerId, name }` (name sanitized: control/format chars removed, whitespace
    collapsed, max 20 code points; default "Player"). Seating: own seat (also one a bot took over)
    > reservation > any free bot seat (public rooms, or private rooms in the lobby) > spectator.
    Older sockets of the same player are closed (4001).
  - Drop in: `sit` on a bot seat (public rooms any time, private rooms in the lobby or as a
    spectator mid-game); `stand` hands the seat to a bot for good.
  - Drop out: a disconnected human's seat is held `TAKEOVER_MS` (45 s); then public rooms give it to
    a bot (the player can `reclaim` or reconnect), private rooms flag it `absent` and the others
    get `continueWithout { seat }`.
  - AFK: 90 s (`AFK_MS`) for the connected human on the clock (`toAct`), only while at least two
    humans are present; `afkInMs` in `SeatInfo`; `stillHere` or any action resets it; on expiry the
    same public/private handling as a disconnect.
  - Public rooms created with `POST /rooms` auto-start 20 s after a human sits (`AUTOSTART_MS`).
    `rematch` (any seated player, after game over) starts a new game in the same room.
  - `action { action, version }`: seated humans only; `version` must equal the state's version,
    otherwise `error stale` plus a fresh `state`. Actions are parsed strictly (`parse.ts`: known
    type, integers in range, known company/deed/trophy/card ids, distinct seats); `dareResult` from
    a client is `error host_only`. The engine re-validates (`RuleError` code is returned).
  - Every state change broadcasts `state { view: viewFor(state, seat), events }` per connection
    (spectators `viewFor(null)`) and `room` info. Chat max 200 chars, 5 per 10 s.
  - Bots: every level runs server-side (`chooseBotAction`, heuristics well under 1 ms), paced by
    `botDelayMs(lastEvents, lastActorWasBot)`; if a bot action throws, the first legal action that
    applies is played. Bots only move while at least one socket is open.
  - Persistence: `meta`, `state` and `dare` keys in `ctx.storage`; one alarm multiplexes all timers
    (`bot`, `takeover`, `afk`, `autostart`, `resv`, `idle`, `dare`). Timers within
    `ALARM_SLACK_MS` (50 ms) count as due; the pending bot timer is kept as long as the state
    version is unchanged (never re-created on each commit). With no sockets for 10 minutes the room
    deletes its storage and unregisters from the lobby.
- **Dares (server side):** when `state.pending.kind === "dare"`:
  - If every participant seat is a bot: `simulateDare(dare, levels)` at once, then after 2 s
    (`dare` timer) `dareEnd { reason: "simulated" }` and the HOST `dareResult`. No `dareStart` /
    `dareTick` messages for these.
  - Otherwise `startSession(dare)`, broadcast `dareStart { dare, tickMs: 50, startsAt: now + 2.5 s,
    deadline: startsAt + dare.timeLimitMs }`, and run an in-memory loop every 100 ms that steps the
    session to wall-clock time (one `sessionStep` per 50 ms since `startsAt`, `sessionBots` before
    each step for bot seats at their level and for away/disconnected humans at normal), broadcasts
    `dareTick` every 2 ticks (one `sessionView` per distinct seat/spectator, spectators get
    `view(null)`), and saves the session to storage every second.
  - `dareInput { dareId, input }`: only from the seated human of a participant seat for the current
    dare; the session is first caught up to now, then `sessionInput` (the mini-game's `parseInput`
    validates it); at most 4 inputs per player per tick. These messages are not persisted
    individually (no storage write per input).
  - End: when the session is over or the deadline passes, a final `dareTick`, then
    `dareEnd { dareId, winners: sessionWinners(sess), reason: endReason or "timeout" }`, then
    `applyAction(state, HOST, { type: "dareResult", winners })` and the usual `state` broadcast.
  - Eviction safety: a `dare` watchdog alarm (every 5 s, capped at the deadline) and every incoming
    message rebuild the dare from storage if memory was lost, catch the saved session up to wall
    time with bots (lost human inputs simply did not happen), restart the loop, and settle it
    if it is over or past its deadline (verified locally by restarting `wrangler dev` mid-dare).
  - A socket that connects mid-dare gets `dareStart` and the current `dareTick` after `state`.
- Env overrides (strings, ms): `TAKEOVER_MS`, `AFK_MS`, `AUTOSTART_MS`. `TEST_HOOKS = "1"` enables
  the test-only message `{ t: "testCard", card }` (before your own roll: you are put on a declined
  company space with that Hustle card on top of the deck). Set it only for local runs
  (`npm run dev:test -w @bgo/worker` = `wrangler dev --var TEST_HOOKS:1`); never in wrangler.toml or prod.
- Smoke test: `apps/worker/scripts/smoke.mjs` (`BASE`, default `http://localhost:8787`; root
  `npm run smoke`). Delete `apps/worker/.wrangler` first. It checks private-room create/join, name
  sanitizing, host-only start, stale version, rejected client `dareResult` and malformed actions, a
  rock-paper-scissors dare against a bot with human inputs settled end to end (needs `TEST_HOOKS`;
  skipped against a non-local `BASE` without it), bot progress in the private game and in an all-bot
  fresh quick-play game, quick play joining a room with a human, `/api/stats`, `/lobby` and
  input validation. Prints `SMOKE OK`.
- Deploy: from `apps/worker`, `npx wrangler deploy --var "ALLOWED_ORIGINS:<pages origin>"`, with the
  Cloudflare token and account id in the gitignored root `.env`.

## Phase 3: Web (apps/web)

- Package `@bgo/web`, Vite + Preact. `VITE_SERVER_URL` (worker base URL, default
  `http://localhost:8787`) and `VITE_BASE` (default `/`; Pages uses `/boardgamesonline/`).
- Hub at `#/`, registry entry for Some Up Ship (`statsKey: "some-up-ship"`, players from
  `GAME_META`, `Thumb` = a small original SVG of the board ring and needle).
- Screens: Home (name, Quick play, Create private room, Join by code, Solo vs bots with player
  count and per-bot levels, How to play), Room lobby, Game table, Game over. Footer shows
  `GAME_META.credit`.
- Table: the square ring board (original art; companies in their colours), pawns with the home
  base colours, the market strip with the needle, players' panels (cash, holdings, deeds with
  stories, trophies, keepers, Bust badge, pill used), the Jar, the deck, a decision panel driven by
  `view.pending`, and an action log built from events. Animate dice, pawn paths (`move.path`),
  needle moves, money flows, card reveals, auctions and dares.
- Dare overlay per kind (arm wrestle arm, thumbs, fists, eyes, serial-number bids, word chain,
  hands, push-up meter, balance bar), driven by `dareTick` views, sending `dareInput`. Spectators
  and non-participants watch.
- Solo mode runs engine + bots + mini-game sessions in the browser.
- Deployment: `.github/workflows/pages.yml` on push to `main`: `npm ci`, `npm test`, build
  `apps/web` with `VITE_BASE=/boardgamesonline/` and
  `VITE_SERVER_URL: ${{ secrets.BGO_SERVER_URL }}` (a repository **secret** named `BGO_SERVER_URL`;
  never a repo variable, never hardcoded), deploy to Pages.
- Deploy the worker before pushing client changes that depend on new server behaviour.

## Bot level, AFK and away handling

As in the sister project: levels easy / normal / hard; private rooms have a visible room-wide
default level and per-seat levels set by the host; public rooms give every bot a random hidden
level. AFK timeout 90 s for the human on the clock (only when at least two humans are present);
public rooms hand an AFK or disconnected seat to a bot, private rooms flag it `absent` and let
others "continue without them"; a replaced player may `reclaim`. During a dare, an away or
disconnected participant is played by a normal bot.

## Open items

- Free-form trades, side deals and selling trophies/deeds between players are not modelled.
- Counter-offers on High Roller bets, and non-money stakes in Showdown, are not modelled.
- Balance of the mini-game bots against humans is untuned (constants at the top of each file).
- Network latency for knuckles (reaction game) needs testing; the wind-up length is in `KNUCKLES`.

---

## Art

Auction game for 3 to 6 players (id `art`, engine `packages/art-engine`, worker
`apps/worker/src/art/`, web `apps/web/src/games/art/`). Rules inspired by a 1970 board game; the
original title appears only in `GAME_META.credit` and the README credit.

### Rules (authoritative: `packages/art-engine/src/game.ts`, numbers in `constants.ts`)

- Each player starts with $1,500,000 and one painting from the shuffled bank pile of 24, with a
  secret value card (24 cards, `VALUE_CHART`: two forgeries at $0, then $100k to $1M, total
  $10.1M). A painting keeps its card until it is sold to the bank; then both leave the game and the
  value is public. A player knows the value of every painting they own or have owned.
- Turn: roll two dice, move clockwise on the 30-space track (`board.ts`), resolve the space:
  private auction (one of the roller's paintings, picked by the left neighbour when there are
  several, auctioned to the others; money to the owner), buy from the bank at a printed price
  (decline = bank auction without the roller), collect, bank auction (everyone bids), may sell one
  painting to the bank for its value, buy any opponent's painting for $400k, must sell one painting
  for a fixed $350k (value revealed), inherit the top bank painting.
- Auctions are real time: open bid at least $100k, raises at least $50k, the clock opens at 12 s
  and every bid sets it to at least 6 s left; it closes when the clock runs out or nobody else may
  bid (everyone passed or cannot afford the next bid). Passing is final. No bids: the painting
  stays where it was.
- The game ends when the bank pile is empty at the end of a turn (or after `MAX_TURNS` = 400).
  Score = cash + values held; ties share the win.
- House rules (`HOUSE_RULES`): random start spaces and first player; bids above cash are refused and
  bids apply in arrival order; forced-sale values are revealed; the revealed cards are reshuffled if
  the value deck runs out; an unaffordable buy offer goes straight to auction; a forced sale with
  one painting is automatic; doubles give no extra turn.

### Engine API (`packages/art-engine/src/index.ts`)

`createGame({ numPlayers, seed })`, `applyAction(state, seat, action, now)` (pure; throws
`RuleError { code }`; every action takes the caller's clock `now`), `isLegal`, `toAct` (seats that
may act; for an auction the bidders), `auctionActors`, `minBid`, `defaultAction(state, seat)`
(`HOST` = -1 gets `closeAuction`), `legalActions`, `viewFor(state, seat | null)` (hides the deck,
the RNG and every value the viewer has not seen; `unseenValues` for the value chart),
`chooseBotAction(view, level, rng)` (easy / normal / hard, microseconds), `botDelayMs`,
`auctionBotDelayMs`, `animationMs`, `SPACES`, `spaceLabel`, `VALUE_CHART`, `TIMEOUTS`, `GAME_META`.
Actions: `roll`, `buy`, `decline`, `sell { painting }`, `buyFrom { painting }`, `pick { painting }`,
`bid { amount }`, `pass`, `closeAuction` (HOST only, when `now >= auction.endsAt`).

### Protocol (`packages/art-engine/src/protocol.ts`)

Same messages and HTTP routes as Some Up Ship (`/api/art/quickplay`, `/lobby`, `/rooms`,
`/rooms/:code`, `/rooms/:code/ws`; `numPlayers` 3..6; `"art"` in `/api/stats`). Differences:
`state { view, events, now }` carries the server clock so clients can correct the auction countdown
for clock skew (the client keeps the largest of the last 8 `now - receivedAt` samples, also from
`pong { now }`); there are no dare messages.

### Worker room (`ArtRoom`) and timers

Seats, hosts, quick play, private rooms, drop-in/drop-out, reclaim, rematch, chat, idle cleanup and
lobby reporting are the same as `SusRoom`. One alarm multiplexes all persisted timers (timers within
`ALARM_SLACK_MS` = 50 ms are due):

- `auction` at `auction.endsAt`: `applyAction(state, HOST, closeAuction, max(now, endsAt))`. It is
  re-derived from the absolute `endsAt` on each commit. A human action that arrives after `endsAt`
  but before the alarm first closes the auction (the late bid then fails with `auction_over`).
- `abot` (one per bot seat in `auctionActors`), keyed by the state version: after every state change
  each bidder gets a fresh `now + auctionBotDelayMs(view, now, rng)`; while the version is unchanged
  the pending timer is kept (never re-created per commit). On fire: `chooseBotAction` (null = nothing;
  a rejected bid falls back to `pass`).
- `bot` for the bot seat on a single-seat decision, paced by `botDelayMs(lastEvents, lastActorWasBot)`.
- `turn`: decision timeout of the human on the clock (`TIMEOUTS`: roll 30 s, decisions 45 s, pick
  30 s; env `AFK_MS` overrides all), keyed by the state version, applies `defaultAction`. Not used
  for a lone connected human among bots; used for an away/disconnected human. Two timeouts in a row
  mark the player away: public rooms hand the seat to a bot (reclaimable), private rooms flag it
  `absent` for "continue without them". `afkInMs` in `SeatInfo` is this timer.
- `takeover`, `autostart`, `resv`, `idle` as in `SusRoom`.

Bids and passes race: they apply in arrival order, and a bid/pass whose `version` is stale is
accepted as long as it was sent during the same auction (`version >= auctionSince`, the version at
which the auction opened); the engine still rejects a bid that no longer beats the high bid
(`bid_too_low`). Other stale actions get `error stale` plus a fresh state.

Smoke test: `apps/worker/scripts/smoke-art.mjs` (`npm run smoke:art`, `BASE=<url>`): private room
with two humans and a bot playing turns and live auctions in which both humans bid (racing bids),
secrets audit of every human and spectator view, all-bot quick-play game, quick play joining a
human, stats and validation. Prints `SMOKE OK`.

### Web (`apps/web/src/games/art/`)

Routes `#/art`, `#/art/room/CODE`, `#/art/solo?n=3..6&levels=easy,normal,...`. White-cube gallery
look scoped under `.art`. The table: the 30-space ring (9 x 8 grid) with pawns and dice, the centre
"stage" with the current lot in large (wall-label caption, high bid and countdown), the auction
panel (quick bids, custom amount, pass, bidder statuses, bid feed, optimistic highlight of your own
bid), decision panels for every pending kind, player collections (own values, "?" otherwise), a
lightbox with the full image and museum link, the value chart, the sale record and toasts. Solo
mode runs the engine and bots in the browser with the same timers (turn decisions in a Web Worker,
auction moves chosen at fire time). Debug hook `window.__art` (`state`, `view`, `act`, `load`,
`ctrl`, `autopilot(on)`, `debug { delayScale, autopilot }`, `animScale`). Paintings: `paintings.ts`
(24 public-domain works, CC0 images from the Art Institute of Chicago and the Cleveland Museum of
Art) and `public/art/pNN.jpg` / `pNN-t.jpg`.

---

## Skyline

City-building property game for 2 to 6 players (id `skyline`, engine `packages/skyline-engine`,
worker `apps/worker/src/skyline/`, web `apps/web/src/games/skyline/`). Unofficial recreation of the
rules of a 2009 board game; the original title appears only in `GAME_META.credit` and the README
credit. District names, colours, card wording and all art are our own ("Lucky break" cards, the
"Rent pass", the "Lockup", the "Skyline Tower").

### Board data (`packages/skyline-engine/src/data.ts`)

All board numbers live in this one file, and the engine reads nothing else: `GROUPS` (8 colour
groups), `DISTRICTS` (22: group, price, land rent, residential / industrial block cost, skyscraper
cost, rent for 1..8 blocks), `SPACES` (40 track spaces clockwise from Start), `GO_WAGE` ($2M),
`LUCKY_CARDS` (25), `BUILD_ODDS`, `HAZARDS` / `BONUSES` / `HAZARD_SIZE`, `SUPPLY`. The track order,
prices, rents, costs, wage, tax and card effects follow the published game; every assumption is
listed under "Skyline: assumptions" below. Rule numbers (starting cash $37.7M, fines, stadium and
tower cost, timers) are in `constants.ts`.

### Rules (authoritative: `packages/skyline-engine/src/game.ts` and `rules.ts`)

- Turn: roll two dice and move clockwise; passing or landing on Start pays the wage plus $1M per
  stadium owned. Doubles roll again after the build phase; a third doubles in a row goes straight to
  the Lockup.
- Unowned district: buy it at its price, or it must go to auction (also when you cannot afford it).
  Auctions are live: a fixed 50 s clock, bids from $10k and in $10k steps, anyone (the lander too)
  may bid; passing is final; it ends when the clock runs out or nobody else may bid. No bids: the
  district stays unowned. Another player's district: pay its rent value (the rent pass skips one
  payment). A district with a railroad: after any rent you may jump to any other railroad district
  and resolve it.
- Rent value: land rent with no counting blocks, else `rent[blocks - 1]`; residential blocks do not
  count under a hazard. A skyscraper doubles every district of its group; the owner's Skyline Tower
  doubles all their districts; the two never stack (x2 at most). Mortgaged districts charge nothing.
- Build phase (`build` pending): press the Build button once per roll (`pressBuild`): 1, 2 or 3
  blocks, or a railroad (`BUILD_ODDS`). Blocks go on your own districts (residential or industrial,
  at most 8 per district, from the box supply). Stadium ($2M; two districts of a group; one per
  group; 2 in the game), skyscraper (whole group; 5 in the box) and the Skyline Tower ($7M; two
  whole groups; 1) may be built in the build phase without the button. Also: remove a hazard from
  your district ($500k per hazard block), mortgage (receive the current rent value) and buy back
  (pay the amount received), up to 3 timed deals per roll, then `endTurn`.
- Planning spaces offer one hazard and one bonus building (dump / park, prison / school, sewage /
  water tower, power plant / wind farm). Hazards (2, 3, 3, 4 blocks) go on a rival's or an unowned
  district, bonus buildings on yours or an unowned one; a district with one may not take the other.
- Industry tax ($2M) only if you own industrial blocks; a tax waiver card is used automatically.
  Auction spaces: put any unowned district up for auction. Rest stop: take the rent pass.
- Lockup: pay $500k, use an exit card, or try for doubles (three tries, then pay and move). Rent and
  building go on while inside.
- Debts: a player who owes more than their cash must raise it (`raiseFunds`: mortgages, deals) or
  is bankrupt: to a player, everything goes to the creditor; to the bank, districts return unowned.
- End: when all but one player are bankrupt, or after the room's round limit (`ROUND_OPTIONS`:
  0 = no limit, 10, 20 default, 30), with a 1500-turn valve. Score = cash + rent value of every
  unmortgaged district; ties share the win.

### Engine API (`packages/skyline-engine/src/index.ts`)

`createGame({ numPlayers, seed, rounds })`, `applyAction(state, seat, action, now)` (pure; throws
`RuleError { code }`), `isLegal`, `toAct` (bidders in an auction, `deal.to` for an offer),
`timedEndsAt` (auction or offer deadline), `defaultAction` (HOST = -1 gets `timeUp`),
`legalActions`, `legalSpecials`, `legalPlans`, `cardTargets`, `blocksLeft`, `rentValue`, `worth`,
`viewFor(state, seat | null)` (drops the deck and RNG), `chooseBotAction(view, level, rng)`
(easy / normal / hard, well under 1 ms), `botDelayMs`, `auctionBotDelayMs`, `animationMs`.
Actions: `roll`, `payFine`, `useCard`, `buy`, `decline`, `bid`, `pass`, `timeUp`, `pick`, `skip`,
`plan`, `choose`, `taxi`, `payRent`, `usePass`, `jump`, `pressBuild`, `build`, `railroad`,
`removeHazard`, `special`, `mortgage`, `unmortgage`, `propose`, `accept`, `reject`, `cancel`,
`endTurn`. Tests: `test/rules.test.ts` (rules and every card), `test/sim.test.ts` (whole games,
legality of all listed / default / bot actions, view secrecy, hard beats easy, bot timing).

### Worker (`SkylineRoom`, `SkylineLobby`, migration `v3`)

Routes `/api/skyline/quickplay`, `/lobby`, `/rooms` (`numPlayers` 2..6, `botLevel`, `rounds` in
`ROUND_OPTIONS`, else `bad_rounds`), `/rooms/:code`, `/rooms/:code/ws`; `"skyline"` in `/api/stats`.
Bindings `SKY_ROOM` / `SKY_LOBBY`. Same seats, hosts, quick play, reclaim, rematch and lobby
reporting as `ArtRoom`; the host may set `rounds` in the lobby. Timers (one alarm, 50 ms slack):
`clock` at `timedEndsAt` (HOST `timeUp`; clients sending `timeUp` get `host_only`), `abot` per bot
bidder (kept while the version is unchanged), `bot` for single-seat decisions and deal answers,
`turn` (roll 30 s, decisions 45 s, build phase 90 s; not for deal answers), `takeover`,
`autostart`, `resv`, `idle`. Bids and passes with a stale version are accepted within the same
auction. Smoke test: `apps/worker/scripts/smoke-skyline.mjs` (`npm run smoke:skyline`,
`BASE=<url>`): private room with two humans and a bot (turns, auctions with both humans bidding, an
accepted deal, the Build button), secrets audit, all-bot quick-play game watched by a spectator,
quick play joining a human, stats and validation. Prints `SMOKE OK`. Note: an all-bot game can sit
in a 50 s auction, so the bot-progress check waits up to 150 s.

### Web (`apps/web/src/games/skyline/`)

Routes `#/skyline`, `#/skyline/room/CODE`, `#/skyline/solo?n=2..6&rounds=0|10|20|30&levels=...`.
Dusk-city look scoped under `.sk` / `sk-`. The table: the 11 x 11 ring board (tile names hidden on
narrow boards), a city plan in the middle drawing every district's buildings, dice and banners;
the action panel (Build button, per-district build / special / hazard removal / mortgage controls,
railroad placement, pickers for planning, cards, auctions and jumps, the deal composer and the deal
answer with its countdown, the live auction panel with quick and custom bids); player panels; a
district info panel with the rent table; the log and toasts; the game-over ranking. Solo mode runs
the engine and bots in the browser (bots in a Web Worker). Debug hook `window.__sk` (`state`,
`view`, `act`, `load`, `ctrl`, `autopilot(on)`, `debug { delayScale, autopilot }`, `animScale`).

### Skyline: assumptions

Data that could not be checked against the published game, and rules decisions of our own:

- **Build button odds** (`BUILD_ODDS`): 1 block 35%, 2 blocks 30%, 3 blocks 20%, railroad 15%. The
  original unit is electronic and no odds were found. The "Budget day" card uses the same odds.
- **Hazard and bonus building counts** (`SUPPLY.hazards` / `bonuses`): 4 of each kind.
- **Second industry tax** (space 38): $2M, same as space 4 (the printed amount was not legible).
- **Block supply** counted in blocks (21 residential, 40 industrial: the totals of the 1/2/3-block
  pieces in the box), not in individual pieces.
- **Auctions**: a fixed 50 s clock (bids do not extend it); anyone may open, including the lander;
  $10k minimum opening bid and raise; no bids leaves the district unowned.
- **Deals**: proposed only in your own build phase or while raising funds, at most 3 per roll, 50 s
  to answer; buildings stay on traded districts; no trading of cards.
- **Game length**: a round limit chosen per room (default 20) stands in for a time limit.
- **Bankruptcy to the bank**: districts return unowned, blocks / stadiums / skyscrapers / the tower
  go back to the box, hazards, bonus buildings and railroads stay.
- **Cards**: the tax waiver is used automatically; the cab ride is offered after a normal roll
  only (not in the Lockup); "Earthquake" with no rival bonus building lets you build a hazard of your
  choice instead; "every player gives you" cards take only what each can pay.
- **House rules** (`HOUSE_RULES` in `constants.ts`): random first player; at most one hazard and
  one bonus building per district (never both); land rent when only hazard-cancelled residential
  blocks stand; skyscraper / tower doubling follows the buildings, never stacks; the rent pass
  cancels one payment; mortgaged districts score 0; specials without pressing the Build button;
  mortgages, buy-backs and deals only on your own turn or while in debt.

## Life Lanes

Spin-and-move life game for 2 to 4 players (id `life-lanes`, engine `packages/life-lanes-engine`,
worker `apps/worker/src/life-lanes/`, web `apps/web/src/games/life-lanes/`). Unofficial recreation
of the rules of a 2007 life-themed board game with an electronic tracker; the original title
appears only in `GAME_META.credit` (game footer) and the README credit. The tracker is called the
"Life Pad". Careers, job titles, card texts, house and car names and all art are our own.

### Data file

**Everything printed on the board, the cards or the career table is in one file:
`packages/life-lanes-engine/src/data.ts`.** It has four parts: (1) numbers, (2) the 24 careers,
(3) the board (`TRACKS`: the ring and each section's track, space by space, plus our drawing
coordinates), (4) the 84 LIFE cards. The engine only reads its exports. The board, the careers
(salaries and d/P/c requirements) and all 84 LIFE cards are verified against photos of the
published game; items still marked `PLACEHOLDER` are listed below. Tests check the printed
special-space counts, the ring, the forks and the minimum spacing of the drawn spaces.

### Rules (authoritative: `src/game.ts`, numbers in `src/data.ts` and `src/constants.ts`)

- Setup: on their first turn each player picks a career (step 1, $5,000) and a START space. The
  first player is random (seeded); a year is one turn for everyone, the host sets the number of
  years (3..30, default 10; quick play 8; the rulebook suggests 10, 15 or 30, at least 10).
- Turn start (the Life Pad): assets age (houses +6 %, cars depreciate; a luxury car becomes a
  classic at 15 years and then gains $5k a year), salary is paid (minus 10 % per child, max 40 %,
  and 10 % per car; the first turn pays just the $5,000 starting salary, no extra bonus), 10 %
  interest on a negative balance, then per-turn LIFE: married +1,500, +350 per child, +100 per
  house, +100 economy car, +200 luxury car.
- Then spin 1..10 (+1 economy car, +2 luxury car) and move, or jump to any START space (the turn
  ends there, nothing resolves).
- Board (verified from photos): a central ring links the four STARTs (clockwise Love It, Live It,
  Learn It, Earn It). After each START come blank ring spaces of that START's section (Love 2,
  Live 3, Learn 3, Earn 2). From a START a player goes on round the ring (the default) or into the
  section's track; the track forks at two junctions (plain blank spaces), the branches join again,
  and the track ends on the last ring space before the next START. So a section is the short ring
  path or the long track, both leading to the next START. Branches: Earn It promotion lane /
  venture lane, then a short cut / big venture lane; Learn It degree lane / new career lane, then a
  short cut / Ph.D lane; Live It travel lane / Good Times lane, then auction lane / short cut;
  Love It wedding lane / short cut, then baby lane (ending at STOP Try for a Baby) / twins lane.
  At every fork the player chooses (`route` pending; each branch's first space carries a `route`
  name shown on the buttons).
- Red spaces stop the move and resolve; pink spaces resolve when passed or landed on; others only
  when landed on. Blank and START spaces draw a LIFE card: the event for the section of the space.
- Spaces: +1 / +2 Promotion (a "c" step needs CHANCE 1 or 2; on +2 a CHANCE 0 gets one more try;
  a missing degree / Ph.D or the top step leaves the salary where it is, no LIFE card),
  Business Venture / Auction (stake $10k..$100k in steps of $10k; CHANCE 1/2 doubles, 0 loses;
  decline = LIFE card), Pay Tuition (pink; $20,000 at the start of the degree lane, $10,000 at the
  start of the Ph.D lane; always paid), Earn a Degree (pink, +2,000 LIFE, every time), STOP Earn a
  Ph.D (+3,000 LIFE, +1 promotion, every time), May Choose a New Career (switch at the same step,
  requirements apply), STOP Pay Travel Expenses ($20,000), Good Times (+1,000 LIFE) and Awesome
  Adventure (+5,000 LIFE), STOP Get Married (others pay $1,000 each, +3,000 LIFE; anniversary when
  already married: $500 each, +3,000 LIFE), STOP Try for a Baby (CHANCE 0 none, 1 baby, 2 twins),
  Baby Boy, Baby Girl, Twins (max 2 babies a year and 9 in all; each other player pays $500 per
  baby and the parent gets +350 LIFE once per child, on top of +350 per child every turn), House
  ($200k / $500k / $1M, max one of each) and Car ($10k / $50k, max one of each): buy, sell at the
  current value, or decline for a LIFE card. Lottery: the lander picks 3 numbers of 1..10, every
  other player 1 (no sharing), the wheel spins until a picked number comes up (there is always a
  winner); the Life Pad first settles on a random prize (a whole number of thousands, uniform in
  $25,000..$140,000, from the game RNG, shown before anyone picks), which grows $20,000 with every
  spin nobody wins.
- LIFE card effects (`Effect` in `data.ts`): cash, LIFE (either sign), +1 promotion, move the salary
  back one step, lose one year's salary, go to a section's START (the move ends), every other
  player gains/pays, every player gains LIFE, cash per child, adopt twins, restart in a new career,
  and "choose another player" (`target` pending: only players who already took a turn, optionally
  only those with children; the effect happens to them, optionally moving their pawn to yours).
  When nobody can be chosen the card is put away and another card is drawn.
- End: after the last year every house and car is sold at its current value, money converts to
  LIFE at the secret rate ($80..$120 per point, drawn at the start; savings round down, debt rounds
  up against you), most LIFE wins, ties share. `viewFor` hides the rate (null) until game over, plus
  the deck order and the RNG.

### Engine API (`packages/life-lanes-engine/src/index.ts`)

`createGame({ numPlayers, seed, years? })`, `applyAction(state, seat, action)` (pure, no clock;
throws `RuleError { code }`), `isLegal`, `toAct`, `defaultAction` (spin, first route option,
keep career / first restart option, decline, first target, lowest free lottery numbers),
`legalActions`, `viewFor(state, seat | null)`, `chooseBotAction(view, level, rng)` (easy / normal /
hard; well under 1 ms), `botDelayMs`, `animationMs`, `ANIM_MS`, data and rules helpers. Actions:
`setup {career, start}`, `spin`, `jump {start}`, `route {to}`, `career {career}`, `invest {amount}`,
`buy {item}`, `sell {item}`, `decline`, `pick {numbers}`, `target {seat}`.

Bots: easy picks mostly at random; normal values each section (promotion lookahead, degree unlock
value, marriage and children against salary cuts) with noise; hard adds a path value over the next
spaces at forks, jumps to the best START when the gap is worth it, and picks targets (help the
weakest, hurt the leader). At a START, the ring option is valued as the next section. 200-game
4-player check (hard, normal, easy, hard): wins hard 74 / 91, normal 27, easy 8.

### Worker and web

`LifeRoom` / `LifeLobby` (migration `v4`, bindings `LL_ROOM` / `LL_LOBBY`) behave like `ArtRoom`
without auctions: seats 2..4, host config `numPlayers`, `botLevel`, `years`; one alarm for bot,
turn (decision timeout `TIMEOUTS`: 40 s; `AFK_MS` overrides), takeover, autostart, reservations and
idle. Routes `/api/life-lanes/quickplay`, `/lobby`, `/rooms` (`years` validated: `bad_years`),
`/rooms/:code`, `/rooms/:code/ws`; `"life-lanes"` in `/api/stats`. Smoke test
`apps/worker/scripts/smoke-life-lanes.mjs` (`npm run smoke:life-lanes`, `BASE=<url>`; checks that
no view leaks the rate or the deck).

Web routes `#/life-lanes`, `#/life-lanes/room/CODE`, `#/life-lanes/solo?n=2..4&years=&levels=...`.
CSS scoped under `.ll` / `ll-`. The table: the SVG board (discs on track lines, red STOP
octagons, pink pass-through spaces, tap a space for its name), the animated spinner (also used for
CHANCE 0/1/2 and the lottery wheel), the decision panel, the Life Pad (money, LIFE, salary ladder,
family and assets, with floaters; tabs for every player), standings, the "Life story" log, LIFE
card pop-ups, and a game-over sheet revealing the rate. On narrow screens everything stacks under
the board. Debug hook `window.__ll` (`state`, `view`, `act`, `load`, `ctrl`, `autopilot(on)`,
`debug { delayScale, autopilot }`, `animScale`).

### Verified data and remaining assumptions

Verified against photos of the published game: the board space by space (ring and tracks), all 24
careers (salaries and d/P/c requirements), all 84 LIFE cards. Confirmed by the rulebook: CHANCE
spins 0 / 1 / 2; the secret rate $80..$120 ($100 on average); marriage (+$1,000 from each player,
3,000 LIFE, 1,500 a turn) and anniversary ($500 each, +3,000); cars (economy $10k, +1 move, 100
LIFE a turn, loses $1k a year; luxury $50k, +2 moves, 200 a turn, loses $5k a year, classic after
15 years then +$5k a year; each car -10 % salary); houses ($200k / $500k / $1M, one of each, 100
LIFE a turn, +6 % a turn); 10 % debt interest at turn start; car / house / venture / auction
decline = LIFE card; stakes $10k..$100k, 1-2 doubles, 0 loses; children (+$500 from each player,
350 LIFE once, then 350 a turn, -10 % salary each up to 40 %); no first-turn bonus; promotions
that cannot happen do nothing; tuition always paid; degree / Ph.D always pay out; lottery rules;
"choose another player" only among players who took a turn (else draw another card).

Still assumed (marked `PLACEHOLDER` in `data.ts` where it is a number):

- **Spin range 1..10** (the pad has keys 1..10).
- **CHANCE faces 0, 1, 2 equally likely.**
- **Lottery prize**: grows +$20,000 per spin nobody wins (`LOTTERY_GROWTH`, confirmed on the pod by
  the owner). The random starting prize is confirmed from a film of the pod (settled on 119k, 65k, 103k, ~87k; rolling values
  27k..137k); the range $25,000..$140,000 (`LOTTERY_PRIZE_MIN` / `LOTTERY_PRIZE_MAX`) and its
  uniform distribution are our reading of it.
- **Baby gift** $500 per baby: confirmed; the one-time 350 LIFE also applies to adopted twins (a
  LIFE card), which get no gifts.
- **Secret rate** a whole number of dollars, uniform in $80..$120.
- **Ring space counts** 2 / 3 / 3 / 2 after the Love / Live / Learn / Earn STARTs, read from a photo.

### Assumptions and resolved conflicts

- Degree and Ph.D cost: the board prints $20k / $10k on the Pay Tuition spaces at the start of the
  degree and Ph.D lanes; the degree / Ph.D spaces themselves cost nothing. The rules give no
  exemption, so tuition is always paid and the degree / Ph.D LIFE always paid out (holding a Ph.D
  without a degree cannot happen on the board: the Ph.D lane starts after Earn a Degree).
- Ring spaces belong to the section of the START they follow (their LIFE card uses that section's
  event); the last one is also where that section's track rejoins the ring.
- A space whose action cannot happen (already own every house / car on offer, baby cap reached, no
  career to switch to) draws a LIFE card. Promotions are the exception (rulebook): nothing happens.
- Economy and luxury car move bonuses and LIFE add up when a player owns both.
- Debt is allowed for anything (buying, paying, staking); 10 % interest at each turn start.
- Switching careers keeps the step; switching into a "c" step needs a CHANCE success.
- Jumping to a START ends the turn without resolving it.
- Per-turn LIFE: +350 per child every turn (like marriage's +1,500), plus +350 once at birth.
- Unstarted players (before their first turn) still pick a lottery number when someone else lands
  on a lottery space.
- Card effects: "choose another player" effects happen immediately to the chosen player (a pawn
  sent to START or to your space does not resolve that space); a card that moves you ends your
  move; "adopt twins" adds children only when married, and the card's cash / LIFE apply either way;
  "change of heart" restarts in a different career at step 1 and cannot be declined.
- Marriage and baby gifts, anniversary and house / car prices come from the brief's rules digest;
  house and car names are ours.
- Quick play: 4 seats, 8 years. Decision timeout 40 s; then the default action is applied.

## Three Tiers

Property game for 2 to 8 players (id `three-tiers`, engine `packages/three-tiers-engine`, worker
`apps/worker/src/three-tiers/`, web `apps/web/src/games/three-tiers/`). Unofficial recreation of the
rules of Triopoly (Reveal Entertainment); the original name appears only in `GAME_META.credit` and the
README credit. Names, card texts and art are original.

### Board data (`packages/three-tiers-engine/src/data.ts`)

All data is in this file: 58 `DEEDS` (44 cities in 15 colour groups, 12 transport companies in three
kinds, 2 utilities), `BOARDS` (the three tracks: level 1 has 32 spaces, level 2 32, level 3 24),
`CORNERS`, `PAY_DAY` ($300 / $250 / $200 per level), `DEED_SPACE` (where each deed sits), `VARIANT_RULES`,
30 `TRAVEL_CARDS` (each with a list of destinations), 20 `STOCK_CARDS`, `LOTTERY_SEED` (500),
`SHOPPING_COST` (100), `UNMORTGAGE_FEE` (50). Corner indices: level 1 Pay Day 0, Rent a Car 8,
Lottery 16, Elevator 24; level 2 Pay Day 0, Elevator 8, Atlantic City 16, Rent a Car 24; level 3 Pay Day 0,
Rent a Car 6, Las Vegas 12, Elevator 18.

### Rules (authoritative: `src/game.ts` and `rules.ts`)

- Variants: Deluxe (3 levels, $3,500, supply 16 gas / 22 malls / 22 skyscrapers), Standard (levels 1
  and 2, $3,000, level-3 deeds and Travel destinations removed, supply 14 / 18 / 18), Short (level 1
  only, $1,500, no Travel cards so Travel means roll again, the Elevator sends you to the Rental Car
  line, supply 8 / 12 / 12, no doubled rent on a full city). Quick play and public rooms use Deluxe for
  4 or more players, otherwise Standard (`quickplayVariant`).
- Turn: build, sell, mortgage, unmortgage and offer trades only before the first roll of the turn (or
  while raising funds). Roll, move clockwise, resolve the space; doubles roll again without limit.
  Pay Day is automatic (not for Travel-card jumps). Rent is collected automatically.
- Buying: land on an unowned deed and `buy` or `decline`; no auctions, a declined deed stays with the bank.
- Rent: unbuilt = base rent, doubled for a full city; then per building level; transport by number
  owned of that kind; utilities 10x (20x with both) a roll.
- Building (levels 0..5: none, gas, 1 mall, 2 malls, 1 skyscraper, 2 skyscrapers): gas needs only the
  property; malls and skyscrapers need a full city; a mall replaces the gas station and a skyscraper
  replaces malls with no refund; skipping ahead pays for the missing malls plus the skyscraper. Supply
  is limited. Selling gives half the price of the top building.
- Elevator: you must change level. Rent a Car on levels 2 and 3 sends you to the level-1 line: leave with
  doubles, otherwise miss two turns and move on the third; the level-1 corner is just a pass-through.
- Lottery: the fund starts at $500; card and fee losses feed it; a winner takes it and the bank reseeds $500.
- Casinos: Las Vegas (level 3) and Atlantic City (level 2): 1 to 3 rolls at 10x or 100x the dice, even
  wins and odd loses; the net is settled when you stop; losses go to the bank.
- Debt: sell buildings at half price, then mortgage (mortgage = deed value, lifting it = value + $50);
  still short means bankruptcy: assets go to the creditor player, or return to the market for the bank.
- End: last player standing, or after the room's rounds (`ROUND_OPTIONS` 0 / 20 / 40 / 60; 0 = no
  limit) the best net worth (cash + property prices + building costs paid); `MAX_TURNS` is a safety valve.
- Trades: the player on the clock (before rolling, or while raising funds) may propose up to 3 per
  turn: deeds and cash both ways. The other side has 60 seconds (`timeUp` from the HOST seat closes it).
  Buildings stay; mortgaged deeds stay mortgaged.

### Engine API (`packages/three-tiers-engine/src/index.ts`)

Same shape as Skyline: `createGame({ numPlayers, seed, variant, rounds })` -> `{ state, events }`;
`applyAction(state, seat, action, now)`; `RuleError`; `toAct`, `timedEndsAt`, `defaultAction`,
`legalActions`, `viewFor` (hides decks and RNG), `chooseBotAction(view, level, rng)`, `botDelayMs`,
`ANIM_MS`, and rule queries (`rentValue`, `buildPlan`, `sellStep`, `worth`, `liquidation` ...).
Actions: `roll`, `buy`, `decline`, `elevator`, `go` (Travel / transport pick), `gamble`, `stop`,
`foreclose`, `skip`, `build`, `sell`, `mortgage`, `unmortgage`, `propose`, `accept`, `reject`,
`cancel`, `timeUp`. Pending kinds: roll, buy, elevator, pick, gamble, foreclose, raise, deal. Tests:
`test/rules.test.ts` (rules, cards, geometry, money conservation) and `test/sim.test.ts` (whole bot
games with invariants).

### Worker (`TiersRoom`, `TiersLobby`, migration `v5`)

Routes `/api/three-tiers/quickplay`, `/lobby`, `/rooms` (`numPlayers` 2..8, `botLevel`, `variant`,
`rounds`), `/rooms/:code`, `/rooms/:code/ws`; `"three-tiers"` in `/api/stats`. Bindings
`TIERS_ROOM` / `TIERS_LOBBY`. Same seats, hosts, reclaim, rematch and alarm timers as Skyline (`clock`
for the trade offer, `bot`, `turn`, `takeover`, `autostart`, `resv`, `idle`; 50 ms slack). The host
sets variant, rounds, players and bot level in the lobby. Smoke test:
`apps/worker/scripts/smoke-three-tiers.mjs` (`npm run smoke:three-tiers`, `BASE=<url>`).

### Web (`apps/web/src/games/three-tiers/`)

Routes `#/three-tiers`, `#/three-tiers/room/CODE`,
`#/three-tiers/solo?n=2..8&variant=deluxe|standard|short&rounds=0|20|40|60&levels=...`. CSS is scoped
`.tt` / `tt-`; debug hook `window.__tt` (`animScale`, `act`, `load`, `autopilot`). The board is one SVG
of three concentric inset squares (level 1 outside); every track is rotated so its Elevator corner is
bottom-left, which puts the three Elevators on one diagonal drawn as a dashed shaft. Tokens are
numbered seat-colour discs drawn on the level they stand on; city bands, owner dots, hatch for
mortgaged deeds and gas / mall / skyscraper icons are on the cells.

### Three Tiers: assumptions

- The level-2 transcription lists the corners as Pay Day, Elevator, Atlantic City, Rent a Car in the
  direction of play; we follow that order and only the Elevator corners line up, other level-2 corners
  do not sit above matching corners (possible direction ambiguity in the source).
- Powell Street's skyscraper cost is kept at $200 as transcribed (marked uncertain in the source);
  the utilities' mortgage is $100.
- The roller-coaster Stock Market card is a single roll. Card and fee losses go to the lottery fund.
- Owner-initiated auctions (the original lets a player put a property up for auction) are not
  implemented: there are no auctions at all. Bots never propose trades; they only answer them.
- Transferred mortgaged deeds stay mortgaged (the new owner lifts them for value + $50).
- Quick play: 4 seats, 40 rounds; Deluxe for 4 or more players, else Standard.
- Decision timeouts: roll 60 s, other decisions 45 s, trade offers 60 s.
