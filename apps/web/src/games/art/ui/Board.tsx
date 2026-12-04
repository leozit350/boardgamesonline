import { BOARD_SIZE, SPACES, spaceLabel, type SpaceKind } from "@bgo/art-engine";
import type { ComponentChildren } from "preact";
import { SEAT_COLORS, short } from "./fmt";

// The 30-space track as a 9 x 8 grid ring, clockwise from the top-left corner:
// top row 0..8 (left to right), right column 9..14, bottom row 15..23 (right to left), left column 24..29.
export function cellOf(i: number): { col: number; row: number } {
  if (i <= 8) return { col: i + 1, row: 1 };
  if (i <= 14) return { col: 9, row: i - 7 };
  if (i <= 23) return { col: 9 - (i - 15), row: 8 };
  return { col: 1, row: 8 - (i - 23) };
}

const LABEL: Record<SpaceKind, string> = {
  privateAuction: "Private auction",
  bankAuction: "Bank auction",
  buyFromBank: "Buy",
  collect: "Collect",
  maySell: "May sell",
  buyFromPlayer: "Buy from player",
  forcedSale: "Must sell",
  inherit: "Inherit",
};

/** Labels for narrow boards (phones). */
const SHORT: Record<SpaceKind, string> = {
  privateAuction: "Auction",
  bankAuction: "Bank",
  buyFromBank: "Buy",
  collect: "Cash",
  maySell: "Sell?",
  buyFromPlayer: "Buy any",
  forcedSale: "Sell!",
  inherit: "Gift",
};

/** Small original pictograms, drawn on a 20 x 20 grid. */
export function SpaceIcon({ kind }: { kind: SpaceKind }) {
  switch (kind) {
    case "privateAuction":
    case "bankAuction":
      return (
        <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true">
          <rect x="7" y="2" width="9" height="5" rx="1" transform="rotate(35 11.5 4.5)" />
          <rect x="9" y="6" width="2" height="9" transform="rotate(35 10 10.5)" />
          <rect x="2" y="16" width="10" height="2.4" />
          {kind === "bankAuction" && <circle cx="16" cy="15" r="2.6" class="ico-accent" />}
        </svg>
      );
    case "buyFromBank":
      return <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true"><path d="M2 10 L10 2 H18 V10 L10 18 Z" /><circle cx="14.5" cy="5.5" r="1.6" class="ico-hole" /></svg>;
    case "collect":
      return <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true"><ellipse cx="10" cy="15" rx="7" ry="2.6" /><ellipse cx="10" cy="11" rx="7" ry="2.6" /><ellipse cx="10" cy="7" rx="7" ry="2.6" /></svg>;
    case "maySell":
      return <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true"><rect x="3" y="4" width="14" height="11" fill="none" stroke-width="2" /><path d="M10 0 V9 M6.5 5.5 L10 9 L13.5 5.5" fill="none" stroke-width="2" transform="rotate(180 10 6)" /></svg>;
    case "buyFromPlayer":
      return <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true"><circle cx="6" cy="6" r="3" /><path d="M1 17 a5 5 0 0 1 10 0 Z" /><rect x="12" y="6" width="7" height="9" fill="none" stroke-width="1.6" /></svg>;
    case "forcedSale":
      return <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true"><rect x="3" y="4" width="14" height="11" fill="none" stroke-width="2" /><circle cx="14" cy="13" r="4" class="ico-accent" /></svg>;
    case "inherit":
      return <svg viewBox="0 0 20 20" class="sp-ico" aria-hidden="true"><rect x="3" y="7" width="14" height="10" /><rect x="2" y="5" width="16" height="3" /><rect x="9" y="5" width="2" height="12" class="ico-hole" /><path d="M10 5 C7 0 3 2 6 5 M10 5 C13 0 17 2 14 5" fill="none" stroke-width="1.6" /></svg>;
  }
}

export interface DiceState { vals: [number, number]; rolling: boolean; key: number }

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[28, 28], [50, 50], [72, 72]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]], 6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};
export function Die({ value, rolling }: { value: number; rolling: boolean }) {
  return (
    <svg viewBox="0 0 100 100" class={`art-die${rolling ? " rolling" : ""}`} role="img" aria-label={`Die showing ${value}`}>
      <rect x="4" y="4" width="92" height="92" rx="16" />
      {(PIPS[value] ?? []).map(([x, y], k) => <circle key={k} cx={x} cy={y} r="9" />)}
    </svg>
  );
}

export function Board({ pawns, turnSeat, landed, focus, onSpace, children }: {
  pawns: number[];
  turnSeat: number | null;
  landed: number | null;
  focus: number | null;
  onSpace: (i: number) => void;
  children: ComponentChildren;
}) {
  return (
    <div class="art-board" data-testid="board">
      {Array.from({ length: BOARD_SIZE }, (_, i) => {
        const sp = SPACES[i];
        const { col, row } = cellOf(i);
        const here = pawns.map((p, s) => (p === i ? s : -1)).filter((s) => s >= 0);
        return (
          <button key={i} type="button" class={`art-space k-${sp.kind}${landed === i ? " landed" : ""}${focus === i ? " focus" : ""}`} style={{ gridColumn: col, gridRow: row }}
            onClick={() => onSpace(i)} aria-label={`Space ${i + 1}: ${spaceLabel(sp)}`} title={`${i + 1}. ${spaceLabel(sp)}`} data-space={i}>
            <span class="sp-num">{i + 1}</span>
            <SpaceIcon kind={sp.kind} />
            <span class="sp-label long">{LABEL[sp.kind]}</span>
            <span class="sp-label short">{SHORT[sp.kind]}</span>
            {sp.amount !== undefined && <span class="sp-amt">{short(sp.amount)}</span>}
            {here.length > 0 && (
              <span class="sp-pawns">
                {here.map((s) => <span key={s} class={`art-pawn${s === turnSeat ? " active" : ""}`} style={{ "--pc": SEAT_COLORS[s] }} data-pawn={s} />)}
              </span>
            )}
          </button>
        );
      })}
      <div class="art-stage">{children}</div>
    </div>
  );
}
