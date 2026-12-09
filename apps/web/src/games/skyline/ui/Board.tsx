import { DISTRICTS, GROUPS, GROUP_DISTRICTS, SPACES, type DistrictState, type PieceKind, type PlayerView } from "@bgo/skyline-engine";
import type { ComponentChildren } from "preact";
import { PIECE_NAME, SEAT_COLORS, money, spaceName } from "./fmt";

/** Grid cell (1-based row, col) of a track space on the 11 x 11 ring. Start is the top-left corner; play runs clockwise. */
export function cellOf(i: number): [number, number] {
  if (i <= 10) return [1, 1 + i];
  if (i <= 20) return [1 + (i - 10), 11];
  if (i <= 30) return [11, 11 - (i - 20)];
  return [11 - (i - 30), 1];
}

const short = (name: string) => name.split(" ")[0];

export function PieceIcon({ piece, size = 12 }: { piece: PieceKind; size?: number }) {
  const hazard = piece === "dump" || piece === "power" || piece === "sewage" || piece === "prison";
  const glyph: Record<PieceKind, string> = { dump: "D", power: "P", sewage: "S", prison: "J", school: "S", park: "P", waterTower: "W", windFarm: "F" };
  return (
    <svg class={`sk-piece ${hazard ? "haz" : "bon"}`} width={size} height={size} viewBox="0 0 12 12" role="img" aria-label={PIECE_NAME[piece]}>
      {hazard ? <path d="M6 .8 L11.4 11 H.6 Z" fill="#e5484d" /> : <circle cx="6" cy="6" r="5.4" fill="#1f9d55" />}
      <text x="6" y={hazard ? 10 : 8.6} text-anchor="middle" font-size="6.4" font-weight="700" fill="#fff" font-family="system-ui, sans-serif">{glyph[piece]}</text>
    </svg>
  );
}

/** A small original drawing of one district plot: blocks stacked as a building, plus its extras. */
export function Plot({ d, ds, owner }: { d: number; ds: DistrictState; owner: number | null }) {
  const color = GROUPS[DISTRICTS[d].group].color;
  const rects: preact.JSX.Element[] = [];
  const n = ds.res + ds.ind;
  for (let i = 0; i < n; i++) {
    const res = i < ds.res;
    rects.push(<rect key={i} x="8" y={36 - (i + 1) * 3.6} width="14" height="3.1" rx=".6" fill={res ? (ds.hazard ? "#6b7380" : "#d5dbe4") : "#7cc3ff"} opacity={res && ds.hazard ? 0.45 : 1} />);
  }
  return (
    <svg class="sk-plot-svg" viewBox="0 0 40 44" aria-hidden="true">
      <rect x="1" y="36" width="38" height="7" rx="1.5" fill={color} />
      {ds.railroad && <path d="M3 41 H37 M6 39.5 V42.5 M12 39.5 V42.5 M18 39.5 V42.5 M24 39.5 V42.5 M30 39.5 V42.5 M36 39.5 V42.5" stroke="#1b2333" stroke-width=".9" />}
      {rects}
      {ds.skyscraper && <><rect x="24" y="6" width="7" height="30" fill="#24324a" /><g fill="#ffd27a">{[10, 15, 20, 25, 30].map((y) => <rect key={y} x="26" y={y} width="3" height="2" />)}</g></>}
      {ds.tower && <><rect x="31" y="2" width="6" height="34" fill="#c99a2e" /><path d="M34 -3 L37 2 H31 Z" fill="#c99a2e" /></>}
      {ds.stadium && <ellipse cx="31" cy="32" rx="7" ry="3.4" fill="#f4f6f9" stroke="#24324a" stroke-width="1" />}
      {owner !== null && <path d="M2 4 V18 M2 4 H9 L7.5 7 L9 10 H2" stroke={SEAT_COLORS[owner]} fill={SEAT_COLORS[owner]} stroke-width="1.2" />}
      {ds.mortgaged > 0 && <rect x="1" y="1" width="38" height="42" fill="url(#sk-hatch)" />}
    </svg>
  );
}

function SpaceGlyph({ i }: { i: number }) {
  const sp = SPACES[i];
  switch (sp.kind) {
    case "start": return <span class="sk-sg">START<small>wage →</small></span>;
    case "lucky": return <span class="sk-sg sk-luck">★<small>Lucky</small></span>;
    case "tax": return <span class="sk-sg">TAX<small>{money(sp.amount)}</small></span>;
    case "auction": return <span class="sk-sg">BID<small>Auction</small></span>;
    case "planning": return <span class="sk-sg sk-plan"><span><PieceIcon piece={sp.hazard} size={11} /><PieceIcon piece={sp.bonus} size={11} /></span><small>Permit</small></span>;
    case "lockup": return <span class="sk-sg sk-lock">▦<small>Lockup</small></span>;
    case "rest": return <span class="sk-sg">REST<small>pass</small></span>;
    case "toLockup": return <span class="sk-sg sk-lock">→▦<small>Lockup</small></span>;
    default: return null;
  }
}

export function Board({ v, pawns, turnSeat, landed, focus, onDistrict, onSpace, children }: {
  v: PlayerView; pawns: number[]; turnSeat: number | null; landed: number | null; focus: number | null;
  onDistrict: (d: number) => void; onSpace: (i: number) => void; children?: ComponentChildren;
}) {
  return (
    <div class="sk-board" data-testid="board">
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs><pattern id="sk-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2" height="4" fill="rgba(20,30,50,.35)" /></pattern></defs>
      </svg>
      {SPACES.map((sp, i) => {
        const [r, c] = cellOf(i);
        const here = pawns.map((p, s) => (p === i && v.players[s]?.alive ? s : -1)).filter((s) => s >= 0);
        const corner = i % 10 === 0;
        const side = i < 10 ? "top" : i < 20 ? "right" : i < 30 ? "bottom" : "left";
        let inner: ComponentChildren;
        let cls = "";
        if (sp.kind === "district") {
          const ds = v.districts[sp.district];
          const D = DISTRICTS[sp.district];
          cls = ds.owner !== null ? " owned" : "";
          inner = (
            <>
              <span class="sk-band" style={{ background: GROUPS[D.group].color }} />
              <span class="sk-tname">{short(D.name)}</span>
              <span class="sk-tinfo">
                {ds.owner === null ? <span class="sk-price">{money(D.price)}</span> : <span class="sk-own" style={{ background: SEAT_COLORS[ds.owner] }} />}
                {ds.res + ds.ind > 0 && <b class="sk-bl">{ds.res + ds.ind}</b>}
              </span>
              <span class="sk-ticons">
                {ds.railroad && <span class="sk-rail" title="Railroad">≡</span>}
                {ds.hazard && <PieceIcon piece={ds.hazard} size={10} />}
                {ds.bonus && <PieceIcon piece={ds.bonus} size={10} />}
                {(ds.skyscraper || ds.tower) && <span class="sk-sky" title={ds.tower ? "Skyline Tower" : "Skyscraper"}>{ds.tower ? "♜" : "▮"}</span>}
              </span>
              {ds.mortgaged > 0 && <span class="sk-mort">M</span>}
            </>
          );
        } else inner = <SpaceGlyph i={i} />;
        return (
          <button type="button" key={i} class={`sk-tile s-${side}${corner ? " corner" : ""} k-${sp.kind}${cls}${landed === i ? " landed" : ""}${focus === i ? " focus" : ""}`}
            style={{ gridRow: r, gridColumn: c }} data-space={i} aria-label={`${i}. ${spaceName(sp)}`}
            onClick={() => (sp.kind === "district" ? onDistrict(sp.district) : onSpace(i))}>
            {inner}
            {here.length > 0 && (
              <span class="sk-pawns">{here.map((s) => <span key={s} class={`sk-pawn${s === turnSeat ? " turn" : ""}${v.players[s].inLockup ? " jailed" : ""}`} style={{ background: SEAT_COLORS[s] }} data-pawn={s} />)}</span>
            )}
          </button>
        );
      })}
      <div class="sk-center">{children}</div>
    </div>
  );
}

/** The city in the middle of the board: every colour group as a city block with its district plots. */
export function CityPlan({ v, onDistrict, hi }: { v: PlayerView; onDistrict: (d: number) => void; hi: number | null }) {
  return (
    <div class="sk-city" aria-label="City plan">
      {GROUPS.map((g, gi) => (
        <div key={g.id} class="sk-cblock" style={{ "--gc": g.color }}>
          {GROUP_DISTRICTS[gi].map((d) => (
            <button key={d} type="button" class={`sk-plot${hi === d ? " hi" : ""}`} onClick={() => onDistrict(d)} title={DISTRICTS[d].name} aria-label={DISTRICTS[d].name} data-district={d}>
              <Plot d={d} ds={v.districts[d]} owner={v.districts[d].owner} />
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
