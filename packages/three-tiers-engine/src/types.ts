// Shared contracts for Three Tiers. Engine, worker and web all build against these types.
//
// Money is whole dollars. Deeds are indices into DEEDS (data.ts). A board position is a level
// (1 = bottom, 2 = middle, 3 = top) plus a track index. Everything is public except the two card
// decks (order and discard piles) and the RNG state.

import type { Level, Target, Variant } from "./data";

export type { Level, Target, Variant };
export type BotLevel = "easy" | "normal" | "hard";

/** Seat used for actions only the server (or the solo client acting as host) may submit: timeUp. */
export const HOST = -1;

export interface GameConfig {
  numPlayers: number; // 2..8
  seed: number; // integer
  /** Which game to play (default "deluxe"). */
  variant?: Variant;
  /** Game length in rounds; 0 = until all but one player are bankrupt. */
  rounds?: number;
  /** Stalemate valve in turns (default MAX_TURNS). */
  maxTurns?: number;
}

/** Building level of a city property: 0 none, 1 gas station, 2 one mall, 3 two malls, 4 one skyscraper, 5 two skyscrapers. */
export type BuildLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface PropState {
  owner: number | null;
  b: BuildLevel;
  mortgaged: boolean;
}

export interface PlayerState {
  cash: number;
  level: Level;
  /** Track index on `level`. */
  idx: number;
  alive: boolean;
  /** In the Rental Car line: null = not in line, otherwise the turns already missed (0..2). */
  line: number | null;
}

export interface Supply {
  gas: number;
  mall: number;
  sky: number;
}

export interface Offer {
  deeds: number[];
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

export interface DealInput {
  to: number;
  give: Offer;
  get: Offer;
}

export interface Payee {
  /** null = the bank (or the lottery fund when `lottery`). */
  seat: number | null;
  amount: number;
  lottery?: boolean;
}

export type DebtReason = "rent" | "card" | "gamble" | "spree";
export type PickWhy = "travel" | "level1Half" | "transportHalf";

/** The decision the game is waiting for. Everything here is public. */
export type Pending =
  /** Start of a turn (and after doubles): manage your properties (before the first roll of the turn) and roll. */
  | { kind: "roll"; seat: number }
  /** Buy the deed on this space (price may be half) or leave it with the bank. */
  | { kind: "buy"; seat: number; deed: number; price: number; half: boolean }
  /** Choose the level to ride to. */
  | { kind: "elevator"; seat: number; options: Level[] }
  /** Choose a destination (`go` with the option index). */
  | { kind: "pick"; seat: number; options: Target[]; why: PickWhy }
  /** Las Vegas / Atlantic City: roll 1..3 times; `net` is the running result, settled at the end. */
  | { kind: "gamble"; seat: number; at: "atlantic" | "vegas"; rolls: number; net: number }
  /** Stock card: claim a mortgaged property of an opponent (`foreclose` deed) or `skip`. */
  | { kind: "foreclose"; seat: number; options: number[] }
  /** You owe more than your cash: sell buildings and mortgage until you can pay. */
  | { kind: "raise"; seat: number; owed: number; payees: Payee[]; reason: DebtReason }
  /** A trade offer waits for `deal.to`; the proposer may cancel; HOST timeUp after endsAt. */
  | { kind: "deal"; deal: Deal; back: Pending };

export type PendingKind = Pending["kind"];

export type Phase = "play" | "gameOver";
export type EndReason = "lastStanding" | "roundLimit" | "turnLimit";

export interface GameState {
  config: { numPlayers: number; seed: number; variant: Variant; rounds: number; maxTurns: number };
  phase: Phase;
  players: PlayerState[];
  /** One entry per deed (DEEDS order); deeds that are not in play stay untouched. */
  props: PropState[];
  supply: Supply;
  /** The Lottery Fund (level 1 corner). */
  lottery: number;
  /** Card decks (card ids), top = index 0. Hidden. */
  travelDeck: number[];
  travelDiscard: number[];
  stockDeck: number[];
  stockDiscard: number[];
  turn: number;
  firstSeat: number;
  turnCount: number;
  round: number;
  /** The current player rolls again after this turn step (doubles, or Travel space in the short game). */
  again: boolean;
  /** The current player already rolled this turn (no building, trading or mortgaging until the next turn). */
  turnRolled: boolean;
  /** Trade offers made this turn. */
  deals: number;
  lastRoll: [number, number] | null;
  pending: Pending | null;
  nextId: number;
  /** Money flows with the bank and the lottery, for audits: sum(cash) = start * n + out - in. */
  ledger: { out: number; in: number };
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  endReason: EndReason | null;
  rngState: number;
  version: number;
}

export type Action =
  | { type: "roll" }
  | { type: "buy" }
  | { type: "decline" }
  | { type: "elevator"; level: Level }
  | { type: "go"; pick: number }
  | { type: "gamble"; mult: 10 | 100 }
  | { type: "stop" }
  | { type: "foreclose"; deed: number }
  | { type: "skip" }
  | { type: "build"; deed: number; to: 1 | 2 | 3 | 4 | 5 }
  | { type: "sell"; deed: number }
  | { type: "mortgage"; deed: number }
  | { type: "unmortgage"; deed: number }
  | { type: "propose"; deal: DealInput }
  | { type: "accept" }
  | { type: "reject" }
  | { type: "cancel" }
  | { type: "timeUp" };

export type ActionType = Action["type"];

export type MoveKind = "walk" | "card" | "elevator" | "line";
export type DealResult = "accepted" | "rejected" | "cancelled" | "expired";
export type DiceKind = "move" | "line" | "utility" | "gamble" | "card";
export type MoneyReason = "rent" | "buy" | "build" | "sell" | "mortgage" | "unmortgage" | "payday" | "lottery" | "spree" | "card" | "gamble" | "deal" | "bankrupt" | "foreclose";

/** Events explain each change (animation + action log). All are public. */
export type GameEvent =
  | { type: "gameStart"; first: number; variant: Variant; rounds: number }
  | { type: "turnStart"; seat: number; turnCount: number; round: number }
  | { type: "dice"; seat: number; dice: [number, number]; total: number; doubles: boolean; kind: DiceKind }
  | { type: "move"; seat: number; level: Level; from: number; to: number; path: number[]; kind: MoveKind }
  | { type: "level"; seat: number; from: Level; to: Level; how: "elevator" | "card" | "line" }
  | { type: "payday"; seat: number; level: Level; amount: number }
  | { type: "landed"; seat: number; level: Level; idx: number }
  /** Money moved. `to` null = the bank (or the lottery fund when `lottery`); `from` null = the bank / fund. */
  | { type: "money"; from: number | null; to: number | null; amount: number; reason: MoneyReason; deed?: number; lottery?: boolean }
  | { type: "bought"; seat: number; deed: number; price: number; half: boolean }
  | { type: "declined"; seat: number; deed: number }
  | { type: "card"; seat: number; deck: "travel" | "stock"; card: number }
  | { type: "lottery"; seat: number; amount: number }
  | { type: "gamble"; seat: number; at: "atlantic" | "vegas"; mult: number; dice: [number, number]; total: number; win: boolean; amount: number; net: number }
  | { type: "gambleEnd"; seat: number; net: number }
  | { type: "line"; seat: number; reason: "space" | "elevator" }
  | { type: "lineOut"; seat: number; how: "doubles" | "served" }
  | { type: "lineStay"; seat: number; missed: number }
  | { type: "built"; seat: number; deed: number; from: BuildLevel; to: BuildLevel; cost: number }
  | { type: "sold"; seat: number; deed: number; from: BuildLevel; to: BuildLevel; refund: number }
  | { type: "mortgage"; seat: number; deed: number; amount: number; undo: boolean }
  | { type: "foreclosed"; seat: number; deed: number; from: number; amount: number }
  | { type: "debt"; seat: number; owed: number; reason: DebtReason }
  | { type: "bankrupt"; seat: number; to: number | null }
  | { type: "dealProposed"; deal: Deal }
  | { type: "dealEnd"; dealId: number; from: number; to: number; result: DealResult }
  | { type: "nothing"; seat: number; reason: "cannotAfford" | "noTargets" | "noSupply" | "noCard" }
  | { type: "gameOver"; reason: EndReason; winners: number[]; scores: number[]; cash: number[] };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

/** What one seat (or a spectator, viewer null) may see: the whole state except the decks and the RNG. */
export interface PlayerView {
  viewer: number | null;
  numPlayers: number;
  variant: Variant;
  rounds: number;
  maxTurns: number;
  phase: Phase;
  players: PlayerState[];
  props: PropState[];
  supply: Supply;
  lottery: number;
  turn: number;
  turnCount: number;
  round: number;
  again: boolean;
  turnRolled: boolean;
  deals: number;
  lastRoll: [number, number] | null;
  pending: Pending | null;
  /** Seats that may act now (see toAct). */
  toAct: number[];
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  endReason: EndReason | null;
  version: number;
}
