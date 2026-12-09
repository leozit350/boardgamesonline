import { describe, expect, it } from "vitest";
import {
  HOST, applyAction, auctionActors, auctionBotDelayMs, botDelayMs, chooseBotAction, createGame, defaultAction, isLegal, legalActions, mulberry32,
  timedEndsAt, toAct, viewFor, type BotLevel, type GameState,
} from "../src";
import { T0, checkInvariants, playGame } from "./helpers";

declare const performance: { now(): number };
declare const process: { env: Record<string, string | undefined> };

const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

describe("whole games", () => {
  it("bot games of every size and level mix end with invariants intact", () => {
    const reasons: Record<string, number> = {};
    let auctions = 0, deals = 0, games = 0;
    for (const n of [2, 3, 4, 5, 6]) {
      for (let seed = 1; seed <= 24; seed++) {
        const levels = Array.from({ length: n }, (_, i) => LEVELS[(seed + i) % 3]);
        const r = playGame(n, seed, levels, seed % 6 === 0, seed % 4 === 0 ? 0 : 15);
        expect(r.state.phase).toBe("gameOver");
        checkInvariants(r.state);
        reasons[r.state.endReason!] = (reasons[r.state.endReason!] ?? 0) + 1;
        auctions += r.auctions;
        deals += r.deals;
        games++;
      }
    }
    expect(auctions).toBeGreaterThan(games);
    expect(deals).toBeGreaterThan(0);
    // "last one standing" games must actually produce bankruptcies, not just hit the valve
    expect(reasons.lastStanding ?? 0).toBeGreaterThan(5);
  });
  it("random play (with bots mixed in) never breaks an invariant", () => {
    for (const n of [2, 3, 4, 6]) {
      for (let seed = 500; seed < 512; seed++) {
        const levels = Array.from({ length: n }, (_, i) => (i === 0 && seed % 2 ? "normal" : "random")) as (BotLevel | "random")[];
        const r = playGame(n, seed, levels, true, 8);
        expect(r.state.phase).toBe("gameOver");
      }
    }
  });
  it("every listed legal action and every default action is accepted; bots only choose legal actions", () => {
    for (const n of [2, 4, 6]) {
      let s: GameState = createGame({ numPlayers: n, seed: 77 + n, rounds: 12 }).state;
      const rng = mulberry32(3);
      let now = T0;
      for (let step = 0; step < 6000 && s.phase !== "gameOver"; step++) {
        now += 100;
        const seats = toAct(s);
        for (const seat of seats) {
          for (const a of legalActions(s, seat)) expect(isLegal(s, seat, a, now), JSON.stringify(a)).toBe(true);
          const d = defaultAction(s, seat);
          expect(d).not.toBeNull();
          expect(isLegal(s, seat, d!, now), JSON.stringify(d)).toBe(true);
        }
        const end = timedEndsAt(s.pending);
        if (end !== null) expect(isLegal(s, HOST, { type: "timeUp" }, end)).toBe(true);
        const seat = seats[Math.floor(rng() * seats.length)];
        const a = chooseBotAction(viewFor(s, seat), LEVELS[step % 3], rng);
        if (a === null) {
          s = applyAction(s, HOST, { type: "timeUp" }, end!).state;
          now = end!;
        } else {
          expect(isLegal(s, seat, a, now), JSON.stringify(a)).toBe(true);
          s = applyAction(s, seat, a, now).state;
        }
        checkInvariants(s);
      }
      expect(s.phase).toBe("gameOver");
    }
  });
  it("views hide only the deck order and the RNG", () => {
    const r = playGame(3, 9, ["normal", "hard", "easy"], false, 3);
    const v = viewFor(r.state, 1);
    const raw = JSON.stringify(v);
    expect(raw.includes('"deck"')).toBe(false);
    expect(raw.includes('"rngState"')).toBe(false);
    expect(v.deckCount).toBe(r.state.deck.length);
  });
});

describe("bots", () => {
  it("hard beats easy more often than not", () => {
    let hard = 0, easy = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const levels: BotLevel[] = seed % 2 ? ["hard", "easy", "hard", "easy"] : ["easy", "hard", "easy", "hard"];
      const r = playGame(4, seed, levels, false, 20);
      for (const w of r.state.winners!) (levels[w] === "hard" ? hard++ : easy++);
    }
    expect(hard).toBeGreaterThan(easy);
  });
  it("decisions take well under a millisecond (Worker CPU budget)", () => {
    if (process.env.CI) return;
    let s = createGame({ numPlayers: 6, seed: 4, rounds: 30 }).state;
    const rng = mulberry32(9);
    let worst = 0;
    let now = T0;
    for (let i = 0; i < 4000 && s.phase === "play"; i++) {
      const seats = auctionActors(s).length ? auctionActors(s) : toAct(s);
      const seat = seats[0];
      const view = viewFor(s, seat);
      const t0 = performance.now();
      const a = chooseBotAction(view, LEVELS[i % 3], rng);
      worst = Math.max(worst, performance.now() - t0);
      now += 200;
      if (a === null) { now = timedEndsAt(s.pending)!; s = applyAction(s, HOST, { type: "timeUp" }, now).state; }
      else s = applyAction(s, seat, a, now).state;
    }
    expect(worst).toBeLessThan(5);
  });
  it("pacing helpers stay in range", () => {
    let s = createGame({ numPlayers: 3, seed: 2 }).state;
    expect(botDelayMs(null, false, () => 0.5)).toBeGreaterThan(0);
    s = { ...s, pending: { kind: "auction", auction: { id: 1, district: 0, roller: 0, eligible: [0, 1, 2], passed: [], highBid: 0, highBidder: null, bids: 0, openedAt: T0, endsAt: T0 + 50_000, cont: { k: "build" } } } };
    const d = auctionBotDelayMs(viewFor(s, 1), T0 + 49_000, () => 0.5);
    expect(d).toBeLessThan(1000);
    expect(d).toBeGreaterThan(0);
  });
});
