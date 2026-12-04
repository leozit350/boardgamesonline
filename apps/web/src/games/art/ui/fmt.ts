import { SPACES, spaceLabel, type GameEvent, type SeatInfo } from "@bgo/art-engine";
import { PAINTINGS } from "../paintings";

/** $1,500,000 */
export const money = (n: number) => (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
/** $1.5M, $350k, $0 */
export function short(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? "−" : "";
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(a % 1_000_000 === 0 ? 0 : a % 100_000 === 0 ? 1 : 2)}M`;
  if (a >= 1_000) return `${sign}$${Math.round(a / 1000)}k`;
  return `${sign}$${a}`;
}
export const title = (p: number) => `“${PAINTINGS[p]?.title ?? "Untitled"}”`;

/** Seat colours (on white walls). */
export const SEAT_COLORS = ["#2f5bea", "#1f9d6b", "#e09a00", "#8e44ad", "#14a3b8", "#e0457b"];

export interface Names {
  /** "You" for the viewer, else the seat's name. */
  who: (seat: number) => string;
  /** Verb agreeing with who(seat): v(s, "bid", "bids"). */
  v: (seat: number, you: string, other: string) => string;
  /** Possessive: "your" / "Bob's". */
  pos: (seat: number) => string;
  /** The real name, even for the viewer. */
  name: (seat: number) => string;
}

export function makeNames(seats: SeatInfo[], me: number | null): Names {
  const name = (s: number) => seats[s]?.name ?? `Player ${s + 1}`;
  return {
    name,
    who: (s) => (s === me ? "You" : name(s)),
    v: (s, you, other) => (s === me ? you : other),
    pos: (s) => (s === me ? "your" : `${name(s)}'s`),
  };
}

/** One log line per event (null = not worth a line). */
export function eventText(e: GameEvent, n: Names): string | null {
  switch (e.type) {
    case "gameStart": return `The gallery opens. ${n.who(e.first)} ${n.v(e.first, "go", "goes")} first.`;
    case "turnStart": return `Turn ${e.turnCount}: ${n.who(e.seat)}`;
    case "dice": return `${n.who(e.seat)} rolled ${e.dice[0]} + ${e.dice[1]} = ${e.total}`;
    case "move": return null;
    case "landed": return `${n.who(e.seat)} landed on space ${e.space + 1}: ${spaceLabel(SPACES[e.space])}`;
    case "collect": return `${n.who(e.seat)} ${n.v(e.seat, "collect", "collects")} ${money(e.amount)}`;
    case "nothing": {
      const w = n.who(e.seat);
      switch (e.reason) {
        case "noPaintings": return `${w} ${n.v(e.seat, "have", "has")} no paintings: nothing happens`;
        case "bankEmpty": return "The bank pile is empty: nothing happens";
        case "cannotAfford": return `${w} cannot afford it`;
        case "noTargets": return "No other player has a painting: nothing happens";
      }
      return null;
    }
    case "declined":
      if (e.kind === "buyOffer") return `${n.who(e.seat)} declined the offer: the painting goes to auction`;
      if (e.kind === "maySell") return `${n.who(e.seat)} kept ${n.v(e.seat, "your", "their")} paintings`;
      return `${n.who(e.seat)} decided not to buy`;
    case "acquired": {
      const w = n.who(e.seat), p = title(e.painting);
      switch (e.via) {
        case "buyFromBank": return `${w} bought ${p} from the bank for ${money(e.price)}`;
        case "inherit": return `${w} inherited ${p}`;
        case "bankAuction": return `${w} won ${p} at auction for ${money(e.price)}`;
        case "privateAuction": return `${w} won ${p} from ${typeof e.from === "number" ? n.who(e.from) : "the bank"} at auction for ${money(e.price)}`;
        case "buyFromPlayer": return `${w} bought ${p} from ${typeof e.from === "number" ? n.who(e.from) : "the bank"} for ${money(e.price)}`;
        default: return `${w} received ${p}`;
      }
    }
    case "sold":
      return e.forced
        ? `${n.who(e.seat)} had to sell ${title(e.painting)} to the bank for ${money(e.price)}: it was ${e.value === 0 ? "a FORGERY" : `worth ${money(e.value)}`}`
        : `${n.who(e.seat)} sold ${title(e.painting)} to the bank for ${money(e.price)}${e.value === 0 ? " (a forgery)" : ""}`;
    case "picked": return `${n.who(e.seat)} chose ${title(e.painting)} from ${n.pos(e.owner)} collection for auction`;
    case "auctionStart": {
      const a = e.auction;
      return a.source === "bank" ? `Bank auction: ${title(a.painting)}` : `Private auction: ${n.pos(a.owner!)} ${title(a.painting)}`;
    }
    case "bid": return `${n.who(e.seat)} ${n.v(e.seat, "bid", "bids")} ${money(e.amount)}`;
    case "pass": return `${n.who(e.seat)} ${n.v(e.seat, "drop", "drops")} out`;
    case "auctionEnd":
      if (e.winner === null) return `No bids: ${title(e.painting)} ${e.source === "bank" ? "stays in the bank" : `stays with ${n.who(e.owner!)}`}`;
      return `Sold to ${n.who(e.winner)} for ${money(e.price)}`;
    case "reshuffle": return `The value deck ran out: ${e.cards} revealed cards are shuffled into a new deck`;
    case "gameOver": {
      const w = e.winners.map((s) => n.who(s)).join(" and ");
      return `Game over (${e.reason === "bankEmpty" ? "the bank is out of paintings" : "turn limit"}): ${w} ${e.winners.length > 1 ? "win" : n.v(e.winners[0], "win", "wins")} with ${money(Math.max(...e.scores))}`;
    }
  }
}
