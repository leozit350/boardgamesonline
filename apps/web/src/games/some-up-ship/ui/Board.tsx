import {
  COMPANIES, COMPANY_IDS, DEEDS, HOMES, HOME_ORDER, NEEDLE_MAX, SPACES, priceAt, lowestPrice, highestPrice,
  type HomeId, type PlayerView,
} from "@bgo/some-up-ship-engine";
import { money, needleLabel } from "./fmt";

// Geometry: a 1000-unit square, 120-unit corners, 10 spaces of 76 units per side.
const C = 120, W = 76, S = 1000;
type Side = "L" | "T" | "R" | "B";
export interface Rect { x: number; y: number; w: number; h: number; side: Side | null }

export function spaceRect(i: number): Rect {
  if (i === 0) return { x: 0, y: S - C, w: C, h: C, side: null };
  if (i < 11) return { x: 0, y: S - C - W * i, w: C, h: W, side: "L" };
  if (i === 11) return { x: 0, y: 0, w: C, h: C, side: null };
  if (i < 22) return { x: C + W * (i - 12), y: 0, w: W, h: C, side: "T" };
  if (i === 22) return { x: S - C, y: 0, w: C, h: C, side: null };
  if (i < 33) return { x: S - C, y: C + W * (i - 23), w: C, h: W, side: "R" };
  if (i === 33) return { x: S - C, y: S - C, w: C, h: C, side: null };
  return { x: S - C - W * (i - 33), y: S - C, w: W, h: C, side: "B" };
}
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Screen direction of a clockwise step from space i. */
function cwVec(i: number): [number, number] {
  if (i <= 10) return [0, -1];
  if (i <= 21) return [1, 0];
  if (i <= 32) return [0, 1];
  return [-1, 0];
}

const HOME_PAD: Record<HomeId, { x: number; y: number }> = {
  duchess: { x: 190, y: 810 }, vinnie: { x: 190, y: 190 }, bud: { x: 810, y: 190 }, thaddeus: { x: 810, y: 810 },
};

const DEED_SHORT: Record<string, string[]> = { penthouse: ["Penthouse", "Plaza"], ladder: ["Ladder", "& Sons"], blueprint: ["Blueprint", "Bros."], monolith: ["Monolith", "Holdings"] };
const CORNER_LABEL: Record<number, string[]> = { 0: ["MARKET", "MELTDOWN"], 11: ["AUDIT", "DAY"], 22: ["HIGH", "ROLLER", "LOUNGE"], 33: ["MIDDLE-", "MAN'S", "CUT"] };

function labelFor(i: number): string[] {
  const sp = SPACES[i];
  switch (sp.type) {
    case "company": return COMPANIES[sp.company!].short.split(" ");
    case "meeting": return ["Board", "Meeting"];
    case "realEstate": return DEED_SHORT[sp.deed!];
    case "trophyShop": return ["Trophy", "Shop"];
    case "hustle": return ["Hustle"];
    case "showdown": return ["Show-", "down"];
    case "openMarket": return ["Open", "Market"];
    case "jackpot": return ["Jackpot", "Jar"];
    case "payday": return ["PAYDAY"];
    default: return CORNER_LABEL[i] ?? [sp.name];
  }
}

function band(r: Rect, t = 18): { x: number; y: number; w: number; h: number } | null {
  switch (r.side) {
    case "L": return { x: r.x + r.w - t, y: r.y, w: t, h: r.h };
    case "R": return { x: r.x, y: r.y, w: t, h: r.h };
    case "T": return { x: r.x, y: r.y + r.h - t, w: r.w, h: t };
    case "B": return { x: r.x, y: r.y, w: r.w, h: t };
    default: return null;
  }
}

function Arrow({ i, r }: { i: number; r: Rect }) {
  const sp = SPACES[i];
  const dirs: number[] = sp.arrow === "both" ? [1, -1] : [sp.arrow === "cw" ? 1 : -1];
  const [vx, vy] = cwVec(i);
  // put the chevron near the outer edge
  const c = center(r);
  const out = r.side === "L" ? [-1, 0] : r.side === "R" ? [1, 0] : r.side === "T" ? [0, -1] : r.side === "B" ? [0, 1] : [0, 0];
  const ox = c.x + out[0] * (r.w / 2 - 12), oy = c.y + out[1] * (r.h / 2 - 12);
  return (
    <g class="sus-arrow">
      {dirs.map((d) => {
        const ax = vx * d, ay = vy * d;
        const tipx = ox + ax * 14, tipy = oy + ay * 14;
        const bx = ox - ax * 2, by = oy - ay * 2;
        const px = -ay * 6, py = ax * 6;
        return <path key={d} d={`M${tipx} ${tipy} L${bx + px} ${by + py} L${bx - px} ${by - py} Z`} />;
      })}
    </g>
  );
}

function SpaceCell({ i, v, pickable, onSpace, active }: { i: number; v: PlayerView; pickable: boolean; onSpace?: (i: number) => void; active: boolean }) {
  const sp = SPACES[i];
  const r = spaceRect(i);
  const b = band(r);
  const c = center(r);
  // keep the label clear of the band
  const lx = r.side === "L" ? c.x - 9 : r.side === "R" ? c.x + 9 : c.x;
  const ly = r.side === "T" ? c.y - 12 : r.side === "B" ? c.y + 12 : c.y;
  const lines = labelFor(i);
  const corner = sp.corner;
  const fs = corner ? 17 : lines.some((l) => l.length > 8) ? 11.5 : 13;
  const deed = sp.deed ? v.deeds[sp.deed] : null;
  const ownerColor = deed && deed.owner !== null ? HOMES[v.players[deed.owner].home].color : null;
  let bandFill: string | null = null;
  if (sp.company) bandFill = COMPANIES[sp.company].color;
  if (sp.type === "realEstate") bandFill = ownerColor ?? "#b9a46a";
  const sub = sp.type === "company" ? `$${sp.dividend}/sh` : sp.type === "realEstate" ? money(DEEDS[sp.deed!].price) : sp.type === "jackpot" ? money(v.jar) : sp.type === "payday" ? "$1,000" : sp.type === "meeting" ? COMPANIES[sp.company!].short : null;
  const delta = sp.delta;
  return (
    <g class={`sus-space t-${sp.type}${corner ? " corner" : ""}${pickable ? " pickable" : ""}${active ? " active" : ""}`} data-space={i}
      onClick={onSpace ? () => onSpace(i) : undefined} role={onSpace ? "button" : undefined} aria-label={onSpace ? sp.name : undefined}>
      <rect class="cell" x={r.x + 1.5} y={r.y + 1.5} width={r.w - 3} height={r.h - 3} rx={corner ? 10 : 4} />
      {b && bandFill && <rect x={b.x + 1.5} y={b.y + 1.5} width={b.w - 3} height={b.h - 3} rx="3" fill={bandFill} class={sp.type === "meeting" ? "band-meet" : "band"} />}
      {b && sp.type === "meeting" && <rect x={b.x + 1.5} y={b.y + 1.5} width={b.w - 3} height={b.h - 3} rx="3" fill="url(#sus-stripes)" />}
      {sp.type === "trophyShop" && <path class="icon" transform={`translate(${lx - 9} ${ly - (r.side === "T" || r.side === "B" ? 34 : 30)}) scale(.9)`} d="M4 2h12v4a6 6 0 0 1-12 0zM1 3h3v3a3 3 0 0 1-3-3zm15 0h3a3 3 0 0 1-3 3zM8 12h4v4h3v3H5v-3h3z" />}
      {sp.type === "hustle" && <g transform={`translate(${lx} ${ly - 30})`}><rect x="-9" y="-12" width="18" height="24" rx="3" class="icon-card" /><text class="icon-q" y="6" text-anchor="middle">?</text></g>}
      <text class="lbl" x={lx} y={ly - ((lines.length - 1) * fs * 1.05) / 2 + fs * 0.35 + (sp.type === "hustle" || sp.type === "trophyShop" ? 8 : 0)} font-size={fs} text-anchor="middle">
        {lines.map((l, k) => <tspan key={k} x={lx} dy={k === 0 ? 0 : fs * 1.05}>{l}</tspan>)}
      </text>
      {sub && <text class="sub" x={lx} y={ly + (lines.length * fs * 1.05) / 2 + 10} font-size="10.5" text-anchor="middle">{sub}</text>}
      {delta !== 0 && (
        <text class={`delta ${delta > 0 ? "up" : "down"}`} x={corner ? c.x : lx} y={corner ? r.y + r.h - 12 : (r.side === "T" ? r.y + r.h - 25 : r.side === "B" ? r.y + 32 : r.y + 13)} font-size={corner ? 14 : 10.5} text-anchor="middle">
          {delta > 0 ? "▲" : "▼"}{Math.abs(delta)}
        </text>
      )}
      {!corner && <Arrow i={i} r={r} />}
      {deed && deed.owner !== null && <Building r={r} stories={deed.stories} mortgaged={deed.mortgaged} color={ownerColor!} />}
    </g>
  );
}

function Building({ r, stories, mortgaged, color }: { r: Rect; stories: number; mortgaged: boolean; color: string }) {
  const n = Math.min(stories, 8);
  const bx = r.side === "L" ? r.x + 8 : r.side === "R" ? r.x + r.w - 22 : r.x + 6;
  const by = r.side === "T" ? r.y + r.h - 26 : r.side === "B" ? r.y + r.h - 8 : r.y + r.h - 6;
  return (
    <g class={`bldg${mortgaged ? " mort" : ""}`}>
      <rect x={bx} y={by - 6} width="14" height="6" fill={color} stroke="#0b1328" stroke-width="1" />
      {Array.from({ length: n }, (_, k) => <rect key={k} x={bx + 1} y={by - 12 - k * 6} width="12" height="5.5" fill="#fbe7a1" stroke="#7a5c12" stroke-width=".8" />)}
      {mortgaged && <text x={bx + 7} y={by - 9 - n * 6} font-size="10" text-anchor="middle" class="mort-m">M</text>}
    </g>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
export function Die({ value, x, y, size = 48, rolling }: { value: number; x: number; y: number; size?: number; rolling?: boolean }) {
  const h = size / 2, p = size * 0.26;
  return (
    <g class={`sus-die${rolling ? " rolling" : ""}`} transform={`translate(${x} ${y})`}>
      <g class="die-inner">
        <rect x={-h} y={-h} width={size} height={size} rx={size * 0.2} class="die-face" />
        {(PIPS[value] ?? []).map(([dx, dy], k) => <circle key={k} cx={dx * p} cy={dy * p} r={size * 0.09} class="pip" />)}
      </g>
    </g>
  );
}

// Market strip in the centre.
const TX0 = 252, TX1 = 828, TY0 = 282, ROW = 54;
const COL = (TX1 - TX0) / (2 * NEEDLE_MAX + 1);
const colX = (p: number) => TX0 + (p + NEEDLE_MAX + 0.5) * COL;

function Ticker({ needle }: { needle: number }) {
  const nx = colX(needle);
  return (
    <g class="sus-ticker">
      <rect x="140" y={TY0 - 34} width="720" height={ROW * 6 + 50} rx="16" class="ticker-bg" />
      <text x="500" y={TY0 - 14} class="ticker-title" font-size="14" text-anchor="middle">THE MARKET</text>
      <text x={TX0} y={TY0 - 14} class="ticker-end" font-size="11">◀ DOWN 19</text>
      <text x={TX1} y={TY0 - 14} class="ticker-end" font-size="11" text-anchor="end">UP 19 ▶</text>
      {COMPANY_IDS.map((c, k) => {
        const y = TY0 + k * ROW;
        const co = COMPANIES[c];
        const price = priceAt(c, needle);
        const lo = lowestPrice(c), hi = highestPrice(c);
        const rising = co.slope > 0;
        return (
          <g key={c} class="ticker-row">
            <rect x="150" y={y + 4} width="96" height={ROW - 10} rx="8" fill={co.color} class="co-chip" />
            <text x="198" y={y + ROW / 2 + 1} font-size="14" text-anchor="middle" class="co-name">{co.short}</text>
            <rect x={TX0} y={y + 10} width={TX1 - TX0} height={ROW - 22} rx="6" class="strip" />
            <rect x={TX0} y={y + 10} width={TX1 - TX0} height={ROW - 22} rx="6" fill={`url(#sus-grad-${rising ? "up" : "down"})`} opacity=".55" />
            {Array.from({ length: 2 * NEEDLE_MAX + 2 }, (_, j) => <line key={j} x1={TX0 + j * COL} x2={TX0 + j * COL} y1={y + 12} y2={y + ROW - 14} class={j === NEEDLE_MAX || j === NEEDLE_MAX + 1 ? "tick mid" : "tick"} />)}
            <text x={TX0 + 4} y={y + ROW - 2} font-size="9.5" class="ticker-lohi">${rising ? lo : hi}</text>
            <text x={TX1 - 4} y={y + ROW - 2} font-size="9.5" class="ticker-lohi" text-anchor="end">${rising ? hi : lo}</text>
            <g class="price-tag" style={{ transform: `translate(${nx}px, ${y + ROW / 2 - 6}px)` }}>
              <rect x="-27" y="-13" width="54" height="26" rx="13" fill={co.color} stroke="#fbe7a1" stroke-width="2" />
              <text y="5" font-size="15" text-anchor="middle" class="price">${price}</text>
            </g>
          </g>
        );
      })}
      <g class="needle" style={{ transform: `translate(${nx}px, 0px)` }}>
        <line x1="0" x2="0" y1={TY0 - 4} y2={TY0 + ROW * 6} />
        <path d={`M-9 ${TY0 - 30} h18 l-9 14 z`} class="needle-knob" />
      </g>
      <text x="500" y={TY0 + ROW * 6 + 12} font-size="13" text-anchor="middle" class="needle-label">Needle: {needleLabel(needle)}</text>
    </g>
  );
}

export interface BoardProps {
  v: PlayerView;
  pawns: (number | null)[];
  needle: number;
  dice: { vals: [number, number]; rolling: boolean } | null;
  turnSeat: number | null;
  names: string[];
  /** When set, spaces are pickable (Jetpack Rental). */
  pick?: ((i: number) => void) | null;
  onSpace?: (i: number) => void;
  focus?: number | null;
}

/** One or two letters per player, unique at the table. */
function initials(raw: string[]): string[] {
  const names = raw.map((n) => n.replace(/^bot\s+/i, "").trim() || n);
  const one = names.map((n) => (n.trim()[0] ?? "?").toUpperCase());
  return names.map((n, i) => (one.filter((x) => x === one[i]).length > 1 ? (n.trim()[0] ?? "?").toUpperCase() + (n.trim()[1] ?? "").toLowerCase() : one[i]));
}

export function Board({ v, pawns, needle, dice, turnSeat, names, pick, onSpace, focus }: BoardProps) {
  const ini = initials(names);
  const counts = new Map<string, number>();
  const pawnEls = v.players.map((p, seat) => {
    const pos = pawns[seat];
    const key = pos === null ? `h${p.home}` : `s${pos}`;
    const k = counts.get(key) ?? 0;
    counts.set(key, k + 1);
    const base = pos === null ? HOME_PAD[p.home] : center(spaceRect(pos));
    const spread = pos === null ? 22 : SPACES[pos].corner ? 24 : 15;
    const off = [[-1, -1], [1, 1], [1, -1], [-1, 1]][k % 4];
    const x = base.x + off[0] * spread, y = base.y + off[1] * spread;
    const col = HOMES[p.home].color;
    return (
      <g key={seat} class={`sus-pawn${seat === turnSeat ? " turn" : ""}${p.bust ? " bust" : ""}`} style={{ transform: `translate(${x}px, ${y}px)` }} data-pawn={seat}>
        <ellipse cx="0" cy="13" rx="14" ry="5" class="pawn-shadow" />
        <circle r="16" fill={col} class="pawn-body" />
        <circle r="16" class="pawn-gloss" />
        <text y="5.5" font-size={ini[seat]?.length > 1 ? 13 : 15} text-anchor="middle" class="pawn-ltr">{ini[seat] ?? "?"}</text>
      </g>
    );
  });
  return (
    <svg class="sus-board" viewBox="0 0 1000 1000" role="img" aria-label="Game board">
      <defs>
        <pattern id="sus-stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="rgba(255,255,255,.45)" /></pattern>
        <linearGradient id="sus-grad-up" x1="0" x2="1"><stop offset="0" stop-color="#0b1328" /><stop offset="1" stop-color="#fbe7a1" /></linearGradient>
        <linearGradient id="sus-grad-down" x1="0" x2="1"><stop offset="0" stop-color="#fbe7a1" /><stop offset="1" stop-color="#0b1328" /></linearGradient>
        <radialGradient id="sus-felt" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#22367a" /><stop offset="1" stop-color="#0c1530" /></radialGradient>
        <linearGradient id="sus-goldg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbe7a1" /><stop offset=".5" stop-color="#e8c15a" /><stop offset="1" stop-color="#a8801f" /></linearGradient>
      </defs>
      <rect x="0" y="0" width="1000" height="1000" rx="18" class="board-bg" />
      <rect x={C} y={C} width={S - 2 * C} height={S - 2 * C} fill="url(#sus-felt)" />
      <rect x={C + 6} y={C + 6} width={S - 2 * C - 12} height={S - 2 * C - 12} fill="none" stroke="url(#sus-goldg)" stroke-width="2" opacity=".6" />
      <text x="500" y="186" font-size="44" text-anchor="middle" class="board-title">Some Up Ship</text>
      <text x="500" y="212" font-size="13" text-anchor="middle" class="board-sub">FIRST TO {money(v.target)} MAY DECLARE VICTORY</text>
      {HOME_ORDER.slice(0, 4).map((h) => {
        const pad = HOME_PAD[h];
        const owner = v.players.findIndex((p) => p.home === h);
        const entry = spaceRect(HOMES[h].entry);
        const ec = center(entry);
        return (
          <g key={h} class={`home-pad${owner < 0 ? " unused" : ""}`}>
            <line x1={pad.x} y1={pad.y} x2={ec.x} y2={ec.y} class="home-link" stroke={HOMES[h].color} />
            <rect x={pad.x - 52} y={pad.y - 52} width="104" height="104" rx="20" fill={HOMES[h].color} class="home-rect" />
            <text x={pad.x} y={pad.y + (pad.y < 500 ? -34 : 46)} font-size="11" text-anchor="middle" class="home-name">{HOMES[h].name.split(" ").slice(-1)[0] === "IV" ? "Goldworthy IV" : HOMES[h].name.split(" ").slice(-1)[0]}</text>
          </g>
        );
      })}
      <Ticker needle={needle} />
      <g class="center-info">
        <g transform="translate(330 690)" class="jar">
          <path d="M-26 -22 h52 v8 q14 10 10 40 q-4 26 -36 26 q-32 0 -36 -26 q-4 -30 10 -40z" class="jar-body" />
          <text y="12" font-size="13" text-anchor="middle" class="jar-amt">{short3(v.jar)}</text>
          <text y="70" font-size="12" text-anchor="middle" class="ci-label">JACKPOT JAR</text>
        </g>
        <g transform="translate(670 690)" class="deck">
          <rect x="-24" y="-30" width="48" height="66" rx="6" class="deck-card back2" />
          <rect x="-28" y="-34" width="48" height="66" rx="6" class="deck-card" />
          <text x="-4" y="5" font-size="22" text-anchor="middle" class="deck-q">?</text>
          <text y="70" font-size="12" text-anchor="middle" class="ci-label">HUSTLE · {v.deckCount}</text>
        </g>
        {dice && <g class="dice"><Die value={dice.vals[0]} x={470} y={690} rolling={dice.rolling} /><Die value={dice.vals[1]} x={530} y={700} rolling={dice.rolling} /></g>}
      </g>
      {SPACES.map((sp) => <SpaceCell key={sp.index} i={sp.index} v={v} pickable={!!pick} active={focus === sp.index} onSpace={pick ?? onSpace} />)}
      {pawnEls}
    </svg>
  );
}

function short3(n: number) { return n >= 10000 ? `$${(n / 1000).toFixed(1)}k` : money(n); }
