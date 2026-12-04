import { describe, expect, it } from "vitest";
import { HOST, applyAction, auctionActors, chooseBotAction, createGame, defaultAction, isLegal, legalActions, mulberry32, viewFor, auctionBotDelayMs, botDelayMs, type BotLevel } from "../src";
import { T0, checkInvariants, playGame } from "./helpers";

declare const performance: { now(): number };
declare const process: { env: Record<string, string | undefined> };

const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

describe("whole games", () => {
  it("bot games of every size and level mix end with invariants intact", () => {
    let bankEmpty = 0;
    let games = 0;
    for (const n of [3, 4, 5, 6]) {
      for (let seed = 1; seed <= 150; seed++) {
        const levels = Array.from({ length: n }, (_, i) => LEVELS[(seed + i) % 3]);
        const r = playGame(n, seed, levels, seed % 10 === 0);
        expect(r.state.phase).toBe("gameOver");
        checkInvariants(r.state);
        if (r.state.endReason === "bankEmpty") bankEmpty++;
        games++;
      }
    }
    expect(bankEmpty / games).toBeGreaterThan(0.95);
  });
  it("random play (with bots mixed in) never breaks an invariant", () => {
    for (const n of [3, 4, 5, 6]) {
      for (let seed = 500; seed < 530; seed++) {
        const levels = Array.from({ length: n }, (_, i) => (i === 0 && seed % 2 ? "normal" : "random")) as (BotLevel | "random")[];
        const r = playGame(n, seed, levels, true);
        expect(r.state.phase).toBe("gameOver");
      }
    }
  });
  it("many quick random games all terminate", () => {
    for (let seed = 1000; seed < 2000; seed++) {
      const n = 3 + (seed % 4);
      const r = playGame(n, seed, Array.from({ length: n }, () => "random"));
      expect(r.state.phase).toBe("gameOver");
    }
  });
  it("every listed legal action and every default action is accepted; bots only choose legal actions", () => {
    for (const n of [3, 6]) {
      let s = createGame({ numPlayers: n, seed: 77 }).state;
      const rng = mulberry32(3);
      let now = T0;
      for (let step = 0; step < 3000 && s.phase !== "gameOver"; step++) {
        now += 100;
        const seats = s.pending!.kind === "auction" ? auctionActors(s) : [s.pending!.seat];
        for (const seat of seats) {
          for (const a of legalActions(s, seat)) expect(isLegal(s, seat, a, now), JSON.stringify(a)).toBe(true);
          const d = defaultAction(s, seat);
          expect(d).not.toBeNull();
          expect(isLegal(s, seat, d!, now)).toBe(true);
        }
        const seat = seats[Math.floor(rng() * seats.length)];
        const a = chooseBotAction(viewFor(s, seat), LEVELS[step % 3], rng);
        expect(a).not.toBeNull();
        expect(isLegal(s, seat, a!, now), JSON.stringify(a)).toBe(true);
        s = applyAction(s, seat, a!, now).state;
        checkInvariants(s);
        if (s.pending?.kind === "auction") expect(isLegal(s, HOST, { type: "closeAuction" }, s.pending.auction.endsAt)).toBe(true);
      }
      expect(s.phase).toBe("gameOver");
    }
  });
});

describe("bots", () => {
  it("hard beats easy more often than not", () => {
    let hardWins = 0;
    let easyWins = 0;
    for (let seed = 1; seed <= 300; seed++) {
      // 4 players: two hard, two easy, seats rotated
      const levels: BotLevel[] = seed % 2 ? ["hard", "easy", "hard", "easy"] : ["easy", "hard", "easy", "hard"];
      const r = playGame(4, seed, levels);
      for (const w of r.state.winners!) {
        if (levels[w] === "hard") hardWins++;
        else easyWins++;
      }
    }
    expect(hardWins).toBeGreaterThan(easyWins);
  });
  it("auction delays vary and land before the clock runs out", () => {
    let s = createGame({ numPlayers: 4, seed: 1 }).state;
    const rng = mulberry32(1);
    let now = T0;
    let found = 0;
    for (let i = 0; i < 2000 && s.phase !== "gameOver" && found < 30; i++) {
      const p = s.pending!;
      if (p.kind === "auction") {
        const v = viewFor(s, auctionActors(s)[0]);
        const ds = Array.from({ length: 20 }, () => auctionBotDelayMs(v, now, rng));
        expect(new Set(ds).size).toBeGreaterThan(5);
        for (const d of ds) expect(now + d).toBeLessThan(p.auction.endsAt);
        found++;
      }
      const seat = p.kind === "auction" ? auctionActors(s)[0] : p.seat;
      now += 300;
      s = applyAction(s, seat, chooseBotAction(viewFor(s, seat), "normal", rng)!, now).state;
    }
    expect(found).toBeGreaterThan(0);
    expect(botDelayMs([], false, rng)).toBeGreaterThan(0);
  });
  it.skipIf(!!process.env.CI)("every level decides in well under 2 ms", () => {
    for (const level of LEVELS) {
      let s = createGame({ numPlayers: 6, seed: 5 }).state;
      const rng = mulberry32(9);
      let worst = 0;
      let now = T0;
      for (let i = 0; i < 3000 && s.phase !== "gameOver"; i++) {
        const p = s.pending!;
        const seat = p.kind === "auction" ? auctionActors(s)[0] : p.seat;
        const v = viewFor(s, seat);
        const t0 = performance.now();
        const a = chooseBotAction(v, level, rng)!;
        worst = Math.max(worst, performance.now() - t0);
        now += 200;
        s = applyAction(s, seat, a, now).state;
      }
      expect(worst).toBeLessThan(2);
    }
  });
});
