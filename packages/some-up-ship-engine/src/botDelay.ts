import type { GameEvent } from "./types";

/** Approximate client animation lengths (ms) per event; keep in sync with the web client. */
export const ANIM_MS = { dice: 900, step: 160, needle: 500, card: 1400, money: 350, auction: 400, rolls: 1200, bankrupt: 1500, swap: 1200, dare: 600 };

export function animationMs(events: readonly GameEvent[]): number {
  let t = 0;
  for (const e of events) {
    switch (e.type) {
      case "dice": t += ANIM_MS.dice; break;
      case "move": t += e.path.length * ANIM_MS.step; break;
      case "teleport": t += 6 * ANIM_MS.step; break;
      case "needle": t += ANIM_MS.needle; break;
      case "card": t += ANIM_MS.card; break;
      case "dividend": case "paid": case "gain": case "buyShares": case "sellShares": case "payday": t += ANIM_MS.money; break;
      case "meeting": case "rolls": case "coinFlip": t += ANIM_MS.rolls; break;
      case "auctionStart": case "bid": case "auctionEnd": t += ANIM_MS.auction; break;
      case "bankrupt": case "pill": t += ANIM_MS.bankrupt; break;
      case "swap": case "halfFortune": t += ANIM_MS.swap; break;
      case "dareStart": case "dareEnd": t += ANIM_MS.dare; break;
    }
  }
  return Math.min(t, 6000);
}

/**
 * Delay before the next bot acts: long enough for the client to finish animating what just
 * happened plus a short beat; quicker when bots follow bots. Shared by the worker and solo mode.
 */
export function botDelayMs(lastEvents: readonly GameEvent[] | null | undefined, prevActorWasBot: boolean, rng: () => number = Math.random): number {
  if (!lastEvents || lastEvents.length === 0) return 700 + rng() * 150;
  const beat = prevActorWasBot ? 150 : 300;
  return Math.max(500, animationMs(lastEvents) + beat + rng() * 120);
}
