// Three Tiers bots. They see only a PlayerView (everything but the card deck order). All levels are
// cheap heuristics (well under a millisecond per decision), safe for the Worker's CPU budget.
//
//   easy    buys when it has the cash, builds now and then, gambles at random, picks randomly among
//           options, takes trades that look slightly in its favour.
//   normal  keeps a cash reserve, values completing a city, builds where a piece adds the most rent
//           per dollar, rides the elevator to the level that looks safest, takes fair trades.
//   hard    as normal with a larger reserve (sized to the worst rent it could meet), denies rivals
//           their cities when buying, builds more eagerly, and is picky about trades.
//
// Bots never propose trades; they answer them.

import type { Action, BotLevel, Level, PlayerView, Target } from "./types";
import { BOARDS, DEEDS, PAY_DAY, TRACK_LENGTH, type Deed } from "./data";
import { buildActions } from "./legal";
import { aliveSeats, buildPlan, groupDeeds, levelsInPlay, ownedBy, rentValue, sellStep, unmortgageCost, utilityMult } from "./rules";

export type { BotLevel };

export interface BotOptions {
  /** Unused (all levels are cheap); accepted for API symmetry with other engines. */
  budgetMs?: number;
}

function pick<T>(xs: readonly T[], rng: () => number): T {
  return xs[Math.floor(rng() * xs.length)];
}

/** Highest rent among rivals' properties (what one unlucky landing can cost). */
function worstRent(v: PlayerView, me: number): number {
  let m = 0;
  v.props.forEach((x, i) => { if (x.owner !== null && x.owner !== me && !x.mortgaged) m = Math.max(m, DEEDS[i].kind === "utility" ? 120 : rentValue(v, i)); });
  return m;
}

/** Cash the bot wants to keep after a voluntary spend. */
export function reserve(v: PlayerView, me: number, level: BotLevel): number {
  if (level === "easy") return 100;
  const base = level === "normal" ? 250 : 300;
  const risk = worstRent(v, me) * (level === "hard" ? 0.6 : 0.3);
  return Math.max(base, Math.min(risk, 900));
}

/** How many properties of the city / group of `d` the seat owns, and how many are in play. */
function holding(v: PlayerView, seat: number, d: number): [number, number] {
  const g = groupDeeds(v, d);
  return [g.filter((i) => v.props[i].owner === seat).length, g.length];
}

/** What deed `d` is worth to `me`. */
export function deedValue(v: PlayerView, me: number, d: number, level: BotLevel): number {
  const D = DEEDS[d];
  const holds = v.props[d].owner === me;
  const [mine, size] = holding(v, me, d);
  const after = holds ? mine : mine + 1;
  let val = D.price;
  if (level === "easy") return val;
  if (D.kind === "city") {
    if (after === size) val += D.price * (level === "hard" ? 1.0 : 0.6);
    else if (after >= 2) val += D.price * 0.2;
  } else if (D.kind === "transport") val += D.price * 0.15 * Math.max(0, after - 1);
  if (level === "hard") {
    for (let o = 0; o < v.numPlayers; o++) {
      if (o === me || !v.players[o].alive) continue;
      const [theirs] = holding(v, o, d);
      if (v.props[d].owner !== o && theirs === size - 1 && size > 1) val += D.price * 0.4;
    }
  }
  return val;
}

// ---------------------------------------------------------------- turn start

function bestBuild(v: PlayerView, me: number, level: BotLevel, spare: number, rng: () => number): Action | null {
  let best: { a: Action; score: number } | null = null;
  const cash = v.players[me].cash;
  for (const d of ownedBy(v, me)) {
    if (v.props[d].mortgaged) continue;
    const D = DEEDS[d];
    for (const a of buildActions(v, me, d)) {
      if (a.type !== "build") continue;
      const plan = buildPlan(v, me, d, a.to);
      if (!plan.ok || cash - plan.cost < spare) continue;
      const after = D.rent[a.to];
      const now = rentValue(v, d);
      const score = (after - now) / plan.cost + rng() * 0.02;
      if (!best || score > best.score) best = { a, score };
    }
  }
  return best?.a ?? null;
}

function turnStart(v: PlayerView, me: number, level: BotLevel, rng: () => number): Action {
  const cash = v.players[me].cash;
  const res = reserve(v, me, level);
  if (!v.turnRolled) {
    if (level === "easy" ? rng() < 0.4 : true) {
      const b = bestBuild(v, me, level, res + (level === "hard" ? 0 : 100), rng);
      if (b) return b;
    }
    if (level !== "easy") {
      for (const d of ownedBy(v, me)) {
        if (v.props[d].mortgaged && cash >= unmortgageCost(d) + res + 300) return { type: "unmortgage", deed: d };
      }
    }
  }
  return { type: "roll" };
}

// ---------------------------------------------------------------- spaces and choices

function spaceScore(v: PlayerView, me: number, level: Level, idx: number, bot: BotLevel): number {
  const sp = BOARDS[level][idx];
  if (sp.kind === "deed") {
    const d = sp.deed;
    const pr = v.props[d];
    if (pr.owner === me) return 0;
    if (pr.owner === null) return DEEDS[d].price * 0.04 + (bot === "easy" ? 0 : (deedValue(v, me, d, bot) - DEEDS[d].price) * 0.08);
    if (pr.mortgaged) return 0;
    return -(DEEDS[d].kind === "utility" ? 7 * utilityMult(v, d) : rentValue(v, d));
  }
  switch (sp.kind) {
    case "payday": return PAY_DAY[level];
    case "stock": return -20;
    case "shopping": return -100;
    case "lotto": return level === 1 ? v.lottery * 0.9 : 0;
    case "rentcar": return level === 1 ? 0 : -150;
    default: return 0;
  }
}

function levelScore(v: PlayerView, me: number, level: Level, bot: BotLevel): number {
  let s = 0;
  const len = TRACK_LENGTH[level];
  for (let i = 0; i < len; i++) s += spaceScore(v, me, level, i, bot);
  return s / len;
}

function targetScore(v: PlayerView, me: number, t: Target, half: boolean, bot: BotLevel): number {
  const sp = BOARDS[t.level][t.idx];
  if (sp.kind !== "deed") return 0;
  const d = sp.deed;
  const pr = v.props[d];
  if (pr.owner === me) return 1;
  if (pr.owner === null) {
    const price = half ? Math.ceil(DEEDS[d].price / 2) : DEEDS[d].price;
    if (price > v.players[me].cash - 50) return -1;
    return deedValue(v, me, d, bot) - price + 20;
  }
  return pr.mortgaged ? 0 : -(DEEDS[d].kind === "utility" ? 7 * utilityMult(v, d) : rentValue(v, d)) * 1.3;
}

// ---------------------------------------------------------------- deals

function dealGain(v: PlayerView, me: number, level: BotLevel): number {
  const p = v.pending;
  if (!p || p.kind !== "deal") return 0;
  const d = p.deal;
  let gain = d.give.cash - d.get.cash; // what the proposer gives me minus what they ask
  for (const x of d.give.deeds) gain += deedValue(v, me, x, level) * 0.9;
  for (const x of d.get.deeds) {
    gain -= deedValue(v, me, x, level) * 1.05;
    // handing the proposer a complete city is dangerous
    const [theirs, size] = holding(v, d.from, x);
    if (size > 1 && theirs + 1 >= size) gain -= DEEDS[x].price * (level === "easy" ? 0 : 0.8);
  }
  return gain;
}

// ---------------------------------------------------------------- the decision

/** Next action for `view.viewer`, or null when that seat has nothing to do. */
export function chooseBotAction(v: PlayerView, level: BotLevel, rng: () => number, _opts?: BotOptions): Action | null {
  const me = v.viewer;
  const p = v.pending;
  if (me === null || v.phase !== "play" || !p) return null;
  if (p.kind === "deal") {
    if (p.deal.to !== me) return null;
    const need = level === "easy" ? 30 : level === "normal" ? 60 : 120;
    return dealGain(v, me, level) > need ? { type: "accept" } : { type: "reject" };
  }
  if (p.seat !== me) return null;
  const cash = v.players[me].cash;
  switch (p.kind) {
    case "roll":
      return turnStart(v, me, level, rng);
    case "buy": {
      if (p.half) return { type: "buy" };
      const val = deedValue(v, me, p.deed, level);
      const left = cash - p.price;
      const res = reserve(v, me, level);
      if (level === "easy") return left >= 100 ? { type: "buy" } : { type: "decline" };
      if (val >= p.price * 1.4 && left >= 50) return { type: "buy" };
      return left >= res ? { type: "buy" } : { type: "decline" };
    }
    case "elevator": {
      if (level === "easy") return { type: "elevator", level: pick(p.options, rng) };
      let best = p.options[0];
      let bs = -Infinity;
      for (const l of p.options) {
        const s = levelScore(v, me, l, level) + rng() * 3;
        if (s > bs) { bs = s; best = l; }
      }
      return { type: "elevator", level: best };
    }
    case "pick": {
      if (level === "easy") return { type: "go", pick: Math.floor(rng() * p.options.length) };
      const half = p.why !== "travel";
      let best = 0;
      let bs = -Infinity;
      p.options.forEach((t, i) => {
        const s = targetScore(v, me, t, half, level) + rng();
        if (s > bs) { bs = s; best = i; }
      });
      return { type: "go", pick: best };
    }
    case "gamble": {
      if (level === "easy") {
        if (p.rolls >= 1 && rng() < 0.5) return { type: "stop" };
        return { type: "gamble", mult: rng() < 0.3 ? 100 : 10 };
      }
      // even odds: stake small; a big pile of cash may risk the higher stake once
      if (p.rolls >= 1) return { type: "stop" };
      return { type: "gamble", mult: cash > 3000 && level === "hard" && rng() < 0.2 ? 100 : 10 };
    }
    case "foreclose": {
      if (level === "easy" && rng() < 0.5) return { type: "skip" };
      let best = p.options[0];
      for (const d of p.options) if (deedValue(v, me, d, level) > deedValue(v, me, best, level)) best = d;
      return { type: "foreclose", deed: best };
    }
    case "raise": {
      // sell the building that loses the least rent per dollar first, then mortgage the least valuable property
      let bestSell = -1;
      let bestRatio = Infinity;
      for (const d of ownedBy(v, me)) {
        const st = sellStep(d, v.props[d].b);
        if (!st) continue;
        const loss = (DEEDS[d].rent[v.props[d].b] ?? 0) - (DEEDS[d].rent[st.to] ?? 0);
        const ratio = loss / Math.max(1, st.refund);
        if (ratio < bestRatio) { bestRatio = ratio; bestSell = d; }
      }
      if (bestSell >= 0) return { type: "sell", deed: bestSell };
      let bestMort = -1;
      let bv = Infinity;
      for (const d of ownedBy(v, me)) {
        if (v.props[d].mortgaged) continue;
        const val = deedValue(v, me, d, level);
        if (val < bv) { bv = val; bestMort = d; }
      }
      return bestMort >= 0 ? { type: "mortgage", deed: bestMort } : null;
    }
  }
}

export { aliveSeats, levelsInPlay };
export type { Deed };
