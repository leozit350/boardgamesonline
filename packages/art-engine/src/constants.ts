// Every number of Art in one place. Values marked HOUSE RULE are our own defaults for points the
// published rules leave open.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;

/** Cash each player starts with. The bank has unlimited money. */
export const STARTING_CASH = 1_500_000;
/** Number of paintings (ids 0..PAINTING_COUNT-1; cosmetic, the web maps ids to images). */
export const PAINTING_COUNT = 24;

/** Lowest opening bid of any auction. */
export const AUCTION_MIN_OPEN = 100_000;
/** Every raise must beat the current high bid by at least this much. */
export const AUCTION_MIN_RAISE = 50_000;
/** An auction opens with endsAt = now + AUCTION_OPEN_MS. */
export const AUCTION_OPEN_MS = 12_000;
/** Each valid bid sets endsAt = max(endsAt, now + AUCTION_EXTEND_MS). */
export const AUCTION_EXTEND_MS = 6_000;

/** Fixed price of the "buy from any player" space. */
export const BUY_FROM_PLAYER_PRICE = 400_000;
/** Fixed price the bank pays on the forced-sale space. */
export const FORCED_SALE_PRICE = 350_000;

/** HOUSE RULE: stalemate valve. The game ends (normal scoring) once this many turns have been played. */
export const MAX_TURNS = 400;
/** How many recent events GameState.log keeps (and the view shows). */
export const LOG_SIZE = 60;

/**
 * Suggested timeouts for the server / solo controller. When one runs out, apply
 * defaultAction(state, seat). Auctions have their own clock (endsAt) and need no AFK timeout:
 * the controller calls closeAuction when it runs out.
 */
export const TIMEOUTS = {
  /** Waiting for the active player to roll. */
  rollMs: 30_000,
  /** buy / decline, may sell, forced sale, buy from player. */
  decisionMs: 45_000,
  /** The left neighbour choosing which painting goes to a private auction. */
  pickMs: 30_000,
} as const;

/** HOUSE RULES: defaults for every point the 1970 rules leave open. Informational; the engine implements these. */
export const HOUSE_RULES = {
  /** Pawns start on random spaces (not obeyed) and the first player is random (seeded). */
  randomStart: true,
  /** An auction without bids: a bank painting stays on top of the pile, a private one stays with its owner. */
  noBidsKeepsPainting: true,
  /** A bid above the bidder's cash is rejected (replaces the over-bid penalty). Bids apply in arrival order, so no ties. */
  rejectOverBids: true,
  /** The value card of a painting sold on the forced-sale space is shown to everyone. */
  forcedSaleRevealed: true,
  /** When a value card is needed and the deck is empty, the revealed (removed) cards are reshuffled into a new deck. */
  reshuffleRemovedCards: true,
  /** A buy-from-bank offer the roller cannot afford goes straight to the bank auction (roller may not bid). */
  unaffordableOfferAuctions: true,
  /** The forced sale is automatic when the roller owns exactly one painting. */
  autoSingleForcedSale: true,
  /** Doubles give no extra turn. */
  doublesExtraTurn: false,
} as const;
