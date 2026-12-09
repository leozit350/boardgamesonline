// ============================================================================================
// Skyline BOARD DATA: the one file to edit when board numbers change.
//
// Everything printed on the physical board, the district cards, the Lucky break cards and the
// electronic unit lives here. The rules engine (game.ts, rules.ts) reads only these exports, so
// this file can be replaced wholesale as long as the shapes below are kept:
//   GROUPS     colour groups (order = display order)
//   DISTRICTS  22 districts: group, price, land rent, block costs, skyscraper cost, rent for 1..8 blocks
//   SPACES     the 40 track spaces, clockwise from Start (index 0)
//   GO_WAGE, LUCKY_CARDS, BUILD_ODDS, SUPPLY, HAZARD_SIZE
//
// STATUS: the track layout, prices, land rents, rent tables, building costs, wage, industry tax
// amounts, card effects and most piece counts follow the published game (recovered from photos of
// the board, deeds and cards). Names, colours and card wording are our own. Still ASSUMED (see
// docs/DESIGN.md, "Skyline: assumptions"): the Build button odds, the hazard / bonus building piece
// counts, and the second industry tax amount (same as the first).
// Money is whole dollars ($1M = 1_000_000).
// ============================================================================================

const k = 1_000;
const M = 1_000_000;

export interface GroupData {
  /** Stable id used in code and CSS (sk-g-<id>). */
  id: string;
  name: string;
  /** Display colour. */
  color: string;
}

export interface DistrictData {
  name: string;
  /** Index into GROUPS. */
  group: number;
  price: number;
  /** Rent with no blocks (or only hazard-cancelled residential blocks). */
  land: number;
  /** Cost of one residential block. */
  resCost: number;
  /** Cost of one industrial block. */
  indCost: number;
  /** Cost of this group's skyscraper when built on this district. */
  skyscraper: number;
  /** Rent with 1..8 counting blocks (index 0 = 1 block). */
  rent: readonly [number, number, number, number, number, number, number, number];
}

export type HazardKind = "dump" | "power" | "sewage" | "prison";
export type BonusKind = "school" | "park" | "waterTower" | "windFarm";
export type PieceKind = HazardKind | BonusKind;

export type SpaceData =
  | { kind: "start" }
  | { kind: "district"; district: number }
  | { kind: "lucky" }
  /** Pay `amount` if you own any industrial blocks. */
  | { kind: "tax"; amount: number }
  | { kind: "auction" }
  /** Build one of these two pieces (a hazard or a bonus building). */
  | { kind: "planning"; hazard: HazardKind; bonus: BonusKind }
  | { kind: "lockup" }
  | { kind: "rest" }
  | { kind: "toLockup" };

// ------------------------------------------------------------------ colour groups (our names and colours)

export const GROUPS: readonly GroupData[] = [
  { id: "riverside", name: "Riverside", color: "#2bb3a3" },
  { id: "market", name: "Old Market", color: "#93c13a" },
  { id: "canal", name: "Canal Quarter", color: "#f08a5d" },
  { id: "campus", name: "University Hill", color: "#8e6cdf" },
  { id: "arts", name: "Arts District", color: "#e9a92a" },
  { id: "midtown", name: "Midtown", color: "#3d9be9" },
  { id: "finance", name: "Financial Row", color: "#e0527e" },
  { id: "summit", name: "Summit", color: "#3f5470" },
];

// ------------------------------------------------------------------ districts (published numbers, our names)
// Values from the published district cards and board, in thousands. Order and groups follow the board.

const R = (...xs: number[]) => xs.map((x) => x * k) as unknown as DistrictData["rent"];

export const DISTRICTS: readonly DistrictData[] = [
  { name: "Dockside Lane", group: 0, price: 600 * k, land: 20 * k, resCost: 500 * k, indCost: 1000 * k, skyscraper: 2000 * k, rent: R(100, 200, 400, 800, 1600, 2200, 3000, 5500) },
  { name: "Ferry Row", group: 0, price: 600 * k, land: 40 * k, resCost: 500 * k, indCost: 1000 * k, skyscraper: 2000 * k, rent: R(200, 400, 800, 1600, 2200, 3000, 4000, 7000) },
  { name: "Corn Exchange", group: 1, price: 1000 * k, land: 60 * k, resCost: 500 * k, indCost: 1000 * k, skyscraper: 2000 * k, rent: R(300, 600, 1200, 1800, 2500, 3500, 5000, 7500) },
  { name: "Tanners Yard", group: 1, price: 1000 * k, land: 60 * k, resCost: 500 * k, indCost: 1000 * k, skyscraper: 2000 * k, rent: R(300, 600, 1200, 1800, 2500, 3500, 5000, 7500) },
  { name: "Bell Street", group: 1, price: 1200 * k, land: 80 * k, resCost: 500 * k, indCost: 1000 * k, skyscraper: 2000 * k, rent: R(400, 800, 1500, 2500, 3500, 4500, 6000, 8500) },
  { name: "Lock Gate", group: 2, price: 1400 * k, land: 100 * k, resCost: 1000 * k, indCost: 2000 * k, skyscraper: 3000 * k, rent: R(500, 1000, 2000, 3000, 4000, 5000, 6500, 9000) },
  { name: "Barge Walk", group: 2, price: 1400 * k, land: 100 * k, resCost: 1000 * k, indCost: 2000 * k, skyscraper: 3000 * k, rent: R(500, 1000, 2000, 3000, 4000, 5000, 6500, 9000) },
  { name: "Willow Wharf", group: 2, price: 1600 * k, land: 120 * k, resCost: 1000 * k, indCost: 2000 * k, skyscraper: 3000 * k, rent: R(600, 1200, 2400, 3500, 4500, 5500, 7000, 9500) },
  { name: "Scholars Green", group: 3, price: 1800 * k, land: 140 * k, resCost: 1000 * k, indCost: 2000 * k, skyscraper: 3000 * k, rent: R(700, 1400, 2800, 3800, 4800, 6000, 7500, 10000) },
  { name: "Observatory Rise", group: 3, price: 1800 * k, land: 140 * k, resCost: 1000 * k, indCost: 2000 * k, skyscraper: 3000 * k, rent: R(700, 1400, 2800, 3800, 4800, 6000, 7500, 10000) },
  { name: "Quad Gardens", group: 3, price: 2000 * k, land: 160 * k, resCost: 1000 * k, indCost: 2000 * k, skyscraper: 3000 * k, rent: R(800, 1600, 3000, 4000, 5000, 6200, 8000, 11000) },
  { name: "Gallery Mile", group: 4, price: 2200 * k, land: 180 * k, resCost: 1500 * k, indCost: 3000 * k, skyscraper: 4000 * k, rent: R(900, 1800, 3500, 4500, 5500, 6500, 8500, 12000) },
  { name: "Foundry Lofts", group: 4, price: 2200 * k, land: 180 * k, resCost: 1500 * k, indCost: 3000 * k, skyscraper: 4000 * k, rent: R(900, 1800, 3500, 4500, 5500, 6500, 8500, 12000) },
  { name: "Mural Square", group: 4, price: 2400 * k, land: 200 * k, resCost: 1500 * k, indCost: 3000 * k, skyscraper: 4000 * k, rent: R(1000, 2000, 3800, 4800, 5800, 6800, 8800, 13500) },
  { name: "Central Plaza", group: 5, price: 2600 * k, land: 220 * k, resCost: 1500 * k, indCost: 3000 * k, skyscraper: 4000 * k, rent: R(1100, 2200, 4000, 5000, 6000, 7000, 10000, 14000) },
  { name: "Union Crossing", group: 5, price: 2600 * k, land: 220 * k, resCost: 1500 * k, indCost: 3000 * k, skyscraper: 4000 * k, rent: R(1100, 2200, 4000, 5000, 6000, 7000, 10000, 14000) },
  { name: "Clocktower Way", group: 5, price: 2800 * k, land: 240 * k, resCost: 1500 * k, indCost: 3000 * k, skyscraper: 4000 * k, rent: R(1200, 2400, 4200, 5200, 6200, 8200, 10500, 15000) },
  { name: "Exchange Court", group: 6, price: 3000 * k, land: 260 * k, resCost: 2000 * k, indCost: 4000 * k, skyscraper: 5000 * k, rent: R(1300, 2600, 4400, 5300, 6500, 8500, 11000, 15500) },
  { name: "Bullion Street", group: 6, price: 3000 * k, land: 260 * k, resCost: 2000 * k, indCost: 4000 * k, skyscraper: 5000 * k, rent: R(1300, 2600, 4400, 5300, 6500, 8500, 11000, 15500) },
  { name: "Ledger Heights", group: 6, price: 3200 * k, land: 280 * k, resCost: 2000 * k, indCost: 4000 * k, skyscraper: 5000 * k, rent: R(1500, 3000, 4500, 5500, 7000, 9000, 12000, 16000) },
  { name: "Summit Park", group: 7, price: 3500 * k, land: 350 * k, resCost: 2000 * k, indCost: 4000 * k, skyscraper: 5000 * k, rent: R(1750, 4500, 5500, 7000, 9000, 11000, 16000, 18000) },
  { name: "Crown Terrace", group: 7, price: 4000 * k, land: 500 * k, resCost: 2000 * k, indCost: 4000 * k, skyscraper: 5000 * k, rent: R(3000, 5000, 8000, 10000, 12000, 15000, 18000, 20000) },
];

// ------------------------------------------------------------------ the 40-space track (published layout)
// Corners at 0 (Start), 10 (Lockup / just visiting), 20 (Rest stop: the rent pass), 30 (go to Lockup).

const d = (district: number): SpaceData => ({ kind: "district", district });

export const SPACES: readonly SpaceData[] = [
  { kind: "start" }, //          0
  d(0), //                       1  Dockside Lane
  { kind: "lucky" }, //          2
  d(1), //                       3  Ferry Row
  { kind: "tax", amount: 2 * M }, // 4  Industry tax
  { kind: "planning", hazard: "dump", bonus: "park" }, // 5
  d(2), //                       6  Corn Exchange
  { kind: "lucky" }, //          7
  d(3), //                       8  Tanners Yard
  d(4), //                       9  Bell Street
  { kind: "lockup" }, //         10
  d(5), //                       11 Lock Gate
  { kind: "auction" }, //        12
  d(6), //                       13 Barge Walk
  d(7), //                       14 Willow Wharf
  { kind: "planning", hazard: "prison", bonus: "school" }, // 15
  d(8), //                       16 Scholars Green
  { kind: "lucky" }, //          17
  d(9), //                       18 Observatory Rise
  d(10), //                      19 Quad Gardens
  { kind: "rest" }, //           20
  d(11), //                      21 Gallery Mile
  { kind: "lucky" }, //          22
  d(12), //                      23 Foundry Lofts
  d(13), //                      24 Mural Square
  { kind: "planning", hazard: "sewage", bonus: "waterTower" }, // 25
  d(14), //                      26 Central Plaza
  d(15), //                      27 Union Crossing
  { kind: "lucky" }, //          28
  d(16), //                      29 Clocktower Way
  { kind: "toLockup" }, //       30
  d(17), //                      31 Exchange Court
  d(18), //                      32 Bullion Street
  { kind: "auction" }, //        33
  d(19), //                      34 Ledger Heights
  { kind: "planning", hazard: "power", bonus: "windFarm" }, // 35
  { kind: "lucky" }, //          36
  d(20), //                      37 Summit Park
  { kind: "tax", amount: 2 * M }, // 38 Industry tax (amount ASSUMED equal to space 4)
  d(21), //                      39 Crown Terrace
];

// ------------------------------------------------------------------ money printed on the board

/** Wage for passing (or landing on) Start. */
export const GO_WAGE = 2 * M;

// ------------------------------------------------------------------ the Build button (ASSUMED odds: the unit is electronic)

export type BuildResult = { kind: "blocks"; blocks: 1 | 2 | 3 } | { kind: "railroad" };

/** Outcomes of one Build button press with their weights (any positive numbers; they are normalised). */
export const BUILD_ODDS: readonly { result: BuildResult; weight: number }[] = [
  { result: { kind: "blocks", blocks: 1 }, weight: 35 },
  { result: { kind: "blocks", blocks: 2 }, weight: 30 },
  { result: { kind: "blocks", blocks: 3 }, weight: 20 },
  { result: { kind: "railroad" }, weight: 15 },
];

// ------------------------------------------------------------------ pieces

export const HAZARDS: readonly HazardKind[] = ["dump", "power", "sewage", "prison"];
export const BONUSES: readonly BonusKind[] = ["school", "park", "waterTower", "windFarm"];

/** Hazard sizes in blocks (from the rulebook): removal costs HAZARD_REMOVAL_PER_BLOCK per block. */
export const HAZARD_SIZE: Readonly<Record<HazardKind, number>> = { dump: 2, power: 3, sewage: 3, prison: 4 };

/** Pieces in the box. */
export const SUPPLY = {
  /** Block pieces add up to these many blocks (residential: 8x1 + 2x2 + 3x3; industrial: 8x1 + 4x2 + 8x3). */
  resBlocks: 21,
  indBlocks: 40,
  railroads: 8,
  skyscrapers: 5,
  /** ASSUMED: 4 of each hazard and bonus building (the box has about 31 such pieces in all). */
  hazards: { dump: 4, power: 4, sewage: 4, prison: 4 } as Readonly<Record<HazardKind, number>>,
  bonuses: { school: 4, park: 4, waterTower: 4, windFarm: 4 } as Readonly<Record<BonusKind, number>>,
  stadiums: 2,
  towers: 1,
} as const;

// ------------------------------------------------------------------ the 25 Lucky break cards (published effects, our wording)

/** A district the card makes you choose. */
export type CardTask =
  /** Sell one of your districts to the bank for `amount` (buildings go back to the box). */
  | "repossess"
  /** Take an unowned district for free (then pay the card's tax). */
  | "inherit"
  /** Take a rival's district with its buildings (not from a completed colour group). */
  | "steal"
  /** One free residential block on one of your districts. */
  | "freeBlock"
  /** Knock a bonus building off a rival's district. */
  | "earthquake";

export type CardEffect =
  /** Move clockwise to a space (collecting the wage when passing Start) and resolve it. */
  | { kind: "advanceTo"; space: number }
  | { kind: "back"; steps: number }
  | { kind: "lockup" }
  /** Keep: leave the Lockup for free. */
  | { kind: "exit" }
  /** Keep: after a roll, move up to 2 spaces more or fewer. */
  | { kind: "taxi" }
  /** Keep: skip one industry tax payment (used automatically). */
  | { kind: "taxDodge" }
  /** The next player clockwise gives you this much (as much as they can). */
  | { kind: "fromLeft"; amount: number }
  /** Press the Build button: railroad or 1 = the bank pays you; 2 = you pay the bank; 3 = the next player gives you. */
  | { kind: "budget"; amount: number }
  /** Pay, then move clockwise to a space. */
  | { kind: "payAndGo"; amount: number; space: number }
  | { kind: "payPerDistrict"; amount: number }
  /** Pay per hazard of this kind on your districts; with none, go to the Lockup. */
  | { kind: "payPerHazard"; hazard: HazardKind; amount: number }
  /** A district choice; `amount` = price paid for repossess, tax paid for inherit, cash if you have no district for repossess (pay) / freeBlock (collect). */
  | { kind: "choose"; task: CardTask; amount: number }
  /** Choose any unowned district to auction. */
  | { kind: "auction" }
  /** Place one railroad this turn for free. */
  | { kind: "railroad" }
  /** Build this hazard on any district without a bonus building. */
  | { kind: "hazard"; hazard: HazardKind };

export interface CardData {
  text: string;
  effect: CardEffect;
}

export const LUCKY_CARDS: readonly CardData[] = [
  { text: "Express lane: go to Start and collect your wage.", effect: { kind: "advanceTo", space: 0 } },
  { text: "Green lights all the way: go to Start and collect your wage.", effect: { kind: "advanceTo", space: 0 } },
  { text: "Shopping trip: go to Mural Square. Collect your wage if you pass Start.", effect: { kind: "advanceTo", space: 24 } },
  { text: "Sightseeing: go to Crown Terrace.", effect: { kind: "advanceTo", space: 39 } },
  { text: "Wrong turn. Go back 3 spaces.", effect: { kind: "back", steps: 3 } },
  { text: "Caught red-handed. Go straight to the Lockup without passing Start.", effect: { kind: "lockup" } },
  { text: "Good lawyer: leave the Lockup for free. Keep this card until you need it.", effect: { kind: "exit" } },
  { text: "Friends in high places: leave the Lockup for free. Keep this card until you need it.", effect: { kind: "exit" } },
  { text: "Cab ride! Keep this card. After a roll, move up to 2 spaces more or fewer.", effect: { kind: "taxi" } },
  { text: "Cab ride! Keep this card. After a roll, move up to 2 spaces more or fewer.", effect: { kind: "taxi" } },
  { text: "Clever accountant. Keep this card: the next industry tax you land on is waived.", effect: { kind: "taxDodge" } },
  { text: "Easy money: the next player clockwise gives you 1M.", effect: { kind: "fromLeft", amount: 1 * M } },
  { text: "Budget day! Press Build: railroad or 1, the bank pays you 2M; 2, you pay the bank 2M; 3, the next player gives you 2M.", effect: { kind: "budget", amount: 2 * M } },
  { text: "Rush-hour toll. Pay 500k and go to the Rest stop.", effect: { kind: "payAndGo", amount: 500 * k, space: 20 } },
  { text: "Graffiti clean-up: pay 50k for every district you own.", effect: { kind: "payPerDistrict", amount: 50 * k } },
  { text: "Toxic spill: pay 1M for every sewage plant on your districts. None? Go to the Lockup.", effect: { kind: "payPerHazard", hazard: "sewage", amount: 1 * M } },
  { text: "Repossessed: sell one of your districts to the bank for 1M, whatever it is worth; its buildings go back. No districts? Pay 1M.", effect: { kind: "choose", task: "repossess", amount: 1 * M } },
  { text: "A distant aunt leaves you a district: take any unowned one and pay 500k inheritance tax.", effect: { kind: "choose", task: "inherit", amount: 500 * k } },
  { text: "Snap auction: choose any unowned district to auction now.", effect: { kind: "auction" } },
  { text: "Hostile takeover: take any rival's district with its buildings, unless it is part of a complete colour group.", effect: { kind: "choose", task: "steal", amount: 0 } },
  { text: "Free build: one free residential block on any of your districts. No districts? The bank pays you 500k.", effect: { kind: "choose", task: "freeBlock", amount: 500 * k } },
  { text: "Track extension: build a railroad on any district, free.", effect: { kind: "railroad" } },
  { text: "Sewer upgrade: build a sewage plant on any district without a bonus building.", effect: { kind: "hazard", hazard: "sewage" } },
  { text: "Prison overcrowding: build a prison on any district without a bonus building.", effect: { kind: "hazard", hazard: "prison" } },
  { text: "Earthquake! Knock a bonus building off a rival's district. If there is none, build a hazard of your choice on any district.", effect: { kind: "choose", task: "earthquake", amount: 0 } },
];
