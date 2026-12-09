import { CAREERS, CARS, HOUSES, SECTIONS, SPACES, type AssetId, type GameEvent, type Reason, type SeatInfo, type SpaceDef, type SpaceKind } from "@bgo/life-lanes-engine";

/** $1,234,567 (negative: −$1,234). */
export function money(n: number): string {
  const s = Math.abs(Math.round(n)).toLocaleString("en-US");
  return `${n < 0 ? "−" : ""}$${s}`;
}
/** $350k, $1.2M. */
export function short(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? "−" : "";
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(a % 1_000_000 === 0 ? 0 : a % 100_000 === 0 ? 1 : 2)}M`;
  if (a >= 1_000) return `${sign}$${+(a / 1000).toFixed(a % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}$${a}`;
}
export const pts = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")}`;

/** Seat colours. */
export const SEAT_COLORS = ["#7b4dff", "#00a3a3", "#ff7a1a", "#33475b"];
/** Section colours (Earn, Learn, Live, Love). */
export const SECTION_COLORS = ["#f0a632", "#4c7bd9", "#3aa974", "#e0628b"];
export const SECTION_NAMES = SECTIONS.map((s) => s.name);

export const assetName = (id: AssetId) => (HOUSES.find((h) => h.id === id) ?? CARS.find((c) => c.id === id))!.name;
export const careerName = (id: number) => CAREERS[id]?.name ?? "?";
export const jobTitle = (career: number, step: number) => CAREERS[career]?.steps[step]?.title ?? "?";

/** Short label drawn on a board space. */
export const SPACE_GLYPH: Record<SpaceKind, string> = {
  start: "GO", blank: "", promo1: "+1", promo2: "+2", venture: "$?", pay: "PAY", degree: "DEG", newCareer: "JOB", phd: "PhD",
  travel: "TRIP", lifePoints: "+L", auction: "BID", marriage: "WED", tryBaby: "BABY?", babyBoy: "BOY", babyGirl: "GIRL", twins: "TWINS",
  house: "HOME", car: "CAR", lottery: "LOTTO",
};
export const SPACE_NAME: Record<SpaceKind, string> = {
  start: "START", blank: "LIFE card", promo1: "+1 Promotion", promo2: "+2 Promotions", venture: "Business Venture", pay: "Pay", degree: "Earn a Degree",
  newCareer: "May Choose a New Career", phd: "Earn a Ph.D", travel: "Pay Travel Expenses", lifePoints: "+LIFE Points", auction: "Auction",
  marriage: "Get Married", tryBaby: "Try for a Baby", babyBoy: "Baby Boy", babyGirl: "Baby Girl", twins: "Twins", house: "House", car: "Car", lottery: "Lottery",
};
export function spaceName(sp: SpaceDef): string {
  const base = SPACE_NAME[sp.kind];
  if (sp.kind === "pay" && sp.amount) return `${sp.label ?? "Pay"}: pay ${money(sp.amount)}`;
  if (sp.kind === "lifePoints" && sp.amount) return `${sp.label ?? "LIFE"}: +${pts(sp.amount)} LIFE`;
  if (sp.lane === "ring" && sp.kind === "blank") return `LIFE card (on the way to ${SECTION_NAMES[sp.section]})`;
  if (sp.kind === "start") return `${SECTION_NAMES[sp.section]} START`;
  return base;
}
export const colorWord = (sp: SpaceDef) => (sp.color === "red" ? "red: stop here" : sp.color === "pink" ? "pink: counts when you pass it" : sp.color === "start" ? "a START space" : "counts when you land");

export interface Names {
  /** "You" for the viewer, else the seat's name. */
  who: (seat: number) => string;
  /** Verb agreeing with who(seat): v(s, "spin", "spins"). */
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

const REASON: Partial<Record<Reason, string>> = {
  travel: "travel expenses", pay: "tuition", degree: "a degree", phd: "a Ph.D", wedding: "the wedding", anniversary: "an anniversary",
  baby: "a baby gift", lifeSpace: "a +LIFE space", card: "a LIFE card", buy: "a purchase", sell: "a sale", lottery: "the lottery",
  venture: "a business venture", auction: "an auction",
};

/** One log line per event (null = not worth a line). */
export function eventText(e: GameEvent, n: Names): string | null {
  switch (e.type) {
    case "gameStart": return `A new life begins: ${e.years} years. ${n.who(e.first)} ${n.v(e.first, "go", "goes")} first.`;
    case "setup": return `${n.who(e.seat)} ${n.v(e.seat, "start", "starts")} as ${jobTitle(e.career, 0)} (${careerName(e.career)}) on the ${SECTION_NAMES[e.start]} START`;
    case "turnStart": return `Year ${e.year}: ${n.pos(e.seat)} turn`;
    case "pad": {
      const bits = [`salary ${money(e.salary)}`];
      if (e.bonus) bits.push(`first-turn bonus ${money(e.bonus)}`);
      if (e.interest) bits.push(`interest −${money(e.interest)}`);
      if (e.life) bits.push(`+${pts(e.life)} LIFE`);
      return `Pad: ${bits.join(", ")}`;
    }
    case "spin": return `${n.who(e.seat)} spun ${e.value}${e.bonus ? ` +${e.bonus} car = ${e.total}` : ""}`;
    case "move": return null;
    case "jump": return `${n.who(e.seat)} jumped to the ${SECTION_NAMES[SPACES[e.to].section]} START`;
    case "space": {
      const sp = SPACES[e.space];
      return `${n.who(e.seat)} ${e.passing ? n.v(e.seat, "pass", "passes") : n.v(e.seat, "land", "lands")} on ${spaceName(sp)}`;
    }
    case "cash": return e.why === "card" || e.why === "final" ? `${n.who(e.seat)} ${e.amount >= 0 ? "+" : "−"}${money(Math.abs(e.amount))}` : `${n.who(e.seat)} ${e.amount >= 0 ? n.v(e.seat, "get", "gets") : n.v(e.seat, "pay", "pays")} ${money(Math.abs(e.amount))}${REASON[e.why] ? ` (${REASON[e.why]})` : ""}`;
    case "life": return `${n.who(e.seat)} ${e.amount >= 0 ? "+" : ""}${pts(e.amount)} LIFE${REASON[e.why] && e.why !== "card" ? ` (${REASON[e.why]})` : ""}`;
    case "transfer": return `${n.who(e.from)} ${n.v(e.from, "pay", "pays")} ${n.who(e.to)} ${money(e.amount)}${REASON[e.why] ? ` (${REASON[e.why]})` : ""}`;
    case "chance": return `CHANCE${e.retry ? " retry" : ""}: ${e.value} ${e.ok ? "(success)" : "(no luck)"}`;
    case "promotion": return `${n.who(e.seat)} ${n.v(e.seat, "are", "is")} promoted to step ${e.to + 1}`;
    case "noPromotion": return e.why === "top" ? `${n.who(e.seat)} ${n.v(e.seat, "are", "is")} already at the top` : e.why === "chance" ? "No promotion this time" : `No promotion: that step needs a ${e.why === "phd" ? "Ph.D" : "degree"}`;
    case "degree": return `${n.who(e.seat)} ${n.v(e.seat, "earn", "earns")} a ${e.phd ? "Ph.D" : "degree"}`;
    case "career": return `${n.who(e.seat)} ${n.v(e.seat, "switch", "switches")} to ${careerName(e.to)} as ${jobTitle(e.to, e.step)}${e.restart ? " (starting over)" : ""}`;
    case "demotion": return `${n.who(e.seat)} ${n.v(e.seat, "drop", "drops")} back to step ${e.to + 1}`;
    case "sent": return e.why === "start" ? `${n.who(e.seat)} ${n.v(e.seat, "go", "goes")} to the ${SECTION_NAMES[SPACES[e.to].section]} START` : `${n.who(e.seat)} ${n.v(e.seat, "join", "joins")} in on ${spaceName(SPACES[e.to])}`;
    case "target": return `${n.who(e.seat)} ${n.v(e.seat, "choose", "chooses")} ${e.target === e.seat ? "themselves" : n.who(e.target) === "You" ? "you" : n.who(e.target)}`;
    case "married": return e.anniversary ? `Happy anniversary, ${n.who(e.seat)}!` : `${n.who(e.seat)} got married!`;
    case "babies": return `${n.who(e.seat)}: ${e.count === 2 ? "twins!" : e.kind === "boy" ? "a baby boy!" : e.kind === "girl" ? "a baby girl!" : "a new baby!"}`;
    case "noBaby": return e.why === "chance" ? "No baby this time" : e.why === "yearCap" ? "Two babies this year already" : "Nine children is the limit";
    case "card": return `LIFE card (${SECTION_NAMES[e.section]}): ${e.text}`;
    case "invest": return `${n.who(e.seat)} ${n.v(e.seat, "stake", "stakes")} ${money(e.amount)} on ${e.what === "venture" ? "a business venture" : "an auction"} and ${e.won ? n.v(e.seat, "double", "doubles") : n.v(e.seat, "lose", "loses")} it`;
    case "asset": return `${n.who(e.seat)} ${e.bought ? "bought" : "sold"} the ${assetName(e.item)} for ${money(e.price)}`;
    case "declined": return e.kind === "career" ? `${n.who(e.seat)} ${n.v(e.seat, "keep", "keeps")} the same career` : `${n.who(e.seat)} ${n.v(e.seat, "pass", "passes")} and ${n.v(e.seat, "draw", "draws")} a LIFE card`;
    case "lotteryStart": return `Lottery! The pot is ${money(e.pot)}`;
    case "lotteryPick": return `${n.who(e.seat)} ${n.v(e.seat, "pick", "picks")} ${e.numbers.join(", ")}`;
    case "lotterySpin": return `Lottery spin: ${e.value}${e.winner === null ? "" : ` (${n.pos(e.winner)} number)`}`;
    case "lotteryWin": return `${n.who(e.seat)} ${n.v(e.seat, "win", "wins")} the lottery: ${money(e.pot)}!`;
    case "potGrows": return `Nobody won the lottery this year: the pot grows to ${money(e.pot)}`;
    case "yearEnd": return null;
    case "gameOver": {
      const w = e.winners.map((s) => n.who(s)).join(" and ");
      return `Game over. Money converts at $${e.rate} per LIFE point. ${w} ${e.winners.length > 1 ? "win" : n.v(e.winners[0], "win", "wins")} with ${pts(Math.max(...e.scores))} LIFE`;
    }
  }
}
