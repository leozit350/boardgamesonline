// Strict parsing of untrusted client actions before they reach the Life Lanes engine (which
// re-validates). Unknown types, non-integers and out-of-range numbers are rejected here.

import { CAREERS, CARS, HOUSES, INVEST_MAX, LOTTERY_MAX, MAX_PLAYERS, SECTIONS, SPACES } from "@bgo/life-lanes-engine";
import type { Action, AssetId } from "@bgo/life-lanes-engine";
import { isInt } from "../util";

const ITEMS: string[] = [...HOUSES.map((h) => h.id), ...CARS.map((c) => c.id)];
const section = (v: unknown): v is number => isInt(v, 0, SECTIONS.length - 1);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseAction(a: any): Action | null {
  if (!a || typeof a !== "object" || Array.isArray(a) || typeof a.type !== "string") return null;
  switch (a.type) {
    case "spin":
    case "decline":
      return { type: a.type };
    case "setup":
      return isInt(a.career, 0, CAREERS.length - 1) && section(a.start) ? { type: "setup", career: a.career, start: a.start } : null;
    case "jump":
      return section(a.start) ? { type: "jump", start: a.start } : null;
    case "route":
      return isInt(a.to, 0, SPACES.length - 1) ? { type: "route", to: a.to } : null;
    case "target":
      return isInt(a.seat, 0, MAX_PLAYERS - 1) ? { type: "target", seat: a.seat } : null;
    case "career":
      return isInt(a.career, 0, CAREERS.length - 1) ? { type: "career", career: a.career } : null;
    case "invest":
      return isInt(a.amount, 1, INVEST_MAX) ? { type: "invest", amount: a.amount } : null;
    case "buy":
    case "sell":
      return typeof a.item === "string" && ITEMS.includes(a.item) ? { type: a.type, item: a.item as AssetId } : null;
    case "pick":
      return Array.isArray(a.numbers) && a.numbers.length >= 1 && a.numbers.length <= 3 && a.numbers.every((x: unknown) => isInt(x, 1, LOTTERY_MAX))
        ? { type: "pick", numbers: a.numbers.slice() }
        : null;
    default:
      return null;
  }
}
