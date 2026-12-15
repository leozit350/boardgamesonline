// Bot pacing shared by the worker and solo mode. Pure helpers: the caller supplies rng.

import type { GameEvent } from "./types";

/** Approximate client animation lengths (ms) per event; keep in sync with the web client. */
export const ANIM_MS = { dice: 800, step: 110, money: 350, card: 1400, build: 450, level: 600, deal: 600 };

export function animationMs(events: readonly GameEvent[]): number {
  let t = 0;
  for (const e of events) {
    switch (e.type) {
      case "dice": t += ANIM_MS.dice; break;
      case "move": t += e.kind === "walk" ? Math.min(e.path.length, 12) * ANIM_MS.step : ANIM_MS.level; break;
      case "money": case "payday": t += ANIM_MS.money * 0.5; break;
      case "card": t += ANIM_MS.card; break;
      case "built": case "sold": case "gamble": t += ANIM_MS.build; break;
      case "dealProposed": case "dealEnd": t += ANIM_MS.deal; break;
    }
  }
  return Math.min(t, 6000);
}

/**
 * Delay before a bot takes a decision: long enough for the client to finish animating what just
 * happened plus a short beat; quicker when bots follow bots.
 */
export function botDelayMs(lastEvents: readonly GameEvent[] | null | undefined, prevActorWasBot: boolean, rng: () => number): number {
  if (!lastEvents || lastEvents.length === 0) return 600 + rng() * 300;
  const beat = prevActorWasBot ? 200 : 400;
  return Math.max(450, animationMs(lastEvents) + beat + rng() * 300);
}
