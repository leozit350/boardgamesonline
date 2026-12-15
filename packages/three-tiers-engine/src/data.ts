// Three Tiers board data. Every number here is transcribed from the owner's copy of the original
// game (boards, deeds, cards); the engine reads nothing else. Money is whole dollars.
//
// Levels: 1 = bottom (32 spaces), 2 = middle (32 spaces), 3 = top (24 spaces). Space index 0 of
// every level is its Pay Day corner; indices increase in the direction of play (clockwise).
// Corner indices per level (see CORNERS): level 1 Start 0, Rent a Car 8, Lottery 16, Elevator 24;
// level 2 Pay Day 0, Elevator 8, Atlantic City 16, Rent a Car 24; level 3 Pay Day 0, Rent a Car 6,
// Las Vegas 12, Elevator 18.

export type Level = 1 | 2 | 3;
export const LEVELS: readonly Level[] = [1, 2, 3];

export type DeedKind = "city" | "transport" | "utility";
export type TransportType = "trucking" | "shipping" | "airlines";

export interface Deed {
  /** Stable id (slug), also the index key in `DEED_BY_ID`. */
  id: string;
  kind: DeedKind;
  /** City name (cities), the company type label otherwise. */
  city: string;
  /** Street (cities) or company name. */
  name: string;
  level: Level;
  price: number;
  mortgage: number;
  /** City: rent by building level 0..5 (none, gas station, 1 mall, 2 malls, 1 skyscraper, 2 skyscrapers).
   *  Transport: fare when you own 1..4 of the type. Utility: empty (10x / 20x the dice). */
  rent: number[];
  gasCost: number;
  mallCost: number;
  skyCost: number;
  /** Transport type for transports, "utility" for utilities, the city name for cities. */
  group: string;
}

function city(id: string, cityName: string, street: string, level: Level, price: number, rent: number[], gasCost: number, mallCost: number, skyCost: number, mortgage: number): Deed {
  return { id, kind: "city", city: cityName, name: street, level, price, mortgage, rent, gasCost, mallCost, skyCost, group: cityName };
}
function transport(id: string, type: TransportType, name: string, level: Level, price: number, rent: number[]): Deed {
  return { id, kind: "transport", city: type, name, level, price, mortgage: price / 2, rent, gasCost: 0, mallCost: 0, skyCost: 0, group: type };
}
function utility(id: string, name: string, level: Level, price: number): Deed {
  return { id, kind: "utility", city: "Utility", name, level, price, mortgage: 100, rent: [], gasCost: 0, mallCost: 0, skyCost: 0, group: "utility" };
}

/** All 58 deeds: 44 cities, 12 transport companies, 2 utilities (deeds.md). Note: Powell Street's
 *  skyscraper cost is a doubtful digit in the owner's transcription ("200[?]"); kept as transcribed. */
export const DEEDS: readonly Deed[] = [
  city("philadelphia-germantown-ave", "Philadelphia", "Germantown Ave.", 1, 160, [10, 35, 80, 200, 460, 750], 50, 100, 200, 80),
  city("philadelphia-broad-street", "Philadelphia", "Broad Street", 2, 180, [15, 40, 85, 220, 480, 800], 50, 100, 200, 90),
  city("philadelphia-market-street", "Philadelphia", "Market Street", 3, 250, [25, 50, 140, 270, 675, 880], 50, 100, 200, 125),
  city("seattle-rainier-avenue", "Seattle", "Rainier Avenue", 1, 175, [15, 35, 80, 225, 475, 800], 50, 100, 250, 90),
  city("seattle-empire-way", "Seattle", "Empire Way", 2, 200, [20, 40, 90, 230, 480, 820], 50, 100, 250, 100),
  city("denver-welton-blvd", "Denver", "Welton Blvd.", 1, 220, [20, 35, 125, 280, 575, 850], 100, 150, 300, 110),
  city("denver-larimer-street", "Denver", "Larimer Street", 2, 240, [30, 40, 140, 300, 625, 920], 100, 150, 300, 120),
  city("minneapolis-groveland-avenue", "Minneapolis", "Groveland Avenue", 2, 220, [20, 40, 180, 375, 640, 900], 100, 150, 250, 110),
  city("minneapolis-hennepin-avenue", "Minneapolis", "Hennepin Avenue", 2, 260, [30, 60, 190, 390, 680, 980], 100, 150, 250, 130),
  city("san-francisco-lombard-street", "San Francisco", "Lombard Street", 1, 240, [25, 60, 170, 320, 600, 850], 150, 150, 350, 120),
  city("san-francisco-el-camino-real", "San Francisco", "El Camino Real", 1, 280, [30, 75, 190, 350, 640, 875], 150, 150, 350, 140),
  city("san-francisco-powell-street", "San Francisco", "Powell Street", 2, 280, [45, 80, 200, 360, 670, 950], 150, 150, 200, 140),
  city("miami-brickell-avenue", "Miami", "Brickell Avenue", 1, 260, [35, 90, 240, 520, 840, 1050], 150, 250, 350, 130),
  city("miami-collins-avenue", "Miami", "Collins Avenue", 2, 320, [40, 120, 270, 600, 920, 1220], 150, 250, 350, 160),
  city("miami-biscayne-blvd", "Miami", "Biscayne Blvd.", 3, 380, [50, 130, 280, 620, 975, 1300], 150, 250, 350, 190),
  city("houston-fannin-street", "Houston", "Fannin Street", 1, 300, [30, 90, 240, 560, 860, 1170], 150, 200, 350, 150),
  city("houston-nolan-ryan-exp", "Houston", "Nolan Ryan Exp.", 2, 340, [35, 120, 270, 600, 920, 1250], 150, 200, 350, 170),
  city("houston-travis-street", "Houston", "Travis Street", 3, 360, [50, 130, 290, 625, 960, 1300], 150, 200, 350, 180),
  city("atlanta-baker-street", "Atlanta", "Baker Street", 1, 360, [35, 170, 320, 650, 840, 1175], 200, 250, 400, 180),
  city("atlanta-moreland-avenue", "Atlanta", "Moreland Avenue", 2, 380, [40, 180, 320, 640, 870, 1250], 200, 250, 350, 190),
  city("atlanta-peachtree-road", "Atlanta", "Peachtree Road", 3, 400, [50, 195, 370, 700, 920, 1350], 200, 250, 400, 200),
  city("boston-hancock-street", "Boston", "Hancock Street", 2, 350, [35, 150, 275, 660, 990, 1350], 200, 250, 400, 175),
  city("boston-newbury-street", "Boston", "Newbury Street", 2, 380, [30, 140, 250, 600, 960, 1280], 200, 250, 400, 190),
  city("boston-beacon-street", "Boston", "Beacon Street", 3, 500, [50, 160, 300, 740, 1100, 1500], 200, 250, 400, 250),
  city("dallas-ross-avenue", "Dallas", "Ross Avenue", 1, 320, [45, 175, 340, 700, 970, 1350], 200, 250, 400, 160),
  city("dallas-preston-road", "Dallas", "Preston Road", 2, 420, [60, 180, 380, 740, 980, 1400], 200, 250, 400, 210),
  city("dallas-inwood-road", "Dallas", "Inwood Road", 1, 450, [40, 160, 300, 680, 950, 1250], 200, 250, 400, 225),
  city("phoenix-mockingbird-lane", "Phoenix", "Mockingbird Lane", 3, 450, [45, 170, 220, 525, 850, 1150], 200, 250, 400, 225),
  city("phoenix-camelback-road", "Phoenix", "Camelback Road", 3, 480, [60, 180, 240, 575, 850, 1250], 200, 250, 400, 240),
  city("washington-d-c-constitution-avenue", "Washington D.C.", "Constitution Avenue", 1, 420, [40, 150, 270, 580, 920, 1300], 200, 250, 400, 210),
  city("washington-d-c-arlington-blvd", "Washington D.C.", "Arlington Blvd.", 1, 480, [45, 160, 300, 640, 1050, 1350], 200, 250, 400, 240),
  city("washington-d-c-pennsylvania-avenue", "Washington D.C.", "Pennsylvania Avenue", 3, 520, [50, 175, 320, 700, 1150, 1475], 200, 250, 400, 260),
  city("chicago-sheridan-road", "Chicago", "Sheridan Road", 1, 450, [40, 180, 420, 875, 1250, 1600], 300, 300, 400, 225),
  city("chicago-rush-street", "Chicago", "Rush Street", 2, 480, [55, 240, 560, 980, 1460, 2000], 300, 300, 500, 240),
  city("chicago-michigan-avenue", "Chicago", "Michigan Avenue", 1, 520, [45, 210, 480, 950, 1320, 1750], 300, 300, 400, 260),
  city("chicago-lakeshore-drive", "Chicago", "Lakeshore Drive", 3, 600, [70, 270, 550, 1150, 1700, 2300], 300, 300, 500, 300),
  city("los-angeles-hollywood-blvd", "Los Angeles", "Hollywood Blvd.", 1, 520, [55, 250, 375, 740, 1150, 1400], 300, 300, 500, 260),
  city("los-angeles-sunset-blvd", "Los Angeles", "Sunset Blvd.", 2, 560, [65, 270, 410, 800, 1400, 2100], 300, 300, 500, 280),
  city("los-angeles-wilshire-blvd", "Los Angeles", "Wilshire Blvd.", 3, 600, [75, 275, 350, 800, 1500, 2150], 300, 300, 500, 300),
  city("los-angeles-rodeo-drive", "Los Angeles", "Rodeo Drive", 3, 650, [80, 290, 400, 850, 1600, 2300], 300, 300, 500, 325),
  city("new-york-5th-avenue", "New York", "5th Avenue", 1, 560, [50, 260, 550, 950, 1500, 2000], 300, 350, 500, 280),
  city("new-york-broadway", "New York", "Broadway", 2, 580, [60, 280, 590, 980, 1700, 2150], 300, 350, 500, 290),
  city("new-york-madison-avenue", "New York", "Madison Avenue", 2, 620, [70, 290, 640, 1100, 1860, 2280], 300, 350, 500, 310),
  city("new-york-wall-street", "New York", "Wall Street", 3, 680, [80, 320, 675, 1450, 2000, 2600], 300, 350, 500, 340),
  transport("midwest-trucking", "trucking", "Midwest Trucking", 1, 200, [25, 50, 100, 200]),
  transport("boyer-trucking", "trucking", "Boyer Trucking", 1, 200, [25, 50, 100, 200]),
  transport("intercity-trucking", "trucking", "Intercity Trucking", 1, 200, [25, 50, 100, 200]),
  transport("long-haul-trucking", "trucking", "Long Haul Trucking", 1, 200, [25, 50, 100, 200]),
  transport("st-lawrence-shipping", "shipping", "St. Lawrence Shipping", 2, 300, [75, 150, 225, 300]),
  transport("pacific-bay-shipping", "shipping", "Pacific Bay Shipping", 2, 300, [75, 150, 225, 300]),
  transport("shoreline-shipping", "shipping", "Shoreline Shipping", 2, 300, [75, 150, 225, 300]),
  transport("gulf-coast-shipping", "shipping", "Gulf Coast Shipping", 2, 300, [75, 150, 225, 300]),
  transport("westport-airlines", "airlines", "Westport Airlines", 3, 400, [100, 200, 300, 400]),
  transport("atlantic-airlines", "airlines", "Atlantic Airlines", 3, 400, [100, 200, 300, 400]),
  transport("transam-airlines", "airlines", "Transam Airlines", 3, 400, [100, 200, 300, 400]),
  transport("coastal-airways", "airlines", "Coastal Airways", 3, 400, [100, 200, 300, 400]),
  utility("cable-television", "Cable Television", 1, 175),
  utility("telephone-company", "Telephone Company", 2, 200),
];

export const DEED_BY_ID: Readonly<Record<string, number>> = Object.fromEntries(DEEDS.map((d, i) => [d.id, i]));
/** Index of a deed by id (throws on a typo: data errors must not pass silently). */
export function deedIndex(id: string): number {
  const i = DEED_BY_ID[id];
  if (i === undefined) throw new Error("unknown deed " + id);
  return i;
}

export const TRANSPORT_TYPES: readonly TransportType[] = ["trucking", "shipping", "airlines"];
export const CITY_NAMES: readonly string[] = [...new Set(DEEDS.filter((d) => d.kind === "city").map((d) => d.city))];

// ---------------------------------------------------------------- boards

export type Space =
  | { kind: "payday" }
  | { kind: "rentcar" }
  | { kind: "lotto" }
  | { kind: "atlantic" }
  | { kind: "vegas" }
  | { kind: "elevator" }
  | { kind: "travel" }
  | { kind: "stock" }
  | { kind: "shopping" }
  | { kind: "deed"; deed: number };

const P: Space = { kind: "payday" };
const R: Space = { kind: "rentcar" };
const L: Space = { kind: "lotto" };
const A: Space = { kind: "atlantic" };
const V: Space = { kind: "vegas" };
const E: Space = { kind: "elevator" };
const T: Space = { kind: "travel" };
const S: Space = { kind: "stock" };
const H: Space = { kind: "shopping" };
const d = (id: string): Space => ({ kind: "deed", deed: deedIndex(id) });

/** The three tracks, in the direction of play. */
export const BOARDS: Readonly<Record<Level, readonly Space[]>> = {
  1: [
    P, d("seattle-rainier-avenue"), S, d("denver-welton-blvd"), d("long-haul-trucking"), d("los-angeles-hollywood-blvd"), T, d("miami-brickell-avenue"),
    R, d("chicago-michigan-avenue"), d("cable-television"), d("chicago-sheridan-road"), d("midwest-trucking"), d("san-francisco-el-camino-real"), T, d("san-francisco-lombard-street"),
    L, d("philadelphia-germantown-ave"), T, d("atlanta-baker-street"), d("boyer-trucking"), d("houston-fannin-street"), T, d("dallas-ross-avenue"),
    E, d("dallas-inwood-road"), T, d("washington-d-c-constitution-avenue"), d("intercity-trucking"), d("washington-d-c-arlington-blvd"), H, d("new-york-5th-avenue"),
  ],
  2: [
    P, d("new-york-madison-avenue"), d("telephone-company"), d("new-york-broadway"), d("st-lawrence-shipping"), d("boston-newbury-street"), T, d("boston-hancock-street"),
    E, d("dallas-preston-road"), S, d("houston-nolan-ryan-exp"), d("gulf-coast-shipping"), d("atlanta-moreland-avenue"), T, d("philadelphia-broad-street"),
    A, d("san-francisco-powell-street"), T, d("minneapolis-hennepin-avenue"), d("pacific-bay-shipping"), d("minneapolis-groveland-avenue"), T, d("chicago-rush-street"),
    R, d("miami-collins-avenue"), T, d("los-angeles-sunset-blvd"), d("shoreline-shipping"), d("denver-larimer-street"), S, d("seattle-empire-way"),
  ],
  3: [
    P, d("los-angeles-wilshire-blvd"), d("los-angeles-rodeo-drive"), d("atlantic-airlines"), T, d("miami-biscayne-blvd"),
    R, d("chicago-lakeshore-drive"), d("phoenix-mockingbird-lane"), d("coastal-airways"), T, d("phoenix-camelback-road"),
    V, d("philadelphia-market-street"), d("atlanta-peachtree-road"), d("transam-airlines"), d("houston-travis-street"), T,
    E, d("boston-beacon-street"), d("washington-d-c-pennsylvania-avenue"), d("westport-airlines"), d("new-york-wall-street"), T,
  ],
};

export const TRACK_LENGTH: Readonly<Record<Level, number>> = { 1: 32, 2: 32, 3: 24 };

export interface Corners { payday: number; rentcar: number; gamble: number; elevator: number }
export const CORNERS: Readonly<Record<Level, Corners>> = {
  1: { payday: 0, rentcar: 8, gamble: 16, elevator: 24 },
  2: { payday: 0, rentcar: 24, gamble: 16, elevator: 8 },
  3: { payday: 0, rentcar: 6, gamble: 12, elevator: 18 },
};

/** Pay Day per level (landing on or passing the corner). */
export const PAY_DAY: Readonly<Record<Level, number>> = { 1: 300, 2: 250, 3: 200 };

/** Where a deed sits: its level and track index. */
export const DEED_SPACE: readonly { level: Level; idx: number }[] = (() => {
  const out: { level: Level; idx: number }[] = [];
  for (const lv of LEVELS) BOARDS[lv].forEach((s, idx) => { if (s.kind === "deed") out[s.deed] = { level: lv, idx }; });
  return out;
})();

// ---------------------------------------------------------------- variants

export type Variant = "deluxe" | "standard" | "short";
export const VARIANTS: readonly Variant[] = ["deluxe", "standard", "short"];

export interface VariantRules {
  levels: 1 | 2 | 3;
  startCash: number;
  /** Building pieces in the box. */
  gas: number;
  mall: number;
  sky: number;
  /** Full city doubles the rent of unbuilt properties and is required for malls / skyscrapers. */
  fullCityRules: boolean;
}
export const VARIANT_RULES: Readonly<Record<Variant, VariantRules>> = {
  deluxe: { levels: 3, startCash: 3500, gas: 16, mall: 22, sky: 22, fullCityRules: true },
  standard: { levels: 2, startCash: 3000, gas: 14, mall: 18, sky: 18, fullCityRules: true },
  short: { levels: 1, startCash: 1500, gas: 8, mall: 12, sky: 12, fullCityRules: false },
};

// ---------------------------------------------------------------- cards

/** A destination: a track index on a level. */
export interface Target { level: Level; idx: number }

const deedT = (id: string): Target => DEED_SPACE[deedIndex(id)];
const cornerT = (level: Level, which: keyof Corners): Target => ({ level, idx: CORNERS[level][which] });
const where = (pred: (x: Deed) => boolean): Target[] => DEEDS.map((x, i) => (pred(x) ? DEED_SPACE[i] : null)).filter((x): x is Target => x !== null);

export interface TravelCard {
  id: number;
  /** Text paraphrased from the card. */
  text: string;
  /** One destination, or several to choose from ("any X"). */
  targets: Target[];
}

/** The 30 Travel cards (cards.md). */
export const TRAVEL_CARDS: readonly TravelCard[] = [
  { id: 0, text: "It's a holiday: take a trip to Madison Avenue.", targets: [deedT("new-york-madison-avenue")] },
  { id: 1, text: "Head out of town for a business trip on Westport Airlines.", targets: [deedT("westport-airlines")] },
  { id: 2, text: "Visit the City of Brotherly Love via Broad Street.", targets: [deedT("philadelphia-broad-street")] },
  { id: 3, text: "A senator invites you to Washington to talk taxes. Go to Pennsylvania Avenue.", targets: [deedT("washington-d-c-pennsylvania-avenue")] },
  { id: 4, text: "A night at the theater: see a play on Broadway.", targets: [deedT("new-york-broadway")] },
  { id: 5, text: "Big-game tickets are waiting on Powell Street.", targets: [deedT("san-francisco-powell-street")] },
  { id: 6, text: "Ocean views either way: ride Pacific Bay Shipping or fly Atlantic Airlines.", targets: [deedT("pacific-bay-shipping"), deedT("atlantic-airlines")] },
  { id: 7, text: "Dry spell? Conserve water by moving to Camelback Road.", targets: [deedT("phoenix-camelback-road")] },
  { id: 8, text: "Take a drive through the woods on Inwood Road.", targets: [deedT("dallas-inwood-road")] },
  { id: 9, text: "A fishing trip to the land of lakes: go to any Minneapolis property.", targets: where((x) => x.city === "Minneapolis") },
  { id: 10, text: "Shop for an exotic hat on Rodeo Drive.", targets: [deedT("los-angeles-rodeo-drive")] },
  { id: 11, text: "Is your empire growing or crumbling? Find out on Empire Way.", targets: [deedT("seattle-empire-way")] },
  { id: 12, text: "Pick a trucking company to haul your goods: go to any trucking company.", targets: where((x) => x.group === "trucking") },
  { id: 13, text: "A new video is on the air: subscribe to Cable Television.", targets: [deedT("cable-television")] },
  { id: 14, text: "A shipment must go out to waiting clients: go to Shoreline Shipping.", targets: [deedT("shoreline-shipping")] },
  { id: 15, text: "You are a guest speaker at a convention: reach Welton Blvd.", targets: [deedT("denver-welton-blvd")] },
  { id: 16, text: "Explore the oil business: take a trip to Preston Road.", targets: [deedT("dallas-preston-road")] },
  { id: 17, text: "Friends are heading out for the night: catch them on Rush Street.", targets: [deedT("chicago-rush-street")] },
  { id: 18, text: "Take a scenic drive along the lakeshore on Lakeshore Drive.", targets: [deedT("chicago-lakeshore-drive")] },
  { id: 19, text: "Talk business with a friend by the bay on Lombard Street.", targets: [deedT("san-francisco-lombard-street")] },
  { id: 20, text: "A job transfer: pack your things on Long Haul Trucking.", targets: [deedT("long-haul-trucking")] },
  { id: 21, text: "The gambling bug bites: head to Las Vegas.", targets: [cornerT(3, "gamble")] },
  { id: 22, text: "Take in a ball game: get to the park via Beacon Street.", targets: [deedT("boston-beacon-street")] },
  { id: 23, text: "The oil investors meet in Houston: travel to any Houston property.", targets: where((x) => x.city === "Houston") },
  { id: 24, text: "A charity fundraiser calls: go to any property in Los Angeles.", targets: where((x) => x.city === "Los Angeles") },
  { id: 25, text: "A day of sunshine: take the scenic route via Collins Avenue.", targets: [deedT("miami-collins-avenue")] },
  { id: 26, text: "Your broker calls with a big opportunity on Wall Street.", targets: [deedT("new-york-wall-street")] },
  { id: 27, text: "Need a light bite after a long meeting? Pick a peach on Peachtree Road.", targets: [deedT("atlanta-peachtree-road")] },
  { id: 28, text: "Time to change your long distance carrier: visit the Telephone Company.", targets: [deedT("telephone-company")] },
  { id: 29, text: "The day winds down at twilight on Sunset Blvd.", targets: [deedT("los-angeles-sunset-blvd")] },
];

export type StockEffect =
  /** Roll `rolls` times at `mult` x the dice: even wins, odd loses (net settled once; losses to the lottery). */
  | { kind: "gamble"; mult: number; rolls: number }
  /** Roll and collect `mult` x the dice. */
  | { kind: "rollGain"; mult: number }
  /** Roll and pay `mult` x the dice (to the lottery). */
  | { kind: "rollLoss"; mult: number }
  /** Move to any level-1 property; an unowned one may be bought at half price. */
  | { kind: "level1Half" }
  /** Move to any transportation company; buy at half price if unowned. */
  | { kind: "transportHalf" }
  /** Go to Atlantic City and gamble. */
  | { kind: "atlantic" }
  /** Claim an opponent's mortgaged property by paying its mortgage value to the bank. */
  | { kind: "foreclose" }
  | { kind: "gain"; amount: number }
  /** Collect `amount` per utility you own. */
  | { kind: "gainUtilities"; amount: number }
  /** Every other player pays you `amount` (up to what they hold). */
  | { kind: "collectEach"; amount: number }
  /** Pay `amount` to the lottery. */
  | { kind: "loss"; amount: number }
  /** Pay per transport company owned, by type. */
  | { kind: "lossTransport"; trucking: number; shipping: number; airlines: number };

export interface StockCard {
  id: number;
  type: "gamble" | "bull" | "bear";
  text: string;
  effect: StockEffect;
}

/** The 20 Stock Market cards (cards.md). The roller-coaster card is ONE roll (the card beats the rulebook example). */
export const STOCK_CARDS: readonly StockCard[] = [
  { id: 0, type: "gamble", text: "Stocks rise, stocks fall. Roll: even wins, odd loses, at 100 times the dice.", effect: { kind: "gamble", mult: 100, rolls: 1 } },
  { id: 1, type: "gamble", text: "The market takes a roller coaster ride. One roll at 100 times the dice: even wins, odd loses.", effect: { kind: "gamble", mult: 100, rolls: 1 } },
  { id: 2, type: "gamble", text: "Real estate liquidation: move to any first level property. If it is for sale you may buy it at half price.", effect: { kind: "level1Half" } },
  { id: 3, type: "gamble", text: "A convention takes you to Atlantic City. Place your bets and roll.", effect: { kind: "atlantic" } },
  { id: 4, type: "gamble", text: "Move to any transportation company (trucking, shipping, airline). Buy it at half price if you like.", effect: { kind: "transportHalf" } },
  { id: 5, type: "gamble", text: "Foreclose on an opponent's mortgaged property: pay its mortgage value to the bank and claim it.", effect: { kind: "foreclose" } },
  { id: 6, type: "bull", text: "Buyout rumors lift your stock. Collect $500.", effect: { kind: "gain", amount: 500 } },
  { id: 7, type: "bull", text: "A communications merger lifts your stock: collect $100 for each utility you own.", effect: { kind: "gainUtilities", amount: 100 } },
  { id: 8, type: "bull", text: "Share sound financial advice: charge $100 per player.", effect: { kind: "collectEach", amount: 100 } },
  { id: 9, type: "bull", text: "Blue chips have a strong day. Collect $800.", effect: { kind: "gain", amount: 800 } },
  { id: 10, type: "bull", text: "New technology speeds up your business. Collect $300.", effect: { kind: "gain", amount: 300 } },
  { id: 11, type: "bull", text: "Oil well strike! Collect $600.", effect: { kind: "gain", amount: 600 } },
  { id: 12, type: "bull", text: "Bull market! Roll the dice and collect 100 times the amount.", effect: { kind: "rollGain", mult: 100 } },
  { id: 13, type: "bear", text: "The market crashes. Roll the dice and pay 100 times the amount.", effect: { kind: "rollLoss", mult: 100 } },
  { id: 14, type: "bear", text: "Prices tumble: your oil investment costs you $500.", effect: { kind: "loss", amount: 500 } },
  { id: 15, type: "bear", text: "The tax office claims you owe more. Pay $600.", effect: { kind: "loss", amount: 600 } },
  { id: 16, type: "bear", text: "Tax law changes for real estate. Visit your accountant and pay $300.", effect: { kind: "loss", amount: 300 } },
  { id: 17, type: "bear", text: "The home team wins the title and businesses close for the parade. Lose $200.", effect: { kind: "loss", amount: 200 } },
  { id: 18, type: "bear", text: "Your computer crashes before you saved. Lose $200.", effect: { kind: "loss", amount: 200 } },
  { id: 19, type: "bear", text: "Transportation rules change: pay $50 per trucking, $75 per shipping and $100 per airline company you own.", effect: { kind: "lossTransport", trucking: 50, shipping: 75, airlines: 100 } },
];

/** Lottery fund the bank seeds at the start and after every win. */
export const LOTTERY_SEED = 500;
/** Shopping Spree space. */
export const SHOPPING_COST = 100;
/** Extra charge when a mortgage is lifted. */
export const UNMORTGAGE_FEE = 50;
