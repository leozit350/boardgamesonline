import { expect } from "vitest";
import {
  COMPANY_IDS, DEED_IDS, HOST, SHARE_SUPPLY, STORY_BLOCKS, TROPHY_IDS, applyAction, chooseBotAction, createGame, legalActions, mulberry32,
  simulateDare, viewFor, type Action, type BotLevel, type GameState,
} from "../src";

export function fresh(numPlayers = 2, seed = 1): GameState {
  return createGame({ numPlayers, seed }).state;
}

/** Deep copy with seat `seat` about to act in `pending`. */
export function setup(s: GameState, patch: (s: GameState) => void): GameState {
  const c: GameState = JSON.parse(JSON.stringify(s));
  patch(c);
  return c;
}

export function act(s: GameState, seat: number, a: Action): GameState {
  return applyAction(s, seat, a).state;
}

export function checkInvariants(s: GameState): void {
  for (const p of s.players) {
    expect(p.cash).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(p.cash)).toBe(true);
    for (const c of COMPANY_IDS) expect(p.shares[c]).toBeGreaterThanOrEqual(0);
    for (const h of p.hocked) expect(p.trophies).toContain(h);
  }
  for (const c of COMPANY_IDS) expect(s.players.reduce((a, p) => a + p.shares[c], 0)).toBeLessThanOrEqual(SHARE_SUPPLY);
  expect(DEED_IDS.reduce((a, d) => a + s.deeds[d].stories, 0)).toBeLessThanOrEqual(STORY_BLOCKS);
  const owned = s.players.flatMap((p) => p.trophies);
  expect(new Set([...owned, ...s.trophyPool]).size).toBe(TROPHY_IDS.length);
  expect(owned.length + s.trophyPool.length).toBe(TROPHY_IDS.length);
  expect(s.deck.length + s.players.reduce((a, p) => a + p.keepers.length, 0)).toBe(32);
  expect(Math.abs(s.needle)).toBeLessThanOrEqual(19);
  expect(s.jar).toBeGreaterThanOrEqual(0);
  if (s.phase === "play") expect(s.pending).not.toBeNull();
}

export interface PlayResult {
  state: GameState;
  steps: number;
  dares: number;
}

/** Play a whole game. `levels[i]` = bot level of seat i, or "random" for a random legal action. */
export function playGame(numPlayers: number, seed: number, levels: (BotLevel | "random")[], check = false): PlayResult {
  let state = createGame({ numPlayers, seed }).state;
  const rng = mulberry32(seed * 31 + 7);
  let steps = 0;
  let dares = 0;
  while (state.phase !== "gameOver") {
    if (++steps > 200_000) throw new Error("game did not terminate");
    const pend = state.pending!;
    let seat: number;
    let action: Action;
    if (pend.kind === "dare") {
      dares++;
      seat = HOST;
      const lv = pend.dare.participants.map((q) => (levels[q] === "random" ? "easy" : levels[q])) as BotLevel[];
      action = { type: "dareResult", winners: simulateDare(pend.dare, lv) };
    } else {
      seat = pend.seat;
      const lv = levels[seat];
      if (lv === "random") {
        const legal = legalActions(state, seat);
        if (legal.length === 0) throw new Error(`no legal actions for ${pend.kind}`);
        action = legal[Math.floor(rng() * legal.length)];
      } else action = chooseBotAction(viewFor(state, seat), lv, rng);
    }
    const before = state;
    state = applyAction(state, seat, action).state;
    expect(state.version).toBe(before.version + 1);
    if (check) checkInvariants(state);
  }
  return { state, steps, dares };
}

/** An rngState whose next draws give these die faces (1..6) in order. */
export function rngFor(faces: number[]): number {
  for (let st = 1; st < 5_000_000; st++) {
    let a = st | 0;
    let ok = true;
    for (const f of faces) {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      if (1 + Math.floor(r * 6) !== f) {
        ok = false;
        break;
      }
    }
    if (ok) return st;
  }
  throw new Error("no rng state found");
}

/** Seat `seat` stands on `pos` (null = home), about to roll the given dice. */
export function aboutToRoll(s: GameState, seat: number, pos: number | null, dice: number[]): GameState {
  return setup(s, (c) => {
    c.turn = seat;
    c.players[seat].pos = pos;
    c.pending = { kind: "preRoll", seat };
    c.rngState = rngFor(dice);
  });
}

/** Seat draws `card` next (via declining a company space). */
export function drawNext(s: GameState, seat: number, card: GameState["deck"][number]): GameState {
  const c = setup(s, (c) => {
    c.turn = seat;
    c.pending = { kind: "company", seat, company: "blandco" };
    c.deck = [card, ...c.deck.filter((x) => x !== card)];
    c.todo = [{ k: "endLanding", seat, doubles: false }];
  });
  return applyAction(c, seat, { type: "decline" }).state;
}
