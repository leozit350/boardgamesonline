// The six companies and the market strip.
// The market needle sits at position p in [-NEEDLE_MAX, NEEDLE_MAX] (p > 0 = "Up p" from the start column).
// Every company's price is linear in p; the strip has 39 columns.

import type { CompanyId } from "./types";

export const NEEDLE_MAX = 19;

export interface Company {
  id: CompanyId;
  name: string;
  short: string;
  slogan: string;
  color: string;
  /** Price at the start column. */
  base: number;
  /** Price change per column Up (negative: the price falls when the needle goes Up). */
  slope: number;
}

export const COMPANY_IDS: readonly CompanyId[] = ["glitterpit", "tincan", "flopbuster", "blandco", "boxwell", "skyhigh"];

export const COMPANIES: Record<CompanyId, Company> = {
  glitterpit: { id: "glitterpit", name: "Glitterpit Mining", short: "Glitterpit", slogan: "We dig it.", color: "#e6b422", base: 106, slope: -4 },
  tincan: { id: "tincan", name: "Tin Can Records", short: "Tin Can", slogan: "Hits on a shoestring.", color: "#3a9d4a", base: 67, slope: -3 },
  flopbuster: { id: "flopbuster", name: "Flopbuster Pictures", short: "Flopbuster", slogan: "Coming soon to a bargain bin near you.", color: "#37474f", base: 67, slope: 3 },
  blandco: { id: "blandco", name: "Blandco Holdings", short: "Blandco", slogan: "Reliably unremarkable.", color: "#7e57c2", base: 39, slope: -1 },
  boxwell: { id: "boxwell", name: "Boxwell Supply", short: "Boxwell", slogan: "A box for every occasion.", color: "#1e88e5", base: 56, slope: 2 },
  skyhigh: { id: "skyhigh", name: "Skyhigh Air", short: "Skyhigh", slogan: "Prices that soar.", color: "#f57c00", base: 106, slope: 4 },
};

export function isCompanyId(x: unknown): x is CompanyId {
  return typeof x === "string" && (COMPANY_IDS as readonly string[]).includes(x);
}

/** Board price of a company with the needle at p. */
export function priceAt(c: CompanyId, p: number): number {
  const co = COMPANIES[c];
  return co.base + co.slope * p;
}

/** The lowest price on the company's strip row (forced sales use it). */
export function lowestPrice(c: CompanyId): number {
  return Math.min(priceAt(c, -NEEDLE_MAX), priceAt(c, NEEDLE_MAX));
}

export function highestPrice(c: CompanyId): number {
  return Math.max(priceAt(c, -NEEDLE_MAX), priceAt(c, NEEDLE_MAX));
}

/** The whole strip row, index 0 = Down 19 ... index 38 = Up 19. */
export function stripRow(c: CompanyId): number[] {
  const row: number[] = [];
  for (let p = -NEEDLE_MAX; p <= NEEDLE_MAX; p++) row.push(priceAt(c, p));
  return row;
}

/**
 * Move the needle by delta with the bounce rule: on reaching an end it turns round and the
 * remaining steps count back the other way.
 */
export function moveNeedle(p: number, delta: number): number {
  let t = p + delta;
  for (let i = 0; i < 8 && (t > NEEDLE_MAX || t < -NEEDLE_MAX); i++) {
    if (t > NEEDLE_MAX) t = 2 * NEEDLE_MAX - t;
    else t = -2 * NEEDLE_MAX - t;
  }
  return t;
}

/** Split a share count into stock cards for display (largest first), using the per-company card set. */
export function shareCards(shares: number): number[] {
  const out: number[] = [];
  let left = shares;
  for (const d of [500, 100, 50, 20, 10, 1]) {
    while (left >= d) {
      out.push(d);
      left -= d;
    }
  }
  return out;
}
