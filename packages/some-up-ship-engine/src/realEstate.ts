// The four property deeds. Two tables are known; the other two are HOUSE RULE interpolations
// (linear in price through the two known deeds, rounded to $10); mortgage value is half the price.

import type { DeedId } from "./types";

export interface Deed {
  id: DeedId;
  name: string;
  board: number;
  price: number;
  /** Lease by stories built: ground (0), 1, 2, 3, penthouse (4 or more). */
  leases: readonly [number, number, number, number, number];
  perStory: number;
  /** Mortgage value of the bare deed (half the price). */
  mortgage: number;
  interpolated: boolean;
}

export const DEED_IDS: readonly DeedId[] = ["penthouse", "ladder", "blueprint", "monolith"];

export const DEEDS: Record<DeedId, Deed> = {
  penthouse: { id: "penthouse", name: "Penthouse Plaza Realty", board: 4, price: 1100, leases: [490, 590, 840, 1010, 1260], perStory: 190, mortgage: 550, interpolated: true },
  ladder: { id: "ladder", name: "Ladder & Sons Construction", board: 16, price: 1000, leases: [450, 550, 800, 950, 1100], perStory: 150, mortgage: 500, interpolated: false },
  blueprint: { id: "blueprint", name: "Blueprint Bros. Architects", board: 26, price: 900, leases: [410, 510, 760, 890, 940], perStory: 110, mortgage: 450, interpolated: true },
  monolith: { id: "monolith", name: "Monolith Holdings", board: 37, price: 1250, leases: [550, 650, 900, 1100, 1500], perStory: 250, mortgage: 625, interpolated: false },
};

export function isDeedId(x: unknown): x is DeedId {
  return typeof x === "string" && (DEED_IDS as readonly string[]).includes(x);
}
