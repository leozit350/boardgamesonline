import { DEEDS, ownedBy, worth, type PlayerView, type SeatInfo } from "@bgo/three-tiers-engine";
import { BUILD_LABEL, SEAT_COLORS, deedColor, deedName, money } from "./fmt";

export interface Floater { id: number; seat: number; text: string; good: boolean }

export function PlayerPanel({ v, seat, info, me, turn, floaters, levelLabel, onDeed }: {
  v: PlayerView; seat: number; info: SeatInfo | undefined; me: boolean; turn: boolean; floaters: Floater[]; levelLabel?: string; onDeed: (d: number) => void;
}) {
  const p = v.players[seat];
  const away = info && info.kind === "human" && (!info.connected || info.status === "away" || info.absent);
  const mine = ownedBy(v, seat).sort((a, b) => DEEDS[a].level - DEEDS[b].level);
  return (
    <article class={`tt-player${me ? " me" : ""}${turn ? " turn" : ""}${p.alive ? "" : " out"}`} style={{ "--pc": SEAT_COLORS[seat] }} data-seat={seat}>
      <header>
        <span class="p-dot" aria-hidden="true">{seat + 1}</span>
        <span class="p-name">{info?.name ?? `Player ${seat + 1}`}{me && <small> (you)</small>}</span>
        {info?.kind === "bot" && <span class="p-tag">bot{levelLabel ? ` · ${levelLabel}` : ""}</span>}
        {away && <span class="p-tag warn">away</span>}
        {!p.alive && <span class="p-tag warn">bankrupt</span>}
        {p.alive && <span class={`p-tag lv lv${p.level}`} title={p.line !== null ? "In the Rental Car line" : `On level ${p.level}`}>{p.line !== null ? `line ${p.line}/2` : `L${p.level}`}</span>}
      </header>
      <div class="p-money">
        <span><span class="lbl">Cash</span> <b class="p-cash" data-testid={`cash-${seat}`}>{money(p.cash)}</b></span>
        <span><span class="lbl">Worth</span> <b>{money(worth(v, seat))}</b></span>
      </div>
      <div class="p-deeds" aria-label="Properties">
        {mine.map((d) => (
          <button key={d} type="button" class={`p-deed${v.props[d].mortgaged ? " mort" : ""}`} style={{ background: deedColor(d) }} onClick={() => onDeed(d)}
            title={`${deedName(d)} · L${DEEDS[d].level} · ${BUILD_LABEL[v.props[d].b]}${v.props[d].mortgaged ? " · mortgaged" : ""}`} aria-label={deedName(d)}>
            {v.props[d].b > 0 && <i>{v.props[d].b <= 1 ? "g" : v.props[d].b <= 3 ? "m".repeat(v.props[d].b - 1) : "S".repeat(v.props[d].b - 3)}</i>}
          </button>
        ))}
        {mine.length === 0 && <span class="muted small">No properties</span>}
      </div>
      <div class="p-floaters" aria-hidden="true">
        {floaters.filter((f) => f.seat === seat).slice(-2).map((f) => <span key={f.id} class={`p-float ${f.good ? "good" : "bad"}`}>{f.text}</span>)}
      </div>
    </article>
  );
}
