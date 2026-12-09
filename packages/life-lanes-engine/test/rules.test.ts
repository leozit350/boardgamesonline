import { describe, expect, it } from "vitest";
import {
  CAREERS, EARN, HOUSES, SPACE_R, LEARN, LIFE_CARDS, LIVE, LOTTERY_GROWTH, LOTTERY_START_POT, LOVE, RATE_MAX, RATE_MIN, SPACES, START_SPACES, applyAction,
  carValue, createGame, defaultAction, isLegal, legalActions, lifePerTurn, moneyToLife, salaryPaid, viewFor, type GameState,
} from "../src";
import { act, chanceOf, checkInvariants, fresh, landOn, lottoOf, ready, rngWhere, setup, side, sp, spin } from "./helpers";

const types = (s: { log: { type: string }[] }) => s.log.map((e) => e.type);
const lastOf = <T extends string>(s: GameState, type: T) => [...s.log].reverse().find((e) => e.type === type) as Extract<GameState["log"][number], { type: T }> | undefined;

describe("data", () => {
  it("24 careers of 7 steps, starting at $5k with no requirement", () => {
    expect(CAREERS).toHaveLength(24);
    for (const c of CAREERS) {
      expect(c.steps).toHaveLength(7);
      expect(c.steps[0]).toMatchObject({ salary: 5_000, req: "" });
      for (let i = 1; i < 7; i++) expect(c.steps[i].salary).toBeGreaterThan(c.steps[i - 1].salary);
      expect(c.steps[6].req).toBe("c");
    }
    expect(CAREERS[13].steps.map((x) => x.req).join("")).toBe("dPPPc");
    expect(CAREERS[6].steps[6].salary).toBe(1_500_000);
  });
  it("84 LIFE cards with an event for each section; a pick is always the last effect", () => {
    expect(LIFE_CARDS).toHaveLength(84);
    for (const c of LIFE_CARDS) for (const e of c.events) {
      expect(e.text.length).toBeGreaterThan(3);
      expect(e.fx.length).toBeGreaterThan(0);
      e.fx.forEach((f, i) => { if (f.k === "pick" || f.k === "restartCareer") expect(i).toBe(e.fx.length - 1); });
    }
  });
  it("a ring of four STARTs, one main and one side loop per section, the printed special-space counts", () => {
    expect(START_SPACES).toHaveLength(4);
    const forks = SPACES.filter((x) => x.next.length > 1);
    expect(forks.length).toBe(8); // every START and one side-loop fork per section
    const count = (sec: number, kind: string) => SPACES.filter((x) => x.section === sec && x.kind === kind).length;
    expect([count(EARN, "venture"), count(EARN, "promo1"), count(EARN, "promo2"), count(EARN, "house"), count(EARN, "car"), count(EARN, "lottery")]).toEqual([7, 1, 1, 3, 5, 2]);
    expect([count(LIVE, "auction"), count(LIVE, "lottery"), count(LIVE, "house"), count(LIVE, "car"), count(LIVE, "travel"), count(LIVE, "lifePoints")]).toEqual([5, 3, 3, 4, 1, 2]);
    expect([count(LOVE, "babyBoy"), count(LOVE, "babyGirl"), count(LOVE, "twins"), count(LOVE, "lottery"), count(LOVE, "house"), count(LOVE, "car")]).toEqual([2, 2, 2, 2, 5, 4]);
    expect([count(LEARN, "pay"), count(LEARN, "degree"), count(LEARN, "phd"), count(LEARN, "newCareer"), count(LEARN, "lottery"), count(LEARN, "house"), count(LEARN, "car")]).toEqual([2, 1, 1, 1, 2, 3, 2]);
    for (let i = 0; i < SPACES.length; i++) for (let j = i + 1; j < SPACES.length; j++) {
      expect(Math.hypot(SPACES[i].x - SPACES[j].x, SPACES[i].y - SPACES[j].y)).toBeGreaterThanOrEqual(2 * SPACE_R);
    }
    const seen = new Set<number>([START_SPACES[0]]);
    const q = [START_SPACES[0]];
    while (q.length) for (const n of SPACES[q.pop()!].next) if (!seen.has(n)) { seen.add(n); q.push(n); }
    expect(seen.size).toBe(SPACES.length);
  });
});

describe("setup and the pad", () => {
  it("validates the config and hides the rate until the end", () => {
    expect(() => createGame({ numPlayers: 1, seed: 1 })).toThrow();
    expect(() => createGame({ numPlayers: 5, seed: 1 })).toThrow();
    expect(() => createGame({ numPlayers: 2, seed: 1, years: 2 })).toThrow();
    const s = fresh(2, 3);
    expect(s.rate).toBeGreaterThanOrEqual(RATE_MIN);
    expect(s.rate).toBeLessThanOrEqual(RATE_MAX);
    const v = viewFor(s, 0);
    expect(v.rate).toBeNull();
    const raw = JSON.stringify(v);
    for (const k of ['"deck"', '"rngState"', '"discard"', '"rate":' + s.rate]) expect(raw.includes(k)).toBe(false);
    expect(s.pending).toEqual({ kind: "setup", seat: s.turn });
  });
  it("setup puts you on a START and pays salary plus the first-turn bonus", () => {
    const s0 = fresh(3, 5);
    const s = act(s0, s0.turn, { type: "setup", career: 7, start: LOVE });
    const p = s.players[s0.turn];
    expect(p.pos).toBe(START_SPACES[LOVE]);
    expect(p.money).toBe(10_000);
    expect(s.pending).toEqual({ kind: "turn", seat: s0.turn });
    expect(() => act(s0, (s0.turn + 1) % 3, { type: "setup", career: 1, start: 0 })).toThrow(/not your/);
    expect(() => act(s0, s0.turn, { type: "setup", career: 24, start: 0 })).toThrow();
    expect(() => act(s0, s0.turn, { type: "setup", career: 1, start: 4 })).toThrow();
  });
  it("salary is cut 10% per child (max 40%) and 10% per car", () => {
    const p = { career: 17, step: 4, kids: 0, married: false, degree: false, phd: false, houses: [], cars: [] as { id: "econ" | "lux"; age: number }[] };
    expect(salaryPaid(p)).toBe(300_000);
    expect(salaryPaid({ ...p, kids: 2 })).toBe(240_000);
    expect(salaryPaid({ ...p, kids: 7 })).toBe(180_000);
    expect(salaryPaid({ ...p, kids: 7, cars: [{ id: "econ", age: 0 }, { id: "lux", age: 1 }] })).toBe(120_000);
  });
  it("per-turn LIFE, interest, house growth and car ageing at turn start", () => {
    const s0 = ready(2, 1, (c) => {
      const p = c.players[(c.turn + 1) % 2];
      Object.assign(p, { married: true, kids: 3, money: -100_000, houses: [{ id: "house1", value: 200_000 }], cars: [{ id: "lux", age: 2 }], life: 0 });
    });
    expect(lifePerTurn(s0.players[(s0.turn + 1) % 2])).toBe(1_500 + 1_050 + 100 + 200);
    const other = (s0.turn + 1) % 2;
    const s = act(s0, s0.turn, { type: "jump", start: LIVE }); // ends the turn
    const p = s.players[other];
    expect(s.turn).toBe(other);
    const pad = lastOf(s, "pad")!;
    expect(pad.salary).toBe(Math.round(5_000 * (1 - 0.3 - 0.1)));
    expect(pad.interest).toBe(Math.ceil((100_000 - pad.salary) * 0.1));
    expect(p.money).toBe(-100_000 + pad.salary - pad.interest);
    expect(p.life).toBe(2_850);
    expect(p.houses[0].value).toBe(212_000);
    expect(p.cars[0].age).toBe(3);
  });
  it("car values: economy loses $1k a year, luxury loses $5k for 8 years, then becomes a classic at 15", () => {
    expect(carValue({ id: "econ", age: 3 })).toBe(7_000);
    expect(carValue({ id: "econ", age: 30 })).toBe(0);
    expect([0, 1, 8, 9, 14, 15, 17].map((age) => carValue({ id: "lux", age }))).toEqual([50_000, 45_000, 10_000, 10_000, 10_000, 10_000, 20_000]);
  });
  it("money converts to LIFE rounding savings down and debt up", () => {
    expect(moneyToLife(10_050, 100)).toBe(100);
    expect(moneyToLife(-10_050, 100)).toBe(-101);
  });
});

describe("movement", () => {
  it("a spin moves that many spaces plus car bonuses and the plain landing space resolves", () => {
    const s0 = ready(2, 1, (c) => { c.players[c.turn].pos = sp(LEARN, 6); c.players[c.turn].cars = [{ id: "econ", age: 0 }]; });
    // Learn 7 Pay Tuition (pink), 8 degree (pink), 9 blank: a spin of 2 + 1 lands on the blank after two pink spaces.
    const s = spin(s0, 2);
    const p = s.players[s0.turn];
    expect(p.pos).toBe(sp(LEARN, 9));
    expect(p.money).toBe(-20_000);
    const spaces = s.log.filter((e) => e.type === "space") as { space: number; passing: boolean }[];
    expect(spaces.map((x) => [SPACES[x.space].kind, x.passing])).toEqual([["pay", true], ["degree", true], ["blank", false]]);
    expect(p.degree).toBe(true);
    expect(types(s)).toContain("card");
    expect(s.turn).not.toBe(s0.turn);
  });
  it("a red space stops the move even with moves left", () => {
    const s0 = ready(2, 1, (c) => { c.players[c.turn].pos = sp(LIVE, 3); });
    const s = spin(s0, 9);
    expect(s.players[s0.turn].pos).toBe(sp(LIVE, 5)); // Pay Travel Expenses
    expect(s.players[s0.turn].money).toBe(-20_000);
  });
  it("at a fork the player chooses the lane: the side loop, or along the ring to the next section", () => {
    const s0 = ready(2, 1, (c) => { c.players[c.turn].pos = sp(EARN, 4); });
    const s1 = spin(s0, 4);
    expect(s1.pending).toMatchObject({ kind: "route", at: sp(EARN, 5), left: 3, options: [sp(EARN, 6), side(EARN, 0)] });
    expect(() => act(s1, s0.turn, { type: "route", to: sp(EARN, 7) })).toThrow();
    const s2 = act(s1, s0.turn, { type: "route", to: side(EARN, 0) });
    expect(SPACES[s2.players[s0.turn].pos]).toMatchObject({ lane: "side", index: 2 });
    // From a START: into its own loop, or on round the ring (Earn It -> Love It).
    const s3 = spin(ready(2, 1), 2);
    expect(s3.pending).toMatchObject({ kind: "route", at: START_SPACES[EARN], options: [SPACES[START_SPACES[EARN]].next[0], sp(EARN, 0)] });
    expect(SPACES[SPACES[START_SPACES[EARN]].next[0]].section).toBe(LOVE);
  });
  it("jumping to a START ends the turn without a card", () => {
    const s0 = ready(2, 1);
    expect(() => act(s0, s0.turn, { type: "jump", start: EARN })).toThrow(/already/);
    const s = act(s0, s0.turn, { type: "jump", start: LOVE });
    expect(s.players[s0.turn].pos).toBe(START_SPACES[LOVE]);
    expect(types({ log: s.log.slice(s0.log.length) })).not.toContain("card");
    expect(s.turn).not.toBe(s0.turn);
  });
});

describe("spaces", () => {
  it("promotions: plain steps, a missing degree draws a LIFE card, CHANCE steps spin (+2 retries once)", () => {
    const promo1 = sp(EARN, 2), promo2 = sp(EARN, 9);
    expect(SPACES[promo1].kind).toBe("promo1");
    let s = landOn(ready(2, 1), promo1, [], (c) => { c.players[c.turn].career = 17; c.players[c.turn].step = 0; });
    expect(lastOf(s, "promotion")).toMatchObject({ from: 0, to: 1 });
    // Medicine step 3 needs a degree.
    s = landOn(ready(2, 1), promo1, [], (c) => { c.players[c.turn].career = 13; c.players[c.turn].step = 1; });
    expect(lastOf(s, "noPromotion")).toMatchObject({ why: "degree" });
    expect(types(s)).toContain("card");
    // Odd Jobs step 7 is a CHANCE step: 0 fails on +1, and on +2 the retry can save it.
    s = landOn(ready(2, 1), promo1, [0], (c) => { c.players[c.turn].step = 5; });
    expect(s.players[(s.turn + 1) % 2].step).toBe(5);
    expect(lastOf(s, "noPromotion")).toMatchObject({ why: "chance" });
    const pred = SPACES.find((x) => x.next.length === 1 && x.next[0] === promo2)!;
    s = ready(2, 1, (c) => { c.players[c.turn].step = 5; c.players[c.turn].pos = pred.id; });
    const t = s.turn;
    s = spin(s, 1, [0, 2]);
    expect(s.players[t].step).toBe(6);
    expect(s.log.filter((e) => e.type === "chance").map((e) => (e as { retry?: boolean }).retry ?? false)).toEqual([false, true]);
  });
  it("Business Venture: 1 or 2 doubles the stake, 0 loses it; declining draws a card", () => {
    const v = side(EARN, 0);
    expect(SPACES[v].kind).toBe("venture");
    const s0 = landOn(ready(2, 1), v);
    expect(s0.pending).toMatchObject({ kind: "invest", what: "venture" });
    const seat = s0.pending!.seat;
    expect(() => act(s0, seat, { type: "invest", amount: 15_000 })).toThrow();
    const win = act(setup(s0, (c) => { c.rngState = rngWhere((d) => chanceOf(d()) === 2); }), seat, { type: "invest", amount: 50_000 });
    expect(win.players[seat].money - s0.players[seat].money).toBe(50_000);
    const lose = act(setup(s0, (c) => { c.rngState = rngWhere((d) => chanceOf(d()) === 0); }), seat, { type: "invest", amount: 50_000 });
    expect(lose.players[seat].money - s0.players[seat].money).toBe(-50_000);
    const dec = act(s0, seat, { type: "decline" });
    expect(types({ log: dec.log.slice(-12) })).toContain("card");
  });
  it("marriage: everyone else pays $1,000 and +3000 LIFE; an anniversary pays $500 each", () => {
    const m = sp(LOVE, 5);
    let s = landOn(ready(3, 1), m);
    const me = (s.turn + 2) % 3;
    expect(s.players[me].married).toBe(true);
    expect(s.players[me].money).toBe(2_000);
    expect(s.players[me].life).toBe(3_000);
    s = landOn(ready(3, 1), m, [], (c) => { c.players[c.turn].married = true; });
    expect(s.players[me].money).toBe(1_000);
    expect(lastOf(s, "married")).toMatchObject({ anniversary: true });
  });
  it("babies: CHANCE on Try for a Baby, 2 a year, 9 in all, then a LIFE card", () => {
    const tryB = sp(LOVE, 9);
    expect(SPACES[tryB].kind).toBe("tryBaby");
    let s = landOn(ready(2, 1), tryB, [2]);
    const me = (s.turn + 1) % 2;
    expect(s.players[me].kids).toBe(2);
    expect(s.players[me].money).toBe(1_000);
    s = landOn(ready(2, 1), tryB, [2], (c) => { c.players[c.turn].babiesThisYear = 1; });
    expect(s.players[me].kids).toBe(1);
    s = landOn(ready(2, 1), tryB, [], (c) => { c.players[c.turn].babiesThisYear = 2; });
    expect(lastOf(s, "noBaby")).toMatchObject({ why: "yearCap" });
    expect(types(s)).toContain("card");
    s = landOn(ready(2, 1), side(LOVE, 2), [], (c) => { c.players[c.turn].kids = 9; });
    expect(lastOf(s, "noBaby")).toMatchObject({ why: "lifeCap" });
    s = landOn(ready(2, 1), side(LOVE, 2), []);
    expect(s.players[me].kids).toBe(2);
  });
  it("degree, Ph.D (needs a degree) and a new career", () => {
    const phd = side(LEARN, 2);
    let s = landOn(ready(2, 1), phd);
    const me = (s.turn + 1) % 2;
    expect(s.players[me].phd).toBe(false);
    expect(types(s)).toContain("card");
    s = landOn(ready(2, 1), phd, [], (c) => { c.players[c.turn].degree = true; c.players[c.turn].career = 13; c.players[c.turn].step = 2; });
    expect(s.players[me].phd).toBe(true);
    expect(s.players[me].step).toBe(3);
    expect(s.players[me].money).toBe(0); // the Pay Tuition space in front of it carries the cost
    // May Choose a New Career at Learn 1 (pink: the move continues after the decision).
    const s1 = ready(2, 1, (c) => { c.players[c.turn].pos = sp(LEARN, 0); c.players[c.turn].step = 2; });
    const t = s1.turn;
    const s2 = spin(s1, 2);
    expect(s2.pending).toMatchObject({ kind: "career" });
    const opts = (s2.pending as { options: number[] }).options;
    expect(opts).not.toContain(13); // Medicine step 3 needs a degree
    expect(opts).toContain(6);
    const s3 = act(s2, t, { type: "career", career: 6 });
    expect(s3.players[t].career).toBe(6);
    expect(s3.players[t].pos).toBe(sp(LEARN, 2));
  });
  it("houses: buy, appreciate, sell; declining draws a LIFE card", () => {
    const h = sp(LIVE, 4);
    const s0 = landOn(ready(2, 1), h);
    const seat = s0.pending!.seat;
    expect(s0.pending).toMatchObject({ kind: "shop", what: "house" });
    expect(legalActions(s0, seat).map((a) => a.type)).toEqual(["buy", "buy", "buy", "decline"]);
    expect(() => act(s0, seat, { type: "buy", item: "econ" })).toThrow();
    const s1 = act(s0, seat, { type: "buy", item: "house2" });
    expect(s1.players[seat].money).toBe(-HOUSES[1].price);
    const s2 = landOn(setup(s1, (c) => { c.turn = seat; c.players[seat].houses[0].value = 530_000; }), h);
    const s3 = act(s2, seat, { type: "sell", item: "house2" });
    expect(s3.players[seat].houses).toHaveLength(0);
    expect(s3.players[seat].money).toBe(s2.players[seat].money + 530_000);
  });
  it("lottery: the lander picks 3, the others 1 each; a spun number wins the pot", () => {
    const l = sp(LIVE, 7);
    const s0 = landOn(ready(3, 1), l);
    const lander = s0.pending!.seat;
    expect(s0.pending).toMatchObject({ kind: "lottery", need: 3, taken: [] });
    expect(() => act(s0, lander, { type: "pick", numbers: [1, 1, 2] })).toThrow();
    expect(() => act(s0, lander, { type: "pick", numbers: [1, 2, 11] })).toThrow();
    const s1 = act(s0, lander, { type: "pick", numbers: [7, 2, 5] });
    const o1 = (lander + 1) % 3, o2 = (lander + 2) % 3;
    expect(s1.pending).toEqual({ kind: "lottery", seat: o1, need: 1, taken: [2, 5, 7] });
    expect(() => act(s1, o1, { type: "pick", numbers: [5] })).toThrow();
    const s2 = act(s1, o1, { type: "pick", numbers: [9] });
    // Spins: 1 (nobody), 3 (nobody), 9 (o1 wins).
    const s3 = act(setup(s2, (c) => { c.rngState = rngWhere((d) => lottoOf(d()) === 1 && lottoOf(d()) === 3 && lottoOf(d()) === 9); }), o2, { type: "pick", numbers: [3 + 1] });
    const spins = s3.log.filter((e) => e.type === "lotterySpin") as { value: number; winner: number | null }[];
    expect(spins.map((x) => x.value)).toEqual([1, 3, 9]);
    expect(lastOf(s3, "lotteryWin")).toMatchObject({ seat: o1, pot: LOTTERY_START_POT });
    expect(s3.log.some((e) => e.type === "cash" && e.seat === o1 && e.why === "lottery" && e.amount === LOTTERY_START_POT)).toBe(true);
    expect(s3.lotteryPot).toBe(LOTTERY_START_POT);
    expect(defaultAction(s1, o1)).toEqual({ type: "pick", numbers: [1] });
  });
  it("the pot grows at the end of a year nobody won it", () => {
    let s = ready(2, 1);
    s = act(s, s.turn, { type: "jump", start: LOVE });
    s = act(s, s.turn, { type: "jump", start: LOVE });
    expect(s.year).toBe(2);
    expect(s.lotteryPot).toBe(LOTTERY_START_POT + LOTTERY_GROWTH);
  });
});

describe("end of the game", () => {
  it("after the last year: houses and cars are sold and money converts at the secret rate", () => {
    let s = ready(2, 9, (c) => {
      c.config.years = 3;
      c.year = 3;
      c.players[0].money = 123_456; c.players[0].life = 5_000; c.players[0].houses = [{ id: "house1", value: 250_000 }];
      c.players[1].money = -50_000; c.players[1].life = 9_000; c.players[1].cars = [{ id: "econ", age: 2 }];
    });
    const rate = s.rate;
    // The turn player jumps; then the other player jumps; the year (and game) ends after the last seat.
    s = act(s, s.turn, { type: "jump", start: LOVE });
    if (s.phase === "play") s = act(s, s.turn, { type: "jump", start: LOVE });
    expect(s.phase).toBe("gameOver");
    const go = lastOf(s, "gameOver")!;
    expect(go.rate).toBe(rate);
    expect(go.sales[0]).toBeGreaterThanOrEqual(250_000);
    expect(go.sales[1]).toBeGreaterThanOrEqual(7_000);
    for (let i = 0; i < 2; i++) expect(go.scores[i]).toBe(go.life[i] + moneyToLife(go.money[i], rate));
    expect(viewFor(s, 0).rate).toBe(rate);
    expect(s.winners!.length).toBeGreaterThan(0);
    checkInvariants(s);
    expect(() => act(s, 0, { type: "spin" })).toThrow(/over/);
  });
  it("defaultAction is always legal", () => {
    let s = fresh(4, 2);
    for (let i = 0; i < 400 && s.phase === "play"; i++) {
      const seat = s.pending!.seat;
      const d = defaultAction(s, seat)!;
      expect(isLegal(s, seat, d)).toBe(true);
      s = applyAction(s, seat, d).state;
    }
  });
});

describe("LIFE card effects", () => {
  type Fx = (typeof LIFE_CARDS)[number]["events"][number]["fx"];
  const cardWith = (section: number, pred: (fx: Fx) => boolean) => LIFE_CARDS.find((c) => pred(c.events[section].fx))!.id;
  const BLANK = [sp(EARN, 3), sp(LEARN, 2), sp(LIVE, 3), sp(LOVE, 3)];
  /** The turn player lands on a blank of `section` and draws `card`. */
  const draw = (section: number, card: number, n = 3, patch?: (c: GameState) => void) =>
    landOn(ready(n, 1), BLANK[section], [], (c) => { c.deck = [card, ...c.deck.filter((x) => x !== card)]; c.discard = c.discard.filter((x) => x !== card); patch?.(c); });
  const has = (k: string) => (fx: Fx) => fx.some((f) => f.k === k);

  it("move back a step, lose a year's salary, every other player donates", () => {
    let s = draw(EARN, cardWith(EARN, (fx) => fx.length === 1 && fx[0].k === "demote"), 3, (c) => { c.players[c.turn].step = 3; });
    const me = lastOf(s, "card")!.seat;
    expect(s.players[me].step).toBe(2);
    s = draw(EARN, cardWith(EARN, has("loseSalary")), 3, (c) => { c.players[c.turn].step = 4; });
    expect(lastOf(s, "cash")).toMatchObject({ seat: me, amount: -300_000 });
    s = draw(EARN, cardWith(EARN, has("othersCash")));
    expect(s.log.filter((e) => e.type === "cash" && e.seat !== me && e.amount === -1_000)).toHaveLength(2);
  });
  it("go to a START space", () => {
    const s = draw(EARN, cardWith(EARN, has("goStart")));
    expect(s.players[lastOf(s, "card")!.seat].pos).toBe(START_SPACES[LIVE]);
  });
  it("choose another player: both go to a START and collect; a pick for children skips players without them", () => {
    const s0 = draw(LOVE, cardWith(LOVE, (fx) => fx.some((f) => f.k === "pick" && f.them.some((x) => x.k === "goStart" && x.n === LIVE))));
    expect(s0.pending).toMatchObject({ kind: "target" });
    const me = s0.pending!.seat;
    const other = (s0.pending as { options: number[] }).options[1];
    expect(() => act(s0, me, { type: "target", seat: me })).toThrow();
    const s1 = act(s0, me, { type: "target", seat: other });
    expect(s1.players[other].pos).toBe(START_SPACES[LIVE]);
    expect(s1.players[me].pos).toBe(START_SPACES[LIVE]);
    expect(s1.players[other].money).toBe(s0.players[other].money + 10_000);
    const kidsCard = cardWith(LOVE, (fx) => fx.some((f) => f.k === "pick" && !!f.kids));
    const s2 = draw(LOVE, kidsCard);
    expect(s2.pending?.kind).not.toBe("target");
    const s3 = draw(LOVE, kidsCard, 3, (c) => { c.players[(c.turn + 2) % 3].kids = 1; });
    expect(s3.pending).toMatchObject({ kind: "target", options: [(s3.pending!.seat + 2) % 3] });
  });
  it("a friend joins you on your space", () => {
    const s0 = draw(LEARN, cardWith(LEARN, (fx) => fx.length === 1 && fx[0].k === "pick" && !!fx[0].join));
    const me = s0.pending!.seat, other = (me + 1) % 3;
    const s1 = act(s0, me, { type: "target", seat: other });
    expect(s1.players[other].pos).toBe(s1.players[me].pos);
  });
  it("change of heart: a new career from step 1; adopting twins needs a marriage", () => {
    const s0 = draw(EARN, cardWith(EARN, has("restartCareer")), 3, (c) => { c.players[c.turn].step = 4; });
    const me = s0.pending!.seat;
    expect(s0.pending).toMatchObject({ kind: "career", restart: true });
    expect(() => act(s0, me, { type: "decline" })).toThrow();
    expect(legalActions(s0, me).some((a) => a.type === "decline")).toBe(false);
    const s1 = act(s0, me, { type: "career", career: 3 });
    expect(s1.players[me]).toMatchObject({ career: 3, step: 0 });
    const adopt = cardWith(LOVE, has("adoptTwins"));
    expect(draw(LOVE, adopt).players[me].kids).toBe(0);
    expect(draw(LOVE, adopt, 3, (c) => { c.players[c.turn].married = true; }).players[me].kids).toBe(2);
  });
});

describe("tuition", () => {
  it("is owed only for a degree / Ph.D that can still be earned", () => {
    const s0 = ready(2, 1, (c) => { c.players[c.turn].pos = sp(LEARN, 6); c.players[c.turn].degree = true; });
    const me = s0.turn;
    const s = spin(s0, 2);
    expect(s.log.some((e) => e.type === "cash" && e.seat === me && e.why === "pay")).toBe(false);
    expect(s.log.some((e) => e.type === "card" && e.seat === me)).toBe(true);
  });
});
