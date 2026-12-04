import { AUCTION_MIN_RAISE, minBid, type Action, type Auction, type GameEvent, type Pending, type PlayerView } from "@bgo/art-engine";
import { useEffect, useState } from "preact/hooks";
import type { GameController } from "../game/controller";
import { PAINTINGS } from "../paintings";
import { SEAT_COLORS, money, short, title, type Names } from "./fmt";
import { Holding } from "./Players";
import { Countdown } from "./Stage";

type BidderStatus = "high" | "passed" | "bidding" | "broke" | "seller" | "declined" | "out";
const STATUS_TEXT: Record<BidderStatus, string> = {
  high: "high bid", passed: "dropped out", bidding: "bidding", broke: "can't afford", seller: "seller", declined: "declined the offer", out: "not bidding",
};

function bidderStatus(a: Auction, seat: number, v: PlayerView): BidderStatus {
  if (seat === a.owner) return "seller";
  if (!a.eligible.includes(seat)) return a.reason === "buyFromBank" && seat === a.roller ? "declined" : "out";
  if (a.highBidder === seat) return "high";
  if (a.passed.includes(seat)) return "passed";
  if (v.players[seat].cash < minBid(a)) return "broke";
  return "bidding";
}

/** "450k", "1.2m", "$450,000" -> dollars (NaN if unreadable). */
export function parseAmount(s: string): number {
  const t = s.trim().toLowerCase().replace(/[$,\s]/g, "");
  const m = t.match(/^(\d+(?:\.\d+)?)([km]?)$/);
  if (!m) return NaN;
  const n = parseFloat(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  return Math.round(n);
}

interface Opt { id: number; amount: number; seq: number; at: number }

/** Live auction controls. `v` is the latest view (bids must feel instant), `a` its auction. */
export function AuctionPanel({ ctrl, v, a, names }: { ctrl: GameController; v: PlayerView; a: Auction; names: Names }) {
  const me = ctrl.mySeat;
  const [opt, setOpt] = useState<Opt | null>(null);
  const [custom, setCustom] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  // Drop the optimistic bid once the server answered (new high bid, error) or after 3 s.
  const live = opt && opt.id === a.id && a.highBid < opt.amount && ctrl.errorSeq === opt.seq && Date.now() - opt.at < 3000 ? opt : null;
  useEffect(() => {
    if (!opt) return;
    const t = setTimeout(() => setOpt(null), 3100);
    return () => clearTimeout(t);
  }, [opt]);
  useEffect(() => { setCustom(""); setOpt(null); }, [a.id]);

  const mine = me !== null && me >= 0 && me < v.players.length ? bidderStatus(a, me, v) : "out";
  const cash = me !== null && me < v.players.length ? v.players[me].cash : 0;
  const m = Math.max(minBid(a), live ? live.amount + AUCTION_MIN_RAISE : 0);
  const canAct = me !== null && v.toAct.includes(me) && !live;
  const bid = (amount: number) => {
    if (!canAct || amount < m || amount > cash) return;
    const ok = ctrl.send({ type: "bid", amount });
    if (ok) { setOpt({ id: a.id, amount, seq: ctrl.errorSeq, at: Date.now() }); setFlash(null); }
  };
  const quick = [m, m + AUCTION_MIN_RAISE, m + 4 * AUCTION_MIN_RAISE];
  const base = live ? live.amount : a.highBid;
  const customN = parseAmount(custom);
  const customOk = Number.isFinite(customN) && customN >= m && customN <= cash && customN % 1000 === 0;
  const feed = v.log.filter((e): e is Extract<GameEvent, { type: "bid" | "pass" }> => (e.type === "bid" || e.type === "pass") && e.auctionId === a.id).slice(-6).reverse();
  const order = Array.from({ length: v.numPlayers }, (_, i) => i);
  const p = PAINTINGS[a.painting];

  return (
    <section class="art-auction" aria-label="Auction" data-testid="auction">
      <header class="au-head">
        <span class="au-kicker">{a.source === "bank" ? "Bank auction" : `Private auction · seller ${names.who(a.owner!)}`}</span>
        <span class="au-lot"><i>{p?.title}</i>{p && <>, {p.artist.split(" ").slice(-1)[0]}</>}</span>
      </header>
      <div class={`au-high${live ? " pending" : ""}${a.highBidder === me && me !== null ? " mine" : ""}`} data-testid="high-bid">
        {live ? <><b>{money(live.amount)}</b> <span>You · sending…</span></>
          : a.highBidder === null ? <><b>No bids yet</b> <span>opening bid {money(minBid(a))}</span></>
          : <><b key={a.highBid} class="pop">{money(a.highBid)}</b> <span style={{ color: SEAT_COLORS[a.highBidder] }}>{names.who(a.highBidder)}</span></>}
      </div>
      <Countdown a={a} now={() => ctrl.now()} big />
      <ul class="au-bidders">
        {order.map((s) => {
          const st = bidderStatus(a, s, v);
          return <li key={s} class={`st-${st}`} style={{ "--pc": SEAT_COLORS[s] }}><span class="p-dot" />{names.who(s)} <small>{STATUS_TEXT[st]}</small></li>;
        })}
      </ul>
      {me === null ? <p class="au-note">You are watching.</p>
        : mine === "seller" ? <p class="au-note">It is your painting: you cannot bid. The money goes to you.</p>
        : mine === "declined" ? <p class="au-note">You declined the offer, so you cannot bid on it.</p>
        : mine === "passed" ? <p class="au-note">You dropped out of this auction.</p>
        : mine === "high" && !live ? <p class="au-note mine">You hold the high bid. Hold your nerve…</p>
        : mine === "broke" ? <p class="au-note">The next bid ({money(minBid(a))}) is more than your cash ({money(cash)}).</p>
        : (
          <div class="au-controls">
            <div class="au-quick">
              {quick.map((x, i) => (
                <button key={i} type="button" class={`btn ${i === 0 ? "primary" : ""}`} disabled={!canAct || x > cash} onClick={() => bid(x)} data-testid={i === 0 ? "bid-min" : `bid-q${i}`}>
                  {i === 0 ? `Bid ${short(x)}` : <>{base > 0 ? `+${short(x - base)}` : short(x)}<small>{base > 0 ? short(x) : ""}</small></>}
                </button>
              ))}
            </div>
            <form class="au-custom" onSubmit={(e) => { e.preventDefault(); if (customOk) { bid(customN); setCustom(""); } else setFlash(`Enter ${short(m)} to ${short(cash)}`); }}>
              <input inputMode="decimal" placeholder={`e.g. ${short(m + 100_000).slice(1)}`} value={custom} onInput={(e) => setCustom((e.target as HTMLInputElement).value)} aria-label="Bid amount" />
              <button type="submit" class="btn" disabled={!canAct || !custom.trim()}>Bid</button>
              <button type="button" class="btn ghost" disabled={!canAct} onClick={() => ctrl.send({ type: "pass" })} data-testid="pass">Pass</button>
            </form>
            <p class="au-cash">Your cash {money(cash)}{flash && <span class="au-flash"> · {flash}</span>}</p>
          </div>
        )}
      {feed.length > 0 && (
        <ol class="au-feed" aria-label="Bids">
          {feed.map((e) => <li key={`${e.type}-${e.seat}-${e.type === "bid" ? e.amount : "p"}`} style={{ "--pc": SEAT_COLORS[e.seat] }}><span class="p-dot" />{names.who(e.seat)} {e.type === "bid" ? <b>{money(e.amount)}</b> : <span class="muted">dropped out</span>}</li>)}
        </ol>
      )}
    </section>
  );
}

export function waitingText(p: Pending, n: Names): string {
  switch (p.kind) {
    case "roll": return `Waiting for ${n.who(p.seat)} to roll…`;
    case "buyOffer": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} deciding whether to buy the next lot for ${money(p.price)}…`;
    case "maySell": return `${n.who(p.seat)} may sell a painting to the bank…`;
    case "forcedSale": return `${n.who(p.seat)} must sell a painting to the bank for ${money(p.price)}…`;
    case "buyFromPlayer": return `${n.who(p.seat)} may buy another player's painting for ${money(p.price)}…`;
    case "pickPainting": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} choosing which of ${n.pos(p.owner)} paintings goes to auction…`;
    case "auction": return "Auction in progress…";
  }
}

/** The decision panel for the viewer's single-seat decisions. `sel` is the painting picked in a grid (previewed on the stage). */
export function Decision({ v, me, names, send, sel, setSel }: {
  v: PlayerView; me: number | null; names: Names; send: (a: Action) => void; sel: number | null; setSel: (p: number | null) => void;
}) {
  const p = v.pending;
  if (!p || v.phase !== "play" || p.kind === "auction") return null;
  if (me === null || p.seat !== me) return <div class="art-decision waiting" data-testid="waiting"><p>{waitingText(p, names)}</p></div>;
  const mine = v.players[me];
  const grid = (items: { painting: number; owner: number }[], showOwner: boolean) => (
    <div class="dc-grid">
      {items.map(({ painting, owner }) => {
        const h = v.players[owner].paintings.find((x) => x.painting === painting)!;
        return (
          <div key={painting} class="dc-item">
            <Holding h={h} mine={owner === me} selected={sel === painting} onSelect={() => setSel(sel === painting ? null : painting)} />
            {showOwner && <span class="dc-owner" style={{ color: SEAT_COLORS[owner] }}>{names.who(owner)}</span>}
          </div>
        );
      })}
    </div>
  );
  const selH = sel !== null ? v.players.flatMap((q) => q.paintings).find((h) => h.painting === sel) ?? null : null;
  switch (p.kind) {
    case "roll":
      return (
        <div class="art-decision mine" data-testid="decision-roll">
          <p class="dc-title">Your turn</p>
          <button class="btn primary big" onClick={() => send({ type: "roll" })} data-testid="roll" autoFocus>Roll the dice</button>
        </div>
      );
    case "buyOffer":
      return (
        <div class="art-decision mine" data-testid="decision-buyOffer">
          <p class="dc-title">Buy the next lot from the bank?</p>
          <p class="dc-text">{v.bankTop !== null ? title(v.bankTop) : "The painting"} for <b>{money(p.price)}</b>. Its value is hidden until you own it. If you decline, it goes to auction and you may not bid.</p>
          <div class="btn-row">
            <button class="btn primary" disabled={mine.cash < p.price} onClick={() => send({ type: "buy" })} data-testid="buy">Buy for {short(p.price)}</button>
            <button class="btn" onClick={() => send({ type: "decline" })} data-testid="decline">Decline (auction)</button>
          </div>
        </div>
      );
    case "maySell":
      return (
        <div class="art-decision mine" data-testid="decision-maySell">
          <p class="dc-title">You may sell one painting to the bank</p>
          <p class="dc-text">The bank pays its value and the value is shown to everyone. Tap a painting to choose.</p>
          {grid(mine.paintings.map((h) => ({ painting: h.painting, owner: me })), false)}
          <div class="btn-row">
            <button class="btn primary" disabled={!selH} onClick={() => selH && send({ type: "sell", painting: selH.painting })} data-testid="sell">
              {selH ? (selH.value === 0 ? "Sell the forgery for $0" : `Sell for ${money(selH.value ?? 0)}`) : "Choose a painting"}
            </button>
            <button class="btn" onClick={() => send({ type: "decline" })} data-testid="keep">Keep them all</button>
          </div>
        </div>
      );
    case "forcedSale":
      return (
        <div class="art-decision mine" data-testid="decision-forcedSale">
          <p class="dc-title">You must sell one painting for {money(p.price)}</p>
          <p class="dc-text">The bank pays a fixed {money(p.price)}, whatever the painting is worth, and its value is shown to everyone.</p>
          {grid(mine.paintings.map((h) => ({ painting: h.painting, owner: me })), false)}
          <div class="btn-row">
            <button class="btn primary" disabled={!selH} onClick={() => selH && send({ type: "sell", painting: selH.painting })} data-testid="sell">{selH ? `Sell for ${money(p.price)}` : "Choose a painting"}</button>
          </div>
        </div>
      );
    case "buyFromPlayer": {
      const items = v.players.filter((q) => q.seat !== me).flatMap((q) => q.paintings.map((h) => ({ painting: h.painting, owner: q.seat })));
      return (
        <div class="art-decision mine" data-testid="decision-buyFromPlayer">
          <p class="dc-title">Buy any player's painting for {money(p.price)}</p>
          <p class="dc-text">The money goes to its owner, who cannot refuse. You learn its value once it is yours.</p>
          {grid(items, true)}
          <div class="btn-row">
            <button class="btn primary" disabled={!selH || mine.cash < p.price} onClick={() => selH && send({ type: "buyFrom", painting: selH.painting })} data-testid="buy-from">{selH ? `Buy for ${money(p.price)}` : "Choose a painting"}</button>
            <button class="btn" onClick={() => send({ type: "decline" })} data-testid="decline">No thanks</button>
          </div>
        </div>
      );
    }
    case "pickPainting":
      return (
        <div class="art-decision mine" data-testid="decision-pickPainting">
          <p class="dc-title">Choose which of {names.pos(p.owner)} paintings goes to auction</p>
          <p class="dc-text">{names.who(p.owner)} landed on a private auction. Everyone else may bid; the money goes to {names.who(p.owner)}.</p>
          {grid(v.players[p.owner].paintings.map((h) => ({ painting: h.painting, owner: p.owner })), false)}
          <div class="btn-row">
            <button class="btn primary" disabled={sel === null || !v.players[p.owner].paintings.some((h) => h.painting === sel)} onClick={() => sel !== null && send({ type: "pick", painting: sel })} data-testid="pick">{sel !== null ? "Send to auction" : "Choose a painting"}</button>
          </div>
        </div>
      );
  }
}

/** Phone only (CSS): a compact bar fixed to the bottom while the viewer may bid, so bidding needs no scrolling. */
export function BidBar({ ctrl, v, a, names }: { ctrl: GameController; v: PlayerView; a: Auction; names: Names }) {
  const me = ctrl.mySeat;
  if (me === null || !v.toAct.includes(me)) return null;
  const cash = v.players[me].cash;
  const m = minBid(a);
  const raise = m + 2 * AUCTION_MIN_RAISE;
  return (
    <div class="art-bidbar" role="region" aria-label="Quick bid" data-testid="bidbar">
      <div class="bb-top">
        <span>{a.highBidder === null ? <>No bids yet</> : <><b>{short(a.highBid)}</b> <span style={{ color: SEAT_COLORS[a.highBidder], fontWeight: 700 }}>{names.who(a.highBidder)}</span></>}</span>
        <Countdown a={a} now={() => ctrl.now()} />
      </div>
      <div class="bb-btns">
        <button type="button" class="btn primary" disabled={m > cash} onClick={() => ctrl.send({ type: "bid", amount: m })} data-testid="bb-bid">Bid {short(m)}</button>
        <button type="button" class="btn" disabled={raise > cash} onClick={() => ctrl.send({ type: "bid", amount: raise })} data-testid="bb-raise">{short(raise)}</button>
        <button type="button" class="btn ghost" onClick={() => ctrl.send({ type: "pass" })} data-testid="bb-pass">Pass</button>
      </div>
    </div>
  );
}
