// Strict parsing of untrusted client actions before they reach the Art engine (which re-validates).
// Unknown types, non-integers and out-of-range numbers are rejected here. `closeAuction` is never
// accepted from a client: only the room (HOST) closes auctions.

import { PAINTING_COUNT } from "@bgo/art-engine";
import type { Action } from "@bgo/art-engine";
import { isInt } from "../util";

const MAX_MONEY = 1_000_000_000;
const painting = (v: unknown): v is number => isInt(v, 0, PAINTING_COUNT - 1);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseAction(a: any): Action | null {
  if (!a || typeof a !== "object" || Array.isArray(a) || typeof a.type !== "string") return null;
  switch (a.type) {
    case "roll":
    case "buy":
    case "decline":
    case "pass":
      return { type: a.type };
    case "sell":
    case "buyFrom":
    case "pick":
      return painting(a.painting) ? { type: a.type, painting: a.painting } : null;
    case "bid":
      return isInt(a.amount, 1, MAX_MONEY) ? { type: "bid", amount: a.amount } : null;
    default:
      return null; // includes "closeAuction" (host only)
  }
}
