import type { PaintingView, PlayerView, SeatInfo } from "@bgo/art-engine";
import { PAINTINGS } from "../paintings";
import { SEAT_COLORS, money, short } from "./fmt";
import { Pic } from "./Lightbox";

export interface Floater { id: number; seat: number; text: string; good: boolean }

/** A painting in a collection: thumbnail plus its value tag (or "?"). */
export function Holding({ h, mine, fresh, onOpen, selected, onSelect }: {
  h: PaintingView; mine: boolean; fresh?: boolean; onOpen?: () => void; selected?: boolean; onSelect?: () => void;
}) {
  const tag = h.value === null ? "?" : h.value === 0 ? "Forgery" : short(h.value);
  const p = PAINTINGS[h.painting];
  return (
    <button type="button" class={`art-hold${fresh ? " fresh" : ""}${selected ? " sel" : ""}${mine ? " mine" : ""}`} onClick={onSelect ?? onOpen}
      aria-label={`${p?.title ?? "Painting"}: ${h.value === null ? "value unknown" : h.value === 0 ? "forgery" : money(h.value)}`} aria-pressed={onSelect ? !!selected : undefined} data-painting={h.painting}>
      <Pic id={h.painting} />
      <span class={`hold-tag${h.value === null ? " unknown" : ""}${h.value === 0 ? " forgery" : ""}${mine ? " own" : ""}`}>{tag}</span>
    </button>
  );
}

export function PlayerPanel({ v, seat, info, me, turn, floaters, levelLabel, fresh, onOpen }: {
  v: PlayerView; seat: number; info: SeatInfo | undefined; me: boolean; turn: boolean; floaters: Floater[]; levelLabel?: string;
  fresh: Set<number>; onOpen: (painting: number) => void;
}) {
  const p = v.players[seat];
  const away = info && info.kind === "human" && (!info.connected || info.status === "away" || info.absent);
  const known = p.paintings.filter((h) => h.value !== null).reduce((a, h) => a + (h.value ?? 0), 0);
  const unknown = p.paintings.filter((h) => h.value === null).length;
  const score = v.phase === "gameOver" && v.scores ? v.scores[seat] : null;
  return (
    <article class={`art-player${me ? " me" : ""}${turn ? " turn" : ""}`} style={{ "--pc": SEAT_COLORS[seat] }} data-seat={seat}>
      <header>
        <span class="p-dot" aria-hidden="true" />
        <span class="p-name">{info?.name ?? `Player ${seat + 1}`}{me && <small> (you)</small>}</span>
        {info?.kind === "bot" && <span class="p-tag">bot{levelLabel ? ` · ${levelLabel}` : ""}</span>}
        {away && <span class="p-tag warn">away</span>}
        {turn && <span class="p-tag turn">turn</span>}
      </header>
      <div class="p-money">
        <span><span class="lbl">Cash</span> <b class="p-cash">{money(p.cash)}</b></span>
        {score !== null ? <span><span class="lbl">Score</span> <b>{money(score)}</b></span>
          : me && p.paintings.length > 0 ? <span class="p-known" title="Cash plus the paintings whose value you know">{unknown === 0 ? <>worth <b>{short(p.cash + known)}</b></> : null}</span> : null}
      </div>
      <div class="p-coll">
        {p.paintings.length === 0 ? <span class="p-empty">No paintings</span>
          : p.paintings.map((h) => <Holding key={h.painting} h={h} mine={me} fresh={fresh.has(h.painting)} onOpen={() => onOpen(h.painting)} />)}
      </div>
      <div class="p-floaters" aria-hidden="true">
        {floaters.filter((f) => f.seat === seat).map((f) => <span key={f.id} class={`p-float ${f.good ? "good" : "bad"}`}>{f.text}</span>)}
      </div>
    </article>
  );
}
