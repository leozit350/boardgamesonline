// Every number of Some Up Ship in one place. Values marked HOUSE RULE are our own defaults
// for points the published rules leave open; change them here only.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export const STARTING_CASH = 5000;
/** The Jackpot Jar starts with this much. */
export const JAR_SEED = 2000;
export const WIN_TARGET = 100_000;
/** Paid by the Bank for passing or landing on Payday (and by the "Payday Came Early" card). */
export const PAYDAY_AMOUNT = 1000;
/** Market Meltdown and Middleman's Cut: pay this per share owned (all companies). */
export const FEE_PER_SHARE = 10;
/** Audit Day: percent of cash + unmortgaged property at list + unhocked trophies at list. */
export const TAX_PERCENT = 20;

export const TROPHY_PRICE = 2000;
export const TROPHY_AUCTION_START = 1500;
export const TROPHY_HOCK_VALUE = 1000;
export const TROPHY_REDEEM_COST = 2200;
/** List value of one trophy for tax and Bitter Pill totals. */
export const TROPHY_LIST_VALUE = 2000;
/** Cash-out value of EACH trophy by how many (unhocked) trophies the owner holds. Index = count. */
export const TROPHY_CASH_OUT = [0, 5000, 7500, 10000, 12500, 15000, 20000] as const;
/** HOUSE RULE: the scale stops at six; a 7th and 8th trophy are worth the six-trophy value each. */
export const TROPHY_CASH_OUT_ABOVE_SIX = 20000;

export const DEED_AUCTION_START = 750;
export const MORTGAGE_INTEREST_PERCENT = 10;
/** Stories (blocks) in the box, shared by all buildings. */
export const STORY_BLOCKS = 16;
/** Only the first four stories raise the lease (the fourth and up is the penthouse rate). */
export const LEASE_CAP_STORIES = 4;
/** Lease multiplier by number of deeds the owner holds. */
export const LEASE_MULTIPLIER: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 5 };
/** Cash-out multiplier of each deed's list price by number of (unmortgaged) deeds owned. */
export const CASH_OUT_MULTIPLIER: Record<number, number> = { 1: 3, 2: 5, 3: 10, 4: 15 };

/** Shares per company (supply cap). Tracked as integers; stock cards are display only. */
export const SHARE_SUPPLY = 1450;
/** Stock card denominations per company, for display: 30x1, 4x10, 4x20, 2x50, 2x100, 2x500 = 1,450. */
export const STOCK_CARD_SET: ReadonlyArray<readonly [denomination: number, count: number]> = [
  [500, 2], [100, 2], [50, 2], [20, 4], [10, 4], [1, 30],
];

/** Bankrupt players receive this from the Bank whenever anyone rolls doubles... */
export const CHARITY_PER_DOUBLES = 1000;
/** ...until they have received this much since going bankrupt. */
export const CHARITY_CAP = 2000;

export const HUSTLE_DECK_SIZE = 32;

/**
 * HOUSE RULES: defaults for every point the rules leave open (see docs/DESIGN.md, "House rules").
 * The engine reads these values; they are grouped here so they can be reviewed and changed together.
 */
export const HOUSE_RULES = {
  /** First player: random from the seed (replaces the "who carries the most cash" start). */
  firstPlayer: "random" as const,
  /** Unbought deeds and trophies always go to auction; the lander may not bid. */
  alwaysAuction: true,
  /** Minimum raise over the current high bid. */
  auctionMinRaise: 50,
  /** The tallest-building lease exemption needs one unique owner of the tallest building. Ties: nobody is exempt. */
  tallestTieExempts: false,
  /** Mortgaged deeds and hocked trophies count as zero in the win total, tax, Bitter Pill and cash-out counts. */
  pledgedCountAsZero: true,
  /** Stalemate valve: after this many turns the richest player (by net worth) wins. */
  maxTurns: 600,
  /** The Jetpack Rental card flies you to any space and that space is resolved as a landing (no Payday for passing). */
  jetpackResolvesSpace: true,
  /** Showdown and High Roller stakes are money only; the stake is capped by the challenger's cash. */
  wagersMoneyOnly: true,
  /** High Roller invitations are accept/decline only (no counter-offers). */
  wagerCounterOffers: false,
  /** When a Bitter Pill is swallowed, the Bank collects the declarer's payment automatically: cash, then stock at
   *  board price, then the trophies/deeds whose loss hurts the win total least, valued at list. */
  pillAutoSurrender: true,
  /** Bitter Pill: players with nothing to give (pill total 0) are not asked. */
  pillNeedsAssets: true,
  /** If a debtor goes bankrupt, no creditor (landlord, duel winner) gets anything; all goes to the Bank. */
  creditorPaidOnBankruptcy: false,
  /** Lease tables for the two deeds whose cards were never seen: interpolated by price (see realEstate.ts). */
  interpolatedDeedTables: true,
  /** Declining a Board Meeting draws a Hustle card, like declining a company space. */
  meetingDeclineDrawsCard: true,
  /** Open Market: buy from the Bank only (no forced purchases from other players). */
  openMarketBankOnly: true,
  /** Doubles: roll again with no cap. */
  doublesCap: null as number | null,
  /** Keepers (Corporate Raider, Loophole) are public: everyone sees who holds them. */
  keepersPublic: true,
  /** Free-form player trades and side deals are not modelled. */
  playerTrades: false,
} as const;
