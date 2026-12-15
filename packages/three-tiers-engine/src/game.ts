// Three Tiers turn engine: createGame / applyAction. Pure: applyAction clones its input and returns a
// new state plus the events that explain the change. The engine never reads the clock: every
// action takes the caller's `now` (ms) so trade offers can be timed deterministically.
//
// Turn: (manage: build / sell / mortgage / trade, before the first roll) -> roll -> move and resolve
// the space -> doubles roll again, otherwise the next player. Every payment that cannot be made from
// cash becomes a `raise` decision (sell buildings, mortgage, trade) or bankruptcy.

import type {
  Action, ApplyResult, BuildLevel, DealInput, DebtReason, DiceKind, GameConfig, GameEvent, GameState, Level, MoneyReason, Payee, Pending, PickWhy, PlayerState,
  Target,
} from "./types";
import { HOST } from "./types";
import { clone } from "./clone";
import { makeRng, shuffle } from "./rng";
import {
  BOARDS, CORNERS, DEEDS, DEED_SPACE, LOTTERY_SEED, PAY_DAY, SHOPPING_COST, STOCK_CARDS, TRACK_LENGTH, TRAVEL_CARDS, VARIANTS, VARIANT_RULES, deedIndex,
  type StockEffect, type Variant,
} from "./data";
import { DEALS_PER_TURN, DEAL_MS, DEFAULT_ROUNDS, LINE_MISSES, LOG_SIZE, MAX_PLAYERS, MAX_TURNS, MIN_PLAYERS, ROUND_OPTIONS } from "./constants";
import {
  aliveSeats, buildPlan, buildingSellValue, deedAt, deedInPlay, groupCount, groupDeeds, levelsInPlay, liquidation, ownedBy, pieces, rentValue, sellStep, unmortgageCost,
  utilityMult, worth, type Table,
} from "./rules";

export class RuleError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function isInt(x: unknown): x is number {
  return typeof x === "number" && Number.isInteger(x);
}
function fail(code: string, msg: string): never {
  throw new RuleError(code, msg);
}

// ---------------------------------------------------------------- setup

export const isRoundOption = (v: unknown): v is number => (ROUND_OPTIONS as readonly unknown[]).includes(v);
export const isVariant = (v: unknown): v is Variant => typeof v === "string" && (VARIANTS as readonly string[]).includes(v);

export function createGame(config: GameConfig): ApplyResult {
  const n = config.numPlayers;
  if (!isInt(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) fail("bad_config", `${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  if (!isInt(config.seed)) fail("bad_config", "seed must be an integer");
  const variant = config.variant ?? "deluxe";
  if (!isVariant(variant)) fail("bad_config", "unknown variant");
  const rounds = config.rounds ?? DEFAULT_ROUNDS;
  if (!isInt(rounds) || rounds < 0 || rounds > 500) fail("bad_config", "rounds must be 0..500");
  const V = VARIANT_RULES[variant];
  const rng = makeRng(config.seed);
  // Travel cards: none in the short game; a card goes when every destination is on a missing level.
  const travelIds = V.levels === 1 ? [] : TRAVEL_CARDS.filter((c) => c.targets.some((t) => t.level <= V.levels)).map((c) => c.id);
  // The Atlantic City card has no place in the short game.
  const stockIds = STOCK_CARDS.filter((c) => !(c.effect.kind === "atlantic" && V.levels < 2)).map((c) => c.id);
  const players: PlayerState[] = Array.from({ length: n }, () => ({ cash: V.startCash, level: 1 as Level, idx: 0, alive: true, line: null }));
  const first = Math.floor(rng.next() * n);
  const state: GameState = {
    config: { numPlayers: n, seed: config.seed, variant, rounds, maxTurns: config.maxTurns ?? MAX_TURNS },
    phase: "play",
    players,
    props: DEEDS.map(() => ({ owner: null, b: 0 as BuildLevel, mortgaged: false })),
    supply: { gas: V.gas, mall: V.mall, sky: V.sky },
    lottery: LOTTERY_SEED,
    travelDeck: shuffle(travelIds, rng.next),
    travelDiscard: [],
    stockDeck: shuffle(stockIds, rng.next),
    stockDiscard: [],
    turn: first,
    firstSeat: first,
    turnCount: 1,
    round: 1,
    again: false,
    turnRolled: false,
    deals: 0,
    lastRoll: null,
    pending: { kind: "roll", seat: first },
    nextId: 1,
    ledger: { out: 0, in: 0 },
    log: [],
    winners: null,
    scores: null,
    endReason: null,
    rngState: rng.state,
    version: 0,
  };
  const events: GameEvent[] = [
    { type: "gameStart", first, variant, rounds },
    { type: "turnStart", seat: first, turnCount: 1, round: 1 },
  ];
  state.log = events.slice();
  return { state, events };
}

// ---------------------------------------------------------------- queries (GameState or PlayerView)

interface ActTable {
  pending: Pending | null;
  phase: "play" | "gameOver";
}

/** Seats that may act now. A trade offer: the seat it is for. */
export function toAct(t: ActTable): number[] {
  if (t.phase !== "play" || !t.pending) return [];
  const p = t.pending;
  if (p.kind === "deal") return [p.deal.to];
  return [p.seat];
}

/** The clock of a timed decision (a trade offer), or null. */
export function timedEndsAt(p: Pending | null): number | null {
  return p && p.kind === "deal" ? p.deal.endsAt : null;
}

/** Final score at a time-limit finish: net worth (bankrupt players score 0). */
export function scoreOf(s: GameState, seat: number): number {
  return worth(s, seat);
}

/** The player may build / sell / mortgage / trade now (start of their turn, before the first roll). */
export function canManage(t: { pending: Pending | null; turnRolled: boolean; phase: "play" | "gameOver" }, seat: number): boolean {
  return t.phase === "play" && !t.turnRolled && !!t.pending && t.pending.kind === "roll" && t.pending.seat === seat;
}

// ---------------------------------------------------------------- context helpers

interface Ctx {
  s: GameState;
  ev: GameEvent[];
  now: number;
}

function rand(c: Ctx): number {
  const r = makeRng(c.s.rngState);
  const v = r.next();
  c.s.rngState = r.state;
  return v;
}
function die(c: Ctx): number {
  return 1 + Math.floor(rand(c) * 6);
}
function rollDice(c: Ctx, seat: number, kind: DiceKind): { dice: [number, number]; total: number; doubles: boolean } {
  const dice: [number, number] = [die(c), die(c)];
  const r = { dice, total: dice[0] + dice[1], doubles: dice[0] === dice[1] };
  emit(c, { type: "dice", seat, dice, total: r.total, doubles: r.doubles, kind });
  return r;
}
function emit(c: Ctx, e: GameEvent): void {
  c.ev.push(e);
}

/** The bank pays a player. */
function fromBank(c: Ctx, seat: number, amount: number, reason: MoneyReason, deed?: number): void {
  if (amount <= 0) return;
  c.s.players[seat].cash += amount;
  c.s.ledger.out += amount;
  emit(c, deed === undefined ? { type: "money", from: null, to: seat, amount, reason } : { type: "money", from: null, to: seat, amount, reason, deed });
}

/** A player pays (the bank when `to` is null; the lottery fund when `lottery`). The caller has checked the cash. */
function payTo(c: Ctx, seat: number, to: number | null, amount: number, reason: MoneyReason, deed?: number, lottery = false): void {
  if (amount <= 0) return;
  const s = c.s;
  s.players[seat].cash -= amount;
  if (to === null) {
    s.ledger.in += amount;
    if (lottery) s.lottery += amount;
  } else s.players[to].cash += amount;
  const e: Extract<GameEvent, { type: "money" }> = { type: "money", from: seat, to, amount, reason };
  if (deed !== undefined) e.deed = deed;
  if (lottery) e.lottery = true;
  emit(c, e);
}

const reasonOf: Record<DebtReason, MoneyReason> = { rent: "rent", card: "card", gamble: "gamble", spree: "spree" };

// ---------------------------------------------------------------- turn flow

function newTurnState(s: GameState): void {
  s.again = false;
  s.turnRolled = false;
  s.deals = 0;
  s.lastRoll = null;
}

/** After a space is fully resolved: roll again on doubles, otherwise the next player. */
function afterResolve(c: Ctx): void {
  const s = c.s;
  if (s.phase !== "play") return;
  const p = s.players[s.turn];
  if (s.again && p.alive && p.line === null) {
    s.again = false;
    s.pending = { kind: "roll", seat: s.turn };
    return;
  }
  endTurn(c);
}

function endTurn(c: Ctx): void {
  const s = c.s;
  if (s.phase !== "play") return;
  const cur = s.turn;
  const n = s.config.numPlayers;
  let next = cur;
  let wrapped = false;
  for (let i = 1; i <= n; i++) {
    const seat = (cur + i) % n;
    if (seat === s.firstSeat) wrapped = true;
    if (s.players[seat].alive) { next = seat; break; }
  }
  if (wrapped) s.round++;
  if (s.config.rounds > 0 && s.round > s.config.rounds) { s.round = s.config.rounds; return endGame(c, "roundLimit"); }
  if (s.turnCount >= s.config.maxTurns) return endGame(c, "turnLimit");
  s.turn = next;
  s.turnCount++;
  newTurnState(s);
  emit(c, { type: "turnStart", seat: next, turnCount: s.turnCount, round: s.round });
  s.pending = { kind: "roll", seat: next };
}

function endGame(c: Ctx, reason: "lastStanding" | "roundLimit" | "turnLimit"): void {
  const s = c.s;
  s.phase = "gameOver";
  s.pending = null;
  const scores = s.players.map((_, i) => scoreOf(s, i));
  let winners: number[];
  if (reason === "lastStanding") winners = aliveSeats(s);
  else {
    const best = Math.max(...scores);
    winners = scores.map((v, i) => (v === best && s.players[i].alive ? i : -1)).filter((i) => i >= 0);
  }
  s.scores = scores;
  s.winners = winners;
  s.endReason = reason;
  emit(c, { type: "gameOver", reason, winners: winners.slice(), scores: scores.slice(), cash: s.players.map((p) => p.cash) });
}

// ---------------------------------------------------------------- debts and bankruptcy

/** Charge `seat` (the player on turn) the payees; raise funds or go bankrupt if short. Then the turn goes on. */
function charge(c: Ctx, seat: number, payees: Payee[], reason: DebtReason, deed?: number): void {
  const s = c.s;
  const p = s.players[seat];
  const total = payees.reduce((a, x) => a + x.amount, 0);
  if (total <= 0) return afterResolve(c);
  if (p.cash >= total) {
    for (const x of payees) payTo(c, seat, x.seat, x.amount, reasonOf[reason], deed, !!x.lottery);
    return afterResolve(c);
  }
  if (liquidation(s, seat) >= total) {
    emit(c, { type: "debt", seat, owed: total, reason });
    s.pending = { kind: "raise", seat, owed: total, payees, reason };
    return;
  }
  const creditors = payees.filter((x) => x.seat !== null);
  bankrupt(c, seat, payees.length === 1 && creditors.length === 1 ? creditors[0].seat : null);
}

/** After a sale, a mortgage or a trade while owing money: pay if possible, go bankrupt if hopeless, else keep raising. */
function settleDebt(c: Ctx, pend: Extract<Pending, { kind: "raise" }>): void {
  const s = c.s;
  const p = s.players[pend.seat];
  if (p.cash >= pend.owed) {
    for (const x of pend.payees) payTo(c, pend.seat, x.seat, x.amount, reasonOf[pend.reason], undefined, !!x.lottery);
    s.pending = null;
    return afterResolve(c);
  }
  if (liquidation(s, pend.seat) < pend.owed) {
    const creditors = pend.payees.filter((x) => x.seat !== null);
    return bankrupt(c, pend.seat, pend.payees.length === 1 && creditors.length === 1 ? creditors[0].seat : null);
  }
  s.pending = pend;
}

function bankrupt(c: Ctx, seat: number, to: number | null): void {
  const s = c.s;
  const p = s.players[seat];
  emit(c, { type: "bankrupt", seat, to });
  if (to !== null && s.players[to].alive) {
    payTo(c, seat, to, p.cash, "bankrupt");
    s.props.forEach((x) => { if (x.owner === seat) x.owner = to; });
  } else {
    payTo(c, seat, null, p.cash, "bankrupt");
    s.props.forEach((x, i) => {
      if (x.owner !== seat) return;
      const pc = pieces(x.b);
      s.supply.gas += pc.gas;
      s.supply.mall += pc.mall;
      s.supply.sky += pc.sky;
      s.props[i] = { owner: null, b: 0, mortgaged: false };
    });
  }
  p.alive = false;
  p.line = null;
  p.cash = 0;
  s.pending = null;
  if (aliveSeats(s).length <= 1) return endGame(c, "lastStanding");
  if (seat === s.turn) {
    s.again = false;
    endTurn(c);
  }
}

// ---------------------------------------------------------------- movement

function payDay(c: Ctx, seat: number): void {
  const lv = c.s.players[seat].level;
  const amount = PAY_DAY[lv];
  emit(c, { type: "payday", seat, level: lv, amount });
  fromBank(c, seat, amount, "payday");
}

/** Walk `steps` spaces clockwise on the current level; every Pay Day corner reached (passed or landed on) pays. */
function walk(c: Ctx, seat: number, steps: number): void {
  const p = c.s.players[seat];
  const len = TRACK_LENGTH[p.level];
  const path: number[] = [];
  const from = p.idx;
  for (let i = 0; i < steps; i++) {
    p.idx = (p.idx + 1) % len;
    path.push(p.idx);
    if (p.idx === 0) payDay(c, seat);
  }
  emit(c, { type: "move", seat, level: p.level, from, to: p.idx, path, kind: "walk" });
}

/** Teleport (Travel and Stock Market cards, the elevator): no Pay Day, whatever is passed. */
function jump(c: Ctx, seat: number, level: Level, idx: number, kind: "card" | "elevator" | "line"): void {
  const p = c.s.players[seat];
  const from = p.idx;
  const fromLevel = p.level;
  if (fromLevel !== level) emit(c, { type: "level", seat, from: fromLevel, to: level, how: kind === "elevator" ? "elevator" : kind === "line" ? "line" : "card" });
  p.level = level;
  p.idx = idx;
  emit(c, { type: "move", seat, level, from: fromLevel === level ? from : idx, to: idx, path: [idx], kind });
}

function sendToLine(c: Ctx, seat: number, reason: "space" | "elevator"): void {
  const s = c.s;
  jump(c, seat, 1, CORNERS[1].rentcar, "line");
  s.players[seat].line = 0;
  s.again = false;
  emit(c, { type: "line", seat, reason });
  afterResolve(c);
}

function roll(c: Ctx, seat: number): void {
  const s = c.s;
  const p = s.players[seat];
  s.turnRolled = true;
  const r = rollDice(c, seat, p.line !== null ? "line" : "move");
  s.lastRoll = r.dice;
  s.pending = null;
  if (p.line !== null) {
    if (r.doubles) {
      p.line = null;
      emit(c, { type: "lineOut", seat, how: "doubles" });
      s.again = true;
    } else if (p.line < LINE_MISSES) {
      p.line++;
      emit(c, { type: "lineStay", seat, missed: p.line });
      s.again = false;
      return afterResolve(c);
    } else {
      p.line = null;
      emit(c, { type: "lineOut", seat, how: "served" });
      s.again = false;
    }
  } else s.again = r.doubles;
  walk(c, seat, r.total);
  resolveSpace(c, seat, false);
}

// ---------------------------------------------------------------- spaces

function resolveSpace(c: Ctx, seat: number, half: boolean): void {
  const s = c.s;
  const p = s.players[seat];
  emit(c, { type: "landed", seat, level: p.level, idx: p.idx });
  const sp = BOARDS[p.level][p.idx];
  switch (sp.kind) {
    case "payday":
      return afterResolve(c);
    case "deed":
      return landDeed(c, seat, sp.deed, half);
    case "stock":
      return drawStock(c, seat);
    case "travel":
      if (VARIANT_RULES[s.config.variant].levels === 1) { s.again = true; return afterResolve(c); } // short game: roll again
      return drawTravel(c, seat);
    case "shopping":
      return charge(c, seat, [{ seat: null, amount: SHOPPING_COST, lottery: true }], "spree");
    case "lotto": {
      const amount = s.lottery;
      s.lottery = LOTTERY_SEED;
      if (amount > 0) {
        emit(c, { type: "lottery", seat, amount });
        fromBank(c, seat, amount, "lottery");
      }
      return afterResolve(c);
    }
    case "rentcar":
      if (p.level === 1) return afterResolve(c); // just passing through
      return sendToLine(c, seat, "space");
    case "elevator": {
      if (VARIANT_RULES[s.config.variant].levels === 1) return sendToLine(c, seat, "elevator");
      const options = levelsInPlay(s).filter((l) => l !== p.level);
      if (options.length === 1) return rideElevator(c, seat, options[0]);
      s.pending = { kind: "elevator", seat, options };
      return;
    }
    case "atlantic":
    case "vegas":
      s.pending = { kind: "gamble", seat, at: sp.kind, rolls: 0, net: 0 };
      return;
  }
}

function rideElevator(c: Ctx, seat: number, level: Level): void {
  jump(c, seat, level, CORNERS[level].elevator, "elevator");
  emit(c, { type: "landed", seat, level, idx: CORNERS[level].elevator });
  c.s.pending = null;
  afterResolve(c);
}

function landDeed(c: Ctx, seat: number, d: number, half: boolean): void {
  const s = c.s;
  const D = DEEDS[d];
  const pr = s.props[d];
  if (pr.owner === null) {
    const price = half ? Math.ceil(D.price / 2) : D.price;
    if (s.players[seat].cash < price) {
      emit(c, { type: "nothing", seat, reason: "cannotAfford" });
      return afterResolve(c);
    }
    s.pending = { kind: "buy", seat, deed: d, price, half };
    return;
  }
  if (pr.owner === seat || pr.mortgaged) return afterResolve(c);
  if (D.kind === "utility") {
    const r = rollDice(c, seat, "utility");
    const amount = utilityMult(s, d) * r.total;
    return charge(c, seat, [{ seat: pr.owner, amount }], "rent", d);
  }
  return charge(c, seat, [{ seat: pr.owner, amount: rentValue(s, d) }], "rent", d);
}

function buy(c: Ctx, seat: number, pend: Extract<Pending, { kind: "buy" }>): void {
  const s = c.s;
  payTo(c, seat, null, pend.price, "buy", pend.deed);
  s.props[pend.deed].owner = seat;
  emit(c, { type: "bought", seat, deed: pend.deed, price: pend.price, half: pend.half });
  s.pending = null;
  afterResolve(c);
}

// ---------------------------------------------------------------- cards

function draw(c: Ctx, deck: "travel" | "stock"): number | null {
  const s = c.s;
  const dk = deck === "travel" ? "travelDeck" : "stockDeck";
  const dc = deck === "travel" ? "travelDiscard" : "stockDiscard";
  if (s[dk].length === 0) {
    s[dk] = shuffle(s[dc], makeRngNext(c));
    s[dc] = [];
  }
  const id = s[dk].shift();
  if (id === undefined) return null;
  s[dc].push(id);
  return id;
}
function makeRngNext(c: Ctx): () => number {
  return () => rand(c);
}

function drawTravel(c: Ctx, seat: number): void {
  const s = c.s;
  const id = draw(c, "travel");
  if (id === null) { emit(c, { type: "nothing", seat, reason: "noCard" }); return afterResolve(c); }
  emit(c, { type: "card", seat, deck: "travel", card: id });
  const levels = VARIANT_RULES[s.config.variant].levels;
  const targets = TRAVEL_CARDS[id].targets.filter((t) => t.level <= levels);
  offerTargets(c, seat, targets, "travel", false);
}

/** Go to the only target, or let the player pick one. */
function offerTargets(c: Ctx, seat: number, targets: Target[], why: PickWhy, half: boolean): void {
  const s = c.s;
  if (targets.length === 0) { emit(c, { type: "nothing", seat, reason: "noTargets" }); return afterResolve(c); }
  if (targets.length === 1) return goTo(c, seat, targets[0], half);
  s.pending = { kind: "pick", seat, options: targets, why };
}

function goTo(c: Ctx, seat: number, t: Target, half: boolean): void {
  jump(c, seat, t.level, t.idx, "card");
  c.s.pending = null;
  resolveSpace(c, seat, half);
}

function ownedCount(s: GameState, seat: number, pred: (i: number) => boolean): number {
  return ownedBy(s, seat).filter(pred).length;
}

function drawStock(c: Ctx, seat: number): void {
  const s = c.s;
  const id = draw(c, "stock");
  if (id === null) { emit(c, { type: "nothing", seat, reason: "noCard" }); return afterResolve(c); }
  emit(c, { type: "card", seat, deck: "stock", card: id });
  const e: StockEffect = STOCK_CARDS[id].effect;
  switch (e.kind) {
    case "gamble": {
      let net = 0;
      for (let i = 0; i < e.rolls; i++) {
        const r = rollDice(c, seat, "card");
        net += r.total % 2 === 0 ? e.mult * r.total : -e.mult * r.total;
      }
      return settleNet(c, seat, net, "card");
    }
    case "rollGain": {
      const r = rollDice(c, seat, "card");
      fromBank(c, seat, e.mult * r.total, "card");
      return afterResolve(c);
    }
    case "rollLoss": {
      const r = rollDice(c, seat, "card");
      return charge(c, seat, [{ seat: null, amount: e.mult * r.total, lottery: true }], "card");
    }
    case "level1Half": {
      const targets = DEEDS.map((D, i) => (D.level === 1 ? { level: 1 as Level, idx: DEED_SPACE[i].idx } : null)).filter((x): x is Target => x !== null);
      return offerTargets(c, seat, targets, "level1Half", true);
    }
    case "transportHalf": {
      const targets = DEEDS.map((D, i) => (D.kind === "transport" && deedInPlay(s, i) ? { level: D.level, idx: DEED_SPACE[i].idx } : null)).filter((x): x is Target => x !== null);
      return offerTargets(c, seat, targets, "transportHalf", true);
    }
    case "atlantic":
      return goTo(c, seat, { level: 2, idx: CORNERS[2].gamble }, false);
    case "foreclose": {
      const options = s.props.map((x, i) => (x.owner !== null && x.owner !== seat && x.mortgaged && DEEDS[i].mortgage <= s.players[seat].cash ? i : -1)).filter((i) => i >= 0);
      if (options.length === 0) { emit(c, { type: "nothing", seat, reason: "noTargets" }); return afterResolve(c); }
      s.pending = { kind: "foreclose", seat, options };
      return;
    }
    case "gain":
      fromBank(c, seat, e.amount, "card");
      return afterResolve(c);
    case "gainUtilities":
      fromBank(c, seat, e.amount * ownedCount(s, seat, (i) => DEEDS[i].kind === "utility"), "card");
      return afterResolve(c);
    case "collectEach": {
      for (const o of aliveSeats(s)) {
        if (o === seat) continue;
        payTo(c, o, seat, Math.min(e.amount, s.players[o].cash), "card");
      }
      return afterResolve(c);
    }
    case "loss":
      return charge(c, seat, [{ seat: null, amount: e.amount, lottery: true }], "card");
    case "lossTransport": {
      const per: Record<string, number> = { trucking: e.trucking, shipping: e.shipping, airlines: e.airlines };
      const amount = ownedBy(s, seat).reduce((a, i) => a + (DEEDS[i].kind === "transport" ? per[DEEDS[i].group] : 0), 0);
      if (amount === 0) emit(c, { type: "nothing", seat, reason: "noTargets" });
      return charge(c, seat, [{ seat: null, amount, lottery: true }], "card");
    }
  }
}

/** Settle a gambling / card roll result: the bank pays a win; a loss goes to the lottery (cards) or the bank (casinos). */
function settleNet(c: Ctx, seat: number, net: number, kind: "card" | "casino"): void {
  if (net > 0) {
    fromBank(c, seat, net, kind === "card" ? "card" : "gamble");
    return afterResolve(c);
  }
  if (net === 0) return afterResolve(c);
  if (kind === "card") return charge(c, seat, [{ seat: null, amount: -net, lottery: true }], "card");
  return charge(c, seat, [{ seat: null, amount: -net }], "gamble");
}

function gambleStep(c: Ctx, seat: number, pend: Extract<Pending, { kind: "gamble" }>, mult: number): void {
  const r = rollDice(c, seat, "gamble");
  const win = r.total % 2 === 0;
  const amount = mult * r.total;
  pend.net += win ? amount : -amount;
  pend.rolls++;
  emit(c, { type: "gamble", seat, at: pend.at, mult, dice: r.dice, total: r.total, win, amount, net: pend.net });
  if (pend.rolls >= 3) finishGamble(c, seat, pend);
}

function finishGamble(c: Ctx, seat: number, pend: Extract<Pending, { kind: "gamble" }>): void {
  emit(c, { type: "gambleEnd", seat, net: pend.net });
  c.s.pending = null;
  settleNet(c, seat, pend.net, "casino");
}

// ---------------------------------------------------------------- trades

function validOffer(s: GameState, seat: number, o: unknown): o is { deeds: number[]; cash: number } {
  if (!o || typeof o !== "object") return false;
  const x = o as { deeds?: unknown; cash?: unknown };
  if (!Array.isArray(x.deeds) || x.deeds.length > DEEDS.length || !isInt(x.cash) || x.cash < 0 || x.cash > s.players[seat].cash) return false;
  const seen = new Set<number>();
  for (const d of x.deeds) {
    if (!isInt(d) || d < 0 || d >= DEEDS.length || seen.has(d) || s.props[d].owner !== seat) return false;
    seen.add(d);
  }
  return true;
}

function propose(c: Ctx, seat: number, input: DealInput): void {
  const s = c.s;
  if (!input || typeof input !== "object") fail("bad_deal", "malformed trade");
  const to = input.to;
  if (!isInt(to) || to < 0 || to >= s.config.numPlayers || to === seat || !s.players[to].alive) fail("bad_deal", "pick another player still in the game");
  if (s.deals >= DEALS_PER_TURN) fail("too_many_deals", `at most ${DEALS_PER_TURN} offers per turn`);
  if (!validOffer(s, seat, input.give)) fail("bad_deal", "you can only offer your own properties and cash you have");
  if (!validOffer(s, to, input.get)) fail("bad_deal", "you can only ask for their properties and cash they have");
  if (input.give.deeds.length + input.get.deeds.length === 0) fail("bad_deal", "a trade must include at least one property");
  s.deals++;
  const deal = {
    id: s.nextId++,
    from: seat,
    to,
    give: { deeds: input.give.deeds.slice().sort((a, b) => a - b), cash: input.give.cash },
    get: { deeds: input.get.deeds.slice().sort((a, b) => a - b), cash: input.get.cash },
    openedAt: c.now,
    endsAt: c.now + DEAL_MS,
  };
  emit(c, { type: "dealProposed", deal: clone(deal) });
  s.pending = { kind: "deal", deal, back: s.pending! };
}

function closeDeal(c: Ctx, result: "accepted" | "rejected" | "cancelled" | "expired"): void {
  const s = c.s;
  const pend = s.pending as Extract<Pending, { kind: "deal" }>;
  const d = pend.deal;
  if (result === "accepted") {
    if (!validOffer(s, d.from, d.give) || !validOffer(s, d.to, d.get)) fail("deal_stale", "the trade no longer matches what they own");
    for (const x of d.give.deeds) s.props[x].owner = d.to;
    for (const x of d.get.deeds) s.props[x].owner = d.from;
    if (d.give.cash) payTo(c, d.from, d.to, d.give.cash, "deal");
    if (d.get.cash) payTo(c, d.to, d.from, d.get.cash, "deal");
  }
  emit(c, { type: "dealEnd", dealId: d.id, from: d.from, to: d.to, result });
  const back = pend.back;
  if (back.kind === "raise") return settleDebt(c, back);
  s.pending = back;
}

// ---------------------------------------------------------------- managing property

function deed(x: unknown): number {
  if (!isInt(x) || x < 0 || x >= DEEDS.length) fail("bad_deed", "unknown property");
  return x;
}

function own(s: GameState, seat: number, d: number): void {
  if (s.props[d].owner !== seat) fail("not_owner", "you do not own that property");
}

function doBuild(c: Ctx, seat: number, d: number, to: number): void {
  const s = c.s;
  own(s, seat, d);
  const plan = buildPlan(s, seat, d, to);
  if (!plan.ok) fail(plan.code, plan.message);
  if (s.players[seat].cash < plan.cost) fail("cash", "not enough cash");
  const from = s.props[d].b;
  payTo(c, seat, null, plan.cost, "build", d);
  s.supply.gas -= plan.take.gas;
  s.supply.mall -= plan.take.mall;
  s.supply.sky -= plan.take.sky;
  s.props[d].b = to as BuildLevel;
  emit(c, { type: "built", seat, deed: d, from, to: to as BuildLevel, cost: plan.cost });
}

function doSell(c: Ctx, seat: number, d: number): void {
  const s = c.s;
  own(s, seat, d);
  const step = sellStep(d, s.props[d].b);
  if (!step) fail("nothing_to_sell", "no buildings there");
  const from = s.props[d].b;
  s.supply[step.piece] += 1;
  s.props[d].b = step.to;
  fromBank(c, seat, step.refund, "sell", d);
  emit(c, { type: "sold", seat, deed: d, from, to: step.to, refund: step.refund });
}

function doMortgage(c: Ctx, seat: number, d: number): void {
  const s = c.s;
  own(s, seat, d);
  const p = s.props[d];
  if (p.mortgaged) fail("mortgaged", "already mortgaged");
  if (p.b > 0) fail("has_buildings", "sell the buildings back first");
  p.mortgaged = true;
  fromBank(c, seat, DEEDS[d].mortgage, "mortgage", d);
  emit(c, { type: "mortgage", seat, deed: d, amount: DEEDS[d].mortgage, undo: false });
}

function doUnmortgage(c: Ctx, seat: number, d: number): void {
  const s = c.s;
  own(s, seat, d);
  const p = s.props[d];
  if (!p.mortgaged) fail("not_mortgaged", "not mortgaged");
  const cost = unmortgageCost(d);
  if (s.players[seat].cash < cost) fail("cash", `lifting the mortgage costs $${cost}`);
  payTo(c, seat, null, cost, "unmortgage", d);
  p.mortgaged = false;
  emit(c, { type: "mortgage", seat, deed: d, amount: cost, undo: true });
}

/** Actions allowed at the start of a turn, before the first roll. Returns true when handled. */
function manage(c: Ctx, seat: number, a: Action): boolean {
  switch (a.type) {
    case "build": doBuild(c, seat, deed(a.deed), a.to); return true;
    case "sell": doSell(c, seat, deed(a.deed)); return true;
    case "mortgage": doMortgage(c, seat, deed(a.deed)); return true;
    case "unmortgage": doUnmortgage(c, seat, deed(a.deed)); return true;
    case "propose": propose(c, seat, a.deal); return true;
    default: return false;
  }
}

// ---------------------------------------------------------------- actions

function handle(c: Ctx, seat: number, a: Action): void {
  const s = c.s;
  const pend = s.pending!;
  if (pend.kind === "deal") {
    const d = pend.deal;
    if (a.type === "timeUp") {
      if (seat !== HOST) fail("host_only", "only the host closes offers");
      if (c.now < d.endsAt) fail("too_early", "the offer is still open");
      return closeDeal(c, "expired");
    }
    if (a.type === "cancel" && seat === d.from) return closeDeal(c, "cancelled");
    if (seat !== d.to) fail("not_your_turn", "the offer is not for you");
    if (c.now >= d.endsAt) fail("deal_over", "the offer has lapsed");
    if (a.type === "accept") return closeDeal(c, "accepted");
    if (a.type === "reject") return closeDeal(c, "rejected");
    return fail("bad_action", "accept or reject");
  }
  if (a.type === "timeUp") fail("bad_action", "nothing is timed right now");
  if (seat !== pend.seat) fail("not_your_turn", "it is not your decision");
  switch (pend.kind) {
    case "roll":
      if (a.type === "roll") return roll(c, seat);
      if (!s.turnRolled && manage(c, seat, a)) return;
      if (s.turnRolled && (a.type === "build" || a.type === "sell" || a.type === "mortgage" || a.type === "unmortgage" || a.type === "propose")) {
        fail("too_late", "build, trade and mortgage only at the start of your turn, before rolling");
      }
      break;
    case "buy":
      if (a.type === "buy") return buy(c, seat, pend);
      if (a.type === "decline") {
        emit(c, { type: "declined", seat, deed: pend.deed });
        s.pending = null;
        return afterResolve(c);
      }
      break;
    case "elevator":
      if (a.type === "elevator") {
        if (!pend.options.includes(a.level)) fail("bad_level", "you cannot ride there");
        return rideElevator(c, seat, a.level);
      }
      break;
    case "pick":
      if (a.type === "go") {
        if (!isInt(a.pick) || a.pick < 0 || a.pick >= pend.options.length) fail("bad_pick", "choose one of the listed destinations");
        return goTo(c, seat, pend.options[a.pick], pend.why !== "travel");
      }
      break;
    case "gamble":
      if (a.type === "gamble") {
        if (a.mult !== 10 && a.mult !== 100) fail("bad_stake", "wager 10 or 100 times the dice");
        return gambleStep(c, seat, pend, a.mult);
      }
      if (a.type === "stop") {
        if (pend.rolls < 1) fail("must_gamble", "you must gamble at least once");
        return finishGamble(c, seat, pend);
      }
      break;
    case "foreclose":
      if (a.type === "foreclose") {
        const d = deed(a.deed);
        if (!pend.options.includes(d)) fail("bad_deed", "you cannot claim that property");
        const from = s.props[d].owner!;
        payTo(c, seat, null, DEEDS[d].mortgage, "foreclose", d);
        s.props[d].owner = seat;
        s.props[d].mortgaged = false;
        emit(c, { type: "foreclosed", seat, deed: d, from, amount: DEEDS[d].mortgage });
        s.pending = null;
        return afterResolve(c);
      }
      if (a.type === "skip") {
        s.pending = null;
        return afterResolve(c);
      }
      break;
    case "raise":
      if (a.type === "sell") { doSell(c, seat, deed(a.deed)); return settleDebt(c, pend); }
      if (a.type === "mortgage") { doMortgage(c, seat, deed(a.deed)); return settleDebt(c, pend); }
      if (a.type === "propose") return propose(c, seat, a.deal);
      break;
  }
  fail("bad_action", `action ${String((a as { type?: unknown }).type)} is not allowed now (${pend.kind})`);
}

/**
 * Apply one action. `seat` is the acting seat (HOST for timeUp). `now` is the caller's clock in ms;
 * it times trade offers and is required for every action. Throws RuleError when the action is
 * illegal; the input state is never modified.
 */
export function applyAction(state: GameState, seat: number, action: Action, now: number): ApplyResult {
  if (state.phase === "gameOver") fail("game_over", "the game is over");
  if (!state.pending) fail("no_pending", "nothing to do");
  if (!action || typeof action !== "object" || typeof (action as { type?: unknown }).type !== "string") fail("bad_action", "malformed action");
  if (typeof now !== "number" || !Number.isFinite(now)) fail("bad_time", "now must be a number");
  if (seat !== HOST && (!isInt(seat) || seat < 0 || seat >= state.config.numPlayers)) fail("bad_seat", "unknown seat");
  const c: Ctx = { s: { ...clone({ ...state, log: [] }), log: state.log }, ev: [], now };
  handle(c, seat, action);
  c.s.version = state.version + 1;
  c.s.log = c.s.log.concat(c.ev).slice(-LOG_SIZE);
  return { state: c.s, events: c.ev };
}

export function isLegal(state: GameState, seat: number, action: Action, now: number): boolean {
  try {
    applyAction(state, seat, action, now);
    return true;
  } catch (e) {
    if (e instanceof RuleError) return false;
    throw e;
  }
}

/**
 * The action the controller applies when a seat times out (HOST when a trade offer's clock ran out):
 * roll; leave a property with the bank; ride to the first level; take the first destination; gamble
 * once at 10x and stop; skip; sell then mortgage the cheapest holdings while in debt; reject an offer.
 * null when that seat has nothing to do.
 */
export function defaultAction(state: GameState, seat: number): Action | null {
  const p = state.pending;
  if (state.phase !== "play" || !p) return null;
  if (p.kind === "deal") {
    if (seat === HOST) return { type: "timeUp" };
    return seat === p.deal.to ? { type: "reject" } : null;
  }
  if (seat !== p.seat) return null;
  switch (p.kind) {
    case "roll": return { type: "roll" };
    case "buy": return { type: "decline" };
    case "elevator": return { type: "elevator", level: p.options[0] };
    case "pick": return { type: "go", pick: 0 };
    case "gamble": return p.rolls >= 1 ? { type: "stop" } : { type: "gamble", mult: 10 };
    case "foreclose": return { type: "skip" };
    case "raise": {
      const mine = ownedBy(state, seat);
      const built = mine.filter((d) => state.props[d].b > 0).sort((a, b) => buildingSellValue(a, state.props[a].b) - buildingSellValue(b, state.props[b].b));
      if (built.length) return { type: "sell", deed: built[0] };
      const free = mine.filter((d) => !state.props[d].mortgaged).sort((a, b) => DEEDS[a].mortgage - DEEDS[b].mortgage);
      return free.length ? { type: "mortgage", deed: free[0] } : null;
    }
  }
}

// Re-exports used by other modules.
export { deedIndex, deedAt, groupCount, groupDeeds };
export type { Table };
