// Art bots. They see only a PlayerView. All levels are cheap heuristics (a few microseconds per
// decision), safe for the Worker's CPU budget.
//
// Knowledge: an unknown painting is worth the mean of view.unseenValues (the chart minus revealed
// cards minus every value the bot knows). Bots know their own paintings and any painting they owned
// earlier (the card stays attached), which hard bots exploit when buying and when picking. Hard bots
// also nudge an unknown painting's estimate toward the price its owner paid.

import type { Action, BotLevel, PaintingView, PlayerView } from "./types";
import { auctionActors, minBid } from "./game";
import { AUCTION_MIN_RAISE, PAINTING_COUNT } from "./constants";

export type { BotLevel };

export interface BotOptions {
  /** Unused (all levels are cheap); accepted for API symmetry with other engines. */
  budgetMs?: number;
}

function mean(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  let t = 0;
  for (const x of xs) t += x;
  return t / xs.length;
}

/** Expected value of a painting whose card the viewer has not seen. */
export function unknownValue(view: PlayerView): number {
  return mean(view.unseenValues);
}

/** The bot's estimate of one painting. */
export function estimatePainting(view: PlayerView, h: PaintingView, level: BotLevel): number {
  if (h.value !== null) return h.value;
  const ev = unknownValue(view);
  if (level === "hard" && h.price > 0) return ev * 0.8 + h.price * 0.2;
  return ev;
}

/** Stable per-(auction, seat, level) noise in [0, 1): a bot's private limit does not change between calls. */
function stableNoise(a: number, b: number, c: number): number {
  let h = Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x27d4eb2f, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const LEVEL_NUM: Record<BotLevel, number> = { easy: 1, normal: 2, hard: 3 };

function findHolding(view: PlayerView, painting: number): PaintingView | null {
  for (const p of view.players) for (const h of p.paintings) if (h.painting === painting) return h;
  return null;
}

/** Highest amount the bot is willing to pay in the current auction. */
export function auctionLimit(view: PlayerView, level: BotLevel): number {
  const me = view.viewer!;
  const p = view.pending;
  if (!p || p.kind !== "auction") return 0;
  const a = p.auction;
  const cash = view.players[me].cash;
  const held = a.source === "private" ? findHolding(view, a.painting) : null;
  const base = held ? estimatePainting(view, held, level) : unknownValue(view);
  const noise = stableNoise(a.id, me, LEVEL_NUM[level] + view.numPlayers * 7);
  const left = view.bankCount / PAINTING_COUNT; // share of the game still to come
  let limit: number;
  let reserve: number;
  if (level === "easy") {
    limit = base * (0.6 + 0.8 * noise);
    reserve = 0;
  } else if (level === "normal") {
    limit = base * (0.85 + 0.2 * noise);
    reserve = 100_000 * left;
  } else {
    // hard: a known value is exact; otherwise bid to about the expectation (letting a rival buy below
    // it is a gain for them).
    limit = held && held.value !== null ? held.value - 10_000 : base * (1.02 + 0.04 * noise);
    reserve = 150_000 * left;
  }
  return Math.max(0, Math.min(limit, cash - reserve));
}

function bidOrPass(view: PlayerView, level: BotLevel, rng: () => number): Action | null {
  const me = view.viewer!;
  const p = view.pending;
  if (!p || p.kind !== "auction") return null;
  if (!auctionActors(view).includes(me)) return null;
  const limit = auctionLimit(view, level);
  const m = minBid(p.auction);
  if (m > limit) return { type: "pass" };
  const jumpP = level === "easy" ? 0.35 : level === "normal" ? 0.2 : 0.08;
  let amount = m;
  if (rng() < jumpP && m + AUCTION_MIN_RAISE <= limit) amount = m + AUCTION_MIN_RAISE;
  return { type: "bid", amount: Math.min(amount, view.players[me].cash) };
}

function pick<T>(xs: readonly T[], rng: () => number): T {
  return xs[Math.floor(rng() * xs.length)];
}

/**
 * Decide the bot's move for `view.viewer`. Returns null when that seat has nothing to do right now
 * (not its decision, or it already holds the high bid). In an auction the answer is a bid or a pass;
 * call again after every auction event (timed with auctionBotDelayMs).
 */
export function chooseBotAction(view: PlayerView, level: BotLevel, rng: () => number, _opts?: BotOptions): Action | null {
  const me = view.viewer;
  const p = view.pending;
  if (me === null || view.phase !== "play" || !p) return null;
  if (p.kind === "auction") return bidOrPass(view, level, rng);
  if (p.seat !== me) return null;
  const mine = view.players[me];
  const ev = unknownValue(view);
  switch (p.kind) {
    case "roll":
      return { type: "roll" };
    case "buyOffer": {
      if (mine.cash < p.price) return { type: "decline" };
      const f = level === "easy" ? 0.7 + 0.6 * rng() : level === "normal" ? 1 : 1.02;
      return ev * f >= p.price ? { type: "buy" } : { type: "decline" };
    }
    case "maySell": {
      const sellable = mine.paintings.filter((h) => (h.value ?? 0) > 0).sort((a, b) => b.value! - a.value!);
      if (sellable.length === 0) return { type: "decline" };
      if (level === "easy") return rng() < 0.3 ? { type: "sell", painting: pick(sellable, rng).painting } : { type: "decline" };
      // a valuable painting risks going cheaply at a private auction: bank it (score-neutral)
      const threshold = level === "normal" ? 600_000 : ev + 75_000;
      const lateGame = view.bankCount <= 2;
      return !lateGame && sellable[0].value! >= threshold ? { type: "sell", painting: sellable[0].painting } : { type: "decline" };
    }
    case "forcedSale": {
      if (level === "easy") return { type: "sell", painting: pick(mine.paintings, rng).painting };
      const lowest = mine.paintings.slice().sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
      return { type: "sell", painting: lowest.painting };
    }
    case "buyFromPlayer": {
      const cands = view.players.filter((q) => q.seat !== me).flatMap((q) => q.paintings);
      if (cands.length === 0 || mine.cash < p.price) return { type: "decline" };
      if (level === "easy") return rng() < 0.4 ? { type: "buyFrom", painting: pick(cands, rng).painting } : { type: "decline" };
      let best = cands[0];
      let bestV = -1;
      for (const h of cands) {
        const v = estimatePainting(view, h, level);
        if (v > bestV) {
          bestV = v;
          best = h;
        }
      }
      const margin = level === "normal" ? 20_000 : 60_000;
      return bestV >= p.price + margin ? { type: "buyFrom", painting: best.painting } : { type: "decline" };
    }
    case "pickPainting": {
      const hs = view.players[p.owner].paintings;
      if (level === "easy") return { type: "pick", painting: pick(hs, rng).painting };
      let best = hs[0];
      let bestK = -Infinity;
      for (const h of hs) {
        // hurt the owner most: the painting most likely worth more than an auction will fetch
        const k = level === "hard" ? (h.value ?? estimatePainting(view, h, level)) * 10 + h.price / 1000 : h.price;
        if (k > bestK) {
          bestK = k;
          best = h;
        }
      }
      return { type: "pick", painting: best.painting };
    }
  }
}
