// Bot pacing shared by the worker and solo mode. Pure helpers: the caller supplies rng.

import type { GameEvent } from "./types";

/** Approximate client animation lengths (ms) per event; keep in sync with the web client. */
export const ANIM_MS = { spin: 1500, step: 170, chance: 1100, card: 1300, money: 350, lottery: 900, pad: 600 };

export function animationMs(events: readonly GameEvent[]): number {
  let t = 0;
  for (const e of events) {
    switch (e.type) {
      case "spin": t += ANIM_MS.spin; break;
      case "move": t += e.path.length * ANIM_MS.step; break;
      case "chance": t += ANIM_MS.chance; break;
      case "card": t += ANIM_MS.card; break;
      case "pad": t += ANIM_MS.pad; break;
      case "lotterySpin": t += ANIM_MS.lottery; break;
      case "promotion": case "demotion": case "babies": case "married": case "invest": case "asset": case "sent": case "jump": t += ANIM_MS.money; break;
    }
  }
  return Math.min(t, 9000);
}

/** Delay before a bot decides: long enough for the client to animate what just happened, plus a beat. */
export function botDelayMs(lastEvents: readonly GameEvent[] | null | undefined, prevActorWasBot: boolean, rng: () => number): number {
  if (!lastEvents || lastEvents.length === 0) return 700 + rng() * 300;
  const beat = prevActorWasBot ? 300 : 500;
  return Math.max(700, animationMs(lastEvents) + beat + rng() * 400);
}
