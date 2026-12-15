// Rule numbers of Life Lanes that the published rules state (board/card/career data and the
// unknown numbers are in data.ts). Values marked HOUSE RULE are our own defaults.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
/** Game length in years: host's choice, default 10. */
export const DEFAULT_YEARS = 10;
export const MIN_YEARS = 3;
export const MAX_YEARS = 30;

/** Turn start: salary shrinks 10% per child (at most 40%) and 10% per car. */
export const CHILD_SALARY_CUT = 0.1;
export const MAX_CHILD_SALARY_CUT = 0.4;
export const CAR_SALARY_CUT = 0.1;
/** Turn start: interest on a negative balance. */
export const DEBT_INTEREST = 0.1;
/** Turn start LIFE: married, per child, per house (cars: see CARS in data.ts). */
export const LIFE_MARRIED = 1_500;
export const LIFE_PER_CHILD = 350;
export const LIFE_PER_HOUSE = 100;
/** Houses gain this much per year (compounded at the owner's turn start). */
export const HOUSE_GROWTH = 0.06;
/** Economy car loses this much per year (never below 0). */
export const ECON_DEPRECIATION = 1_000;
/** Luxury car: loses LUX_DEPRECIATION a year for LUX_DEPRECIATION_YEARS, holds its value, then from
 *  LUX_CLASSIC_AGE on it is a classic and gains LUX_CLASSIC_GAIN a year. */
export const LUX_DEPRECIATION = 5_000;
export const LUX_DEPRECIATION_YEARS = 8;
export const LUX_CLASSIC_AGE = 15;
export const LUX_CLASSIC_GAIN = 5_000;

/** How many recent events GameState.log keeps (and the view shows). */
export const LOG_SIZE = 80;

/** Suggested decision timeouts for the server / solo controller (then defaultAction is applied). */
export const TIMEOUTS = {
  /** Spin / jump and the first-turn setup. */
  turnMs: 40_000,
  /** Every other decision (route, career, invest, shop, lottery). */
  decisionMs: 40_000,
} as const;

/** HOUSE RULES: our defaults for points the published rules leave open. Informational; the engine implements these. */
export const HOUSE_RULES = {
  /** The first player is random (seeded); the year starts with them each time. */
  randomFirst: true,
  /** A space whose action cannot happen (baby cap, already own every house / car, no career to switch to) draws a LIFE card instead.
   *  (Promotions are the exception, per the rules: an impossible promotion just leaves the salary where it is.) */
  impossibleDrawsCard: true,
  /** Economy and luxury car move bonuses add up when you own both. */
  carBonusesStack: true,
  /** Money can go negative for anything (buying, paying, investing); debt costs 10% interest each turn start. */
  debtAllowed: true,
  /** Switching careers keeps your step; a CHANCE step needs a successful CHANCE spin to switch in. */
  careerSwitchSameStep: true,
  /** Jumping to a START space ends the turn without resolving it. */
  jumpResolvesNothing: true,
} as const;
