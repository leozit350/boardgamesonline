// Shared contracts for Skyline. Engine, worker and web all build against these types.
//
// Money is whole dollars. Districts are ids 0..21 (DISTRICTS in data.ts); spaces are 0..39.
// Everything is public except the Lucky break deck order and the RNG state.

import type { BonusKind, BuildResult, CardTask, HazardKind, PieceKind } from "./data";

export type { BonusKind, BuildResult, CardTask, HazardKind, PieceKind };
export type BotLevel = "easy" | "normal" | "hard";

/** Seat used for actions only the server (or the solo client acting as host) may submit: timeUp. */
export const HOST = -1;

export interface GameConfig {
  numPlayers: number; // 2..6
  seed: number; // integer
  /** Game length in rounds; 0 = until all but one player are bankrupt (default DEFAULT_ROUNDS). */
  rounds?: number;
  /** Stalemate valve in turns (default MAX_TURNS). */
  maxTurns?: number;
}

export interface DistrictState {
  owner: number | null;
  /** Residential blocks. */
  res: number;
  /** Industrial blocks. */
  ind: number;
  hazard: HazardKind | null;
  bonus: BonusKind | null;
  railroad: boolean;
  stadium: boolean;
  skyscraper: boolean;
  tower: boolean;
  /** 0 = not mortgaged; otherwise the amount received (and owed to buy it back). */
  mortgaged: number;
}

export interface PlayerState {
  cash: number;
  pos: number;
  alive: boolean;
  inLockup: boolean;
  /** Failed doubles tries in the Lockup so far. */
  lockupTries: number;
  /** "Leave the Lockup free" cards held. */
  exitCards: number;
  /** Cab ride cards held (move up to 2 spaces more or fewer after a roll). */
  taxiCards: number;
  /** Tax waiver cards held (used automatically on the next industry tax). */
  taxDodges: number;
}

export type SpecialKind = "stadium" | "skyscraper" | "tower";

/** What happens after a payment or a decision is settled. */
export type Cont =
  | { k: "build" }
  /** After a district was resolved: offer the railroad jump (unless arrived by railroad), then build. */
  | { k: "after"; district: number; jump: boolean }
  /** Move this many steps (leaving the Lockup after the third failed try) and resolve the space. */
  | { k: "move"; total: number }
  /** Move clockwise to this space (wage when passing Start) and resolve it. */
  | { k: "goto"; space: number }
  | { k: "end" };

export interface Auction {
  id: number;
  district: number;
  /** Whose turn it is. */
  roller: number;
  /** Seats allowed to bid (alive when the auction opened). */
  eligible: number[];
  passed: number[];
  highBid: number;
  highBidder: number | null;
  bids: number;
  openedAt: number;
  endsAt: number;
  cont: Cont;
}

export interface Offer {
  districts: number[];
  cash: number;
}

export interface Deal {
  id: number;
  from: number;
  to: number;
  /** What `from` hands over. */
  give: Offer;
  /** What `from` asks for in return. */
  get: Offer;
  openedAt: number;
  endsAt: number;
}

export interface Payee {
  seat: number | null; // null = bank
  amount: number;
}

/** The decision the game is waiting for. Everything here is public. */
export type Pending =
  /** Roll the dice. In the Lockup: roll for doubles, or payFine / useCard first. */
  | { kind: "roll"; seat: number }
  /** Buy the district for `price` (buy) or put it up for auction (decline). */
  | { kind: "buyOffer"; seat: number; district: number; price: number; cont: Cont }
  /** Live auction: every seat in auctionActors() may bid or pass; HOST sends timeUp once now >= endsAt. */
  | { kind: "auction"; auction: Auction }
  /** Auction space: choose an unowned district to auction (pick) or skip. */
  | { kind: "auctionPick"; seat: number }
  /**
   * Planning permission: place a hazard or a bonus building (plan). `pieces` limits the choice (a
   * planning space offers one hazard and one bonus; some cards one hazard); `anyOwner` lets a hazard go
   * on any district without a bonus building, your own included (cards).
   */
  | { kind: "planning"; seat: number; pieces: PieceKind[]; anyOwner: boolean }
  /** A Lucky break card asks you to choose a district (choose). */
  | { kind: "cardPick"; seat: number; task: CardTask; amount: number }
  /** You hold a cab ride card: move `total` + steps (-2..2; 0 keeps the card). */
  | { kind: "taxi"; seat: number; total: number }
  /** Rent is due and you hold the rent pass: payRent or usePass. */
  | { kind: "rentDue"; seat: number; to: number; district: number; amount: number; cont: Cont }
  /** You landed on a district with a railroad: jump to another railroad district, or skip. */
  | { kind: "railroadJump"; seat: number; from: number }
  /** Build / manage phase of your roll: Build button, blocks, specials, mortgages, deals, endTurn. */
  | { kind: "build"; seat: number }
  /** You owe more than your cash: mortgage districts (or make a deal) until you can pay. */
  | { kind: "raiseFunds"; seat: number; owed: number; payees: Payee[]; cont: Cont; reason: DebtReason }
  /** A deal offer waits for `deal.to` (accept / reject); the proposer may cancel; HOST timeUp after endsAt. */
  | { kind: "deal"; deal: Deal; back: Pending };

export type PendingKind = Pending["kind"];
export type DebtReason = "rent" | "tax" | "card" | "fine";

/** Per-roll bookkeeping (reset on every roll). */
export interface RollInfo {
  /** The Build button was pressed for this roll. */
  pressed: boolean;
  result: BuildResult | null;
  blocksLeft: number;
  railroadsLeft: number;
  deals: number;
}

export type Phase = "play" | "gameOver";
export type EndReason = "lastStanding" | "roundLimit" | "turnLimit";

export interface Supply {
  railroads: number;
  skyscrapers: number;
  hazards: Record<HazardKind, number>;
  bonuses: Record<BonusKind, number>;
  stadiums: number;
  towers: number;
}

export interface GameState {
  config: { numPlayers: number; seed: number; rounds: number; maxTurns: number };
  phase: Phase;
  players: PlayerState[];
  districts: DistrictState[];
  /** Lucky break deck (card ids), top = index 0. Hidden. Held exit cards are out of the deck. */
  deck: number[];
  /** Seat holding the rent pass, or null when it lies on the Rest stop. */
  rentPass: number | null;
  supply: Supply;
  turn: number;
  firstSeat: number;
  /** Turns started so far (1-based; a doubles re-roll is the same turn). */
  turnCount: number;
  /** Current round (1-based). */
  round: number;
  /** Doubles rolled in a row this turn. */
  doubles: number;
  /** The current player rolled doubles and rolls again after this build phase. */
  again: boolean;
  lastRoll: [number, number] | null;
  roll: RollInfo;
  pending: Pending | null;
  nextId: number;
  /** Money flows with the bank, for audits: sum(cash) = start * n + bankPaid - bankReceived. */
  ledger: { bankPaid: number; bankReceived: number };
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  endReason: EndReason | null;
  rngState: number;
  version: number;
}

export interface DealInput {
  to: number;
  give: Offer;
  get: Offer;
}

export type Action =
  | { type: "roll" }
  | { type: "payFine" } // roll pending, in the Lockup
  | { type: "useCard" } // roll pending, in the Lockup, holding an exit card
  | { type: "buy" } // buyOffer
  | { type: "decline" } // buyOffer: auction it
  | { type: "bid"; amount: number } // auction
  | { type: "pass" } // auction: drop out (final)
  | { type: "timeUp" } // HOST only: auction or deal clock ran out
  | { type: "pick"; district: number } // auctionPick
  | { type: "skip" } // auctionPick, railroadJump
  | { type: "plan"; district: number; piece: PieceKind } // planning
  | { type: "choose"; district: number } // cardPick
  | { type: "taxi"; steps: number } // taxi: -2..2 (0 = do not use the card)
  | { type: "payRent" } // rentDue
  | { type: "usePass" } // rentDue
  | { type: "jump"; district: number } // railroadJump
  | { type: "pressBuild" } // build
  | { type: "build"; district: number; res: number; ind: number } // build
  | { type: "railroad"; district: number } // build, with a railroad to place
  | { type: "removeHazard"; district: number } // build
  | { type: "special"; district: number; kind: SpecialKind } // build
  | { type: "mortgage"; district: number } // build, raiseFunds
  | { type: "unmortgage"; district: number } // build
  | { type: "propose"; deal: DealInput } // build, raiseFunds
  | { type: "accept" } // deal (deal.to)
  | { type: "reject" } // deal (deal.to)
  | { type: "cancel" } // deal (deal.from)
  | { type: "endTurn" }; // build

export type ActionType = Action["type"];

export type MoveKind = "walk" | "card" | "rail" | "lockup";
export type DealResult = "accepted" | "rejected" | "cancelled" | "expired";

/** Events explain each change (animation + action log). All are public. */
export type GameEvent =
  | { type: "gameStart"; first: number; rounds: number }
  | { type: "turnStart"; seat: number; turnCount: number; round: number }
  | { type: "dice"; seat: number; dice: [number, number]; total: number; doubles: boolean; inLockup: boolean }
  | { type: "move"; seat: number; from: number; to: number; path: number[]; kind: MoveKind }
  | { type: "wage"; seat: number; amount: number; stadiums: number }
  | { type: "landed"; seat: number; space: number }
  /** Money moved. `to` null = the bank; `from` null = the bank. */
  | { type: "money"; from: number | null; to: number | null; amount: number; reason: MoneyReason; district?: number }
  | { type: "bought"; seat: number; district: number; price: number; via: "buy" | "auction" }
  | { type: "auctionStart"; auction: Auction }
  | { type: "bid"; auctionId: number; seat: number; amount: number }
  | { type: "pass"; auctionId: number; seat: number }
  | { type: "auctionEnd"; auctionId: number; district: number; winner: number | null; price: number }
  | { type: "rentPass"; seat: number; action: "taken" | "used"; from?: number | null; district?: number; amount?: number }
  | { type: "card"; seat: number; card: number }
  /** A held card was used. */
  | { type: "cardUsed"; seat: number; card: "taxi" | "taxDodge"; steps?: number }
  | { type: "budget"; seat: number; result: BuildResult }
  | { type: "repossessed"; seat: number; district: number; amount: number }
  | { type: "inherited"; seat: number; district: number }
  | { type: "stolen"; seat: number; from: number; district: number }
  | { type: "freeBlock"; seat: number; district: number }
  | { type: "bonusRemoved"; seat: number; district: number; piece: PieceKind }
  | { type: "lockup"; seat: number; reason: "space" | "card" | "doubles" }
  | { type: "lockupOut"; seat: number; how: "fine" | "card" | "doubles" | "forced" }
  | { type: "lockupStay"; seat: number; tries: number }
  | { type: "buildRoll"; seat: number; result: BuildResult }
  | { type: "built"; seat: number; district: number; res: number; ind: number; cost: number }
  | { type: "railroad"; seat: number; district: number }
  | { type: "plan"; seat: number; district: number; piece: PieceKind }
  | { type: "hazardRemoved"; seat: number; district: number; cost: number }
  | { type: "special"; seat: number; district: number; kind: SpecialKind; cost: number }
  | { type: "mortgage"; seat: number; district: number; amount: number; undo: boolean }
  | { type: "debt"; seat: number; owed: number; reason: DebtReason }
  | { type: "bankrupt"; seat: number; to: number | null }
  | { type: "dealProposed"; deal: Deal }
  | { type: "dealEnd"; dealId: number; from: number; to: number; result: DealResult }
  | { type: "nothing"; seat: number; reason: "cannotAfford" | "noIndustry" | "noUnowned" | "noPlacement" | "noTargets" | "noSupply" }
  | { type: "gameOver"; reason: EndReason; winners: number[]; scores: number[]; cash: number[] };

export type MoneyReason = "rent" | "tax" | "card" | "fine" | "buy" | "auction" | "build" | "special" | "hazard" | "mortgage" | "unmortgage" | "deal" | "bankrupt";

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

/** What one seat (or a spectator, viewer null) may see: the whole state except the deck order and the RNG. */
export interface PlayerView {
  viewer: number | null;
  numPlayers: number;
  rounds: number;
  maxTurns: number;
  phase: Phase;
  players: PlayerState[];
  districts: DistrictState[];
  deckCount: number;
  rentPass: number | null;
  supply: Supply;
  turn: number;
  turnCount: number;
  round: number;
  doubles: number;
  again: boolean;
  lastRoll: [number, number] | null;
  roll: RollInfo;
  pending: Pending | null;
  /** Seats that may act now (see toAct). */
  toAct: number[];
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  endReason: EndReason | null;
  version: number;
}
