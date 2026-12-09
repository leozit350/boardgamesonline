import {
  AUCTION_MIN_RAISE, AUCTION_WARN_MS, DEALS_PER_ROLL, DISTRICTS, GROUPS, HAZARD_REMOVAL_PER_BLOCK, HAZARD_SIZE, LOCKUP_FINE, MAX_BLOCKS,
  blocksLeft, cardTargets, legalPlans, legalSpecials, minBid, ownedBy, rentValue, timedEndsAt,
  type Action, type Auction, type Deal, type GameEvent, type Pending, type PieceKind, type PlayerView,
} from "@bgo/skyline-engine";
import { useEffect, useState } from "preact/hooks";
import type { GameController } from "../game/controller";
import { PieceIcon } from "./Board";
import { PIECE_NAME, SEAT_COLORS, SPECIAL_NAME, dName, gColor, money, type Names } from "./fmt";

/** "450k", "1.2m", "$450,000" -> dollars (NaN if unreadable). */
export function parseAmount(s: string): number {
  const t = s.trim().toLowerCase().replace(/[$,\s]/g, "");
  const m = t.match(/^(\d+(?:\.\d+)?)([km]?)$/);
  if (!m) return NaN;
  return Math.round(parseFloat(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1));
}

export function Countdown({ endsAt, now, total }: { endsAt: number; now: () => number; total: number }) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 200); return () => clearInterval(t); }, []);
  const left = Math.max(0, endsAt - now());
  return (
    <div class={`sk-clock${left <= AUCTION_WARN_MS ? " warn" : ""}`} role="timer" data-testid="clock">
      <span class="sk-clock-bar" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
      <b>{Math.ceil(left / 1000)} s</b>
    </div>
  );
}

function DistrictChip({ d }: { d: number }) {
  return <span class="sk-chip"><span class="sk-dot" style={{ background: gColor(d) }} />{dName(d)}</span>;
}

export function waitingText(p: Pending, n: Names): string {
  switch (p.kind) {
    case "roll": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} about to roll…`;
    case "buyOffer": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} deciding on ${dName(p.district)}…`;
    case "auctionPick": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} choosing a district to auction…`;
    case "planning": return `${n.who(p.seat)} ${n.v(p.seat, "have", "has")} planning permission…`;
    case "cardPick": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} choosing a district…`;
    case "taxi": return `${n.who(p.seat)} may take a cab…`;
    case "rentDue": return `${n.who(p.seat)} owe${n.v(p.seat, "", "s")} ${money(p.amount)} rent…`;
    case "railroadJump": return `${n.who(p.seat)} may take the railroad…`;
    case "build": return `${n.who(p.seat)} ${n.v(p.seat, "are", "is")} building…`;
    case "raiseFunds": return `${n.who(p.seat)} must raise ${money(p.owed)}…`;
    case "deal": return `${n.who(p.deal.to)} ${n.v(p.deal.to, "are", "is")} considering a deal from ${n.who(p.deal.from)}…`;
    case "auction": return "Auction running…";
  }
}

// ---------------------------------------------------------------- auction

export function AuctionPanel({ ctrl, v, a, names }: { ctrl: GameController; v: PlayerView; a: Auction; names: Names }) {
  const me = ctrl.mySeat;
  const [custom, setCustom] = useState("");
  const [sentAt, setSentAt] = useState<{ amount: number; seq: number } | null>(null);
  useEffect(() => { setCustom(""); setSentAt(null); }, [a.id]);
  const pendingBid = sentAt && a.highBid < sentAt.amount && ctrl.errorSeq === sentAt.seq ? sentAt.amount : null;
  const cash = me !== null && me < v.players.length ? v.players[me].cash : 0;
  const m = Math.max(minBid(a), pendingBid ? pendingBid + AUCTION_MIN_RAISE : 0);
  const canAct = me !== null && v.toAct.includes(me) && !pendingBid;
  const bid = (amount: number) => {
    if (!canAct || amount < m || amount > cash) return;
    if (ctrl.send({ type: "bid", amount })) setSentAt({ amount, seq: ctrl.errorSeq });
  };
  const D = DISTRICTS[a.district];
  const quick = a.highBidder === null ? [m, Math.round(D.price / 2 / 10_000) * 10_000, D.price] : [m, a.highBid + 100_000, a.highBid + 500_000];
  const customN = parseAmount(custom);
  const customOk = Number.isFinite(customN) && customN >= m && customN <= cash;
  const feed = v.log.filter((e): e is Extract<GameEvent, { type: "bid" | "pass" }> => (e.type === "bid" || e.type === "pass") && e.auctionId === a.id).slice(-5).reverse();
  const status = me === null ? "watch" : a.highBidder === me ? "high" : a.passed.includes(me) ? "passed" : cash < minBid(a) ? "broke" : "bid";
  return (
    <section class="sk-auction" aria-label="Auction" data-testid="auction">
      <header><span class="sk-kicker">Auction</span><DistrictChip d={a.district} /><span class="muted small">list price {money(D.price)}</span></header>
      <div class="sk-high" data-testid="high-bid">
        {pendingBid ? <><b>{money(pendingBid)}</b> <span>You · sending…</span></>
          : a.highBidder === null ? <><b>No bids yet</b> <span>open at {money(minBid(a))} or more</span></>
          : <><b>{money(a.highBid)}</b> <span style={{ color: SEAT_COLORS[a.highBidder] }}>{names.who(a.highBidder)}</span></>}
      </div>
      <Countdown endsAt={a.endsAt} now={() => ctrl.now()} total={a.endsAt - a.openedAt} />
      {status === "watch" ? <p class="muted">You are watching.</p>
        : status === "high" && !pendingBid ? <p class="sk-note good">You hold the high bid.</p>
        : status === "passed" ? <p class="muted">You dropped out.</p>
        : status === "broke" ? <p class="muted">The next bid is more than your cash.</p>
        : (
          <div class="sk-bidctl">
            <div class="btn-row">
              {quick.map((x, i) => <button key={i} type="button" class={`btn ${i === 0 ? "primary" : ""}`} disabled={!canAct || x > cash || x < m} onClick={() => bid(x)} data-testid={i === 0 ? "bid-min" : `bid-q${i}`}>Bid {money(x)}</button>)}
            </div>
            <form class="sk-inline" onSubmit={(e) => { e.preventDefault(); if (customOk) { bid(customN); setCustom(""); } }}>
              <input inputMode="decimal" placeholder="e.g. 1.5m" value={custom} onInput={(e) => setCustom((e.target as HTMLInputElement).value)} aria-label="Bid amount" />
              <button type="submit" class="btn" disabled={!canAct || !customOk}>Bid</button>
              <button type="button" class="btn ghost" disabled={!canAct} onClick={() => ctrl.send({ type: "pass" })} data-testid="pass">Pass</button>
            </form>
            <p class="hint">Your cash {money(cash)}</p>
          </div>
        )}
      {feed.length > 0 && <ol class="sk-feed">{feed.map((e, i) => <li key={i}><span class="sk-dot" style={{ background: SEAT_COLORS[e.seat] }} />{names.who(e.seat)} {e.type === "bid" ? <b>{money(e.amount)}</b> : <span class="muted">passes</span>}</li>)}</ol>}
    </section>
  );
}

// ---------------------------------------------------------------- deals

function OfferList({ o }: { o: { districts: number[]; cash: number } }) {
  return (
    <ul class="sk-offer">
      {o.districts.map((d) => <li key={d}><DistrictChip d={d} /></li>)}
      {o.cash > 0 && <li><b>{money(o.cash)}</b></li>}
      {o.districts.length === 0 && o.cash === 0 && <li class="muted">nothing</li>}
    </ul>
  );
}

export function DealPanel({ ctrl, v, deal, names }: { ctrl: GameController; v: PlayerView; deal: Deal; names: Names }) {
  const me = ctrl.mySeat;
  return (
    <section class="sk-dealbox" data-testid="deal">
      <header><span class="sk-kicker">Deal offer</span> {names.who(deal.from)} → {names.who(deal.to)}</header>
      <div class="sk-dealcols">
        <div><h4>{names.who(deal.from)} {names.v(deal.from, "give", "gives")}</h4><OfferList o={deal.give} /></div>
        <div><h4>{names.who(deal.to)} {names.v(deal.to, "give", "gives")}</h4><OfferList o={deal.get} /></div>
      </div>
      <Countdown endsAt={deal.endsAt} now={() => ctrl.now()} total={deal.endsAt - deal.openedAt} />
      {me === deal.to ? (
        <div class="btn-row"><button class="btn primary" onClick={() => ctrl.send({ type: "accept" })} data-testid="deal-accept">Accept</button><button class="btn" onClick={() => ctrl.send({ type: "reject" })} data-testid="deal-reject">Reject</button></div>
      ) : me === deal.from ? (
        <div class="btn-row"><span class="muted">Waiting for an answer…</span><button class="btn ghost small" onClick={() => ctrl.send({ type: "cancel" })}>Withdraw</button></div>
      ) : null}

    </section>
  );
}

export function DealComposer({ v, me, names, onSend, onClose }: { v: PlayerView; me: number; names: Names; onSend: (a: Action) => void; onClose: () => void }) {
  const rivals = v.players.map((p, i) => (i !== me && p.alive ? i : -1)).filter((i) => i >= 0);
  const [to, setTo] = useState(rivals[0] ?? -1);
  const [give, setGive] = useState<number[]>([]);
  const [get, setGet] = useState<number[]>([]);
  const [giveCash, setGiveCash] = useState("");
  const [getCash, setGetCash] = useState("");
  useEffect(() => { setGet([]); setGetCash(""); }, [to]);
  const toggle = (xs: number[], d: number) => (xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]);
  const gc = giveCash.trim() ? parseAmount(giveCash) : 0;
  const tc = getCash.trim() ? parseAmount(getCash) : 0;
  const ok = to >= 0 && give.length + get.length > 0 && Number.isFinite(gc) && Number.isFinite(tc) && gc >= 0 && tc >= 0 && gc <= v.players[me].cash && tc <= (v.players[to]?.cash ?? 0);
  const list = (seat: number, sel: number[], set: (x: number[]) => void) => (
    <ul class="sk-pick">
      {ownedBy(v, seat).map((d) => (
        <li key={d}><label><input type="checkbox" checked={sel.includes(d)} onChange={() => set(toggle(sel, d))} /><DistrictChip d={d} /><span class="muted small">{v.districts[d].mortgaged ? "mortgaged" : money(rentValue(v, d))}</span></label></li>
      ))}
      {ownedBy(v, seat).length === 0 && <li class="muted small">No districts</li>}
    </ul>
  );
  return (
    <div class="sk-modal" role="dialog" aria-label="Make a deal" data-testid="deal-composer">
      <div class="sk-modal-in">
        <h3>Make a deal</h3>
        <div class="row"><span>With</span>
          <select value={to} onChange={(e) => setTo(Number((e.target as HTMLSelectElement).value))} aria-label="Deal partner">
            {rivals.map((s) => <option key={s} value={s}>{names.name(s)}</option>)}
          </select>
        </div>
        <div class="sk-dealcols">
          <div><h4>You give</h4>{list(me, give, setGive)}<input placeholder="cash, e.g. 500k" value={giveCash} onInput={(e) => setGiveCash((e.target as HTMLInputElement).value)} aria-label="Cash you give" /></div>
          <div><h4>You get</h4>{to >= 0 && list(to, get, setGet)}<input placeholder="cash, e.g. 1m" value={getCash} onInput={(e) => setGetCash((e.target as HTMLInputElement).value)} aria-label="Cash you get" /></div>
        </div>
        <p class="hint">Buildings stay on the districts. They have 50 seconds to answer.</p>
        <div class="btn-row">
          <button class="btn primary" disabled={!ok} data-testid="deal-send" onClick={() => { onSend({ type: "propose", deal: { to, give: { districts: give, cash: gc }, get: { districts: get, cash: tc } } }); onClose(); }}>Send offer</button>
          <button class="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- single-seat decisions

function ManageList({ v, me, send, debt }: { v: PlayerView; me: number; send: (a: Action) => void; debt: boolean }) {
  const mine = ownedBy(v, me);
  const cash = v.players[me].cash;
  const left = v.roll.blocksLeft;
  const box = blocksLeft(v);
  if (mine.length === 0) return <p class="muted small">You own no districts yet.</p>;
  return (
    <ul class="sk-manage" data-testid="manage">
      {mine.map((d) => {
        const ds = v.districts[d];
        const D = DISTRICTS[d];
        const full = ds.res + ds.ind >= MAX_BLOCKS;
        return (
          <li key={d} data-district={d}>
            <div class="sk-mhead"><DistrictChip d={d} /><span class="small">{ds.res}R {ds.ind}I · rent <b>{money(rentValue(v, d))}</b>{ds.mortgaged ? " · mortgaged" : ""}</span></div>
            <div class="sk-mbtns">
              {!debt && left > 0 && !ds.mortgaged && !full && <>
                <button class="btn small" disabled={cash < D.resCost || box.res <= 0} onClick={() => send({ type: "build", district: d, res: 1, ind: 0 })} data-testid={`res-${d}`}>+Res {money(D.resCost)}</button>
                <button class="btn small" disabled={cash < D.indCost || box.ind <= 0} onClick={() => send({ type: "build", district: d, res: 0, ind: 1 })} data-testid={`ind-${d}`}>+Ind {money(D.indCost)}</button>
              </>}
              {!debt && legalSpecials(v, me, d).map((k) => <button key={k} class="btn small primary" onClick={() => send({ type: "special", district: d, kind: k })}>{SPECIAL_NAME[k]} {money(k === "tower" ? 7_000_000 : k === "stadium" ? 2_000_000 : D.skyscraper)}</button>)}
              {!debt && ds.hazard && <button class="btn small" disabled={cash < HAZARD_SIZE[ds.hazard] * HAZARD_REMOVAL_PER_BLOCK} onClick={() => send({ type: "removeHazard", district: d })}>Clear {PIECE_NAME[ds.hazard].toLowerCase()} {money(HAZARD_SIZE[ds.hazard] * HAZARD_REMOVAL_PER_BLOCK)}</button>}
              {!ds.mortgaged ? <button class="btn small ghost" onClick={() => send({ type: "mortgage", district: d })} data-testid={`mort-${d}`}>Mortgage +{money(rentValue(v, d))}</button>
                : !debt && <button class="btn small ghost" disabled={cash < ds.mortgaged} onClick={() => send({ type: "unmortgage", district: d })}>Buy back {money(ds.mortgaged)}</button>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function DistrictPicker({ ds, onPick, label, testid }: { ds: number[]; onPick: (d: number) => void; label: (d: number) => string; testid: string }) {
  return (
    <ul class="sk-dpick" data-testid={testid}>
      {ds.map((d) => <li key={d}><button class="btn small" onClick={() => onPick(d)} data-district={d}><span class="sk-dot" style={{ background: gColor(d) }} />{dName(d)} <small>{label(d)}</small></button></li>)}
    </ul>
  );
}

export function Decision({ v, me, names, send, onDeal }: { v: PlayerView; me: number | null; names: Names; send: (a: Action) => void; onDeal: () => void }) {
  const p = v.pending;
  const [piece, setPiece] = useState<PieceKind | null>(null);
  const key = p ? `${v.version}` : "";
  useEffect(() => { setPiece(null); }, [key]);
  if (!p) return null;
  const mineTurn = me !== null && p.kind !== "auction" && p.kind !== "deal" && p.seat === me;
  if (!mineTurn) return <div class="sk-decision waiting"><p>{waitingText(p, names)}</p></div>;
  const pl = v.players[me];
  const owner = (d: number) => { const o = v.districts[d].owner; return o === null ? "unowned" : names.who(o); };
  switch (p.kind) {
    case "roll":
      return (
        <div class="sk-decision">
          {pl.inLockup ? <>
            <p>You are in the Lockup (try {pl.lockupTries + 1} of 3).</p>
            <div class="btn-row">
              <button class="btn primary big" onClick={() => send({ type: "roll" })} data-testid="roll">Roll for doubles</button>
              <button class="btn" disabled={pl.cash < LOCKUP_FINE} onClick={() => send({ type: "payFine" })} data-testid="pay-fine">Pay {money(LOCKUP_FINE)}</button>
              {pl.exitCards > 0 && <button class="btn" onClick={() => send({ type: "useCard" })}>Use your card</button>}
            </div>
          </> : <>
            <p>{v.again ? "Doubles! Roll again." : "Your turn."}</p>
            <button class="btn primary big" onClick={() => send({ type: "roll" })} data-testid="roll">Roll the dice</button>
          </>}
        </div>
      );
    case "buyOffer": {
      const D = DISTRICTS[p.district];
      return (
        <div class="sk-decision">
          <p><DistrictChip d={p.district} /> is for sale. Land rent {money(D.land)}, up to {money(D.rent[7])} with 8 blocks.</p>
          <div class="btn-row">
            <button class="btn primary big" disabled={pl.cash < p.price} onClick={() => send({ type: "buy" })} data-testid="buy">Buy for {money(p.price)}</button>
            <button class="btn big" onClick={() => send({ type: "decline" })} data-testid="decline">Auction it</button>
          </div>
        </div>
      );
    }
    case "auctionPick": {
      const open = v.districts.map((x, i) => (x.owner === null ? i : -1)).filter((i) => i >= 0);
      return (
        <div class="sk-decision">
          <p>Auction space: choose an unowned district to put up for auction.</p>
          <DistrictPicker ds={open} testid="pick-list" label={(d) => money(DISTRICTS[d].price)} onPick={(d) => send({ type: "pick", district: d })} />
          <button class="btn ghost" onClick={() => send({ type: "skip" })} data-testid="skip">Skip</button>
        </div>
      );
    }
    case "planning": {
      const plans = legalPlans(v, me, p);
      const pieces = [...new Set(plans.map((x) => x.piece))];
      const cur = piece && pieces.includes(piece) ? piece : pieces.length === 1 ? pieces[0] : null;
      return (
        <div class="sk-decision">
          <p>Planning permission: {p.anyOwner ? "build this hazard on any district without a bonus building." : "a hazard on a rival's (or unowned) district, or a bonus building on yours (or an unowned one)."}</p>
          <div class="btn-row">{pieces.map((x) => <button key={x} class={`btn small${cur === x ? " primary" : ""}`} onClick={() => setPiece(x)} data-testid={`piece-${x}`}><PieceIcon piece={x} /> {PIECE_NAME[x]}</button>)}</div>
          {cur && <DistrictPicker ds={plans.filter((x) => x.piece === cur).map((x) => x.district)} testid="plan-list" label={owner} onPick={(d) => send({ type: "plan", district: d, piece: cur })} />}
        </div>
      );
    }
    case "cardPick": {
      const ts = cardTargets(v, me, p.task);
      const what = { repossess: `Choose a district to sell to the bank for ${money(p.amount)}.`, inherit: `Choose an unowned district to inherit (tax ${money(p.amount)}).`, steal: "Choose a rival's district to take over.", freeBlock: "Choose a district for your free residential block.", earthquake: "Choose a rival's bonus building to knock down." }[p.task];
      return (
        <div class="sk-decision">
          <p>{what}</p>
          <DistrictPicker ds={ts} testid="card-list" label={owner} onPick={(d) => send({ type: "choose", district: d })} />
        </div>
      );
    }
    case "taxi":
      return (
        <div class="sk-decision">
          <p>You rolled {p.total}. Take a cab? Move up to 2 spaces more or fewer (uses the card).</p>
          <div class="btn-row">{[-2, -1, 0, 1, 2].filter((x) => p.total + x >= 1).map((x) => <button key={x} class={`btn${x === 0 ? " primary" : ""}`} onClick={() => send({ type: "taxi", steps: x })} data-testid={`taxi-${x}`}>{x === 0 ? `Move ${p.total}` : `${x > 0 ? "+" : ""}${x} → ${p.total + x}`}</button>)}</div>
        </div>
      );
    case "rentDue":
      return (
        <div class="sk-decision">
          <p>You owe {names.who(p.to)} <b>{money(p.amount)}</b> rent for {dName(p.district)}.</p>
          <div class="btn-row">
            <button class="btn primary" onClick={() => send({ type: "usePass" })} data-testid="use-pass">Use the rent pass</button>
            <button class="btn" onClick={() => send({ type: "payRent" })} data-testid="pay-rent">Pay</button>
          </div>
        </div>
      );
    case "railroadJump": {
      const ts = v.districts.map((x, i) => (x.railroad && i !== p.from ? i : -1)).filter((i) => i >= 0);
      return (
        <div class="sk-decision">
          <p>Railroad! Jump to another railroad district?</p>
          <DistrictPicker ds={ts} testid="jump-list" label={(d) => (v.districts[d].owner === null ? "unowned" : v.districts[d].owner === me ? "yours" : `rent ${money(rentValue(v, d))}`)} onPick={(d) => send({ type: "jump", district: d })} />
          <button class="btn ghost" onClick={() => send({ type: "skip" })} data-testid="skip">Stay here</button>
        </div>
      );
    }
    case "raiseFunds":
      return (
        <div class="sk-decision debt">
          <p>You owe <b>{money(p.owed)}</b> but have {money(pl.cash)}. Mortgage districts (or make a deal) to raise the rest.</p>
          <ManageList v={v} me={me} send={send} debt />
          {v.roll.deals < DEALS_PER_ROLL && <button class="btn" onClick={onDeal}>Make a deal</button>}
        </div>
      );
    case "build": {
      const r = v.roll;
      const free = v.districts.map((x, i) => (x.railroad ? -1 : i)).filter((i) => i >= 0);
      return (
        <div class="sk-decision" data-testid="build-phase">
          <div class="sk-buildbar">
            {!r.pressed ? <button class="btn primary" onClick={() => send({ type: "pressBuild" })} data-testid="press-build">Press Build</button>
              : <span class="sk-buildres" data-testid="build-result">{r.result ? (r.result.kind === "railroad" ? "Build: railroad" : `Build: ${r.result.blocks} block${r.result.blocks > 1 ? "s" : ""}`) : "Build"}{r.blocksLeft > 0 && ` · ${r.blocksLeft} left`}</span>}
            <button class="btn big" onClick={() => send({ type: "endTurn" })} data-testid="end-turn">{v.again && !pl.inLockup ? "Roll again" : "End turn"}</button>
          </div>
          {r.railroadsLeft > 0 && v.supply.railroads > 0 && <>
            <p>Lay a railroad on any district:</p>
            <DistrictPicker ds={free} testid="rail-list" label={owner} onPick={(d) => send({ type: "railroad", district: d })} />
          </>}
          <ManageList v={v} me={me} send={send} debt={false} />
          {r.deals < DEALS_PER_ROLL && v.players.some((q, i) => i !== me && q.alive) && <button class="btn ghost" onClick={onDeal} data-testid="make-deal">Make a deal</button>}
        </div>
      );
    }
  }
  return null;
}

/** Facts about one district for the info panel. */
export function DistrictInfo({ v, d, names, onClose }: { v: PlayerView; d: number; names: Names; onClose: () => void }) {
  const D = DISTRICTS[d];
  const ds = v.districts[d];
  const n = ds.hazard ? ds.ind : ds.res + ds.ind;
  return (
    <div class="sk-dinfo" role="dialog" aria-label={D.name} data-testid="district-info">
      <header style={{ background: GROUPS[D.group].color }}><b>{D.name}</b><span>{GROUPS[D.group].name}</span><button class="btn small ghost" onClick={onClose} aria-label="Close">✕</button></header>
      <p>{ds.owner === null ? `Unowned · price ${money(D.price)}` : `Owner: ${names.who(ds.owner)}`}{ds.mortgaged ? ` · mortgaged (${money(ds.mortgaged)})` : ""}</p>
      <p>Rent now <b>{money(rentValue(v, d))}</b> · {ds.res} residential, {ds.ind} industrial{ds.hazard ? ` · ${PIECE_NAME[ds.hazard]} (residential worthless)` : ""}{ds.bonus ? ` · ${PIECE_NAME[ds.bonus]}` : ""}{ds.railroad ? " · railroad" : ""}{ds.stadium ? " · stadium" : ""}{ds.skyscraper ? " · skyscraper" : ""}{ds.tower ? " · Skyline Tower" : ""}</p>
      <table class="sk-rent"><tbody>
        <tr><th>Land</th>{[1, 2, 3, 4, 5, 6, 7, 8].map((k) => <th key={k}>{k}</th>)}</tr>
        <tr><td class={n === 0 ? "cur" : ""}>{money(D.land)}</td>{D.rent.map((r, i) => <td key={i} class={n === i + 1 ? "cur" : ""}>{money(r)}</td>)}</tr>
      </tbody></table>
      <p class="small muted">Residential {money(D.resCost)} · industrial {money(D.indCost)} · skyscraper {money(D.skyscraper)}</p>
    </div>
  );
}

export { timedEndsAt };
