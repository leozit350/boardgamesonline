// Pure calculations shared by the engine, the views and the bots.

import type { CompanyId, DeedId, DeedState, PlayerState, TrophyId } from "./types";
import { COMPANY_IDS, lowestPrice, priceAt } from "./stocks";
import { DEEDS, DEED_IDS } from "./realEstate";
import {
  CASH_OUT_MULTIPLIER, HOUSE_RULES, LEASE_CAP_STORIES, LEASE_MULTIPLIER, MORTGAGE_INTEREST_PERCENT, SHARE_SUPPLY,
  STORY_BLOCKS, TAX_PERCENT, TROPHY_CASH_OUT, TROPHY_CASH_OUT_ABOVE_SIX, TROPHY_HOCK_VALUE, TROPHY_LIST_VALUE,
} from "./constants";

export class RuleError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

/** The parts of the game a calculation needs; both GameState and PlayerView satisfy it. */
export interface Table {
  players: PlayerState[];
  deeds: Record<DeedId, DeedState>;
  needle: number;
}

export function emptyShares(): Record<CompanyId, number> {
  return { glitterpit: 0, tincan: 0, flopbuster: 0, blandco: 0, boxwell: 0, skyhigh: 0 };
}

export function prices(needle: number): Record<CompanyId, number> {
  const out = emptyShares();
  for (const c of COMPANY_IDS) out[c] = priceAt(c, needle);
  return out;
}

export function totalShares(p: PlayerState): number {
  let n = 0;
  for (const c of COMPANY_IDS) n += p.shares[c];
  return n;
}

export function supplyLeft(t: { players: PlayerState[] }, c: CompanyId): number {
  let held = 0;
  for (const p of t.players) held += p.shares[c];
  return SHARE_SUPPLY - held;
}

export function storiesLeft(t: { deeds: Record<DeedId, DeedState> }): number {
  let built = 0;
  for (const d of DEED_IDS) built += t.deeds[d].stories;
  return STORY_BLOCKS - built;
}

export function stockValue(t: Table, seat: number): number {
  const p = t.players[seat];
  let v = 0;
  for (const c of COMPANY_IDS) v += p.shares[c] * priceAt(c, t.needle);
  return v;
}

export function deedsOwned(t: Table, seat: number): DeedId[] {
  return DEED_IDS.filter((d) => t.deeds[d].owner === seat);
}

/** List value of a deed: price + stories at the per-story price. */
export function deedListValue(d: DeedId, stories: number): number {
  return DEEDS[d].price + stories * DEEDS[d].perStory;
}

/** Mortgage value: half the deed price plus half of what the stories cost. */
export function mortgageValue(d: DeedId, stories: number): number {
  return Math.floor(DEEDS[d].price / 2 + (stories * DEEDS[d].perStory) / 2);
}

export function unmortgageCost(d: DeedId, stories: number): number {
  return Math.ceil((mortgageValue(d, stories) * (100 + MORTGAGE_INTEREST_PERCENT)) / 100);
}

/** Cash-out value of a player's property for the win total. */
export function propertyCashOut(t: Table, seat: number): number {
  const live = deedsOwned(t, seat).filter((d) => !(HOUSE_RULES.pledgedCountAsZero && t.deeds[d].mortgaged));
  if (live.length === 0) return 0;
  const mult = CASH_OUT_MULTIPLIER[live.length];
  let v = 0;
  for (const d of live) v += mult * DEEDS[d].price + t.deeds[d].stories * DEEDS[d].perStory;
  return v;
}

/** Cash-out value of `count` trophies in total. */
export function trophyCashOutFor(count: number): number {
  if (count <= 0) return 0;
  const each = count < TROPHY_CASH_OUT.length ? TROPHY_CASH_OUT[count] : TROPHY_CASH_OUT_ABOVE_SIX;
  return count * each;
}

export function liveTrophies(p: PlayerState): TrophyId[] {
  return p.trophies.filter((x) => !p.hocked.includes(x));
}

export function trophyCashOut(p: PlayerState): number {
  return trophyCashOutFor(HOUSE_RULES.pledgedCountAsZero ? liveTrophies(p).length : p.trophies.length);
}

/** Net worth for declaring victory: cash + stock at board price + cash-out of property and trophies. */
export function netWorth(t: Table, seat: number): number {
  const p = t.players[seat];
  return p.cash + stockValue(t, seat) + propertyCashOut(t, seat) + trophyCashOut(p);
}

/** Audit Day base: cash + unmortgaged property at list + unhocked trophies at list (stock excluded). */
export function taxBase(t: Table, seat: number): number {
  const p = t.players[seat];
  let v = p.cash + liveTrophies(p).length * TROPHY_LIST_VALUE;
  for (const d of deedsOwned(t, seat)) if (!t.deeds[d].mortgaged) v += deedListValue(d, t.deeds[d].stories);
  return v;
}

export function taxDue(t: Table, seat: number): number {
  return Math.floor((taxBase(t, seat) * TAX_PERCENT) / 100);
}

/** What a Bitter Pill takes: cash + stock at board price + unmortgaged property and unhocked trophies at list. */
export function pillAmount(t: Table, seat: number): number {
  return taxBase(t, seat) + stockValue(t, seat);
}

/** Most cash a debtor can still raise: stock at the lowest price, mortgages, hocking. */
export function liquidationValue(t: Table, seat: number): number {
  const p = t.players[seat];
  let v = 0;
  for (const c of COMPANY_IDS) v += p.shares[c] * lowestPrice(c);
  for (const d of deedsOwned(t, seat)) if (!t.deeds[d].mortgaged) v += mortgageValue(d, t.deeds[d].stories);
  v += liveTrophies(p).length * TROPHY_HOCK_VALUE;
  return v;
}

/** Owner of the single tallest building, or null (no buildings, or a tie between owners). */
export function tallestOwner(t: Table): number | null {
  let max = 0;
  for (const d of DEED_IDS) if (t.deeds[d].owner !== null) max = Math.max(max, t.deeds[d].stories);
  if (max === 0) return null;
  const owners = new Set<number>();
  for (const d of DEED_IDS) if (t.deeds[d].owner !== null && t.deeds[d].stories === max) owners.add(t.deeds[d].owner!);
  if (owners.size === 1) return [...owners][0];
  return HOUSE_RULES.tallestTieExempts ? -2 : null;
}

/** Lease `payer` owes for landing on deed `d` (0 when unowned, own, mortgaged, or payer has the tallest building). */
export function leaseDue(t: Table, d: DeedId, payer: number): number {
  const st = t.deeds[d];
  if (st.owner === null || st.owner === payer || st.mortgaged) return 0;
  if (tallestOwner(t) === payer) return 0;
  const owned = deedsOwned(t, st.owner).length;
  return DEEDS[d].leases[Math.min(st.stories, LEASE_CAP_STORIES)] * LEASE_MULTIPLIER[owned];
}

export function isInt(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x);
}
