// legalActions: an enumeration of legal actions for one seat (works on a GameState or a PlayerView).
// Trades are not listed (isLegal() is the exact check). timeUp (HOST only) is not listed.

import type { Action, Pending, PlayerState, PropState, Supply } from "./types";
import { buildPlan, ownedBy, sellStep, unmortgageCost, type Table } from "./rules";

export interface LegalTable extends Table {
  phase: "play" | "gameOver";
  pending: Pending | null;
  players: PlayerState[];
  props: PropState[];
  supply: Supply;
  turnRolled: boolean;
}

/** Building actions `seat` can afford and place on deed `d` right now. */
export function buildActions(t: LegalTable, seat: number, d: number): Action[] {
  const out: Action[] = [];
  for (const to of [1, 2, 3, 4, 5] as const) {
    const plan = buildPlan(t, seat, d, to);
    if (plan.ok && plan.cost <= t.players[seat].cash) out.push({ type: "build", deed: d, to });
  }
  return out;
}

export function legalActions(t: LegalTable, seat: number): Action[] {
  const p = t.pending;
  if (t.phase !== "play" || !p) return [];
  if (p.kind === "deal") {
    if (seat === p.deal.to) return [{ type: "accept" }, { type: "reject" }];
    if (seat === p.deal.from) return [{ type: "cancel" }];
    return [];
  }
  if (p.seat !== seat) return [];
  switch (p.kind) {
    case "roll": {
      const out: Action[] = [{ type: "roll" }];
      if (t.turnRolled) return out;
      for (const d of ownedBy(t, seat)) {
        const pr = t.props[d];
        out.push(...buildActions(t, seat, d));
        if (pr.b > 0) out.push({ type: "sell", deed: d });
        else if (!pr.mortgaged) out.push({ type: "mortgage", deed: d });
        if (pr.mortgaged && t.players[seat].cash >= unmortgageCost(d)) out.push({ type: "unmortgage", deed: d });
      }
      return out;
    }
    case "buy": return [{ type: "buy" }, { type: "decline" }];
    case "elevator": return p.options.map((level): Action => ({ type: "elevator", level }));
    case "pick": return p.options.map((_, pick): Action => ({ type: "go", pick }));
    case "gamble": return [{ type: "gamble", mult: 10 }, { type: "gamble", mult: 100 }, ...(p.rolls >= 1 ? [{ type: "stop" } as Action] : [])];
    case "foreclose": return [...p.options.map((deed): Action => ({ type: "foreclose", deed })), { type: "skip" }];
    case "raise": {
      const out: Action[] = [];
      for (const d of ownedBy(t, seat)) {
        const pr = t.props[d];
        if (sellStep(d, pr.b)) out.push({ type: "sell", deed: d });
        else if (!pr.mortgaged) out.push({ type: "mortgage", deed: d });
      }
      return out;
    }
  }
}
