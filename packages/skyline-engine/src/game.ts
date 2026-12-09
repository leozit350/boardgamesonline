// Skyline turn engine: createGame / applyAction. Pure: applyAction clones its input and returns a
// new state plus the events that explain the change. The engine never reads the clock: every
// action takes the caller's `now` (ms) so auctions and deal offers can be timed deterministically.

import type {
  Action, ApplyResult, Auction, Cont, DealInput, DebtReason, GameConfig, GameEvent, GameState, MoneyReason, Payee, Pending, PlayerState,
  SpecialKind,
} from "./types";
import { HOST } from "./types";
import { clone } from "./clone";
import { makeRng, shuffle } from "./rng";
import {
  BUILD_ODDS, DISTRICTS, GO_WAGE, HAZARDS, HAZARD_SIZE, LUCKY_CARDS, SPACES, SUPPLY, type BuildResult, type CardEffect, type HazardKind, type BonusKind,
  type PieceKind,
} from "./data";
import {
  AUCTION_MIN_OPEN, AUCTION_MIN_RAISE, AUCTION_MS, BOARD_SIZE, DEALS_PER_ROLL, DEAL_MS, DEFAULT_ROUNDS, DOUBLES_TO_LOCKUP, HAZARD_REMOVAL_PER_BLOCK,
  LOCKUP_FINE, LOCKUP_SPACE, LOCKUP_TRIES, LOG_SIZE, MAX_BLOCKS, MAX_PLAYERS, MAX_TURNS, MIN_PLAYERS, ROUND_OPTIONS, STADIUM_COST, STARTING_CASH,
  TOWER_COST,
} from "./constants";
import {
  DISTRICT_SPACE, GROUP_DISTRICTS, blocks, blocksLeft, canPlan, cardTargets, fullGroups, hasIndustry, isHazard, legalPlans, mortgageable, ownedBy, ownsGroup, pathFrom, rentValue,
  stadiumIncome, stadiumsOwned, unownedDistricts, worth,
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

type HeldKind = "exit" | "taxi" | "taxDodge";

/** Put a held card of this kind back under the deck. */
function returnCard(s: GameState, kind: HeldKind): void {
  const id = LUCKY_CARDS.findIndex((c, i) => c.effect.kind === kind && !s.deck.includes(i));
  if (id >= 0) s.deck.push(id);
}

// ---------------------------------------------------------------- setup

export function createGame(config: GameConfig): ApplyResult {
  const n = config.numPlayers;
  if (!isInt(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) fail("bad_config", `${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  if (!isInt(config.seed)) fail("bad_config", "seed must be an integer");
  const rounds = config.rounds ?? DEFAULT_ROUNDS;
  if (!isInt(rounds) || rounds < 0 || rounds > 500) fail("bad_config", "rounds must be 0..500");
  const rng = makeRng(config.seed);
  const deck = shuffle(LUCKY_CARDS.map((_, i) => i), rng.next);
  const players: PlayerState[] = Array.from({ length: n }, () => ({ cash: STARTING_CASH, pos: 0, alive: true, inLockup: false, lockupTries: 0, exitCards: 0, taxiCards: 0, taxDodges: 0 }));
  const first = Math.floor(rng.next() * n);
  const state: GameState = {
    config: { numPlayers: n, seed: config.seed, rounds, maxTurns: config.maxTurns ?? MAX_TURNS },
    phase: "play",
    players,
    districts: DISTRICTS.map(() => ({ owner: null, res: 0, ind: 0, hazard: null, bonus: null, railroad: false, stadium: false, skyscraper: false, tower: false, mortgaged: 0 })),
    deck,
    rentPass: null,
    supply: { railroads: SUPPLY.railroads, skyscrapers: SUPPLY.skyscrapers, hazards: { ...SUPPLY.hazards }, bonuses: { ...SUPPLY.bonuses }, stadiums: SUPPLY.stadiums, towers: SUPPLY.towers },
    turn: first,
    firstSeat: first,
    turnCount: 1,
    round: 1,
    doubles: 0,
    again: false,
    lastRoll: null,
    roll: freshRoll(),
    pending: { kind: "roll", seat: first },
    nextId: 1,
    ledger: { bankPaid: 0, bankReceived: 0 },
    log: [],
    winners: null,
    scores: null,
    endReason: null,
    rngState: rng.state,
    version: 0,
  };
  const events: GameEvent[] = [
    { type: "gameStart", first, rounds },
    { type: "turnStart", seat: first, turnCount: 1, round: 1 },
  ];
  state.log = events.slice();
  return { state, events };
}

/** The game lengths offered in room options. */
export const isRoundOption = (v: unknown): v is number => (ROUND_OPTIONS as readonly unknown[]).includes(v);

function freshRoll() {
  return { pressed: false, result: null, blocksLeft: 0, railroadsLeft: 0, deals: 0 };
}

// ---------------------------------------------------------------- queries (GameState or PlayerView)

interface ActTable {
  pending: Pending | null;
  players: { cash: number; alive: boolean }[];
  phase: "play" | "gameOver";
}

/** Smallest legal bid in an auction right now. */
export function minBid(a: Auction): number {
  return a.highBidder === null ? AUCTION_MIN_OPEN : a.highBid + AUCTION_MIN_RAISE;
}

/** Seats that may still bid: eligible, alive, not passed, not the high bidder, cash >= minBid. */
export function auctionActors(t: ActTable): number[] {
  const p = t.pending;
  if (t.phase !== "play" || !p || p.kind !== "auction") return [];
  const a = p.auction;
  const need = minBid(a);
  return a.eligible.filter((s) => t.players[s].alive && !a.passed.includes(s) && s !== a.highBidder && t.players[s].cash >= need);
}

/** Seats that may act now. Auction: the bidders. Deal: the seat the offer is for. */
export function toAct(t: ActTable): number[] {
  if (t.phase !== "play" || !t.pending) return [];
  const p = t.pending;
  if (p.kind === "auction") return auctionActors(t);
  if (p.kind === "deal") return [p.deal.to];
  return [p.seat];
}

/** The clock of a timed decision (auction or deal offer), or null. */
export function timedEndsAt(p: Pending | null): number | null {
  if (!p) return null;
  if (p.kind === "auction") return p.auction.endsAt;
  if (p.kind === "deal") return p.deal.endsAt;
  return null;
}

/** Final score: cash + rent value of every unmortgaged district (bankrupt players score 0). */
export function scoreOf(s: GameState, seat: number): number {
  return worth(s, seat);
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
function emit(c: Ctx, e: GameEvent): void {
  c.ev.push(e);
}

/** Bank pays a player. */
function fromBank(c: Ctx, seat: number, amount: number, reason: MoneyReason, district?: number): void {
  if (amount <= 0) return;
  c.s.players[seat].cash += amount;
  c.s.ledger.bankPaid += amount;
  emit(c, district === undefined ? { type: "money", from: null, to: seat, amount, reason } : { type: "money", from: null, to: seat, amount, reason, district });
}

/** A player pays (the bank when `to` is null). The caller has checked the cash. */
function payTo(c: Ctx, seat: number, to: number | null, amount: number, reason: MoneyReason, district?: number): void {
  if (amount <= 0) return;
  const s = c.s;
  s.players[seat].cash -= amount;
  if (to === null) s.ledger.bankReceived += amount;
  else s.players[to].cash += amount;
  emit(c, district === undefined ? { type: "money", from: seat, to, amount, reason } : { type: "money", from: seat, to, amount, reason, district });
}

function aliveSeats(s: GameState): number[] {
  return s.players.map((p, i) => (p.alive ? i : -1)).filter((i) => i >= 0);
}

// ---------------------------------------------------------------- turn flow

function enterBuild(c: Ctx): void {
  c.s.pending = { kind: "build", seat: c.s.turn };
}

function endTurn(c: Ctx): void {
  const s = c.s;
  if (s.phase !== "play") return;
  const cur = s.turn;
  const p = s.players[cur];
  if (s.again && p.alive && !p.inLockup) {
    s.again = false;
    s.roll = freshRoll();
    s.lastRoll = null;
    s.pending = { kind: "roll", seat: cur };
    return;
  }
  s.again = false;
  s.doubles = 0;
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
  s.lastRoll = null;
  s.roll = freshRoll();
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

function resume(c: Ctx, seat: number, cont: Cont): void {
  switch (cont.k) {
    case "build": return enterBuild(c);
    case "after": return afterDistrict(c, seat, cont.district, cont.jump);
    case "move": {
      moveSteps(c, seat, cont.total, "walk");
      return resolveSpace(c, seat, false);
    }
    case "goto": {
      moveTo(c, seat, cont.space, "card");
      return resolveSpace(c, seat, false);
    }
    case "end": return endTurn(c);
  }
}

/** Charge `seat` (the player on turn) the payees; raise funds or go bankrupt if short. */
function charge(c: Ctx, seat: number, payees: Payee[], cont: Cont, reason: DebtReason, district?: number): void {
  const s = c.s;
  const p = s.players[seat];
  const total = payees.reduce((a, x) => a + x.amount, 0);
  if (p.cash >= total) {
    for (const x of payees) payTo(c, seat, x.seat, x.amount, reason, district);
    return resume(c, seat, cont);
  }
  if (p.cash + mortgageable(s, seat) >= total) {
    emit(c, { type: "debt", seat, owed: total, reason });
    s.pending = { kind: "raiseFunds", seat, owed: total, payees, cont, reason };
    return;
  }
  const creditors = payees.filter((x) => x.seat !== null);
  bankrupt(c, seat, payees.length === 1 && creditors.length === 1 ? creditors[0].seat : null);
}

/** After a mortgage or a deal while owing money: pay if possible, go bankrupt if hopeless, else keep raising. */
function settleDebt(c: Ctx, pend: Extract<Pending, { kind: "raiseFunds" }>): void {
  const s = c.s;
  const p = s.players[pend.seat];
  if (p.cash >= pend.owed) {
    for (const x of pend.payees) payTo(c, pend.seat, x.seat, x.amount, pend.reason);
    return resume(c, pend.seat, pend.cont);
  }
  if (p.cash + mortgageable(s, pend.seat) < pend.owed) {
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
    s.players[to].exitCards += p.exitCards;
    s.players[to].taxiCards += p.taxiCards;
    s.players[to].taxDodges += p.taxDodges;
    s.districts.forEach((x) => { if (x.owner === seat) x.owner = to; });
  } else {
    payTo(c, seat, null, p.cash, "bankrupt");
    for (let i = 0; i < p.exitCards; i++) returnCard(s, "exit");
    for (let i = 0; i < p.taxiCards; i++) returnCard(s, "taxi");
    for (let i = 0; i < p.taxDodges; i++) returnCard(s, "taxDodge");
    s.districts.forEach((x) => {
      if (x.owner !== seat) return;
      x.owner = null;
      x.res = 0;
      x.ind = 0;
      x.mortgaged = 0;
      if (x.stadium) { x.stadium = false; s.supply.stadiums++; }
      if (x.tower) { x.tower = false; s.supply.towers++; }
      if (x.skyscraper) { x.skyscraper = false; s.supply.skyscrapers++; }
    });
  }
  p.exitCards = 0;
  p.taxiCards = 0;
  p.taxDodges = 0;
  p.alive = false;
  p.inLockup = false;
  p.cash = 0;
  if (s.rentPass === seat) s.rentPass = null;
  if (aliveSeats(s).length <= 1) return endGame(c, "lastStanding");
  if (seat === s.turn) {
    s.again = false;
    endTurn(c);
  }
}

/** Move clockwise; pays the wage (and stadium income) when passing or landing on Start. */
function moveSteps(c: Ctx, seat: number, steps: number, kind: "walk" | "card"): void {
  const p = c.s.players[seat];
  const from = p.pos;
  const path = pathFrom(from, steps, BOARD_SIZE);
  p.pos = path[path.length - 1];
  emit(c, { type: "move", seat, from, to: p.pos, path, kind });
  if (path.includes(0)) payWage(c, seat);
}

function moveTo(c: Ctx, seat: number, space: number, kind: "card" | "rail"): void {
  const p = c.s.players[seat];
  const steps = (space - p.pos + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE;
  const from = p.pos;
  const path = pathFrom(from, steps, BOARD_SIZE);
  p.pos = space;
  emit(c, { type: "move", seat, from, to: space, path, kind });
  if (path.includes(0)) payWage(c, seat);
}

function payWage(c: Ctx, seat: number): void {
  const st = stadiumsOwned(c.s, seat);
  const amount = GO_WAGE + stadiumIncome(c.s, seat);
  c.s.players[seat].cash += amount;
  c.s.ledger.bankPaid += amount;
  emit(c, { type: "wage", seat, amount, stadiums: st });
}

function sendToLockup(c: Ctx, seat: number, reason: "space" | "card" | "doubles"): void {
  const s = c.s;
  const p = s.players[seat];
  const from = p.pos;
  p.pos = LOCKUP_SPACE;
  p.inLockup = true;
  p.lockupTries = 0;
  s.again = false;
  emit(c, { type: "move", seat, from, to: LOCKUP_SPACE, path: [LOCKUP_SPACE], kind: "lockup" });
  emit(c, { type: "lockup", seat, reason });
}

function roll(c: Ctx, seat: number): void {
  const s = c.s;
  const p = s.players[seat];
  const d: [number, number] = [die(c), die(c)];
  const total = d[0] + d[1];
  const doubles = d[0] === d[1];
  s.lastRoll = d;
  s.roll = freshRoll();
  emit(c, { type: "dice", seat, dice: d, total, doubles, inLockup: p.inLockup });
  if (p.inLockup) {
    if (doubles) {
      p.inLockup = false;
      p.lockupTries = 0;
      s.again = false;
      emit(c, { type: "lockupOut", seat, how: "doubles" });
      moveSteps(c, seat, total, "walk");
      return resolveSpace(c, seat, false);
    }
    p.lockupTries++;
    if (p.lockupTries >= LOCKUP_TRIES) {
      p.inLockup = false;
      p.lockupTries = 0;
      emit(c, { type: "lockupOut", seat, how: "forced" });
      return charge(c, seat, [{ seat: null, amount: LOCKUP_FINE }], { k: "move", total }, "fine");
    }
    emit(c, { type: "lockupStay", seat, tries: p.lockupTries });
    return enterBuild(c); // you may still build while in the Lockup
  }
  if (doubles) {
    s.doubles++;
    if (s.doubles >= DOUBLES_TO_LOCKUP) {
      sendToLockup(c, seat, "doubles");
      return endTurn(c);
    }
    s.again = true;
  } else s.again = false;
  if (p.taxiCards > 0) {
    s.pending = { kind: "taxi", seat, total };
    return;
  }
  moveSteps(c, seat, total, "walk");
  resolveSpace(c, seat, false);
}

function resolveSpace(c: Ctx, seat: number, viaRail: boolean): void {
  const s = c.s;
  const p = s.players[seat];
  const sp = SPACES[p.pos];
  emit(c, { type: "landed", seat, space: p.pos });
  switch (sp.kind) {
    case "district": return landDistrict(c, seat, sp.district, viaRail);
    case "start": case "lockup": return enterBuild(c);
    case "rest":
      if (s.rentPass !== seat) {
        emit(c, { type: "rentPass", seat, action: "taken", from: s.rentPass });
        s.rentPass = seat;
      }
      return enterBuild(c);
    case "toLockup":
      sendToLockup(c, seat, "space");
      return endTurn(c);
    case "tax":
      if (!hasIndustry(s, seat)) {
        emit(c, { type: "nothing", seat, reason: "noIndustry" });
        return enterBuild(c);
      }
      if (p.taxDodges > 0) {
        p.taxDodges--;
        returnCard(s, "taxDodge");
        emit(c, { type: "cardUsed", seat, card: "taxDodge" });
        return enterBuild(c);
      }
      return charge(c, seat, [{ seat: null, amount: sp.amount }], { k: "build" }, "tax");
    case "planning": return startPlanning(c, seat, [sp.hazard, sp.bonus], false);
    case "auction":
      if (unownedDistricts(s).length === 0) {
        emit(c, { type: "nothing", seat, reason: "noUnowned" });
        return enterBuild(c);
      }
      s.pending = { kind: "auctionPick", seat };
      return;
    case "lucky": return drawCard(c, seat);
  }
}

function startPlanning(c: Ctx, seat: number, pieces: PieceKind[], anyOwner: boolean): void {
  if (legalPlans(c.s, seat, { pieces, anyOwner }).length === 0) {
    emit(c, { type: "nothing", seat, reason: "noPlacement" });
    return enterBuild(c);
  }
  c.s.pending = { kind: "planning", seat, pieces, anyOwner };
}

/** Next alive seat clockwise ("the player to your left"). */
function leftOf(s: GameState, seat: number): number {
  const n = s.config.numPlayers;
  for (let i = 1; i < n; i++) { const o = (seat + i) % n; if (s.players[o].alive) return o; }
  return seat;
}

/** `from` gives `to` as much of `amount` as they can (cards never put the giver into debt). */
function giveCapped(c: Ctx, from: number, to: number, amount: number): void {
  if (from === to) return;
  payTo(c, from, to, Math.min(amount, c.s.players[from].cash), "card");
}

function rollBuildButton(c: Ctx): BuildResult {
  const total = BUILD_ODDS.reduce((t, o) => t + o.weight, 0);
  let r = rand(c) * total;
  for (const o of BUILD_ODDS) { if (r < o.weight) return o.result; r -= o.weight; }
  return BUILD_ODDS[BUILD_ODDS.length - 1].result;
}

function landDistrict(c: Ctx, seat: number, d: number, viaRail: boolean): void {
  const s = c.s;
  const ds = s.districts[d];
  const cont: Cont = { k: "after", district: d, jump: viaRail };
  if (ds.owner === null) {
    const price = DISTRICTS[d].price;
    if (s.players[seat].cash >= price) {
      s.pending = { kind: "buyOffer", seat, district: d, price, cont };
      return;
    }
    emit(c, { type: "nothing", seat, reason: "cannotAfford" });
    return openAuction(c, d, cont);
  }
  if (ds.owner !== seat && !ds.mortgaged && s.players[ds.owner].alive) {
    const amount = rentValue(s, d);
    if (s.rentPass === seat) {
      s.pending = { kind: "rentDue", seat, to: ds.owner, district: d, amount, cont };
      return;
    }
    return charge(c, seat, [{ seat: ds.owner, amount }], cont, "rent", d);
  }
  afterDistrict(c, seat, d, viaRail);
}

function afterDistrict(c: Ctx, seat: number, d: number, viaRail: boolean): void {
  const s = c.s;
  if (!viaRail && s.districts[d].railroad && s.districts.some((x, i) => i !== d && x.railroad)) {
    s.pending = { kind: "railroadJump", seat, from: d };
    return;
  }
  enterBuild(c);
}

function drawCard(c: Ctx, seat: number): void {
  const s = c.s;
  const id = s.deck.shift();
  if (id === undefined) return enterBuild(c); // every card is held (cannot happen in practice)
  const e: CardEffect = LUCKY_CARDS[id].effect;
  emit(c, { type: "card", seat, card: id });
  const held = e.kind === "exit" || e.kind === "taxi" || e.kind === "taxDodge";
  if (!held) s.deck.push(id);
  const p = s.players[seat];
  const build: Cont = { k: "build" };
  switch (e.kind) {
    case "advanceTo":
      moveTo(c, seat, e.space, "card");
      return resolveSpace(c, seat, false);
    case "back": {
      const from = p.pos;
      const path: number[] = [];
      for (let n = 1; n <= e.steps; n++) path.push((from - n + BOARD_SIZE) % BOARD_SIZE);
      p.pos = path[path.length - 1];
      emit(c, { type: "move", seat, from, to: p.pos, path, kind: "card" });
      return resolveSpace(c, seat, false);
    }
    case "lockup":
      sendToLockup(c, seat, "card");
      return endTurn(c);
    case "exit": p.exitCards++; return enterBuild(c);
    case "taxi": p.taxiCards++; return enterBuild(c);
    case "taxDodge": p.taxDodges++; return enterBuild(c);
    case "fromLeft":
      giveCapped(c, leftOf(s, seat), seat, e.amount);
      return enterBuild(c);
    case "budget": {
      const r = rollBuildButton(c);
      emit(c, { type: "budget", seat, result: r });
      if (r.kind === "railroad" || r.blocks === 1) { fromBank(c, seat, e.amount, "card"); return enterBuild(c); }
      if (r.blocks === 2) return charge(c, seat, [{ seat: null, amount: e.amount }], build, "card");
      giveCapped(c, leftOf(s, seat), seat, e.amount);
      return enterBuild(c);
    }
    case "payAndGo": return charge(c, seat, [{ seat: null, amount: e.amount }], { k: "goto", space: e.space }, "card");
    case "payPerDistrict": {
      const n = ownedBy(s, seat).length;
      if (n === 0) return enterBuild(c);
      return charge(c, seat, [{ seat: null, amount: n * e.amount }], build, "card");
    }
    case "payPerHazard": {
      const n = s.districts.filter((x) => x.owner === seat && x.hazard === e.hazard).length;
      if (n === 0) { sendToLockup(c, seat, "card"); return endTurn(c); }
      return charge(c, seat, [{ seat: null, amount: n * e.amount }], build, "card");
    }
    case "choose": {
      const targets = cardTargets(s, seat, e.task);
      if (targets.length) { s.pending = { kind: "cardPick", seat, task: e.task, amount: e.amount }; return; }
      if (e.task === "repossess") return charge(c, seat, [{ seat: null, amount: e.amount }], build, "card");
      if (e.task === "freeBlock" && ownedBy(s, seat).length === 0) { fromBank(c, seat, e.amount, "card"); return enterBuild(c); }
      if (e.task === "earthquake") return startPlanning(c, seat, HAZARDS.slice(), true);
      emit(c, { type: "nothing", seat, reason: "noTargets" });
      return enterBuild(c);
    }
    case "auction":
      if (unownedDistricts(s).length === 0) { emit(c, { type: "nothing", seat, reason: "noUnowned" }); return enterBuild(c); }
      s.pending = { kind: "auctionPick", seat };
      return;
    case "railroad":
      s.roll.railroadsLeft++;
      return enterBuild(c);
    case "hazard": return startPlanning(c, seat, [e.hazard], true);
  }
}

function cardPick(c: Ctx, seat: number, pend: Extract<Pending, { kind: "cardPick" }>, d: number): void {
  const s = c.s;
  if (!cardTargets(s, seat, pend.task).includes(d)) fail("bad_choice", "that district cannot be chosen");
  const ds = s.districts[d];
  switch (pend.task) {
    case "repossess":
      ds.owner = null;
      ds.res = 0;
      ds.ind = 0;
      ds.mortgaged = 0;
      if (ds.stadium) { ds.stadium = false; s.supply.stadiums++; }
      if (ds.tower) { ds.tower = false; s.supply.towers++; }
      if (ds.skyscraper) { ds.skyscraper = false; s.supply.skyscrapers++; }
      emit(c, { type: "repossessed", seat, district: d, amount: pend.amount });
      fromBank(c, seat, pend.amount, "card", d);
      return enterBuild(c);
    case "inherit":
      ds.owner = seat;
      emit(c, { type: "inherited", seat, district: d });
      return charge(c, seat, [{ seat: null, amount: pend.amount }], { k: "build" }, "card");
    case "steal": {
      const from = ds.owner!;
      ds.owner = seat;
      emit(c, { type: "stolen", seat, from, district: d });
      return enterBuild(c);
    }
    case "freeBlock":
      ds.res++;
      emit(c, { type: "freeBlock", seat, district: d });
      return enterBuild(c);
    case "earthquake": {
      const piece = ds.bonus!;
      ds.bonus = null;
      s.supply.bonuses[piece]++;
      emit(c, { type: "bonusRemoved", seat, district: d, piece });
      return enterBuild(c);
    }
  }
}

// ---------------------------------------------------------------- auctions

function openAuction(c: Ctx, district: number, cont: Cont): void {
  const s = c.s;
  const auction: Auction = {
    id: s.nextId++,
    district,
    roller: s.turn,
    eligible: aliveSeats(s),
    passed: [],
    highBid: 0,
    highBidder: null,
    bids: 0,
    openedAt: c.now,
    endsAt: c.now + AUCTION_MS,
    cont,
  };
  s.pending = { kind: "auction", auction };
  emit(c, { type: "auctionStart", auction: clone(auction) });
  if (auctionActors(s).length === 0) closeAuction(c);
}

function closeAuction(c: Ctx): void {
  const s = c.s;
  const a = (s.pending as Extract<Pending, { kind: "auction" }>).auction;
  const w = a.highBidder;
  if (w !== null) {
    payTo(c, w, null, a.highBid, "auction", a.district);
    s.districts[a.district].owner = w;
    emit(c, { type: "bought", seat: w, district: a.district, price: a.highBid, via: "auction" });
  }
  emit(c, { type: "auctionEnd", auctionId: a.id, district: a.district, winner: w, price: w === null ? 0 : a.highBid });
  resume(c, a.roller, a.cont);
}

// ---------------------------------------------------------------- deals

function validOffer(s: GameState, seat: number, o: unknown): o is { districts: number[]; cash: number } {
  if (!o || typeof o !== "object") return false;
  const x = o as { districts?: unknown; cash?: unknown };
  if (!Array.isArray(x.districts) || x.districts.length > DISTRICTS.length || !isInt(x.cash) || x.cash < 0 || x.cash > s.players[seat].cash) return false;
  const seen = new Set<number>();
  for (const d of x.districts) {
    if (!isInt(d) || d < 0 || d >= DISTRICTS.length || seen.has(d) || s.districts[d].owner !== seat) return false;
    seen.add(d);
  }
  return true;
}

function propose(c: Ctx, seat: number, input: DealInput): void {
  const s = c.s;
  if (!input || typeof input !== "object") fail("bad_deal", "malformed deal");
  const to = input.to;
  if (!isInt(to) || to < 0 || to >= s.config.numPlayers || to === seat || !s.players[to].alive) fail("bad_deal", "pick another player still in the game");
  if (s.roll.deals >= DEALS_PER_ROLL) fail("too_many_deals", `at most ${DEALS_PER_ROLL} offers per roll`);
  if (!validOffer(s, seat, input.give)) fail("bad_deal", "you can only offer your own districts and cash you have");
  if (!validOffer(s, to, input.get)) fail("bad_deal", "you can only ask for their districts and cash they have");
  if (input.give.districts.length + input.get.districts.length === 0) fail("bad_deal", "a deal must include at least one district");
  s.roll.deals++;
  const deal = {
    id: s.nextId++,
    from: seat,
    to,
    give: { districts: input.give.districts.slice().sort((a, b) => a - b), cash: input.give.cash },
    get: { districts: input.get.districts.slice().sort((a, b) => a - b), cash: input.get.cash },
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
    if (!validOffer(s, d.from, d.give) || !validOffer(s, d.to, d.get)) fail("deal_stale", "the deal no longer matches what they own");
    for (const x of d.give.districts) s.districts[x].owner = d.to;
    for (const x of d.get.districts) s.districts[x].owner = d.from;
    if (d.give.cash) payTo(c, d.from, d.to, d.give.cash, "deal");
    if (d.get.cash) payTo(c, d.to, d.from, d.get.cash, "deal");
  }
  emit(c, { type: "dealEnd", dealId: d.id, from: d.from, to: d.to, result });
  const back = pend.back;
  if (back.kind === "raiseFunds") return settleDebt(c, back);
  s.pending = back;
}

// ---------------------------------------------------------------- actions

function district(x: unknown): number {
  if (!isInt(x) || x < 0 || x >= DISTRICTS.length) fail("bad_district", "unknown district");
  return x;
}

function own(s: GameState, seat: number, d: number): void {
  if (s.districts[d].owner !== seat) fail("not_owner", "you do not own that district");
}

function mortgage(c: Ctx, seat: number, d: number): void {
  const s = c.s;
  own(s, seat, d);
  const ds = s.districts[d];
  if (ds.mortgaged) fail("mortgaged", "already mortgaged");
  const value = rentValue(s, d);
  ds.mortgaged = value;
  fromBank(c, seat, value, "mortgage", d);
  emit(c, { type: "mortgage", seat, district: d, amount: value, undo: false });
}

function special(c: Ctx, seat: number, d: number, kind: SpecialKind): void {
  const s = c.s;
  own(s, seat, d);
  const ds = s.districts[d];
  if (ds.mortgaged) fail("mortgaged", "buy the district back first");
  const g = DISTRICTS[d].group;
  const cash = s.players[seat].cash;
  let cost: number;
  if (kind === "stadium") {
    if (s.supply.stadiums <= 0) fail("none_left", "both stadiums are built");
    if (GROUP_DISTRICTS[g].some((i) => s.districts[i].stadium)) fail("one_per_group", "this colour group already has a stadium");
    if (GROUP_DISTRICTS[g].filter((i) => s.districts[i].owner === seat).length < 2) fail("need_two", "you need two districts of this colour");
    cost = STADIUM_COST;
  } else if (kind === "skyscraper") {
    if (!ownsGroup(s, seat, g)) fail("need_group", "you need every district of this colour");
    if (GROUP_DISTRICTS[g].some((i) => s.districts[i].skyscraper)) fail("one_per_group", "this colour group already has a skyscraper");
    if (s.supply.skyscrapers <= 0) fail("none_left", "every skyscraper is built");
    cost = DISTRICTS[d].skyscraper;
  } else if (kind === "tower") {
    if (s.supply.towers <= 0) fail("none_left", "the tower is already built");
    const full = fullGroups(s, seat);
    if (full.length < 2) fail("need_two_groups", "you need two complete colour groups");
    if (!full.includes(g)) fail("need_group", "build it on a district of one of your complete groups");
    cost = TOWER_COST;
  } else return fail("bad_action", "unknown building");
  if (cash < cost) fail("cash", "not enough cash");
  payTo(c, seat, null, cost, "special", d);
  if (kind === "stadium") { ds.stadium = true; s.supply.stadiums--; }
  else if (kind === "skyscraper") { ds.skyscraper = true; s.supply.skyscrapers--; }
  else { ds.tower = true; s.supply.towers--; }
  emit(c, { type: "special", seat, district: d, kind, cost });
}

function handleBuild(c: Ctx, seat: number, a: Action): void {
  const s = c.s;
  const p = s.players[seat];
  switch (a.type) {
    case "pressBuild": {
      if (s.roll.pressed) fail("pressed", "the Build button works once per roll");
      s.roll.pressed = true;
      const result = rollBuildButton(c);
      s.roll.result = result;
      if (result.kind === "railroad") s.roll.railroadsLeft++;
      else s.roll.blocksLeft += result.blocks;
      emit(c, { type: "buildRoll", seat, result });
      return;
    }
    case "build": {
      const d = district(a.district);
      own(s, seat, d);
      const ds = s.districts[d];
      if (ds.mortgaged) fail("mortgaged", "buy the district back first");
      if (!isInt(a.res) || !isInt(a.ind) || a.res < 0 || a.ind < 0 || a.res + a.ind < 1) fail("bad_build", "build at least one block");
      const n = a.res + a.ind;
      if (n > s.roll.blocksLeft) fail("allowance", s.roll.pressed ? `you may build ${s.roll.blocksLeft} more block(s) this roll` : "press the Build button first");
      if (blocks(ds) + n > MAX_BLOCKS) fail("max_blocks", `at most ${MAX_BLOCKS} blocks per district`);
      const left = blocksLeft(s);
      if (a.res > left.res) fail("no_blocks", `only ${left.res} residential block(s) left in the box`);
      if (a.ind > left.ind) fail("no_blocks", `only ${left.ind} industrial block(s) left in the box`);
      const cost = a.res * DISTRICTS[d].resCost + a.ind * DISTRICTS[d].indCost;
      if (p.cash < cost) fail("cash", "not enough cash");
      payTo(c, seat, null, cost, "build", d);
      ds.res += a.res;
      ds.ind += a.ind;
      s.roll.blocksLeft -= n;
      emit(c, { type: "built", seat, district: d, res: a.res, ind: a.ind, cost });
      return;
    }
    case "railroad": {
      const d = district(a.district);
      if (s.roll.railroadsLeft <= 0) fail("allowance", "no railroad to place");
      if (s.districts[d].railroad) fail("has_railroad", "that district already has a railroad");
      if (s.supply.railroads <= 0) fail("none_left", "no railroads left");
      s.districts[d].railroad = true;
      s.supply.railroads--;
      s.roll.railroadsLeft--;
      emit(c, { type: "railroad", seat, district: d });
      return;
    }
    case "removeHazard": {
      const d = district(a.district);
      own(s, seat, d);
      const h = s.districts[d].hazard;
      if (!h) fail("no_hazard", "no hazard there");
      const cost = HAZARD_SIZE[h] * HAZARD_REMOVAL_PER_BLOCK;
      if (p.cash < cost) fail("cash", "not enough cash");
      payTo(c, seat, null, cost, "hazard", d);
      s.districts[d].hazard = null;
      s.supply.hazards[h]++;
      emit(c, { type: "hazardRemoved", seat, district: d, cost });
      return;
    }
    case "special":
      return special(c, seat, district(a.district), a.kind);
    case "mortgage":
      return mortgage(c, seat, district(a.district));
    case "unmortgage": {
      const d = district(a.district);
      own(s, seat, d);
      const ds = s.districts[d];
      if (!ds.mortgaged) fail("not_mortgaged", "not mortgaged");
      if (p.cash < ds.mortgaged) fail("cash", "not enough cash");
      const amount = ds.mortgaged;
      payTo(c, seat, null, amount, "unmortgage", d);
      ds.mortgaged = 0;
      emit(c, { type: "mortgage", seat, district: d, amount, undo: true });
      return;
    }
    case "propose":
      return propose(c, seat, a.deal);
    case "endTurn":
      return endTurn(c);
  }
  fail("bad_action", `action ${a.type} is not allowed now (build)`);
}

function handle(c: Ctx, seat: number, a: Action): void {
  const s = c.s;
  const pend = s.pending!;
  if (pend.kind === "auction") {
    const au = pend.auction;
    if (a.type === "timeUp") {
      if (seat !== HOST) fail("host_only", "only the host closes auctions");
      if (c.now < au.endsAt) fail("too_early", "the auction is still running");
      return closeAuction(c);
    }
    if (!au.eligible.includes(seat) || !s.players[seat]?.alive) fail("not_eligible", "you may not bid in this auction");
    if (au.passed.includes(seat)) fail("passed", "you dropped out of this auction");
    if (c.now >= au.endsAt) fail("auction_over", "the auction has ended");
    if (a.type === "bid") {
      if (seat === au.highBidder) fail("already_high", "you already hold the high bid");
      if (!isInt(a.amount)) fail("bad_bid", "bids are whole dollars");
      if (a.amount < minBid(au)) fail("bid_too_low", `bid at least ${minBid(au)}`);
      if (a.amount > s.players[seat].cash) fail("cash", "you cannot bid more than your cash");
      au.highBid = a.amount;
      au.highBidder = seat;
      au.bids++;
      emit(c, { type: "bid", auctionId: au.id, seat, amount: a.amount });
    } else if (a.type === "pass") {
      if (seat === au.highBidder) fail("already_high", "the high bidder cannot drop out");
      au.passed.push(seat);
      emit(c, { type: "pass", auctionId: au.id, seat });
    } else return fail("bad_action", "bid or pass");
    if (auctionActors(s).length === 0) closeAuction(c);
    return;
  }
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
  if (a.type === "timeUp") fail("no_clock", "nothing is timed now");
  if (seat !== pend.seat) fail("not_your_turn", "it is not your decision");
  const p = s.players[seat];
  switch (pend.kind) {
    case "roll":
      if (a.type === "roll") return roll(c, seat);
      if (a.type === "payFine") {
        if (!p.inLockup) fail("not_in_lockup", "you are not in the Lockup");
        if (p.cash < LOCKUP_FINE) fail("cash", "not enough cash");
        payTo(c, seat, null, LOCKUP_FINE, "fine");
        p.inLockup = false;
        p.lockupTries = 0;
        emit(c, { type: "lockupOut", seat, how: "fine" });
        return;
      }
      if (a.type === "useCard") {
        if (!p.inLockup) fail("not_in_lockup", "you are not in the Lockup");
        if (p.exitCards <= 0) fail("no_card", "you have no card to leave the Lockup");
        p.exitCards--;
        returnCard(s, "exit");
        p.inLockup = false;
        p.lockupTries = 0;
        emit(c, { type: "lockupOut", seat, how: "card" });
        return;
      }
      break;
    case "buyOffer":
      if (a.type === "buy") {
        if (p.cash < pend.price) fail("cash", "not enough cash");
        payTo(c, seat, null, pend.price, "buy", pend.district);
        s.districts[pend.district].owner = seat;
        emit(c, { type: "bought", seat, district: pend.district, price: pend.price, via: "buy" });
        return resume(c, seat, pend.cont);
      }
      if (a.type === "decline") return openAuction(c, pend.district, pend.cont);
      break;
    case "auctionPick":
      if (a.type === "pick") {
        const d = district(a.district);
        if (s.districts[d].owner !== null) fail("owned", "pick an unowned district");
        return openAuction(c, d, { k: "build" });
      }
      if (a.type === "skip") return enterBuild(c);
      break;
    case "planning":
      if (a.type === "plan") {
        const d = district(a.district);
        if (typeof a.piece !== "string" || !canPlan(s, seat, d, a.piece, pend)) fail("bad_plan", "that piece cannot go there");
        const ds = s.districts[d];
        if (isHazard(a.piece)) { ds.hazard = a.piece as HazardKind; s.supply.hazards[a.piece as HazardKind]--; }
        else { ds.bonus = a.piece as BonusKind; s.supply.bonuses[a.piece as BonusKind]--; }
        emit(c, { type: "plan", seat, district: d, piece: a.piece as PieceKind });
        return enterBuild(c);
      }
      break;
    case "cardPick":
      if (a.type === "choose") return cardPick(c, seat, pend, district(a.district));
      break;
    case "taxi":
      if (a.type === "taxi") {
        if (!isInt(a.steps) || a.steps < -2 || a.steps > 2 || pend.total + a.steps < 1) fail("bad_taxi", "move up to 2 spaces more or fewer");
        if (a.steps !== 0) {
          p.taxiCards--;
          returnCard(s, "taxi");
          emit(c, { type: "cardUsed", seat, card: "taxi", steps: a.steps });
        }
        moveSteps(c, seat, pend.total + a.steps, "walk");
        return resolveSpace(c, seat, false);
      }
      break;
    case "rentDue":
      if (a.type === "usePass") {
        if (s.rentPass !== seat) fail("no_pass", "you do not hold the rent pass");
        s.rentPass = null;
        emit(c, { type: "rentPass", seat, action: "used", district: pend.district, amount: pend.amount });
        return resume(c, seat, pend.cont);
      }
      if (a.type === "payRent") return charge(c, seat, [{ seat: pend.to, amount: pend.amount }], pend.cont, "rent", pend.district);
      break;
    case "railroadJump":
      if (a.type === "jump") {
        const d = district(a.district);
        if (d === pend.from || !s.districts[d].railroad) fail("bad_jump", "jump to another district with a railroad");
        moveTo(c, seat, DISTRICT_SPACE[d], "rail");
        return resolveSpace(c, seat, true);
      }
      if (a.type === "skip") return enterBuild(c);
      break;
    case "build":
      return handleBuild(c, seat, a);
    case "raiseFunds":
      if (a.type === "mortgage") {
        mortgage(c, seat, district(a.district));
        return settleDebt(c, pend);
      }
      if (a.type === "propose") return propose(c, seat, a.deal);
      break;
  }
  fail("bad_action", `action ${String((a as { type?: unknown }).type)} is not allowed now (${pend.kind})`);
}

/**
 * Apply one action. `seat` is the acting seat (HOST for timeUp). `now` is the caller's clock in ms;
 * it times auctions and deal offers and is required for every action. Throws RuleError when the
 * action is illegal; the input state is never modified.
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
 * The action the controller applies when a seat times out (HOST when an auction or offer clock ran
 * out): roll; decline a purchase (auction); skip; the first legal planning placement; use the rent
 * pass; end the build phase; mortgage the least valuable district; pass in an auction; reject an
 * offer. null when that seat has nothing to do.
 */
export function defaultAction(state: GameState, seat: number): Action | null {
  const p = state.pending;
  if (state.phase !== "play" || !p) return null;
  if (p.kind === "auction") {
    if (seat === HOST) return { type: "timeUp" };
    return auctionActors(state).includes(seat) ? { type: "pass" } : null;
  }
  if (p.kind === "deal") {
    if (seat === HOST) return { type: "timeUp" };
    return seat === p.deal.to ? { type: "reject" } : null;
  }
  if (seat !== p.seat) return null;
  switch (p.kind) {
    case "roll": return { type: "roll" };
    case "buyOffer": return { type: "decline" };
    case "auctionPick": case "railroadJump": return { type: "skip" };
    case "planning": {
      const plans = legalPlans(state, seat, p);
      return { type: "plan", ...plans[0] };
    }
    case "cardPick": return { type: "choose", district: cardTargets(state, seat, p.task)[0] };
    case "taxi": return { type: "taxi", steps: 0 };
    case "rentDue": return { type: "usePass" };
    case "build": return { type: "endTurn" };
    case "raiseFunds": {
      const ds = ownedBy(state, seat).filter((d) => !state.districts[d].mortgaged).sort((a, b) => rentValue(state, a) - rentValue(state, b));
      return { type: "mortgage", district: ds[0] };
    }
  }
}
