// One-Foot Anthem (one player): keep your balance until the anthem ends. The tilt w is an
// unstable pendulum pushed by seeded gusts that grow stronger over time; the player counters with
// `lean` (-1..1, held until changed; leaning toward +1 pushes the tilt back toward -1). |w| >= 1 is
// a fall (failure).

import type { BotLevel } from "../types";
import { makeRng } from "../rng";
import { type BaseMiniState, type MiniGame, clamp, finish, isNum, isObj } from "./types";

export const ANTHEM = { countdownTicks: 40, playTicks: 240, gravity: 0.012, control: 0.018, noise: 0.012, damping: 0.9 } as const;

export interface AnthemState extends BaseMiniState {
  w: number;
  v: number;
  lean: number;
  rngState: number;
}
export type AnthemInput = { t: "lean"; x: number };

const BOT: Record<BotLevel, { kp: number; kd: number; err: number }> = {
  easy: { kp: 0.7, kd: 3, err: 0.9 },
  normal: { kp: 1.2, kd: 6, err: 0.45 },
  hard: { kp: 1.8, kd: 9, err: 0.2 },
};

export const oneFootAnthem: MiniGame<AnthemState, AnthemInput, AnthemState> = {
  kind: "oneFootAnthem",
  minPlayers: 1,
  maxPlayers: 1,
  maxTicks: ANTHEM.countdownTicks + ANTHEM.playTicks,
  init: (_n, seed) => ({ tick: 0, over: false, winners: null, endReason: null, w: 0, v: 0, lean: 0, rngState: seed | 0 }),
  parseInput: (raw) => (isObj(raw) && raw.t === "lean" && isNum(raw.x) ? { t: "lean", x: clamp(raw.x, -1, 1) } : null),
  input: (s, _p, inp) => (s.over ? s : { ...s, lean: inp.x }),
  step(s) {
    if (s.over) return s;
    const tick = s.tick + 1;
    if (s.tick < ANTHEM.countdownTicks) return { ...s, tick };
    const r = makeRng(s.rngState);
    const t = (s.tick - ANTHEM.countdownTicks) / ANTHEM.playTicks;
    const gust = (r.next() - 0.5) * 2 * ANTHEM.noise * (1 + 1.5 * t);
    const v = (s.v + ANTHEM.gravity * s.w + gust - ANTHEM.control * s.lean) * ANTHEM.damping;
    const w = s.w + v;
    let n: AnthemState = { ...s, tick, v, w, rngState: r.state };
    if (Math.abs(w) >= 1) n = finish(n, [], "fall");
    else if (tick >= oneFootAnthem.maxTicks) n = finish(n, [0], "done");
    return n;
  },
  timeout: (s) => (Math.abs(s.w) < 1 ? [0] : []),
  view: (s) => s,
  bot(s, _p, level, rng) {
    if (s.over || s.tick < ANTHEM.countdownTicks) return null;
    const c = BOT[level];
    const x = clamp(c.kp * s.w + c.kd * s.v + (rng() - 0.5) * c.err, -1, 1);
    return Math.abs(x - s.lean) > 0.05 ? { t: "lean", x } : null;
  },
};
