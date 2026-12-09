// Pure calculations shared by the engine, the views and the bots.

import type { CarId, CarState, HouseId } from "./types";
import { CARS, CAREERS, HOUSES, type StepReq } from "./data";
import {
  CAR_SALARY_CUT, CHILD_SALARY_CUT, ECON_DEPRECIATION, LIFE_MARRIED, LIFE_PER_CHILD, LIFE_PER_HOUSE, LUX_CLASSIC_AGE, LUX_CLASSIC_GAIN,
  LUX_DEPRECIATION, LUX_DEPRECIATION_YEARS, MAX_CHILD_SALARY_CUT,
} from "./constants";

/** Shape shared by PlayerState and SeatView for the fields these helpers read. */
export interface PersonLike {
  career: number;
  step: number;
  kids: number;
  married: boolean;
  degree: boolean;
  phd: boolean;
  houses: { id: HouseId; value: number }[];
  cars: { id: CarId; age: number }[];
}

/** The career's salary at the current step (before reductions). */
export function careerSalary(p: { career: number; step: number }): number {
  return CAREERS[p.career]?.steps[p.step]?.salary ?? 0;
}

/** Salary actually paid at turn start: minus 10% per child (max 40%) and 10% per car. */
export function salaryPaid(p: PersonLike): number {
  const cut = Math.min(MAX_CHILD_SALARY_CUT, CHILD_SALARY_CUT * p.kids) + CAR_SALARY_CUT * p.cars.length;
  return Math.max(0, Math.round(careerSalary(p) * (1 - cut)));
}

/** LIFE added at turn start: married, children, houses, cars. */
export function lifePerTurn(p: PersonLike): number {
  let t = (p.married ? LIFE_MARRIED : 0) + LIFE_PER_CHILD * p.kids + LIFE_PER_HOUSE * p.houses.length;
  for (const c of p.cars) t += CARS.find((x) => x.id === c.id)?.lifePerTurn ?? 0;
  return t;
}

/** Extra spaces per spin from cars (both bonuses add up). */
export function moveBonus(p: { cars: { id: CarId }[] }): number {
  let b = 0;
  for (const c of p.cars) b += CARS.find((x) => x.id === c.id)?.moveBonus ?? 0;
  return b;
}

export function carPrice(id: CarId): number {
  return CARS.find((c) => c.id === id)!.price;
}
export function housePrice(id: HouseId): number {
  return HOUSES.find((h) => h.id === id)!.price;
}
export const isHouse = (id: string): id is HouseId => HOUSES.some((h) => h.id === id);
export const isCar = (id: string): id is CarId => CARS.some((c) => c.id === id);

/** Current value of a car of `age` years. */
export function carValue(c: CarState): number {
  const price = carPrice(c.id);
  if (c.id === "econ") return Math.max(0, price - ECON_DEPRECIATION * c.age);
  const low = price - LUX_DEPRECIATION * LUX_DEPRECIATION_YEARS;
  if (c.age <= LUX_DEPRECIATION_YEARS) return price - LUX_DEPRECIATION * c.age;
  if (c.age < LUX_CLASSIC_AGE) return low;
  return low + LUX_CLASSIC_GAIN * (c.age - LUX_CLASSIC_AGE);
}

/** Houses and cars at current value (what selling everything would bring). */
export function assetValue(p: { houses: { value: number }[]; cars: CarState[] }): number {
  return p.houses.reduce((a, h) => a + h.value, 0) + p.cars.reduce((a, c) => a + carValue(c), 0);
}

/** Money to LIFE points at `rate` dollars per point: rounded down for savings, debt costs whole points. */
export function moneyToLife(money: number, rate: number): number {
  return money >= 0 ? Math.floor(money / rate) : -Math.ceil(-money / rate);
}

/** Does `p` meet a step requirement ("c" is met here; it needs a CHANCE spin when it happens)? */
export function meetsReq(p: { degree: boolean; phd: boolean }, req: StepReq): boolean {
  if (req === "d") return p.degree || p.phd;
  if (req === "P") return p.phd;
  return true;
}

/** Careers `p` may switch to on a May Choose a New Career space (same step, requirements met). */
export function careerOptions(p: { career: number; step: number; degree: boolean; phd: boolean }): number[] {
  return CAREERS.filter((c) => c.id !== p.career && meetsReq(p, c.steps[p.step].req)).map((c) => c.id);
}
