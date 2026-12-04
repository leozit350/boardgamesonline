import type { Auction, PlayerView } from "@bgo/art-engine";
import { useEffect, useState } from "preact/hooks";
import { PAINTINGS } from "../paintings";
import { Die, type DiceState } from "./Board";
import { SEAT_COLORS, money, type Names } from "./fmt";
import { Pic, WallLabel } from "./Lightbox";

/** Re-renders every `ms` while mounted. */
export function useTicker(ms: number, on = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

/** The auction clock: a bar that empties towards endsAt (in the game clock given by `now`). */
export function Countdown({ a, now, big = false }: { a: Auction; now: () => number; big?: boolean }) {
  useTicker(100);
  const left = Math.max(0, a.endsAt - now());
  const span = Math.max(6000, a.endsAt - a.openedAt, left);
  const pct = Math.min(100, (left / Math.min(span, 12000)) * 100);
  return (
    <div class={`art-clock${big ? " big" : ""}${left < 3000 ? " hurry" : ""}`} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`} data-testid="countdown">
      <span class="clock-bar"><span style={{ width: `${pct}%` }} /></span>
      <span class="clock-s">{left <= 0 ? "Closing…" : `${(left / 1000).toFixed(1)} s`}</span>
    </div>
  );
}

export interface StageBanner { id: number; text: string; painting?: number; sold: boolean }

/** The easel in the middle of the board: the lot on offer, or the next lot when nothing is happening. */
export function Stage({ v, auction, now, preview, previewNote, names, dice, banner, onOpen }: {
  v: PlayerView;
  /** The running auction (live) if one is shown. */
  auction: Auction | null;
  now: () => number;
  preview: number | null;
  previewNote: string | null;
  names: Names;
  dice: DiceState | null;
  banner: StageBanner | null;
  onOpen: (painting: number) => void;
}) {
  const p = v.pending;
  let id: number | null = null;
  let kicker = "";
  let note: preact.ComponentChildren = null;
  if (banner?.painting !== undefined && banner.sold) {
    id = banner.painting;
    kicker = "Sold";
  } else if (auction) {
    id = auction.painting;
    kicker = auction.source === "bank" ? "Bank auction" : `Private auction · ${names.pos(auction.owner!)} painting`;
    note = auction.highBidder === null
      ? <span class="st-bid">Opening bid $100,000</span>
      : <span class="st-bid">High bid <b>{money(auction.highBid)}</b> <span class="st-who" style={{ color: SEAT_COLORS[auction.highBidder] }}>{names.who(auction.highBidder)}</span></span>;
  } else if (preview !== null) {
    id = preview;
    kicker = previewNote ?? "Selected";
  } else if (p?.kind === "buyOffer" && v.bankTop !== null) {
    id = v.bankTop;
    kicker = `Offered to ${names.who(p.seat)} for ${money(p.price)}`;
  } else if (v.bankTop !== null) {
    id = v.bankTop;
    kicker = "Next lot";
  }
  return (
    <div class="stage-in" data-testid="stage">
      {id !== null && PAINTINGS[id] ? (
        <>
          <div class="st-kicker">{kicker}{!auction && kicker === "Next lot" && <span class="st-bank"> · {v.bankCount} in the bank</span>}</div>
          <button type="button" class="st-frame" onClick={() => onOpen(id!)} aria-label={`Look closer at ${PAINTINGS[id].title}`}>
            <Pic id={id} thumb={false} eager class="st-img" />
            {banner?.sold && banner.painting === id && <span class="st-dot" aria-hidden="true" />}
          </button>
          <WallLabel id={id} compact />
          {auction && <div class="st-auction">{note}<Countdown a={auction} now={now} /></div>}
          {banner && <div class={`st-banner${banner.sold ? " sold" : ""}`} key={banner.id} role="status">{banner.text}</div>}
        </>
      ) : (
        <div class="st-empty"><span class="st-kicker">The bank is empty</span>{banner && <div class="st-banner" key={banner.id}>{banner.text}</div>}</div>
      )}
      {dice && <div class="st-dice" key={dice.key} aria-label={`Dice ${dice.vals[0]} and ${dice.vals[1]}`}><Die value={dice.vals[0]} rolling={dice.rolling} /><Die value={dice.vals[1]} rolling={dice.rolling} /></div>}
    </div>
  );
}
