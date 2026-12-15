// Pure calculations on a game table (a GameState or a PlayerView): which deeds are in play, rents,
// building plans and costs, net worth and liquidation value. Nothing here mutates anything.

import { BOARDS, DEEDS, DEED_SPACE, TRACK_LENGTH, UNMORTGAGE_FEE, VARIANT_RULES, type Level, type Variant } from "./data";
import type { BuildLevel, PropState, Supply } from "./types";

export interface Table {
  props: PropState[];
  supply: Supply;
  players: { cash: number; alive: boolean }[];
  round: number;
  /** GameState has config.variant, PlayerView has variant. */
  config?: { variant: Variant };
  variant?: Variant;
}

export const variantOf = (t: Table): Variant => (t.config ? t.config.variant : t.variant!);
export const levelsOf = (t: Table): number => VARIANT_RULES[variantOf(t)].levels;
export const deedInPlay = (t: Table, d: number): boolean => DEEDS[d].level <= levelsOf(t);
export const levelsInPlay = (t: Table): Level[] => ([1, 2, 3] as Level[]).filter((l) => l <= levelsOf(t));

/** All deed indices in play. */
export function deedsInPlay(t: Table): number[] {
  const out: number[] = [];
  for (let d = 0; d < DEEDS.length; d++) if (deedInPlay(t, d)) out.push(d);
  return out;
}

/** Deeds of the same city / transport type / utility group that are in play. */
export function groupDeeds(t: Table, d: number): number[] {
  const g = DEEDS[d].group;
  const out: number[] = [];
  for (let i = 0; i < DEEDS.length; i++) if (DEEDS[i].group === g && deedInPlay(t, i)) out.push(i);
  return out;
}

export function ownedBy(t: Table, seat: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < DEEDS.length; d++) if (t.props[d].owner === seat) out.push(d);
  return out;
}

/** The seat owns every property of the city of deed `d` that is in play ("a full city"). */
export function ownsCity(t: Table, seat: number, d: number): boolean {
  if (DEEDS[d].kind !== "city") return false;
  return groupDeeds(t, d).every((i) => t.props[i].owner === seat);
}

/** Number of deeds of a transport type / utilities the seat owns (mortgaged ones count). */
export function groupCount(t: Table, seat: number, d: number): number {
  return groupDeeds(t, d).filter((i) => t.props[i].owner === seat).length;
}

export function cityMortgaged(t: Table, d: number): boolean {
  return groupDeeds(t, d).some((i) => t.props[i].mortgaged);
}

/** Pieces standing on a property of this building level. */
export function pieces(b: BuildLevel): { gas: number; mall: number; sky: number } {
  return { gas: b === 1 ? 1 : 0, mall: b === 2 ? 1 : b === 3 ? 2 : 0, sky: b === 4 ? 1 : b === 5 ? 2 : 0 };
}

/**
 * Rent due for landing on deed `d` (0 for utilities: those cost 10x / 20x a roll, see utilityMult).
 * Mortgaged: 0. City: the rent tier of its buildings; an unbuilt property of a full city pays double
 * (not in the short game). Transport: by how many of the type the owner holds.
 */
export function rentValue(t: Table, d: number): number {
  const D = DEEDS[d];
  const p = t.props[d];
  if (p.owner === null || p.mortgaged) return 0;
  if (D.kind === "city") {
    if (p.b > 0) return D.rent[p.b];
    return VARIANT_RULES[variantOf(t)].fullCityRules && ownsCity(t, p.owner, d) ? D.rent[0] * 2 : D.rent[0];
  }
  if (D.kind === "transport") return D.rent[Math.max(0, groupCount(t, p.owner, d) - 1)];
  return 0;
}

/** Multiplier of a utility landing: 20 when the owner holds every utility in play, else 10. */
export function utilityMult(t: Table, d: number): number {
  const p = t.props[d];
  if (p.owner === null) return 10;
  return groupDeeds(t, d).every((i) => t.props[i].owner === p.owner) && groupDeeds(t, d).length > 1 ? 20 : 10;
}

/** Cash needed to lift the mortgage of deed `d`. */
export const unmortgageCost = (d: number): number => DEEDS[d].mortgage + UNMORTGAGE_FEE;

/** Refund (half of what the top piece cost) and the building level left after selling one step back. */
export function sellStep(d: number, b: BuildLevel): { to: BuildLevel; refund: number; piece: "gas" | "mall" | "sky" } | null {
  const D = DEEDS[d];
  switch (b) {
    case 0: return null;
    case 1: return { to: 0, refund: D.gasCost / 2, piece: "gas" };
    case 2: return { to: 0, refund: D.mallCost / 2, piece: "mall" };
    case 3: return { to: 2, refund: D.mallCost / 2, piece: "mall" };
    case 4: return { to: 0, refund: D.skyCost / 2, piece: "sky" };
    case 5: return { to: 4, refund: D.skyCost / 2, piece: "sky" };
  }
}

/** What building up from `b` to `to` costs and which pieces it takes from the box (negative = returned). */
export interface BuildPlan { ok: true; cost: number; take: { gas: number; mall: number; sky: number } }
export interface BuildNo { ok: false; code: string; message: string }

/**
 * Can `seat` raise property `d` to building level `to` right now (cash and timing aside)? Rules: gas
 * station on any unbuilt owned property; malls and skyscrapers need a full city with nothing
 * mortgaged (short game: no such need, but not before every player has had a turn); at most 2 malls then
 * 2 skyscrapers; a mall replaces a gas station (no refund); a skyscraper replaces the malls (no refund);
 * skipping ahead pays for the missing malls (2 malls + the skyscraper).
 */
export function buildPlan(t: Table, seat: number, d: number, to: number, ignoreSupply = false): BuildPlan | BuildNo {
  const no = (code: string, message: string): BuildNo => ({ ok: false, code, message });
  const D = DEEDS[d];
  if (D.kind !== "city") return no("not_city", "Only city properties can be built on");
  const p = t.props[d];
  if (p.owner !== seat) return no("not_owner", "You do not own that property");
  if (p.mortgaged) return no("mortgaged", "Lift the mortgage first");
  if (!Number.isInteger(to) || to < 1 || to > 5) return no("bad_level", "Unknown building");
  if (to <= p.b) return no("no_downgrade", "That property is already built that far");
  const rules = VARIANT_RULES[variantOf(t)];
  if (to === 1 && p.b !== 0) return no("gas_only_empty", "A gas station goes on an empty property");
  if (to >= 2) {
    if (rules.fullCityRules) {
      if (!ownsCity(t, seat, d)) return no("full_city", "Malls and skyscrapers need every property of the city");
      if (cityMortgaged(t, d)) return no("city_mortgaged", "Lift the city's mortgages first");
    } else if (t.round < 2) return no("too_early", "Build once every player has had a turn");
  }
  const have = pieces(p.b);
  const want = pieces(to as BuildLevel);
  let cost = 0;
  if (to === 1) cost = D.gasCost;
  else if (to <= 3) cost = (want.mall - have.mall) * D.mallCost;
  else {
    // Skyscrapers: pay for whatever malls are still missing (the malls themselves are never placed), plus the skyscraper(s).
    const missingMalls = p.b >= 4 ? 0 : 2 - have.mall;
    cost = missingMalls * D.mallCost + (want.sky - have.sky) * D.skyCost;
  }
  const take = { gas: want.gas - have.gas, mall: want.mall - have.mall, sky: want.sky - have.sky };
  if (!ignoreSupply) {
    if (take.gas > t.supply.gas) return no("no_supply", "No gas stations left in the box");
    if (take.mall > t.supply.mall) return no("no_supply", "No malls left in the box");
    if (take.sky > t.supply.sky) return no("no_supply", "No skyscrapers left in the box");
  }
  return { ok: true, cost, take };
}

/** Building levels the seat could build on `d` right now ignoring cash. */
export function buildableLevels(t: Table, seat: number, d: number): (1 | 2 | 3 | 4 | 5)[] {
  const out: (1 | 2 | 3 | 4 | 5)[] = [];
  for (const to of [1, 2, 3, 4, 5] as const) if (buildPlan(t, seat, d, to).ok) out.push(to);
  return out;
}

/** Total paid for the pieces standing on `d` (the value counted at a time-limit finish). */
export function buildingValue(d: number, b: BuildLevel): number {
  const D = DEEDS[d];
  const pc = pieces(b);
  return pc.gas * D.gasCost + pc.mall * D.mallCost + pc.sky * D.skyCost;
}

/** What the bank would pay for every building on `d` (half price). */
export function buildingSellValue(d: number, b: BuildLevel): number {
  return buildingValue(d, b) / 2;
}

/** Net worth for a time-limit finish: cash + property prices + building costs paid. */
export function worth(t: Table, seat: number): number {
  if (!t.players[seat].alive) return 0;
  let w = t.players[seat].cash;
  for (const d of ownedBy(t, seat)) {
    const D = DEEDS[d];
    const p = t.props[d];
    w += p.mortgaged ? Math.max(0, D.price - D.mortgage - UNMORTGAGE_FEE) : D.price;
    w += buildingValue(d, p.b);
  }
  return w;
}

/** Cash the seat could raise right now: cash + all buildings sold + all properties mortgaged. */
export function liquidation(t: Table, seat: number): number {
  let w = t.players[seat].cash;
  for (const d of ownedBy(t, seat)) {
    const p = t.props[d];
    w += buildingSellValue(d, p.b);
    if (!p.mortgaged) w += DEEDS[d].mortgage;
  }
  return w;
}

/** Track length of the level. */
export const trackLen = (level: Level): number => TRACK_LENGTH[level];
/** The space of a deed. */
export const spaceOf = (d: number) => DEED_SPACE[d];
/** The deed standing on a track position, or -1. */
export function deedAt(level: Level, idx: number): number {
  const s = BOARDS[level][idx];
  return s.kind === "deed" ? s.deed : -1;
}

export const aliveSeats = (t: Table): number[] => t.players.map((p, i) => (p.alive ? i : -1)).filter((i) => i >= 0);
