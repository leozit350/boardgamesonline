import { expect } from "vitest";
import {
  BOARD_SIZE, HOST, PAINTING_COUNT, STARTING_CASH, VALUE_CARD_COUNT, applyAction, auctionActors, chooseBotAction, createGame, legalActions,
  mulberry32, viewFor, type Action, type BotLevel, type GameState,
} from "../src";
import { makeRng } from "../src/rng";

export const T0 = 1_000_000;

export function fresh(numPlayers = 3, seed = 1): GameState {
  return createGame({ numPlayers, seed }).state;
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

/** Place the player on turn so that the next roll lands on `space` (index 0..29), then roll. */
export function rollOnto(s: GameState, space: number, now = T0): GameState {
  const r = makeRng(s.rngState);
  const total = 1 + Math.floor(r.next() * 6) + 1 + Math.floor(r.next() * 6);
  const t = setup(s, (c) => {
    c.players[c.turn].pos = (space - total + BOARD_SIZE * 2) % BOARD_SIZE;
  });
  return act(t, t.turn, { type: "roll" }, now);
}

export function checkInvariants(s: GameState): void {
  const n = s.config.numPlayers;
  let sum = 0;
  for (const p of s.players) {
    expect(Number.isInteger(p.cash)).toBe(true);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    sum += p.cash;
    for (const h of p.paintings) expect(p.knows).toContain(h.painting);
  }
  expect(sum).toBe(STARTING_CASH * n + s.ledger.bankPaid - s.ledger.bankReceived);
  const paintings = [...s.bank, ...s.removedPaintings, ...s.players.flatMap((p) => p.paintings.map((h) => h.painting))];
  expect(paintings.length).toBe(PAINTING_COUNT);
  expect(new Set(paintings).size).toBe(PAINTING_COUNT);
  const cards = [...s.deck, ...s.revealed.map((r) => r.card), ...s.players.flatMap((p) => p.paintings.map((h) => h.card))];
  expect(cards.length).toBe(VALUE_CARD_COUNT);
  expect(new Set(cards).size).toBe(VALUE_CARD_COUNT);
  expect(s.bank.length).toBe(s.deck.length);
  if (s.phase === "play") expect(s.pending).not.toBeNull();
  else expect(s.winners!.length).toBeGreaterThan(0);
}

export interface PlayResult {
  state: GameState;
  steps: number;
  auctions: number;
  timedCloses: number;
}

/**
 * Play a whole game with a simulated clock. `levels[i]` = bot level of seat i, or "random" for
 * random legal play (random players sometimes just wait, so auctions also close by the timer).
 */
export function playGame(numPlayers: number, seed: number, levels: (BotLevel | "random")[], check = false): PlayResult {
  let state = createGame({ numPlayers, seed }).state;
  const rng = mulberry32(seed * 31 + 7);
  let now = T0;
  let steps = 0;
  let timedCloses = 0;
  const auctionIds = new Set<number>();
  while (state.phase !== "gameOver") {
    if (++steps > 100_000) throw new Error("game did not terminate");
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
        if (r < 0.15) action = null; // wait
        else if (r < 0.5) action = { type: "pass" };
        else {
          const bids = legalActions(state, seat).filter((a) => a.type === "bid");
          action = bids[Math.floor(rng() * bids.length)];
        }
      } else action = chooseBotAction(viewFor(state, seat), lv, rng);
      if (action === null) {
        // nobody else acts in this model: the clock runs out
        now = pend.auction.endsAt;
        state = applyAction(state, HOST, { type: "closeAuction" }, now).state;
        timedCloses++;
      } else {
        now += 50 + Math.floor(rng() * 400);
        state = applyAction(state, seat, action, now).state;
      }
    } else {
      seat = pend.seat;
      const lv = levels[seat];
      if (lv === "random") {
        const as = legalActions(state, seat);
        action = as[Math.floor(rng() * as.length)];
      } else action = chooseBotAction(viewFor(state, seat), lv, rng);
      expect(action).not.toBeNull();
      now += 1000;
      state = applyAction(state, seat, action!, now).state;
    }
    if (check) checkInvariants(state);
  }
  return { state, steps, auctions: auctionIds.size, timedCloses };
}
