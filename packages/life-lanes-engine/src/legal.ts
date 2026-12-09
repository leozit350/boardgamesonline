// legalActions: every legal action for one seat (lottery picks of three are listed in full: 120 at
// most). Works on a GameState or a PlayerView. isLegal() is the exact check.

import type { Action, AssetId, Pending } from "./types";
import { CAREERS, INVEST_MAX, INVEST_MIN, INVEST_STEP, LOTTERY_MAX, SECTIONS, START_SPACES } from "./data";
import { shopChoices } from "./game";

export interface LegalTable {
  phase: "play" | "gameOver";
  pending: Pending | null;
  players: { pos: number; houses: { id: string }[]; cars: { id: string }[] }[];
}

function combos(pool: number[], k: number): number[][] {
  if (k === 0) return [[]];
  const out: number[][] = [];
  pool.forEach((x, i) => { for (const rest of combos(pool.slice(i + 1), k - 1)) out.push([x, ...rest]); });
  return out;
}

export function legalActions(t: LegalTable, seat: number): Action[] {
  const p = t.pending;
  if (t.phase !== "play" || !p || p.seat !== seat) return [];
  const me = t.players[seat];
  switch (p.kind) {
    case "setup": {
      const out: Action[] = [];
      for (const c of CAREERS) for (let s = 0; s < SECTIONS.length; s++) out.push({ type: "setup", career: c.id, start: s });
      return out;
    }
    case "turn": {
      const out: Action[] = [{ type: "spin" }];
      START_SPACES.forEach((sp, s) => { if (sp !== me.pos) out.push({ type: "jump", start: s }); });
      return out;
    }
    case "route": return p.options.map((to): Action => ({ type: "route", to }));
    case "career": return [...p.options.map((career): Action => ({ type: "career", career })), ...(p.restart ? [] : [{ type: "decline" } as Action])];
    case "target": return p.options.map((seat): Action => ({ type: "target", seat }));
    case "invest": {
      const out: Action[] = [];
      for (let a = INVEST_MIN; a <= INVEST_MAX; a += INVEST_STEP) out.push({ type: "invest", amount: a });
      out.push({ type: "decline" });
      return out;
    }
    case "shop": {
      const ch = shopChoices(me, p.what);
      return [...ch.buy.map((item: AssetId): Action => ({ type: "buy", item })), ...ch.sell.map((item: AssetId): Action => ({ type: "sell", item })), { type: "decline" }];
    }
    case "lottery": {
      const pool: number[] = [];
      for (let x = 1; x <= LOTTERY_MAX; x++) if (!p.taken.includes(x)) pool.push(x);
      return combos(pool, p.need).map((numbers): Action => ({ type: "pick", numbers }));
    }
  }
}
