// Life Lanes bots. They see only a PlayerView (the secret rate is unknown: they assume the middle of
// the range). Every level is a cheap heuristic (microseconds per decision), safe for the Worker's
// CPU budget.
//
//   easy    random careers and routes, never jumps, random offers
//   normal  sensible careers, follows the section that looks best at forks, simple buy rules
//   hard    values every section in LIFE points (promotions, degrees, marriage, children, +LIFE
//           spaces) for its own situation and the years left, jumps to a better section when no
//           crossing is near, compares every offer with the average LIFE card it would draw instead

import type { Action, AssetId, BotLevel, PlayerView, SeatView } from "./types";
import {
  CAREERS, CARS, DEGREE_LIFE, EARN, HOUSES, INVEST_MAX, INVEST_MIN, INVEST_STEP, LEARN, LIFE_CARDS, LIVE, LOTTERY_MAX, LOVE,
  PHD_LIFE, RATE_MAX, RATE_MIN, SECTIONS, SPACES, START_SPACES, WEDDING_LIFE, type Effect, type StepReq,
} from "./data";
import { CAR_SALARY_CUT, HOUSE_GROWTH, LIFE_MARRIED, LIFE_PER_CHILD, LIFE_PER_HOUSE } from "./constants";
import { careerSalary, meetsReq } from "./rules";
import { shopChoices } from "./game";

export type { BotLevel };

export interface BotOptions {
  /** Unused (all levels are cheap); accepted for API symmetry with other engines. */
  budgetMs?: number;
}

/** The bots' guess of the secret rate. */
const RATE = (RATE_MIN + RATE_MAX) / 2;
const REQ_ODDS: Record<StepReq, number> = { "": 1, c: 2 / 3, d: 0.6, P: 0.35 };

function pick<T>(xs: readonly T[], rng: () => number): T {
  return xs[Math.floor(rng() * xs.length)];
}

/** Turns this player still gets, counting the current one. */
function turnsLeft(v: PlayerView, seat: number): number {
  const done = v.turn === seat || (v.turn - v.first + v.numPlayers) % v.numPlayers > (seat - v.first + v.numPlayers) % v.numPlayers;
  return Math.max(1, v.years - v.year + (done ? 1 : 0));
}

/** Rough LIFE-point worth of a list of card effects for player `p` (cash at RATE). */
function fxWorth(fx: readonly Effect[], p: SeatView, n: number): number {
  let t = 0;
  for (const f of fx) {
    switch (f.k) {
      case "cash": t += f.n / RATE; break;
      case "life": case "lifeAll": t += f.n; break;
      case "promote": t += 300; break;
      case "demote": t -= 300; break;
      case "loseSalary": t -= careerSalary(p) / RATE; break;
      case "othersCash": t -= (f.n * (n - 1)) / RATE / 2; break;
      case "cashKids": t += (f.n * p.kids) / RATE; break;
      case "adoptTwins": t += p.married ? 500 : 0; break;
      case "restartCareer": t -= p.step * 200; break;
      case "pick": case "goStart": break;
    }
  }
  return t;
}

/** Average LIFE-point worth of one LIFE card event per section for this player. */
function cardWorth(p: SeatView, n: number, section: number): number {
  let t = 0;
  for (const card of LIFE_CARDS) t += fxWorth(card.events[section].fx, p, n);
  return t / LIFE_CARDS.length;
}

/**
 * Salary gain (LIFE points over the remaining turns) of the next `depth` promotions, stopping at the
 * first step the player cannot reach yet. Roughly two promotions come per turn spent in Earn It.
 */
function promoGain(p: { career: number; step: number; degree: boolean; phd: boolean }, left: number, depth = 1): number {
  const steps = CAREERS[p.career].steps;
  let t = 0, odds = 1;
  for (let k = 1; k <= depth && p.step + k < steps.length; k++) {
    const next = steps[p.step + k];
    if (!meetsReq(p, next.req)) break;
    if (next.req === "c") odds *= 2 / 3;
    t += ((next.salary - steps[p.step + k - 1].salary) * Math.max(0, left - Math.ceil(k / 2)) * odds) / RATE;
  }
  return t;
}

/**
 * How attractive each section is for `seat` right now, in rough LIFE points (index = section).
 * Exported for tests and the hard bot's routing.
 */
export function sectionValues(v: PlayerView, seat: number): number[] {
  const p = v.players[seat];
  const left = turnsLeft(v, seat);
  const steps = CAREERS[p.career].steps;
  const out = [0, 0, 0, 0];
  // Earn It: one +1 and one +2 Promotion space per loop, and the Business Venture loop.
  out[EARN] = promoGain(p, left, 3) * 0.6 + 700;
  // Learn It: a degree / Ph.D, worth more when it unlocks the next step.
  const next = p.step < steps.length - 1 ? steps[p.step + 1] : null;
  const unlock = next ? ((next.salary - steps[p.step].salary) * Math.max(0, left - 2)) / RATE : 0;
  if (!p.degree) out[LEARN] = DEGREE_LIFE - 20_000 / RATE + (next?.req === "d" ? unlock : 0.2 * unlock);
  else if (!p.phd) out[LEARN] = PHD_LIFE - 10_000 / RATE + promoGain({ ...p, phd: true }, left, 1) * 0.5 + (next?.req === "P" ? unlock : 0.1 * unlock);
  else out[LEARN] = 300;
  // Live It: two +1,000 LIFE spaces (pink, collected in passing), auctions, one travel STOP.
  out[LIVE] = 2_000;
  // Love It: marriage first, then anniversaries and children (children cut the salary).
  const kidNet = (LIFE_PER_CHILD - (0.1 * careerSalary(p)) / RATE) * Math.max(0, left - 1);
  out[LOVE] = p.married ? 1_000 + Math.max(0, kidNet) : WEDDING_LIFE + LIFE_MARRIED * Math.max(0, left - 1);
  if (left <= 1) out[LOVE] = p.married ? 800 : WEDDING_LIFE;
  return out;
}

function bestIndex(xs: number[]): number {
  let b = 0;
  for (let i = 1; i < xs.length; i++) if (xs[i] > xs[b]) b = i;
  return b;
}

/** Worth of landing on / passing one space (pink spaces always count, others only when landed on). */
function spaceWorth(v: PlayerView, seat: number, id: number, left: number): number {
  const sp = SPACES[id];
  const p = v.players[seat];
  const land = sp.color === "pink" ? 1 : 0.18;
  let w = 0;
  switch (sp.kind) {
    case "promo1": w = promoGain(p, left, 1); break;
    case "promo2": w = promoGain(p, left, 2); break;
    case "venture": case "auction": w = 350; break;
    case "pay": w = -(sp.amount ?? 0) / RATE; break;
    case "lifePoints": w = sp.amount ?? 0; break;
    case "travel": w = -200; break;
    case "degree": w = DEGREE_LIFE; break;
    case "phd": w = PHD_LIFE + promoGain({ ...p, phd: true }, left, 1); break;
    case "marriage": w = p.married ? 3_000 : WEDDING_LIFE + LIFE_MARRIED * Math.max(0, left - 1); break;
    case "tryBaby": case "babyBoy": case "babyGirl": case "twins": w = (LIFE_PER_CHILD - (0.1 * careerSalary(p)) / RATE) * Math.max(0, left - 1) * (sp.kind === "twins" ? 2 : 1); break;
    default: w = 300;
  }
  return w * land;
}

/** The section a route option leads into: ring spaces lead on to the next START's section. */
function routeSection(id: number): number {
  let at = id;
  for (let i = 0; i < 10 && SPACES[at].lane === "ring"; i++) at = SPACES[at].next[0];
  return SPACES[at].section;
}

/** Worth of the next `steps` spaces down a branch (first lane at later forks). */
function pathWorth(v: PlayerView, seat: number, from: number, left: number, steps = 10): number {
  let t = 0, at = from;
  for (let i = 0; i < steps; i++) {
    t += spaceWorth(v, seat, at, left) * (1 - i * 0.05);
    if (SPACES[at].color === "red") break;
    at = SPACES[at].next[0];
  }
  return t;
}

function careerScore(id: number, step: number, level: BotLevel): number {
  const steps = CAREERS[id].steps;
  let t = 0;
  for (let k = step; k < steps.length; k++) {
    const w = level === "hard" ? [1, 0.9, 0.6, 0.35, 0.15, 0.06, 0.02][k - step] : k === step ? 1 : 0;
    t += steps[k].salary * w * REQ_ODDS[steps[k].req];
  }
  return t;
}

export function chooseBotAction(view: PlayerView, level: BotLevel, rng: () => number, _opts: BotOptions = {}): Action | null {
  const v = view;
  const me = v.viewer;
  const pend = v.pending;
  if (me === null || v.phase !== "play" || !pend || pend.seat !== me) return null;
  const p = v.players[me];
  const left = turnsLeft(v, me);
  const section = SPACES[p.pos].section;
  const card = (s: number) => cardWorth(p, v.numPlayers, s);

  switch (pend.kind) {
    case "setup": {
      if (level === "easy") return { type: "setup", career: Math.floor(rng() * CAREERS.length), start: Math.floor(rng() * SECTIONS.length) };
      // Early steps without requirements matter most; hard bots also weigh the top of the ladder.
      const score = (id: number) => {
        const st = CAREERS[id].steps;
        const early = st.slice(1, 4).every((x) => x.req === "" || x.req === "c") ? 1 : 0.7;
        return level === "hard"
          ? early * (st[2].salary + st[3].salary * 1.2 + st[4].salary * REQ_ODDS[st[4].req] + 0.6 * st[5].salary * REQ_ODDS[st[5].req] + 0.3 * st[6].salary * REQ_ODDS[st[6].req])
          : early * (st[3].salary + 0.3 * st[4].salary);
      };
      const ranked = CAREERS.map((c) => c.id).sort((a, b) => score(b) - score(a));
      const career = level === "hard" ? ranked[0] : ranked[Math.floor(rng() * 4)];
      const start = level === "hard" ? LOVE : rng() < 0.5 ? LOVE : EARN;
      return { type: "setup", career, start };
    }
    case "turn": {
      if (level === "easy") return { type: "spin" };
      const vals = sectionValues(v, me);
      const best = bestIndex(vals);
      if (best === section || START_SPACES[best] === p.pos) return { type: "spin" };
      const gap = vals[best] - vals[section];
      if (level === "normal") return gap > 6_000 && left > 2 ? { type: "jump", start: best } : { type: "spin" };
      return gap > 2_500 && left > 1 ? { type: "jump", start: best } : { type: "spin" };
    }
    case "route": {
      if (level === "easy") return { type: "route", to: pick(pend.options, rng) };
      const vals = sectionValues(v, me);
      const noise = level === "normal" ? 1_500 : 0;
      let best = pend.options[0], bv = -Infinity;
      for (const o of pend.options) {
        const x = vals[routeSection(o)] + (level === "hard" ? pathWorth(v, me, o, left) : 0) + rng() * noise;
        if (x > bv) { bv = x; best = o; }
      }
      return { type: "route", to: best };
    }
    case "career": {
      if (pend.restart) {
        if (level === "easy") return { type: "career", career: pick(pend.options, rng) };
        let best = pend.options[0];
        for (const id of pend.options) if (careerScore(id, 0, "hard") > careerScore(best, 0, "hard")) best = id;
        return { type: "career", career: best };
      }
      if (level === "easy") return rng() < 0.3 ? { type: "career", career: pick(pend.options, rng) } : { type: "decline" };
      const mine = careerScore(p.career, p.step, level);
      let best = -1, bs = mine * 1.05;
      for (const id of pend.options) {
        const s = careerScore(id, p.step, level);
        if (s > bs) { bs = s; best = id; }
      }
      return best >= 0 ? { type: "career", career: best } : { type: "decline" };
    }
    case "invest": {
      if (level === "easy") return rng() < 0.3 ? { type: "decline" } : { type: "invest", amount: INVEST_MIN + INVEST_STEP * Math.floor(rng() * ((INVEST_MAX - INVEST_MIN) / INVEST_STEP + 1)) };
      if (level === "normal") return p.money >= 50_000 ? { type: "invest", amount: 50_000 } : { type: "decline" };
      // Expected gain of a stake x is x/3 (2 in 3 to double it); never borrow for it.
      const x = Math.min(INVEST_MAX, Math.floor(Math.max(0, p.money) / INVEST_STEP) * INVEST_STEP);
      return x >= INVEST_MIN && x / 3 / RATE > card(section) ? { type: "invest", amount: x } : { type: "decline" };
    }
    case "shop": {
      const ch = shopChoices(p, pend.what);
      if (level === "easy") {
        const opts: Action[] = [{ type: "decline" }, ...ch.buy.filter((i) => priceOf(i) <= Math.max(0, p.money)).map((item): Action => ({ type: "buy", item }))];
        return pick(opts, rng);
      }
      if (pend.what === "house") return shopHouse(p, ch, left, level, card(section));
      return shopCar(p, ch, left, level, card(section));
    }
    case "target": {
      if (level === "easy") return { type: "target", seat: pick(pend.options, rng) };
      const f = LIFE_CARDS[pend.card].events[pend.section].fx.find((x) => x.k === "pick") as Extract<Effect, { k: "pick" }>;
      const good = fxWorth(f.them, p, v.numPlayers) >= 0;
      const standing = (s: number) => v.players[s].life + v.players[s].money / RATE;
      // Help whoever is furthest behind; hurt whoever leads.
      const sorted = pend.options.slice().sort((a, b) => standing(a) - standing(b));
      return { type: "target", seat: good ? sorted[0] : sorted[sorted.length - 1] };
    }
    case "lottery": {
      const pool: number[] = [];
      for (let x = 1; x <= LOTTERY_MAX; x++) if (!pend.taken.includes(x)) pool.push(x);
      const nums: number[] = [];
      while (nums.length < pend.need) nums.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
      return { type: "pick", numbers: nums };
    }
  }
}

function priceOf(id: AssetId): number {
  return (HOUSES.find((h) => h.id === id) ?? CARS.find((c) => c.id === id))!.price;
}

function shopHouse(p: SeatView, ch: { buy: AssetId[]; sell: AssetId[] }, left: number, level: BotLevel, cardEv: number): Action {
  if (p.money < 0 && ch.sell.length) {
    // In debt: sell the cheapest house that clears it, else the dearest.
    const mine = p.houses.slice().sort((a, b) => a.value - b.value);
    const h = mine.find((x) => x.value >= -p.money) ?? mine[mine.length - 1];
    return { type: "sell", item: h.id };
  }
  const affordable = ch.buy.filter((i) => priceOf(i) <= p.money).sort((a, b) => priceOf(a) - priceOf(b));
  if (!affordable.length) return { type: "decline" };
  if (level === "normal") return { type: "buy", item: affordable[0] };
  const id = affordable[affordable.length - 1];
  const price = priceOf(id);
  const worth = (price * (Math.pow(1 + HOUSE_GROWTH, Math.max(0, left - 1)) - 1)) / RATE + LIFE_PER_HOUSE * left;
  return left >= 2 && worth > cardEv ? { type: "buy", item: id } : { type: "decline" };
}

function shopCar(p: SeatView, ch: { buy: AssetId[]; sell: AssetId[] }, left: number, level: BotLevel, cardEv: number): Action {
  const salary = careerSalary(p);
  if (level === "normal") {
    if (p.money < 0 && ch.sell.length) return { type: "sell", item: ch.sell[0] };
    return ch.buy.includes("econ") && p.money >= 20_000 && salary < 100_000 ? { type: "buy", item: "econ" } : { type: "decline" };
  }
  // A car's worth per turn: its LIFE and the extra moves, minus the 10% salary cut and depreciation.
  const net = (id: AssetId) => {
    const c = CARS.find((x) => x.id === id)!;
    const dep = id === "econ" ? 1_000 : 5_000;
    return (c.lifePerTurn + 60 * c.moveBonus - (CAR_SALARY_CUT * salary + dep) / RATE) * left;
  };
  for (const id of ch.sell) if (net(id) < -cardEv || (p.money < 0 && net(id) < 300)) return { type: "sell", item: id };
  const buys = ch.buy.filter((i) => priceOf(i) <= p.money && net(i) > cardEv).sort((a, b) => net(b) - net(a));
  return buys.length ? { type: "buy", item: buys[0] } : { type: "decline" };
}
