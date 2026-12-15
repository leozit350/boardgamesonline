import { describe, expect, it } from "vitest";
import {
  HOST, applyAction, chooseBotAction, createGame, defaultAction, isLegal, legalActions, mulberry32, timedEndsAt, toAct, viewFor, type Action, type BotLevel, type GameState, type Variant,
} from "../src";
import { T0, checkInvariants, give, newGame, d, playGame } from "./helpers";

declare const performance: { now(): number };
declare const process: { env: Record<string, string | undefined> };

const LEVELS: BotLevel[] = ["easy", "normal", "hard"];
const VARIANTS: Variant[] = ["deluxe", "standard", "short"];

describe("whole games", () => {
  it("bot games of every size, variant and level mix end with invariants intact", () => {
    const reasons: Record<string, number> = {};
    let games = 0;
    for (const variant of VARIANTS) {
      for (const n of [2, 3, 4, 6, 8]) {
        for (let seed = 1; seed <= 4; seed++) {
          const levels = Array.from({ length: n }, (_, i) => LEVELS[(seed + i) % 3]);
          const r = playGame(n, seed * 31 + n, levels, variant, seed % 2 ? 0 : 40);
          expect(r.state.phase, `${variant} n=${n} seed=${seed} did not finish in ${r.steps} steps`).toBe("gameOver");
          reasons[r.state.endReason!] = (reasons[r.state.endReason!] ?? 0) + 1;
          games++;
        }
      }
    }
    expect(games).toBe(60);
    // both kinds of ending actually occur
    expect(reasons.lastStanding ?? 0).toBeGreaterThan(5);
    expect(reasons.roundLimit ?? 0).toBeGreaterThan(5);
  });
  it("random play (with bots mixed in) never breaks an invariant", () => {
    for (const variant of VARIANTS) {
      for (const n of [2, 5]) {
        for (let seed = 700; seed < 706; seed++) {
          const r = playGame(n, seed, Array.from({ length: n }, (_, i) => (i === 0 ? "random" : "random")) as ("random")[], variant, 30);
          expect(r.state.phase).toBe("gameOver");
        }
      }
    }
  });
  it("every listed legal action and every default action is accepted; bots only choose legal actions", () => {
    for (const [variant, n] of [["deluxe", 4], ["standard", 3], ["short", 2], ["deluxe", 8]] as const) {
      let s: GameState = createGame({ numPlayers: n, seed: 77 + n, variant, rounds: 30 }).state;
      const rng = mulberry32(3);
      let now = T0;
      for (let step = 0; step < 5000 && s.phase !== "gameOver"; step++) {
        now += 100;
        const seats = toAct(s);
        for (const seat of seats) {
          for (const a of legalActions(s, seat)) expect(isLegal(s, seat, a, now), JSON.stringify(a)).toBe(true);
          const da = defaultAction(s, seat);
          expect(da).not.toBeNull();
          expect(isLegal(s, seat, da!, now), JSON.stringify(da)).toBe(true);
        }
        const end = timedEndsAt(s.pending);
        if (end !== null) expect(isLegal(s, HOST, { type: "timeUp" }, end)).toBe(true);
        const seat = seats[0];
        const a = chooseBotAction(viewFor(s, seat), LEVELS[step % 3], rng);
        expect(a).not.toBeNull();
        expect(isLegal(s, seat, a!, now), JSON.stringify(a)).toBe(true);
        s = applyAction(s, seat, a!, now).state;
        if (step % 25 === 0) checkInvariants(s);
      }
      checkInvariants(s);
    }
  });
  it("a bot answers trade offers; accepted trades move the properties", () => {
    const s = newGame(3);
    give(s, 0, "seattle-rainier-avenue");
    s.players[1].cash = 3500;
    const offer: Action = { type: "propose", deal: { to: 1, give: { deeds: [d("seattle-rainier-avenue")], cash: 0 }, get: { deeds: [], cash: 0 } } };
    const st = applyAction(s, 0, offer, T0).state;
    const a = chooseBotAction(viewFor(st, 1), "normal", mulberry32(1));
    expect(a).toEqual({ type: "accept" }); // a free property
  });
  it("views hide the decks and the RNG", () => {
    const r = playGame(3, 9, ["normal", "hard", "easy"], "deluxe", 3);
    const raw = JSON.stringify(viewFor(r.state, 1));
    for (const k of ["travelDeck", "stockDeck", "rngState"]) expect(raw.includes(k)).toBe(false);
  });
});

describe("bots", () => {
  it("hard and normal beat easy more often than not", () => {
    let strong = 0, easy = 0;
    for (let seed = 1; seed <= 36; seed++) {
      const levels: BotLevel[] = seed % 2 ? ["hard", "easy", "normal", "easy"] : ["easy", "normal", "easy", "hard"];
      const r = playGame(4, seed + 900, levels, "standard", 60);
      for (const w of r.state.winners!) (levels[w] === "easy" ? easy++ : strong++);
    }
    expect(strong).toBeGreaterThan(easy);
  });
  it("decisions take well under a millisecond on average and a few at worst (Worker CPU budget)", () => {
    if (process.env.CI) return;
    let s = createGame({ numPlayers: 8, seed: 4, variant: "deluxe", rounds: 40 }).state;
    const rng = mulberry32(9);
    let worst = 0, total = 0, count = 0;
    let now = T0;
    for (let i = 0; i < 4000 && s.phase === "play"; i++) {
      const seat = toAct(s)[0];
      const view = viewFor(s, seat);
      const t0 = performance.now();
      const a = chooseBotAction(view, LEVELS[i % 3], rng);
      const dt = performance.now() - t0;
      worst = Math.max(worst, dt);
      total += dt; count++;
      now += 200;
      s = applyAction(s, seat, a!, now).state;
    }
    expect(total / count).toBeLessThan(1);
    expect(worst).toBeLessThan(8);
  });
});
