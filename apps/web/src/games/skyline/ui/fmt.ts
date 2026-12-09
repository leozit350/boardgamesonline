import { DISTRICTS, GROUPS, LUCKY_CARDS, SPACES, type GameEvent, type PieceKind, type SeatInfo, type SpaceData, type SpecialKind } from "@bgo/skyline-engine";

/** $37.7M, $240k, $1.25M, $0 */
export function money(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? "−" : "";
  if (a >= 1_000_000) {
    const m = a / 1_000_000;
    return `${sign}$${m % 1 === 0 ? m.toFixed(0) : (a % 100_000 === 0 ? m.toFixed(1) : m.toFixed(2))}M`;
  }
  if (a >= 1_000) return `${sign}$${Math.round(a / 1000)}k`;
  return `${sign}$${a}`;
}

/** Seat colours (pawns, owner markers). */
export const SEAT_COLORS = ["#ff6a3d", "#2f7cf6", "#16a36a", "#b05ad6", "#e8b100", "#13a7b5"];

export const PIECE_NAME: Record<PieceKind, string> = {
  dump: "Rubbish dump", power: "Power station", sewage: "Sewage plant", prison: "Prison",
  school: "School", park: "Park", waterTower: "Water tower", windFarm: "Wind farm",
};
export const SPECIAL_NAME: Record<SpecialKind, string> = { stadium: "Stadium", skyscraper: "Skyscraper", tower: "Skyline Tower" };

export const dName = (d: number) => DISTRICTS[d]?.name ?? `District ${d + 1}`;
export const gColor = (d: number) => GROUPS[DISTRICTS[d].group].color;

export function spaceName(sp: SpaceData): string {
  switch (sp.kind) {
    case "start": return "Start";
    case "district": return dName(sp.district);
    case "lucky": return "Lucky break";
    case "tax": return `Industry tax ${money(sp.amount)}`;
    case "auction": return "Auction";
    case "planning": return "Planning permission";
    case "lockup": return "Lockup";
    case "rest": return "Rest stop";
    case "toLockup": return "Go to the Lockup";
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

const REASON: Record<string, string> = { rent: "rent", tax: "industry tax", card: "a Lucky break", fine: "the Lockup fine" };

/** One log line per event (null = not worth a line). */
export function eventText(e: GameEvent, n: Names): string | null {
  switch (e.type) {
    case "gameStart": return `The city opens for business. ${n.who(e.first)} ${n.v(e.first, "go", "goes")} first. ${e.rounds ? `${e.rounds} rounds.` : "Last one standing wins."}`;
    case "turnStart": return `Round ${e.round} · ${n.who(e.seat)}`;
    case "dice": return `${n.who(e.seat)} rolled ${e.dice[0]} + ${e.dice[1]}${e.doubles ? " (doubles!)" : ""}`;
    case "move": return e.kind === "rail" ? `${n.who(e.seat)} ${n.v(e.seat, "take", "takes")} the railroad to ${spaceName(SPACES[e.to])}` : null;
    case "wage": return `${n.who(e.seat)} ${n.v(e.seat, "pass", "passes")} Start: +${money(e.amount)}${e.stadiums ? ` (${e.stadiums} stadium${e.stadiums > 1 ? "s" : ""})` : ""}`;
    case "landed": return `${n.who(e.seat)} landed on ${spaceName(SPACES[e.space])}`;
    case "money":
      if (e.reason === "rent" && e.from !== null && e.to !== null) return `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${n.who(e.to)} ${money(e.amount)} rent`;
      if (e.reason === "tax" && e.from !== null) return `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${money(e.amount)} industry tax`;
      if (e.reason === "card") return e.from === null ? `${n.who(e.to!)} ${n.v(e.to!, "collect", "collects")} ${money(e.amount)}` : `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${e.to === null ? "" : n.who(e.to) + " "}${money(e.amount)}`;
      if (e.reason === "fine" && e.from !== null) return `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} the ${money(e.amount)} fine`;
      if (e.reason === "bankrupt" && e.from !== null && e.amount > 0) return `${n.who(e.from)}'s last ${money(e.amount)} go${e.to === null ? "es to the bank" : `es to ${n.who(e.to)}`}`;
      return null;
    case "bought": return e.via === "buy" ? `${n.who(e.seat)} bought ${dName(e.district)} for ${money(e.price)}` : null;
    case "auctionStart": return `Auction: ${dName(e.auction.district)} (50 seconds)`;
    case "bid": return `${n.who(e.seat)} ${n.v(e.seat, "bid", "bids")} ${money(e.amount)}`;
    case "pass": return `${n.who(e.seat)} ${n.v(e.seat, "drop", "drops")} out`;
    case "auctionEnd": return e.winner === null ? `No bids: ${dName(e.district)} stays unowned` : `Sold! ${dName(e.district)} to ${n.who(e.winner)} for ${money(e.price)}`;
    case "rentPass": return e.action === "taken" ? `${n.who(e.seat)} ${n.v(e.seat, "take", "takes")} the rent pass${typeof e.from === "number" ? ` from ${n.who(e.from)}` : ""}` : `${n.who(e.seat)} ${n.v(e.seat, "use", "uses")} the rent pass and ${n.v(e.seat, "skip", "skips")} ${money(e.amount ?? 0)} rent`;
    case "card": return `Lucky break for ${n.who(e.seat)}: “${LUCKY_CARDS[e.card]?.text ?? "?"}”`;
    case "cardUsed": return e.card === "taxi" ? `${n.who(e.seat)} ${n.v(e.seat, "take", "takes")} a cab (${(e.steps ?? 0) > 0 ? "+" : ""}${e.steps ?? 0})` : `${n.who(e.seat)} ${n.v(e.seat, "use", "uses")} the tax waiver`;
    case "budget": return `${n.who(e.seat)} ${n.v(e.seat, "get", "gets")} a free Build: ${e.result.kind === "railroad" ? "a railroad" : `${e.result.blocks} block${e.result.blocks > 1 ? "s" : ""}`}`;
    case "repossessed": return `${n.who(e.seat)} ${n.v(e.seat, "sell", "sells")} ${dName(e.district)} to the bank for ${money(e.amount)}`;
    case "inherited": return `${n.who(e.seat)} ${n.v(e.seat, "inherit", "inherits")} ${dName(e.district)}`;
    case "stolen": return `${n.who(e.seat)} ${n.v(e.seat, "take", "takes")} ${dName(e.district)} from ${n.who(e.from)}`;
    case "freeBlock": return `${n.who(e.seat)} ${n.v(e.seat, "get", "gets")} a free block on ${dName(e.district)}`;
    case "bonusRemoved": return `${n.who(e.seat)} ${n.v(e.seat, "knock", "knocks")} down the ${PIECE_NAME[e.piece].toLowerCase()} on ${dName(e.district)}`;
    case "lockup": return `${n.who(e.seat)} ${n.v(e.seat, "go", "goes")} to the Lockup${e.reason === "doubles" ? " (three doubles in a row)" : ""}`;
    case "lockupOut": return `${n.who(e.seat)} ${n.v(e.seat, "leave", "leaves")} the Lockup${e.how === "fine" ? " (fine paid)" : e.how === "card" ? " with a card" : e.how === "doubles" ? " with doubles" : " after three tries"}`;
    case "lockupStay": return `${n.who(e.seat)} ${n.v(e.seat, "stay", "stays")} in the Lockup (try ${e.tries} of 3)`;
    case "buildRoll": return `${n.who(e.seat)} ${n.v(e.seat, "press", "presses")} Build: ${e.result.kind === "railroad" ? "a railroad!" : `${e.result.blocks} block${e.result.blocks > 1 ? "s" : ""}`}`;
    case "built": return `${n.who(e.seat)} ${n.v(e.seat, "build", "builds")} ${[e.res ? `${e.res} residential` : "", e.ind ? `${e.ind} industrial` : ""].filter(Boolean).join(" + ")} on ${dName(e.district)} (${money(e.cost)})`;
    case "railroad": return `${n.who(e.seat)} ${n.v(e.seat, "lay", "lays")} a railroad on ${dName(e.district)}`;
    case "plan": return `${n.who(e.seat)} ${n.v(e.seat, "build", "builds")} a ${PIECE_NAME[e.piece].toLowerCase()} on ${dName(e.district)}`;
    case "hazardRemoved": return `${n.who(e.seat)} ${n.v(e.seat, "clear", "clears")} the hazard on ${dName(e.district)} (${money(e.cost)})`;
    case "special": return `${n.who(e.seat)} ${n.v(e.seat, "build", "builds")} ${e.kind === "tower" ? "the Skyline Tower" : `a ${SPECIAL_NAME[e.kind].toLowerCase()}`} on ${dName(e.district)}`;
    case "mortgage": return `${n.who(e.seat)} ${e.undo ? n.v(e.seat, "buy back", "buys back") : n.v(e.seat, "mortgage", "mortgages")} ${dName(e.district)} (${money(e.amount)})`;
    case "debt": return `${n.who(e.seat)} ${n.v(e.seat, "owe", "owes")} ${money(e.owed)} for ${REASON[e.reason]} and must raise cash`;
    case "bankrupt": return `${n.who(e.seat)} ${n.v(e.seat, "are", "is")} bankrupt${e.to === null ? "" : `: everything goes to ${n.who(e.to)}`}`;
    case "dealProposed": return `${n.who(e.deal.from)} ${n.v(e.deal.from, "offer", "offers")} ${n.who(e.deal.to)} a deal`;
    case "dealEnd": return `Deal ${e.result === "accepted" ? "done" : e.result === "rejected" ? "turned down" : e.result === "cancelled" ? "withdrawn" : "lapsed"}`;
    case "nothing": {
      const w = n.who(e.seat);
      switch (e.reason) {
        case "cannotAfford": return `${w} cannot afford it: it goes to auction`;
        case "noIndustry": return `${w} ${n.v(e.seat, "own", "owns")} no industry: no tax`;
        case "noUnowned": return "Every district is owned: nothing to auction";
        case "noPlacement": return "Nowhere left to build a hazard or bonus building";
        case "noTargets": return null;
        case "noSupply": return "None left in the box";
      }
      return null;
    }
    case "gameOver": {
      const w = e.winners.map((s) => n.who(s)).join(" and ");
      return `Game over: ${w} ${e.winners.length > 1 ? "win" : n.v(e.winners[0], "win", "wins")}`;
    }
  }
}
