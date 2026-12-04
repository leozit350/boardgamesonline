// Turn-engine bots. They see only a PlayerView (everything public except the deck order).
// All levels are cheap heuristics (well under 1 ms per decision), safe for the Worker's CPU budget.
// Dares are not decided here: mini-game bots live in src/minigames/<kind>.ts.

import type { Action, BotLevel, CompanyId, DeedId, PlayerView, SeatView } from "./types";
import { COMPANY_IDS, highestPrice, lowestPrice, moveNeedle, priceAt } from "./stocks";
import { DEEDS, DEED_IDS } from "./realEstate";
import { SPACES } from "./board";
import { HOUSE_RULES, LEASE_CAP_STORIES, TROPHY_PRICE, TROPHY_REDEEM_COST } from "./constants";
import { leaseDue, mortgageValue, netWorth, pillAmount, unmortgageCost } from "./rules";
import { legalActions } from "./legal";

export type { BotLevel };

export interface BotOptions {
  /** Unused (all levels are cheap); accepted for API symmetry with other engines. */
  budgetMs?: number;
}

/** Rough chance a bot of each level completes a penance mini-game (used to choose pay vs try). */
export const PENANCE_SUCCESS: Record<BotLevel, { pushUp: number; oneFootAnthem: number }> = {
  easy: { pushUp: 0.45, oneFootAnthem: 0.45 },
  normal: { pushUp: 0.9, oneFootAnthem: 0.95 },
  hard: { pushUp: 0.99, oneFootAnthem: 0.99 },
};

const RESERVE: Record<BotLevel, number> = { easy: 200, normal: 600, hard: 900 };

function rel(c: CompanyId, needle: number): number {
  const lo = lowestPrice(c);
  const hi = highestPrice(c);
  return (priceAt(c, needle) - lo) / (hi - lo);
}

function pick<T>(xs: readonly T[], rng: () => number): T {
  return xs[Math.floor(rng() * xs.length)];
}

function canDeclare(v: PlayerView, me: SeatView, level: BotLevel): boolean {
  if (me.worth < v.target) return false;
  if (level !== "hard") return true;
  // hard: declare when it survives the biggest single Bitter Pill, or nobody can pill, or late in the game
  let maxPill = 0;
  for (const q of v.players) if (q.seat !== me.seat && !q.pillUsed) maxPill = Math.max(maxPill, pillAmount(v, q.seat));
  return me.worth - maxPill >= v.target || maxPill === 0 || v.turnCount > v.maxTurns * 0.6 || me.worth >= v.target * 1.4;
}

function ownTurnExtras(v: PlayerView, me: SeatView, level: BotLevel, pre: boolean): Action | null {
  const reserve = RESERVE[level];
  if (canDeclare(v, me, level)) return { type: "declare" };
  if (me.keepers.includes("raider")) {
    // one raid uses the card up: take every profitable company from the best target, best margin first
    let best: Action | null = null;
    let bestGain = 300;
    for (const q of v.players) {
      if (q.seat === me.seat) continue;
      let budget = me.cash - reserve;
      let gain = 0;
      const purchases: { company: CompanyId; shares: number }[] = [];
      const cos = COMPANY_IDS.filter((c) => q.shares[c] > 0 && v.prices[c] > lowestPrice(c))
        .sort((a, b) => v.prices[b] / lowestPrice(b) - v.prices[a] / lowestPrice(a));
      for (const c of cos) {
        const lo = lowestPrice(c);
        const n = Math.min(q.shares[c], Math.floor(budget / lo));
        if (n <= 0) continue;
        purchases.push({ company: c, shares: n });
        budget -= n * lo;
        gain += n * (v.prices[c] - lo);
      }
      if (purchases.length && gain > bestGain) {
        bestGain = gain;
        best = { type: "raid", target: q.seat, purchases };
      }
    }
    if (best) return best;
  }
  for (const t of me.hocked) if (me.cash >= TROPHY_REDEEM_COST + reserve) return { type: "redeem", trophy: t };
  for (const d of DEED_IDS) {
    const st = v.deeds[d];
    if (st.owner === me.seat && st.mortgaged && me.cash >= unmortgageCost(d, st.stories) + reserve) return { type: "unmortgage", deed: d };
  }
  if (level !== "easy" || pre) {
    // build: aim for the tallest building (lease exemption) and a full penthouse rate
    let tallestOther = 0;
    for (const d of DEED_IDS) if (v.deeds[d].owner !== null && v.deeds[d].owner !== me.seat) tallestOther = Math.max(tallestOther, v.deeds[d].stories);
    for (const d of DEED_IDS) {
      const st = v.deeds[d];
      if (st.owner !== me.seat || st.mortgaged || v.storiesLeft < 1) continue;
      const goal = Math.max(LEASE_CAP_STORIES, level === "hard" ? tallestOther + 1 : 0);
      if (st.stories < goal && me.cash >= DEEDS[d].perStory + reserve + TROPHY_PRICE * (v.trophyPool.length ? 0.5 : 0)) return { type: "build", deed: d, stories: 1 };
    }
  }
  if (pre && level !== "easy") {
    for (const c of COMPANY_IDS) if (me.shares[c] > 0 && rel(c, v.needle) >= 0.8) return { type: "sellStock", company: c, shares: me.shares[c] };
  }
  return null;
}

function raiseAction(v: PlayerView, me: SeatView, debt: { amount: number; waivable: boolean }): Action {
  if (debt.waivable && me.keepers.includes("loophole")) return { type: "useLoophole" };
  if (me.cash >= debt.amount) return { type: "pay" };
  const need = debt.amount - me.cash;
  let best: Action | null = null;
  let bestCost = Infinity;
  for (const c of COMPANY_IDS) {
    if (me.shares[c] === 0) continue;
    const lo = lowestPrice(c);
    const cost = (v.prices[c] - lo) / lo; // value lost per dollar raised
    if (cost < bestCost) {
      bestCost = cost;
      best = { type: "sellStock", company: c, shares: Math.min(me.shares[c], Math.ceil(need / lo)) };
    }
  }
  for (const d of DEED_IDS) {
    const st = v.deeds[d];
    if (st.owner === me.seat && !st.mortgaged && mortgageValue(d, st.stories) > 0 && 0.35 < bestCost) {
      bestCost = 0.35;
      best = { type: "mortgage", deed: d };
    }
  }
  for (const t of me.trophies) {
    if (!me.hocked.includes(t) && 1.2 < bestCost) {
      bestCost = 1.2;
      best = { type: "hock", trophy: t };
    }
  }
  return best ?? { type: "pay" };
}

function richestOpponent(v: PlayerView, me: number): number {
  let best = -1;
  for (const q of v.players) if (q.seat !== me && (best < 0 || q.cash > v.players[best].cash)) best = q.seat;
  return best;
}

function jetpackTarget(v: PlayerView, me: SeatView): number {
  if (v.jar >= 1500) return SPACES.find((s) => s.type === "jackpot")!.index;
  if (v.trophyPool.length && me.cash >= TROPHY_PRICE + 300) return SPACES.find((s) => s.type === "trophyShop")!.index;
  for (const d of DEED_IDS) if (v.deeds[d].owner === null && me.cash >= DEEDS[d].price + 300) return DEEDS[d].board;
  return SPACES.find((s) => s.type === "payday")!.index;
}

function needleScore(v: PlayerView, me: SeatView, needle: number): number {
  let x = 0;
  for (const c of COMPANY_IDS) x += me.shares[c] * priceAt(c, needle);
  return x;
}

export function chooseBotAction(v: PlayerView, level: BotLevel, rng: () => number = Math.random, _opts: BotOptions = {}): Action {
  const pend = v.pending;
  if (!pend || pend.seat < 0) throw new Error("bot asked to act with nothing pending for a seat");
  const seat = pend.seat;
  const me = v.players[seat];
  const reserve = RESERVE[level];
  const legal = legalActions(v, seat);
  if (level === "easy" && rng() < 0.25 && pend.kind !== "pill" && pend.kind !== "raise") {
    if (legal.length) return pick(legal, rng);
  }
  switch (pend.kind) {
    case "preRoll": {
      const x = ownTurnExtras(v, me, level, true);
      if (x) return x;
      if (me.pos !== null && SPACES[me.pos].arrow === "both") return { type: "roll", dir: rng() < 0.5 ? "cw" : "ccw" };
      return { type: "roll" };
    }
    case "turnEnd":
      return ownTurnExtras(v, me, level, false) ?? { type: "endTurn" };
    case "company": {
      const c = pend.company;
      const price = v.prices[c];
      const r = rel(c, v.needle);
      const budget = me.cash - reserve - (v.trophyPool.length ? TROPHY_PRICE * 0.5 : 0);
      const thr = level === "hard" ? 0.45 : 0.4;
      if (r <= thr && budget > price) {
        const n = Math.min(v.supplyLeft[c], Math.floor((budget * (level === "hard" ? 0.5 : 0.4)) / price));
        if (n >= 1) return { type: "buyShares", company: c, shares: n };
      }
      // rich players avoid the Hustle deck (Gala of Generosity halves everything)
      if ((me.worth > 15000 || level === "hard") && me.cash >= price && v.supplyLeft[c] > 0) return { type: "buyShares", company: c, shares: 1 };
      return { type: "decline" };
    }
    case "meeting":
      return me.cash >= v.prices[pend.company] && v.supplyLeft[pend.company] > 0 ? { type: "attend" } : { type: "decline" };
    case "deed":
      return me.cash >= DEEDS[pend.deed].price + (level === "easy" ? 0 : 300) ? { type: "buyDeed" } : { type: "decline" };
    case "trophyShop":
      return me.cash >= TROPHY_PRICE + (level === "easy" ? 0 : 200) ? { type: "buyTrophy", trophy: v.trophyPool[0] } : { type: "decline" };
    case "openMarket": {
      if (pend.purchases > 0) return { type: "done" };
      let best: CompanyId | null = null;
      for (const c of COMPANY_IDS) if (v.supplyLeft[c] > 0 && (best === null || rel(c, v.needle) < rel(best, v.needle))) best = c;
      if (best && rel(best, v.needle) <= 0.35) {
        const n = Math.min(v.supplyLeft[best], Math.floor(((me.cash - reserve) * 0.4) / v.prices[best]));
        if (n >= 1) return { type: "buyShares", company: best, shares: n };
      }
      return { type: "done" };
    }
    case "cheapBuy": {
      const n = Math.min(v.supplyLeft[pend.company], Math.floor(((me.cash - reserve) * 0.6) / pend.price));
      return n >= 1 ? { type: "buyShares", company: pend.company, shares: n } : { type: "decline" };
    }
    case "showdown": {
      if (level === "hard") {
        // prey on opponents who cannot cover the stake: they must sell at the lowest price
        const stake = Math.floor(me.cash * 0.3);
        const prey = v.players.filter((q) => q.seat !== seat && q.cash < stake && q.worth > stake).map((q) => q.seat);
        if (stake >= 300 && prey.length) return { type: "challenge", opponents: prey, stake };
        return { type: "decline" };
      }
      if (level === "normal" && me.cash > 3000 && rng() < 0.4) return { type: "challenge", opponents: [richestOpponent(v, seat)], stake: Math.floor(me.cash * 0.1) };
      return { type: "decline" };
    }
    case "highRoller":
      if (level === "easy" && me.cash > 1000 && rng() < 0.5) return { type: "bankBet", stake: Math.floor(me.cash * 0.2) };
      if (level === "normal" && me.cash > 4000 && rng() < 0.25) return { type: "challenge", opponents: [richestOpponent(v, seat)], stake: 500 };
      return { type: "decline" };
    case "wager":
      return { type: "respond", accept: level === "easy" ? rng() < 0.5 : pend.stake <= me.cash * 0.15 };
    case "auction": {
      const min = pend.leader === null ? (pend.item.kind === "deed" ? 750 : 1500) : pend.high + HOUSE_RULES.auctionMinRaise;
      const value = pend.item.kind === "deed" ? DEEDS[pend.item.deed].price * (level === "hard" ? 1.5 : 1.2) : level === "hard" ? 3200 : 2500;
      const cap = Math.min(value, me.cash - reserve);
      return min <= cap ? { type: "bid", amount: min } : { type: "pass" };
    }
    case "cardChoice": {
      const opts = pend.options;
      if (opts.includes("perform")) return { type: "choose", option: PENANCE_SUCCESS[level].oneFootAnthem >= 0.5 ? "perform" : "skip" };
      if (opts.includes("penance")) {
        const tryIt = PENANCE_SUCCESS[level].pushUp >= 0.6 || me.cash < pend.amount;
        return { type: "choose", option: tryIt && !me.keepers.includes("loophole") ? "penance" : "pay" };
      }
      return { type: "choose", option: me.cash >= pend.amount + reserve || me.keepers.includes("loophole") ? "pay" : "skip" };
    }
    case "pickOpponents":
      return { type: "challenge", opponents: [richestOpponent(v, seat)] };
    case "pickCompany": {
      const held = COMPANY_IDS.filter((c) => me.shares[c] > 0);
      if (pend.card === "doubleOrNothing") return { type: "pickCompany", company: level === "easy" && rng() < 0.5 ? pick(held, rng) : null };
      let best: CompanyId | null = null;
      let bestGain = 0;
      for (const c of held) {
        const gain = me.shares[c] * (highestPrice(c) - v.prices[c]);
        if (gain > bestGain) {
          bestGain = gain;
          best = c;
        }
      }
      return { type: "pickCompany", company: best };
    }
    case "pickSpace":
      return { type: "pickSpace", space: jetpackTarget(v, me) };
    case "pickDirection": {
      const up = needleScore(v, me, moveNeedle(v.needle, pend.amount));
      const down = needleScore(v, me, moveNeedle(v.needle, -pend.amount));
      return { type: "pickDirection", dir: up >= down ? "up" : "down" };
    }
    case "raise":
      return raiseAction(v, me, pend.debt);
    case "pill": {
      const amount = pillAmount(v, seat);
      const after = netWorth(v, pend.declarer) - amount; // the declarer pays at least this much in worth
      const stops = after < v.target;
      return { type: stops && (level !== "easy" || rng() < 0.7) ? "swallow" : "pass" };
    }
    case "dare":
      throw new Error("dares are resolved by the host");
  }
  return legal[0];
}

/** Lease a seat would owe on a deed right now (UI helper). */
export function leaseFor(v: PlayerView, deed: DeedId, payer: number): number {
  return leaseDue(v, deed, payer);
}
