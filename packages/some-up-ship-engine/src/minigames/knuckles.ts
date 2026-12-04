// Knuckles: players take turns attacking. The attacker starts a wind-up with `strike` (a real hit)
// or `feint` (a fake that stops early); both look the same to the defender. The defender pulls away
// with `dodge`:
// - dodging a real strike before it lands: miss, the attack passes to the defender;
// - dodging while nothing is coming or during a feint (a flinch): the attacker gets a free hit;
// - not dodging a strike: hit, the attacker goes again.
// The attacker must strike within the attack window or the attack passes. Five hits taken = "uncle".

import type { BotLevel } from "../types";
import { type BaseMiniState, type MiniGame, finish, isObj } from "./types";

export const KNUCKLES = { countdownTicks: 40, playTicks: 600, strikeTicks: 9, feintTicks: 4, attackWindowTicks: 60, hitsToWin: 5 } as const;

export type KnuckleOutcome = "hit" | "miss" | "flinch" | "feint" | "pass";
export interface KnucklesState extends BaseMiniState {
  attacker: number;
  hits: [number, number];
  windup: { kind: "strike" | "feint"; start: number } | null;
  turnStart: number;
  last: { outcome: KnuckleOutcome; tick: number } | null;
}
export type KnucklesView = Omit<KnucklesState, "windup"> & { windup: { start: number } | null };
export type KnucklesInput = { t: "strike" } | { t: "feint" } | { t: "dodge" };

const BOT: Record<BotLevel, { feint: number; react: [number, number]; miss: number }> = {
  easy: { feint: 0.1, react: [3, 10], miss: 0.2 },
  normal: { feint: 0.25, react: [3, 8], miss: 0.1 },
  hard: { feint: 0.35, react: [4, 7], miss: 0.05 },
};

function scoreHit(s: KnucklesState, outcome: KnuckleOutcome): KnucklesState {
  const hits: [number, number] = [s.hits[0], s.hits[1]];
  hits[s.attacker]++;
  const n: KnucklesState = { ...s, hits, windup: null, turnStart: s.tick, last: { outcome, tick: s.tick } };
  return hits[s.attacker] >= KNUCKLES.hitsToWin ? finish(n, [s.attacker], "uncle") : n;
}

export const knuckles: MiniGame<KnucklesState, KnucklesInput, KnucklesView> = {
  kind: "knuckles",
  minPlayers: 2,
  maxPlayers: 2,
  maxTicks: KNUCKLES.countdownTicks + KNUCKLES.playTicks,
  init: (_n, seed) => ({ tick: 0, over: false, winners: null, endReason: null, attacker: seed % 2, hits: [0, 0], windup: null, turnStart: KNUCKLES.countdownTicks, last: null }),
  parseInput(raw) {
    if (!isObj(raw) || (raw.t !== "strike" && raw.t !== "feint" && raw.t !== "dodge")) return null;
    return { t: raw.t };
  },
  input(s, p, inp) {
    if (s.over || s.tick < KNUCKLES.countdownTicks) return s;
    if (inp.t === "dodge") {
      if (p === s.attacker) return s;
      if (s.windup && s.windup.kind === "strike") return { ...s, attacker: p, windup: null, turnStart: s.tick, last: { outcome: "miss", tick: s.tick } };
      return scoreHit(s, "flinch");
    }
    if (p !== s.attacker || s.windup) return s;
    return { ...s, windup: { kind: inp.t, start: s.tick } };
  },
  step(s) {
    if (s.over) return s;
    let n: KnucklesState = { ...s, tick: s.tick + 1 };
    if (n.windup) {
      const e = n.tick - n.windup.start;
      if (n.windup.kind === "strike" && e >= KNUCKLES.strikeTicks) n = scoreHit(n, "hit");
      else if (n.windup.kind === "feint" && e >= KNUCKLES.feintTicks) n = { ...n, windup: null, last: { outcome: "feint", tick: n.tick } };
    } else if (n.tick >= KNUCKLES.countdownTicks && n.tick - n.turnStart >= KNUCKLES.attackWindowTicks) {
      n = { ...n, attacker: 1 - n.attacker, turnStart: n.tick, last: { outcome: "pass", tick: n.tick } };
    }
    if (!n.over && n.tick >= knuckles.maxTicks) n = finish(n, knuckles.timeout(n), "timeout");
    return n;
  },
  timeout: (s) => (s.hits[0] > s.hits[1] ? [0] : s.hits[1] > s.hits[0] ? [1] : []),
  view: (s) => ({ ...s, windup: s.windup && !s.over ? { start: s.windup.start } : null }),
  bot(s, p, level, rng) {
    if (s.over || s.tick < KNUCKLES.countdownTicks) return null;
    const cfg = BOT[level];
    if (p === s.attacker) {
      if (s.windup) return null;
      const waited = s.tick - s.turnStart;
      if (waited < 8 || rng() > 0.08) return null;
      return { t: rng() < cfg.feint ? "feint" : "strike" };
    }
    // defender: sees only that a wind-up started (not whether it is a feint)
    if (!s.windup) return null;
    const e = s.tick - s.windup.start;
    const react = cfg.react[0] + Math.floor(((s.windup.start * 7919) % 97) / 97 * (cfg.react[1] - cfg.react[0] + 1));
    if (e === react) return rng() < cfg.miss ? null : { t: "dodge" };
    return null;
  },
};
