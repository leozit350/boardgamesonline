// Thumb war: each thumb slides along a track (0..1). Move with `move` (target position; thumbs move
// at a limited speed). `pin` succeeds if the thumbs are close and you are not cooling down; a missed
// pin costs a short cooldown. The pinned player escapes by wiggling (`wiggle`, one counted per tick);
// hold the pin long enough and you win. The first 2 s are the "one, two, three" count.

import type { BotLevel } from "../types";
import { type BaseMiniState, type MiniGame, clamp, finish, isNum, isObj } from "./types";

export const THUMB = { countdownTicks: 40, playTicks: 400, speed: 0.06, pinRange: 0.1, pinHoldTicks: 30, escapeWiggles: 10, missCooldown: 12, breakCooldown: 20 } as const;

export interface ThumbState extends BaseMiniState {
  x: [number, number];
  target: [number, number];
  cooldown: [number, number];
  pin: { by: number; ticks: number; escape: number; lastWiggle: number } | null;
  pinTicks: [number, number];
}
export type ThumbInput = { t: "move"; x: number } | { t: "pin" } | { t: "wiggle" };

const BOT: Record<BotLevel, { pin: number; wiggle: number }> = { easy: { pin: 0.12, wiggle: 0.3 }, normal: { pin: 0.3, wiggle: 0.45 }, hard: { pin: 0.6, wiggle: 0.62 } };

export const thumbWar: MiniGame<ThumbState, ThumbInput, ThumbState> = {
  kind: "thumbWar",
  minPlayers: 2,
  maxPlayers: 2,
  maxTicks: THUMB.countdownTicks + THUMB.playTicks,
  init: () => ({ tick: 0, over: false, winners: null, endReason: null, x: [0.3, 0.7], target: [0.3, 0.7], cooldown: [0, 0], pin: null, pinTicks: [0, 0] }),
  parseInput(raw) {
    if (!isObj(raw)) return null;
    if (raw.t === "move" && isNum(raw.x)) return { t: "move", x: clamp(raw.x, 0, 1) };
    if (raw.t === "pin" || raw.t === "wiggle") return { t: raw.t };
    return null;
  },
  input(s, p, inp) {
    if (s.over) return s;
    if (inp.t === "move") {
      const target: [number, number] = [s.target[0], s.target[1]];
      target[p] = inp.x;
      return { ...s, target };
    }
    if (s.tick < THUMB.countdownTicks) return s;
    if (inp.t === "pin") {
      if (s.pin || s.cooldown[p] > 0) return s;
      if (Math.abs(s.x[0] - s.x[1]) <= THUMB.pinRange) return { ...s, pin: { by: p, ticks: 0, escape: 0, lastWiggle: -1 } };
      const cooldown: [number, number] = [s.cooldown[0], s.cooldown[1]];
      cooldown[p] = THUMB.missCooldown;
      return { ...s, cooldown };
    }
    if (s.pin && s.pin.by !== p && s.pin.lastWiggle !== s.tick) return { ...s, pin: { ...s.pin, escape: s.pin.escape + 1, lastWiggle: s.tick } };
    return s;
  },
  step(s) {
    if (s.over) return s;
    const tick = s.tick + 1;
    const cooldown: [number, number] = [Math.max(0, s.cooldown[0] - 1), Math.max(0, s.cooldown[1] - 1)];
    let x: [number, number] = [s.x[0], s.x[1]];
    let pin = s.pin;
    const pinTicks: [number, number] = [s.pinTicks[0], s.pinTicks[1]];
    if (pin) {
      if (pin.escape >= THUMB.escapeWiggles) {
        cooldown[pin.by] = THUMB.breakCooldown;
        pin = null;
      } else {
        pin = { ...pin, ticks: pin.ticks + 1 };
        pinTicks[pin.by]++;
      }
    }
    if (!pin) x = [0, 1].map((p) => x[p] + clamp(s.target[p] - x[p], -THUMB.speed, THUMB.speed)) as [number, number];
    let n: ThumbState = { ...s, tick, x, cooldown, pin, pinTicks };
    if (pin && pin.ticks >= THUMB.pinHoldTicks) n = finish(n, [pin.by], "pin");
    else if (tick >= thumbWar.maxTicks) n = finish(n, thumbWar.timeout(n), "timeout");
    return n;
  },
  timeout: (s) => (s.pinTicks[0] > s.pinTicks[1] ? [0] : s.pinTicks[1] > s.pinTicks[0] ? [1] : []),
  view: (s) => s,
  bot(s, p, level, rng) {
    if (s.over) return null;
    const o = 1 - p;
    const cfg = BOT[level];
    if (s.pin) return s.pin.by === o && rng() < cfg.wiggle ? { t: "wiggle" } : null;
    if (s.tick < THUMB.countdownTicks) return null;
    const close = Math.abs(s.x[0] - s.x[1]) <= THUMB.pinRange;
    if (close && s.cooldown[p] === 0 && rng() < cfg.pin) return { t: "pin" };
    // chase when ready, keep away while cooling down
    const want = s.cooldown[p] === 0 ? s.x[o] : clamp(s.x[p] + (s.x[p] < s.x[o] ? -0.3 : 0.3), 0, 1);
    return Math.abs(want - s.target[p]) > 0.02 ? { t: "move", x: want } : null;
  },
};
