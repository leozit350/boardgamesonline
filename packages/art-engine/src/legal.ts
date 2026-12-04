// legalActions: an enumeration of legal actions for one seat. Bids are listed at a few
// representative sizes (any whole amount from minBid up to the seat's cash is legal); isLegal() is
// the exact check. Works on a GameState or a PlayerView. closeAuction (HOST only) is not listed.

import type { Action, Pending } from "./types";
import { auctionActors, minBid } from "./game";
import { AUCTION_MIN_RAISE } from "./constants";

export interface LegalTable {
  phase: "play" | "gameOver";
  pending: Pending | null;
  players: { cash: number; paintings: { painting: number }[] }[];
}

export function legalActions(t: LegalTable, seat: number): Action[] {
  const p = t.pending;
  if (t.phase !== "play" || !p) return [];
  if (p.kind === "auction") {
    if (!auctionActors(t).includes(seat)) return [];
    const lo = minBid(p.auction);
    const cash = t.players[seat].cash;
    const amounts = new Set<number>([lo]);
    for (const k of [1, 2, 4]) if (lo + k * AUCTION_MIN_RAISE <= cash) amounts.add(lo + k * AUCTION_MIN_RAISE);
    amounts.add(cash);
    return [...[...amounts].sort((a, b) => a - b).map((amount): Action => ({ type: "bid", amount })), { type: "pass" }];
  }
  if (seat !== p.seat) return [];
  const own = t.players[seat].paintings.map((h) => h.painting);
  switch (p.kind) {
    case "roll": return [{ type: "roll" }];
    case "buyOffer": return t.players[seat].cash >= p.price ? [{ type: "buy" }, { type: "decline" }] : [{ type: "decline" }];
    case "maySell": return [...own.map((painting): Action => ({ type: "sell", painting })), { type: "decline" }];
    case "forcedSale": return own.map((painting): Action => ({ type: "sell", painting }));
    case "buyFromPlayer": {
      const out: Action[] = [];
      if (t.players[seat].cash >= p.price) {
        t.players.forEach((q, i) => {
          if (i !== seat) for (const h of q.paintings) out.push({ type: "buyFrom", painting: h.painting });
        });
      }
      out.push({ type: "decline" });
      return out;
    }
    case "pickPainting": return t.players[p.owner].paintings.map((h): Action => ({ type: "pick", painting: h.painting }));
  }
}
