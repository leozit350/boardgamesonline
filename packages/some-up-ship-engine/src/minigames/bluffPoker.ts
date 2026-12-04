// Bluff Poker: a simplified liar's poker on random 8-digit serial numbers. Each player sees only
// their own serial. Players take turns: bid "at least COUNT of DIGIT across all serials" (higher than
// the current bid: more of them, or the same count of a higher-ranked digit; ranks 2..9, 0, then 1
// highest), or challenge the current bid. When every other player has challenged the standing bid in
// a row, the serials are revealed: a true bid wins for the bidder (everyone else loses), a false bid
// loses for the bidder (everyone else wins). A turn has a time limit: on timeout you challenge, or
// with no bid yet you bid one of your most common digit.

import type { BotLevel } from "../types";
import { mulberry32 } from "../rng";
import { type BaseMiniState, type MiniGame, finish, isObj } from "./types";

export const BLUFF = { digits: 8, turnTicks: 300, playTicks: 2400 } as const;
/** Rank of each digit 0..9 (higher beats lower). */
export const DIGIT_RANK = [8, 9, 0, 1, 2, 3, 4, 5, 6, 7];

export interface Bid {
  count: number;
  digit: number;
  by: number;
}
export interface BluffState extends BaseMiniState {
  players: number;
  serials: string[];
  turn: number;
  turnStart: number;
  bid: Bid | null;
  challengers: number[];
  history: ({ t: "bid"; bid: Bid } | { t: "challenge"; by: number })[];
  revealed: boolean;
  actualCount: number | null;
}
export type BluffView = Omit<BluffState, "serials"> & { serials: (string | null)[] };
export type BluffInput = { t: "bid"; count: number; digit: number } | { t: "challenge" };

export function bidBeats(count: number, digit: number, cur: { count: number; digit: number } | null): boolean {
  if (!cur) return true;
  return count > cur.count || (count === cur.count && DIGIT_RANK[digit] > DIGIT_RANK[cur.digit]);
}

function countDigit(serials: string[], d: number): number {
  let n = 0;
  for (const s of serials) for (const ch of s) if (Number(ch) === d) n++;
  return n;
}

function nextTurn(s: BluffState, from: number): number {
  for (let i = 1; i <= s.players; i++) {
    const q = (from + i) % s.players;
    if (s.bid && q === s.bid.by) continue;
    return q;
  }
  return from;
}

function reveal(s: BluffState, reason: string): BluffState {
  if (!s.bid) return finish({ ...s, revealed: true }, [], reason);
  const actual = countDigit(s.serials, s.bid.digit);
  const all = Array.from({ length: s.players }, (_, i) => i);
  const winners = actual >= s.bid.count ? [s.bid.by] : all.filter((i) => i !== s.bid!.by);
  return finish({ ...s, revealed: true, actualCount: actual }, winners, reason);
}

function doBid(s: BluffState, p: number, count: number, digit: number): BluffState {
  const bid = { count, digit, by: p };
  const n: BluffState = { ...s, bid, challengers: [], history: [...s.history, { t: "bid", bid }], turnStart: s.tick };
  return { ...n, turn: nextTurn(n, p) };
}

function doChallenge(s: BluffState, p: number): BluffState {
  const challengers = [...s.challengers, p];
  const n: BluffState = { ...s, challengers, history: [...s.history, { t: "challenge", by: p }], turnStart: s.tick };
  if (challengers.length >= s.players - 1) return reveal(n, "called");
  return { ...n, turn: nextTurn(n, p) };
}

function modeDigit(serial: string): number {
  const c = new Array(10).fill(0);
  for (const ch of serial) c[Number(ch)]++;
  let best = 0;
  for (let d = 0; d < 10; d++) if (c[d] > c[best] || (c[d] === c[best] && DIGIT_RANK[d] > DIGIT_RANK[best])) best = d;
  return best;
}

/** P(X >= k) for X ~ Binomial(n, 0.1). */
function tail(n: number, k: number): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let p = 0;
  let term = Math.pow(0.9, n); // P(X = 0)
  for (let i = 0; i <= n; i++) {
    if (i >= k) p += term;
    term = (term * (n - i) * 0.1) / ((i + 1) * 0.9);
  }
  return Math.min(1, p);
}

const BOT_NOISE: Record<BotLevel, number> = { easy: 0.25, normal: 0.08, hard: 0.02 };

export const bluffPoker: MiniGame<BluffState, BluffInput, BluffView> = {
  kind: "bluffPoker",
  minPlayers: 2,
  maxPlayers: 4,
  maxTicks: BLUFF.playTicks,
  init(n, seed) {
    const r = mulberry32(seed);
    const serials: string[] = [];
    for (let i = 0; i < n; i++) {
      let x = "";
      for (let j = 0; j < BLUFF.digits; j++) x += String(Math.floor(r() * 10));
      serials.push(x);
    }
    return { tick: 0, over: false, winners: null, endReason: null, players: n, serials, turn: 0, turnStart: 0, bid: null, challengers: [], history: [], revealed: false, actualCount: null };
  },
  parseInput(raw) {
    if (!isObj(raw)) return null;
    if (raw.t === "challenge") return { t: "challenge" };
    if (raw.t === "bid" && Number.isInteger(raw.count) && Number.isInteger(raw.digit)) return { t: "bid", count: raw.count as number, digit: raw.digit as number };
    return null;
  },
  input(s, p, inp) {
    if (s.over || p !== s.turn) return s;
    if (inp.t === "challenge") return s.bid && s.bid.by !== p ? doChallenge(s, p) : s;
    if (inp.digit < 0 || inp.digit > 9 || inp.count < 1 || inp.count > BLUFF.digits * s.players) return s;
    if (!bidBeats(inp.count, inp.digit, s.bid)) return s;
    return doBid(s, p, inp.count, inp.digit);
  },
  step(s) {
    if (s.over) return s;
    let n: BluffState = { ...s, tick: s.tick + 1 };
    if (n.tick - n.turnStart >= BLUFF.turnTicks) {
      if (n.bid) n = doChallenge(n, n.turn);
      else n = doBid(n, n.turn, 1, modeDigit(n.serials[n.turn]));
    }
    if (!n.over && n.tick >= bluffPoker.maxTicks) n = reveal(n, "timeout");
    return n;
  },
  timeout: (s) => reveal(s, "timeout").winners ?? [],
  view: (s, p) => ({ ...s, serials: s.serials.map((x, i) => (s.revealed || i === p ? x : null)) }),
  bot(s, p, level, rng) {
    if (s.over || p !== s.turn) return null;
    if (s.tick - s.turnStart < 20 || rng() > 0.15) return null; // thinking time
    // uses only its own serial and the public bids
    const mine = s.serials[p];
    const own = (d: number) => countDigit([mine], d);
    const unknown = BLUFF.digits * (s.players - 1);
    const prob = (count: number, d: number) => tail(unknown, count - own(d));
    const noise = BOT_NOISE[level];
    let best: { count: number; digit: number; pr: number } | null = null;
    const startCount = s.bid ? s.bid.count : 1;
    for (let count = startCount; count <= startCount + 2; count++) {
      for (let d = 0; d < 10; d++) {
        if (!bidBeats(count, d, s.bid)) continue;
        const pr = prob(count, d) + (rng() - 0.5) * noise;
        if (!best || pr > best.pr) best = { count, digit: d, pr };
      }
    }
    if (!s.bid) return best ? { t: "bid", count: best.count, digit: best.digit } : null;
    const curTrue = prob(s.bid.count, s.bid.digit) + (rng() - 0.5) * noise;
    if (!best || 1 - curTrue > best.pr) return { t: "challenge" };
    return { t: "bid", count: best.count, digit: best.digit };
  },
};
