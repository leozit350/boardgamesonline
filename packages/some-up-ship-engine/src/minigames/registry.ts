// All mini-games by dare kind, plus session helpers used by the Worker, the solo client and tests.

import type { BotLevel, DareKind, DareState } from "../types";
import { mulberry32 } from "../rng";
import { type BaseMiniState, type MiniGame, TICK_MS } from "./types";
import { armWrestle } from "./armWrestle";
import { thumbWar } from "./thumbWar";
import { knuckles } from "./knuckles";
import { staringContest } from "./staringContest";
import { bluffPoker } from "./bluffPoker";
import { alphabetChain } from "./alphabetChain";
import { rps } from "./rps";
import { pushUp } from "./pushUp";
import { oneFootAnthem } from "./oneFootAnthem";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyGame = MiniGame<any, any, any>;

export const MINIGAMES: Record<DareKind, AnyGame> = {
  armWrestle, thumbWar, knuckles, staringContest, bluffPoker, alphabetChain, rps, pushUp, oneFootAnthem,
};

export const DARE_NAMES: Record<DareKind, string> = {
  armWrestle: "Arm Wrestle",
  thumbWar: "Thumb War",
  knuckles: "Knuckles",
  staringContest: "Staring Contest",
  bluffPoker: "Bluff Poker",
  alphabetChain: "Alphabet Chain",
  rps: "Rock-Paper-Scissors",
  pushUp: "Push-Up Penance",
  oneFootAnthem: "One-Foot Anthem",
};

/** Extra time after the simulation cap before the host must apply the timeout result. */
export const DARE_GRACE_MS = 5000;

export function dareTimeLimitMs(kind: DareKind): number {
  return MINIGAMES[kind].maxTicks * TICK_MS + DARE_GRACE_MS;
}

/** A running mini-game. Participant index i is seat `seats[i]`. */
export interface DareSession {
  dareId: number;
  kind: DareKind;
  seats: number[];
  state: BaseMiniState;
}

export function startSession(dare: DareState): DareSession {
  const g = MINIGAMES[dare.kind];
  return { dareId: dare.id, kind: dare.kind, seats: dare.participants.slice(), state: g.init(dare.participants.length, dare.seed) };
}

/** Apply raw (untrusted) input from `seat`. Returns false if rejected (not a participant / malformed). */
export function sessionInput(sess: DareSession, seat: number, raw: unknown): boolean {
  const g = MINIGAMES[sess.kind];
  const p = sess.seats.indexOf(seat);
  if (p < 0 || sess.state.over) return false;
  const inp = g.parseInput(raw);
  if (inp === null) return false;
  sess.state = g.input(sess.state, p, inp);
  return true;
}

export function sessionStep(sess: DareSession): void {
  sess.state = MINIGAMES[sess.kind].step(sess.state);
}

/** Run bot inputs for the given seats (bots, or humans who are away), then nothing else. */
export function sessionBots(sess: DareSession, bots: { seat: number; level: BotLevel }[], rng: () => number): void {
  const g = MINIGAMES[sess.kind];
  for (const b of bots) {
    const p = sess.seats.indexOf(b.seat);
    if (p < 0 || sess.state.over) continue;
    const inp = g.bot(sess.state, p, b.level, rng);
    if (inp !== null) sess.state = g.input(sess.state, p, inp);
  }
}

export function sessionView(sess: DareSession, seat: number | null): unknown {
  const p = seat === null ? -1 : sess.seats.indexOf(seat);
  return MINIGAMES[sess.kind].view(sess.state, p < 0 ? null : p);
}

/** Winner seats: the result if finished, otherwise the timeout fallback. */
export function sessionWinners(sess: DareSession): number[] {
  const g = MINIGAMES[sess.kind];
  const w = sess.state.over ? sess.state.winners ?? [] : g.timeout(sess.state);
  return w.map((i) => sess.seats[i]);
}

/** Simulate a whole dare with bots for every participant. Returns winner seats. Cheap (< 1 ms typical). */
export function simulateDare(dare: DareState, levels: BotLevel | BotLevel[], seed?: number): number[] {
  const sess = startSession(dare);
  const rng = mulberry32(seed ?? dare.seed ^ 0x5bd1e995);
  const bots = dare.participants.map((seat, i) => ({ seat, level: Array.isArray(levels) ? levels[i] : levels }));
  const g = MINIGAMES[dare.kind];
  for (let t = 0; t <= g.maxTicks + 1 && !sess.state.over; t++) {
    sessionBots(sess, bots, rng);
    sessionStep(sess);
  }
  return sessionWinners(sess);
}
