import { describe, expect, it } from "vitest";
import {
  type Action, BOARDS, CORNERS, DEEDS, HOST, LOTTERY_SEED, PAY_DAY, STOCK_CARDS, TRACK_LENGTH, TRAVEL_CARDS, VARIANT_RULES, applyAction, buildPlan, createGame, defaultAction, legalActions,
  rentValue, utilityMult, viewFor, worth, type GameState, type Level,
} from "../src";
import { T0, act, checkInvariants, d, dice, give, idxOf, newGame, place, rollWith, setCash, throws } from "./helpers";

/** Roll a non-doubles total of 3..11. */
const roll = (s: GameState, total: number) => rollWith(s, total > 6 ? 6 : total - 1, total > 6 ? total - 6 : 1);

describe("data", () => {
  it("has the 58 deeds, three boards of 32 / 32 / 24 spaces and both decks", () => {
    expect(DEEDS.length).toBe(58);
    expect(DEEDS.filter((x) => x.kind === "city").length).toBe(44);
    expect(DEEDS.filter((x) => x.kind === "transport").length).toBe(12);
    expect(DEEDS.filter((x) => x.kind === "utility").length).toBe(2);
    expect([1, 2, 3].map((l) => BOARDS[l as Level].length)).toEqual([32, 32, 24]);
    expect(TRAVEL_CARDS.length).toBe(30);
    expect(STOCK_CARDS.length).toBe(20);
    expect(STOCK_CARDS.filter((c) => c.type === "gamble").length).toBe(6);
    expect(STOCK_CARDS.filter((c) => c.type === "bull").length).toBe(7);
    expect(STOCK_CARDS.filter((c) => c.type === "bear").length).toBe(7);
  });
  it("puts every deed on exactly one space of its own level, and the board prices match the transcription", () => {
    const seen = new Map<number, number>();
    for (const lv of [1, 2, 3] as Level[]) BOARDS[lv].forEach((sp) => { if (sp.kind === "deed") { seen.set(sp.deed, (seen.get(sp.deed) ?? 0) + 1); expect(DEEDS[sp.deed].level).toBe(lv); } });
    expect(seen.size).toBe(58);
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
    // a few prices printed on the board
    expect(DEEDS[d("new-york-wall-street")].price).toBe(680);
    expect(DEEDS[d("cable-television")].price).toBe(175);
    expect(DEEDS[d("houston-nolan-ryan-exp")].price).toBe(340);
    expect(DEEDS[d("seattle-rainier-avenue")].price).toBe(175);
    for (const x of DEEDS) if (x.kind !== "utility") expect(Math.abs(x.mortgage * 2 - x.price)).toBeLessThanOrEqual(5);
    expect(DEEDS.filter((x) => x.kind === "utility").map((x) => x.mortgage)).toEqual([100, 100]);
  });
  it("lays out the corners where the transcription has them", () => {
    for (const lv of [1, 2, 3] as Level[]) {
      const b = BOARDS[lv];
      const c = CORNERS[lv];
      expect(b[c.payday].kind).toBe("payday");
      expect(b[c.rentcar].kind).toBe("rentcar");
      expect(b[c.elevator].kind).toBe("elevator");
      expect(b[c.gamble].kind).toBe(lv === 1 ? "lotto" : lv === 2 ? "atlantic" : "vegas");
    }
    expect(BOARDS[1].filter((x) => x.kind === "travel").length).toBe(5);
    expect(BOARDS[3].filter((x) => x.kind === "travel").length).toBe(4);
  });
  it("travel cards: 6 level 1, 12 level 2 and 9 level 3 cards, plus mixed choice cards", () => {
    const only = (lv: number) => TRAVEL_CARDS.filter((c) => c.targets.every((t) => t.level === lv)).length;
    expect(only(1)).toBe(6);
    expect(only(2)).toBe(12);
    expect(only(3)).toBe(9);
    expect(TRAVEL_CARDS.filter((c) => new Set(c.targets.map((t) => t.level)).size > 1).length).toBe(3);
  });
});

describe("moving", () => {
  it("moves clockwise and pays Pay Day for passing or landing, $300 / $250 / $200 by level", () => {
    let s = newGame(3);
    place(s, 0, 1, 30);
    let r = roll(s, 5); // passes Start
    expect(r.state.players[0].idx).toBe(3);
    expect(r.state.players[0].cash).toBe(3500 + 300);
    s = newGame(3);
    place(s, 0, 1, 29);
    r = roll(s, 3); // lands exactly on Start
    expect(r.state.players[0].idx).toBe(0);
    expect(r.state.players[0].cash).toBe(3800);
    s = newGame(3);
    place(s, 0, 2, 30);
    r = roll(s, 4);
    expect(r.state.players[0].cash).toBe(3500 + PAY_DAY[2]);
    s = newGame(3);
    place(s, 0, 3, 22);
    r = roll(s, 4);
    expect(r.state.players[0].cash).toBe(3500 + PAY_DAY[3]);
  });
  it("doubles roll again with no limit; building stops after the first roll", () => {
    let s = newGame(3);
    place(s, 0, 1, 4);
    let r = rollWith(s, 2, 2); // idx 8: just passing through the Rent a Car corner
    expect(r.state.turn).toBe(0);
    expect(r.state.pending?.kind).toBe("roll");
    expect(r.state.turnRolled).toBe(true);
    give(r.state, 0, "seattle-rainier-avenue");
    throws(() => act(r.state, 0, { type: "build", deed: d("seattle-rainier-avenue"), to: 1 }), "too_late");
    s = r.state;
    for (let i = 0; i < 6; i++) { place(s, 0, 1, 4); s = rollWith(s, 2, 2).state; expect(s.turn).toBe(0); }
    place(s, 0, 1, 5);
    s = rollWith(s, 1, 2).state;
    expect(s.turn).toBe(1);
    expect(s.turnRolled).toBe(false);
  });
  it("the first player is random but everyone starts on level 1 Start with the variant's cash", () => {
    for (const [v, cash] of [["deluxe", 3500], ["standard", 3000], ["short", 1500]] as const) {
      const s = createGame({ numPlayers: 4, seed: 5, variant: v }).state;
      expect(s.players.every((p) => p.cash === cash && p.level === 1 && p.idx === 0)).toBe(true);
    }
  });
});

describe("properties and rent", () => {
  it("offers an unowned property: buy it or leave it with the bank (no auction)", () => {
    const s = newGame(3);
    const r = roll(s, 3); // Denver Welton Blvd. $220
    expect(r.state.pending).toMatchObject({ kind: "buy", deed: d("denver-welton-blvd"), price: 220 });
    const b = act(r.state, 0, { type: "buy" }).state;
    expect(b.props[d("denver-welton-blvd")].owner).toBe(0);
    expect(b.players[0].cash).toBe(3500 - 220);
    expect(b.turn).toBe(1);
    const n = act(r.state, 0, { type: "decline" }).state;
    expect(n.props[d("denver-welton-blvd")].owner).toBeNull();
    expect(n.players[0].cash).toBe(3500);
    expect(n.turn).toBe(1);
    // the next lander may buy it
    place(n, 1, 1, 0);
    expect(roll(n, 3).state.pending?.kind).toBe("buy");
  });
  it("collects rent automatically; mortgaged properties collect nothing", () => {
    const s = newGame(3);
    give(s, 1, "denver-welton-blvd");
    let r = roll(s, 3);
    expect(r.state.players[0].cash).toBe(3500 - 20);
    expect(r.state.players[1].cash).toBe(3500 + 20);
    s.props[d("denver-welton-blvd")].mortgaged = true;
    r = roll(s, 3);
    expect(r.state.players[0].cash).toBe(3500);
  });
  it("rent follows the buildings; a full city doubles unbuilt properties", () => {
    const s = newGame(3);
    give(s, 1, "seattle-rainier-avenue", "seattle-empire-way");
    expect(rentValue(s, d("seattle-rainier-avenue"))).toBe(15 * 2);
    s.props[d("seattle-rainier-avenue")].b = 1;
    expect(rentValue(s, d("seattle-rainier-avenue"))).toBe(35);
    s.props[d("seattle-rainier-avenue")].b = 5;
    expect(rentValue(s, d("seattle-rainier-avenue"))).toBe(800);
    s.props[d("seattle-empire-way")].owner = 2; // no longer a full city
    s.props[d("seattle-rainier-avenue")].b = 0;
    expect(rentValue(s, d("seattle-rainier-avenue"))).toBe(15);
  });
  it("transport rent counts the companies of that type, utilities charge 10x or 20x a roll", () => {
    const s = newGame(3);
    give(s, 1, "midwest-trucking");
    expect(rentValue(s, d("midwest-trucking"))).toBe(25);
    give(s, 1, "boyer-trucking", "long-haul-trucking");
    expect(rentValue(s, d("midwest-trucking"))).toBe(100);
    give(s, 1, "cable-television");
    place(s, 0, 1, 7);
    dice(s, 1, 2); // land on Cable TV (idx 10): then the utility roll
    let r = applyAction(s, 0, { type: "roll" }, T0);
    expect(r.state.players[0].idx).toBe(10);
    const rolled = r.events.filter((e) => e.type === "dice");
    expect(rolled.length).toBe(2);
    const total = (rolled[1] as { total: number }).total;
    expect(r.state.players[0].cash).toBe(3500 - 10 * total);
    give(s, 1, "telephone-company");
    expect(utilityMult(s, d("cable-television"))).toBe(20);
    r = applyAction(s, 0, { type: "roll" }, T0);
    const t2 = (r.events.filter((e) => e.type === "dice")[1] as { total: number }).total;
    expect(r.state.players[0].cash).toBe(3500 - 20 * t2);
  });
  it("lands on the Shopping Spree, pays $100 into the lottery fund", () => {
    const s = newGame(3);
    place(s, 0, 1, 27);
    const r = roll(s, 3);
    expect(r.state.players[0].cash).toBe(3400);
    expect(r.state.lottery).toBe(LOTTERY_SEED + 100);
    checkInvariants(r.state);
  });
});

describe("elevators and the Rental Car line", () => {
  it("three levels: choose which; arrive on that level's elevator corner; no Pay Day", () => {
    const s = newGame(3);
    place(s, 0, 1, 21);
    const r = roll(s, 3);
    expect(r.state.pending).toMatchObject({ kind: "elevator", options: [2, 3] });
    const up = act(r.state, 0, { type: "elevator", level: 3 }).state;
    expect(up.players[0].level).toBe(3);
    expect(up.players[0].idx).toBe(CORNERS[3].elevator);
    expect(up.players[0].cash).toBe(3500);
    expect(up.turn).toBe(1);
    throws(() => act(r.state, 0, { type: "elevator", level: 1 }), "bad_level");
  });
  it("two levels: goes to the other level at once", () => {
    const s = newGame(3, "standard");
    place(s, 0, 1, 21);
    const r = roll(s, 3);
    expect(r.state.players[0].level).toBe(2);
    expect(r.state.players[0].idx).toBe(CORNERS[2].elevator);
    place(r.state, 1, 2, 5);
    expect(roll(r.state, 3).state.players[1].level).toBe(1);
  });
  it("doubles after an elevator ride keep the turn going on the new level", () => {
    const s = newGame(3);
    place(s, 0, 1, 22);
    let r = rollWith(s, 1, 1);
    expect(r.state.pending?.kind).toBe("elevator");
    r = act(r.state, 0, { type: "elevator", level: 2 });
    expect(r.state.turn).toBe(0);
    expect(r.state.pending).toMatchObject({ kind: "roll", seat: 0 });
  });
  it("short game: the elevator is the Rental Car line", () => {
    const s = newGame(3, "short");
    place(s, 0, 1, 21);
    const r = roll(s, 3);
    expect(r.state.players[0].line).toBe(0);
    expect(r.state.players[0].idx).toBe(CORNERS[1].rentcar);
    expect(r.state.turn).toBe(1);
  });
  it("level 2 / 3 Rent a Car sends you to the level 1 line; level 1 is just passing through", () => {
    let s = newGame(3);
    place(s, 0, 2, 5);
    let r = roll(s, 3);
    expect(r.state.players[0]).toMatchObject({ level: 1, idx: CORNERS[1].rentcar, line: 0 });
    expect(r.state.turn).toBe(1);
    s = newGame(3);
    place(s, 0, 3, 3);
    r = roll(s, 3);
    expect(r.state.players[0].line).toBe(0);
    s = newGame(3);
    place(s, 0, 1, 5);
    r = roll(s, 3);
    expect(r.state.players[0].line).toBeNull();
    expect(r.state.turn).toBe(1);
  });
  it("leave the line on doubles (and move by them), else miss two turns and move on the third", () => {
    const others = (st: GameState) => { place(st, 1, 1, 5); place(st, 2, 1, 5); };
    const lap = (st: GameState) => { others(st); st = rollWith(st, 1, 2).state; others(st); return rollWith(st, 1, 2).state; };
    const s = newGame(3);
    place(s, 0, 2, 5);
    let st = roll(s, 3).state; // seat 0 in line
    st = lap(st);
    expect(st.turn).toBe(0);
    let r = rollWith(st, 1, 2); // miss 1
    expect(r.state.players[0].line).toBe(1);
    expect(r.state.turn).toBe(1);
    st = lap(r.state);
    r = rollWith(st, 3, 4); // miss 2
    expect(r.state.players[0].line).toBe(2);
    st = lap(r.state);
    r = rollWith(st, 3, 4); // third turn: moves 7 from idx 8
    expect(r.state.players[0].line).toBeNull();
    expect(r.state.players[0].idx).toBe(CORNERS[1].rentcar + 7);
    // doubles right away
    const s2 = newGame(3);
    place(s2, 0, 2, 5);
    const t = lap(roll(s2, 3).state);
    const out = rollWith(t, 2, 2);
    expect(out.state.players[0].line).toBeNull();
    expect(out.state.players[0].idx).toBe(CORNERS[1].rentcar + 4);
    expect(out.state.turn).toBe(0); // doubles: roll again
  });
});

describe("lottery and casinos", () => {
  it("the lottery pays the whole fund and the bank re-seeds $500", () => {
    const s = newGame(3);
    s.lottery = 1300;
    place(s, 0, 1, 12);
    const r = roll(s, 4);
    expect(r.state.players[0].cash).toBe(3500 + 1300);
    expect(r.state.lottery).toBe(LOTTERY_SEED);
    checkInvariants(r.state);
  });
  it("Las Vegas: gamble 1 to 3 times at 10x or 100x, even wins, odd loses; settled at the end; losses go to the bank", () => {
    const s = newGame(3);
    place(s, 0, 3, 8);
    let st = roll(s, 4).state; // idx 12 Las Vegas
    expect(st.pending).toMatchObject({ kind: "gamble", at: "vegas", rolls: 0 });
    throws(() => act(st, 0, { type: "stop" }), "must_gamble");
    throws(() => act(st, 0, { type: "gamble", mult: 50 as 10 }), "bad_stake");
    dice(st, 4, 4); // 8 even: +800
    st = act(st, 0, { type: "gamble", mult: 100 }).state;
    expect(st.players[0].cash).toBe(3500); // nothing settled yet
    dice(st, 2, 3); // 5 odd: -50
    st = act(st, 0, { type: "gamble", mult: 10 }).state;
    expect(st.pending).toMatchObject({ kind: "gamble", rolls: 2, net: 750 });
    const lottery = st.lottery;
    const done = act(st, 0, { type: "stop" }).state;
    expect(done.players[0].cash).toBe(4250);
    expect(done.turn).toBe(1);
    // the third roll ends it by itself; a net loss goes to the bank, not the lottery
    let s3 = newGame(3);
    place(s3, 0, 2, 12);
    s3 = roll(s3, 4).state; // Atlantic City idx 16
    expect(s3.pending).toMatchObject({ kind: "gamble", at: "atlantic" });
    for (const [a, b] of [[1, 2], [2, 3], [3, 3]] as const) { dice(s3, a, b); s3 = act(s3, 0, { type: "gamble", mult: 10 }).state; }
    expect(s3.turn).toBe(1);
    expect(s3.players[0].cash).toBe(3500 - 30 - 50 + 60);
    expect(s3.lottery).toBe(lottery);
    checkInvariants(s3);
  });
});

describe("Stock Market cards", () => {
  const stock = (id: number, setup?: (s: GameState) => void) => {
    const s = newGame(3);
    place(s, 0, 2, 19);
    setup?.(s);
    s.stockDeck = [id, ...s.stockDeck.filter((x) => x !== id)];
    return roll(s, 3); // level 2 Stock Market at idx 22
  };
  it("pays gains and takes losses into the lottery fund", () => {
    const gain = stock(6);
    expect(gain.state.players[0].cash).toBe(4000);
    const loss = stock(15);
    expect(loss.state.players[0].cash).toBe(2900);
    expect(loss.state.lottery).toBe(LOTTERY_SEED + 600);
    expect(stock(9).state.players[0].cash).toBe(4300);
    checkInvariants(loss.state);
  });
  it("utilities bonus, charge every player (what they can pay), transport fees by type", () => {
    const u = stock(7, (s) => give(s, 0, "cable-television", "telephone-company"));
    expect(u.state.players[0].cash).toBe(3700);
    const each = stock(8, (s) => { setCash(s, 1, 40); });
    expect(each.state.players[0].cash).toBe(3500 + 100 + 40);
    expect(each.state.players[1].cash).toBe(0);
    checkInvariants(each.state);
    const t = stock(19, (s) => give(s, 0, "midwest-trucking", "shoreline-shipping", "westport-airlines"));
    expect(t.state.players[0].cash).toBe(3500 - 50 - 75 - 100);
  });
  it("roll cards: gamble (one roll), bull gain and bear loss at 100x", () => {
    const s = newGame(3);
    place(s, 0, 2, 19);
    s.stockDeck = [0, ...s.stockDeck.filter((x) => x !== 0)];
    dice(s, 1, 2);
    let r = applyAction(s, 0, { type: "roll" }, T0); // movement 3, then the card roll uses the next dice
    expect(r.events.filter((e) => e.type === "dice").length).toBe(2);
    const cardRoll = (r.events.filter((e) => e.type === "dice")[1] as { total: number }).total;
    const expected = cardRoll % 2 === 0 ? 100 * cardRoll : -100 * cardRoll;
    expect(r.state.players[0].cash).toBe(3500 + expected);
    const s2 = newGame(3);
    place(s2, 0, 2, 19);
    s2.stockDeck = [13, ...s2.stockDeck.filter((x) => x !== 13)];
    r = roll(s2, 3);
    const t = (r.events.filter((e) => e.type === "dice")[1] as { total: number }).total;
    expect(r.state.players[0].cash).toBe(3500 - 100 * t);
    expect(r.state.lottery).toBe(LOTTERY_SEED + 100 * t);
  });
  it("card 4: go to Atlantic City and gamble", () => {
    const r = stock(3);
    expect(r.state.players[0]).toMatchObject({ level: 2, idx: CORNERS[2].gamble });
    expect(r.state.pending).toMatchObject({ kind: "gamble", at: "atlantic" });
    expect(r.state.players[0].cash).toBe(3500); // no Pay Day for card moves
  });
  it("level-1 and transport cards: any destination, half price when unowned, rent when owned", () => {
    const r = stock(2);
    expect(r.state.pending).toMatchObject({ kind: "pick", why: "level1Half" });
    const pending = r.state.pending as { options: { level: Level; idx: number }[] };
    expect(pending.options.every((o) => o.level === 1)).toBe(true);
    const k = pending.options.findIndex((o) => o.idx === idxOf("new-york-5th-avenue"));
    const bought = act(r.state, 0, { type: "go", pick: k }).state;
    expect(bought.pending).toMatchObject({ kind: "buy", deed: d("new-york-5th-avenue"), price: 280, half: true });
    const t = stock(4);
    expect((t.state.pending as { options: unknown[] }).options.length).toBe(12);
    const owned = stock(2, (s) => give(s, 1, "new-york-5th-avenue"));
    const k2 = (owned.state.pending as { options: { idx: number }[] }).options.findIndex((o) => o.idx === idxOf("new-york-5th-avenue"));
    const paid = act(owned.state, 0, { type: "go", pick: k2 }).state;
    expect(paid.players[0].cash).toBe(3450);
  });
  it("card 6: foreclose on a mortgaged property by paying its mortgage value", () => {
    const r = stock(5, (s) => { give(s, 1, "boston-hancock-street", "dallas-ross-avenue"); s.props[d("boston-hancock-street")].mortgaged = true; });
    expect(r.state.pending).toMatchObject({ kind: "foreclose", options: [d("boston-hancock-street")] });
    const c = act(r.state, 0, { type: "foreclose", deed: d("boston-hancock-street") }).state;
    expect(c.props[d("boston-hancock-street")]).toMatchObject({ owner: 0, mortgaged: false });
    expect(c.players[0].cash).toBe(3500 - 175);
    checkInvariants(c);
    const none = stock(5);
    expect(none.state.turn).toBe(1); // nobody has a mortgage: nothing happens
  });
});

describe("Travel cards", () => {
  const travel = (id: number, from = 3, setup?: (s: GameState) => void) => {
    const s = newGame(3);
    place(s, 0, 1, from);
    setup?.(s);
    s.travelDeck = [id, ...s.travelDeck.filter((x) => x !== id)];
    return roll(s, 3); // idx 6 Travel
  };
  it("moves to the named property on its level without paying Pay Day, then buys or pays", () => {
    const r = travel(26, 3); // Wall Street, level 3
    expect(r.state.players[0]).toMatchObject({ level: 3, idx: idxOf("new-york-wall-street") });
    expect(r.state.players[0].cash).toBe(3500);
    expect(r.state.pending).toMatchObject({ kind: "buy", deed: d("new-york-wall-street"), price: 680 });
    const owed = travel(26, 3, (s) => give(s, 2, "new-york-wall-street"));
    expect(owed.state.players[0].cash).toBe(3500 - 80);
    expect(owed.state.players[2].cash).toBe(3500 + 80);
  });
  it("'any' cards let you choose; the Las Vegas card makes you gamble", () => {
    const r = travel(9); // any Minneapolis
    expect(r.state.pending).toMatchObject({ kind: "pick", why: "travel" });
    expect((r.state.pending as { options: unknown[] }).options.length).toBe(2);
    const v = travel(21);
    expect(v.state.pending).toMatchObject({ kind: "gamble", at: "vegas" });
    const choice = travel(6);
    expect((choice.state.pending as { options: unknown[] }).options.length).toBe(2);
  });
  it("standard game: level 3 cards are out, mixed cards only offer level 1 and 2 spaces", () => {
    const s = createGame({ numPlayers: 3, seed: 3, variant: "standard" }).state;
    const ids = new Set(s.travelDeck);
    expect(ids.has(26)).toBe(false);
    expect(ids.has(21)).toBe(false);
    expect(ids.has(6)).toBe(true);
    expect(s.travelDeck.length).toBe(30 - 9);
    expect(createGame({ numPlayers: 3, seed: 3, variant: "short" }).state.travelDeck.length).toBe(0);
    const t = newGame(3, "standard");
    place(t, 0, 1, 3);
    t.travelDeck = [6, ...t.travelDeck.filter((x) => x !== 6)];
    const r = roll(t, 3);
    expect(r.state.players[0]).toMatchObject({ level: 2, idx: idxOf("pacific-bay-shipping") });
  });
  it("short game: a Travel space just lets you roll again", () => {
    const s = newGame(3, "short");
    place(s, 0, 1, 3);
    const r = roll(s, 3);
    expect(r.state.turn).toBe(0);
    expect(r.state.pending).toMatchObject({ kind: "roll", seat: 0 });
    expect(r.state.turnRolled).toBe(true);
  });
});

describe("building", () => {
  const SEA = "seattle-rainier-avenue";
  const EMP = "seattle-empire-way";
  it("a gas station needs no full city; malls and skyscrapers do", () => {
    const s = newGame(3);
    give(s, 0, SEA);
    expect(buildPlan(s, 0, d(SEA), 1).ok).toBe(true);
    expect(buildPlan(s, 0, d(SEA), 2).ok).toBe(false);
    const g = act(s, 0, { type: "build", deed: d(SEA), to: 1 }).state;
    expect(g.props[d(SEA)].b).toBe(1);
    expect(g.players[0].cash).toBe(3450);
    expect(g.supply.gas).toBe(15);
    throws(() => act(g, 0, { type: "build", deed: d(SEA), to: 2 }), "full_city");
    give(g, 0, EMP);
    expect(buildPlan(g, 0, d(SEA), 2).ok).toBe(true);
  });
  it("a mall replaces the gas station without refund; two malls then skyscrapers; each replaces the last", () => {
    const s = newGame(3);
    give(s, 0, SEA, EMP);
    s.props[d(SEA)].b = 1;
    s.supply.gas = 15;
    let st = act(s, 0, { type: "build", deed: d(SEA), to: 2 }).state;
    expect(st.supply.gas).toBe(16);
    expect(st.supply.mall).toBe(21);
    expect(st.players[0].cash).toBe(3400);
    st = act(st, 0, { type: "build", deed: d(SEA), to: 3 }).state;
    expect(st.players[0].cash).toBe(3300);
    st = act(st, 0, { type: "build", deed: d(SEA), to: 4 }).state;
    expect(st.players[0].cash).toBe(3300 - 250);
    expect(st.supply).toMatchObject({ mall: 22, sky: 21 });
    st = act(st, 0, { type: "build", deed: d(SEA), to: 5 }).state;
    expect(st.supply.sky).toBe(20);
    expect(st.players[0].cash).toBe(3300 - 500);
    throws(() => act(st, 0, { type: "build", deed: d(SEA), to: 3 }), "no_downgrade");
    checkInvariants(st);
  });
  it("skipping straight to a skyscraper costs two malls plus the skyscraper", () => {
    const s = newGame(3);
    give(s, 0, SEA, EMP);
    const st = act(s, 0, { type: "build", deed: d(SEA), to: 4 }).state;
    expect(st.players[0].cash).toBe(3500 - 200 - 250);
    expect(st.supply).toMatchObject({ mall: 22, sky: 21 });
    const s2 = newGame(3);
    give(s2, 0, SEA, EMP);
    s2.props[d(SEA)].b = 2; // one mall: pay one more mall + the skyscraper
    s2.supply.mall = 21;
    expect(act(s2, 0, { type: "build", deed: d(SEA), to: 4 }).state.players[0].cash).toBe(3500 - 100 - 250);
  });
  it("respects the box supply and the cash on hand", () => {
    const s = newGame(3);
    give(s, 0, SEA);
    s.supply.gas = 0;
    throws(() => act(s, 0, { type: "build", deed: d(SEA), to: 1 }), "no_supply");
    s.supply.gas = 1;
    setCash(s, 0, 30);
    throws(() => act(s, 0, { type: "build", deed: d(SEA), to: 1 }), "cash");
    expect(VARIANT_RULES.standard).toMatchObject({ gas: 14, mall: 18, sky: 18 });
    expect(newGame(3, "standard").supply).toEqual({ gas: 14, mall: 18, sky: 18 });
    expect(newGame(3, "short").supply).toEqual({ gas: 8, mall: 12, sky: 12 });
  });
  it("a full city needs the properties of every level in play", () => {
    const s = newGame(3);
    give(s, 0, "philadelphia-germantown-ave", "philadelphia-broad-street");
    expect(buildPlan(s, 0, d("philadelphia-broad-street"), 2).ok).toBe(false);
    give(s, 0, "philadelphia-market-street");
    expect(buildPlan(s, 0, d("philadelphia-broad-street"), 2).ok).toBe(true);
    const std = newGame(3, "standard"); // the level 3 deed is out of play
    give(std, 0, "philadelphia-germantown-ave", "philadelphia-broad-street");
    expect(buildPlan(std, 0, d("philadelphia-broad-street"), 2).ok).toBe(true);
    expect(rentValue(std, d("philadelphia-broad-street"))).toBe(30);
    // not while one of the city's deeds is mortgaged
    std.props[d("philadelphia-germantown-ave")].mortgaged = true;
    expect(buildPlan(std, 0, d("philadelphia-broad-street"), 2).ok).toBe(false);
  });
  it("short game: no full-city rent bonus; malls only once every player has had a turn", () => {
    const s = newGame(3, "short");
    give(s, 0, "chicago-michigan-avenue");
    expect(buildPlan(s, 0, d("chicago-michigan-avenue"), 2).ok).toBe(false);
    s.round = 2;
    expect(buildPlan(s, 0, d("chicago-michigan-avenue"), 2).ok).toBe(true);
    give(s, 0, "chicago-sheridan-road");
    expect(rentValue(s, d("chicago-sheridan-road"))).toBe(40);
  });
  it("sells buildings back to the bank at half price, one step at a time", () => {
    const s = newGame(3);
    give(s, 0, SEA, EMP);
    s.props[d(SEA)].b = 3;
    s.supply.mall = 20;
    let st = act(s, 0, { type: "sell", deed: d(SEA) }).state;
    expect(st.props[d(SEA)].b).toBe(2);
    expect(st.players[0].cash).toBe(3550);
    st = act(st, 0, { type: "sell", deed: d(SEA) }).state;
    expect(st.props[d(SEA)].b).toBe(0);
    expect(st.supply.mall).toBe(22);
    throws(() => act(st, 0, { type: "sell", deed: d(SEA) }), "nothing_to_sell");
  });
  it("mortgage pays the deed value, lifting it costs value + $50; no mortgage with buildings", () => {
    const s = newGame(3);
    give(s, 0, SEA);
    let st = act(s, 0, { type: "mortgage", deed: d(SEA) }).state;
    expect(st.players[0].cash).toBe(3500 + 90);
    expect(st.props[d(SEA)].mortgaged).toBe(true);
    throws(() => act(st, 0, { type: "mortgage", deed: d(SEA) }), "mortgaged");
    st = act(st, 0, { type: "unmortgage", deed: d(SEA) }).state;
    expect(st.players[0].cash).toBe(3500 + 90 - 140);
    s.props[d(SEA)].b = 1;
    throws(() => act(s, 0, { type: "mortgage", deed: d(SEA) }), "has_buildings");
  });
  it("manage actions are only for the turn's owner and only before the first roll", () => {
    const s = newGame(3);
    give(s, 1, SEA);
    throws(() => act(s, 1, { type: "mortgage", deed: d(SEA) }), "not_your_turn");
    throws(() => act(s, 0, { type: "mortgage", deed: d(SEA) }), "not_owner");
  });
});

describe("trades", () => {
  const A = "seattle-rainier-avenue";
  const B = "denver-welton-blvd";
  it("offers a trade at the start of a turn; accepting swaps properties and cash; a mortgaged one stays mortgaged", () => {
    const s = newGame(3);
    give(s, 0, A);
    give(s, 1, B);
    s.props[d(B)].mortgaged = true;
    let st = act(s, 0, { type: "propose", deal: { to: 1, give: { deeds: [d(A)], cash: 100 }, get: { deeds: [d(B)], cash: 0 } } }).state;
    expect(st.pending?.kind).toBe("deal");
    throws(() => act(st, 0, { type: "accept" }), "not_your_turn");
    st = act(st, 1, { type: "accept" }).state;
    expect(st.props[d(A)].owner).toBe(1);
    expect(st.props[d(B)]).toMatchObject({ owner: 0, mortgaged: true });
    expect(st.players[0].cash).toBe(3400);
    expect(st.players[1].cash).toBe(3600);
    expect(st.pending).toMatchObject({ kind: "roll", seat: 0 });
    checkInvariants(st);
  });
  it("rejecting, cancelling and timing out leave everything as it was; at most 3 offers per turn", () => {
    const s = newGame(3);
    give(s, 0, A);
    const offer: Action = { type: "propose", deal: { to: 1, give: { deeds: [d(A)], cash: 0 }, get: { deeds: [], cash: 10 } } };
    let st = act(s, 0, offer).state;
    expect(act(st, 1, { type: "reject" }).state.props[d(A)].owner).toBe(0);
    expect(act(st, 0, { type: "cancel" }).state.pending?.kind).toBe("roll");
    throws(() => act(st, HOST, { type: "timeUp" }, T0 + 1000), "too_early");
    const ended = act(st, HOST, { type: "timeUp" }, st.pending?.kind === "deal" ? st.pending.deal.endsAt : 0);
    expect(ended.state.pending?.kind).toBe("roll");
    expect(ended.events.some((e) => e.type === "dealEnd" && e.result === "expired")).toBe(true);
    st = s;
    for (let i = 0; i < 3; i++) st = act(act(st, 0, offer).state, 1, { type: "reject" }).state;
    throws(() => act(st, 0, offer), "too_many_deals");
    throws(() => act(s, 0, { type: "propose", deal: { to: 1, give: { deeds: [d(B)], cash: 0 }, get: { deeds: [], cash: 0 } } }), "bad_deal");
  });
});

describe("debts and the end", () => {
  it("a player short on cash must raise money before paying", () => {
    const s = newGame(3);
    give(s, 1, "new-york-5th-avenue");
    give(s, 0, "seattle-rainier-avenue");
    setCash(s, 0, 10);
    place(s, 0, 1, 28);
    let st = roll(s, 3).state; // idx 31: 5th Avenue, rent 50
    expect(st.pending).toMatchObject({ kind: "raise", seat: 0, owed: 50 });
    expect(legalActions(viewFor(st, 0), 0).some((a) => a.type === "mortgage")).toBe(true);
    st = act(st, 0, { type: "mortgage", deed: d("seattle-rainier-avenue") }).state; // +90: pays the rent
    expect(st.players[0].cash).toBe(10 + 90 - 50);
    expect(st.players[1].cash).toBe(3550);
    expect(st.turn).toBe(1);
  });
  it("bankruptcy to a player hands over cash and properties; to the bank returns them to the market", () => {
    const s = newGame(3);
    give(s, 1, "new-york-5th-avenue");
    give(s, 0, "seattle-rainier-avenue");
    s.props[d("seattle-rainier-avenue")].b = 1;
    s.supply.gas = 15;
    setCash(s, 0, 10);
    place(s, 0, 1, 28);
    s.props[d("new-york-5th-avenue")].b = 5; // 2000
    s.supply.sky = 20;
    const r = roll(s, 3);
    expect(r.state.players[0].alive).toBe(false);
    expect(r.state.props[d("seattle-rainier-avenue")]).toMatchObject({ owner: 1, b: 1 });
    expect(r.state.players[1].cash).toBe(3500 + 10);
    expect(r.state.turn).toBe(1);
    checkInvariants(r.state);
    // to the bank (card)
    const b = newGame(3);
    give(b, 0, "seattle-rainier-avenue");
    b.props[d("seattle-rainier-avenue")].b = 1;
    b.supply.gas = 15;
    setCash(b, 0, 10);
    place(b, 0, 2, 19);
    b.stockDeck = [15, ...b.stockDeck.filter((x) => x !== 15)]; // pay $600
    const rb = roll(b, 3);
    expect(rb.state.players[0].alive).toBe(false);
    expect(rb.state.props[d("seattle-rainier-avenue")]).toEqual({ owner: null, b: 0, mortgaged: false });
    expect(rb.state.supply.gas).toBe(16);
    checkInvariants(rb.state);
  });
  it("raising funds: selling buildings back settles the debt", () => {
    let st = newGame(3);
    give(st, 1, "new-york-5th-avenue");
    st.props[d("new-york-5th-avenue")].b = 1; // $260
    st.supply.gas = 15;
    give(st, 0, "seattle-rainier-avenue");
    st.props[d("seattle-rainier-avenue")].b = 5;
    st.supply.sky = 20;
    setCash(st, 0, 100);
    place(st, 0, 1, 28);
    st = roll(st, 3).state;
    expect(st.pending).toMatchObject({ kind: "raise", owed: 260 });
    expect(defaultAction(st, 0)).toEqual({ type: "sell", deed: d("seattle-rainier-avenue") });
    st = act(st, 0, { type: "sell", deed: d("seattle-rainier-avenue") }).state; // +125 -> 225
    expect(st.pending?.kind).toBe("raise");
    st = act(st, 0, { type: "sell", deed: d("seattle-rainier-avenue") }).state; // +125 -> 350: pays 260
    expect(st.pending).toMatchObject({ kind: "roll", seat: 1 });
    expect(st.players[0].cash).toBe(100 + 125 + 125 - 260);
    checkInvariants(st);
  });
  it("last player standing wins", () => {
    const s = newGame(2);
    give(s, 1, "new-york-5th-avenue");
    s.props[d("new-york-5th-avenue")].b = 5;
    setCash(s, 0, 1);
    s.supply.sky = 20;
    place(s, 0, 1, 28);
    const r = roll(s, 3);
    expect(r.state.phase).toBe("gameOver");
    expect(r.state.winners).toEqual([1]);
    expect(r.state.endReason).toBe("lastStanding");
  });
  it("a round limit ends the game by net worth: cash + property prices + building costs", () => {
    const s = newGame(2, "deluxe", { rounds: 1 });
    give(s, 1, "new-york-5th-avenue");
    s.props[d("new-york-5th-avenue")].b = 2;
    s.supply.mall = 21;
    expect(worth(s, 1)).toBe(3500 + 560 + 350);
    s.props[d("new-york-5th-avenue")].b = 0;
    s.props[d("new-york-5th-avenue")].mortgaged = true;
    expect(worth(s, 1)).toBe(3500 + 560 - 280 - 50);
    s.props[d("new-york-5th-avenue")].mortgaged = false;
    s.supply.mall = 22;
    place(s, 0, 1, 5);
    place(s, 1, 1, 5);
    let st = rollWith(s, 1, 2).state;
    st = rollWith(st, 1, 2).state;
    expect(st.phase).toBe("gameOver");
    expect(st.endReason).toBe("roundLimit");
    expect(st.winners).toEqual([1]);
    expect(st.scores![1]).toBeGreaterThan(st.scores![0]);
  });
});

describe("views and validation", () => {
  it("views hide the decks and the RNG", () => {
    const s = createGame({ numPlayers: 3, seed: 9 }).state;
    const raw = JSON.stringify(viewFor(s, 1));
    for (const k of ["travelDeck", "stockDeck", "travelDiscard", "stockDiscard", "rngState"]) expect(raw.includes(k)).toBe(false);
  });
  it("rejects bad configs and malformed actions", () => {
    throws(() => createGame({ numPlayers: 1, seed: 1 }), "bad_config");
    throws(() => createGame({ numPlayers: 9, seed: 1 }), "bad_config");
    throws(() => createGame({ numPlayers: 3, seed: 1, variant: "huge" as "deluxe" }), "bad_config");
    const s = newGame(3);
    throws(() => act(s, 1, { type: "roll" }), "not_your_turn");
    throws(() => act(s, 0, { type: "buy" }), "bad_action");
    throws(() => act(s, 0, { type: "timeUp" }), "bad_action");
    throws(() => act(s, 7, { type: "roll" }), "bad_seat");
    throws(() => act(s, 0, { type: "bogus" } as never), "bad_action");
  });
  it("the table size caps at 8 players and every player count plays", () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) expect(createGame({ numPlayers: n, seed: 2 }).state.players.length).toBe(n);
  });
});

// keep the unused-import check honest
void TRACK_LENGTH;
