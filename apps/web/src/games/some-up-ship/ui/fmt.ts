import {
  CARDS, COMPANIES, DARE_NAMES, DEEDS, HOMES, SPACES, TROPHIES,
  type AuctionItem, type Creditor, type GameEvent, type PlayerView, type SeatInfo,
} from "@bgo/some-up-ship-engine";

export const money = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
export const short = (n: number) => (Math.abs(n) >= 10000 ? `$${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : money(n));
export const plural = (n: number, w: string) => `${n.toLocaleString("en-US")} ${w}${n === 1 ? "" : "s"}`;

export type NameOf = (seat: number) => string;
export function makeNameOf(seats: SeatInfo[], me: number | null): NameOf {
  return (s) => (s === me ? "You" : seats[s]?.name ?? `Player ${s + 1}`);
}
export function homeColor(v: PlayerView, seat: number): string { return HOMES[v.players[seat].home].color; }

export const itemName = (it: AuctionItem) => (it.kind === "deed" ? DEEDS[it.deed].name : TROPHIES[it.trophy].name);
const cred = (c: Creditor, n: NameOf) => (c === "bank" ? "the Bank" : c === "jar" ? "the Jackpot Jar" : n(c));
const verb = (who: string, you: string, other: string) => (who === "You" ? you : other);

/** One log line per event (null = not worth logging). */
export function eventText(e: GameEvent, n: NameOf): string | null {
  switch (e.type) {
    case "gameStart": return `${n(e.first)} ${verb(n(e.first), "go", "goes")} first.`;
    case "turnStart": return `— ${n(e.seat)}${n(e.seat) === "You" ? "r" : "'s"} turn —`;
    case "skipTurn": return `${n(e.seat)} ${verb(n(e.seat), "sit", "sits")} this turn out.`;
    case "dice": return `${n(e.seat)} rolled ${e.dice[0]} + ${e.dice[1]}${e.doubles ? " — doubles!" : ""}.`;
    case "move": return `${n(e.seat)} ${verb(n(e.seat), "land", "lands")} on ${SPACES[e.path[e.path.length - 1]]?.name ?? "?"}.`;
    case "teleport": return `${n(e.seat)} ${verb(n(e.seat), "jet", "jets")} to ${SPACES[e.to].name}.`;
    case "payday": return `${n(e.seat)} ${e.passed ? "passed" : "landed on"} Payday: +${money(e.amount)}.`;
    case "needle": return `Market needle ${e.to > e.from || (e.delta > 0 && e.to === e.from) ? "up" : "down"} ${Math.abs(e.delta)} (now ${needleLabel(e.to)}).`;
    case "dividend": return `${n(e.seat)} collected a ${COMPANIES[e.company].short} dividend: ${money(e.amount)}.`;
    case "buyShares": return `${n(e.seat)} bought ${plural(e.shares, "share")} of ${COMPANIES[e.company].short} at ${money(e.price)}.`;
    case "sellShares": return `${n(e.seat)} sold ${plural(e.shares, "share")} of ${COMPANIES[e.company].short} at ${money(e.price)}${e.forced ? " (forced)" : ""}.`;
    case "meeting": return `Board meeting: ${n(e.seat)} rolled ${e.roll} and received ${plural(e.received, "bonus share")}.`;
    case "card": return `${n(e.seat)} drew “${CARDS[e.card].title}”.`;
    case "paid": return e.amount > 0 ? `${n(e.from)} paid ${money(e.amount)} to ${cred(e.to, n)}${e.reason === "purchase" ? "" : ` (${e.reason})`}.` : null;
    case "gain": return `${n(e.seat)} ${verb(n(e.seat), "gain", "gains")} ${money(e.amount)}${e.reason === "jackpot" ? " from the Jackpot Jar" : e.reason === "charity" ? " in charity" : ""}.`;
    case "waived": return `${n(e.seat)} waved a Loophole: ${money(e.amount)} ${e.reason} cancelled.`;
    case "deedBought": return `${n(e.seat)} bought ${DEEDS[e.deed].name} for ${money(e.price)}${e.auction ? " at auction" : ""}.`;
    case "trophyBought": return `${n(e.seat)} bought the ${TROPHIES[e.trophy].name} for ${money(e.price)}${e.auction ? " at auction" : ""}.`;
    case "built": return `${n(e.seat)} built ${plural(e.stories, "story", )} on ${DEEDS[e.deed].name} (${money(e.cost)}).`.replace("storys", "stories");
    case "mortgaged": return `${n(e.seat)} mortgaged ${DEEDS[e.deed].name} for ${money(e.amount)}.`;
    case "unmortgaged": return `${n(e.seat)} lifted the mortgage on ${DEEDS[e.deed].name} (${money(e.amount)}).`;
    case "hocked": return `${n(e.seat)} hocked the ${TROPHIES[e.trophy].name}.`;
    case "redeemed": return `${n(e.seat)} redeemed the ${TROPHIES[e.trophy].name}.`;
    case "auctionStart": return `Auction: ${itemName(e.item)}, opening at ${money(e.start)}.`;
    case "bid": return `${n(e.seat)} ${verb(n(e.seat), "bid", "bids")} ${money(e.amount)}.`;
    case "auctionPass": return `${n(e.seat)} ${verb(n(e.seat), "pass", "passes")}.`;
    case "auctionEnd": return e.winner === null ? `Nobody bought the ${itemName(e.item)}.` : `${n(e.winner)} won the ${itemName(e.item)} for ${money(e.price)}.`;
    case "rolls": {
      const last = e.rolls[e.rolls.length - 1] ?? [];
      const parts = last.map((r) => `${r.seat === "bank" ? "Bank" : n(r.seat)} ${r.roll}`).join(", ");
      const w = e.winner === "bank" ? "the Bank" : n(e.winner);
      const what = e.context === "showdown" ? "Showdown" : e.context === "bank" ? "Bet with the Bank" : "High Roller";
      return `${what}: ${parts} — ${w} ${w === "You" ? "win" : "wins"}.`;
    }
    case "wagerOffer": return `${n(e.from)} ${verb(n(e.from), "challenge", "challenges")} ${e.to.map(n).join(", ")} for ${money(e.stake)}.`;
    case "wagerResponse": return `${n(e.seat)} ${e.accept ? "accepted" : "declined"}.`;
    case "choice": return `${n(e.seat)} chose to ${({ pay: "pay", penance: "do push-ups", skip: "skip a turn", perform: "sing the anthem" } as const)[e.option]}.`;
    case "dareStart": return `Dare: ${DARE_NAMES[e.dare.kind]} — ${e.dare.participants.map(n).join(" vs ")}${e.dare.mode === "duel" ? ` for ${money(e.dare.stake)}` : ""}.`;
    case "dareEnd": return e.winners.length === 0 ? `${DARE_NAMES[e.kind]}: ${e.losers.length === 1 ? `${n(e.losers[0])} failed.` : "a draw."}` : `${DARE_NAMES[e.kind]}: ${e.winners.map(n).join(" & ")} ${e.winners.length === 1 && n(e.winners[0]) !== "You" ? "wins" : "win"}!`;
    case "coinFlip": return `${n(e.seat)} flipped a coin on ${COMPANIES[e.company].short}: ${e.heads ? `heads, lost ${plural(-e.shares, "share")}` : `tails, +${plural(e.shares, "share")}`}.`;
    case "halfFortune": return `${n(e.seat)} gave half of everything to charity (${money(e.cash)} cash${e.trophies.length ? `, ${plural(e.trophies.length, "trophy")}`.replace("trophys", "trophies") : ""}${e.deeds.length ? `, ${plural(e.deeds.length, "deed")}` : ""}).`;
    case "swap": return `${n(e.a)} and ${n(e.b)} swapped lives!`;
    case "raid": return `${n(e.seat)} raided ${n(e.target)}: ${e.purchases.map((p) => `${p.shares} ${COMPANIES[p.company].short}`).join(", ")}.`;
    case "keeperUsed": return `${n(e.seat)} played ${CARDS[e.card].title}.`;
    case "bankrupt": return `${n(e.seat)} went bust and ${verb(n(e.seat), "wear", "wears")} the Bust badge.`;
    case "declare": return `${n(e.seat)} declared victory with ${money(e.worth)}!`;
    case "pill": return `${n(e.seat)} swallowed the Bitter Pill (${money(e.amount)}). ${n(e.declarer)} now at ${money(e.declarerWorth)}.`;
    case "pillPass": return `${n(e.seat)} let it slide.`;
    case "declareFailed": return `The declaration failed: ${n(e.seat)} dropped to ${money(e.worth)}.`;
    case "gameOver": return `${n(e.winner)} ${verb(n(e.winner), "win", "wins")} the game${e.reason === "stalemate" ? " (turn limit)" : ""}!`;
  }
  return null;
}

export function needleLabel(p: number) { return p === 0 ? "Start" : p > 0 ? `Up ${p}` : `Down ${-p}`; }
