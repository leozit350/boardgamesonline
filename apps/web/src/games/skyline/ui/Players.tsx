import { ownedBy, worth, type PlayerView, type SeatInfo } from "@bgo/skyline-engine";
import { SEAT_COLORS, gColor, money } from "./fmt";

export interface Floater { id: number; seat: number; text: string; good: boolean }

export function PlayerPanel({ v, seat, info, me, turn, floaters, levelLabel }: {
  v: PlayerView; seat: number; info: SeatInfo | undefined; me: boolean; turn: boolean; floaters: Floater[]; levelLabel?: string;
}) {
  const p = v.players[seat];
  const away = info && info.kind === "human" && (!info.connected || info.status === "away" || info.absent);
  const mine = ownedBy(v, seat);
  return (
    <article class={`sk-player${me ? " me" : ""}${turn ? " turn" : ""}${p.alive ? "" : " out"}`} style={{ "--pc": SEAT_COLORS[seat] }} data-seat={seat}>
      <header>
        <span class="p-dot" aria-hidden="true" />
        <span class="p-name">{info?.name ?? `Player ${seat + 1}`}{me && <small> (you)</small>}</span>
        {info?.kind === "bot" && <span class="p-tag">bot{levelLabel ? ` · ${levelLabel}` : ""}</span>}
        {away && <span class="p-tag warn">away</span>}
        {!p.alive && <span class="p-tag warn">bankrupt</span>}
        {p.inLockup && <span class="p-tag">lockup</span>}
      </header>
      <div class="p-money">
        <span><span class="lbl">Cash</span> <b class="p-cash">{money(p.cash)}</b></span>
        <span><span class="lbl">Worth</span> <b>{money(worth(v, seat))}</b></span>
      </div>
      <div class="p-deeds" aria-label="Districts">
        {mine.map((d) => <span key={d} class={`p-deed${v.districts[d].mortgaged ? " mort" : ""}`} style={{ background: gColor(d) }} />)}
        {mine.length === 0 && <span class="muted small">No districts</span>}
      </div>
      {(p.exitCards > 0 || p.taxiCards > 0 || p.taxDodges > 0 || v.rentPass === seat) && (
        <div class="p-cards">
          {v.rentPass === seat && <span class="p-card">Rent pass</span>}
          {p.exitCards > 0 && <span class="p-card">Lockup exit ×{p.exitCards}</span>}
          {p.taxiCards > 0 && <span class="p-card">Cab ride ×{p.taxiCards}</span>}
          {p.taxDodges > 0 && <span class="p-card">Tax waiver</span>}
        </div>
      )}
      <div class="p-floaters" aria-hidden="true">
        {floaters.filter((f) => f.seat === seat).slice(-2).map((f) => <span key={f.id} class={`p-float ${f.good ? "good" : "bad"}`}>{f.text}</span>)}
      </div>
    </article>
  );
}
