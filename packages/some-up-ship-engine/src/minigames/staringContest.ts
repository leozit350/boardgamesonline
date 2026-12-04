// Staring contest: hold still. During the countdown both players press and hold the "eyes open"
// button (`hold`). After it, releasing the button (`release`) or any pointer/keyboard movement the
// client reports (`moved`) is a blink: the first to blink loses. Not holding when the countdown ends
// loses. Distractions (seeded) pop up on screen to tempt you. If nobody blinks, it is a draw.

import type { BotLevel } from "../types";
import { mulberry32 } from "../rng";
import { type BaseMiniState, type MiniGame, finish, isObj } from "./types";

export const STARE = { countdownTicks: 60, playTicks: 600, distractions: 6 } as const;
export const DISTRACTION_KINDS = ["fly", "sneeze", "phone", "confetti", "pigeon", "alarm"] as const;

export interface StareState extends BaseMiniState {
  holding: [boolean, boolean];
  blinked: [boolean, boolean];
  distractions: { tick: number; kind: (typeof DISTRACTION_KINDS)[number] }[];
}
export type StareInput = { t: "hold" } | { t: "release" } | { t: "moved" };

/** Per-tick blink chance for bots (doubled on a distraction tick). */
const BLINK: Record<BotLevel, number> = { easy: 1 / 240, normal: 1 / 400, hard: 1 / 700 };

export const staringContest: MiniGame<StareState, StareInput, StareState> = {
  kind: "staringContest",
  minPlayers: 2,
  maxPlayers: 2,
  maxTicks: STARE.countdownTicks + STARE.playTicks,
  init(_n, seed) {
    const r = mulberry32(seed);
    const distractions: StareState["distractions"] = [];
    for (let i = 0; i < STARE.distractions; i++) {
      distractions.push({ tick: STARE.countdownTicks + 20 + Math.floor(r() * (STARE.playTicks - 40)), kind: DISTRACTION_KINDS[Math.floor(r() * DISTRACTION_KINDS.length)] });
    }
    distractions.sort((a, b) => a.tick - b.tick);
    return { tick: 0, over: false, winners: null, endReason: null, holding: [false, false], blinked: [false, false], distractions };
  },
  parseInput(raw) {
    if (!isObj(raw) || (raw.t !== "hold" && raw.t !== "release" && raw.t !== "moved")) return null;
    return { t: raw.t };
  },
  input(s, p, inp) {
    if (s.over) return s;
    const holding: [boolean, boolean] = [s.holding[0], s.holding[1]];
    if (s.tick < STARE.countdownTicks) {
      if (inp.t === "hold") holding[p] = true;
      else if (inp.t === "release") holding[p] = false;
      return { ...s, holding };
    }
    if (inp.t === "hold") return s;
    const blinked: [boolean, boolean] = [s.blinked[0], s.blinked[1]];
    blinked[p] = true;
    holding[p] = false;
    return { ...s, holding, blinked };
  },
  step(s) {
    if (s.over) return s;
    const tick = s.tick + 1;
    let n: StareState = { ...s, tick };
    if (tick === STARE.countdownTicks) {
      const ready = [n.holding[0], n.holding[1]];
      if (!ready[0] && !ready[1]) return finish(n, [], "noShow");
      if (!ready[0]) return finish(n, [1], "noShow");
      if (!ready[1]) return finish(n, [0], "noShow");
    }
    if (n.blinked[0] && n.blinked[1]) return finish(n, [], "bothBlinked");
    if (n.blinked[0]) return finish(n, [1], "blink");
    if (n.blinked[1]) return finish(n, [0], "blink");
    if (tick >= staringContest.maxTicks) n = finish(n, [], "timeout");
    return n;
  },
  timeout: (s) => (s.blinked[0] && !s.blinked[1] ? [1] : s.blinked[1] && !s.blinked[0] ? [0] : []),
  view: (s) => s,
  bot(s, p, level, rng) {
    if (s.over) return null;
    if (s.tick < STARE.countdownTicks) return !s.holding[p] && s.tick > 10 && rng() < 0.2 ? { t: "hold" } : null;
    const tempted = s.distractions.some((d) => d.tick === s.tick);
    return rng() < BLINK[level] * (tempted ? 2 : 1) ? { t: "release" } : null;
  },
};
