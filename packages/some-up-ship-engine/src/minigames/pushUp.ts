// Push-Up Penance (one player): mash the button. Two taps make one push-up; reach the target
// before time runs out to cancel the fine. At most one tap counts per tick.

import type { BotLevel } from "../types";
import { type BaseMiniState, type MiniGame, finish, isObj } from "./types";

export const PUSHUP = { countdownTicks: 40, playTicks: 200, pushUps: 25, tapsPerPushUp: 2 } as const;

export interface PushUpState extends BaseMiniState {
  taps: number;
  lastTap: number;
}
export type PushUpInput = { t: "tap" };

/** Tap chance per tick (x20 = taps per second). */
const BOT_RATE: Record<BotLevel, number> = { easy: 0.24, normal: 0.3, hard: 0.4 };

export const pushUp: MiniGame<PushUpState, PushUpInput, PushUpState> = {
  kind: "pushUp",
  minPlayers: 1,
  maxPlayers: 1,
  maxTicks: PUSHUP.countdownTicks + PUSHUP.playTicks,
  init: () => ({ tick: 0, over: false, winners: null, endReason: null, taps: 0, lastTap: -1 }),
  parseInput: (raw) => (isObj(raw) && raw.t === "tap" ? { t: "tap" } : null),
  input(s) {
    if (s.over || s.tick < PUSHUP.countdownTicks || s.lastTap === s.tick) return s;
    const n = { ...s, taps: s.taps + 1, lastTap: s.tick };
    return n.taps >= PUSHUP.pushUps * PUSHUP.tapsPerPushUp ? finish(n, [0], "done") : n;
  },
  step(s) {
    if (s.over) return s;
    const n = { ...s, tick: s.tick + 1 };
    return n.tick >= pushUp.maxTicks ? finish(n, [], "timeout") : n;
  },
  timeout: () => [],
  view: (s) => s,
  bot: (s, _p, level, rng) => (!s.over && s.tick >= PUSHUP.countdownTicks && rng() < BOT_RATE[level] ? { t: "tap" } : null),
};
