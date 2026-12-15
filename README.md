# Board Games Online

A small hub of browser board games. Play online in rooms with friends or drop-in bots, or play solo
against bots right in the browser. The web client is a static Vite + Preact site on GitHub Pages; the
server is a Cloudflare Worker with Durable Objects and WebSocket rooms. All names, text and art are
original.

**Play:** https://leozit350.github.io/boardgamesonline/ (coming soon)

This repository is AI generated: AI coding tools were used extensively to build it.

## Games

### Some Up Ship

A satirical roll-and-move game of money and ego for 2 to 4 players. Roll around a 44-space board,
push the market needle up and down to move six company stocks, collect dividends, buy property and
build towers, snap up trophies, gamble at the High Roller Lounge, and take on real-time dares (arm
wrestling, thumb wars, staring contests, bluff poker and more). The first player to reach $100,000
in net worth on their turn can declare victory, unless a rival swallows a Bitter Pill to drag them
back down.

Unofficial fan re-implementation of the rules of Oneupmanship: Mine's Bigger (2013). All names, text and art are original; not affiliated with the original publisher.

### Art

An auction game for 3 to 6 players. Roll around a 30-space gallery track, buy paintings from the
bank, inherit them, sell them, and bid against the clock in live auctions. Every painting carries a
secret value card, and you only know the values of the paintings you own (or owned): two of them are
forgeries worth nothing. When the bank runs out of paintings, cash plus the true value of each
collection decides the winner. Online rooms with drop-in bots, quick play, private rooms, and solo
games against bots in the browser.

Rules inspired by Masterpiece (Parker Brothers, 1970). Unofficial; not affiliated with the original
publisher. The 24 paintings are public-domain works from the Art Institute of Chicago and Cleveland
Museum of Art open-access collections (CC0); the in-game "How to play" page credits each one with a
link to the museum. The board, text and every other graphic are original.

### Skyline

A city-building property game for 2 to 6 players. Roll around a 40-space track, buy districts or
send them to a live 50-second auction, press the Build button every turn to see how many blocks
(or a railroad) you may build, drop hazards such as a dump or a power plant on your rivals'
districts, protect your own with bonus buildings, and crown your colour groups with stadiums,
skyscrapers and the Skyline Tower. Timed deals, mortgages, the Lockup and Lucky break cards. The
richest player after the chosen number of rounds (or the last one standing) wins. Online rooms with
drop-in bots, quick play, private rooms, and solo games against bots in the browser.

Unofficial recreation of the rules of Monopoly City (Hasbro, 2009). Not affiliated with or endorsed
by Hasbro. District names, card text, the board and every graphic are original.

### Life Lanes

A spin-and-move life game for 2 to 4 players. Pick one of 24 careers, then spin through four forking
sections (Earn It, Learn It, Live It, Love It) linked by a ring of START spaces: climb the salary
ladder, earn a degree and a Ph.D, travel, invest in ventures and auctions, marry, raise children,
buy houses and cars, and play the lottery. Every other space draws a LIFE card with a different
event for each section. A pocket "Life Pad" tracks money and LIFE points; at the end everything is
sold and money turns into LIFE points at a secret rate revealed only when the game is over. Online
rooms with drop-in bots, quick play, private rooms, and solo games against bots in the browser.

Unofficial recreation of the rules of The Game of Life: Twists & Turns (Hasbro, 2007). Not
affiliated with or endorsed by Hasbro. All names, card texts, job titles and art are original.

### Three Tiers

A property-trading game for 2 to 8 players on three stacked boards. Three square tracks are drawn
one inside the other (street level outside, top level inside); the Elevator corners line up on one
diagonal and you must change level whenever you land on one. Buy cities, transport companies and
utilities, build gas stations, malls and skyscrapers on whole cities, gamble in Atlantic City and Las
Vegas, play the lottery, draw Travel and Stock Market cards and trade with other players. Three
variants: Deluxe (3 levels), Standard (2 levels) and Short (1 level). Last player standing wins, or
the best net worth after a chosen number of rounds. Online rooms with drop-in bots, quick play,
private rooms, and solo games against bots in the browser.

Unofficial recreation of the rules of Triopoly (Reveal Entertainment, 1996-1998). Not affiliated with
or endorsed by Reveal Entertainment. Names, card texts, the board and every graphic are original.

## Repository layout

```
packages/some-up-ship-engine   Some Up Ship: rules, bots, mini-games and protocol types (pure TypeScript)
packages/art-engine            Art: rules, bots and protocol types (pure TypeScript)
packages/skyline-engine        Skyline: board data, rules, bots and protocol types (pure TypeScript)
packages/three-tiers-engine     Three Tiers: board data, rules, bots and protocol types (pure TypeScript)
packages/life-lanes-engine     Life Lanes: rules, bots, protocol types; all board/card/career data in src/data.ts
apps/worker                    Cloudflare Worker + Durable Objects (one room and one lobby class per game)
apps/web                       Vite + Preact hub and game clients
docs/DESIGN.md                 architecture, rules spec, house rules, protocol
```

## Development

```sh
npm install
npm test           # engine tests
npm run typecheck  # tsc for every package
npm run smoke      # Some Up Ship worker smoke test (needs a running worker)
npm run smoke:art  # Art worker smoke test (BASE=<url> to target another server)
npm run smoke:skyline  # Skyline worker smoke test (BASE=<url>)
npm run smoke:life-lanes  # Life Lanes worker smoke test (BASE=<url>)
npm run smoke:three-tiers  # Three Tiers worker smoke test (BASE=<url>)
```

See `docs/DESIGN.md` for the full design.

## License

See `LICENSE`.
