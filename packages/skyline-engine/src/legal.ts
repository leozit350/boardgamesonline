// legalActions: an enumeration of legal actions for one seat (works on a GameState or a PlayerView).
// Bids, builds and deals are listed at a few representative sizes; isLegal() is the exact check.
// timeUp (HOST only) is not listed.

import type { Action, DistrictState, Pending, PlayerState, RollInfo, SpecialKind, Supply } from "./types";
import { auctionActors, minBid } from "./game";
import { AUCTION_MIN_RAISE, DEALS_PER_ROLL, HAZARD_REMOVAL_PER_BLOCK, LOCKUP_FINE, MAX_BLOCKS, STADIUM_COST, TOWER_COST } from "./constants";
import { DISTRICTS, HAZARD_SIZE } from "./data";
import { GROUP_DISTRICTS, blocks, blocksLeft, cardTargets, fullGroups, legalPlans, ownedBy, ownsGroup } from "./rules";

export interface LegalTable {
  phase: "play" | "gameOver";
  pending: Pending | null;
  players: PlayerState[];
  districts: DistrictState[];
  supply: Supply;
  roll: RollInfo;
  rentPass: number | null;
}

/** Specials `seat` can buy on district `d` right now (ignoring cash when `ignoreCash`). */
export function legalSpecials(t: LegalTable, seat: number, d: number, ignoreCash = false): SpecialKind[] {
  const ds = t.districts[d];
  if (ds.owner !== seat || ds.mortgaged) return [];
  const cash = ignoreCash ? Infinity : t.players[seat].cash;
  const g = DISTRICTS[d].group;
  const out: SpecialKind[] = [];
  const grp = GROUP_DISTRICTS[g];
  if (t.supply.stadiums > 0 && cash >= STADIUM_COST && !grp.some((i) => t.districts[i].stadium) && grp.filter((i) => t.districts[i].owner === seat).length >= 2) out.push("stadium");
  if (t.supply.skyscrapers > 0 && ownsGroup(t, seat, g) && !grp.some((i) => t.districts[i].skyscraper) && cash >= DISTRICTS[d].skyscraper) out.push("skyscraper");
  if (t.supply.towers > 0 && cash >= TOWER_COST) {
    const full = fullGroups(t, seat);
    if (full.length >= 2 && full.includes(g)) out.push("tower");
  }
  return out;
}

export function legalActions(t: LegalTable, seat: number): Action[] {
  const p = t.pending;
  if (t.phase !== "play" || !p) return [];
  if (p.kind === "auction") {
    if (!auctionActors(t).includes(seat)) return [];
    const lo = minBid(p.auction);
    const cash = t.players[seat].cash;
    const amounts = new Set<number>([lo]);
    for (const k of [10, 50]) if (lo + k * AUCTION_MIN_RAISE <= cash) amounts.add(lo + k * AUCTION_MIN_RAISE);
    amounts.add(cash);
    return [...[...amounts].sort((a, b) => a - b).map((amount): Action => ({ type: "bid", amount })), { type: "pass" }];
  }
  if (p.kind === "deal") {
    if (seat === p.deal.to) return [{ type: "accept" }, { type: "reject" }];
    if (seat === p.deal.from) return [{ type: "cancel" }];
    return [];
  }
  if (seat !== p.seat) return [];
  const me = t.players[seat];
  const mine = ownedBy(t, seat);
  switch (p.kind) {
    case "roll": {
      const out: Action[] = [{ type: "roll" }];
      if (me.inLockup && me.cash >= LOCKUP_FINE) out.push({ type: "payFine" });
      if (me.inLockup && me.exitCards > 0) out.push({ type: "useCard" });
      return out;
    }
    case "buyOffer": return me.cash >= p.price ? [{ type: "buy" }, { type: "decline" }] : [{ type: "decline" }];
    case "auctionPick": {
      const out: Action[] = [];
      t.districts.forEach((x, i) => { if (x.owner === null) out.push({ type: "pick", district: i }); });
      out.push({ type: "skip" });
      return out;
    }
    case "planning": return legalPlans(t, seat, p).map((x): Action => ({ type: "plan", ...x }));
    case "cardPick": return cardTargets(t, seat, p.task).map((district): Action => ({ type: "choose", district }));
    case "taxi": return [-2, -1, 0, 1, 2].filter((x) => p.total + x >= 1).map((steps): Action => ({ type: "taxi", steps }));
    case "rentDue": return t.rentPass === seat ? [{ type: "payRent" }, { type: "usePass" }] : [{ type: "payRent" }];
    case "railroadJump": {
      const out: Action[] = [];
      t.districts.forEach((x, i) => { if (x.railroad && i !== p.from) out.push({ type: "jump", district: i }); });
      out.push({ type: "skip" });
      return out;
    }
    case "raiseFunds": return mine.filter((d) => !t.districts[d].mortgaged).map((d): Action => ({ type: "mortgage", district: d }));
    case "build": {
      const out: Action[] = [];
      const r = t.roll;
      const box = blocksLeft(t);
      if (!r.pressed) out.push({ type: "pressBuild" });
      for (const d of mine) {
        const ds = t.districts[d];
        const D = DISTRICTS[d];
        if (!ds.mortgaged && r.blocksLeft > 0 && blocks(ds) < MAX_BLOCKS) {
          if (me.cash >= D.resCost && box.res > 0) out.push({ type: "build", district: d, res: 1, ind: 0 });
          if (me.cash >= D.indCost && box.ind > 0) out.push({ type: "build", district: d, res: 0, ind: 1 });
        }
        if (ds.hazard && me.cash >= HAZARD_SIZE[ds.hazard] * HAZARD_REMOVAL_PER_BLOCK) out.push({ type: "removeHazard", district: d });
        for (const kind of legalSpecials(t, seat, d)) out.push({ type: "special", district: d, kind });
        if (!ds.mortgaged) out.push({ type: "mortgage", district: d });
        else if (me.cash >= ds.mortgaged) out.push({ type: "unmortgage", district: d });
      }
      if (r.railroadsLeft > 0 && t.supply.railroads > 0) t.districts.forEach((x, i) => { if (!x.railroad) out.push({ type: "railroad", district: i }); });
      if (r.deals < DEALS_PER_ROLL) {
        // one representative offer: ask the first rival for one district, for its price
        const rival = t.players.findIndex((q, i) => i !== seat && q.alive && t.districts.some((x) => x.owner === i));
        if (rival >= 0) {
          const d = t.districts.findIndex((x) => x.owner === rival);
          out.push({ type: "propose", deal: { to: rival, give: { districts: [], cash: Math.min(me.cash, DISTRICTS[d].price) }, get: { districts: [d], cash: 0 } } });
        }
      }
      out.push({ type: "endTurn" });
      return out;
    }
  }
}
