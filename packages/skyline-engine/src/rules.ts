// Pure rule calculations. Every function works on a GameState or a PlayerView (same fields).

import { BONUSES, DISTRICTS, GROUPS, HAZARDS, SPACES, SUPPLY, type CardTask, type PieceKind } from "./data";
import type { DistrictState, PlayerState, Supply } from "./types";
import { MAX_BLOCKS, STADIUM_INCOME } from "./constants";

export interface Table {
  districts: DistrictState[];
  players: PlayerState[];
}

/** District ids of each colour group. */
export const GROUP_DISTRICTS: readonly (readonly number[])[] = GROUPS.map((_, g) => DISTRICTS.map((d, i) => (d.group === g ? i : -1)).filter((i) => i >= 0));
/** Track space of each district. */
export const DISTRICT_SPACE: readonly number[] = DISTRICTS.map((_, i) => SPACES.findIndex((s) => s.kind === "district" && s.district === i));

export const isHazard = (p: PieceKind) => (HAZARDS as readonly string[]).includes(p);
export const isBonus = (p: PieceKind) => (BONUSES as readonly string[]).includes(p);

export function blocks(ds: DistrictState): number {
  return ds.res + ds.ind;
}

/** Blocks that count for rent: industrial only under a hazard. */
export function countingBlocks(ds: DistrictState): number {
  return ds.hazard ? ds.ind : ds.res + ds.ind;
}

/** Rent of a district from its blocks alone (no doubling). */
export function baseRent(ds: DistrictState, d: number): number {
  const n = Math.min(countingBlocks(ds), MAX_BLOCKS);
  return n === 0 ? DISTRICTS[d].land : DISTRICTS[d].rent[n - 1];
}

export function groupHasSkyscraper(t: Table, g: number): boolean {
  return GROUP_DISTRICTS[g].some((i) => t.districts[i].skyscraper);
}

export function ownsTower(t: Table, seat: number): boolean {
  return t.districts.some((x) => x.tower && x.owner === seat);
}

/**
 * Rent value of a district: the rent another player pays when landing on it, also its mortgage value
 * and its end-of-game value. Doubled once if a skyscraper stands in its group or its owner has the
 * tower (never twice).
 */
export function rentValue(t: Table, d: number): number {
  const ds = t.districts[d];
  const r = baseRent(ds, d);
  const dbl = groupHasSkyscraper(t, DISTRICTS[d].group) || (ds.owner !== null && ownsTower(t, ds.owner));
  return dbl ? r * 2 : r;
}

export function ownedBy(t: Table, seat: number): number[] {
  const out: number[] = [];
  t.districts.forEach((x, i) => { if (x.owner === seat) out.push(i); });
  return out;
}

export function ownsGroup(t: Table, seat: number, g: number): boolean {
  return GROUP_DISTRICTS[g].every((i) => t.districts[i].owner === seat);
}

export function fullGroups(t: Table, seat: number): number[] {
  return GROUPS.map((_, g) => g).filter((g) => ownsGroup(t, seat, g));
}

export function stadiumsOwned(t: Table, seat: number): number {
  return t.districts.filter((x) => x.stadium && x.owner === seat).length;
}

export function stadiumIncome(t: Table, seat: number): number {
  return stadiumsOwned(t, seat) * STADIUM_INCOME;
}

export function hasIndustry(t: Table, seat: number): boolean {
  return t.districts.some((x) => x.owner === seat && x.ind > 0);
}

/** Cash the seat could raise by mortgaging every unmortgaged district it owns. */
export function mortgageable(t: Table, seat: number): number {
  let sum = 0;
  t.districts.forEach((x, i) => { if (x.owner === seat && !x.mortgaged) sum += rentValue(t, i); });
  return sum;
}

/** Cash plus the rent value of every unmortgaged district owned (the final score). */
export function worth(t: Table, seat: number): number {
  const p = t.players[seat];
  if (!p.alive) return 0;
  return p.cash + mortgageable(t, seat);
}

export function unownedDistricts(t: Table): number[] {
  const out: number[] = [];
  t.districts.forEach((x, i) => { if (x.owner === null) out.push(i); });
  return out;
}

export interface PlanOpts {
  /** Only these pieces (default: any). */
  pieces?: readonly PieceKind[];
  /** A hazard may go on any district without a bonus building, your own included (cards). */
  anyOwner?: boolean;
}

/** Can `seat` place `piece` on district `d` now (planning permission)? */
export function canPlan(t: Table & { supply: Supply }, seat: number, d: number, piece: PieceKind, opts: PlanOpts = {}): boolean {
  const ds = t.districts[d];
  if (!ds || ds.hazard || ds.bonus) return false;
  if (opts.pieces && !opts.pieces.includes(piece)) return false;
  if (isHazard(piece)) {
    if ((t.supply.hazards as Record<string, number>)[piece] <= 0) return false;
    return opts.anyOwner || ds.owner !== seat; // another player's district, or an unowned one
  }
  if (isBonus(piece)) {
    if ((t.supply.bonuses as Record<string, number>)[piece] <= 0) return false;
    return ds.owner === seat || ds.owner === null; // your own district, or an unowned one
  }
  return false;
}

export function legalPlans(t: Table & { supply: Supply }, seat: number, opts: PlanOpts = {}): { district: number; piece: PieceKind }[] {
  const out: { district: number; piece: PieceKind }[] = [];
  for (let d = 0; d < t.districts.length; d++) {
    for (const piece of (opts.pieces ?? [...HAZARDS, ...BONUSES]) as PieceKind[]) if (canPlan(t, seat, d, piece, opts)) out.push({ district: d, piece });
  }
  return out;
}

/** Block pieces still in the box. */
export function blocksLeft(t: Table): { res: number; ind: number } {
  let res = 0, ind = 0;
  for (const x of t.districts) { res += x.res; ind += x.ind; }
  return { res: SUPPLY.resBlocks - res, ind: SUPPLY.indBlocks - ind };
}

/** Districts a card task may target. */
export function cardTargets(t: Table, seat: number, task: CardTask): number[] {
  const out: number[] = [];
  const free = blocksLeft(t).res;
  t.districts.forEach((x, d) => {
    const theirs = x.owner !== null && x.owner !== seat && t.players[x.owner].alive;
    let ok = false;
    switch (task) {
      case "repossess": ok = x.owner === seat; break;
      case "inherit": ok = x.owner === null; break;
      case "steal": ok = theirs && !ownsGroup(t, x.owner!, DISTRICTS[d].group); break;
      case "freeBlock": ok = x.owner === seat && !x.mortgaged && x.res + x.ind < MAX_BLOCKS && free > 0; break;
      case "earthquake": ok = theirs && x.bonus !== null; break;
    }
    if (ok) out.push(d);
  });
  return out;
}

/** Spaces passed and landed on moving `steps` clockwise from `from`. */
export function pathFrom(from: number, steps: number, size: number): number[] {
  const out: number[] = [];
  for (let i = 1; i <= steps; i++) out.push((from + i) % size);
  return out;
}
