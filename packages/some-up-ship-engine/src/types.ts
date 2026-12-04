// Shared contracts for Some Up Ship. Engine, worker and web all build against these types.

export type CompanyId = "glitterpit" | "tincan" | "flopbuster" | "blandco" | "boxwell" | "skyhigh";
export type DeedId = "penthouse" | "ladder" | "blueprint" | "monolith";
export type TrophyId = "submarine" | "volcano" | "crater" | "portrait" | "racehorse" | "rockets" | "chef" | "yacht";
export type HomeId = "duchess" | "vinnie" | "bud" | "thaddeus";

export type SpaceType =
  | "meltdown" // corner: pay $10 per share owned to the Jar
  | "trophyShop" // buy a trophy for $2,000
  | "meeting" // Board Meeting: buy 1 share, roll a die, receive roll x shares more
  | "company" // dividend + buy that company's shares (or draw a Hustle card)
  | "realEstate" // buy the deed / pay the lease
  | "showdown" // forced one-die duel for a stake
  | "hustle" // draw a Hustle card
  | "audit" // corner: pay 20% tax to the Jar
  | "openMarket" // buy any company's shares
  | "highRoller" // corner: two-dice bet against the Bank or other players
  | "jackpot" // take the Jackpot Jar
  | "middleman" // corner: pay $10 per share owned to the Jar
  | "payday"; // $1,000 for passing or landing; choose the direction of your next move

export type Arrow = "cw" | "ccw" | "both";
export type Dir = "cw" | "ccw";

export type CardId =
  | "regatta" | "photoFinish" | "elbows" | "serialBluffer" | "gala" | "golfCarts" | "goodTiming" | "knuckles"
  | "roommate" | "allThumbs" | "raider" | "mismatchedSocks" | "unblinking" | "lostWallet" | "companySong" | "loophole"
  | "softLanding" | "memoryLane" | "doubleOrNothing" | "jetpack" | "lever" | "badHaircut" | "switcheroo" | "earlyPayday"
  | "rockPaperShares" | "surpriseDividend" | "towed" | "rumourMill" | "coldFeet" | "perfectTiming" | "officePool" | "viralCat";

export type DareKind =
  | "armWrestle"
  | "thumbWar"
  | "knuckles"
  | "staringContest"
  | "bluffPoker"
  | "alphabetChain"
  | "rps"
  | "pushUp" // penance: alternative to paying a fine
  | "oneFootAnthem"; // penance: alternative to skipping a turn

export type BotLevel = "easy" | "normal" | "hard";

/** Seat number used for actions only the server (or the solo client acting as host) may submit. */
export const HOST = -1;

export interface GameConfig {
  numPlayers: number; // 2..4
  seed: number; // uint32
  /** Net worth needed to declare victory (default WIN_TARGET). */
  target?: number;
  /** Stalemate valve (default HOUSE_RULES.maxTurns). */
  maxTurns?: number;
}

export interface PlayerState {
  home: HomeId;
  /** Ring index, or null while at the home base (start of game, after bankruptcy). */
  pos: number | null;
  cash: number;
  shares: Record<CompanyId, number>;
  /** Trophies owned (including hocked ones). */
  trophies: TrophyId[];
  /** Subset of `trophies` currently hocked to the Bank. */
  hocked: TrophyId[];
  /** Keeper cards held (Corporate Raider, Loophole). Public. */
  keepers: CardId[];
  pillUsed: boolean;
  /** Wears the Bust badge (went bankrupt at least once). */
  bust: boolean;
  /** Charity received since the last bankruptcy (paid while < CHARITY_CAP and bust). */
  charity: number;
  skipTurns: number;
}

export interface DeedState {
  owner: number | null;
  stories: number;
  mortgaged: boolean;
}

/** Who a debt is owed to: a seat, the Bank, or the Jackpot Jar. */
export type Creditor = number | "bank" | "jar";
export type DebtReason = "fee" | "tax" | "fine" | "lease" | "wager" | "dare";

export interface Debt {
  from: number;
  to: Creditor;
  amount: number;
  reason: DebtReason;
  /** Fines, fees and taxes: a Loophole card cancels them. */
  waivable: boolean;
}

/** A mini-game challenge in progress. Resolved only by a HOST `dareResult` action. */
export interface DareState {
  id: number;
  kind: DareKind;
  /** duel: winners collect from losers. penance: a single player tries to avoid a penalty. */
  mode: "duel" | "penance";
  challenger: number;
  /** Seats taking part, challenger first. */
  participants: number[];
  /** Duel: each loser pays each winner this much. Penance "pay": the fine owed on failure. */
  stake: number;
  /** Penance only: what happens on failure. */
  failPenalty: "pay" | "skip" | null;
  card: CardId;
  /** Seed for the mini-game simulation (serials, distractions, wobble). */
  seed: number;
  /** Duration cap of the real-time session; after it (plus network grace) the host applies the timeout result. */
  timeLimitMs: number;
}

export type AuctionItem = { kind: "deed"; deed: DeedId } | { kind: "trophy"; trophy: TrophyId };
export type ChoiceOption = "pay" | "penance" | "skip" | "perform";

/** The decision the game is waiting for. `seat` is who must act (HOST for dares). */
export type Pending =
  | { kind: "preRoll"; seat: number }
  | { kind: "turnEnd"; seat: number }
  | { kind: "company"; seat: number; company: CompanyId }
  | { kind: "meeting"; seat: number; company: CompanyId }
  | { kind: "deed"; seat: number; deed: DeedId }
  | { kind: "trophyShop"; seat: number }
  | { kind: "openMarket"; seat: number; purchases: number }
  | { kind: "cheapBuy"; seat: number; company: CompanyId; price: number }
  | { kind: "showdown"; seat: number }
  | { kind: "highRoller"; seat: number }
  | { kind: "wager"; seat: number; from: number; stake: number; queue: number[]; accepted: number[] }
  | { kind: "auction"; seat: number; item: AuctionItem; lander: number; high: number; leader: number | null; active: number[] }
  | { kind: "cardChoice"; seat: number; card: CardId; options: ChoiceOption[]; amount: number }
  | { kind: "pickOpponents"; seat: number; card: CardId; dare: DareKind; rule: "one" | "oneOrAll" | "any" }
  | { kind: "pickCompany"; seat: number; card: CardId }
  | { kind: "pickSpace"; seat: number; card: CardId }
  | { kind: "pickDirection"; seat: number; card: CardId; amount: number }
  | { kind: "raise"; seat: number; debt: Debt }
  | { kind: "pill"; seat: number; declarer: number; queue: number[]; resume: "preRoll" | "turnEnd" }
  | { kind: "dare"; seat: typeof HOST; dare: DareState };

export type PendingKind = Pending["kind"];

/** Internal continuation steps (run when nothing is pending and no debt is queued). */
export type Step =
  | { k: "endLanding"; seat: number; doubles: boolean }
  | { k: "pillNext"; declarer: number; queue: number[]; resume: "preRoll" | "turnEnd" };

export type Phase = "play" | "gameOver";
export type EndReason = "declared" | "stalemate";

export interface GameState {
  config: { numPlayers: number; seed: number; target: number; maxTurns: number };
  phase: Phase;
  players: PlayerState[];
  deeds: Record<DeedId, DeedState>;
  /** Trophies still in the Bank, in TROPHY_IDS order. */
  trophyPool: TrophyId[];
  /** Market needle position, -19..19 (> 0 = Up). */
  needle: number;
  /** Hustle deck, top = index 0. Hidden from views. */
  deck: CardId[];
  jar: number;
  turn: number;
  /** Turns started so far (stalemate valve). */
  turnCount: number;
  lastRoll: [number, number] | null;
  /** Set when the player on turn went bankrupt this turn (no further rolls). */
  turnBust: boolean;
  pending: Pending | null;
  todo: Step[];
  debts: Debt[];
  nextDareId: number;
  winner: number | null;
  endReason: EndReason | null;
  rngState: number;
  version: number;
}

export type Action =
  | { type: "roll"; dir?: Dir } // dir required when standing on Payday
  | { type: "sellStock"; company: CompanyId; shares: number } // preRoll: board price; raise: lowest price
  | { type: "build"; deed: DeedId; stories: number }
  | { type: "mortgage"; deed: DeedId }
  | { type: "unmortgage"; deed: DeedId }
  | { type: "hock"; trophy: TrophyId } // raise only
  | { type: "redeem"; trophy: TrophyId }
  | { type: "raid"; target: number; purchases: { company: CompanyId; shares: number }[] } // play Corporate Raider
  | { type: "declare" }
  | { type: "endTurn" }
  | { type: "buyShares"; company: CompanyId; shares: number }
  | { type: "attend" }
  | { type: "buyDeed" }
  | { type: "buyTrophy"; trophy: TrophyId }
  | { type: "decline" }
  | { type: "done" }
  | { type: "bid"; amount: number }
  | { type: "pass" } // auction or Bitter Pill
  | { type: "challenge"; opponents: number[]; stake?: number } // showdown / high roller (stake) / duel cards (no stake)
  | { type: "bankBet"; stake: number }
  | { type: "respond"; accept: boolean }
  | { type: "choose"; option: ChoiceOption }
  | { type: "pickCompany"; company: CompanyId | null }
  | { type: "pickSpace"; space: number }
  | { type: "pickDirection"; dir: "up" | "down" }
  | { type: "pay" }
  | { type: "useLoophole" }
  | { type: "swallow" }
  | { type: "dareResult"; winners: number[] }; // HOST only; seats

export type ActionType = Action["type"];

export type GameEvent =
  | { type: "gameStart"; first: number; homes: HomeId[] }
  | { type: "turnStart"; seat: number; turnCount: number }
  | { type: "skipTurn"; seat: number }
  | { type: "dice"; seat: number; dice: [number, number]; doubles: boolean }
  | { type: "move"; seat: number; path: number[]; from: number | null }
  | { type: "teleport"; seat: number; to: number }
  | { type: "payday"; seat: number; passed: boolean; amount: number }
  | { type: "needle"; from: number; to: number; delta: number }
  | { type: "dividend"; seat: number; company: CompanyId; shares: number; perShare: number; amount: number }
  | { type: "buyShares"; seat: number; company: CompanyId; shares: number; price: number; from: number | null }
  | { type: "sellShares"; seat: number; company: CompanyId; shares: number; price: number; forced: boolean }
  | { type: "meeting"; seat: number; company: CompanyId; roll: number; received: number }
  | { type: "card"; seat: number; card: CardId }
  | { type: "paid"; from: number; to: Creditor; amount: number; reason: DebtReason | "purchase" | "pill" | "charity" }
  | { type: "gain"; seat: number; amount: number; reason: "card" | "jackpot" | "charity" | "bet" }
  | { type: "waived"; seat: number; amount: number; reason: DebtReason }
  | { type: "deedBought"; seat: number; deed: DeedId; price: number; auction: boolean }
  | { type: "trophyBought"; seat: number; trophy: TrophyId; price: number; auction: boolean }
  | { type: "built"; seat: number; deed: DeedId; stories: number; cost: number }
  | { type: "mortgaged"; seat: number; deed: DeedId; amount: number }
  | { type: "unmortgaged"; seat: number; deed: DeedId; amount: number }
  | { type: "hocked"; seat: number; trophy: TrophyId }
  | { type: "redeemed"; seat: number; trophy: TrophyId }
  | { type: "auctionStart"; item: AuctionItem; lander: number; start: number }
  | { type: "bid"; seat: number; amount: number }
  | { type: "auctionPass"; seat: number }
  | { type: "auctionEnd"; item: AuctionItem; winner: number | null; price: number }
  | { type: "rolls"; context: "showdown" | "highRoller" | "bank"; rolls: { seat: number | "bank"; roll: number }[][]; winner: number | "bank" }
  | { type: "wagerOffer"; from: number; to: number[]; stake: number }
  | { type: "wagerResponse"; seat: number; accept: boolean }
  | { type: "choice"; seat: number; option: ChoiceOption }
  | { type: "dareStart"; dare: DareState }
  | { type: "dareEnd"; dareId: number; kind: DareKind; winners: number[]; losers: number[] }
  | { type: "coinFlip"; seat: number; company: CompanyId; heads: boolean; shares: number }
  | { type: "halfFortune"; seat: number; cash: number; shares: Partial<Record<CompanyId, number>>; trophies: TrophyId[]; deeds: DeedId[] }
  | { type: "swap"; a: number; b: number }
  | { type: "raid"; seat: number; target: number; purchases: { company: CompanyId; shares: number; price: number }[] }
  | { type: "keeperUsed"; seat: number; card: CardId }
  | { type: "bankrupt"; seat: number }
  | { type: "declare"; seat: number; worth: number }
  | { type: "pill"; seat: number; declarer: number; amount: number; declarerWorth: number }
  | { type: "pillPass"; seat: number }
  | { type: "declareFailed"; seat: number; worth: number }
  | { type: "gameOver"; winner: number; reason: EndReason; worths: number[] };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}

/** Public player record plus derived numbers. */
export interface SeatView extends PlayerState {
  seat: number;
  worth: number;
  stockValue: number;
}

/** What one seat (or a spectator, viewer null) may see. Everything is public except the deck order and RNG. */
export interface PlayerView {
  viewer: number | null;
  numPlayers: number;
  target: number;
  maxTurns: number;
  phase: Phase;
  turn: number;
  turnCount: number;
  needle: number;
  prices: Record<CompanyId, number>;
  supplyLeft: Record<CompanyId, number>;
  storiesLeft: number;
  players: SeatView[];
  deeds: Record<DeedId, DeedState>;
  trophyPool: TrophyId[];
  jar: number;
  deckCount: number;
  lastRoll: [number, number] | null;
  pending: Pending | null;
  /** Seat that must act now, HOST (-1) while a dare is running, null when the game is over. */
  toAct: number | null;
  queuedDebts: Debt[];
  winner: number | null;
  endReason: EndReason | null;
  version: number;
}
