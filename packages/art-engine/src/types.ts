// Shared contracts for Art. Engine, worker and web all build against these types.
//
// Money is whole dollars. Paintings are ids 0..23 (cosmetic). Value cards are ids 0..23 whose
// values are VALUE_CARDS[id] (0 = forgery). A painting and its value card stay together until the
// painting is sold to the bank (both leave the game; the value is revealed to everyone).

import type { SpaceKind } from "./board";

export type BotLevel = "easy" | "normal" | "hard";

/** Seat number used for actions only the server (or the solo client acting as host) may submit: closeAuction. */
export const HOST = -1;

export interface GameConfig {
  numPlayers: number; // 3..6
  seed: number; // integer
  /** Stalemate valve (default MAX_TURNS). */
  maxTurns?: number;
}

/** How a player came to hold a painting (public). */
export type AcquiredVia = "start" | "buyFromBank" | "bankAuction" | "privateAuction" | "buyFromPlayer" | "inherit";

export interface Holding {
  painting: number;
  /** Value card id (secret: only the owner, and earlier owners, know it). */
  card: number;
  via: AcquiredVia;
  /** Price the current owner paid (0 for start / inherit). Public. */
  price: number;
}

export interface PlayerState {
  cash: number;
  /** Track index 0..29. */
  pos: number;
  /** In acquisition order. */
  paintings: Holding[];
  /** Painting ids whose value card this player has seen (every painting they have ever owned). */
  knows: number[];
}

/** A value card that left the game with its painting (sold to the bank). Public. */
export interface RevealedCard {
  card: number;
  value: number;
  painting: number;
  seat: number;
  forced: boolean;
}

export type AuctionSource = "bank" | "private";

export interface Auction {
  id: number;
  painting: number;
  source: AuctionSource;
  /** Seller of a private auction (receives the money); null for bank auctions. */
  owner: number | null;
  /** Whose turn it is (the auctioneer). */
  roller: number;
  /** Why it was opened: the space kind (a declined buy-from-bank offer opens a bank auction without the roller). */
  reason: "bankAuction" | "privateAuction" | "buyFromBank";
  /** Seats allowed to bid (fixed when the auction opens). */
  eligible: number[];
  /** Eligible seats that dropped out (final for this auction). */
  passed: number[];
  /** Current high bid (0 = no bid yet). */
  highBid: number;
  highBidder: number | null;
  /** Number of accepted bids. */
  bids: number;
  /** ms timestamps supplied by the caller (`now`). */
  openedAt: number;
  endsAt: number;
}

/** The decision the game is waiting for. Everything here is public. */
export type Pending =
  | { kind: "roll"; seat: number }
  /** Buy the top bank painting for `price` (action buy) or decline (opens a bank auction without the roller). */
  | { kind: "buyOffer"; seat: number; price: number }
  /** May sell one own painting to the bank for its value (sell) or decline. */
  | { kind: "maySell"; seat: number }
  /** Must sell one own painting to the bank for `price` (sell). */
  | { kind: "forcedSale"; seat: number; price: number }
  /** May buy any opponent's painting for `price` (buyFrom) or decline. */
  | { kind: "buyFromPlayer"; seat: number; price: number }
  /** The left neighbour (`seat`) picks which of `owner`'s paintings goes to a private auction (pick). */
  | { kind: "pickPainting"; seat: number; owner: number }
  /** Real-time auction: any seat in auctionActors() may bid or pass; HOST closes it when now >= endsAt. */
  | { kind: "auction"; auction: Auction };

export type PendingKind = Pending["kind"];

export type Phase = "play" | "gameOver";
export type EndReason = "bankEmpty" | "turnLimit";

export interface GameState {
  config: { numPlayers: number; seed: number; maxTurns: number };
  phase: Phase;
  players: PlayerState[];
  /** Bank pile of painting ids, top = index 0 (the top painting is public). */
  bank: number[];
  /** Value deck of card ids, top = index 0. Hidden. */
  deck: number[];
  /** Cards (with their paintings) that left the game, in order. Their values are public. Reshuffled into the deck if it runs out. */
  revealed: RevealedCard[];
  /** Painting ids that left the game. */
  removedPaintings: number[];
  turn: number;
  /** Turns started so far (1-based). */
  turnCount: number;
  lastRoll: [number, number] | null;
  pending: Pending | null;
  nextAuctionId: number;
  /** Money flows with the bank, for audits: sum(cash) = start * n + bankPaid - bankReceived. */
  ledger: { bankPaid: number; bankReceived: number };
  /** The last LOG_SIZE events (all events are public). */
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  endReason: EndReason | null;
  rngState: number;
  version: number;
}

export type Action =
  | { type: "roll" } // pending roll
  | { type: "buy" } // pending buyOffer
  | { type: "decline" } // buyOffer, maySell, buyFromPlayer
  | { type: "sell"; painting: number } // maySell, forcedSale: one of your paintings
  | { type: "buyFrom"; painting: number } // buyFromPlayer: an opponent's painting
  | { type: "pick"; painting: number } // pickPainting: one of the owner's paintings
  | { type: "bid"; amount: number } // auction: >= minBid, <= your cash, not while you are the high bidder
  | { type: "pass" } // auction: drop out (final); not allowed for the high bidder
  | { type: "closeAuction" }; // HOST only, legal when now >= endsAt

export type ActionType = Action["type"];

/** Events explain each change (animation + action log). All are public: they never carry a secret value. */
export type GameEvent =
  | { type: "gameStart"; first: number; positions: number[]; paintings: number[][] }
  | { type: "turnStart"; seat: number; turnCount: number }
  | { type: "dice"; seat: number; dice: [number, number]; total: number }
  | { type: "move"; seat: number; from: number; to: number; path: number[] }
  | { type: "landed"; seat: number; space: number; kind: SpaceKind; amount?: number }
  | { type: "collect"; seat: number; amount: number }
  /** The space had no effect (e.g. no paintings to auction, bank pile empty, cannot afford). */
  | { type: "nothing"; seat: number; reason: "noPaintings" | "bankEmpty" | "cannotAfford" | "noTargets" }
  | { type: "declined"; seat: number; kind: "buyOffer" | "maySell" | "buyFromPlayer" }
  /** A painting changed hands (or came from the bank). `from` is a seat or "bank". */
  | { type: "acquired"; seat: number; painting: number; price: number; from: number | "bank"; via: AcquiredVia }
  /** Sold to the bank: painting and card leave the game, the value is public. */
  | { type: "sold"; seat: number; painting: number; price: number; value: number; forced: boolean }
  | { type: "picked"; seat: number; owner: number; painting: number }
  | { type: "auctionStart"; auction: Auction }
  | { type: "bid"; auctionId: number; seat: number; amount: number; endsAt: number }
  | { type: "pass"; auctionId: number; seat: number }
  /** winner null = no bids (the painting stays where it was). */
  | { type: "auctionEnd"; auctionId: number; painting: number; source: AuctionSource; owner: number | null; winner: number | null; price: number }
  | { type: "reshuffle"; cards: number }
  | { type: "gameOver"; reason: EndReason; winners: number[]; scores: number[]; cash: number[]; holdings: { seat: number; painting: number; value: number }[] };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

/** A painting as one viewer sees it. */
export interface PaintingView {
  painting: number;
  /** Value cards attached (always 1 under these rules). */
  cards: number;
  /** The value if the viewer knows it (own painting, earlier owner, or game over); null otherwise. */
  value: number | null;
  via: AcquiredVia;
  price: number;
}

export interface SeatView {
  seat: number;
  cash: number;
  pos: number;
  paintings: PaintingView[];
}

/** What one seat (or a spectator, viewer null) may see. */
export interface PlayerView {
  viewer: number | null;
  numPlayers: number;
  maxTurns: number;
  phase: Phase;
  turn: number;
  turnCount: number;
  players: SeatView[];
  /** Top painting of the bank pile (public), null when empty. */
  bankTop: number | null;
  bankCount: number;
  deckCount: number;
  /** Cards out of the game with their public values (the UI greys these out on the value chart). */
  revealed: RevealedCard[];
  removedPaintings: number[];
  /**
   * Values the viewer has not seen, ascending: the chart minus revealed cards minus every value the
   * viewer knows. The expected value of an unknown painting is their mean.
   */
  unseenValues: number[];
  lastRoll: [number, number] | null;
  pending: Pending | null;
  /** Seats that may act now (see toAct). Empty when the game is over or only the HOST can act. */
  toAct: number[];
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  endReason: EndReason | null;
  version: number;
}
