// Shared contracts for Life Lanes. Engine, worker and web all build against these types.
//
// Money is whole dollars (may go negative: debt pays 10% interest at turn start). LIFE points are
// whole numbers. Spaces are ids into SPACES (data.ts). Careers are ids into CAREERS; `step` is the
// 0-based salary step (0..6).

export type BotLevel = "easy" | "normal" | "hard";

export type HouseId = "house1" | "house2" | "house3";
export type CarId = "econ" | "lux";
export type AssetId = HouseId | CarId;

export interface GameConfig {
  numPlayers: number; // 2..4
  seed: number; // integer
  /** Game length in years (a year = every player takes one turn). Default DEFAULT_YEARS. */
  years?: number;
}

export interface HouseState { id: HouseId; value: number }
export interface CarState { id: CarId; age: number }

export interface PlayerState {
  /** False until the player chose a career and a START space (their first decision). */
  started: boolean;
  pos: number;
  career: number;
  step: number;
  money: number;
  life: number;
  degree: boolean;
  phd: boolean;
  married: boolean;
  kids: number;
  /** Babies this year (reset at the player's turn start). */
  babiesThisYear: number;
  houses: HouseState[];
  cars: CarState[];
  /** Turns this player has started. */
  turns: number;
}

/** A move in progress (pink spaces and forks can pause it for a decision). */
export interface MoveState { seat: number; left: number }

export type InvestKind = "venture" | "auction";
export type ShopKind = "house" | "car";

/** The running lottery: the lander picks first, then the others in turn order. */
export interface Lottery { lander: number; picks: number[][]; queue: number[] }

/** The decision the game is waiting for. Everything here is public. */
export type Pending =
  /** First turn: choose a career and a START space (action setup). */
  | { kind: "setup"; seat: number }
  /** Spin and move (spin), or jump to any START space instead (jump), which ends the turn. */
  | { kind: "turn"; seat: number }
  /** At a fork: choose the next space (route). `left` = moves still to make. */
  | { kind: "route"; seat: number; at: number; options: number[]; left: number }
  /** May Choose a New Career: pick one of `options` at the same step (career), or keep yours (decline).
   *  `restart` (a LIFE card): you must pick one and start again at step 1. */
  | { kind: "career"; seat: number; options: number[]; restart?: boolean }
  /** A LIFE card asks you to choose another player (target): `card` / `section` say which event. */
  | { kind: "target"; seat: number; options: number[]; card: number; section: number }
  /** Business Venture / Auction: stake an amount (invest) or draw a LIFE card instead (decline). */
  | { kind: "invest"; seat: number; what: InvestKind }
  /** House / car space: buy one you do not own (buy), sell one you own (sell), or draw a LIFE card (decline). */
  | { kind: "shop"; seat: number; what: ShopKind }
  /** Lottery: pick `need` different numbers from 1..LOTTERY_MAX not in `taken` (pick). */
  | { kind: "lottery"; seat: number; need: number; taken: number[] };

export type PendingKind = Pending["kind"];
export type Phase = "play" | "gameOver";

export interface GameState {
  config: { numPlayers: number; seed: number; years: number };
  phase: Phase;
  players: PlayerState[];
  /** Whose turn it is. */
  turn: number;
  /** Seat that opens every year. */
  first: number;
  /** Current year, 1-based. The game ends after year config.years. */
  year: number;
  /** Turns started so far. */
  turnCount: number;
  move: MoveState | null;
  pending: Pending | null;
  lottery: Lottery | null;
  /** The prize of the running lottery (0 when none): drawn at the start (LOTTERY_PRIZE_MIN..MAX, whole
   *  thousands), growing with every spin nobody wins. */
  lotteryPot: number;
  /** LIFE deck (card ids, top = index 0). Hidden. */
  deck: number[];
  discard: number[];
  /** SECRET: dollars per LIFE point at the end (RATE_MIN..RATE_MAX). Hidden until game over. */
  rate: number;
  lastSpin: number | null;
  /** The last LOG_SIZE events (all events are public). */
  log: GameEvent[];
  winners: number[] | null;
  /** Final LIFE totals (after selling everything and converting money). */
  scores: number[] | null;
  rngState: number;
  version: number;
}

export type Action =
  | { type: "setup"; career: number; start: number } // start = section index 0..3
  | { type: "spin" }
  | { type: "jump"; start: number } // section index of the START space
  | { type: "route"; to: number }
  | { type: "career"; career: number }
  | { type: "invest"; amount: number }
  | { type: "buy"; item: AssetId }
  | { type: "sell"; item: AssetId }
  | { type: "decline" }
  | { type: "pick"; numbers: number[] }
  | { type: "target"; seat: number };

export type ActionType = Action["type"];

/** Why money or LIFE changed (the client turns these into text). */
export type Reason =
  | "salary" | "interest" | "perTurn" | "travel" | "pay" | "lifeSpace" | "degree" | "phd" | "wedding" | "anniversary"
  | "baby" | "venture" | "auction" | "buy" | "sell" | "lottery" | "card" | "final";

export type ChancePurpose = "promotion" | "venture" | "auction" | "baby" | "career";

/** Events explain each change (animation + log). All are public: they never carry a secret. */
export type GameEvent =
  | { type: "gameStart"; first: number; years: number }
  | { type: "setup"; seat: number; career: number; start: number }
  | { type: "turnStart"; seat: number; year: number; turnCount: number }
  /** The pad's turn-start accounting (amounts already applied; `salary` is after reductions). */
  | { type: "pad"; seat: number; salary: number; interest: number; life: number }
  | { type: "spin"; seat: number; value: number; bonus: number; total: number }
  | { type: "move"; seat: number; from: number; to: number; path: number[] }
  | { type: "jump"; seat: number; from: number; to: number }
  /** A space resolves (landed or, for pink spaces, passed). */
  | { type: "space"; seat: number; space: number; passing: boolean }
  | { type: "cash"; seat: number; amount: number; why: Reason }
  | { type: "life"; seat: number; amount: number; why: Reason }
  /** Money between players. */
  | { type: "transfer"; from: number; to: number; amount: number; why: Reason }
  | { type: "chance"; seat: number; value: number; purpose: ChancePurpose; ok: boolean; retry?: boolean }
  | { type: "promotion"; seat: number; from: number; to: number }
  /** A LIFE card moved the salary back one step. */
  | { type: "demotion"; seat: number; from: number; to: number }
  /** A LIFE card sent a pawn somewhere: a START space, or to the drawer's space (join). */
  | { type: "sent"; seat: number; from: number; to: number; why: "start" | "join" }
  | { type: "target"; seat: number; target: number }
  /** A promotion that could not happen: top step, or a degree / Ph.D needed. */
  | { type: "noPromotion"; seat: number; why: "top" | "degree" | "phd" | "chance" }
  | { type: "degree"; seat: number; phd: boolean }
  | { type: "career"; seat: number; from: number; to: number; step: number; restart?: boolean }
  | { type: "married"; seat: number; anniversary: boolean }
  | { type: "babies"; seat: number; count: number; kind: "boy" | "girl" | "twins" | "try" }
  | { type: "noBaby"; seat: number; why: "chance" | "yearCap" | "lifeCap" }
  | { type: "card"; seat: number; card: number; section: number; text: string }
  | { type: "invest"; seat: number; amount: number; won: boolean; what: InvestKind }
  | { type: "asset"; seat: number; item: AssetId; bought: boolean; price: number }
  | { type: "declined"; seat: number; kind: PendingKind }
  | { type: "lotteryStart"; seat: number; pot: number }
  | { type: "lotteryPick"; seat: number; numbers: number[] }
  /** `pot` = the prize after this spin (it grows when nobody wins). */
  | { type: "lotterySpin"; value: number; winner: number | null; pot: number }
  | { type: "lotteryWin"; seat: number; pot: number }
  | { type: "yearEnd"; year: number }
  /** Final accounting. `rate` is revealed here. */
  | { type: "gameOver"; rate: number; winners: number[]; scores: number[]; sales: number[]; money: number[]; moneyLife: number[]; life: number[] };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

export interface SeatView {
  seat: number;
  started: boolean;
  pos: number;
  career: number;
  step: number;
  salary: number;
  money: number;
  life: number;
  degree: boolean;
  phd: boolean;
  married: boolean;
  kids: number;
  babiesThisYear: number;
  houses: { id: HouseId; value: number }[];
  cars: { id: CarId; age: number; value: number }[];
}

/** What one seat (or a spectator, viewer null) may see. */
export interface PlayerView {
  viewer: number | null;
  numPlayers: number;
  years: number;
  phase: Phase;
  turn: number;
  first: number;
  year: number;
  turnCount: number;
  players: SeatView[];
  move: MoveState | null;
  pending: Pending | null;
  lottery: Lottery | null;
  lotteryPot: number;
  deckCount: number;
  lastSpin: number | null;
  /** The secret rate: null until the game is over. */
  rate: number | null;
  toAct: number[];
  log: GameEvent[];
  winners: number[] | null;
  scores: number[] | null;
  version: number;
}
