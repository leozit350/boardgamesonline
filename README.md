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

## Repository layout

```
packages/some-up-ship-engine   rules, bots, mini-games and protocol types (pure TypeScript)
apps/worker                    Cloudflare Worker + Durable Objects (planned)
apps/web                       Vite + Preact hub and game clients (planned)
docs/DESIGN.md                 architecture, rules spec, house rules, protocol
```

## Development

```sh
npm install
npm test           # engine tests
npm run typecheck  # tsc for every package
```

See `docs/DESIGN.md` for the full design.

## License

See `LICENSE`.
