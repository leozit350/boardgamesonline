import { expect } from "vitest";
import { makeRng } from "../src/rng";
import {
  CHANCE_FACES, LIFE_CARDS, SPACES, SPIN_MAX, SPIN_MIN, START_SPACES, applyAction, chooseBotAction, createGame, legalActions, mulberry32, viewFor, type Action, type BotLevel, type GameState,
} from "../src";

export function fresh(numPlayers = 3, seed = 1, years = 10): GameState {
  return createGame({ numPlayers, seed, years }).state;
}

/** Deep copy patched by `patch`. */
export function setup(s: GameState, patch: (s: GameState) => void): GameState {
  const c: GameState = JSON.parse(JSON.stringify(s));
  patch(c);
  return c;
}

export function act(s: GameState, seat: number, a: Action): GameState {
  return applyAction(s, seat, a).state;
}

/** Every player has a career and stands on a START space; the turn player is about to spin. */
export function ready(numPlayers = 3, seed = 1, patch?: (s: GameState) => void): GameState {
  return setup(fresh(numPlayers, seed), (c) => {
    c.players.forEach((p) => { p.started = true; p.turns = 1; p.pos = START_SPACES[0]; p.career = 17; });
    c.pending = { kind: "turn", seat: c.turn };
    c.turnCount = 1;
    patch?.(c);
  });
}

export const spinOf = (x: number) => SPIN_MIN + Math.floor(x * (SPIN_MAX - SPIN_MIN + 1));
export const chanceOf = (x: number) => CHANCE_FACES[Math.floor(x * CHANCE_FACES.length)];
export const lottoOf = (x: number) => 1 + Math.floor(x * 10);

/** An RNG state whose draws satisfy `pred` (pred pulls draws in order with `d()`). */
export function rngWhere(pred: (d: () => number) => boolean): number {
  for (let r = 1; r < 5_000_000; r++) {
    const g = makeRng(r);
    if (pred(() => g.next())) return r;
  }
  throw new Error("no rng state found");
}

/** Make the turn player spin exactly `n`, then the CHANCE spins `chances` (in order). */
export function spin(s: GameState, n: number, chances: number[] = []): GameState {
  const r = rngWhere((d) => spinOf(d()) === n && chances.every((c) => chanceOf(d()) === c));
  return act(setup(s, (c) => { c.rngState = r; }), s.turn, { type: "spin" });
}

/** Put the turn player right before `target` (spin 1 lands on it), resolving with CHANCE spins `chances`. */
export function landOn(s: GameState, target: number, chances: number[] = [], patch?: (s: GameState) => void): GameState {
  const pred = SPACES.find((x) => x.next[0] === target) ?? SPACES.find((x) => x.next.includes(target));
  if (!pred) throw new Error("no predecessor for " + target);
  const t = setup(s, (c) => { c.players[c.turn].pos = pred.id; c.players[c.turn].cars = []; c.pending = { kind: "turn", seat: c.turn }; patch?.(c); });
  const r = spin(t, 1, chances);
  // A fork before the target: stay in the lane.
  return r.pending?.kind === "route" ? act(r, r.pending.seat, { type: "route", to: target }) : r;
}

/** Global id of the `i`-th space of `section`'s main loop. */
export const sp = (section: number, i: number) => SPACES.find((x) => x.section === section && x.lane === "main" && x.index === i)!.id;
/** Global id of the `i`-th space of `section`'s side loop. */
export const side = (section: number, i: number) => SPACES.find((x) => x.section === section && x.lane === "side" && x.index === i)!.id;
/** First space of `kind` in `section`. */
export const find = (section: number, kind: string) => SPACES.find((x) => x.section === section && x.kind === kind && SPACES.some((y) => y.next.length === 1 && y.next[0] === x.id))!.id;

export function checkInvariants(s: GameState): void {
  for (const p of s.players) {
    expect(Number.isInteger(p.money)).toBe(true);
    expect(Number.isInteger(p.life)).toBe(true);
    expect(p.step).toBeGreaterThanOrEqual(0);
    expect(p.step).toBeLessThanOrEqual(6);
    expect(p.kids).toBeLessThanOrEqual(9);
    expect(new Set(p.houses.map((h) => h.id)).size).toBe(p.houses.length);
    expect(new Set(p.cars.map((h) => h.id)).size).toBe(p.cars.length);
  }
  expect(s.deck.length + s.discard.length).toBe(LIFE_CARDS.length);
  expect(new Set([...s.deck, ...s.discard]).size).toBe(LIFE_CARDS.length);
  if (s.phase === "play") expect(s.pending).not.toBeNull();
  else expect(s.winners!.length).toBeGreaterThan(0);
}

/** Play a whole game. `levels[i]` = bot level of seat i, or "random" for random legal play. */
export function playGame(numPlayers: number, seed: number, levels: (BotLevel | "random")[], check = false, years = 10): { state: GameState; steps: number } {
  let state = createGame({ numPlayers, seed, years }).state;
  const rng = mulberry32(seed * 31 + 7);
  let steps = 0;
  while (state.phase !== "gameOver") {
    if (++steps > 20_000) throw new Error("game did not terminate");
    const seat = state.pending!.seat;
    const lv = levels[seat];
    let action: Action | null;
    if (lv === "random") {
      const as = legalActions(state, seat);
      action = as[Math.floor(rng() * as.length)];
    } else action = chooseBotAction(viewFor(state, seat), lv, rng);
    expect(action).not.toBeNull();
    state = applyAction(state, seat, action!).state;
    if (check) checkInvariants(state);
  }
  return { state, steps };
}
