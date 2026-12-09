// Bot pacing shared by the worker and solo mode. Pure helpers: the caller supplies rng and now.

import type { GameEvent, PlayerView } from "./types";

/** Approximate client animation lengths (ms) per event; keep in sync with the web client. */
export const ANIM_MS = { dice: 800, step: 110, money: 350, card: 1400, build: 450, auction: 500, deal: 600 };

export function animationMs(events: readonly GameEvent[]): number {
  let t = 0;
  for (const e of events) {
    switch (e.type) {
      case "dice": t += ANIM_MS.dice; break;
      case "move": t += Math.min(e.path.length, 12) * ANIM_MS.step; break;
      case "money": case "wage": t += ANIM_MS.money * 0.5; break;
      case "card": t += ANIM_MS.card; break;
      case "built": case "special": case "plan": case "railroad": case "buildRoll": t += ANIM_MS.build; break;
      case "auctionStart": case "auctionEnd": t += ANIM_MS.auction; break;
      case "dealProposed": case "dealEnd": t += ANIM_MS.deal; break;
    }
  }
  return Math.min(t, 6000);
}

/**
 * Delay before a bot takes a single-seat decision: long enough for the client to finish animating
 * what just happened plus a short beat; quicker when bots follow bots (and for build-phase steps).
 */
export function botDelayMs(lastEvents: readonly GameEvent[] | null | undefined, prevActorWasBot: boolean, rng: () => number): number {
  if (!lastEvents || lastEvents.length === 0) return 600 + rng() * 300;
  const beat = prevActorWasBot ? 200 : 400;
  return Math.max(450, animationMs(lastEvents) + beat + rng() * 300);
}

/**
 * Delay before a bot's next auction move (bid or pass), measured from `now`: a human-like 0.8–2.6 s
 * after the last change, always before the clock runs out. Re-roll after every auction event.
 */
export function auctionBotDelayMs(view: PlayerView, now: number, rng: () => number): number {
  const p = view.pending;
  if (!p || p.kind !== "auction") return 0;
  const left = p.auction.endsAt - now;
  const d = 800 + rng() * 1800;
  return Math.max(50, Math.min(d, left - 700));
}
