import { describe, expect, it } from "vitest";
import { chooseBotAction, createGame, isLegal, legalActions, mulberry32, viewFor, applyAction, simulateDare, HOST, type BotLevel } from "../src";
import { checkInvariants, playGame } from "./helpers";

declare const performance: { now(): number };
declare const process: { env: Record<string, string | undefined> };

const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

describe("whole games", () => {
  it("bot games of every size and level mix finish without errors", () => {
    let declared = 0;
    let games = 0;
    for (const n of [2, 3, 4]) {
      for (let seed = 1; seed <= 40; seed++) {
        const levels = Array.from({ length: n }, (_, i) => LEVELS[(seed + i) % 3]);
        const r = playGame(n, seed, levels, seed % 4 === 0);
        expect(r.state.phase).toBe("gameOver");
        expect(r.state.winner).not.toBeNull();
        if (r.state.endReason === "declared") declared++;
        games++;
      }
    }
    expect(declared / games).toBeGreaterThan(0.8); // the stalemate valve is a rare fallback
  });
  it("random legal play (with bots mixed in) never breaks an invariant", () => {
    for (const n of [2, 3, 4]) {
      for (let seed = 100; seed < 115; seed++) {
        const levels = Array.from({ length: n }, (_, i) => (i === 0 ? "normal" : "random")) as (BotLevel | "random")[];
        const r = playGame(n, seed, levels, true);
        expect(r.state.phase).toBe("gameOver");
      }
    }
  });
  it("every listed legal action is accepted, and bots only choose legal actions", () => {
    let s = createGame({ numPlayers: 3, seed: 77 }).state;
    const rng = mulberry32(3);
    for (let step = 0; step < 1500 && s.phase !== "gameOver"; step++) {
      const p = s.pending!;
      if (p.kind === "dare") {
        s = applyAction(s, HOST, { type: "dareResult", winners: simulateDare(p.dare, "easy") }).state;
        continue;
      }
      for (const a of legalActions(s, p.seat)) expect(isLegal(s, p.seat, a), JSON.stringify(a) + " in " + p.kind).toBe(true);
      const a = chooseBotAction(viewFor(s, p.seat), LEVELS[step % 3], rng);
      expect(isLegal(s, p.seat, a), JSON.stringify(a) + " in " + p.kind).toBe(true);
      s = applyAction(s, p.seat, a).state;
      checkInvariants(s);
    }
  });
});

describe("bot speed", () => {
  it.skipIf(!!process.env.CI)("every level decides in well under 1 ms on average", () => {
    for (const level of LEVELS) {
      let s = createGame({ numPlayers: 4, seed: 5 }).state;
      const rng = mulberry32(9);
      let total = 0;
      let calls = 0;
      let worst = 0;
      while (s.phase !== "gameOver" && calls < 3000) {
        const p = s.pending!;
        if (p.kind === "dare") {
          s = applyAction(s, HOST, { type: "dareResult", winners: simulateDare(p.dare, level) }).state;
          continue;
        }
        const v = viewFor(s, p.seat);
        const t = performance.now();
        const a = chooseBotAction(v, level, rng);
        const d = performance.now() - t;
        total += d;
        worst = Math.max(worst, d);
        calls++;
        s = applyAction(s, p.seat, a).state;
      }
      expect(total / calls).toBeLessThan(0.2);
      expect(worst).toBeLessThan(10);
    }
  });
  it.skipIf(!!process.env.CI)("a whole bot-only dare simulates in a few ms", () => {
    const t = performance.now();
    for (let i = 0; i < 50; i++) simulateDare({ id: 1, kind: "staringContest", mode: "duel", challenger: 0, participants: [0, 1], stake: 1, failPenalty: null, card: "unblinking", seed: i, timeLimitMs: 1 }, "hard");
    expect((performance.now() - t) / 50).toBeLessThan(5);
  });
});
