import { expect } from "vitest";
import {
  BOARD_SIZE, DISTRICTS, HAZARDS, BONUSES, HOST, LUCKY_CARDS, MAX_BLOCKS, STARTING_CASH, SUPPLY, GROUP_DISTRICTS,
  applyAction, auctionActors, chooseBotAction, createGame, legalActions, mulberry32, timedEndsAt, viewFor,
  type Action, type BotLevel, type GameState,
} from "../src";
import { makeRng } from "../src/rng";

export const T0 = 1_000_000;

/** A new game with seat 0 on turn. */
export function fresh(numPlayers = 3, seed = 1, rounds = 0): GameState {
  const s = createGame({ numPlayers, seed, rounds }).state;
  s.turn = 0;
  s.firstSeat = 0;
  s.pending = { kind: "roll", seat: 0 };
  return s;
}

/** Deep copy patched by `patch`. */
export function setup(s: GameState, patch: (s: GameState) => void): GameState {
  const c: GameState = JSON.parse(JSON.stringify(s));
  patch(c);
  return c;
}

export function act(s: GameState, seat: number, a: Action, now = T0): GameState {
  return applyAction(s, seat, a, now).state;
}

/** An rngState whose next two dice are d1, d2. */
export function rngFor(d1: number, d2: number): number {
  for (let st = 1; st < 1_000_000; st++) {
    const r = makeRng(st);
    if (1 + Math.floor(r.next() * 6) === d1 && 1 + Math.floor(r.next() * 6) === d2) return st;
  }
  throw new Error("no state");
}

/** Make the player on turn roll d1+d2 from `from`. */
export function rollFrom(s: GameState, from: number, d1: number, d2: number, now = T0): GameState {
  const t = setup(s, (c) => {
    c.players[c.turn].pos = from;
    c.rngState = rngFor(d1, d2);
  });
  return act(t, t.turn, { type: "roll" }, now);
}

/** Make the player on turn land on `space` with a non-double roll (3 + 4). */
export function landOn(s: GameState, space: number, now = T0): GameState {
  return rollFrom(s, (space - 7 + BOARD_SIZE) % BOARD_SIZE, 3, 4, now);
}

export function own(s: GameState, seat: number, ...ds: number[]): GameState {
  return setup(s, (c) => { for (const d of ds) c.districts[d].owner = seat; });
}

export function checkInvariants(s: GameState): void {
  const n = s.config.numPlayers;
  let sum = 0;
  for (const p of s.players) {
    expect(Number.isInteger(p.cash)).toBe(true);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    sum += p.cash;
    if (!p.alive) expect(p.cash).toBe(0);
  }
  expect(sum).toBe(STARTING_CASH * n + s.ledger.bankPaid - s.ledger.bankReceived);
  let rails = 0, stadiums = 0, towers = 0;
  const haz: Record<string, number> = {}, bon: Record<string, number> = {};
  s.districts.forEach((x) => {
    expect(x.res + x.ind).toBeLessThanOrEqual(MAX_BLOCKS);
    expect(x.hazard && x.bonus).toBeFalsy();
    if (x.owner !== null) expect(s.players[x.owner].alive).toBe(true);
    if (x.owner === null) expect(x.res + x.ind + x.mortgaged).toBe(0);
    if (x.railroad) rails++;
    if (x.stadium) stadiums++;
    if (x.tower) towers++;
    if (x.hazard) haz[x.hazard] = (haz[x.hazard] ?? 0) + 1;
    if (x.bonus) bon[x.bonus] = (bon[x.bonus] ?? 0) + 1;
  });
  expect(rails + s.supply.railroads).toBe(SUPPLY.railroads);
  expect(stadiums + s.supply.stadiums).toBe(SUPPLY.stadiums);
  expect(towers + s.supply.towers).toBe(SUPPLY.towers);
  for (const h of HAZARDS) expect((haz[h] ?? 0) + s.supply.hazards[h]).toBe(SUPPLY.hazards[h]);
  for (const b of BONUSES) expect((bon[b] ?? 0) + s.supply.bonuses[b]).toBe(SUPPLY.bonuses[b]);
  for (const g of GROUP_DISTRICTS) expect(g.filter((d) => s.districts[d].skyscraper).length).toBeLessThanOrEqual(1);
  const held = s.players.reduce((a, p) => a + p.exitCards + p.taxiCards + p.taxDodges, 0);
  const sky = s.districts.filter((x) => x.skyscraper).length;
  expect(sky + s.supply.skyscrapers).toBe(SUPPLY.skyscrapers);
  expect(s.districts.reduce((a, x) => a + x.res, 0)).toBeLessThanOrEqual(SUPPLY.resBlocks);
  expect(s.districts.reduce((a, x) => a + x.ind, 0)).toBeLessThanOrEqual(SUPPLY.indBlocks);
  expect(s.deck.length + held).toBe(LUCKY_CARDS.length);
  if (s.phase === "play") expect(s.pending).not.toBeNull();
  else expect(s.winners!.length).toBeGreaterThan(0);
  expect(DISTRICTS.length).toBe(s.districts.length);
}

export interface PlayResult {
  state: GameState;
  steps: number;
  auctions: number;
  timed: number;
  deals: number;
}

/**
 * Play a whole game with a simulated clock. `levels[i]` = bot level of seat i, or "random" for
 * random legal play (random players sometimes just wait, so auctions and offers also time out).
 */
export function playGame(numPlayers: number, seed: number, levels: (BotLevel | "random")[], check = false, rounds = 20): PlayResult {
  let state = createGame({ numPlayers, seed, rounds }).state;
  const rng = mulberry32(seed * 31 + 7);
  let now = T0;
  let steps = 0;
  let timed = 0;
  let deals = 0;
  const auctionIds = new Set<number>();
  while (state.phase !== "gameOver") {
    if (++steps > 200_000) throw new Error("game did not terminate");
    const pend = state.pending!;
    let seat: number;
    let action: Action | null;
    if (pend.kind === "auction") {
      auctionIds.add(pend.auction.id);
      const actors = auctionActors(state);
      expect(actors.length).toBeGreaterThan(0);
      seat = actors[Math.floor(rng() * actors.length)];
      const lv = levels[seat];
      if (lv === "random") {
        const r = rng();
        if (r < 0.15) action = null;
        else if (r < 0.6) action = { type: "pass" };
        else {
          const bids = legalActions(state, seat).filter((a) => a.type === "bid");
          action = bids[Math.floor(rng() * bids.length)];
        }
      } else action = chooseBotAction(viewFor(state, seat), lv, rng);
    } else {
      seat = pend.kind === "deal" ? pend.deal.to : pend.seat;
      const lv = levels[seat];
      if (lv === "random") {
        if (pend.kind === "deal" && rng() < 0.2) action = null;
        else {
          let as = legalActions(state, seat);
          // random players end their build phase often enough for games to finish
          if (pend.kind === "build" && rng() < 0.3) as = [{ type: "endTurn" }];
          action = as[Math.floor(rng() * as.length)];
        }
      } else action = chooseBotAction(viewFor(state, seat), lv, rng);
      if (pend.kind !== "deal") expect(action).not.toBeNull();
    }
    if (action === null) {
      now = timedEndsAt(pend)!;
      state = applyAction(state, HOST, { type: "timeUp" }, now).state;
      timed++;
    } else {
      if (action.type === "propose") deals++;
      now += 50 + Math.floor(rng() * 400);
      state = applyAction(state, seat, action, now).state;
    }
    if (check) checkInvariants(state);
  }
  return { state, steps, auctions: auctionIds.size, timed, deals };
}
