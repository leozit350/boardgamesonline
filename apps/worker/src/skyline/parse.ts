// Strict parsing of untrusted client actions before they reach the Skyline engine (which re-validates).
// Unknown types, non-integers and out-of-range numbers are rejected here. `timeUp` is never
// accepted from a client: only the room (HOST) closes auctions and deal offers.

import { BONUSES, DISTRICTS, HAZARDS } from "@bgo/skyline-engine";
import type { Action, Offer, PieceKind, SpecialKind } from "@bgo/skyline-engine";
import { isInt } from "../util";

const MAX_MONEY = 10_000_000_000;
const district = (v: unknown): v is number => isInt(v, 0, DISTRICTS.length - 1);
const PIECES: readonly string[] = [...HAZARDS, ...BONUSES];
const SPECIALS: readonly string[] = ["stadium", "skyscraper", "tower"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function offer(o: any): Offer | null {
  if (!o || typeof o !== "object" || Array.isArray(o) || !Array.isArray(o.districts) || o.districts.length > DISTRICTS.length) return null;
  if (!o.districts.every(district) || new Set(o.districts).size !== o.districts.length || !isInt(o.cash, 0, MAX_MONEY)) return null;
  return { districts: o.districts.slice(), cash: o.cash };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseAction(a: any): Action | null {
  if (!a || typeof a !== "object" || Array.isArray(a) || typeof a.type !== "string") return null;
  switch (a.type) {
    case "roll": case "payFine": case "useCard": case "buy": case "decline": case "pass": case "skip": case "payRent": case "usePass":
    case "pressBuild": case "accept": case "reject": case "cancel": case "endTurn":
      return { type: a.type };
    case "pick": case "jump": case "railroad": case "removeHazard": case "mortgage": case "unmortgage":
      return district(a.district) ? { type: a.type, district: a.district } : null;
    case "bid":
      return isInt(a.amount, 1, MAX_MONEY) ? { type: "bid", amount: a.amount } : null;
    case "plan":
      return district(a.district) && PIECES.includes(a.piece) ? { type: "plan", district: a.district, piece: a.piece as PieceKind } : null;
    case "build":
      return district(a.district) && isInt(a.res, 0, 8) && isInt(a.ind, 0, 8) ? { type: "build", district: a.district, res: a.res, ind: a.ind } : null;
    case "special":
      return district(a.district) && SPECIALS.includes(a.kind) ? { type: "special", district: a.district, kind: a.kind as SpecialKind } : null;
    case "propose": {
      const d = a.deal;
      if (!d || typeof d !== "object" || !isInt(d.to, 0, 5)) return null;
      const give = offer(d.give), get = offer(d.get);
      return give && get ? { type: "propose", deal: { to: d.to, give, get } } : null;
    }
    default:
      return null; // includes "timeUp" (host only)
  }
}
