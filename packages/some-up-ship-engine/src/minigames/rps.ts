// Rock-paper-scissors, first to two round wins. Each round both players `throw` once within the
// round time; throws stay hidden until both are in. A player who does not throw in time loses the
// round (both missing: replay). Ties replay. After 9 rounds without a winner the leader wins.

import type { BotLevel } from "../types";
import { type BaseMiniState, type MiniGame, finish, isObj } from "./types";

export const RPS = { roundTicks: 100, revealTicks: 30, firstTo: 2, maxRounds: 9 } as const;
export type Hand = "rock" | "paper" | "scissors";
export const HANDS: readonly Hand[] = ["rock", "paper", "scissors"];
const BEATS: Record<Hand, Hand> = { rock: "scissors", paper: "rock", scissors: "paper" };
const BEATEN_BY: Record<Hand, Hand> = { rock: "paper", paper: "scissors", scissors: "rock" };

export interface RpsState extends BaseMiniState {
  round: number;
  wins: [number, number];
  throws: [Hand | null, Hand | null];
  roundStart: number;
  /** Rounds played so far (revealed). */
  history: { a: Hand | null; b: Hand | null; winner: number | null }[];
  /** No throws accepted until this tick (the reveal pause). */
  pauseUntil: number;
}
export type RpsView = Omit<RpsState, "throws"> & { throws: (Hand | null)[]; thrown: [boolean, boolean] };
export type RpsInput = { t: "throw"; hand: Hand };

function settle(s: RpsState): RpsState {
  const [a, b] = s.throws;
  let winner: number | null = null;
  if (a && !b) winner = 0;
  else if (b && !a) winner = 1;
  else if (a && b && a !== b) winner = BEATS[a] === b ? 0 : 1;
  const wins: [number, number] = [s.wins[0], s.wins[1]];
  if (winner !== null) wins[winner]++;
  const history = [...s.history, { a, b, winner }];
  let n: RpsState = { ...s, wins, history, throws: [null, null], round: s.round + 1, roundStart: s.tick + RPS.revealTicks, pauseUntil: s.tick + RPS.revealTicks };
  if (wins[0] >= RPS.firstTo) n = finish(n, [0], "win");
  else if (wins[1] >= RPS.firstTo) n = finish(n, [1], "win");
  else if (history.length >= RPS.maxRounds) n = finish(n, rps.timeout(n), "rounds");
  return n;
}

export const rps: MiniGame<RpsState, RpsInput, RpsView> = {
  kind: "rps",
  minPlayers: 2,
  maxPlayers: 2,
  maxTicks: RPS.maxRounds * (RPS.roundTicks + RPS.revealTicks) + 20,
  init: () => ({ tick: 0, over: false, winners: null, endReason: null, round: 0, wins: [0, 0], throws: [null, null], roundStart: 0, history: [], pauseUntil: 0 }),
  parseInput(raw) {
    if (!isObj(raw) || raw.t !== "throw" || !HANDS.includes(raw.hand as Hand)) return null;
    return { t: "throw", hand: raw.hand as Hand };
  },
  input(s, p, inp) {
    if (s.over || s.tick < s.pauseUntil || s.throws[p]) return s;
    const throws: [Hand | null, Hand | null] = [s.throws[0], s.throws[1]];
    throws[p] = inp.hand;
    return { ...s, throws };
  },
  step(s) {
    if (s.over) return s;
    let n: RpsState = { ...s, tick: s.tick + 1 };
    if (n.throws[0] && n.throws[1]) n = settle(n);
    else if (n.tick - n.roundStart >= RPS.roundTicks) n = settle(n);
    if (!n.over && n.tick >= rps.maxTicks) n = finish(n, rps.timeout(n), "timeout");
    return n;
  },
  timeout: (s) => (s.wins[0] > s.wins[1] ? [0] : s.wins[1] > s.wins[0] ? [1] : []),
  view: (s, p) => ({ ...s, throws: s.throws.map((h, i) => (i === p ? h : null)), thrown: [s.throws[0] !== null, s.throws[1] !== null] }),
  bot(s, p, level, rng) {
    if (s.over || s.throws[p] || s.tick < s.pauseUntil || s.tick - s.roundStart < 10 || rng() > 0.1) return null;
    const theirs = s.history.map((h) => (p === 0 ? h.b : h.a)).filter((h): h is Hand => h !== null);
    const random = HANDS[Math.floor(rng() * 3)];
    if (level === "easy" || theirs.length === 0) return { t: "throw", hand: random };
    if (level === "normal") {
      const freq: Record<Hand, number> = { rock: 0, paper: 0, scissors: 0 };
      for (const h of theirs) freq[h]++;
      const most = HANDS.reduce((a, b) => (freq[b] > freq[a] ? b : a));
      return { t: "throw", hand: rng() < 0.5 ? BEATEN_BY[most] : random };
    }
    // hard: people often switch to what would have beaten their last throw
    const last = theirs[theirs.length - 1];
    return { t: "throw", hand: rng() < 0.6 ? BEATEN_BY[BEATEN_BY[last]] : random };
  },
};
