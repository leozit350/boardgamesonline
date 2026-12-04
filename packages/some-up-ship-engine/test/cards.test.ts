import { describe, it, expect } from "vitest";
import { CARD_IDS, HOST, createGame, chooseBotAction, viewFor, applyAction, legalActions, mulberry32, simulateDare, type GameState, type Action, type BotLevel } from "../src";
import { checkInvariants, playGame } from "./helpers";

function midGame(seed: number, n: number, stop: number): GameState[] {
  // collect states at preRoll from a random game
  const out: GameState[] = [];
  playUntil(seed, n, stop, out);
  return out;
}
function playUntil(seed: number, n: number, stop: number, out: GameState[]): GameState {
  let s: GameState = createGame({ numPlayers: n, seed }).state;
  const rng = mulberry32(seed);
  for (let i = 0; i < stop && s.phase !== "gameOver"; i++) {
    if (s.pending!.kind === "preRoll" && i % 7 === 0) out.push(JSON.parse(JSON.stringify(s)));
    s = step(s, rng);
  }
  return s;
}
function step(s: GameState, rng: () => number): GameState {
  const pend = s.pending!;
  if (pend.kind === "dare") {
    const w = simulateDare(pend.dare, pend.dare.participants.map(() => "easy" as BotLevel));
    return applyAction(s, HOST, { type: "dareResult", winners: w }).state;
  }
  const seat = (pend as any).seat ?? 0;
  const acts = legalActions(s, seat);
  if (acts.length === 0) throw new Error("no legal actions for " + pend.kind + " " + JSON.stringify(pend).slice(0, 300));
  const a = acts[Math.floor(rng() * acts.length)];
  try { return applyAction(s, seat, a).state; }
  catch (e: any) { throw new Error(`legal action rejected in ${pend.kind}: ${JSON.stringify(a)} -> ${e.message}`); }
}

let BASES: GameState[] | null = null;
function bases(): GameState[] {
  if (!BASES) {
    BASES = [];
    for (const n of [2, 3, 4]) for (const seed of [1, 2, 3]) BASES.push(...midGame(seed * 100 + n, n, 600));
  }
  return BASES;
}

describe("every Hustle card, forced in many positions", () => {
  for (const card of CARD_IDS) {
    it(card, () => {
      let tried = 0;
      const seed = 1;
      {
        const all = bases();
        for (const base of all.filter((_, i) => i % Math.max(1, Math.floor(all.length / 24)) === 0)) {
          const seat = (base.pending as any).seat;
          // put the card on top unless someone holds it
          if (!base.deck.includes(card)) continue;
          const c: GameState = JSON.parse(JSON.stringify(base));
          c.pending = { kind: "company", seat, company: "blandco" } as any;
          c.deck = [card, ...c.deck.filter((x) => x !== card)];
          c.todo = [{ k: "endLanding", seat, doubles: false }] as any;
          let s = applyAction(c, seat, { type: "decline" } as Action).state;
          const rng = mulberry32(seed + tried);
          tried++;
          for (let i = 0; i < 40 && s.phase !== "gameOver"; i++) { s = step(s, rng); checkInvariants(s); }
        }
      }
      expect(tried).toBeGreaterThan(5);
    });
  }
});

describe("Corporate Raider", () => {
  it("one raid can take several companies from one opponent, then the card is spent", () => {
    const s0 = createGame({ numPlayers: 3, seed: 9 }).state;
    const s: GameState = JSON.parse(JSON.stringify(s0));
    s.turn = 0;
    s.pending = { kind: "preRoll", seat: 0 } as any;
    s.players[0].keepers = ["raider"];
    s.deck = s.deck.filter((c) => c !== "raider");
    s.players[0].cash = 5000;
    s.players[1].shares.glitterpit = 10;
    s.players[1].shares.skyhigh = 6;
    const r = applyAction(s, 0, { type: "raid", target: 1, purchases: [{ company: "glitterpit", shares: 10 }, { company: "skyhigh", shares: 4 }] }).state;
    expect(r.players[0].shares.glitterpit).toBe(10);
    expect(r.players[0].shares.skyhigh).toBe(4);
    expect(r.players[1].shares.skyhigh).toBe(2);
    expect(r.players[0].keepers).toEqual([]);
    checkInvariants(r);
  });
  it("bots raid every profitable company of the best target in one go", () => {
    const s: GameState = JSON.parse(JSON.stringify(createGame({ numPlayers: 2, seed: 4 }).state));
    s.turn = 0;
    s.pending = { kind: "preRoll", seat: 0 } as any;
    s.players[0].keepers = ["raider"];
    s.deck = s.deck.filter((c) => c !== "raider");
    s.players[0].cash = 20000;
    s.needle = 10;
    for (const c of ["glitterpit", "tincan", "flopbuster", "blandco", "boxwell", "skyhigh"] as const) s.players[1].shares[c] = 5;
    const a = chooseBotAction(viewFor(s, 0), "normal", mulberry32(1));
    expect(a.type).toBe("raid");
    if (a.type === "raid") expect(a.purchases.length).toBeGreaterThan(1);
  });
});
