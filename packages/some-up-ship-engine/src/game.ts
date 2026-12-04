// Some Up Ship turn engine: createGame / applyAction. Pure: applyAction clones its input and
// returns a new state plus the events that explain the change.

import type {
  Action, ApplyResult, AuctionItem, CardId, ChoiceOption, CompanyId, Creditor, DareKind, DareState, Debt, DebtReason,
  DeedId, Dir, GameConfig, GameEvent, GameState, Pending, PlayerState, TrophyId,
} from "./types";
import { HOST } from "./types";
import { clone } from "./clone";
import { makeRng, shuffle } from "./rng";
import { BOARD_SIZE, HOMES, HOME_ORDER, PAYDAY_INDEX, SPACES } from "./board";
import { COMPANY_IDS, highestPrice, isCompanyId, lowestPrice, moveNeedle, priceAt } from "./stocks";
import { DEEDS, DEED_IDS, isDeedId } from "./realEstate";
import { TROPHY_IDS, isTrophyId } from "./trophies";
import { CARDS, CARD_IDS } from "./cards";
import {
  CHARITY_CAP, CHARITY_PER_DOUBLES, DEED_AUCTION_START, FEE_PER_SHARE, HOUSE_RULES, JAR_SEED, MAX_PLAYERS, MIN_PLAYERS,
  PAYDAY_AMOUNT, STARTING_CASH, TROPHY_AUCTION_START, TROPHY_HOCK_VALUE, TROPHY_LIST_VALUE, TROPHY_PRICE,
  TROPHY_REDEEM_COST, WIN_TARGET,
} from "./constants";
import {
  RuleError, deedListValue, deedsOwned, emptyShares, isInt, leaseDue, liquidationValue, mortgageValue, netWorth,
  pillAmount, storiesLeft, supplyLeft, taxDue, totalShares, unmortgageCost,
} from "./rules";
import { MINIGAMES, dareTimeLimitMs } from "./minigames/registry";

// ---------------------------------------------------------------- setup

export function createGame(config: GameConfig): ApplyResult {
  const n = config.numPlayers;
  if (!isInt(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) throw new RuleError("bad_config", "2 to 4 players");
  if (!isInt(config.seed)) throw new RuleError("bad_config", "seed must be an integer");
  const rng = makeRng(config.seed);
  const players: PlayerState[] = [];
  for (let i = 0; i < n; i++) {
    players.push({
      home: HOME_ORDER[i], pos: null, cash: STARTING_CASH, shares: emptyShares(), trophies: [], hocked: [], keepers: [],
      pillUsed: false, bust: false, charity: 0, skipTurns: 0,
    });
  }
  const deck = shuffle(CARD_IDS.slice(), rng.next);
  const first = Math.floor(rng.next() * n); // HOUSE RULE: random first player
  const deeds = {} as GameState["deeds"];
  for (const d of DEED_IDS) deeds[d] = { owner: null, stories: 0, mortgaged: false };
  const state: GameState = {
    config: { numPlayers: n, seed: config.seed, target: config.target ?? WIN_TARGET, maxTurns: config.maxTurns ?? HOUSE_RULES.maxTurns },
    phase: "play",
    players,
    deeds,
    trophyPool: TROPHY_IDS.slice(),
    needle: 0,
    deck,
    jar: JAR_SEED,
    turn: first,
    turnCount: 1,
    lastRoll: null,
    turnBust: false,
    pending: { kind: "preRoll", seat: first },
    todo: [],
    debts: [],
    nextDareId: 1,
    winner: null,
    endReason: null,
    rngState: rng.state,
    version: 0,
  };
  return {
    state,
    events: [{ type: "gameStart", first, homes: players.map((p) => p.home) }, { type: "turnStart", seat: first, turnCount: 1 }],
  };
}

/** Seat that must act now: a seat, HOST while a dare runs, or null when the game is over. */
export function toAct(s: GameState): number | null {
  if (s.phase === "gameOver" || !s.pending) return null;
  return s.pending.seat;
}

// ---------------------------------------------------------------- context helpers

interface Ctx {
  s: GameState;
  ev: GameEvent[];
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
function fail(code: string, msg: string): never {
  throw new RuleError(code, msg);
}
function nextSeat(s: GameState, seat: number): number {
  return (seat + 1) % s.config.numPlayers;
}
/** Other seats in turn order starting left of `seat`. */
function othersFrom(s: GameState, seat: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < s.config.numPlayers; i++) out.push((seat + i) % s.config.numPlayers);
  return out;
}
function setPending(c: Ctx, p: Pending): void {
  c.s.pending = p;
}

function moveTheNeedle(c: Ctx, delta: number): void {
  if (delta === 0) return;
  const from = c.s.needle;
  c.s.needle = moveNeedle(from, delta);
  c.ev.push({ type: "needle", from, to: c.s.needle, delta });
}

function credit(c: Ctx, to: Creditor, amount: number): void {
  if (typeof to === "number") c.s.players[to].cash += amount;
  else if (to === "jar") c.s.jar += amount;
}

function addDebt(c: Ctx, from: number, to: Creditor, amount: number, reason: DebtReason, waivable: boolean): void {
  if (amount <= 0) return;
  c.s.debts.push({ from, to, amount, reason, waivable });
}

// ---------------------------------------------------------------- flow

/** Run queued work until a decision is needed or the game ends. */
function advance(c: Ctx): void {
  const s = c.s;
  for (let guard = 0; guard < 10_000; guard++) {
    if (s.phase === "gameOver" || s.pending) return;
    if (s.debts.length) {
      processDebt(c, s.debts.shift()!);
      continue;
    }
    const step = s.todo.pop();
    if (!step) throw new Error("engine stalled: nothing pending");
    if (step.k === "endLanding") {
      if (s.turnBust) nextTurn(c);
      else setPending(c, step.doubles ? { kind: "preRoll", seat: step.seat } : { kind: "turnEnd", seat: step.seat });
    } else pillNext(c, step.declarer, step.queue, step.resume);
  }
  throw new Error("engine loop guard");
}

function nextTurn(c: Ctx): void {
  const s = c.s;
  s.turnBust = false;
  s.todo = [];
  let seat = s.turn;
  for (;;) {
    if (s.turnCount >= s.config.maxTurns) return endGame(c, richest(s), "stalemate");
    seat = nextSeat(s, seat);
    s.turnCount++;
    const p = s.players[seat];
    if (p.skipTurns > 0) {
      p.skipTurns--;
      c.ev.push({ type: "skipTurn", seat });
      continue;
    }
    break;
  }
  s.turn = seat;
  s.lastRoll = null;
  c.ev.push({ type: "turnStart", seat, turnCount: s.turnCount });
  setPending(c, { kind: "preRoll", seat });
}

function richest(s: GameState): number {
  let best = 0;
  let bestW = -Infinity;
  for (let i = 0; i < s.config.numPlayers; i++) {
    const w = netWorth(s, i);
    if (w > bestW) {
      bestW = w;
      best = i;
    }
  }
  return best;
}

function endGame(c: Ctx, winner: number, reason: "declared" | "stalemate"): void {
  const s = c.s;
  s.phase = "gameOver";
  s.winner = winner;
  s.endReason = reason;
  s.pending = null;
  s.todo = [];
  s.debts = [];
  c.ev.push({ type: "gameOver", winner, reason, worths: s.players.map((_, i) => netWorth(s, i)) });
}

// ---------------------------------------------------------------- debts and bankruptcy

function hasLoophole(p: PlayerState): boolean {
  return p.keepers.includes("loophole");
}

function payDebt(c: Ctx, d: Debt): void {
  c.s.players[d.from].cash -= d.amount;
  credit(c, d.to, d.amount);
  c.ev.push({ type: "paid", from: d.from, to: d.to, amount: d.amount, reason: d.reason });
}

function processDebt(c: Ctx, d: Debt): void {
  const p = c.s.players[d.from];
  const canWaive = d.waivable && hasLoophole(p);
  if (!canWaive && p.cash >= d.amount) return payDebt(c, d);
  if (!canWaive && p.cash + liquidationValue(c.s, d.from) < d.amount) return bankrupt(c, d.from);
  setPending(c, { kind: "raise", seat: d.from, debt: d });
}

function returnKeeper(c: Ctx, seat: number, card: CardId): void {
  const p = c.s.players[seat];
  p.keepers = p.keepers.filter((k) => k !== card);
  c.s.deck.push(card);
}

/** Everything goes back to the Bank; the pawn goes home; the Bust badge goes on. */
function bankrupt(c: Ctx, seat: number): void {
  const s = c.s;
  const p = s.players[seat];
  p.cash = 0;
  p.shares = emptyShares();
  s.trophyPool = TROPHY_IDS.filter((t) => s.trophyPool.includes(t) || p.trophies.includes(t));
  p.trophies = [];
  p.hocked = [];
  for (const d of DEED_IDS) if (s.deeds[d].owner === seat) s.deeds[d] = { owner: null, stories: 0, mortgaged: false };
  for (const k of p.keepers.slice()) returnKeeper(c, seat, k);
  p.pos = null;
  p.bust = true;
  p.charity = 0;
  p.skipTurns = 0;
  s.debts = s.debts.filter((d) => d.from !== seat);
  if (seat === s.turn) s.turnBust = true;
  c.ev.push({ type: "bankrupt", seat });
}

// ---------------------------------------------------------------- movement and landing

function doRoll(c: Ctx, seat: number, dirArg: Dir | undefined): void {
  const s = c.s;
  const p = s.players[seat];
  let dir: Dir;
  let path: number[] = [];
  const d1 = die(c);
  const d2 = die(c);
  const doubles = d1 === d2;
  s.lastRoll = [d1, d2];
  c.ev.push({ type: "dice", seat, dice: [d1, d2], doubles });
  if (doubles) {
    for (let i = 0; i < s.config.numPlayers; i++) {
      const q = s.players[i];
      if (q.bust && q.charity < CHARITY_CAP) {
        const amt = Math.min(CHARITY_PER_DOUBLES, CHARITY_CAP - q.charity);
        q.charity += amt;
        q.cash += amt;
        c.ev.push({ type: "gain", seat: i, amount: amt, reason: "charity" });
      }
    }
  }
  let steps = d1 + d2;
  let cur: number;
  const from = p.pos;
  if (p.pos === null) {
    cur = HOMES[p.home].entry; // the entry space is step 1 and its arrow sets the direction
    path.push(cur);
    steps--;
    dir = SPACES[cur].arrow as Dir;
  } else {
    cur = p.pos;
    const a = SPACES[cur].arrow;
    if (a === "both") {
      if (dirArg !== "cw" && dirArg !== "ccw") fail("need_dir", "choose a direction from Payday");
      dir = dirArg;
    } else dir = a;
  }
  for (let i = 0; i < steps; i++) {
    cur = (cur + (dir === "cw" ? 1 : BOARD_SIZE - 1)) % BOARD_SIZE;
    path.push(cur);
  }
  c.ev.push({ type: "move", seat, path, from });
  for (let i = 0; i < path.length - 1; i++) {
    if (path[i] === PAYDAY_INDEX) {
      p.cash += PAYDAY_AMOUNT;
      c.ev.push({ type: "payday", seat, passed: true, amount: PAYDAY_AMOUNT });
    }
  }
  p.pos = cur;
  s.todo.push({ k: "endLanding", seat, doubles });
  arrive(c, seat, cur);
}

/** Resolve landing on a space (needle move, then the space's effect). */
function arrive(c: Ctx, seat: number, idx: number): void {
  const s = c.s;
  const sp = SPACES[idx];
  const p = s.players[seat];
  moveTheNeedle(c, sp.delta);
  switch (sp.type) {
    case "meltdown":
    case "middleman":
      addDebt(c, seat, "jar", totalShares(p) * FEE_PER_SHARE, "fee", true);
      break;
    case "audit":
      addDebt(c, seat, "jar", taxDue(s, seat), "tax", true);
      break;
    case "trophyShop":
      if (s.trophyPool.length) setPending(c, { kind: "trophyShop", seat });
      break;
    case "meeting":
      setPending(c, { kind: "meeting", seat, company: sp.company! });
      break;
    case "company": {
      const co = sp.company!;
      const held = p.shares[co];
      if (held > 0) {
        const amount = held * sp.dividend!;
        p.cash += amount;
        c.ev.push({ type: "dividend", seat, company: co, shares: held, perShare: sp.dividend!, amount });
      }
      setPending(c, { kind: "company", seat, company: co });
      break;
    }
    case "realEstate": {
      const d = sp.deed!;
      const st = s.deeds[d];
      if (st.owner === null) setPending(c, { kind: "deed", seat, deed: d });
      else addDebt(c, seat, st.owner, leaseDue(s, d, seat), "lease", false);
      break;
    }
    case "showdown":
      setPending(c, { kind: "showdown", seat });
      break;
    case "hustle":
      drawCard(c, seat);
      break;
    case "openMarket":
      setPending(c, { kind: "openMarket", seat, purchases: 0 });
      break;
    case "highRoller":
      setPending(c, { kind: "highRoller", seat });
      break;
    case "jackpot":
      if (s.jar > 0) {
        c.ev.push({ type: "gain", seat, amount: s.jar, reason: "jackpot" });
        p.cash += s.jar;
        s.jar = 0;
      }
      break;
    case "payday":
      p.cash += PAYDAY_AMOUNT;
      c.ev.push({ type: "payday", seat, passed: false, amount: PAYDAY_AMOUNT });
      break;
  }
}

// ---------------------------------------------------------------- shares

function buyShares(c: Ctx, seat: number, co: CompanyId, shares: number, price: number): void {
  const s = c.s;
  const p = s.players[seat];
  if (!isInt(shares) || shares < 1) fail("bad_shares", "buy at least one share");
  if (shares > supplyLeft(s, co)) fail("supply", "not enough shares left in the Bank");
  const cost = shares * price;
  if (cost > p.cash) fail("cash", "not enough cash");
  p.cash -= cost;
  p.shares[co] += shares;
  c.ev.push({ type: "buyShares", seat, company: co, shares, price, from: null });
}

function sellShares(c: Ctx, seat: number, co: CompanyId, shares: number, price: number, forced: boolean): void {
  const p = c.s.players[seat];
  if (!isCompanyId(co)) fail("bad_company", "unknown company");
  if (!isInt(shares) || shares < 1 || shares > p.shares[co]) fail("bad_shares", "you do not hold that many shares");
  p.shares[co] -= shares;
  p.cash += shares * price;
  c.ev.push({ type: "sellShares", seat, company: co, shares, price, forced });
}

// ---------------------------------------------------------------- auctions

function startAuction(c: Ctx, item: AuctionItem, lander: number): void {
  const start = item.kind === "deed" ? DEED_AUCTION_START : TROPHY_AUCTION_START;
  c.ev.push({ type: "auctionStart", item, lander, start });
  const active = othersFrom(c.s, lander);
  nextBidder(c, { kind: "auction", seat: lander, item, lander, high: 0, leader: null, active });
}

function minBid(a: Extract<Pending, { kind: "auction" }>): number {
  if (a.leader === null) return a.item.kind === "deed" ? DEED_AUCTION_START : TROPHY_AUCTION_START;
  return a.high + HOUSE_RULES.auctionMinRaise;
}

/** Pick the next bidder after a.seat (skipping the leader, dropping anyone who cannot afford the minimum). */
function nextBidder(c: Ctx, a: Extract<Pending, { kind: "auction" }>): void {
  const s = c.s;
  const n = s.config.numPlayers;
  for (let i = 1; i <= n; i++) {
    const cand = (a.seat + i) % n;
    if (!a.active.includes(cand) || cand === a.leader) continue;
    if (s.players[cand].cash < minBid(a)) {
      a.active = a.active.filter((x) => x !== cand);
      continue;
    }
    setPending(c, { ...a, seat: cand });
    return;
  }
  finishAuction(c, a);
}

function finishAuction(c: Ctx, a: Extract<Pending, { kind: "auction" }>): void {
  const s = c.s;
  const w = a.leader;
  if (w !== null) {
    s.players[w].cash -= a.high;
    if (a.item.kind === "deed") {
      s.deeds[a.item.deed].owner = w;
      c.ev.push({ type: "deedBought", seat: w, deed: a.item.deed, price: a.high, auction: true });
    } else {
      const t = a.item.trophy;
      s.trophyPool = s.trophyPool.filter((x) => x !== t);
      s.players[w].trophies.push(t);
      c.ev.push({ type: "trophyBought", seat: w, trophy: t, price: a.high, auction: true });
    }
  }
  c.ev.push({ type: "auctionEnd", item: a.item, winner: w, price: w === null ? 0 : a.high });
}

// ---------------------------------------------------------------- dice duels

/** Everyone rolls `diceEach` dice; ties for the top re-roll among the tied. Returns the winner. */
function rollOff(c: Ctx, seats: number[], diceEach: number, context: "showdown" | "highRoller"): number {
  let alive = seats.slice();
  const rounds: { seat: number; roll: number }[][] = [];
  for (let guard = 0; guard < 100; guard++) {
    const round = alive.map((seat) => {
      let roll = 0;
      for (let i = 0; i < diceEach; i++) roll += die(c);
      return { seat, roll };
    });
    rounds.push(round);
    const top = Math.max(...round.map((r) => r.roll));
    alive = round.filter((r) => r.roll === top).map((r) => r.seat);
    if (alive.length === 1) break;
  }
  const winner = alive[0];
  c.ev.push({ type: "rolls", context, rolls: rounds, winner });
  return winner;
}

function parseOpponents(s: GameState, seat: number, raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length === 0) fail("bad_opponents", "pick at least one opponent");
  const out: number[] = [];
  for (const x of raw) {
    if (!isInt(x) || x < 0 || x >= s.config.numPlayers || x === seat || out.includes(x)) fail("bad_opponents", "invalid opponent");
    out.push(x);
  }
  // keep turn order from the challenger's left
  return othersFrom(s, seat).filter((x) => out.includes(x));
}

// ---------------------------------------------------------------- Hustle cards

function drawCard(c: Ctx, seat: number): void {
  const s = c.s;
  const card = s.deck.shift()!;
  c.ev.push({ type: "card", seat, card });
  const def = CARDS[card];
  const p = s.players[seat];
  const e = def.effect;
  if (e.type === "keeper") {
    p.keepers.push(card);
    return;
  }
  s.deck.push(card);
  switch (e.type) {
    case "gain":
      p.cash += e.amount;
      c.ev.push({ type: "gain", seat, amount: e.amount, reason: "card" });
      break;
    case "fine":
      addDebt(c, seat, "jar", e.amount, "fine", true);
      break;
    case "payOrSkip":
      setPending(c, { kind: "cardChoice", seat, card, options: ["pay", "skip"], amount: e.amount });
      break;
    case "payOrPenance":
      setPending(c, { kind: "cardChoice", seat, card, options: ["pay", "penance"], amount: e.amount });
      break;
    case "performOrSkip":
      setPending(c, { kind: "cardChoice", seat, card, options: ["perform", "skip"], amount: 0 });
      break;
    case "duel":
      setPending(c, { kind: "pickOpponents", seat, card, dare: e.dare, rule: e.opponents });
      break;
    case "halfFortune":
      halfFortune(c, seat);
      break;
    case "cheapBuy":
      if (supplyLeft(s, e.company) > 0 && p.cash >= e.price) setPending(c, { kind: "cheapBuy", seat, company: e.company, price: e.price });
      break;
    case "sellAllAt":
      if (p.shares[e.company] > 0) sellShares(c, seat, e.company, p.shares[e.company], e.price, true);
      break;
    case "coinFlip":
    case "peakSale":
      if (COMPANY_IDS.some((co) => p.shares[co] > 0)) setPending(c, { kind: "pickCompany", seat, card });
      break;
    case "jetpack":
      setPending(c, { kind: "pickSpace", seat, card });
      break;
    case "needleChoice":
      setPending(c, { kind: "pickDirection", seat, card, amount: e.amount });
      break;
    case "needle":
      moveTheNeedle(c, e.delta);
      break;
    case "haircut": {
      let best: CompanyId | null = null;
      let bestV = 0;
      for (const co of COMPANY_IDS) {
        const v = p.shares[co] * priceAt(co, s.needle);
        if (v > bestV) {
          bestV = v;
          best = co;
        }
      }
      if (best) sellShares(c, seat, best, p.shares[best], lowestPrice(best), true);
      break;
    }
    case "swapLeft": {
      const other = nextSeat(s, seat);
      const a = s.players[seat];
      s.players[seat] = s.players[other];
      s.players[other] = a;
      for (const d of DEED_IDS) {
        const o = s.deeds[d].owner;
        if (o === seat) s.deeds[d].owner = other;
        else if (o === other) s.deeds[d].owner = seat;
      }
      c.ev.push({ type: "swap", a: seat, b: other });
      break;
    }
  }
}

function halfFortune(c: Ctx, seat: number): void {
  const s = c.s;
  const p = s.players[seat];
  const cash = Math.floor(p.cash / 2);
  p.cash -= cash;
  const shares: Partial<Record<CompanyId, number>> = {};
  for (const co of COMPANY_IDS) {
    const k = Math.floor(p.shares[co] / 2);
    if (k > 0) {
      shares[co] = k;
      p.shares[co] -= k;
    }
  }
  // HOUSE RULE: hocked trophies go first, then the last ones bought; mortgaged deeds first, then the cheapest.
  const tOrder = [...p.trophies.filter((t) => p.hocked.includes(t)), ...p.trophies.filter((t) => !p.hocked.includes(t)).reverse()];
  const trophies = tOrder.slice(0, Math.floor(p.trophies.length / 2));
  p.trophies = p.trophies.filter((t) => !trophies.includes(t));
  p.hocked = p.hocked.filter((t) => !trophies.includes(t));
  s.trophyPool = TROPHY_IDS.filter((t) => s.trophyPool.includes(t) || trophies.includes(t));
  const owned = deedsOwned(s, seat).sort((a, b) => Number(s.deeds[b].mortgaged) - Number(s.deeds[a].mortgaged) || DEEDS[a].price - DEEDS[b].price);
  const deeds = owned.slice(0, Math.floor(owned.length / 2));
  for (const d of deeds) s.deeds[d] = { owner: null, stories: 0, mortgaged: false };
  c.ev.push({ type: "halfFortune", seat, cash, shares, trophies, deeds });
}

function startDare(c: Ctx, seat: number, kind: DareKind, card: CardId, participants: number[], mode: "duel" | "penance", stake: number, failPenalty: "pay" | "skip" | null): void {
  const s = c.s;
  const dare: DareState = {
    id: s.nextDareId++,
    kind,
    mode,
    challenger: seat,
    participants,
    stake,
    failPenalty,
    card,
    seed: Math.floor(rand(c) * 4294967296) >>> 0,
    timeLimitMs: dareTimeLimitMs(kind),
  };
  c.ev.push({ type: "dareStart", dare });
  setPending(c, { kind: "dare", seat: HOST, dare });
}

// ---------------------------------------------------------------- Bitter Pill

function startDeclaration(c: Ctx, seat: number, resume: "preRoll" | "turnEnd"): void {
  const s = c.s;
  const worth = netWorth(s, seat);
  if (worth < s.config.target) fail("not_rich", `you need ${s.config.target} to declare`);
  c.ev.push({ type: "declare", seat, worth });
  const queue = othersFrom(s, seat).filter((q) => !s.players[q].pillUsed && (!HOUSE_RULES.pillNeedsAssets || pillAmount(s, q) > 0));
  s.todo.push({ k: "pillNext", declarer: seat, queue, resume });
}

function pillNext(c: Ctx, declarer: number, queue: number[], resume: "preRoll" | "turnEnd"): void {
  const s = c.s;
  const worth = netWorth(s, declarer);
  if (worth < s.config.target) {
    c.ev.push({ type: "declareFailed", seat: declarer, worth });
    if (s.turnBust) return nextTurn(c);
    return setPending(c, { kind: resume, seat: declarer });
  }
  const live = queue.filter((q) => !s.players[q].pillUsed && (!HOUSE_RULES.pillNeedsAssets || pillAmount(s, q) > 0));
  if (live.length === 0) return endGame(c, declarer, "declared");
  setPending(c, { kind: "pill", seat: live[0], declarer, queue: live.slice(1), resume });
}

/** The declarer pays `amount` to the Bank: cash, then stock at board price, then the assets whose loss hurts least. */
function surrender(c: Ctx, seat: number, amount: number): void {
  const s = c.s;
  const p = s.players[seat];
  let left = amount;
  const cash = Math.min(p.cash, left);
  p.cash -= cash;
  left -= cash;
  const cos = COMPANY_IDS.slice().sort((a, b) => priceAt(b, s.needle) - priceAt(a, s.needle));
  for (const co of cos) {
    if (left <= 0) break;
    const price = priceAt(co, s.needle);
    if (p.shares[co] === 0 || price <= 0) continue;
    const k = Math.min(p.shares[co], Math.ceil(left / price));
    p.shares[co] -= k;
    left -= k * price;
  }
  while (left > 0) {
    // candidate items valued at list; pick the smallest loss of net worth per dollar surrendered
    const before = netWorth(s, seat);
    let best: { kind: "t"; id: TrophyId } | { kind: "d"; id: DeedId } | null = null;
    let bestRatio = Infinity;
    let bestValue = 0;
    for (const t of p.trophies) {
      if (p.hocked.includes(t)) continue;
      p.trophies = p.trophies.filter((x) => x !== t);
      const ratio = (before - netWorth(s, seat)) / TROPHY_LIST_VALUE;
      p.trophies.push(t);
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = { kind: "t", id: t };
        bestValue = TROPHY_LIST_VALUE;
      }
    }
    for (const d of deedsOwned(s, seat)) {
      if (s.deeds[d].mortgaged) continue;
      const saved = s.deeds[d];
      const value = deedListValue(d, saved.stories);
      s.deeds[d] = { owner: null, stories: 0, mortgaged: false };
      const ratio = (before - netWorth(s, seat)) / value;
      s.deeds[d] = saved;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        best = { kind: "d", id: d };
        bestValue = value;
      }
    }
    if (!best) break;
    if (best.kind === "t") {
      const id = best.id;
      p.trophies = p.trophies.filter((x) => x !== id);
      s.trophyPool = TROPHY_IDS.filter((t) => s.trophyPool.includes(t) || t === id);
    } else s.deeds[best.id] = { owner: null, stories: 0, mortgaged: false };
    left -= bestValue;
  }
  c.ev.push({ type: "paid", from: seat, to: "bank", amount: amount - Math.max(0, left), reason: "pill" });
  if (left > 0) bankrupt(c, seat);
}

// ---------------------------------------------------------------- action handlers

function needOwnDeed(s: GameState, seat: number, d: unknown): DeedId {
  if (!isDeedId(d)) fail("bad_deed", "unknown deed");
  if (s.deeds[d].owner !== seat) fail("not_owner", "you do not own that deed");
  return d;
}

/** Things you may do any time on your own turn (before rolling and after landing). */
function voluntary(c: Ctx, seat: number, a: Action): boolean {
  const s = c.s;
  const p = s.players[seat];
  switch (a.type) {
    case "build": {
      const d = needOwnDeed(s, seat, a.deed);
      if (s.deeds[d].mortgaged) fail("mortgaged", "lift the mortgage first");
      if (!isInt(a.stories) || a.stories < 1 || a.stories > storiesLeft(s)) fail("bad_stories", "not enough blocks left");
      const cost = a.stories * DEEDS[d].perStory;
      if (cost > p.cash) fail("cash", "not enough cash");
      p.cash -= cost;
      s.deeds[d].stories += a.stories;
      c.ev.push({ type: "built", seat, deed: d, stories: a.stories, cost });
      return true;
    }
    case "mortgage": {
      const d = needOwnDeed(s, seat, a.deed);
      if (s.deeds[d].mortgaged) fail("mortgaged", "already mortgaged");
      const amount = mortgageValue(d, s.deeds[d].stories);
      s.deeds[d].mortgaged = true;
      p.cash += amount;
      c.ev.push({ type: "mortgaged", seat, deed: d, amount });
      return true;
    }
    case "unmortgage": {
      const d = needOwnDeed(s, seat, a.deed);
      if (!s.deeds[d].mortgaged) fail("not_mortgaged", "not mortgaged");
      const amount = unmortgageCost(d, s.deeds[d].stories);
      if (amount > p.cash) fail("cash", "not enough cash");
      p.cash -= amount;
      s.deeds[d].mortgaged = false;
      c.ev.push({ type: "unmortgaged", seat, deed: d, amount });
      return true;
    }
    case "redeem": {
      if (!isTrophyId(a.trophy) || !p.hocked.includes(a.trophy)) fail("bad_trophy", "that trophy is not hocked");
      if (p.cash < TROPHY_REDEEM_COST) fail("cash", "not enough cash");
      p.cash -= TROPHY_REDEEM_COST;
      p.hocked = p.hocked.filter((t) => t !== a.trophy);
      c.ev.push({ type: "redeemed", seat, trophy: a.trophy });
      return true;
    }
    case "raid": {
      if (!p.keepers.includes("raider")) fail("no_card", "you do not hold Corporate Raider");
      const t = a.target;
      if (!isInt(t) || t < 0 || t >= s.config.numPlayers || t === seat) fail("bad_target", "pick an opponent");
      if (!Array.isArray(a.purchases) || a.purchases.length === 0) fail("bad_purchases", "buy something");
      const seen = new Set<string>();
      let cost = 0;
      for (const pu of a.purchases) {
        if (!pu || !isCompanyId(pu.company) || seen.has(pu.company)) fail("bad_purchases", "bad company");
        seen.add(pu.company);
        if (!isInt(pu.shares) || pu.shares < 1 || pu.shares > s.players[t].shares[pu.company]) fail("bad_purchases", "they do not hold that many");
        cost += pu.shares * lowestPrice(pu.company);
      }
      if (cost > p.cash) fail("cash", "not enough cash");
      const done: { company: CompanyId; shares: number; price: number }[] = [];
      for (const pu of a.purchases) {
        const price = lowestPrice(pu.company);
        s.players[t].shares[pu.company] -= pu.shares;
        p.shares[pu.company] += pu.shares;
        p.cash -= pu.shares * price;
        s.players[t].cash += pu.shares * price;
        done.push({ company: pu.company, shares: pu.shares, price });
      }
      returnKeeper(c, seat, "raider");
      c.ev.push({ type: "raid", seat, target: t, purchases: done });
      return true;
    }
  }
  return false;
}

function handle(c: Ctx, seat: number, a: Action): void {
  const s = c.s;
  const pend = s.pending!;
  const p = seat >= 0 ? s.players[seat] : null;
  const clear = () => {
    s.pending = null;
  };
  switch (pend.kind) {
    case "preRoll":
    case "turnEnd": {
      if (voluntary(c, seat, a)) return;
      if (a.type === "declare") {
        clear();
        return startDeclaration(c, seat, pend.kind);
      }
      if (pend.kind === "preRoll") {
        if (a.type === "sellStock") return sellShares(c, seat, a.company, a.shares, isCompanyId(a.company) ? priceAt(a.company, s.needle) : 0, false);
        if (a.type === "roll") {
          clear();
          return doRoll(c, seat, a.dir);
        }
      } else if (a.type === "endTurn") {
        clear();
        return nextTurn(c);
      }
      break;
    }
    case "company":
      if (a.type === "buyShares") {
        if (a.company !== pend.company) fail("bad_company", "you can only buy this space's company");
        buyShares(c, seat, pend.company, a.shares, priceAt(pend.company, s.needle));
        return clear();
      }
      if (a.type === "decline") {
        clear();
        return drawCard(c, seat);
      }
      break;
    case "meeting":
      if (a.type === "attend") {
        const co = pend.company;
        buyShares(c, seat, co, 1, priceAt(co, s.needle));
        const roll = die(c);
        const received = Math.min(roll * p!.shares[co], supplyLeft(s, co));
        p!.shares[co] += received;
        c.ev.push({ type: "meeting", seat, company: co, roll, received });
        return clear();
      }
      if (a.type === "decline") {
        clear();
        if (HOUSE_RULES.meetingDeclineDrawsCard) drawCard(c, seat);
        return;
      }
      break;
    case "deed":
      if (a.type === "buyDeed") {
        const price = DEEDS[pend.deed].price;
        if (p!.cash < price) fail("cash", "not enough cash");
        p!.cash -= price;
        s.deeds[pend.deed].owner = seat;
        c.ev.push({ type: "deedBought", seat, deed: pend.deed, price, auction: false });
        return clear();
      }
      if (a.type === "decline") {
        clear();
        return startAuction(c, { kind: "deed", deed: pend.deed }, seat);
      }
      break;
    case "trophyShop":
      if (a.type === "buyTrophy") {
        if (!isTrophyId(a.trophy) || !s.trophyPool.includes(a.trophy)) fail("bad_trophy", "that trophy is not for sale");
        if (p!.cash < TROPHY_PRICE) fail("cash", "not enough cash");
        p!.cash -= TROPHY_PRICE;
        s.trophyPool = s.trophyPool.filter((t) => t !== a.trophy);
        p!.trophies.push(a.trophy);
        c.ev.push({ type: "trophyBought", seat, trophy: a.trophy, price: TROPHY_PRICE, auction: false });
        return clear();
      }
      if (a.type === "decline") {
        clear();
        return startAuction(c, { kind: "trophy", trophy: s.trophyPool[0] }, seat);
      }
      break;
    case "openMarket":
      if (a.type === "buyShares") {
        if (!isCompanyId(a.company)) fail("bad_company", "unknown company");
        buyShares(c, seat, a.company, a.shares, priceAt(a.company, s.needle));
        return setPending(c, { ...pend, purchases: pend.purchases + 1 });
      }
      if (a.type === "done" || a.type === "decline") return clear();
      break;
    case "cheapBuy":
      if (a.type === "buyShares") {
        if (a.company !== pend.company) fail("bad_company", "wrong company");
        buyShares(c, seat, pend.company, a.shares, pend.price);
        return clear();
      }
      if (a.type === "decline" || a.type === "done") return clear();
      break;
    case "showdown":
      if (a.type === "challenge") {
        const opps = parseOpponents(s, seat, a.opponents);
        if (!isInt(a.stake) || a.stake < 1 || a.stake > p!.cash) fail("bad_stake", "stake must be between 1 and your cash");
        clear();
        const winner = rollOff(c, [seat, ...opps], 1, "showdown");
        for (const q of [seat, ...opps]) if (q !== winner) addDebt(c, q, winner, a.stake, "wager", false);
        return;
      }
      if (a.type === "decline") return clear();
      break;
    case "highRoller":
      if (a.type === "bankBet") {
        if (!isInt(a.stake) || a.stake < 1 || a.stake > p!.cash) fail("bad_stake", "stake must be between 1 and your cash");
        clear();
        const rounds: { seat: number | "bank"; roll: number }[][] = [];
        let mine = 0;
        let bank = 0;
        while (mine === bank) {
          mine = die(c) + die(c);
          bank = die(c) + die(c);
          rounds.push([{ seat, roll: mine }, { seat: "bank", roll: bank }]);
        }
        const won = mine > bank;
        c.ev.push({ type: "rolls", context: "bank", rolls: rounds, winner: won ? seat : "bank" });
        if (won) {
          p!.cash += a.stake;
          c.ev.push({ type: "gain", seat, amount: a.stake, reason: "bet" });
        } else {
          p!.cash -= a.stake;
          s.jar += a.stake;
          c.ev.push({ type: "paid", from: seat, to: "jar", amount: a.stake, reason: "wager" });
        }
        return;
      }
      if (a.type === "challenge") {
        const opps = parseOpponents(s, seat, a.opponents);
        if (!isInt(a.stake) || a.stake < 1 || a.stake > p!.cash) fail("bad_stake", "stake must be between 1 and your cash");
        c.ev.push({ type: "wagerOffer", from: seat, to: opps, stake: a.stake });
        clear();
        return nextWager(c, { kind: "wager", seat, from: seat, stake: a.stake, queue: opps, accepted: [] });
      }
      if (a.type === "decline") return clear();
      break;
    case "wager":
      if (a.type === "respond") {
        if (typeof a.accept !== "boolean") fail("bad_action", "accept must be true or false");
        c.ev.push({ type: "wagerResponse", seat, accept: a.accept });
        clear();
        return nextWager(c, { ...pend, accepted: a.accept ? [...pend.accepted, seat] : pend.accepted });
      }
      break;
    case "auction":
      if (a.type === "bid") {
        if (!isInt(a.amount) || a.amount < minBid(pend)) fail("bad_bid", `bid at least ${minBid(pend)}`);
        if (a.amount > p!.cash) fail("cash", "not enough cash");
        c.ev.push({ type: "bid", seat, amount: a.amount });
        clear();
        return nextBidder(c, { ...pend, high: a.amount, leader: seat });
      }
      if (a.type === "pass") {
        c.ev.push({ type: "auctionPass", seat });
        clear();
        return nextBidder(c, { ...pend, active: pend.active.filter((x) => x !== seat) });
      }
      break;
    case "cardChoice":
      if (a.type === "choose") {
        if (!pend.options.includes(a.option)) fail("bad_option", "not an option for this card");
        c.ev.push({ type: "choice", seat, option: a.option });
        clear();
        if (a.option === "pay") addDebt(c, seat, "jar", pend.amount, "fine", true);
        else if (a.option === "skip") p!.skipTurns++;
        else if (a.option === "penance") startDare(c, seat, "pushUp", pend.card, [seat], "penance", pend.amount, "pay");
        else startDare(c, seat, "oneFootAnthem", pend.card, [seat], "penance", 0, "skip");
        return;
      }
      break;
    case "pickOpponents":
      if (a.type === "challenge") {
        const opps = parseOpponents(s, seat, a.opponents);
        if (pend.rule === "one" && opps.length !== 1) fail("bad_opponents", "pick exactly one opponent");
        if (pend.rule === "oneOrAll" && opps.length !== 1 && opps.length !== s.config.numPlayers - 1) fail("bad_opponents", "pick one opponent or all of them");
        const max = MINIGAMES[pend.dare].maxPlayers;
        if (opps.length + 1 > max) fail("bad_opponents", "too many players for this game");
        clear();
        const stake = (CARDS[pend.card].effect as { stake: number }).stake;
        return startDare(c, seat, pend.dare, pend.card, [seat, ...opps], "duel", stake, null);
      }
      break;
    case "pickCompany":
      if (a.type === "pickCompany") {
        clear();
        if (a.company === null) return;
        if (!isCompanyId(a.company) || p!.shares[a.company] === 0) fail("bad_company", "pick a company you hold");
        const co = a.company;
        if (CARDS[pend.card].effect.type === "coinFlip") {
          const heads = rand(c) < 0.5;
          const before = p!.shares[co];
          if (heads) p!.shares[co] = 0;
          else p!.shares[co] += Math.min(before, supplyLeft(s, co));
          c.ev.push({ type: "coinFlip", seat, company: co, heads, shares: p!.shares[co] - before });
        } else sellShares(c, seat, co, p!.shares[co], highestPrice(co), true);
        return;
      }
      break;
    case "pickSpace":
      if (a.type === "pickSpace") {
        if (!isInt(a.space) || a.space < 0 || a.space >= BOARD_SIZE) fail("bad_space", "pick a board space");
        clear();
        p!.pos = a.space;
        c.ev.push({ type: "teleport", seat, to: a.space });
        if (HOUSE_RULES.jetpackResolvesSpace) arrive(c, seat, a.space);
        return;
      }
      break;
    case "pickDirection":
      if (a.type === "pickDirection") {
        if (a.dir !== "up" && a.dir !== "down") fail("bad_dir", "up or down");
        clear();
        return moveTheNeedle(c, a.dir === "up" ? pend.amount : -pend.amount);
      }
      break;
    case "raise": {
      const d = pend.debt;
      const waive = d.waivable && hasLoophole(p!);
      if (a.type === "useLoophole") {
        if (!waive) fail("no_card", "no Loophole for this debt");
        returnKeeper(c, seat, "loophole");
        c.ev.push({ type: "keeperUsed", seat, card: "loophole" }, { type: "waived", seat, amount: d.amount, reason: d.reason });
        return clear();
      }
      if (a.type === "pay") {
        if (p!.cash < d.amount) fail("cash", "raise more cash first");
        clear();
        return payDebt(c, d);
      }
      if (a.type === "sellStock") {
        if (!isCompanyId(a.company)) fail("bad_company", "unknown company");
        sellShares(c, seat, a.company, a.shares, lowestPrice(a.company), true);
      } else if (a.type === "mortgage") {
        voluntary(c, seat, a);
      } else if (a.type === "hock") {
        if (!isTrophyId(a.trophy) || !p!.trophies.includes(a.trophy) || p!.hocked.includes(a.trophy)) fail("bad_trophy", "you cannot hock that");
        p!.hocked.push(a.trophy);
        p!.cash += TROPHY_HOCK_VALUE;
        c.ev.push({ type: "hocked", seat, trophy: a.trophy });
      } else break;
      if (!waive && p!.cash >= d.amount) {
        clear();
        payDebt(c, d);
      }
      return;
    }
    case "pill":
      if (a.type === "swallow") {
        const amount = pillAmount(s, seat);
        clear();
        bankrupt(c, seat);
        s.players[seat].pillUsed = true;
        surrender(c, pend.declarer, amount);
        c.ev.push({ type: "pill", seat, declarer: pend.declarer, amount, declarerWorth: netWorth(s, pend.declarer) });
        s.todo.push({ k: "pillNext", declarer: pend.declarer, queue: pend.queue, resume: pend.resume });
        return;
      }
      if (a.type === "pass") {
        c.ev.push({ type: "pillPass", seat });
        clear();
        s.todo.push({ k: "pillNext", declarer: pend.declarer, queue: pend.queue, resume: pend.resume });
        return;
      }
      break;
    case "dare":
      if (a.type === "dareResult") {
        const dare = pend.dare;
        if (!Array.isArray(a.winners)) fail("bad_winners", "winners must be a list of seats");
        const winners: number[] = [];
        for (const w of a.winners) {
          if (!isInt(w) || !dare.participants.includes(w) || winners.includes(w)) fail("bad_winners", "winners must be distinct participants");
          winners.push(w);
        }
        const losers = dare.participants.filter((q) => !winners.includes(q));
        c.ev.push({ type: "dareEnd", dareId: dare.id, kind: dare.kind, winners, losers });
        clear();
        if (dare.mode === "duel") {
          if (winners.length && losers.length) for (const l of losers) for (const w of winners) addDebt(c, l, w, dare.stake, "dare", false);
        } else if (!winners.includes(dare.challenger)) {
          if (dare.failPenalty === "pay") addDebt(c, dare.challenger, "jar", dare.stake, "fine", true);
          else s.players[dare.challenger].skipTurns++;
        }
        return;
      }
      break;
  }
  fail("illegal", `${a.type} is not allowed now (${pend.kind})`);
}

function nextWager(c: Ctx, w: Extract<Pending, { kind: "wager" }>): void {
  const s = c.s;
  while (w.queue.length) {
    const q = w.queue[0];
    const rest = w.queue.slice(1);
    if (s.players[q].cash >= w.stake) return setPending(c, { ...w, seat: q, queue: rest });
    c.ev.push({ type: "wagerResponse", seat: q, accept: false });
    w = { ...w, queue: rest };
  }
  if (w.accepted.length === 0) return;
  const seats = [w.from, ...w.accepted];
  const winner = rollOff(c, seats, 2, "highRoller");
  for (const q of seats) {
    if (q === winner) continue;
    s.players[q].cash -= w.stake;
    s.players[winner].cash += w.stake;
    c.ev.push({ type: "paid", from: q, to: winner, amount: w.stake, reason: "wager" });
  }
}

// ---------------------------------------------------------------- entry point

/**
 * Apply `action` by `seat` (HOST = -1 for `dareResult`). Throws RuleError when illegal.
 * Never mutates `state`.
 */
export function applyAction(state: GameState, seat: number, action: Action): ApplyResult {
  if (state.phase === "gameOver") throw new RuleError("game_over", "the game is over");
  if (!state.pending) throw new RuleError("no_pending", "nothing to do");
  if (!action || typeof action !== "object" || typeof (action as { type?: unknown }).type !== "string") throw new RuleError("bad_action", "malformed action");
  if (action.type === "dareResult") {
    if (seat !== HOST) throw new RuleError("host_only", "only the host reports dare results");
  } else if (seat !== state.pending.seat) throw new RuleError("not_your_turn", "it is not your decision");
  const c: Ctx = { s: clone(state), ev: [] };
  handle(c, seat, action);
  advance(c);
  c.s.version = state.version + 1;
  return { state: c.s, events: c.ev };
}

export function isLegal(state: GameState, seat: number, action: Action): boolean {
  try {
    applyAction(state, seat, action);
    return true;
  } catch (e) {
    if (e instanceof RuleError) return false;
    throw e;
  }
}

/** Convenience for tests and tools: the option list of a pending cardChoice. */
export type { ChoiceOption };
