import { BOARD_H, BOARD_W, SECTIONS, SPACES, SPACE_R, START_SPACES, type SpaceDef } from "@bgo/life-lanes-engine";
import { SEAT_COLORS, SECTION_COLORS, SPACE_GLYPH, spaceName } from "./fmt";

/** Pawn offsets inside a space, one per seat. */
const OFF = [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]];
const R = SPACE_R;
/** Each section's quadrant (top-left corner), from where its START sits on the ring. */
const QUAD = SECTIONS.map((_, s) => {
  const st = SPACES[START_SPACES[s]];
  return [st.x < BOARD_W / 2 ? 0 : BOARD_W / 2, st.y < BOARD_H / 2 ? 0 : BOARD_H / 2];
});
/** Every track link, drawn under the spaces. */
const LINKS = SPACES.flatMap((s) => s.next.map((n) => [s, SPACES[n]] as const));

function cellStyle(sp: SpaceDef): { fill: string; stroke: string; ink: string } {
  const sec = SECTION_COLORS[sp.section];
  if (sp.color === "start") return { fill: sec, stroke: "#2c2838", ink: "#fff" };
  if (sp.color === "red") return { fill: "#de4a4a", stroke: "#9e2a2a", ink: "#fff" };
  if (sp.color === "pink") return { fill: "#ffd0e0", stroke: "#d86f97", ink: "#7a2346" };
  return { fill: "#fffdf8", stroke: sec, ink: "#3a3542" };
}

/** Small original emblems in each section's corner. */
function Emblem({ section, cx, cy }: { section: number; cx: number; cy: number }) {
  const c = SECTION_COLORS[section];
  const g = { stroke: c, "stroke-width": 0.7, fill: "none", "stroke-linecap": "round", "stroke-linejoin": "round" } as const;
  const k = 1.6;
  switch (section) {
    case 0: return <g {...g}><path d={`M${cx - 0.8 * k} ${cy + 0.5 * k} L${cx - 0.25 * k} ${cy - 0.1 * k} L${cx + 0.15 * k} ${cy + 0.25 * k} L${cx + 0.8 * k} ${cy - 0.5 * k}`} /><path d={`M${cx + 0.4 * k} ${cy - 0.5 * k} H${cx + 0.8 * k} V${cy - 0.1 * k}`} /></g>;
    case 1: return <g {...g}><path d={`M${cx - 0.85 * k} ${cy - 0.15 * k} L${cx} ${cy - 0.55 * k} L${cx + 0.85 * k} ${cy - 0.15 * k} L${cx} ${cy + 0.25 * k} Z`} /><path d={`M${cx - 0.45 * k} ${cy + 0.05 * k} V${cy + 0.45 * k} Q${cx} ${cy + 0.7 * k} ${cx + 0.45 * k} ${cy + 0.45 * k} V${cy + 0.05 * k}`} /></g>;
    case 2: return <g {...g}><path d={`M${cx - 0.9 * k} ${cy + 0.5 * k} L${cx - 0.3 * k} ${cy - 0.35 * k} L${cx + 0.05 * k} ${cy + 0.1 * k} L${cx + 0.35 * k} ${cy - 0.2 * k} L${cx + 0.9 * k} ${cy + 0.5 * k} Z`} /><circle cx={cx + 0.55 * k} cy={cy - 0.55 * k} r={0.18 * k} /></g>;
    default: return <g {...g}><path d={`M${cx} ${cy + 0.55 * k} C${cx - k} ${cy - 0.1 * k} ${cx - 0.45 * k} ${cy - 0.85 * k} ${cx} ${cy - 0.3 * k} C${cx + 0.45 * k} ${cy - 0.85 * k} ${cx + k} ${cy - 0.1 * k} ${cx} ${cy + 0.55 * k} Z`} /></g>;
  }
}

export interface BoardProps {
  /** Position of every seat's pawn (null = not on the board yet). */
  pawns: (number | null)[];
  turnSeat: number | null;
  /** Spaces the viewer may click now (route options, START spaces to jump to). */
  options: number[];
  onPick?: (space: number) => void;
  landed: number | null;
  focus: number | null;
  onSpace: (space: number) => void;
}

export function Board({ pawns, turnSeat, options, onPick, landed, focus, onSpace }: BoardProps) {
  return (
    <svg class="ll-board" viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} role="img" aria-label="The board: four sections around a ring of START spaces" data-testid="board">
      {SECTIONS.map((s, i) => {
        const [qx, qy] = QUAD[i];
        const left = qx === 0, top = qy === 0;
        // Names and emblems sit in the outer corners, which the tracks leave free.
        const tx = left ? 2.4 : BOARD_W - 2.4, ty = top ? 4.4 : BOARD_H - 2.4;
        return (
          <g key={s.key} class="ll-sec">
            <rect x={qx + 0.6} y={qy + 0.6} width={BOARD_W / 2 - 1.2} height={BOARD_H / 2 - 1.2} rx={4} fill={SECTION_COLORS[i]} opacity={0.13} />
            <text x={tx} y={ty} class="ll-sec-name" text-anchor={left ? "start" : "end"} fill={SECTION_COLORS[i]}>{s.name}</text>
            <Emblem section={i} cx={left ? 4 : BOARD_W - 4} cy={top ? 8.2 : BOARD_H - 7.4} />
          </g>
        );
      })}
      <circle cx={BOARD_W / 2} cy={BOARD_H / 2} r={7.5} class="ll-hub" />
      <text x={BOARD_W / 2} y={BOARD_H / 2 + 0.9} class="ll-hub-text">LIFE LANES</text>
      <g class="ll-track">
        {LINKS.map(([a, b]) => <line key={`${a.id}-${b.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} class={a.next.length > 1 && b.id === a.next[1] ? "fork" : ""} />)}
      </g>
      {SPACES.map((sp) => {
        const c = cellStyle(sp);
        const glyph = sp.kind === "start" ? "START" : SPACE_GLYPH[sp.kind];
        const opt = options.includes(sp.id);
        const cls = `ll-cell${opt ? " opt" : ""}${landed === sp.id ? " landed" : ""}${focus === sp.id ? " focus" : ""}`;
        return (
          <g key={sp.id} class={cls} data-space={sp.id} onClick={() => (opt && onPick ? onPick(sp.id) : onSpace(sp.id))}>
            <title>{spaceName(sp)}</title>
            {sp.color === "red"
              ? <polygon points={Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + (i * Math.PI) / 4; return `${sp.x + R * 1.08 * Math.cos(a)},${sp.y + R * 1.08 * Math.sin(a)}`; }).join(" ")} fill={c.fill} stroke={c.stroke} stroke-width={0.25} />
              : <circle cx={sp.x} cy={sp.y} r={sp.kind === "start" ? R * 1.15 : R} fill={c.fill} stroke={c.stroke} stroke-width={0.25} />}
            {glyph && <text x={sp.x} y={sp.y + (sp.amount ? -0.1 : 0.45)} class={`ll-glyph${glyph.length > 4 ? " long" : ""}${glyph === "♥" ? " heart" : ""}`} fill={c.ink}>{glyph}</text>}
            {sp.amount !== undefined && <text x={sp.x} y={sp.y + 1.15} class="ll-glyph amt" fill={c.ink}>{sp.kind === "pay" ? `$${sp.amount / 1000}k` : `+${sp.amount / 1000}k`}</text>}
          </g>
        );
      })}
      {pawns.map((pos, seat) => {
        if (pos === null) return null;
        const sp = SPACES[pos];
        const [dx, dy] = OFF[seat];
        return (
          <g key={seat} class={`ll-pawn${turnSeat === seat ? " active" : ""}`} style={{ transform: `translate(${sp.x + dx}px, ${sp.y + dy}px)` }} data-pawn={seat}>
            <circle r={1.15} fill={SEAT_COLORS[seat]} stroke="#fff" stroke-width={0.35} />
            <circle r={0.4} fill="#fff" opacity={0.85} />
          </g>
        );
      })}
    </svg>
  );
}
