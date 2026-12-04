import { describe, expect, it } from "vitest";
import {
  MINIGAMES, TICK_MS, dareTimeLimitMs, sessionBots, sessionInput, sessionStep, sessionView, sessionWinners, simulateDare, startSession,
  minigames as mg, type BotLevel, type DareKind, type DareState,
} from "../src";

const KINDS = Object.keys(MINIGAMES) as DareKind[];
const SOLO: DareKind[] = ["pushUp", "oneFootAnthem"];

function dare(kind: DareKind, n: number, seed = 1): DareState {
  const participants = Array.from({ length: n }, (_, i) => i);
  return { id: 1, kind, mode: n === 1 ? "penance" : "duel", challenger: 0, participants, stake: 1000, failPenalty: n === 1 ? "pay" : null, card: "elbows", seed, timeLimitMs: dareTimeLimitMs(kind) };
}

/** Run a session to the end with no input at all. */
function idle(kind: DareKind, n: number) {
  const s = startSession(dare(kind, n));
  for (let i = 0; i <= MINIGAMES[kind].maxTicks + 1 && !s.state.over; i++) sessionStep(s);
  return s;
}

describe("every mini-game", () => {
  it("ends on its own within its tick cap", () => {
    for (const k of KINDS) {
      const s = idle(k, SOLO.includes(k) ? 1 : 2);
      expect(s.state.over, k).toBe(true);
      expect(s.state.tick).toBeLessThanOrEqual(MINIGAMES[k].maxTicks);
      expect(dareTimeLimitMs(k)).toBeGreaterThan(MINIGAMES[k].maxTicks * TICK_MS);
    }
  });
  it("bots finish every game with valid winners and identical results for the same seed", () => {
    for (const k of KINDS) {
      const max = MINIGAMES[k].maxPlayers;
      for (const n of SOLO.includes(k) ? [1] : [2, max]) {
        for (let seed = 1; seed <= 25; seed++) {
          const d = dare(k, n, seed);
          const w = simulateDare(d, "normal");
          expect(w.every((x) => d.participants.includes(x))).toBe(true);
          expect(simulateDare(d, "normal")).toEqual(w);
        }
      }
    }
  });
  it("rejects malformed input and non-participants", () => {
    for (const k of KINDS) {
      const s = startSession(dare(k, 2));
      expect(sessionInput(s, 0, null)).toBe(false);
      expect(sessionInput(s, 0, { t: "nonsense" })).toBe(false);
      expect(sessionInput(s, 0, "pull")).toBe(false);
      expect(sessionInput(s, 7, { t: "tap" })).toBe(false);
    }
  });
  it("stronger bots beat weaker ones in skill games", () => {
    const rate = (k: DareKind, a: BotLevel, b: BotLevel) => {
      let wins = 0;
      for (let seed = 1; seed <= 100; seed++) if (simulateDare(dare(k, 2, seed), [a, b]).join() === "0") wins++;
      return wins / 100;
    };
    expect(rate("armWrestle", "hard", "easy")).toBeGreaterThan(0.8);
    expect(rate("thumbWar", "hard", "easy")).toBeGreaterThan(0.8);
    expect(rate("knuckles", "hard", "easy")).toBeGreaterThan(0.7);
    expect(rate("alphabetChain", "hard", "easy")).toBeGreaterThan(0.6);
  });
  it("penance bots succeed more often at higher levels", () => {
    const rate = (k: DareKind, lv: BotLevel) => {
      let ok = 0;
      for (let seed = 1; seed <= 100; seed++) if (simulateDare(dare(k, 1, seed), lv).length) ok++;
      return ok / 100;
    };
    for (const k of SOLO) expect(rate(k, "hard")).toBeGreaterThan(rate(k, "easy"));
  });
});

describe("arm wrestle", () => {
  it("the stronger puller pins; per-tick pull is capped", () => {
    const s = startSession(dare("armWrestle", 2));
    for (let i = 0; i < mg.ARM.countdownTicks; i++) sessionStep(s);
    for (let i = 0; i < 300 && !s.state.over; i++) {
      sessionInput(s, 0, { t: "pull", amount: 500 }); // capped
      sessionInput(s, 1, { t: "pull", amount: 10 });
      sessionStep(s);
    }
    expect(sessionWinners(s)).toEqual([0]);
  });
});

describe("thumb war", () => {
  it("a held pin wins; wiggling escapes", () => {
    const pinned = startSession(dare("thumbWar", 2));
    for (let i = 0; i < 40; i++) {
      sessionInput(pinned, 0, { t: "move", x: 0.5 });
      sessionInput(pinned, 1, { t: "move", x: 0.5 });
      sessionStep(pinned);
    }
    sessionInput(pinned, 0, { t: "pin" });
    const esc = structuredCopy(pinned);
    for (let i = 0; i < 40 && !pinned.state.over; i++) sessionStep(pinned);
    expect(sessionWinners(pinned)).toEqual([0]);
    for (let i = 0; i < 12; i++) {
      sessionInput(esc, 1, { t: "wiggle" });
      sessionInput(esc, 1, { t: "wiggle" }); // only one counts per tick
      sessionStep(esc);
    }
    expect((esc.state as mg.ThumbState).pin).toBeNull();
    expect(esc.state.over).toBe(false);
  });
});

function structuredCopy<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

describe("knuckles", () => {
  function ready() {
    const s = startSession(dare("knuckles", 2, 2)); // seed 2: player 0 attacks first
    for (let i = 0; i < mg.KNUCKLES.countdownTicks; i++) sessionStep(s);
    expect((s.state as mg.KnucklesState).attacker).toBe(0);
    return s;
  }
  it("an undodged strike hits; a dodged strike passes the attack; a flinch gives a free hit", () => {
    const hit = ready();
    sessionInput(hit, 0, { t: "strike" });
    for (let i = 0; i < 10; i++) sessionStep(hit);
    expect((hit.state as mg.KnucklesState).hits).toEqual([1, 0]);
    const miss = ready();
    sessionInput(miss, 0, { t: "strike" });
    sessionStep(miss);
    sessionInput(miss, 1, { t: "dodge" });
    expect((miss.state as mg.KnucklesState).attacker).toBe(1);
    const flinch = ready();
    sessionInput(flinch, 0, { t: "feint" });
    sessionStep(flinch);
    sessionInput(flinch, 1, { t: "dodge" });
    expect((flinch.state as mg.KnucklesState).hits).toEqual([1, 0]);
  });
  it("the view hides whether a wind-up is a feint", () => {
    const s = ready();
    sessionInput(s, 0, { t: "feint" });
    expect(JSON.stringify(sessionView(s, 1))).not.toContain("feint");
  });
});

describe("staring contest", () => {
  it("the first to blink loses; not holding at the start loses", () => {
    const s = startSession(dare("staringContest", 2));
    sessionInput(s, 0, { t: "hold" });
    sessionInput(s, 1, { t: "hold" });
    for (let i = 0; i < 100; i++) sessionStep(s);
    sessionInput(s, 1, { t: "moved" });
    sessionStep(s);
    expect(sessionWinners(s)).toEqual([0]);
    const lazy = startSession(dare("staringContest", 2));
    sessionInput(lazy, 1, { t: "hold" });
    for (let i = 0; i < 70; i++) sessionStep(lazy);
    expect(sessionWinners(lazy)).toEqual([1]);
  });
});

describe("bluff poker", () => {
  it("hides other serials and resolves a called bid", () => {
    const s = startSession(dare("bluffPoker", 3));
    const v = sessionView(s, 1) as mg.BluffView;
    expect(v.serials[0]).toBeNull();
    expect(v.serials[1]).toMatch(/^\d{8}$/);
    expect(sessionInput(s, 0, { t: "bid", count: 25, digit: 7 })).toBe(true); // impossible: 24 digits
    expect((s.state as mg.BluffState).bid).toBeNull();
    sessionInput(s, 0, { t: "bid", count: 20, digit: 7 });
    sessionInput(s, 1, { t: "bid", count: 19, digit: 1 }); // lower: ignored
    sessionInput(s, 1, { t: "challenge" });
    sessionInput(s, 2, { t: "challenge" });
    expect(s.state.over).toBe(true);
    expect(sessionWinners(s)).toEqual([1, 2]); // twenty 7s is (almost surely) false
    expect(mg.bidBeats(3, 1, { count: 3, digit: 0 })).toBe(true);
    expect(mg.bidBeats(3, 9, { count: 3, digit: 0 })).toBe(false);
  });
});

describe("alphabet chain", () => {
  it("a wrong recall knocks the player out", () => {
    const s = startSession(dare("alphabetChain", 2));
    const st = () => s.state as mg.ChainState;
    sessionInput(s, 0, { t: "pick", word: st().options[0] });
    const first = st().chain[0];
    expect((sessionView(s, 1) as mg.ChainView).chain[0]).toBe(first); // just added: shown briefly
    for (let i = 0; i < 60; i++) sessionStep(s);
    expect((sessionView(s, 1) as mg.ChainView).chain[0]).toBeNull();
    const wrong = st().options.find((w) => w !== first)!;
    sessionInput(s, 1, { t: "pick", word: wrong });
    expect(sessionWinners(s)).toEqual([0]);
  });
});

describe("rock-paper-scissors", () => {
  it("first to two, throws hidden until both are in", () => {
    const s = startSession(dare("rps", 2));
    const play = (a: string, b: string) => {
      while ((s.state as mg.RpsState).pauseUntil > s.state.tick) sessionStep(s);
      sessionInput(s, 0, { t: "throw", hand: a });
      expect((sessionView(s, 1) as mg.RpsView).throws[0]).toBeNull();
      sessionInput(s, 1, { t: "throw", hand: b });
      sessionStep(s);
    };
    play("rock", "scissors");
    play("paper", "paper");
    play("scissors", "paper");
    expect(sessionWinners(s)).toEqual([0]);
  });
});

describe("penances", () => {
  it("push-ups: 50 taps in time succeed, one tap per tick", () => {
    const s = startSession(dare("pushUp", 1));
    for (let i = 0; i < mg.PUSHUP.countdownTicks; i++) sessionStep(s);
    for (let i = 0; i < 60 && !s.state.over; i++) {
      sessionInput(s, 0, { t: "tap" });
      sessionInput(s, 0, { t: "tap" });
      sessionStep(s);
    }
    expect((s.state as mg.PushUpState).taps).toBe(50);
    expect(sessionWinners(s)).toEqual([0]);
  });
  it("anthem: doing nothing eventually falls; bots can hold on", () => {
    const fell = idle("oneFootAnthem", 1);
    expect(sessionWinners(fell)).toEqual([]);
    const s = startSession(dare("oneFootAnthem", 1, 3));
    let rngN = 1;
    const rng = () => ((rngN = (rngN * 16807) % 2147483647) / 2147483647);
    while (!s.state.over) {
      sessionBots(s, [{ seat: 0, level: "hard" }], rng);
      sessionStep(s);
    }
    expect(sessionWinners(s)).toEqual([0]);
  });
});
