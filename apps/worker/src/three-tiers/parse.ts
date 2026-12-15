// Strict parsing of untrusted client actions before they reach the Three Tiers engine (which re-validates).
// Unknown types, non-integers and out-of-range numbers are rejected here. `timeUp` is never
// accepted from a client: only the room (HOST) closes trade offers.

import { DEEDS } from "@bgo/three-tiers-engine";
import type { Action, Level, Offer } from "@bgo/three-tiers-engine";
import { isInt } from "../util";

const MAX_MONEY = 1_000_000;
const deed = (v: unknown): v is number => isInt(v, 0, DEEDS.length - 1);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function offer(o: any): Offer | null {
  if (!o || typeof o !== "object" || Array.isArray(o) || !Array.isArray(o.deeds) || o.deeds.length > DEEDS.length) return null;
  if (!o.deeds.every(deed) || new Set(o.deeds).size !== o.deeds.length || !isInt(o.cash, 0, MAX_MONEY)) return null;
  return { deeds: o.deeds.slice(), cash: o.cash };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseAction(a: any): Action | null {
  if (!a || typeof a !== "object" || Array.isArray(a) || typeof a.type !== "string") return null;
  switch (a.type) {
    case "roll": case "buy": case "decline": case "stop": case "skip": case "accept": case "reject": case "cancel":
      return { type: a.type };
    case "elevator":
      return a.level === 1 || a.level === 2 || a.level === 3 ? { type: "elevator", level: a.level as Level } : null;
    case "go":
      return isInt(a.pick, 0, 63) ? { type: "go", pick: a.pick } : null;
    case "gamble":
      return a.mult === 10 || a.mult === 100 ? { type: "gamble", mult: a.mult } : null;
    case "foreclose": case "sell": case "mortgage": case "unmortgage":
      return deed(a.deed) ? { type: a.type, deed: a.deed } : null;
    case "build":
      return deed(a.deed) && isInt(a.to, 1, 5) ? { type: "build", deed: a.deed, to: a.to as 1 | 2 | 3 | 4 | 5 } : null;
    case "propose": {
      const d = a.deal;
      if (!d || typeof d !== "object" || !isInt(d.to, 0, 7)) return null;
      const give = offer(d.give), get = offer(d.get);
      return give && get ? { type: "propose", deal: { to: d.to, give, get } } : null;
    }
    default:
      return null; // includes "timeUp" (host only)
  }
}
