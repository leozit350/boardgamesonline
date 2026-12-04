// Art turn engine: createGame / applyAction. Pure: applyAction clones its input and returns a new
// state plus the events that explain the change. The engine never reads the clock: every action
// takes the caller's `now` (ms epoch) so auctions can be timed deterministically.

import type { AcquiredVia, Action, ApplyResult, Auction, GameConfig, GameEvent, GameState, Pending, PlayerState } from "./types";
import { HOST } from "./types";
import { clone } from "./clone";
import { makeRng, shuffle } from "./rng";
import { BOARD_SIZE, SPACES } from "./board";
import { VALUE_CARDS, VALUE_CARD_COUNT } from "./cards";
import {
  AUCTION_EXTEND_MS, AUCTION_MIN_OPEN, AUCTION_MIN_RAISE, AUCTION_OPEN_MS, LOG_SIZE, MAX_PLAYERS, MAX_TURNS, MIN_PLAYERS,
  PAINTING_COUNT, STARTING_CASH,
} from "./constants";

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

export function createGame(config: GameConfig): ApplyResult {
  const n = config.numPlayers;
  if (!isInt(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) fail("bad_config", `${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  if (!isInt(config.seed)) fail("bad_config", "seed must be an integer");
  const rng = makeRng(config.seed);
  const bank = shuffle(Array.from({ length: PAINTING_COUNT }, (_, i) => i), rng.next);
  const deck = shuffle(Array.from({ length: VALUE_CARD_COUNT }, (_, i) => i), rng.next);
  const players: PlayerState[] = [];
  for (let i = 0; i < n; i++) {
    const painting = bank.shift()!;
    const card = deck.shift()!;
    players.push({
      cash: STARTING_CASH,
      pos: Math.floor(rng.next() * BOARD_SIZE),
      paintings: [{ painting, card, via: "start", price: 0 }],
      knows: [painting],
    });
  }
  const first = Math.floor(rng.next() * n);
  const state: GameState = {
    config: { numPlayers: n, seed: config.seed, maxTurns: config.maxTurns ?? MAX_TURNS },
    phase: "play",
    players,
    bank,
    deck,
    revealed: [],
    removedPaintings: [],
    turn: first,
    turnCount: 1,
    lastRoll: null,
    pending: { kind: "roll", seat: first },
    nextAuctionId: 1,
    ledger: { bankPaid: 0, bankReceived: 0 },
    log: [],
    winners: null,
    scores: null,
    endReason: null,
    rngState: rng.state,
    version: 0,
  };
  const events: GameEvent[] = [
    { type: "gameStart", first, positions: players.map((p) => p.pos), paintings: players.map((p) => p.paintings.map((h) => h.painting)) },
    { type: "turnStart", seat: first, turnCount: 1 },
  ];
  state.log = events.slice();
  return { state, events };
}

// ---------------------------------------------------------------- queries (work on GameState or PlayerView)

interface AuctionTable {
  pending: Pending | null;
  players: { cash: number }[];
  phase: "play" | "gameOver";
}

/** Smallest legal bid in an auction right now. */
export function minBid(a: Auction): number {
  return a.highBidder === null ? AUCTION_MIN_OPEN : a.highBid + AUCTION_MIN_RAISE;
}

/** Seats that may still bid in the current auction: eligible, not passed, not the high bidder, cash >= minBid. */
export function auctionActors(t: AuctionTable): number[] {
  const p = t.pending;
  if (t.phase !== "play" || !p || p.kind !== "auction") return [];
  const a = p.auction;
  const need = minBid(a);
  return a.eligible.filter((s) => !a.passed.includes(s) && s !== a.highBidder && t.players[s].cash >= need);
}

/** Seats that may act now. For an auction: auctionActors (the HOST may also close it once now >= endsAt). */
export function toAct(t: AuctionTable): number[] {
  if (t.phase !== "play" || !t.pending) return [];
  if (t.pending.kind === "auction") return auctionActors(t);
  return [t.pending.seat];
}

/** Final score of a seat: cash + value of every painting held (forgery 0). */
export function scoreOf(s: GameState, seat: number): number {
  const p = s.players[seat];
  return p.cash + p.paintings.reduce((a, h) => a + VALUE_CARDS[h.card], 0);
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
function leftOf(s: GameState, seat: number): number {
  return (seat + 1) % s.config.numPlayers;
}
function othersFrom(s: GameState, seat: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < s.config.numPlayers; i++) out.push((seat + i) % s.config.numPlayers);
  return out;
}
function learn(p: PlayerState, painting: number): void {
  if (!p.knows.includes(painting)) p.knows.push(painting);
}

/** Top value card; reshuffles the revealed cards into a new deck if needed (HOUSE RULE). */
function drawCard(c: Ctx): number {
  const s = c.s;
  if (s.deck.length === 0) {
    const cards = s.revealed.map((r) => r.card);
    if (cards.length === 0) throw new Error("no value cards left");
    s.deck = shuffle(cards, () => rand(c));
    s.revealed = [];
    emit(c, { type: "reshuffle", cards: cards.length });
  }
  return s.deck.shift()!;
}

/** Give the top bank painting + top value card to `seat` for `price` (paid to the bank). */
function takeFromBank(c: Ctx, seat: number, price: number, via: AcquiredVia): void {
  const s = c.s;
  const p = s.players[seat];
  const painting = s.bank.shift()!;
  const card = drawCard(c);
  p.cash -= price;
  s.ledger.bankReceived += price;
  p.paintings.push({ painting, card, via, price });
  learn(p, painting);
  emit(c, { type: "acquired", seat, painting, price, from: "bank", via });
}

/** Move a painting (with its card) from one player to another for `price` (paid to the seller). */
function transfer(c: Ctx, from: number, to: number, painting: number, price: number, via: AcquiredVia): void {
  const s = c.s;
  const seller = s.players[from];
  const buyer = s.players[to];
  const i = seller.paintings.findIndex((h) => h.painting === painting);
  const h = seller.paintings.splice(i, 1)[0];
  buyer.cash -= price;
  seller.cash += price;
  buyer.paintings.push({ painting, card: h.card, via, price });
  learn(buyer, painting);
  emit(c, { type: "acquired", seat: to, painting, price, from, via });
}

/** Sell to the bank: painting and card leave the game, value revealed. price null = the card's value. */
function sellToBank(c: Ctx, seat: number, painting: number, price: number | null): void {
  const s = c.s;
  const p = s.players[seat];
  const i = p.paintings.findIndex((h) => h.painting === painting);
  const h = p.paintings.splice(i, 1)[0];
  const value = VALUE_CARDS[h.card];
  const paid = price ?? value;
  p.cash += paid;
  s.ledger.bankPaid += paid;
  s.revealed.push({ card: h.card, value, painting, seat, forced: price !== null });
  s.removedPaintings.push(painting);
  emit(c, { type: "sold", seat, painting, price: paid, value, forced: price !== null });
}

// ---------------------------------------------------------------- flow

function endTurn(c: Ctx): void {
  const s = c.s;
  s.pending = null;
  if (s.bank.length === 0) return endGame(c, "bankEmpty");
  if (s.turnCount >= s.config.maxTurns) return endGame(c, "turnLimit");
  s.turn = leftOf(s, s.turn);
  s.turnCount++;
  s.lastRoll = null;
  emit(c, { type: "turnStart", seat: s.turn, turnCount: s.turnCount });
  s.pending = { kind: "roll", seat: s.turn };
}

function endGame(c: Ctx, reason: "bankEmpty" | "turnLimit"): void {
  const s = c.s;
  s.phase = "gameOver";
  s.pending = null;
  const scores = s.players.map((_, i) => scoreOf(s, i));
  const best = Math.max(...scores);
  s.scores = scores;
  s.winners = scores.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
  s.endReason = reason;
  emit(c, {
    type: "gameOver",
    reason,
    winners: s.winners.slice(),
    scores: scores.slice(),
    cash: s.players.map((p) => p.cash),
    holdings: s.players.flatMap((p, seat) => p.paintings.map((h) => ({ seat, painting: h.painting, value: VALUE_CARDS[h.card] }))),
  });
}

function roll(c: Ctx, seat: number): void {
  const s = c.s;
  const d: [number, number] = [die(c), die(c)];
  const total = d[0] + d[1];
  s.lastRoll = d;
  emit(c, { type: "dice", seat, dice: d, total });
  const p = s.players[seat];
  const from = p.pos;
  const path: number[] = [];
  for (let i = 1; i <= total; i++) path.push((from + i) % BOARD_SIZE);
  p.pos = path[path.length - 1];
  emit(c, { type: "move", seat, from, to: p.pos, path });
  resolveSpace(c, seat);
}

function resolveSpace(c: Ctx, seat: number): void {
  const s = c.s;
  const p = s.players[seat];
  const sp = SPACES[p.pos];
  emit(c, sp.amount === undefined ? { type: "landed", seat, space: sp.index, kind: sp.kind } : { type: "landed", seat, space: sp.index, kind: sp.kind, amount: sp.amount });
  const nothing = (reason: "noPaintings" | "bankEmpty" | "cannotAfford" | "noTargets") => {
    emit(c, { type: "nothing", seat, reason });
    endTurn(c);
  };
  switch (sp.kind) {
    case "collect":
      p.cash += sp.amount!;
      s.ledger.bankPaid += sp.amount!;
      emit(c, { type: "collect", seat, amount: sp.amount! });
      return endTurn(c);
    case "bankAuction":
      if (s.bank.length === 0) return nothing("bankEmpty");
      return openAuction(c, { source: "bank", owner: null, painting: s.bank[0], reason: "bankAuction", eligible: othersFrom(s, seat).concat(seat) });
    case "privateAuction":
      if (p.paintings.length === 0) return nothing("noPaintings");
      if (p.paintings.length === 1) return openPrivate(c, seat, p.paintings[0].painting);
      s.pending = { kind: "pickPainting", seat: leftOf(s, seat), owner: seat };
      return;
    case "buyFromBank":
      if (s.bank.length === 0) return nothing("bankEmpty");
      if (p.cash < sp.amount!) {
        emit(c, { type: "nothing", seat, reason: "cannotAfford" });
        return openAuction(c, { source: "bank", owner: null, painting: s.bank[0], reason: "buyFromBank", eligible: othersFrom(s, seat) });
      }
      s.pending = { kind: "buyOffer", seat, price: sp.amount! };
      return;
    case "maySell":
      if (p.paintings.length === 0) return nothing("noPaintings");
      s.pending = { kind: "maySell", seat };
      return;
    case "buyFromPlayer":
      if (p.cash < sp.amount!) return nothing("cannotAfford");
      if (!othersFrom(s, seat).some((o) => s.players[o].paintings.length > 0)) return nothing("noTargets");
      s.pending = { kind: "buyFromPlayer", seat, price: sp.amount! };
      return;
    case "forcedSale":
      if (p.paintings.length === 0) return nothing("noPaintings");
      if (p.paintings.length === 1) {
        sellToBank(c, seat, p.paintings[0].painting, sp.amount!);
        return endTurn(c);
      }
      s.pending = { kind: "forcedSale", seat, price: sp.amount! };
      return;
    case "inherit":
      if (s.bank.length === 0) return nothing("bankEmpty");
      takeFromBank(c, seat, 0, "inherit");
      return endTurn(c);
  }
}

// ---------------------------------------------------------------- auctions

function openPrivate(c: Ctx, owner: number, painting: number): void {
  openAuction(c, { source: "private", owner, painting, reason: "privateAuction", eligible: othersFrom(c.s, owner) });
}

function openAuction(c: Ctx, o: Pick<Auction, "source" | "owner" | "painting" | "reason" | "eligible">): void {
  const s = c.s;
  const auction: Auction = {
    id: s.nextAuctionId++,
    painting: o.painting,
    source: o.source,
    owner: o.owner,
    roller: s.turn,
    reason: o.reason,
    eligible: o.eligible.slice(),
    passed: [],
    highBid: 0,
    highBidder: null,
    bids: 0,
    openedAt: c.now,
    endsAt: c.now + AUCTION_OPEN_MS,
  };
  s.pending = { kind: "auction", auction };
  emit(c, { type: "auctionStart", auction: clone(auction) });
  maybeEarlyClose(c);
}

function maybeEarlyClose(c: Ctx): void {
  if (auctionActors(c.s).length === 0) closeAuction(c);
}

function closeAuction(c: Ctx): void {
  const s = c.s;
  const a = (s.pending as Extract<Pending, { kind: "auction" }>).auction;
  const w = a.highBidder;
  if (w !== null) {
    if (a.source === "bank") takeFromBank(c, w, a.highBid, "bankAuction");
    else transfer(c, a.owner!, w, a.painting, a.highBid, "privateAuction");
  }
  emit(c, { type: "auctionEnd", auctionId: a.id, painting: a.painting, source: a.source, owner: a.owner, winner: w, price: w === null ? 0 : a.highBid });
  endTurn(c);
}

// ---------------------------------------------------------------- actions

function ownPainting(p: PlayerState, painting: unknown): void {
  if (!isInt(painting) || !p.paintings.some((h) => h.painting === painting)) fail("bad_painting", "not one of the paintings you can choose");
}

function handle(c: Ctx, seat: number, a: Action): void {
  const s = c.s;
  const pend = s.pending!;
  if (pend.kind === "auction") {
    const au = pend.auction;
    if (a.type === "closeAuction") {
      if (seat !== HOST) fail("host_only", "only the host closes auctions");
      if (c.now < au.endsAt) fail("too_early", "the auction is still running");
      return closeAuction(c);
    }
    if (!au.eligible.includes(seat)) fail("not_eligible", "you may not bid in this auction");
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
      au.endsAt = Math.max(au.endsAt, c.now + AUCTION_EXTEND_MS);
      emit(c, { type: "bid", auctionId: au.id, seat, amount: a.amount, endsAt: au.endsAt });
      return maybeEarlyClose(c);
    }
    if (a.type === "pass") {
      if (seat === au.highBidder) fail("already_high", "the high bidder cannot drop out");
      au.passed.push(seat);
      emit(c, { type: "pass", auctionId: au.id, seat });
      return maybeEarlyClose(c);
    }
    return fail("bad_action", "bid or pass");
  }
  if (a.type === "closeAuction") fail("no_auction", "no auction is running");
  if (seat !== pend.seat) fail("not_your_turn", "it is not your decision");
  const p = s.players[seat];
  switch (pend.kind) {
    case "roll":
      if (a.type !== "roll") break;
      return roll(c, seat);
    case "buyOffer":
      if (a.type === "buy") {
        if (p.cash < pend.price) fail("cash", "not enough cash");
        takeFromBank(c, seat, pend.price, "buyFromBank");
        return endTurn(c);
      }
      if (a.type === "decline") {
        emit(c, { type: "declined", seat, kind: "buyOffer" });
        return openAuction(c, { source: "bank", owner: null, painting: s.bank[0], reason: "buyFromBank", eligible: othersFrom(s, seat) });
      }
      break;
    case "maySell":
      if (a.type === "sell") {
        ownPainting(p, a.painting);
        sellToBank(c, seat, a.painting, null);
        return endTurn(c);
      }
      if (a.type === "decline") {
        emit(c, { type: "declined", seat, kind: "maySell" });
        return endTurn(c);
      }
      break;
    case "forcedSale":
      if (a.type === "sell") {
        ownPainting(p, a.painting);
        sellToBank(c, seat, a.painting, pend.price);
        return endTurn(c);
      }
      break;
    case "buyFromPlayer":
      if (a.type === "buyFrom") {
        const owner = s.players.findIndex((q, i) => i !== seat && isInt(a.painting) && q.paintings.some((h) => h.painting === a.painting));
        if (owner < 0) fail("bad_painting", "pick a painting owned by another player");
        if (p.cash < pend.price) fail("cash", "not enough cash");
        transfer(c, owner, seat, a.painting, pend.price, "buyFromPlayer");
        return endTurn(c);
      }
      if (a.type === "decline") {
        emit(c, { type: "declined", seat, kind: "buyFromPlayer" });
        return endTurn(c);
      }
      break;
    case "pickPainting":
      if (a.type === "pick") {
        ownPainting(s.players[pend.owner], a.painting);
        emit(c, { type: "picked", seat, owner: pend.owner, painting: a.painting });
        return openPrivate(c, pend.owner, a.painting);
      }
      break;
  }
  fail("bad_action", `action ${String((a as { type?: unknown }).type)} is not allowed now (${pend.kind})`);
}

/**
 * Apply one action. `seat` is the acting seat (HOST for closeAuction). `now` is the caller's clock
 * in ms (any monotonic epoch); it times auctions and is required for every action. Throws RuleError
 * when the action is illegal; the input state is never modified.
 */
export function applyAction(state: GameState, seat: number, action: Action, now: number): ApplyResult {
  if (state.phase === "gameOver") fail("game_over", "the game is over");
  if (!state.pending) fail("no_pending", "nothing to do");
  if (!action || typeof action !== "object" || typeof (action as { type?: unknown }).type !== "string") fail("bad_action", "malformed action");
  if (typeof now !== "number" || !Number.isFinite(now)) fail("bad_time", "now must be a number");
  // The log is append-only and its entries are never mutated, so it is shared instead of deep-copied.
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
 * The action the controller applies when a seat times out (or HOST when an auction's clock ran out):
 * roll; decline buy offers / may-sell / buy-from-player; forced sale of the lowest-value painting
 * (forgery first); a pseudo-random pick for the left neighbour (deterministic from the state);
 * pass in an auction; closeAuction for HOST. null when that seat has nothing to do.
 */
export function defaultAction(state: GameState, seat: number): Action | null {
  const p = state.pending;
  if (state.phase !== "play" || !p) return null;
  if (p.kind === "auction") {
    if (seat === HOST) return { type: "closeAuction" };
    return auctionActors(state).includes(seat) ? { type: "pass" } : null;
  }
  if (seat !== p.seat) return null;
  switch (p.kind) {
    case "roll": return { type: "roll" };
    case "buyOffer": case "maySell": case "buyFromPlayer": return { type: "decline" };
    case "forcedSale": {
      const hs = state.players[seat].paintings.slice().sort((a, b) => VALUE_CARDS[a.card] - VALUE_CARDS[b.card]);
      return { type: "sell", painting: hs[0].painting };
    }
    case "pickPainting": {
      const hs = state.players[p.owner].paintings;
      const r = makeRng((state.rngState ^ Math.imul(state.version + 1, 0x9e3779b1)) | 0).next();
      return { type: "pick", painting: hs[Math.floor(r * hs.length)].painting };
    }
  }
}
