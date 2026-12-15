import { expect } from "vitest";
import {
  BOARDS, CORNERS, DEEDS, HOST, TRACK_LENGTH, VARIANT_RULES, applyAction, chooseBotAction, createGame, defaultAction, deedIndex, mulberry32, pieces, timedEndsAt, toAct, viewFor,
  type Action, type BotLevel, type GameEvent, type GameState, type Level, type Variant,
} from "../src";
import { makeRng } from "../src/rng";

export const T0 = 1_700_000_000_000;

/** A fresh game; the first player is seat 0 (the seed is searched until the random first seat is 0). */
export function newGame(n: number, variant: Variant = "deluxe", extra: { rounds?: number } = {}): GameState {
  for (let seed = 1; seed < 500; seed++) {
    const s = createGame({ numPlayers: n, seed, variant, ...extra }).state;
    if (s.turn === 0) return s;
  }
  throw new Error("no seed");
}

/** Set a player's cash and keep the money ledger balanced. */
export function setCash(s: GameState, seat: number, cash: number): void {
  const diff = cash - s.players[seat].cash;
  if (diff > 0) s.ledger.out += diff; else s.ledger.in -= diff;
  s.players[seat].cash = cash;
}

export const d = (id: string): number => deedIndex(id);

/** Put the deed in a player's hands. */
export function give(s: GameState, seat: number, ...ids: string[]): void {
  for (const id of ids) s.props[d(id)].owner = seat;
}

/** Place a player on a level at a track index. */
export function place(s: GameState, seat: number, level: Level, idx: number): void {
  s.players[seat].level = level;
  s.players[seat].idx = idx;
}

/** Index of a deed on its board. */
export function idxOf(id: string): number {
  const i = d(id);
  return BOARDS[DEEDS[i].level].findIndex((x) => x.kind === "deed" && x.deed === i);
}

/** Set the RNG so the next two dice are a and b. */
export function dice(s: GameState, a: number, b: number): void {
  for (let seed = 0; seed < 2_000_000; seed++) {
    const r = makeRng(seed);
    const x = 1 + Math.floor(r.next() * 6);
    const y = 1 + Math.floor(r.next() * 6);
    if (x === a && y === b) { s.rngState = seed; return; }
  }
  throw new Error("no rng state");
}

export function act(s: GameState, seat: number, a: Action, now = T0): { state: GameState; events: GameEvent[] } {
  return applyAction(s, seat, a, now);
}

/** Roll with forced dice and return the new state. */
export function rollWith(s: GameState, a: number, b: number): { state: GameState; events: GameEvent[] } {
  dice(s, a, b);
  return applyAction(s, s.turn, { type: "roll" }, T0);
}

export function throws(fn: () => unknown, code?: string): void {
  try {
    fn();
  } catch (e) {
    if (code) expect((e as { code?: string }).code).toBe(code);
    return;
  }
  throw new Error("expected a RuleError" + (code ? ` ${code}` : ""));
}

/** Total of every player's cash plus what the bank owes: must stay equal to the start money. */
export function checkInvariants(s: GameState): void {
  const V = VARIANT_RULES[s.config.variant];
  const total = s.players.reduce((a, p) => a + p.cash, 0);
  expect(total).toBe(V.startCash * s.config.numPlayers + s.ledger.out - s.ledger.in);
  expect(s.lottery).toBeGreaterThanOrEqual(0);
  const used = { gas: 0, mall: 0, sky: 0 };
  s.props.forEach((p, i) => {
    if (p.owner !== null) {
      expect(s.players[p.owner].alive, `deed ${i} owned by a bankrupt player`).toBe(true);
      expect(DEEDS[i].level).toBeLessThanOrEqual(V.levels);
    }
    if (p.b > 0) {
      expect(DEEDS[i].kind).toBe("city");
      expect(p.owner).not.toBeNull();
      expect(p.mortgaged).toBe(false);
    }
    const pc = pieces(p.b);
    used.gas += pc.gas; used.mall += pc.mall; used.sky += pc.sky;
  });
  expect(s.supply.gas + used.gas).toBe(V.gas);
  expect(s.supply.mall + used.mall).toBe(V.mall);
  expect(s.supply.sky + used.sky).toBe(V.sky);
  s.players.forEach((p) => {
    expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(p.level).toBeLessThanOrEqual(V.levels);
    expect(p.idx).toBeLessThan(TRACK_LENGTH[p.level]);
    if (p.line !== null) {
      expect(p.level).toBe(1);
      expect(p.idx).toBe(CORNERS[1].rentcar);
    }
    if (!p.alive) expect(p.cash).toBe(0);
  });
}

export interface PlayResult { state: GameState; steps: number; trades: number }

/** Bots (or random legal actions when level is "random") play a whole game. */
export function playGame(n: number, seed: number, levels: (BotLevel | "random")[], variant: Variant, rounds: number, maxSteps = 60_000): PlayResult {
  let s = createGame({ numPlayers: n, seed, variant, rounds }).state;
  const rng = mulberry32(seed * 7 + 1);
  let now = T0;
  let steps = 0;
  while (s.phase === "play" && steps < maxSteps) {
    steps++;
    now += 100;
    const seat = toAct(s)[0];
    const lv = levels[seat % levels.length];
    let a: Action | null;
    if (lv === "random") {
      const d0 = defaultAction(s, seat)!;
      a = rng() < 0.5 ? d0 : (chooseBotAction(viewFor(s, seat), "normal", rng) ?? d0);
    } else a = chooseBotAction(viewFor(s, seat), lv, rng);
    if (a === null) {
      const end = timedEndsAt(s.pending);
      if (end === null) throw new Error("bot returned null with no timer: " + JSON.stringify(s.pending));
      s = applyAction(s, HOST, { type: "timeUp" }, end).state;
    } else s = applyAction(s, seat, a, now).state;
    if (steps % 50 === 0) checkInvariants(s);
  }
  checkInvariants(s);
  return { state: s, steps, trades: 0 };
}
