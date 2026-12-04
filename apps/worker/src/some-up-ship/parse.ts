// Strict parsing of untrusted client actions before they reach the engine (which re-validates).
// Unknown types, non-integers, out-of-range numbers and unknown ids are rejected here.
// `dareResult` is never accepted from a client: only the room (HOST) settles dares.

import { BOARD_SIZE, COMPANY_IDS, DEED_IDS, MAX_PLAYERS, SHARE_SUPPLY, STORY_BLOCKS, TROPHY_IDS } from "@bgo/some-up-ship-engine";
import type { Action, ChoiceOption, CompanyId, DeedId, TrophyId } from "@bgo/some-up-ship-engine";
import { isInt } from "../util";

const MAX_MONEY = 1_000_000_000;
const CHOICES: readonly ChoiceOption[] = ["pay", "penance", "skip", "perform"];

const company = (v: unknown): v is CompanyId => typeof v === "string" && (COMPANY_IDS as readonly string[]).includes(v);
const deed = (v: unknown): v is DeedId => typeof v === "string" && (DEED_IDS as readonly string[]).includes(v);
const trophy = (v: unknown): v is TrophyId => typeof v === "string" && (TROPHY_IDS as readonly string[]).includes(v);
const seat = (v: unknown): v is number => isInt(v, 0, MAX_PLAYERS - 1);
const shares = (v: unknown): v is number => isInt(v, 1, SHARE_SUPPLY);
const money = (v: unknown): v is number => isInt(v, 1, MAX_MONEY);

/** Distinct seats, 1..MAX_PLAYERS-1 entries. */
function seatList(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_PLAYERS - 1) return null;
  const out: number[] = [];
  for (const x of v) {
    if (!seat(x) || out.includes(x)) return null;
    out.push(x);
  }
  return out;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseAction(a: any): Action | null {
  if (!a || typeof a !== "object" || Array.isArray(a) || typeof a.type !== "string") return null;
  switch (a.type) {
    case "roll":
      if (a.dir === undefined) return { type: "roll" };
      return a.dir === "cw" || a.dir === "ccw" ? { type: "roll", dir: a.dir } : null;
    case "sellStock":
      return company(a.company) && shares(a.shares) ? { type: "sellStock", company: a.company, shares: a.shares } : null;
    case "build":
      return deed(a.deed) && isInt(a.stories, 1, STORY_BLOCKS) ? { type: "build", deed: a.deed, stories: a.stories } : null;
    case "mortgage":
    case "unmortgage":
      return deed(a.deed) ? { type: a.type, deed: a.deed } : null;
    case "hock":
    case "redeem":
      return trophy(a.trophy) ? { type: a.type, trophy: a.trophy } : null;
    case "raid": {
      if (!seat(a.target) || !Array.isArray(a.purchases) || a.purchases.length < 1 || a.purchases.length > COMPANY_IDS.length) return null;
      const purchases: { company: CompanyId; shares: number }[] = [];
      for (const p of a.purchases) {
        if (!p || typeof p !== "object" || !company(p.company) || !shares(p.shares) || purchases.some((q) => q.company === p.company)) return null;
        purchases.push({ company: p.company, shares: p.shares });
      }
      return { type: "raid", target: a.target, purchases };
    }
    case "declare":
    case "endTurn":
    case "attend":
    case "buyDeed":
    case "decline":
    case "done":
    case "pass":
    case "pay":
    case "useLoophole":
    case "swallow":
      return { type: a.type };
    case "buyShares":
      return company(a.company) && shares(a.shares) ? { type: "buyShares", company: a.company, shares: a.shares } : null;
    case "buyTrophy":
      return trophy(a.trophy) ? { type: "buyTrophy", trophy: a.trophy } : null;
    case "bid":
      return money(a.amount) ? { type: "bid", amount: a.amount } : null;
    case "challenge": {
      const opponents = seatList(a.opponents);
      if (!opponents) return null;
      if (a.stake === undefined) return { type: "challenge", opponents };
      return money(a.stake) ? { type: "challenge", opponents, stake: a.stake } : null;
    }
    case "bankBet":
      return money(a.stake) ? { type: "bankBet", stake: a.stake } : null;
    case "respond":
      return typeof a.accept === "boolean" ? { type: "respond", accept: a.accept } : null;
    case "choose":
      return CHOICES.includes(a.option) ? { type: "choose", option: a.option } : null;
    case "pickCompany":
      return a.company === null || company(a.company) ? { type: "pickCompany", company: a.company } : null;
    case "pickSpace":
      return isInt(a.space, 0, BOARD_SIZE - 1) ? { type: "pickSpace", space: a.space } : null;
    case "pickDirection":
      return a.dir === "up" || a.dir === "down" ? { type: "pickDirection", dir: a.dir } : null;
    default:
      return null; // includes "dareResult" (host only)
  }
}
