// Shared shape of every real-time mini-game ("dare").
//
// A mini-game is a deterministic fixed-step simulation. Time advances only through `step`
// (one tick = TICK_MS). Player inputs are applied with `input` between ticks, in the order the
// host receives them. Given the seed and the input log (tick, player, input), every run is identical,
// so the Worker can run it server-authoritatively and the solo client can run the same code locally.
//
// Players are identified by their index in the dare's `participants` list (0 = challenger).

import type { BotLevel } from "../types";

export const TICK_MS = 50;

export interface BaseMiniState {
  /** Ticks elapsed. */
  tick: number;
  over: boolean;
  /** Winning participant indices once over ([] = draw / failed penance). */
  winners: number[] | null;
  /** Why it ended: "win", "timeout", "fall", ... (for the UI). */
  endReason: string | null;
}

export interface MiniGame<S extends BaseMiniState = BaseMiniState, I = unknown, V = unknown> {
  kind: string;
  minPlayers: number;
  maxPlayers: number;
  /** Hard cap on ticks; on reaching it `step` ends the game with the timeout fallback. */
  maxTicks: number;
  init(players: number, seed: number): S;
  /** Validate untrusted input from the network; null = reject. */
  parseInput(raw: unknown): I | null;
  /** Apply one input from participant `p` (ignored if not allowed right now). Returns a new state. */
  input(s: S, p: number, inp: I): S;
  /** Advance one tick. Returns a new state. */
  step(s: S): S;
  /** Winners to use if the session must be cut short (host timeout fallback). */
  timeout(s: S): number[];
  /** What participant `p` (null = spectator) may see. Hidden information is removed. */
  view(s: S, p: number | null): V;
  /**
   * Bot input for participant `p` this tick, or null. Bots run on the host and receive the full
   * state, but each strategy only uses what that player could know (documented per game).
   */
  bot(s: S, p: number, level: BotLevel, rng: () => number): I | null;
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function finish<S extends BaseMiniState>(s: S, winners: number[], reason: string): S {
  return { ...s, over: true, winners, endReason: reason };
}

export function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

export function isNum(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}
