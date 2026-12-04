// Bot pacing shared by the worker and solo mode. Pure helpers: the caller supplies rng and now.

import type { GameEvent, PlayerView } from "./types";
import { AUCTION_EXTEND_MS } from "./constants";

/** Approximate client animation lengths (ms) per event; keep in sync with the web client. */
export const ANIM_MS = { dice: 900, step: 140, money: 400, painting: 900, reveal: 1400, auction: 500 };

export function animationMs(events: readonly GameEvent[]): number {
  let t = 0;
  for (const e of events) {
    switch (e.type) {
      case "dice": t += ANIM_MS.dice; break;
      case "move": t += e.path.length * ANIM_MS.step; break;
      case "collect": t += ANIM_MS.money; break;
      case "acquired": t += ANIM_MS.painting; break;
      case "sold": t += ANIM_MS.reveal; break;
      case "auctionStart": case "auctionEnd": case "picked": t += ANIM_MS.auction; break;
    }
  }
  return Math.min(t, 6000);
}

/**
 * Delay before a bot takes a turn decision (roll, buy/decline, sell, pick): long enough for the
 * client to finish animating what just happened plus a short beat; quicker when bots follow bots.
 * Not for auctions: use auctionBotDelayMs.
 */
export function botDelayMs(lastEvents: readonly GameEvent[] | null | undefined, prevActorWasBot: boolean, rng: () => number): number {
  if (!lastEvents || lastEvents.length === 0) return 700 + rng() * 300;
  const beat = prevActorWasBot ? 250 : 450;
  return Math.max(600, animationMs(lastEvents) + beat + rng() * 400);
}

/**
 * Delay before a bot's next auction move (bid or pass), measured from `now`. Varied per call so
 * bots do not all fire at once, and always before the auction's endsAt (with a safety margin) so
 * a bot that wants to bid gets in before the clock runs out. Call it again after every auction
 * event (each bid changes the picture) and cancel the bot's previous timer.
 */
export function auctionBotDelayMs(view: PlayerView, now: number, rng: () => number): number {
  const p = view.pending;
  if (!p || p.kind !== "auction") return 0;
  const left = p.auction.endsAt - now;
  const hi = Math.min(AUCTION_EXTEND_MS - 1000, left - 900);
  const lo = Math.min(900, hi);
  if (hi <= 150) return Math.max(50, left - 600);
  return Math.round(lo + rng() * (hi - lo));
}
