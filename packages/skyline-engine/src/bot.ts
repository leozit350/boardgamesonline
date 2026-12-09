// Skyline bots. They see only a PlayerView (everything but the card deck order). All levels are cheap
// heuristics (well under a millisecond per decision), safe for the Worker's CPU budget.
//
//   easy    buys and builds when it has the cash, picks randomly among sensible options, never deals.
//   normal  keeps a cash reserve, values group completion, builds where a block adds the most rent per
//           dollar, uses industrial blocks where hazards threaten, sometimes offers to buy the last
//           district of a group.
//   hard    as normal with a reserve sized to the worst rent it could land on, denies rivals their
//           groups at auctions, protects its streets with bonus buildings and hits rivals' residential
//           blocks with the biggest hazard, and deals more often.

import type { Action, BotLevel, PlayerView } from "./types";
import { auctionActors, minBid } from "./game";
import { HAZARD_REMOVAL_PER_BLOCK, LOCKUP_FINE, MAX_BLOCKS } from "./constants";
import { BONUSES, DISTRICTS, GO_WAGE, HAZARDS, HAZARD_SIZE, SPACES, type PieceKind } from "./data";
import { legalSpecials } from "./legal";
import {
  DISTRICT_SPACE, GROUP_DISTRICTS, baseRent, blocks, blocksLeft, cardTargets, hasIndustry, groupHasSkyscraper, isHazard, legalPlans, mortgageable, ownedBy, ownsTower, rentValue,
  unownedDistricts,
} from "./rules";

export type { BotLevel };

export interface BotOptions {
  /** Unused (all levels are cheap); accepted for API symmetry with other engines. */
  budgetMs?: number;
}

function pick<T>(xs: readonly T[], rng: () => number): T {
  return xs[Math.floor(rng() * xs.length)];
}

/** Highest rent among rivals' districts (what one unlucky landing can cost). */
function worstRent(v: PlayerView, me: number): number {
  let m = 0;
  v.districts.forEach((x, i) => { if (x.owner !== null && x.owner !== me && !x.mortgaged) m = Math.max(m, rentValue(v, i)); });
  return m;
}

/** Cash the bot wants to keep after a voluntary spend. */
export function reserve(v: PlayerView, me: number, level: BotLevel): number {
  if (level === "easy") return 300_000;
  const base = level === "normal" ? 2_000_000 : 2_500_000;
  const risk = level === "hard" ? worstRent(v, me) * 0.6 : worstRent(v, me) * 0.35;
  return Math.max(base, risk);
}

/** How many districts of the group `seat` owns, and how many the group has. */
function groupCount(v: PlayerView, seat: number, g: number): [number, number] {
  const grp = GROUP_DISTRICTS[g];
  return [grp.filter((i) => v.districts[i].owner === seat).length, grp.length];
}

/** What district `d` is worth to `me` (used for buying, bidding and deals). */
export function districtValue(v: PlayerView, me: number, d: number, level: BotLevel): number {
  const D = DISTRICTS[d];
  const ds = v.districts[d];
  const g = D.group;
  const [mine, size] = groupCount(v, me, g);
  const holding = ds.owner === me;
  const minesAfter = holding ? mine : mine + 1;
  let val = D.price + rentValue(v, d) * (level === "hard" ? 2 : 1.5) + ds.res * D.resCost * 0.5 + ds.ind * D.indCost * 0.6;
  if (level === "easy") return val;
  if (minesAfter === size) val += D.price * (level === "hard" ? 1.1 : 0.7);
  else if (minesAfter >= 2) val += D.price * 0.25;
  if (level === "hard") {
    // deny: a rival would complete this group with it
    for (let o = 0; o < v.numPlayers; o++) {
      if (o === me || !v.players[o].alive) continue;
      const [theirs] = groupCount(v, o, g);
      if (ds.owner !== o && theirs === size - 1) val += D.price * 0.5;
    }
  }
  if (ds.hazard && ds.res > 0) val -= ds.res * D.resCost * 0.4;
  return val;
}

// ---------------------------------------------------------------- auctions

function bidOrPass(v: PlayerView, level: BotLevel, rng: () => number): Action | null {
  const me = v.viewer!;
  const p = v.pending;
  if (!p || p.kind !== "auction" || !auctionActors(v).includes(me)) return null;
  const a = p.auction;
  const cash = v.players[me].cash;
  const D = DISTRICTS[a.district];
  const noise = level === "easy" ? 0.6 + rng() * 0.6 : level === "normal" ? 0.85 + rng() * 0.15 : 0.95 + rng() * 0.1;
  const limit = Math.min(districtValue(v, me, a.district, level) * noise, cash - (level === "easy" ? 0 : reserve(v, me, level) * 0.5));
  const m = minBid(a);
  if (m > limit) return { type: "pass" };
  let amount: number;
  if (a.highBidder === null) amount = Math.max(m, Math.round((D.price * (0.3 + rng() * 0.3)) / 10_000) * 10_000);
  else amount = m + Math.round((a.highBid * (0.04 + rng() * 0.08)) / 10_000) * 10_000;
  amount = Math.min(amount, Math.floor(limit / 10_000) * 10_000);
  amount = Math.max(amount, m);
  return { type: "bid", amount: Math.min(amount, cash) };
}

// ---------------------------------------------------------------- build phase

/** Best block build: the district and kind where one block adds the most (doubled) rent per dollar. */
function bestBuild(v: PlayerView, me: number, level: BotLevel, budget: number, rng: () => number): Action | null {
  const left = v.roll.blocksLeft;
  if (left <= 0) return null;
  const box = blocksLeft(v);
  let best: { d: number; res: number; ind: number; score: number } | null = null;
  for (const d of ownedBy(v, me)) {
    const ds = v.districts[d];
    if (ds.mortgaged) continue;
    const room = MAX_BLOCKS - blocks(ds);
    if (room <= 0) continue;
    const D = DISTRICTS[d];
    const dbl = groupHasSkyscraper(v, D.group) || ownsTower(v, me) ? 2 : 1;
    // Industrial under a hazard; residential under a bonus building; otherwise depends on the level.
    let useInd: boolean;
    if (ds.hazard) useInd = true;
    else if (ds.bonus) useInd = false;
    else if (level === "easy") useInd = rng() < 0.3;
    else if (level === "hard") useInd = !v.supply.hazards || Object.values(v.supply.hazards).every((x) => x === 0) ? false : budget > D.indCost * 4;
    else useInd = budget > D.indCost * 6;
    if (useInd && box.ind <= 0) useInd = false;
    if (!useInd && box.res <= 0) useInd = box.ind > 0;
    const unit = useInd ? D.indCost : D.resCost;
    const n = Math.min(left, room, Math.floor(budget / unit), useInd ? box.ind : box.res);
    if (n <= 0) continue;
    const cur = baseRent(ds, d);
    const after = baseRent({ ...ds, res: ds.res + (useInd ? 0 : n), ind: ds.ind + (useInd ? n : 0) }, d);
    const score = ((after - cur) * dbl) / (unit * n) + (level === "easy" ? rng() * 0.2 : 0);
    if (!best || score > best.score) best = { d, res: useInd ? 0 : n, ind: useInd ? n : 0, score };
  }
  return best ? { type: "build", district: best.d, res: best.res, ind: best.ind } : null;
}

function buildPhase(v: PlayerView, me: number, level: BotLevel, rng: () => number): Action {
  const p = v.players[me];
  const res = reserve(v, me, level);
  const spare = p.cash - res;
  const mine = ownedBy(v, me);

  // 1. buy back mortgaged districts when rich
  for (const d of mine) {
    const ds = v.districts[d];
    if (ds.mortgaged && p.cash - ds.mortgaged > res * 2) return { type: "unmortgage", district: d };
  }
  // 2. clear hazards sitting on residential blocks
  if (level !== "easy") {
    for (const d of mine) {
      const ds = v.districts[d];
      if (!ds.hazard || ds.res === 0) continue;
      const cost = HAZARD_SIZE[ds.hazard] * HAZARD_REMOVAL_PER_BLOCK;
      const gain = baseRent({ ...ds, hazard: null }, d) - baseRent(ds, d);
      if (spare >= cost && gain * 2 >= cost) return { type: "removeHazard", district: d };
    }
  }
  // 3. tower, skyscraper, stadium
  const specials: { d: number; kind: "tower" | "skyscraper" | "stadium"; cost: number; gain: number }[] = [];
  for (const d of mine) {
    for (const kind of legalSpecials(v, me, d)) {
      const cost = kind === "tower" ? 7_000_000 : kind === "stadium" ? 2_000_000 : DISTRICTS[d].skyscraper;
      let gain = 0;
      if (kind === "skyscraper") gain = GROUP_DISTRICTS[DISTRICTS[d].group].reduce((a, i) => a + baseRent(v.districts[i], i), 0);
      else if (kind === "tower") gain = mine.reduce((a, i) => a + baseRent(v.districts[i], i), 0);
      else gain = 1_000_000;
      specials.push({ d, kind, cost, gain });
    }
  }
  specials.sort((a, b) => b.gain / b.cost - a.gain / a.cost);
  for (const sp of specials) {
    if (p.cash - sp.cost >= (level === "easy" ? 0 : res)) return { type: "special", district: sp.d, kind: sp.kind };
  }
  // 4. the Build button, then blocks
  if (!v.roll.pressed && mine.some((d) => !v.districts[d].mortgaged && blocks(v.districts[d]) < MAX_BLOCKS)) return { type: "pressBuild" };
  if (v.roll.blocksLeft > 0) {
    const b = bestBuild(v, me, level, level === "easy" ? p.cash - res : spare, rng);
    if (b) return b;
  }
  // 5. a railroad to place: on our own best district (rivals' railroads would help them jump onto ours)
  if (v.roll.railroadsLeft > 0 && v.supply.railroads > 0) {
    const free = v.districts.map((x, i) => (x.railroad ? -1 : i)).filter((i) => i >= 0);
    if (free.length) {
      const own = free.filter((i) => v.districts[i].owner === me).sort((a, b) => rentValue(v, b) - rentValue(v, a));
      return { type: "railroad", district: level === "easy" ? pick(free, rng) : own[0] ?? pick(free, rng) };
    }
  }
  // 6. a deal: offer to buy the last district of a group
  if (level !== "easy" && v.roll.deals === 0 && rng() < (level === "hard" ? 0.2 : 0.1)) {
    const deal = completionDeal(v, me, level);
    if (deal) return deal;
  }
  return { type: "endTurn" };
}

function completionDeal(v: PlayerView, me: number, level: BotLevel): Action | null {
  const cash = v.players[me].cash;
  for (let g = 0; g < GROUP_DISTRICTS.length; g++) {
    const grp = GROUP_DISTRICTS[g];
    const missing = grp.filter((i) => v.districts[i].owner !== me);
    if (missing.length !== 1) continue;
    const d = missing[0];
    const owner = v.districts[d].owner;
    if (owner === null || !v.players[owner].alive) continue;
    const price = Math.round((DISTRICTS[d].price * (level === "hard" ? 2.6 : 2.2) + rentValue(v, d) * 3) / 10_000) * 10_000;
    if (cash - price < reserve(v, me, level)) continue;
    return { type: "propose", deal: { to: owner, give: { districts: [], cash: price }, get: { districts: [d], cash: 0 } } };
  }
  return null;
}

// ---------------------------------------------------------------- other decisions

function planning(v: PlayerView, me: number, level: BotLevel, rng: () => number): Action {
  const pend = v.pending as Extract<NonNullable<PlayerView["pending"]>, { kind: "planning" }>;
  const plans = legalPlans(v, me, pend);
  if (level === "easy") return { type: "plan", ...pick(plans, rng) };
  // Biggest hazard on the rival district that loses the most rent.
  let bestHaz: { d: number; loss: number } | null = null;
  for (const x of plans) {
    if (!isHazard(x.piece)) continue;
    const ds = v.districts[x.district];
    if (ds.owner === null || ds.owner === me) continue;
    const loss = baseRent(ds, x.district) - baseRent({ ...ds, hazard: "dump" }, x.district);
    if (!bestHaz || loss > bestHaz.loss) bestHaz = { d: x.district, loss };
  }
  // Bonus building on our own district with the most residential rent at stake.
  let bestBonus: { d: number; stake: number } | null = null;
  for (const x of plans) {
    if (isHazard(x.piece)) continue;
    const ds = v.districts[x.district];
    if (ds.owner !== me) continue;
    const stake = baseRent(ds, x.district) - baseRent({ ...ds, hazard: "dump" }, x.district) + DISTRICTS[x.district].price * 0.05;
    if (!bestBonus || stake > bestBonus.stake) bestBonus = { d: x.district, stake };
  }
  const hazardPiece = (d: number): PieceKind => {
    const avail = (HAZARDS as readonly PieceKind[]).filter((h) => plans.some((x) => x.district === d && x.piece === h));
    return level === "hard" ? avail.sort((a, b) => HAZARD_SIZE[b as "dump"] - HAZARD_SIZE[a as "dump"])[0] : avail[0];
  };
  const bonusPiece = (d: number): PieceKind => (BONUSES as readonly PieceKind[]).find((b) => plans.some((x) => x.district === d && x.piece === b))!;
  if (bestHaz && bestHaz.loss > 0 && (!bestBonus || bestHaz.loss >= bestBonus.stake * (level === "hard" ? 0.8 : 1.2))) return { type: "plan", district: bestHaz.d, piece: hazardPiece(bestHaz.d) };
  if (bestBonus) return { type: "plan", district: bestBonus.d, piece: bonusPiece(bestBonus.d) };
  if (bestHaz) return { type: "plan", district: bestHaz.d, piece: hazardPiece(bestHaz.d) };
  // Nothing of ours or theirs: a hazard on an unowned district a rival wants, else anything.
  const unownedHaz = plans.filter((x) => isHazard(x.piece) && v.districts[x.district].owner === null);
  return { type: "plan", ...(unownedHaz.length ? unownedHaz[0] : plans[0]) };
}

function railroadJump(v: PlayerView, me: number, level: BotLevel, from: number, rng: () => number): Action {
  const targets = v.districts.map((x, i) => (x.railroad && i !== from ? i : -1)).filter((i) => i >= 0);
  if (level === "easy") return rng() < 0.4 ? { type: "jump", district: pick(targets, rng) } : { type: "skip" };
  const pos = v.players[me].pos;
  let best: { d: number; score: number } | null = null;
  for (const d of targets) {
    const ds = v.districts[d];
    const space = DISTRICT_SPACE[d];
    let score = space < pos ? GO_WAGE : 0; // wraps past Start
    if (ds.owner === null) score += v.players[me].cash - DISTRICTS[d].price > reserve(v, me, level) ? DISTRICTS[d].price * 0.4 : -100_000;
    else if (ds.owner !== me && !ds.mortgaged) score -= rentValue(v, d) * (v.rentPass === me ? 0.3 : 1);
    if (!best || score > best.score) best = { d, score };
  }
  return best && best.score > 50_000 ? { type: "jump", district: best.d } : { type: "skip" };
}

function raiseFunds(v: PlayerView, me: number): Action {
  const p = v.pending as Extract<NonNullable<PlayerView["pending"]>, { kind: "raiseFunds" }>;
  const need = p.owed - v.players[me].cash;
  const cands = ownedBy(v, me).filter((d) => !v.districts[d].mortgaged).map((d) => ({ d, val: rentValue(v, d) }));
  cands.sort((a, b) => a.val - b.val);
  const enough = cands.find((c) => c.val >= need);
  return { type: "mortgage", district: (enough ?? cands[cands.length - 1]).d };
}

function dealAnswer(v: PlayerView, me: number, level: BotLevel, rng: () => number): Action {
  const p = v.pending as Extract<NonNullable<PlayerView["pending"]>, { kind: "deal" }>;
  const d = p.deal;
  if (level === "easy") {
    const inV = d.give.cash + d.give.districts.reduce((a, x) => a + DISTRICTS[x].price, 0);
    const outV = d.get.cash + d.get.districts.reduce((a, x) => a + DISTRICTS[x].price, 0);
    return inV > outV * (1 + rng() * 0.3) ? { type: "accept" } : { type: "reject" };
  }
  // value what comes in as if already ours, what goes out as we hold it now
  const inV = d.give.cash + d.give.districts.reduce((a, x) => a + districtValue(v, me, x, level), 0);
  let outV = d.get.cash + d.get.districts.reduce((a, x) => a + districtValue(v, me, x, level), 0);
  // never sell the piece that completes a rival's group cheaply
  for (const x of d.get.districts) {
    const g = DISTRICTS[x].group;
    const [theirs, size] = groupCount(v, d.from, g);
    if (theirs === size - 1) outV += DISTRICTS[x].price * (level === "hard" ? 1.2 : 0.6);
  }
  // owing money: cash now matters more
  if (v.players[me].cash < reserve(v, me, level)) outV *= 0.9;
  return inV >= outV * (level === "hard" ? 1.1 : 1.02) ? { type: "accept" } : { type: "reject" };
}

function cardChoice(v: PlayerView, me: number, level: BotLevel, rng: () => number): Action {
  const p = v.pending as Extract<NonNullable<PlayerView["pending"]>, { kind: "cardPick" }>;
  const ts = cardTargets(v, me, p.task);
  if (level === "easy") return { type: "choose", district: pick(ts, rng) };
  const score = (d: number): number => {
    const ds = v.districts[d];
    switch (p.task) {
      case "repossess": return -districtValue(v, me, d, level);
      case "inherit": case "steal": return districtValue(v, me, d, level);
      case "freeBlock": return baseRent({ ...ds, res: ds.res + 1 }, d) - baseRent(ds, d);
      case "earthquake": return rentValue(v, d) + ds.res * DISTRICTS[d].resCost;
    }
  };
  let best = ts[0];
  for (const d of ts) if (score(d) > score(best)) best = d;
  return { type: "choose", district: best };
}

/** How good it is to end a move on `space` (rough money terms). */
function spaceScore(v: PlayerView, me: number, space: number, level: BotLevel): number {
  const sp = SPACES[space];
  switch (sp.kind) {
    case "district": {
      const ds = v.districts[sp.district];
      if (ds.owner === null) return v.players[me].cash - DISTRICTS[sp.district].price > reserve(v, me, level) ? DISTRICTS[sp.district].price * 0.3 : 0;
      if (ds.owner === me || ds.mortgaged) return 50_000;
      return -rentValue(v, sp.district);
    }
    case "toLockup": return -1_500_000;
    case "tax": return hasIndustry(v, me) && v.players[me].taxDodges === 0 ? -sp.amount : 0;
    case "rest": return v.rentPass === me ? 0 : 400_000;
    case "planning": case "auction": return 150_000;
    default: return 0;
  }
}

function taxi(v: PlayerView, me: number, level: BotLevel, total: number): Action {
  if (level === "easy") return { type: "taxi", steps: 0 };
  const pos = v.players[me].pos;
  let best = 0, bestS = -Infinity;
  for (const st of [0, -1, 1, -2, 2]) {
    if (total + st < 1) continue;
    const to = (pos + total + st) % 40;
    const sc = spaceScore(v, me, to, level) + (pos + total + st >= 40 ? GO_WAGE : 0) - (st === 0 ? 0 : 300_000);
    if (sc > bestS) { bestS = sc; best = st; }
  }
  return { type: "taxi", steps: best };
}

/**
 * Decide the bot's move for `view.viewer`. Returns null when that seat has nothing to do right now
 * (not its decision, or it holds the high bid). In an auction the answer is a bid or a pass; call
 * again after every auction event (timed with auctionBotDelayMs).
 */
export function chooseBotAction(view: PlayerView, level: BotLevel, rng: () => number, _opts?: BotOptions): Action | null {
  const me = view.viewer;
  const p = view.pending;
  if (me === null || view.phase !== "play" || !p) return null;
  if (p.kind === "auction") return bidOrPass(view, level, rng);
  if (p.kind === "deal") return p.deal.to === me ? dealAnswer(view, me, level, rng) : null;
  if (p.seat !== me) return null;
  const mine = view.players[me];
  switch (p.kind) {
    case "roll": {
      if (!mine.inLockup || level === "easy") return { type: "roll" };
      const open = unownedDistricts(view).length;
      if (open > 4 && mine.exitCards > 0) return { type: "useCard" };
      if (open > (level === "hard" ? 4 : 8) && mine.cash - LOCKUP_FINE > reserve(view, me, level)) return { type: "payFine" };
      return { type: "roll" };
    }
    case "buyOffer": {
      const cash = mine.cash;
      if (level === "easy") return cash - p.price >= 500_000 && rng() < 0.85 ? { type: "buy" } : { type: "decline" };
      const val = districtValue(view, me, p.district, level);
      const res = reserve(view, me, level);
      const after = cash - p.price;
      if (after >= res && val >= p.price * 0.9) return { type: "buy" };
      if (after >= res * 0.4 && val >= p.price * 1.5) return { type: "buy" };
      return { type: "decline" };
    }
    case "auctionPick": {
      const open = unownedDistricts(view);
      if (level === "easy") return rng() < 0.5 ? { type: "pick", district: pick(open, rng) } : { type: "skip" };
      let best = -1;
      let bestV = -Infinity;
      for (const d of open) {
        const v = districtValue(view, me, d, level) - DISTRICTS[d].price;
        if (v > bestV) { bestV = v; best = d; }
      }
      // auctions usually go cheap: worth starting if we can afford the district at all
      return best >= 0 && mine.cash - DISTRICTS[best].price * 0.6 > reserve(view, me, level) ? { type: "pick", district: best } : { type: "skip" };
    }
    case "planning":
      return planning(view, me, level, rng);
    case "cardPick":
      return cardChoice(view, me, level, rng);
    case "taxi":
      return taxi(view, me, level, p.total);
    case "rentDue": {
      const t = level === "easy" ? 0 : level === "normal" ? 800_000 : Math.max(600_000, worstRent(view, me) * 0.25);
      return p.amount >= t ? { type: "usePass" } : { type: "payRent" };
    }
    case "railroadJump":
      return railroadJump(view, me, level, p.from, rng);
    case "raiseFunds":
      return raiseFunds(view, me);
    case "build":
      return buildPhase(view, me, level, rng);
  }
}

/** Total value the bot sees in a seat (for tests and the UI): cash + mortgage capacity. */
export function botWorth(v: PlayerView, seat: number): number {
  return v.players[seat].cash + mortgageable(v, seat);
}
