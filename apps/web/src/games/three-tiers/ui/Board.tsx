import { BOARDS, CORNERS, DEEDS, PAY_DAY, TRACK_LENGTH, levelsInPlay, type Level, type PlayerView, type Space } from "@bgo/three-tiers-engine";
import type { ComponentChildren } from "preact";
import { SEAT_COLORS, deedColor, money } from "./fmt";

/**
 * The three tracks are drawn as concentric squares (level 1 outside, level 3 inside) in a 1000 x 1000
 * box. Every track is laid out clockwise with its Elevator corner at the bottom-left, so the three
 * Elevator corners sit on one diagonal "shaft".
 */
interface Geo { x: number; y: number; cell: number; n: number }
const GEO: Record<Level, Geo> = {
  1: { x: 20, y: 20, cell: 960 / 9, n: 9 },
  2: { x: 150, y: 150, cell: 700 / 9, n: 9 },
  3: { x: 283, y: 283, cell: 434 / 7, n: 7 },
};
const TINT: Record<Level, { frame: string; cell: string; corner: string; ink: string; label: string }> = {
  1: { frame: "#2e3440", cell: "#ece7da", corner: "#d8d1bd", ink: "#232a35", label: "#cfd6e4" },
  2: { frame: "#15616d", cell: "#dcefee", corner: "#bfe0df", ink: "#0f3036", label: "#bfeeee" },
  3: { frame: "#4f86b5", cell: "#eef5fc", corner: "#d3e5f6", ink: "#1c3752", label: "#10304d" },
};
export const LEVEL_TITLE: Record<Level, string> = { 1: "LEVEL 1", 2: "LEVEL 2", 3: "LEVEL 3" };

/** Cell rectangle of a track index. */
export function cellRect(level: Level, idx: number): { x: number; y: number; w: number } {
  const g = GEO[level];
  const m = g.n - 1;
  const N = TRACK_LENGTH[level];
  const p = (idx - CORNERS[level].elevator + 3 * m + N * 2) % N; // 0 = top-left, clockwise
  const side = Math.floor(p / m);
  const t = p % m;
  let col = 0, row = 0;
  if (side === 0) { col = t; row = 0; }
  else if (side === 1) { col = m; row = t; }
  else if (side === 2) { col = m - t; row = m; }
  else { col = 0; row = m - t; }
  return { x: g.x + col * g.cell, y: g.y + row * g.cell, w: g.cell };
}

const nameMax: Record<Level, number> = { 1: 12, 2: 9, 3: 7 };
const fit = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + "…");

function Glyph({ sp, w, level }: { sp: Exclude<Space, { kind: "deed" }>; w: number; level: Level }) {
  const ink = TINT[level].ink;
  const fs = w * 0.15;
  const label = (t: string, y: number, size = fs, fill = ink) => <text x={w / 2} y={y} text-anchor="middle" font-size={size} font-weight="800" fill={fill} letter-spacing=".02em">{t}</text>;
  switch (sp.kind) {
    case "payday":
      return <g>{label("PAY DAY", w * 0.3)}<circle cx={w / 2} cy={w * 0.58} r={w * 0.19} fill="#e8b100" stroke={ink} stroke-width="1.5" /><text x={w / 2} y={w * 0.66} text-anchor="middle" font-size={w * 0.24} font-weight="900" fill={ink}>$</text>{label(money(PAY_DAY[level]), w * 0.92, fs * 0.95)}</g>;
    case "elevator":
      return <g>{label("ELEVATOR", w * 0.24, fs * 0.9)}<rect x={w * 0.3} y={w * 0.32} width={w * 0.4} height={w * 0.42} rx="3" fill="#fff" stroke={ink} stroke-width="1.5" /><path d={`M${w * 0.4} ${w * 0.46} l${w * 0.1} ${-w * 0.09} l${w * 0.1} ${w * 0.09} Z M${w * 0.4} ${w * 0.6} l${w * 0.1} ${w * 0.09} l${w * 0.1} ${-w * 0.09} Z`} fill={ink} />{label("change level", w * 0.9, fs * 0.8)}</g>;
    case "rentcar":
      return <g>{label("RENT A CAR", w * 0.25, fs * 0.85)}<path d={`M${w * 0.2} ${w * 0.62} v${-w * 0.12} l${w * 0.1} ${-w * 0.14} h${w * 0.4} l${w * 0.1} ${w * 0.14} v${w * 0.12} Z`} fill="#c0392b" stroke={ink} stroke-width="1.5" /><circle cx={w * 0.32} cy={w * 0.64} r={w * 0.06} fill={ink} /><circle cx={w * 0.68} cy={w * 0.64} r={w * 0.06} fill={ink} />{label(level === 1 ? "just passing" : "to the line", w * 0.9, fs * 0.8)}</g>;
    case "lotto":
      return <g>{label("LOTTERY", w * 0.3)}<path d={`M${w / 2} ${w * 0.38} l${w * 0.06} ${w * 0.13} l${w * 0.14} ${w * 0.01} l${-w * 0.11} ${w * 0.09} l${w * 0.04} ${w * 0.14} l${-w * 0.13} ${-w * 0.08} l${-w * 0.13} ${w * 0.08} l${w * 0.04} ${-w * 0.14} l${-w * 0.11} ${-w * 0.09} l${w * 0.14} ${-w * 0.01} Z`} fill="#e8b100" stroke={ink} stroke-width="1.2" />{label("win the fund", w * 0.92, fs * 0.8)}</g>;
    case "atlantic":
    case "vegas":
      return <g>{label(sp.kind === "vegas" ? "LAS VEGAS" : "ATLANTIC", w * 0.25, fs * 0.9)}{sp.kind === "atlantic" && label("CITY", w * 0.38, fs * 0.9)}<rect x={w * 0.3} y={w * 0.42} width={w * 0.4} height={w * 0.4} rx="5" fill="#fff" stroke={ink} stroke-width="1.5" /><circle cx={w * 0.42} cy={w * 0.54} r={w * 0.04} fill={ink} /><circle cx={w * 0.58} cy={w * 0.54} r={w * 0.04} fill={ink} /><circle cx={w * 0.5} cy={w * 0.62} r={w * 0.04} fill={ink} /><circle cx={w * 0.42} cy={w * 0.7} r={w * 0.04} fill={ink} /><circle cx={w * 0.58} cy={w * 0.7} r={w * 0.04} fill={ink} /></g>;
    case "travel":
      return <g><rect x={w * 0.14} y={w * 0.2} width={w * 0.72} height={w * 0.5} rx="4" fill="#fff6d8" stroke={ink} stroke-width="1.3" /><path d={`M${w * 0.28} ${w * 0.55} l${w * 0.44} ${-w * 0.2} M${w * 0.5} ${w * 0.44} l${-w * 0.08} ${-w * 0.1} M${w * 0.55} ${w * 0.42} l${-w * 0.02} ${w * 0.14}`} stroke={ink} stroke-width="2" fill="none" />{label("TRAVEL", w * 0.9, fs * 0.9)}</g>;
    case "stock":
      return <g><rect x={w * 0.14} y={w * 0.18} width={w * 0.72} height={w * 0.5} rx="4" fill="#e3f6e8" stroke={ink} stroke-width="1.3" /><polyline points={`${w * 0.2},${w * 0.58} ${w * 0.36},${w * 0.42} ${w * 0.5},${w * 0.52} ${w * 0.8},${w * 0.27}`} fill="none" stroke="#1d8a4b" stroke-width="2.5" />{label("STOCKS", w * 0.9, fs * 0.9)}</g>;
    case "shopping":
      return <g>{label("SHOPPING", w * 0.25, fs * 0.85)}<path d={`M${w * 0.25} ${w * 0.4} h${w * 0.5} l${-w * 0.05} ${w * 0.3} h${-w * 0.4} Z`} fill="#f4a3c4" stroke={ink} stroke-width="1.4" />{label("SPREE −$100", w * 0.9, fs * 0.78)}</g>;
    default:
      return null;
  }
}

function Buildings({ b, w }: { b: number; w: number }) {
  const out: preact.JSX.Element[] = [];
  const s = w * 0.15;
  const y = w * 0.38;
  if (b === 1) out.push(<g key="g"><rect x={w * 0.42} y={y} width={s} height={s * 1.15} rx="1.5" fill="#d9381e" stroke="#fff" stroke-width="1" /><rect x={w * 0.42 + s} y={y + s * 0.25} width={s * 0.35} height={s * 0.3} fill="#d9381e" /></g>);
  if (b === 2 || b === 3) for (let i = 0; i < b - 1; i++) out.push(<rect key={i} x={w * 0.5 - (b - 1) * s * 0.6 + i * s * 1.2} y={y + s * 0.2} width={s * 1.1} height={s} rx="1.5" fill="#2f9e44" stroke="#fff" stroke-width="1" />);
  if (b === 4 || b === 5) for (let i = 0; i < b - 3; i++) out.push(<rect key={i} x={w * 0.5 - (b - 3) * s * 0.5 + i * s * 1.1} y={y - s * 0.4} width={s * 0.95} height={s * 1.7} rx="1.5" fill="#2468c9" stroke="#fff" stroke-width="1" />);
  return <g>{out}</g>;
}

function Cell({ v, level, idx, focus, landed, pickable, onSpace }: { v: PlayerView; level: Level; idx: number; focus: boolean; landed: boolean; pickable: boolean; onSpace: (l: Level, i: number) => void }) {
  const { x, y, w } = cellRect(level, idx);
  const sp = BOARDS[level][idx];
  const T = TINT[level];
  const corner = idx % (GEO[level].n - 1) === 0;
  const fs = w * 0.135;
  let body: ComponentChildren;
  let fill = corner ? T.corner : T.cell;
  if (sp.kind === "deed") {
    const D = DEEDS[sp.deed];
    const pr = v.props[sp.deed];
    const col = deedColor(sp.deed);
    const own = pr.owner !== null ? SEAT_COLORS[pr.owner] : null;
    body = (
      <g>
        <rect width={w} height={w * 0.26} fill={col} />
        {D.kind === "utility" && <text x={w / 2} y={w * 0.2} text-anchor="middle" font-size={fs} font-weight="800" fill="#fff">{D.group === "utility" ? (D.name.startsWith("Cable") ? "CABLE" : "PHONE") : ""}</text>}
        {D.kind === "transport" && <text x={w / 2} y={w * 0.2} text-anchor="middle" font-size={fs} font-weight="800" fill="#fff">{D.group.toUpperCase()}</text>}
        {D.kind === "city" && <text x={w / 2} y={w * 0.2} text-anchor="middle" font-size={fs * 0.9} font-weight="800" fill="#fff">{fit(D.city.toUpperCase(), Math.floor(w / (fs * 0.62)))}</text>}
        <text x={w / 2} y={w * 0.4} text-anchor="middle" font-size={fs} font-weight="700" fill={T.ink}>{fit(D.name.replace(/^St\. /, "St "), nameMax[level])}</text>
        {D.kind === "city" && <Buildings b={pr.b} w={w} />}
        <text x={w / 2} y={w * 0.93} text-anchor="middle" font-size={fs} fill={T.ink} font-variant-numeric="tabular-nums">{money(D.price)}</text>
        {own && <circle cx={w * 0.86} cy={w * 0.63} r={w * 0.1} fill={own} stroke="#fff" stroke-width="2" />}
        {pr.mortgaged && <g><rect width={w} height={w} fill="url(#tt-hatch)" /><text x={w / 2} y={w * 0.66} text-anchor="middle" font-size={fs * 1.1} font-weight="900" fill="#7a1d12">MORTGAGED</text></g>}
      </g>
    );
  } else {
    if (sp.kind === "travel") fill = "#fdf1cf";
    if (sp.kind === "stock") fill = "#e6f5ea";
    if (sp.kind === "shopping") fill = "#fde3ee";
    body = (
      <g>
        <Glyph sp={sp} w={w} level={level} />
        {sp.kind === "lotto" && <text x={w / 2} y={w * 0.75} text-anchor="middle" font-size={fs * 1.1} font-weight="900" fill={T.ink}>{money(v.lottery)}</text>}
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`} class={`tt-cell${landed ? " landed" : ""}${focus ? " focus" : ""}${pickable ? " pickable" : ""}`} onClick={() => onSpace(level, idx)} data-level={level} data-idx={idx}>
      <rect width={w} height={w} fill={fill} stroke={pickable ? "#f0b400" : T.frame} stroke-width={pickable ? 4 : 1.2} />
      {body}
      {sp.kind === "elevator" && <rect x="2" y="2" width={w - 4} height={w - 4} fill="none" stroke="#f0b400" stroke-width="3" stroke-dasharray="6 4" />}
      {(landed || focus) && <rect x="2" y="2" width={w - 4} height={w - 4} fill="none" stroke={focus ? "#2f7cf6" : "#ff3d00"} stroke-width="4" />}
    </g>
  );
}

export interface Pos { level: Level; idx: number }

export function Board({ v, pawns, turnSeat, landed, focus, pickCells, onSpace, children }: {
  v: PlayerView; pawns: Pos[]; turnSeat: number | null; landed: Pos | null; focus: Pos | null; pickCells: Pos[]; onSpace: (l: Level, i: number) => void; children?: ComponentChildren;
}) {
  const levels = levelsInPlay(v);
  // Tokens grouped by cell, stacked inside it.
  const groups = new Map<string, number[]>();
  v.players.forEach((p, s) => {
    if (!p.alive || !pawns[s]) return;
    const k = `${pawns[s].level}:${pawns[s].idx}`;
    groups.set(k, [...(groups.get(k) ?? []), s]);
  });
  const ELEV = levels.map((l) => cellRect(l, CORNERS[l].elevator));
  return (
    <div class="tt-board" data-testid="board">
      <svg viewBox="0 0 1000 1000" role="img" aria-label="The game board: three stacked tracks, level 1 outside, level 3 inside">
        <defs>
          <pattern id="tt-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="rgba(255,255,255,.35)" /><rect width="3" height="8" fill="rgba(60,30,20,.35)" /></pattern>
          <filter id="tt-shadow" x="-5%" y="-5%" width="110%" height="115%"><feDropShadow dx="0" dy="8" stdDeviation="9" flood-color="#000" flood-opacity=".45" /></filter>
        </defs>
        {levels.map((l) => {
          const g = GEO[l];
          const side = g.cell * g.n;
          return (
            <g key={l}>
              <rect x={g.x - 6} y={g.y - 6} width={side + 12} height={side + 12} rx="10" fill={TINT[l].frame} filter="url(#tt-shadow)" />
              <rect x={g.x + g.cell} y={g.y + g.cell} width={side - 2 * g.cell} height={side - 2 * g.cell} fill={l === 1 ? "#3a4252" : l === 2 ? "#1c7a87" : "#6aa1cc"} opacity=".18" />
              <text x={g.x + g.cell + 10} y={g.y + g.cell - 8} font-size="15" font-weight="900" letter-spacing=".18em" fill={TINT[l].label} class="tt-levelname" data-testid={`level-label-${l}`}>{LEVEL_TITLE[l]}</text>
              {Array.from({ length: TRACK_LENGTH[l] }, (_, i) => (
                <Cell key={i} v={v} level={l} idx={i} focus={!!focus && focus.level === l && focus.idx === i} landed={!!landed && landed.level === l && landed.idx === i}
                  pickable={pickCells.some((c) => c.level === l && c.idx === i)} onSpace={onSpace} />
              ))}
            </g>
          );
        })}
        {levels.length > 1 && (
          <g class="tt-shaft" pointer-events="none">
            <line x1={ELEV[0].x + ELEV[0].w / 2} y1={ELEV[0].y + ELEV[0].w / 2} x2={ELEV[ELEV.length - 1].x + ELEV[ELEV.length - 1].w / 2} y2={ELEV[ELEV.length - 1].y + ELEV[ELEV.length - 1].w / 2} stroke="#f0b400" stroke-width="3" stroke-dasharray="3 7" stroke-linecap="round" />
            {ELEV.map((e, i) => <circle key={i} cx={e.x + e.w / 2} cy={e.y + e.w / 2} r="6" fill="#f0b400" stroke="#232a35" stroke-width="2" />)}
          </g>
        )}
        {Array.from(groups.entries()).map(([k, seats]) => {
          const [lv, ix] = k.split(":").map(Number) as [Level, number];
          const { x, y, w } = cellRect(lv, ix);
          const r = w * 0.1;
          return seats.map((s, j) => {
            const col = j % 4, row = Math.floor(j / 4);
            const cx = x + w / 2 + (col - (Math.min(4, seats.length - row * 4) - 1) / 2) * r * 2.15;
            const cy = y + w * 0.74 + row * r * 2.1;
            const inLine = v.players[s].line !== null;
            return (
              <g key={s} class={`tt-pawn${s === turnSeat ? " turn" : ""}${inLine ? " inline" : ""}`} data-seat={s} data-level={lv}>
                <circle cx={cx} cy={cy} r={r * (s === turnSeat ? 1.25 : 1)} fill={SEAT_COLORS[s]} stroke="#fff" stroke-width="2.5" />
                {inLine && <circle cx={cx} cy={cy} r={r * 1.5} fill="none" stroke="#232a35" stroke-width="2" stroke-dasharray="3 3" />}
                <text x={cx} y={cy + r * 0.38} text-anchor="middle" font-size={r * 1.15} font-weight="900" fill="#fff" pointer-events="none">{s + 1}</text>
              </g>
            );
          });
        })}
      </svg>
      <div class="tt-center">{children}</div>
    </div>
  );
}
