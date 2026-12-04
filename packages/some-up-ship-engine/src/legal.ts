// legalActions: an enumeration of legal actions for the seat that must act. Actions with a free
// amount (shares, stories, bids, stakes) are listed at a few representative sizes; isLegal() is the
// exact check. Works on a GameState or a PlayerView (both are Tables with `pending`).

import type { Action, CompanyId, DeedId, DeedState, Pending, PlayerState, TrophyId } from "./types";
import { COMPANY_IDS, lowestPrice, priceAt } from "./stocks";
import { DEEDS, DEED_IDS } from "./realEstate";
import { TROPHY_PRICE, TROPHY_REDEEM_COST, DEED_AUCTION_START, TROPHY_AUCTION_START, HOUSE_RULES } from "./constants";
import { netWorth, storiesLeft, supplyLeft, unmortgageCost } from "./rules";
import { SPACES } from "./board";

export interface LegalTable {
  players: PlayerState[];
  deeds: Record<DeedId, DeedState>;
  needle: number;
  trophyPool: TrophyId[];
  pending: Pending | null;
  phase: "play" | "gameOver";
  numPlayers?: number;
  config?: { numPlayers: number; target: number };
  target?: number;
}

function sizes(max: number): number[] {
  if (max < 1) return [];
  const out = new Set<number>([1, max]);
  for (const f of [0.1, 0.25, 0.5]) out.add(Math.max(1, Math.floor(max * f)));
  return [...out].sort((a, b) => a - b);
}

function nPlayers(t: LegalTable): number {
  return t.config ? t.config.numPlayers : t.numPlayers ?? t.players.length;
}
function target(t: LegalTable): number {
  return t.config ? t.config.target : t.target ?? 100000;
}

function buyOptions(t: LegalTable, seat: number, co: CompanyId, price: number): Action[] {
  const max = Math.min(supplyLeft(t, co), Math.floor(t.players[seat].cash / price));
  return sizes(max).map((shares) => ({ type: "buyShares", company: co, shares }));
}

function voluntary(t: LegalTable, seat: number, pre: boolean): Action[] {
  const p = t.players[seat];
  const out: Action[] = [];
  for (const d of DEED_IDS) {
    const st = t.deeds[d];
    if (st.owner !== seat) continue;
    if (!st.mortgaged) {
      const max = Math.min(storiesLeft(t), Math.floor(p.cash / DEEDS[d].perStory));
      for (const k of sizes(Math.min(max, 4))) out.push({ type: "build", deed: d, stories: k });
      out.push({ type: "mortgage", deed: d });
    } else if (p.cash >= unmortgageCost(d, st.stories)) out.push({ type: "unmortgage", deed: d });
  }
  if (p.cash >= TROPHY_REDEEM_COST) for (const tr of p.hocked) out.push({ type: "redeem", trophy: tr });
  if (p.keepers.includes("raider")) {
    for (let q = 0; q < nPlayers(t); q++) {
      if (q === seat) continue;
      for (const co of COMPANY_IDS) {
        const max = Math.min(t.players[q].shares[co], Math.floor(p.cash / lowestPrice(co)));
        if (max > 0) out.push({ type: "raid", target: q, purchases: [{ company: co, shares: max }] });
      }
    }
  }
  if (netWorth(t, seat) >= target(t)) out.push({ type: "declare" });
  if (pre) for (const co of COMPANY_IDS) for (const k of sizes(p.shares[co])) out.push({ type: "sellStock", company: co, shares: k });
  return out;
}

function opponentSets(t: LegalTable, seat: number, rule: "one" | "oneOrAll" | "any", max: number): number[][] {
  const others: number[] = [];
  for (let i = 1; i < nPlayers(t); i++) others.push((seat + i) % nPlayers(t));
  const sets: number[][] = others.map((o) => [o]);
  if (rule !== "one" && others.length > 1 && others.length + 1 <= max) sets.push(others);
  return sets;
}

export function legalActions(t: LegalTable, seat: number): Action[] {
  const pend = t.pending;
  if (t.phase === "gameOver" || !pend || pend.seat !== seat) return [];
  const p = seat >= 0 ? t.players[seat] : null;
  switch (pend.kind) {
    case "preRoll": {
      const out = voluntary(t, seat, true);
      if (p!.pos !== null && SPACES[p!.pos].arrow === "both") out.push({ type: "roll", dir: "cw" }, { type: "roll", dir: "ccw" });
      else out.push({ type: "roll" });
      return out;
    }
    case "turnEnd":
      return [...voluntary(t, seat, false), { type: "endTurn" }];
    case "company":
      return [...buyOptions(t, seat, pend.company, priceAt(pend.company, t.needle)), { type: "decline" }];
    case "meeting": {
      const ok = p!.cash >= priceAt(pend.company, t.needle) && supplyLeft(t, pend.company) > 0;
      return ok ? [{ type: "attend" }, { type: "decline" }] : [{ type: "decline" }];
    }
    case "deed":
      return p!.cash >= DEEDS[pend.deed].price ? [{ type: "buyDeed" }, { type: "decline" }] : [{ type: "decline" }];
    case "trophyShop":
      return [...(p!.cash >= TROPHY_PRICE ? t.trophyPool.map((tr) => ({ type: "buyTrophy", trophy: tr }) as Action) : []), { type: "decline" }];
    case "openMarket": {
      const out: Action[] = [];
      for (const co of COMPANY_IDS) out.push(...buyOptions(t, seat, co, priceAt(co, t.needle)));
      out.push({ type: "done" });
      return out;
    }
    case "cheapBuy":
      return [...buyOptions(t, seat, pend.company, pend.price), { type: "decline" }];
    case "showdown":
    case "highRoller": {
      const out: Action[] = [{ type: "decline" }];
      const stakes = sizes(p!.cash).filter((x) => x >= 100 || x === p!.cash);
      for (const stake of stakes) {
        for (const opps of opponentSets(t, seat, "oneOrAll", 99)) out.push({ type: "challenge", opponents: opps, stake });
        if (pend.kind === "highRoller") out.push({ type: "bankBet", stake });
      }
      return out;
    }
    case "wager":
      return [{ type: "respond", accept: true }, { type: "respond", accept: false }];
    case "auction": {
      const min = pend.leader === null ? (pend.item.kind === "deed" ? DEED_AUCTION_START : TROPHY_AUCTION_START) : pend.high + HOUSE_RULES.auctionMinRaise;
      const out: Action[] = [{ type: "pass" }];
      if (p!.cash >= min) out.push({ type: "bid", amount: min });
      if (p!.cash >= min + 500) out.push({ type: "bid", amount: min + 500 });
      return out;
    }
    case "cardChoice":
      return pend.options.map((option) => ({ type: "choose", option }));
    case "pickOpponents":
      return opponentSets(t, seat, pend.rule, pend.dare === "bluffPoker" || pend.dare === "alphabetChain" ? 4 : 2).map((opponents) => ({ type: "challenge", opponents }));
    case "pickCompany":
      return [{ type: "pickCompany", company: null }, ...COMPANY_IDS.filter((co) => p!.shares[co] > 0).map((co) => ({ type: "pickCompany", company: co }) as Action)];
    case "pickSpace":
      return SPACES.map((sp) => ({ type: "pickSpace", space: sp.index }));
    case "pickDirection":
      return [{ type: "pickDirection", dir: "up" }, { type: "pickDirection", dir: "down" }];
    case "raise": {
      const out: Action[] = [];
      const d = pend.debt;
      if (d.waivable && p!.keepers.includes("loophole")) out.push({ type: "useLoophole" });
      if (p!.cash >= d.amount) out.push({ type: "pay" });
      for (const co of COMPANY_IDS) for (const k of sizes(p!.shares[co])) out.push({ type: "sellStock", company: co, shares: k });
      for (const dd of DEED_IDS) if (t.deeds[dd].owner === seat && !t.deeds[dd].mortgaged) out.push({ type: "mortgage", deed: dd });
      for (const tr of p!.trophies) if (!p!.hocked.includes(tr)) out.push({ type: "hock", trophy: tr });
      return out;
    }
    case "pill":
      return [{ type: "swallow" }, { type: "pass" }];
    case "dare":
      return [];
  }
}

