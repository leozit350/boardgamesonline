// Rule numbers of Skyline that come from the published rules (board data is in data.ts).
// Values marked HOUSE RULE are our own defaults for points the rules leave open.

const M = 1_000_000;

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const BOARD_SIZE = 40;
export const LOCKUP_SPACE = 10;

/** Cash each player starts with. The bank has unlimited money. */
export const STARTING_CASH = 37_700_000;

/** Most blocks (residential + industrial) on one district. Hazards, bonus buildings, railroads, stadiums, skyscrapers and the tower do not count. */
export const MAX_BLOCKS = 8;
/** Removing a hazard costs this much per hazard block. */
export const HAZARD_REMOVAL_PER_BLOCK = 500_000;
export const STADIUM_COST = 2 * M;
/** Paid per stadium owned, on top of the wage, every time you pass Start. */
export const STADIUM_INCOME = 1 * M;
export const TOWER_COST = 7 * M;
export const LOCKUP_FINE = 500_000;
/** Failed doubles tries before the fine must be paid. */
export const LOCKUP_TRIES = 3;
/** Doubles in a row that send you to the Lockup. */
export const DOUBLES_TO_LOCKUP = 3;

/** Auctions: open at this or more; each bid beats the last by at least AUCTION_MIN_RAISE (HOUSE RULE: 10k steps). */
export const AUCTION_MIN_OPEN = 10_000;
export const AUCTION_MIN_RAISE = 10_000;
/** An auction lasts this long (fixed clock: bids do not extend it). */
export const AUCTION_MS = 50_000;
/** The last seconds are signalled (the unit's fast beeping). */
export const AUCTION_WARN_MS = 5_000;

/** A deal offer must be answered within this time (the unit's auction timer), else it lapses. */
export const DEAL_MS = 50_000;
/** HOUSE RULE: offers one player may make per roll (anti-spam). */
export const DEALS_PER_ROLL = 3;

/** Game length options (rounds); 0 = until all but one are bankrupt. */
export const ROUND_OPTIONS = [0, 10, 20, 30] as const;
export const DEFAULT_ROUNDS = 20;
/** HOUSE RULE: stalemate valve for "last one standing" games (total turns). */
export const MAX_TURNS = 1500;
/** How many recent events GameState.log keeps. */
export const LOG_SIZE = 80;

/**
 * Suggested decision timeouts for the server / solo controller. On expiry apply defaultAction.
 * Auctions and deals have their own clock (endsAt): the controller sends HOST timeUp.
 */
export const TIMEOUTS = {
  rollMs: 30_000,
  decisionMs: 45_000,
  /** The build / manage phase of a turn (default: end the turn). */
  buildMs: 90_000,
} as const;

/** HOUSE RULES: defaults for points the published rules leave open. Informational; the engine implements these. */
export const HOUSE_RULES = {
  /** Random first player (seeded). */
  randomFirst: true,
  /** Any player may open an auction (the rules let the auctioneer open; we do not wait for them). */
  anyoneOpensAuction: true,
  /** An auction with no bids leaves the district unowned. */
  noBidsStaysUnowned: true,
  /** At most one hazard and one bonus building per district (and never both). */
  onePlanningPiecePerDistrict: true,
  /** A district whose only blocks are hazard-cancelled residential blocks charges land rent. */
  hazardFallsBackToLandRent: true,
  /** A skyscraper doubles every district of its group, whoever owns it; the tower doubles every district of the tower district's owner. */
  doublingFollowsBuildings: true,
  /** The rent pass cancels one rent payment. */
  rentPassCoversOnePayment: true,
  /** "Every player gives you" cards take what each player can pay (nobody goes into debt for them). */
  collectEachCapped: true,
  /** Mortgaged districts score 0 at the end (their value was already taken as cash). */
  mortgagedScoreZero: true,
  /** Bankrupt to the bank: the districts become unowned; blocks, stadiums, skyscrapers and the tower go back to the box; hazards, bonus buildings and railroads stay. */
  bankToBankClearsBuildings: true,
  /** Skyscrapers, stadiums and the tower can be bought in your build phase without pressing the Build button. */
  specialsWithoutButton: true,
  /** Mortgages, buy-backs and deals only in your own turn (or while you owe money). */
  manageOnOwnTurn: true,
} as const;
