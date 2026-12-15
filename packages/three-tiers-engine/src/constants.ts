// Rule numbers of Three Tiers that are not board data (board data is in data.ts).
// Values marked HOUSE RULE are our own defaults for points the published rules leave open.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

/** Wait in the Rental Car line: missed turns before the third turn moves you regardless. */
export const LINE_MISSES = 2;

/** A trade offer must be answered within this time, else it lapses. */
export const DEAL_MS = 60_000;
/** HOUSE RULE: offers one player may make per turn (anti-spam). */
export const DEALS_PER_TURN = 3;

/** Game length options (rounds); 0 = until all but one are bankrupt. */
export const ROUND_OPTIONS = [0, 20, 40, 60] as const;
export const DEFAULT_ROUNDS = 0;
/** Rounds used by quick play / public rooms (HOUSE RULE: a time limit stands in for "agree on a time"). */
export const QUICKPLAY_ROUNDS = 40;
/** HOUSE RULE: stalemate valve (total turns) for "last one standing" games. */
export const MAX_TURNS = 2500;
/** How many recent events GameState.log keeps. */
export const LOG_SIZE = 80;

/** Variant used by quick play and public rooms: Deluxe for 4+ players, Standard below. */
export const quickplayVariant = (numPlayers: number): "deluxe" | "standard" => (numPlayers >= 4 ? "deluxe" : "standard");

/**
 * Suggested decision timeouts for the server / solo controller. On expiry apply defaultAction.
 * Trade offers have their own clock (endsAt): the controller sends HOST timeUp.
 */
export const TIMEOUTS = {
  /** Turn start (manage + roll). */
  rollMs: 60_000,
  decisionMs: 45_000,
} as const;

/** HOUSE RULES: defaults for points the published rules leave open. Informational; the engine implements these. */
export const HOUSE_RULES = {
  /** Random first player (seeded). */
  randomFirst: true,
  /** Rent is collected automatically (the rulebook makes owners ask before the next roll). */
  autoRent: true,
  /** Pay Day is paid automatically. */
  autoPayDay: true,
  /** Declined properties stay with the bank; no auctions. */
  noAuctions: true,
  /** Mortgaged properties cannot carry buildings: sell them back first (half price). */
  mortgageNeedsNoBuildings: true,
  /** Malls and skyscrapers need every city property in play owned and none of them mortgaged. */
  noBuildingWhileCityMortgaged: true,
  /** Short game: no full-city requirement for malls / skyscrapers, but nothing may be built before every player has taken a turn. */
  shortBuildFreely: true,
  /** Foreclosure card: the claimed property becomes yours unmortgaged. */
  forecloseUnmortgages: true,
  /** Bull market "each player" card takes what each player can pay. */
  collectEachCapped: true,
  /** At a time limit a mortgaged property counts price minus mortgage minus the $50 fee (never below 0). */
  mortgagedNetWorth: true,
  /** Trades and mortgages only at the start of your own turn (before rolling) or while you owe money. */
  manageBeforeRoll: true,
} as const;
