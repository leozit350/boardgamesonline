import { describe, expect, it } from "vitest";
import { applyAction, botDelayMs, chooseBotAction, createGame, defaultAction, isLegal, legalActions, mulberry32, viewFor, type BotLevel } from "../src";
import { checkInvariants, playGame } from "./helpers";

declare const performance: { now(): number };
declare const process: { env: Record<string, string | undefined> };

const LEVELS: BotLevel[] = ["easy", "normal", "hard"];

describe("whole games", () => {
  it("bot games of every size and level mix end with invariants intact", () => {
    for (const n of [2, 3, 4]) {
      for (let seed = 1; seed <= 60; seed++) {
        const levels = Array.from({ length: n }, (_, i) => LEVELS[(seed + i) % 3]);
        const r = playGame(n, seed, levels, seed % 10 === 0, 3 + (seed % 12));
        expect(r.state.phase).toBe("gameOver");
        checkInvariants(r.state);
      }
    }
  });
  it("random play never breaks an invariant", () => {
    for (const n of [2, 3, 4]) {
      for (let seed = 500; seed < 520; seed++) {
        const r = playGame(n, seed, Array.from({ length: n }, () => "random"), true, 6);
        expect(r.state.phase).toBe("gameOver");
      }
    }
  });
  it("every listed legal action and every default action is accepted; bots only choose legal actions", () => {
    for (const n of [2, 4]) {
      let s = createGame({ numPlayers: n, seed: 77, years: 8 }).state;
      const rng = mulberry32(3);
      for (let step = 0; step < 3000 && s.phase !== "gameOver"; step++) {
        const seat = s.pending!.seat;
        for (const a of legalActions(s, seat)) expect(isLegal(s, seat, a), JSON.stringify(a)).toBe(true);
        expect(legalActions(s, (seat + 1) % n)).toEqual([]);
        const d = defaultAction(s, seat);
        expect(isLegal(s, seat, d!)).toBe(true);
        const a = chooseBotAction(viewFor(s, seat), LEVELS[step % 3], rng);
        expect(a).not.toBeNull();
        expect(isLegal(s, seat, a!), JSON.stringify(a)).toBe(true);
        expect(chooseBotAction(viewFor(s, (seat + 1) % n), "hard", rng)).toBeNull();
        s = applyAction(s, seat, a!).state;
        checkInvariants(s);
      }
      expect(s.phase).toBe("gameOver");
    }
  });
  it("the input state is never modified", () => {
    const s = createGame({ numPlayers: 3, seed: 4 }).state;
    const before = JSON.stringify(s);
    applyAction(s, s.pending!.seat, { type: "setup", career: 3, start: 2 });
    expect(JSON.stringify(s)).toBe(before);
  });
});

describe("bots", () => {
  it("hard beats easy more often than not", () => {
    let hard = 0, easy = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const levels: BotLevel[] = seed % 2 ? ["hard", "easy"] : ["easy", "hard"];
      const r = playGame(2, seed, levels);
      for (const w of r.state.winners!) (levels[w] === "hard" ? hard++ : easy++);
    }
    expect(hard).toBeGreaterThan(easy * 1.2);
  });
  it("normal beats easy more often than not", () => {
    let normal = 0, easy = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const levels: BotLevel[] = seed % 2 ? ["normal", "easy"] : ["easy", "normal"];
      const r = playGame(2, seed, levels);
      for (const w of r.state.winners!) (levels[w] === "normal" ? normal++ : easy++);
    }
    expect(normal).toBeGreaterThan(easy);
  });
  it("bot delays are positive and bounded", () => {
    const rng = mulberry32(1);
    expect(botDelayMs([], false, rng)).toBeGreaterThan(0);
    expect(botDelayMs([{ type: "spin", seat: 0, value: 5, bonus: 0, total: 5 }], true, rng)).toBeLessThan(10_000);
  });
  it.skipIf(!!process.env.CI)("every level decides in well under 2 ms", () => {
    for (const level of LEVELS) {
      let s = createGame({ numPlayers: 4, seed: 5 }).state;
      const rng = mulberry32(9);
      let worst = 0;
      for (let i = 0; i < 3000 && s.phase !== "gameOver"; i++) {
        const seat = s.pending!.seat;
        const v = viewFor(s, seat);
        const t0 = performance.now();
        const a = chooseBotAction(v, level, rng)!;
        worst = Math.max(worst, performance.now() - t0);
        s = applyAction(s, seat, a).state;
      }
      expect(worst).toBeLessThan(2);
    }
  });
});
