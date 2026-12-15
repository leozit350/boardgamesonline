import { BOARDS, DEEDS, STOCK_CARDS, TRAVEL_CARDS, type Deed, type GameEvent, type Level, type SeatInfo } from "@bgo/three-tiers-engine";

export const money = (n: number): string => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("en-US")}`;

/** Seat colours (tokens, owner markers); eight distinct hues. */
export const SEAT_COLORS = ["#e8590c", "#1c7ed6", "#2f9e44", "#ae3ec9", "#f0b400", "#0ca5a5", "#d6336c", "#5c6b7a"];

export const CITY_COLORS: Record<string, string> = {
  Philadelphia: "#59a14f", Seattle: "#2a9d8f", Denver: "#7a6bd0", Minneapolis: "#4ba3e3", "San Francisco": "#e58fbc", Miami: "#f28e2b", Houston: "#a3b02f",
  Atlanta: "#d7a62a", Boston: "#a8643a", Dallas: "#c0392b", Phoenix: "#e8602c", "Washington D.C.": "#5b6bc0", Chicago: "#2b7a4b", "Los Angeles": "#d63f8c", "New York": "#8a3fc0",
};
export const GROUP_COLORS: Record<string, string> = { trucking: "#8d949e", shipping: "#2d6fa8", airlines: "#78b4de", utility: "#c9a93b" };
export const deedColor = (d: number): string => (DEEDS[d].kind === "city" ? CITY_COLORS[DEEDS[d].city] : GROUP_COLORS[DEEDS[d].group]);

export const LEVEL_NAME: Record<Level, string> = { 1: "Street level", 2: "Mid level", 3: "Top level" };
export const BUILD_NAME = ["", "Gas station", "Mall", "2 malls", "Skyscraper", "2 skyscrapers"];
export const BUILD_LABEL = ["Unbuilt", "Gas station", "1 mall", "2 malls", "1 skyscraper", "2 skyscrapers"];
export const VARIANT_NAME = { deluxe: "Deluxe", standard: "Standard", short: "Short" } as const;
export const VARIANT_BLURB = {
  deluxe: "3 levels · $3,500 each",
  standard: "2 levels · $3,000 each",
  short: "1 level · $1,500 each",
} as const;

/** "Wall Street, New York" */
export const deedName = (d: number): string => {
  const D = DEEDS[d];
  return D.kind === "city" ? `${D.name}, ${D.city}` : D.name;
};
export const deedShort = (D: Deed): string => D.name;

export function spaceName(level: Level, idx: number): string {
  const sp = BOARDS[level][idx];
  switch (sp.kind) {
    case "payday": return level === 1 ? "Start / Pay Day" : "Pay Day";
    case "rentcar": return level === 1 ? "Rent a Car (just passing)" : "Rent a Car (to the line)";
    case "lotto": return "Win the Lottery";
    case "atlantic": return "Atlantic City";
    case "vegas": return "Las Vegas";
    case "elevator": return "Elevator";
    case "travel": return "Travel";
    case "stock": return "Stock Market";
    case "shopping": return "Shopping Spree";
    case "deed": return deedName(sp.deed);
  }
}

export interface Names {
  who: (seat: number) => string;
  v: (seat: number, you: string, other: string) => string;
  pos: (seat: number) => string;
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

const REASON: Record<string, string> = { rent: "rent", card: "a card", gamble: "gambling", spree: "the Shopping Spree" };

/** One log line per event (null = not worth a line). */
export function eventText(e: GameEvent, n: Names): string | null {
  switch (e.type) {
    case "gameStart": return `The game begins (${VARIANT_NAME[e.variant]}). ${n.who(e.first)} ${n.v(e.first, "go", "goes")} first. ${e.rounds ? `${e.rounds} rounds.` : "Last one standing wins."}`;
    case "turnStart": return `Round ${e.round} · ${n.who(e.seat)}`;
    case "dice": return e.kind === "utility" ? `${n.who(e.seat)} rolled ${e.total} for the utility` : e.kind === "card" || e.kind === "gamble" ? `${n.who(e.seat)} rolled ${e.total}` : `${n.who(e.seat)} rolled ${e.dice[0]} + ${e.dice[1]}${e.doubles ? " (doubles!)" : ""}`;
    case "level": return e.how === "elevator" ? `${n.who(e.seat)} ${n.v(e.seat, "ride", "rides")} the elevator to level ${e.to}` : e.how === "line" ? null : `${n.who(e.seat)} ${n.v(e.seat, "travel", "travels")} to level ${e.to}`;
    case "payday": return `${n.who(e.seat)} ${n.v(e.seat, "collect", "collects")} Pay Day: +${money(e.amount)}`;
    case "landed": return `${n.who(e.seat)} ${n.v(e.seat, "land", "lands")} on ${spaceName(e.level, e.idx)}`;
    case "money":
      if (e.reason === "rent" && e.from !== null && e.to !== null) return `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${n.who(e.to)} ${money(e.amount)} rent`;
      if (e.reason === "spree" && e.from !== null) return `${n.who(e.from)} ${n.v(e.from, "spend", "spends")} ${money(e.amount)} on the Shopping Spree`;
      if (e.reason === "card") return e.from === null ? `${n.who(e.to!)} ${n.v(e.to!, "collect", "collects")} ${money(e.amount)}` : e.to === null ? `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${money(e.amount)}${e.lottery ? " into the lottery fund" : ""}` : `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${n.who(e.to)} ${money(e.amount)}`;
      if (e.reason === "bankrupt" && e.from !== null && e.amount > 0) return `${n.who(e.from)}'s last ${money(e.amount)} go${e.to === null ? "es to the bank" : `es to ${n.who(e.to)}`}`;
      return null;
    case "bought": return `${n.who(e.seat)} ${n.v(e.seat, "buy", "buys")} ${deedName(e.deed)} for ${money(e.price)}${e.half ? " (half price)" : ""}`;
    case "declined": return `${n.who(e.seat)} ${n.v(e.seat, "pass", "passes")} on ${deedName(e.deed)}`;
    case "card": return e.deck === "travel" ? `Travel for ${n.who(e.seat)}: “${TRAVEL_CARDS[e.card]?.text ?? "?"}”` : `Stock Market for ${n.who(e.seat)}: “${STOCK_CARDS[e.card]?.text ?? "?"}”`;
    case "lottery": return `${n.who(e.seat)} ${n.v(e.seat, "win", "wins")} the lottery: ${money(e.amount)}!`;
    case "gamble": return `${n.who(e.seat)} ${n.v(e.seat, "bet", "bets")} ${e.mult}x on ${e.total}: ${e.win ? "wins" : "loses"} ${money(e.amount)}`;
    case "gambleEnd": return `${n.who(e.seat)} ${n.v(e.seat, "walk", "walks")} away ${e.net >= 0 ? "up" : "down"} ${money(Math.abs(e.net))}`;
    case "line": return `${n.who(e.seat)} ${n.v(e.seat, "go", "goes")} to the Rental Car line`;
    case "lineOut": return `${n.who(e.seat)} ${n.v(e.seat, "leave", "leaves")} the line${e.how === "doubles" ? " with doubles" : " after waiting"}`;
    case "lineStay": return `${n.who(e.seat)} ${n.v(e.seat, "wait", "waits")} in line (${e.missed} of 2 turns missed)`;
    case "built": return `${n.who(e.seat)} ${n.v(e.seat, "build", "builds")} ${BUILD_NAME[e.to].toLowerCase()} on ${deedName(e.deed)} (${money(e.cost)})`;
    case "sold": return `${n.who(e.seat)} ${n.v(e.seat, "sell", "sells")} back ${e.from === 1 ? "a gas station" : e.from <= 3 ? "a mall" : "a skyscraper"} on ${deedName(e.deed)} (+${money(e.refund)})`;
    case "mortgage": return `${n.who(e.seat)} ${e.undo ? n.v(e.seat, "lift", "lifts") + " the mortgage on" : n.v(e.seat, "mortgage", "mortgages")} ${deedName(e.deed)} (${money(e.amount)})`;
    case "foreclosed": return `${n.who(e.seat)} ${n.v(e.seat, "foreclose", "forecloses")} on ${deedName(e.deed)} from ${n.who(e.from)} (${money(e.amount)})`;
    case "debt": return `${n.who(e.seat)} ${n.v(e.seat, "owe", "owes")} ${money(e.owed)} for ${REASON[e.reason]} and must raise cash`;
    case "bankrupt": return `${n.who(e.seat)} ${n.v(e.seat, "are", "is")} bankrupt${e.to === null ? "" : `: everything goes to ${n.who(e.to)}`}`;
    case "dealProposed": return `${n.who(e.deal.from)} ${n.v(e.deal.from, "offer", "offers")} ${n.who(e.deal.to)} a trade`;
    case "dealEnd": return `Trade ${e.result === "accepted" ? "done" : e.result === "rejected" ? "turned down" : e.result === "cancelled" ? "withdrawn" : "lapsed"}`;
    case "nothing": {
      const w = n.who(e.seat);
      switch (e.reason) {
        case "cannotAfford": return `${w} cannot afford it`;
        case "noTargets": return null;
        case "noSupply": return "None left in the box";
        case "noCard": return null;
      }
      return null;
    }
    case "move": return null;
    case "gameOver": {
      const w = e.winners.map((s) => n.who(s)).join(" and ");
      return `Game over: ${w} ${e.winners.length > 1 ? "win" : n.v(e.winners[0], "win", "wins")}`;
    }
  }
}
