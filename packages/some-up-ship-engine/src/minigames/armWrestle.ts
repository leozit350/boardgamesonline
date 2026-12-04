// Arm wrestle: a tug of force. Each player scrubs (drags back and forth) along the arm; the client
// reports the absolute drag distance as `pull` inputs. Pull per tick is capped (no scripts beat a
// fast hand), and power is scaled by stamina, which drains while pulling and recovers when resting.
// The arm angle runs from -100 (player 1 pins) to +100 (player 0 pins).

import type { BotLevel } from "../types";
import { type BaseMiniState, type MiniGame, clamp, finish, isNum, isObj } from "./types";

export const ARM = { countdownTicks: 60, playTicks: 400, pullCapPerTick: 30, gain: 0.12, drain: 0.08, recover: 0.6, minPower: 0.4 } as const;

export interface ArmState extends BaseMiniState {
  angle: number;
  stamina: [number, number];
  pull: [number, number];
}
export type ArmInput = { t: "pull"; amount: number };

const BOT_PULL: Record<BotLevel, number> = { easy: 17, normal: 23, hard: 29 };

export const armWrestle: MiniGame<ArmState, ArmInput, ArmState> = {
  kind: "armWrestle",
  minPlayers: 2,
  maxPlayers: 2,
  maxTicks: ARM.countdownTicks + ARM.playTicks,
  init: () => ({ tick: 0, over: false, winners: null, endReason: null, angle: 0, stamina: [100, 100], pull: [0, 0] }),
  parseInput(raw) {
    if (!isObj(raw) || raw.t !== "pull" || !isNum(raw.amount)) return null;
    return { t: "pull", amount: clamp(raw.amount, 0, 200) };
  },
  input(s, p, inp) {
    if (s.over || s.tick < ARM.countdownTicks) return s;
    const pull: [number, number] = [s.pull[0], s.pull[1]];
    pull[p] = Math.min(ARM.pullCapPerTick, pull[p] + inp.amount);
    return { ...s, pull };
  },
  step(s) {
    if (s.over) return s;
    const tick = s.tick + 1;
    if (s.tick < ARM.countdownTicks) return { ...s, tick };
    const st: [number, number] = [s.stamina[0], s.stamina[1]];
    const eff = [0, 1].map((p) => {
      const e = s.pull[p] * (ARM.minPower + ((1 - ARM.minPower) * st[p]) / 100);
      st[p] = clamp(st[p] - e * ARM.drain + ARM.recover, 0, 100);
      return e;
    });
    const angle = clamp(s.angle + (eff[0] - eff[1]) * ARM.gain, -100, 100);
    let n: ArmState = { ...s, tick, angle, stamina: st, pull: [0, 0] };
    if (angle >= 100) n = finish(n, [0], "pin");
    else if (angle <= -100) n = finish(n, [1], "pin");
    else if (tick >= armWrestle.maxTicks) n = finish(n, armWrestle.timeout(n), "timeout");
    return n;
  },
  timeout: (s) => (s.angle > 5 ? [0] : s.angle < -5 ? [1] : []),
  view: (s) => s,
  bot(s, p, level, rng) {
    if (s.over || s.tick < ARM.countdownTicks) return null;
    const mine = p === 0 ? s.angle : -s.angle;
    let amount = BOT_PULL[level] * (0.85 + rng() * 0.3);
    // hard: rest briefly when tired and not in danger, burst when the opponent is tired
    if (level === "hard" && s.stamina[p] < 25 && mine > -40) amount *= 0.4;
    if (level === "hard" && s.stamina[1 - p] < 20) amount = ARM.pullCapPerTick;
    return { t: "pull", amount };
  },
};
