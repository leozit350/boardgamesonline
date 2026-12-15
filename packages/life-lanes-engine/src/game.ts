// Life Lanes turn engine: createGame / applyAction. Pure: applyAction clones its input and returns a
// new state plus the events that explain the change. All randomness comes from the seeded RNG whose
// state is stored in GameState.rngState.

import type { Action, ApplyResult, AssetId, ChancePurpose, GameConfig, GameEvent, GameState, Pending, PlayerState, Reason } from "./types";
import { clone } from "./clone";
import { makeRng, shuffle } from "./rng";
import {
  ANNIVERSARY_GIFT, ANNIVERSARY_LIFE, BABY_GIFT, CAREERS, CARS, CHANCE_FACES, DEGREE_LIFE, HOUSES, INVEST_MAX,
  INVEST_MIN, INVEST_STEP, LIFE_CARDS, LOTTERY_GROWTH, LOTTERY_LANDER_PICKS, LOTTERY_MAX, LOTTERY_OTHER_PICKS, LOTTERY_PRIZE_MAX, LOTTERY_PRIZE_MIN, MAX_BABIES,
  MAX_BABIES_PER_YEAR, PHD_LIFE, RATE_MAX, RATE_MIN, SECTIONS, SPACES, SPIN_MAX, SPIN_MIN, START_SPACES, TRAVEL_COST, WEDDING_GIFT,
  WEDDING_LIFE, type Effect, type SpaceDef,
} from "./data";
import { DEBT_INTEREST, DEFAULT_YEARS, HOUSE_GROWTH, LIFE_PER_CHILD, LOG_SIZE, MAX_PLAYERS, MAX_YEARS, MIN_PLAYERS, MIN_YEARS } from "./constants";
import { assetValue, careerOptions, careerSalary, carPrice, carValue, housePrice, isCar, isHouse, lifePerTurn, meetsReq, moneyToLife, moveBonus, salaryPaid } from "./rules";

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

// ---------------------------------------------------------------- context

interface Ctx {
  s: GameState;
  ev: GameEvent[];
  /** Spaces walked since the last flush (one `move` event per uninterrupted stretch). */
  walk: { seat: number; from: number; path: number[] } | null;
}

function rand(c: Ctx): number {
  const r = makeRng(c.s.rngState);
  const v = r.next();
  c.s.rngState = r.state;
  return v;
}
function flushWalk(c: Ctx): void {
  const w = c.walk;
  if (!w) return;
  c.walk = null;
  c.ev.push({ type: "move", seat: w.seat, from: w.from, to: w.path[w.path.length - 1], path: w.path });
}
function emit(c: Ctx, e: GameEvent): void {
  flushWalk(c);
  c.ev.push(e);
}
function others(s: GameState, seat: number): number[] {
  const n = s.config.numPlayers;
  return Array.from({ length: n - 1 }, (_, i) => (seat + 1 + i) % n);
}

function addCash(c: Ctx, seat: number, amount: number, why: Reason): void {
  if (amount === 0) return;
  c.s.players[seat].money += amount;
  emit(c, { type: "cash", seat, amount, why });
}
function addLife(c: Ctx, seat: number, amount: number, why: Reason): void {
  if (amount === 0) return;
  c.s.players[seat].life += amount;
  emit(c, { type: "life", seat, amount, why });
}
function transfer(c: Ctx, from: number, to: number, amount: number, why: Reason): void {
  if (amount === 0 || from === to) return;
  c.s.players[from].money -= amount;
  c.s.players[to].money += amount;
  emit(c, { type: "transfer", from, to, amount, why });
}

function chance(c: Ctx, seat: number, purpose: ChancePurpose, retry = false): number {
  const v = CHANCE_FACES[Math.floor(rand(c) * CHANCE_FACES.length)];
  emit(c, retry ? { type: "chance", seat, value: v, purpose, ok: v > 0, retry: true } : { type: "chance", seat, value: v, purpose, ok: v > 0 });
  return v;
}

// ---------------------------------------------------------------- setup

export function createGame(config: GameConfig): ApplyResult {
  const n = config.numPlayers;
  if (!isInt(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) fail("bad_config", `${MIN_PLAYERS} to ${MAX_PLAYERS} players`);
  if (!isInt(config.seed)) fail("bad_config", "seed must be an integer");
  const years = config.years ?? DEFAULT_YEARS;
  if (!isInt(years) || years < MIN_YEARS || years > MAX_YEARS) fail("bad_config", `${MIN_YEARS} to ${MAX_YEARS} years`);
  const rng = makeRng(config.seed);
  const deck = shuffle(LIFE_CARDS.map((x) => x.id), rng.next);
  const rate = RATE_MIN + Math.floor(rng.next() * (RATE_MAX - RATE_MIN + 1));
  const first = Math.floor(rng.next() * n);
  const players: PlayerState[] = Array.from({ length: n }, () => ({
    started: false, pos: START_SPACES[0], career: 0, step: 0, money: 0, life: 0, degree: false, phd: false, married: false, kids: 0,
    babiesThisYear: 0, houses: [], cars: [], turns: 0,
  }));
  const state: GameState = {
    config: { numPlayers: n, seed: config.seed, years },
    phase: "play",
    players,
    turn: first,
    first,
    year: 1,
    turnCount: 0,
    move: null,
    pending: null,
    lottery: null,
    lotteryPot: 0,
    deck,
    discard: [],
    rate,
    lastSpin: null,
    log: [],
    winners: null,
    scores: null,
    rngState: rng.state,
    version: 0,
  };
  const c: Ctx = { s: state, ev: [], walk: null };
  emit(c, { type: "gameStart", first, years });
  startTurn(c);
  state.log = c.ev.slice();
  return { state, events: c.ev };
}

// ---------------------------------------------------------------- queries (work on GameState or PlayerView)

/** Seats that may act now (always at most one). */
export function toAct(t: { phase: "play" | "gameOver"; pending: Pending | null }): number[] {
  return t.phase === "play" && t.pending ? [t.pending.seat] : [];
}

// ---------------------------------------------------------------- turn flow

function startTurn(c: Ctx): void {
  const s = c.s;
  s.turnCount++;
  s.lastSpin = null;
  emit(c, { type: "turnStart", seat: s.turn, year: s.year, turnCount: s.turnCount });
  if (!s.players[s.turn].started) {
    s.pending = { kind: "setup", seat: s.turn };
    return;
  }
  padTurnStart(c, s.turn);
  s.pending = { kind: "turn", seat: s.turn };
}

/** The pad's turn-start accounting: assets age, salary, interest, LIFE. */
function padTurnStart(c: Ctx, seat: number): void {
  const p = c.s.players[seat];
  p.turns++;
  const first = p.turns === 1;
  p.babiesThisYear = 0;
  if (!first) {
    for (const h of p.houses) h.value = Math.round(h.value * (1 + HOUSE_GROWTH));
    for (const car of p.cars) car.age++;
  }
  const salary = salaryPaid(p);
  p.money += salary;
  const interest = p.money < 0 ? Math.ceil(-p.money * DEBT_INTEREST) : 0;
  p.money -= interest;
  const life = lifePerTurn(p);
  p.life += life;
  emit(c, { type: "pad", seat, salary, interest, life });
}

function endTurn(c: Ctx): void {
  const s = c.s;
  s.pending = null;
  s.move = null;
  flushWalk(c);
  const next = (s.turn + 1) % s.config.numPlayers;
  if (next === s.first) {
    emit(c, { type: "yearEnd", year: s.year });
    if (s.year >= s.config.years) return endGame(c);
    s.year++;
  }
  s.turn = next;
  startTurn(c);
}

/** Sell every house and car, convert money to LIFE at the secret rate, rank by LIFE. */
function endGame(c: Ctx): void {
  const s = c.s;
  s.phase = "gameOver";
  s.pending = null;
  const sales: number[] = [], money: number[] = [], moneyLife: number[] = [], life: number[] = [];
  for (const p of s.players) {
    const sale = assetValue(p);
    p.houses = [];
    p.cars = [];
    p.money += sale;
    const ml = moneyToLife(p.money, s.rate);
    life.push(p.life);
    p.life += ml;
    sales.push(sale);
    money.push(p.money);
    moneyLife.push(ml);
  }
  const scores = s.players.map((p) => p.life);
  const best = Math.max(...scores);
  s.scores = scores;
  s.winners = scores.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0);
  emit(c, { type: "gameOver", rate: s.rate, winners: s.winners.slice(), scores: scores.slice(), sales, money, moneyLife, life });
}

/** After a decision (or a space without one): keep moving if moves are left, else end the turn. */
function afterDecision(c: Ctx): void {
  c.s.pending = null;
  if (c.s.move && c.s.move.left > 0) advance(c);
  else endTurn(c);
}

function advance(c: Ctx): void {
  const s = c.s;
  const m = s.move!;
  const p = s.players[m.seat];
  while (m.left > 0) {
    const here = SPACES[p.pos];
    if (here.next.length > 1) {
      flushWalk(c);
      s.pending = { kind: "route", seat: m.seat, at: p.pos, options: here.next.slice(), left: m.left };
      return;
    }
    if (enter(c, here.next[0])) return;
  }
  endTurn(c);
}

/** Step onto `to`. Returns true when the game now waits for a decision. */
function enter(c: Ctx, to: number): boolean {
  const s = c.s;
  const m = s.move!;
  const p = s.players[m.seat];
  if (!c.walk) c.walk = { seat: m.seat, from: p.pos, path: [] };
  c.walk.path.push(to);
  p.pos = to;
  m.left--;
  const sp = SPACES[to];
  if (sp.color === "red") m.left = 0;
  const final = m.left === 0;
  if (!final && sp.color !== "pink") return false;
  resolveSpace(c, m.seat, sp, !final);
  return s.pending !== null;
}

// ---------------------------------------------------------------- spaces

function resolveSpace(c: Ctx, seat: number, sp: SpaceDef, passing: boolean): void {
  const s = c.s;
  const p = s.players[seat];
  emit(c, { type: "space", seat, space: sp.id, passing });
  switch (sp.kind) {
    case "start":
    case "blank":
      return drawCard(c, seat, sp.section);
    // A promotion that cannot happen (top step, missing degree / Ph.D, failed CHANCE) leaves the salary where it is.
    case "promo1":
      promoteOnce(c, seat, null);
      return;
    case "promo2": {
      const retry = { left: 1 };
      if (promoteOnce(c, seat, retry) === "ok") promoteOnce(c, seat, retry);
      return;
    }
    case "venture":
    case "auction":
      s.pending = { kind: "invest", seat, what: sp.kind };
      return;
    case "pay":
      return addCash(c, seat, -(sp.amount ?? 0), "pay");
    case "lifePoints":
      return addLife(c, seat, sp.amount ?? 0, "lifeSpace");
    case "travel":
      return addCash(c, seat, -TRAVEL_COST, "travel");
    // The rules give no exemption: the LIFE points come every time.
    case "degree":
      p.degree = true;
      emit(c, { type: "degree", seat, phd: false });
      addLife(c, seat, DEGREE_LIFE, "degree");
      return;
    case "phd":
      p.phd = true;
      emit(c, { type: "degree", seat, phd: true });
      addLife(c, seat, PHD_LIFE, "phd");
      promoteOnce(c, seat, null);
      return;
    case "newCareer": {
      const options = careerOptions(p);
      if (options.length === 0) return drawCard(c, seat, sp.section);
      s.pending = { kind: "career", seat, options };
      return;
    }
    case "marriage": {
      const anniversary = p.married;
      p.married = true;
      emit(c, { type: "married", seat, anniversary });
      for (const o of others(s, seat)) transfer(c, o, seat, anniversary ? ANNIVERSARY_GIFT : WEDDING_GIFT, anniversary ? "anniversary" : "wedding");
      addLife(c, seat, anniversary ? ANNIVERSARY_LIFE : WEDDING_LIFE, anniversary ? "anniversary" : "wedding");
      return;
    }
    case "tryBaby": {
      if (babyRoom(c, seat) <= 0) return drawCard(c, seat, sp.section);
      const v = chance(c, seat, "baby");
      if (v === 0) emit(c, { type: "noBaby", seat, why: "chance" });
      else addBabies(c, seat, v, "try");
      return;
    }
    case "babyBoy":
    case "babyGirl":
    case "twins":
      if (babyRoom(c, seat) <= 0) return drawCard(c, seat, sp.section);
      addBabies(c, seat, sp.kind === "twins" ? 2 : 1, sp.kind === "twins" ? "twins" : sp.kind === "babyBoy" ? "boy" : "girl");
      return;
    case "house":
    case "car":
      s.pending = { kind: "shop", seat, what: sp.kind };
      return;
    case "lottery":
      // The pod settles on a random prize in whole thousands before anyone picks.
      s.lotteryPot = LOTTERY_PRIZE_MIN + 1_000 * Math.floor(rand(c) * ((LOTTERY_PRIZE_MAX - LOTTERY_PRIZE_MIN) / 1_000 + 1));
      emit(c, { type: "lotteryStart", seat, pot: s.lotteryPot });
      s.lottery = { lander: seat, picks: s.players.map(() => []), queue: others(s, seat) };
      s.pending = { kind: "lottery", seat, need: LOTTERY_LANDER_PICKS, taken: [] };
      return;
  }
}

/** Babies `seat` may still have now (per-year and lifetime caps); emits why when 0. */
function babyRoom(c: Ctx, seat: number): number {
  const p = c.s.players[seat];
  const room = Math.min(MAX_BABIES_PER_YEAR - p.babiesThisYear, MAX_BABIES - p.kids);
  if (room <= 0) emit(c, { type: "noBaby", seat, why: p.kids >= MAX_BABIES ? "lifeCap" : "yearCap" });
  return room;
}

function addBabies(c: Ctx, seat: number, n: number, kind: "boy" | "girl" | "twins" | "try"): void {
  const p = c.s.players[seat];
  const k = Math.min(n, MAX_BABIES_PER_YEAR - p.babiesThisYear, MAX_BABIES - p.kids);
  if (k <= 0) return;
  p.kids += k;
  p.babiesThisYear += k;
  emit(c, { type: "babies", seat, count: k, kind });
  for (const o of others(c.s, seat)) transfer(c, o, seat, BABY_GIFT * k, "baby");
  addLife(c, seat, LIFE_PER_CHILD * k, "baby");
}

type PromoResult = "ok" | "top" | "degree" | "phd" | "chance";

/** One promotion. `retry` (shared across a +2 space) allows re-spinning a failed CHANCE once. */
function promoteOnce(c: Ctx, seat: number, retry: { left: number } | null): PromoResult {
  const p = c.s.players[seat];
  if (p.step >= CAREERS[p.career].steps.length - 1) {
    emit(c, { type: "noPromotion", seat, why: "top" });
    return "top";
  }
  const next = CAREERS[p.career].steps[p.step + 1];
  if (!meetsReq(p, next.req)) {
    const why = next.req === "P" ? "phd" : "degree";
    emit(c, { type: "noPromotion", seat, why });
    return why;
  }
  if (next.req === "c") {
    let ok = chance(c, seat, "promotion") > 0;
    while (!ok && retry && retry.left > 0) {
      retry.left--;
      ok = chance(c, seat, "promotion", true) > 0;
    }
    if (!ok) {
      emit(c, { type: "noPromotion", seat, why: "chance" });
      return "chance";
    }
  }
  const from = p.step;
  p.step++;
  emit(c, { type: "promotion", seat, from, to: p.step });
  return "ok";
}

// ---------------------------------------------------------------- LIFE cards

/** Players a "choose another player" effect may pick: others who already took a turn (with children, if asked). */
function pickOptions(s: GameState, seat: number, f: Extract<Effect, { k: "pick" }>): number[] {
  return others(s, seat).filter((o) => s.players[o].started && (!f.kids || s.players[o].kids > 0));
}

function drawCard(c: Ctx, seat: number, section: number): void {
  const s = c.s;
  let id = -1;
  // A card that asks you to choose another player when nobody can be chosen is put away: draw another.
  for (let tries = 0; tries <= LIFE_CARDS.length; tries++) {
    if (s.deck.length === 0) {
      s.deck = shuffle(s.discard, () => rand(c));
      s.discard = [];
    }
    id = s.deck.shift()!;
    s.discard.push(id);
    const pick = LIFE_CARDS[id].events[section].fx.find((f) => f.k === "pick") as Extract<Effect, { k: "pick" }> | undefined;
    if (!pick || pickOptions(s, seat, pick).length > 0) break;
  }
  const e = LIFE_CARDS[id].events[section];
  emit(c, { type: "card", seat, card: id, section, text: e.text });
  for (const f of e.fx) applyEffect(c, seat, f);
}

/** Move a pawn without resolving anything (a LIFE card). The drawer's move, if any, ends. */
function sendPawn(c: Ctx, seat: number, to: number, why: "start" | "join"): void {
  const p = c.s.players[seat];
  if (p.pos === to) return;
  emit(c, { type: "sent", seat, from: p.pos, to, why });
  p.pos = to;
  if (c.s.move && c.s.move.seat === seat) c.s.move.left = 0;
}

/** Draw a LIFE card for the space the player stands on, then continue (unless the card asks for a choice). */
function cardThenContinue(c: Ctx, seat: number): void {
  c.s.pending = null;
  drawCard(c, seat, SPACES[c.s.players[seat].pos].section);
  if (!c.s.pending) afterDecision(c);
}

function applyEffect(c: Ctx, seat: number, f: Effect): void {
  const s = c.s;
  const p = s.players[seat];
  switch (f.k) {
    case "cash": return addCash(c, seat, f.n, "card");
    case "life": return addLife(c, seat, f.n, "card");
    case "promote": promoteOnce(c, seat, null); return;
    case "demote":
      if (p.step > 0) {
        emit(c, { type: "demotion", seat, from: p.step, to: p.step - 1 });
        p.step--;
      }
      return;
    case "loseSalary": return addCash(c, seat, -careerSalary(p), "card");
    case "goStart": return sendPawn(c, seat, START_SPACES[f.n], "start");
    case "othersCash": for (const o of others(s, seat)) addCash(c, o, f.n, "card"); return;
    case "lifeAll": for (let i = 0; i < s.players.length; i++) addLife(c, i, f.n, "card"); return;
    case "cashKids": return addCash(c, seat, f.n * p.kids, "card");
    case "adoptTwins":
      if (p.married) {
        const k = Math.min(2, MAX_BABIES - p.kids);
        if (k > 0) {
          p.kids += k;
          emit(c, { type: "babies", seat, count: k, kind: "twins" });
          addLife(c, seat, LIFE_PER_CHILD * k, "baby");
        }
      }
      return;
    case "restartCareer":
      s.pending = { kind: "career", seat, options: CAREERS.filter((x) => x.id !== p.career).map((x) => x.id), restart: true };
      return;
    case "pick": {
      const options = pickOptions(s, seat, f);
      if (options.length === 0) return; // drawCard never lets this happen
      const ev = [...s.log, ...c.ev].reverse().find((e) => e.type === "card") as Extract<GameEvent, { type: "card" }>;
      s.pending = { kind: "target", seat, options, card: ev.card, section: ev.section };
      return;
    }
  }
}

// ---------------------------------------------------------------- actions

function sectionOf(x: unknown): number {
  if (!isInt(x) || x < 0 || x >= SECTIONS.length) fail("bad_start", "pick a START space (section 0..3)");
  return x;
}

function handle(c: Ctx, seat: number, a: Action): void {
  const s = c.s;
  const pend = s.pending!;
  if (seat !== pend.seat) fail("not_your_turn", "it is not your decision");
  const p = s.players[seat];
  switch (pend.kind) {
    case "setup":
      if (a.type !== "setup") break;
      if (!isInt(a.career) || a.career < 0 || a.career >= CAREERS.length) fail("bad_career", "unknown career");
      p.career = a.career;
      p.step = 0;
      p.pos = START_SPACES[sectionOf(a.start)];
      p.started = true;
      emit(c, { type: "setup", seat, career: a.career, start: a.start });
      padTurnStart(c, seat);
      s.pending = { kind: "turn", seat };
      return;
    case "turn":
      if (a.type === "spin") {
        const value = SPIN_MIN + Math.floor(rand(c) * (SPIN_MAX - SPIN_MIN + 1));
        const bonus = moveBonus(p);
        s.lastSpin = value;
        emit(c, { type: "spin", seat, value, bonus, total: value + bonus });
        s.pending = null;
        s.move = { seat, left: value + bonus };
        return advance(c);
      }
      if (a.type === "jump") {
        const to = START_SPACES[sectionOf(a.start)];
        if (to === p.pos) fail("already_there", "you are already on that START space");
        emit(c, { type: "jump", seat, from: p.pos, to });
        p.pos = to;
        return endTurn(c);
      }
      break;
    case "route":
      if (a.type !== "route") break;
      if (!pend.options.includes(a.to)) fail("bad_route", "choose one of the marked spaces");
      s.pending = null;
      if (enter(c, a.to)) return;
      return advance(c);
    case "career":
      if (a.type === "decline") {
        if (pend.restart) fail("must_choose", "choose a new career");
        emit(c, { type: "declined", seat, kind: "career" });
        return afterDecision(c);
      }
      if (a.type !== "career") break;
      if (!pend.options.includes(a.career)) fail("bad_career", "you cannot switch to that career");
      if (pend.restart) {
        emit(c, { type: "career", seat, from: p.career, to: a.career, step: 0, restart: true });
        p.career = a.career;
        p.step = 0;
        return afterDecision(c);
      }
      if (CAREERS[a.career].steps[p.step].req === "c" && chance(c, seat, "career") === 0) {
        emit(c, { type: "declined", seat, kind: "career" });
        return afterDecision(c);
      }
      emit(c, { type: "career", seat, from: p.career, to: a.career, step: p.step });
      p.career = a.career;
      return afterDecision(c);
    case "invest":
      if (a.type === "decline") {
        emit(c, { type: "declined", seat, kind: "invest" });
        return cardThenContinue(c, seat);
      }
      if (a.type !== "invest") break;
      if (!isInt(a.amount) || a.amount < INVEST_MIN || a.amount > INVEST_MAX || a.amount % INVEST_STEP !== 0) fail("bad_amount", `invest ${INVEST_MIN} to ${INVEST_MAX} in steps of ${INVEST_STEP}`);
      {
        const won = chance(c, seat, pend.what) > 0;
        emit(c, { type: "invest", seat, amount: a.amount, won, what: pend.what });
        addCash(c, seat, won ? a.amount : -a.amount, pend.what);
      }
      return afterDecision(c);
    case "shop": {
      if (a.type === "decline") {
        emit(c, { type: "declined", seat, kind: "shop" });
        return cardThenContinue(c, seat);
      }
      if (a.type !== "buy" && a.type !== "sell") break;
      const item = a.item as AssetId;
      const ok = typeof item === "string" && (pend.what === "house" ? isHouse(item) : isCar(item));
      if (!ok) fail("bad_item", `choose a ${pend.what}`);
      const owned = isHouse(item) ? p.houses.some((h) => h.id === item) : p.cars.some((x) => x.id === item);
      if (a.type === "buy") {
        if (owned) fail("owned", "you already own one");
        const price = isHouse(item) ? housePrice(item) : carPrice(item);
        if (isHouse(item)) p.houses.push({ id: item, value: price });
        else p.cars.push({ id: item, age: 0 });
        emit(c, { type: "asset", seat, item, bought: true, price });
        addCash(c, seat, -price, "buy");
      } else {
        if (!owned) fail("not_owned", "you do not own one");
        let price: number;
        if (isHouse(item)) {
          const i = p.houses.findIndex((h) => h.id === item);
          price = p.houses[i].value;
          p.houses.splice(i, 1);
        } else {
          const i = p.cars.findIndex((x) => x.id === item);
          price = carValue(p.cars[i]);
          p.cars.splice(i, 1);
        }
        emit(c, { type: "asset", seat, item, bought: false, price });
        addCash(c, seat, price, "sell");
      }
      return afterDecision(c);
    }
    case "target": {
      if (a.type !== "target") break;
      if (!pend.options.includes(a.seat)) fail("bad_target", "choose one of the other players");
      const f = LIFE_CARDS[pend.card].events[pend.section].fx.find((x) => x.k === "pick") as Extract<Effect, { k: "pick" }>;
      emit(c, { type: "target", seat, target: a.seat });
      s.pending = null;
      if (f.join) sendPawn(c, a.seat, p.pos, "join");
      for (const e of f.them) applyEffect(c, a.seat, e);
      return afterDecision(c);
    }
    case "lottery": {
      if (a.type !== "pick") break;
      const nums = a.numbers;
      if (!Array.isArray(nums) || nums.length !== pend.need || !nums.every((x) => isInt(x) && x >= 1 && x <= LOTTERY_MAX) || new Set(nums).size !== nums.length || nums.some((x) => pend.taken.includes(x))) {
        fail("bad_numbers", `pick ${pend.need} different free numbers from 1 to ${LOTTERY_MAX}`);
      }
      const L = s.lottery!;
      L.picks[seat] = nums.slice().sort((x, y) => x - y);
      emit(c, { type: "lotteryPick", seat, numbers: L.picks[seat].slice() });
      const nextSeat = L.queue.shift();
      if (nextSeat !== undefined) {
        s.pending = { kind: "lottery", seat: nextSeat, need: LOTTERY_OTHER_PICKS, taken: L.picks.flat().sort((x, y) => x - y) };
        return;
      }
      runLottery(c);
      return afterDecision(c);
    }
  }
  fail("bad_action", `action ${String((a as { type?: unknown }).type)} is not allowed now (${pend.kind})`);
}

/** Spin until a picked number comes up; its owner wins the pot, which grows after every spin without a winner. */
function runLottery(c: Ctx): void {
  const s = c.s;
  const L = s.lottery!;
  let winner = -1;
  for (let i = 0; i < 500 && winner < 0; i++) {
    const v = 1 + Math.floor(rand(c) * LOTTERY_MAX);
    winner = L.picks.findIndex((ns) => ns.includes(v));
    if (winner < 0) s.lotteryPot += LOTTERY_GROWTH;
    emit(c, { type: "lotterySpin", value: v, winner: winner < 0 ? null : winner, pot: s.lotteryPot });
  }
  if (winner < 0) winner = L.lander; // unreachable: picked numbers always exist
  const pot = s.lotteryPot;
  emit(c, { type: "lotteryWin", seat: winner, pot });
  addCash(c, winner, pot, "lottery");
  s.lotteryPot = 0;
  s.lottery = null;
}

/**
 * Apply one action for `seat`. Throws RuleError when it is illegal; the input state is never
 * modified.
 */
export function applyAction(state: GameState, seat: number, action: Action): ApplyResult {
  if (state.phase === "gameOver") fail("game_over", "the game is over");
  if (!state.pending) fail("no_pending", "nothing to do");
  if (!action || typeof action !== "object" || typeof (action as { type?: unknown }).type !== "string") fail("bad_action", "malformed action");
  // The log is append-only and its entries are never mutated, so it is shared instead of deep-copied.
  const c: Ctx = { s: { ...clone({ ...state, log: [] }), log: state.log }, ev: [], walk: null };
  handle(c, seat, action);
  flushWalk(c);
  c.s.version = state.version + 1;
  c.s.log = c.s.log.concat(c.ev).slice(-LOG_SIZE);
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

/**
 * The action applied when a seat times out: a pseudo-random career from the START of Earn It; spin;
 * stay in the section at a fork; keep the career; decline offers (a LIFE card); the lowest free
 * lottery numbers. null when that seat has nothing to do.
 */
export function defaultAction(state: GameState, seat: number): Action | null {
  const p = state.pending;
  if (state.phase !== "play" || !p || seat !== p.seat) return null;
  switch (p.kind) {
    case "setup": {
      const r = makeRng((state.rngState ^ Math.imul(state.version + 1, 0x9e3779b1)) | 0).next();
      return { type: "setup", career: Math.floor(r * CAREERS.length), start: 0 };
    }
    case "turn": return { type: "spin" };
    case "route": return { type: "route", to: p.options[0] };
    case "career": return p.restart ? { type: "career", career: p.options[0] } : { type: "decline" };
    case "invest": case "shop": return { type: "decline" };
    case "target": return { type: "target", seat: p.options[0] };
    case "lottery": {
      const free: number[] = [];
      for (let x = 1; x <= LOTTERY_MAX && free.length < p.need; x++) if (!p.taken.includes(x)) free.push(x);
      return { type: "pick", numbers: free };
    }
  }
}

/** Items that can be bought / sold on a shop space right now. */
export function shopChoices(p: { houses: { id: string }[]; cars: { id: string }[] }, what: "house" | "car"): { buy: AssetId[]; sell: AssetId[] } {
  if (what === "house") return { buy: HOUSES.filter((h) => !p.houses.some((x) => x.id === h.id)).map((h) => h.id), sell: p.houses.map((h) => h.id as AssetId) };
  return { buy: CARS.filter((h) => !p.cars.some((x) => x.id === h.id)).map((h) => h.id), sell: p.cars.map((h) => h.id as AssetId) };
}
