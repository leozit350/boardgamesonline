import {
  DEALS_PER_TURN, DEAL_MS, DEEDS, STOCK_CARDS, TRAVEL_CARDS, UNMORTGAGE_FEE, buildPlan, groupDeeds, liquidation, ownedBy, ownsCity, rentValue, sellStep, utilityMult,
  type Action, type Deal, type DealInput, type Level, type Pending, type PlayerView,
} from "@bgo/three-tiers-engine";
import { useEffect, useState } from "preact/hooks";
import type { GameController } from "../game/controller";
import { BUILD_LABEL, BUILD_NAME, LEVEL_NAME, SEAT_COLORS, deedColor, deedName, money, spaceName, type Names } from "./fmt";

type Send = (a: Action) => void;

export function waitingText(p: Pending, names: Names): string {
  if (p.kind === "deal") return `${names.who(p.deal.to)} ${names.v(p.deal.to, "are", "is")} looking at a trade offer…`;
  const w = names.who(p.seat);
  switch (p.kind) {
    case "roll": return `${w} ${names.v(p.seat, "are", "is")} about to roll…`;
    case "buy": return `${w} ${names.v(p.seat, "are", "is")} deciding whether to buy ${deedName(p.deed)}…`;
    case "elevator": return `${w} ${names.v(p.seat, "are", "is")} choosing a level…`;
    case "pick": return `${w} ${names.v(p.seat, "are", "is")} choosing a destination…`;
    case "gamble": return `${w} ${names.v(p.seat, "are", "is")} gambling…`;
    case "foreclose": return `${w} ${names.v(p.seat, "are", "is")} choosing a property to foreclose on…`;
    case "raise": return `${w} must raise ${money(p.owed)}…`;
  }
}

/** Compact rent table of a deed with the current level highlighted. */
export function DeedCard({ v, d, names, onClose }: { v: PlayerView; d: number; names: Names; onClose: () => void }) {
  const D = DEEDS[d];
  const pr = v.props[d];
  const col = deedColor(d);
  return (
    <div class="tt-dinfo" data-testid="deed-info">
      <header style={{ background: col }}><b>{D.name}</b><span>{D.kind === "city" ? D.city : D.kind === "transport" ? D.group : "utility"} · level {D.level} · {money(D.price)}</span><button class="btn small" onClick={onClose}>Close</button></header>
      <p>{pr.owner === null ? "Owned by the bank: land here to buy it." : <>Owned by <b style={{ color: SEAT_COLORS[pr.owner] }}>{names.who(pr.owner)}</b>{pr.mortgaged ? " (mortgaged: no rent)" : ""}.</>} Mortgage value {money(D.mortgage)}.</p>
      {D.kind === "city" && (
        <table class="tt-rent"><thead><tr><th>Unbuilt</th><th>Gas</th><th>1 mall</th><th>2 malls</th><th>1 sky</th><th>2 sky</th></tr></thead>
          <tbody><tr>{D.rent.map((r, i) => <td key={i} class={pr.owner !== null && pr.b === i ? "cur" : ""}>{money(r)}</td>)}</tr></tbody></table>
      )}
      {D.kind === "city" && <p class="muted small">Unbuilt rent doubles when one player owns every {D.city} property in play. Gas {money(D.gasCost)} · mall {money(D.mallCost)} · skyscraper {money(D.skyCost)}.</p>}
      {D.kind === "transport" && <p class="muted small">Fare with 1 / 2 / 3 / 4 {D.group} companies owned: {D.rent.map(money).join(" / ")}.</p>}
      {D.kind === "utility" && <p class="muted small">The lander rolls the dice and pays 10 times the roll, or 20 times if the owner holds both utilities{pr.owner !== null ? ` (now ${utilityMult(v, d)}x)` : ""}.</p>}
      {D.kind !== "utility" && pr.owner !== null && !pr.mortgaged && <p class="small">Rent now: <b>{money(rentValue(v, d))}</b></p>}
    </div>
  );
}

function Countdown({ ctrl, endsAt, total }: { ctrl: GameController; endsAt: number; total: number }) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 250); return () => clearInterval(t); }, []);
  const left = Math.max(0, endsAt - ctrl.now());
  return (
    <div class={`tt-clock${left < 10_000 ? " warn" : ""}`} role="timer" aria-label="Time left">
      <div class="tt-clock-bar" style={{ width: `${Math.min(100, (left / total) * 100)}%` }} /><b>{Math.ceil(left / 1000)} s</b>
    </div>
  );
}

function OfferList({ o, names }: { o: { deeds: number[]; cash: number }; names: Names }) {
  void names;
  return (
    <ul class="tt-offer">
      {o.deeds.map((d) => <li key={d}><span class="tt-chip" style={{ background: deedColor(d) }} /> {deedName(d)}{v0(d)}</li>)}
      {o.cash > 0 && <li>{money(o.cash)} cash</li>}
      {o.deeds.length === 0 && o.cash === 0 && <li class="muted">nothing</li>}
    </ul>
  );
}
const v0 = (d: number) => <small class="muted"> · {money(DEEDS[d].price)}</small>;

/** A trade offer for me (accept / reject) or one of mine (cancel). */
export function DealPanel({ ctrl, v, deal, names }: { ctrl: GameController; v: PlayerView; deal: Deal; names: Names }) {
  const me = v.viewer;
  void v;
  return (
    <div class="tt-dealbox" data-testid="deal-panel">
      <header><span class="tt-kicker">Trade offer</span><span>{names.who(deal.from)} → {names.who(deal.to)}</span></header>
      <Countdown ctrl={ctrl} endsAt={deal.endsAt} total={DEAL_MS} />
      <div class="tt-dealcols">
        <div><h4>{names.who(deal.from)} {names.v(deal.from, "give", "gives")}</h4><OfferList o={deal.give} names={names} /></div>
        <div><h4>{names.who(deal.to)} {names.v(deal.to, "give", "gives")}</h4><OfferList o={deal.get} names={names} /></div>
      </div>
      {me === deal.to && <div class="btn-row"><button class="btn primary" data-testid="deal-accept" onClick={() => ctrl.send({ type: "accept" })}>Accept</button><button class="btn" data-testid="deal-reject" onClick={() => ctrl.send({ type: "reject" })}>Turn down</button></div>}
      {me === deal.from && <div class="btn-row"><button class="btn" onClick={() => ctrl.send({ type: "cancel" })}>Withdraw</button></div>}
      {me !== deal.to && me !== deal.from && <p class="muted small">Waiting for {names.who(deal.to)}…</p>}
    </div>
  );
}

/** Build / sell / mortgage controls for my properties (only at the start of my turn, or while raising cash). */
export function ManagePanel({ v, me, send, mode, onInfo }: { v: PlayerView; me: number; send: Send; mode: "manage" | "raise" | "view"; onInfo: (d: number) => void }) {
  const mine = ownedBy(v, me).sort((a, b) => DEEDS[a].level - DEEDS[b].level || DEEDS[a].city.localeCompare(DEEDS[b].city));
  if (mine.length === 0) return <p class="muted small">You own no properties yet.</p>;
  const cash = v.players[me].cash;
  return (
    <ul class="tt-manage" data-testid="manage">
      {mine.map((d) => {
        const D = DEEDS[d];
        const pr = v.props[d];
        const btns: preact.JSX.Element[] = [];
        if (mode === "manage" && D.kind === "city" && !pr.mortgaged) {
          for (const to of [1, 2, 3, 4, 5] as const) {
            const plan = buildPlan(v, me, d, to);
            if (!plan.ok) continue;
            const label = to === 1 ? "Gas station" : to === 2 ? "Mall" : to === 3 ? "2nd mall" : to === 4 ? (pr.b < 3 ? "Skyscraper (skip malls)" : "Skyscraper") : "2nd skyscraper";
            btns.push(<button key={`b${to}`} class="btn small" disabled={plan.cost > cash} data-testid={`build-${d}-${to}`} onClick={() => send({ type: "build", deed: d, to })}>{label} {money(plan.cost)}</button>);
          }
        }
        const st = mode === "view" ? null : sellStep(d, pr.b);
        if (st) btns.push(<button key="sell" class="btn small ghost" data-testid={`sell-${d}`} onClick={() => send({ type: "sell", deed: d })}>Sell back +{money(st.refund)}</button>);
        else if (!pr.mortgaged && mode !== "view") btns.push(<button key="mort" class="btn small ghost" data-testid={`mortgage-${d}`} onClick={() => send({ type: "mortgage", deed: d })}>Mortgage +{money(D.mortgage)}</button>);
        if (pr.mortgaged && mode === "manage") btns.push(<button key="unm" class="btn small" disabled={cash < D.mortgage + UNMORTGAGE_FEE} onClick={() => send({ type: "unmortgage", deed: d })}>Lift mortgage {money(D.mortgage + UNMORTGAGE_FEE)}</button>);
        return (
          <li key={d}>
            <div class="tt-mhead">
              <button class="tt-mname" onClick={() => onInfo(d)}><span class="tt-chip" style={{ background: deedColor(d) }} /> {deedName(d)}</button>
              <span class="muted small">L{D.level} · {pr.mortgaged ? "mortgaged" : D.kind === "city" ? BUILD_LABEL[pr.b] : ""}{D.kind === "city" && ownsCity(v, me, d) ? " · full city" : ""}</span>
            </div>
            {btns.length > 0 && <div class="tt-mbtns">{btns}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export function DealComposer({ v, me, names, onSend, onClose }: { v: PlayerView; me: number; names: Names; onSend: Send; onClose: () => void }) {
  const others = v.players.map((p, s) => (p.alive && s !== me ? s : -1)).filter((s) => s >= 0);
  const [to, setTo] = useState(others[0] ?? -1);
  const [give, setGive] = useState<number[]>([]);
  const [get, setGet] = useState<number[]>([]);
  const [giveCash, setGiveCash] = useState("0");
  const [getCash, setGetCash] = useState("0");
  const toggle = (xs: number[], set: (x: number[]) => void, d: number) => set(xs.includes(d) ? xs.filter((x) => x !== d) : [...xs, d]);
  const mine = ownedBy(v, me);
  const theirs = to >= 0 ? ownedBy(v, to) : [];
  const gc = Math.max(0, Math.min(v.players[me].cash, Math.floor(Number(giveCash) || 0)));
  const rc = to >= 0 ? Math.max(0, Math.min(v.players[to].cash, Math.floor(Number(getCash) || 0))) : 0;
  const ok = to >= 0 && give.length + get.length > 0;
  const submit = () => {
    const deal: DealInput = { to, give: { deeds: give, cash: gc }, get: { deeds: get, cash: rc } };
    onSend({ type: "propose", deal });
    onClose();
  };
  const list = (ds: number[], sel: number[], set: (x: number[]) => void) => (
    <ul class="tt-pick">
      {ds.map((d) => <li key={d}><label><input type="checkbox" checked={sel.includes(d)} onChange={() => toggle(sel, set, d)} /> <span class="tt-chip" style={{ background: deedColor(d) }} /> {deedName(d)}{v.props[d].mortgaged ? " (mortgaged)" : ""}{v.props[d].b ? ` · ${BUILD_NAME[v.props[d].b]}` : ""}</label></li>)}
      {ds.length === 0 && <li class="muted small">No properties</li>}
    </ul>
  );
  return (
    <div class="tt-modal" role="dialog" aria-label="Offer a trade" data-testid="deal-composer">
      <div class="tt-modal-in">
        <h3>Offer a trade</h3>
        <div class="row"><span>With</span><select value={to} onChange={(e) => { setTo(Number((e.target as HTMLSelectElement).value)); setGet([]); }} aria-label="Trade partner">{others.map((s) => <option key={s} value={s}>{names.name(s)}</option>)}</select></div>
        <div class="tt-dealcols">
          <div><h4>You give</h4>{list(mine, give, setGive)}<input type="number" min="0" value={giveCash} onInput={(e) => setGiveCash((e.target as HTMLInputElement).value)} aria-label="Cash you give" /></div>
          <div><h4>You get</h4>{list(theirs, get, setGet)}<input type="number" min="0" value={getCash} onInput={(e) => setGetCash((e.target as HTMLInputElement).value)} aria-label="Cash you get" /></div>
        </div>
        <p class="muted small">Buildings stay on traded properties; a mortgaged property stays mortgaged (the new owner lifts it later for its value + {money(UNMORTGAGE_FEE)}). They have {DEAL_MS / 1000} seconds to answer; you may offer {DEALS_PER_TURN} trades per turn.</p>
        <div class="btn-row"><button class="btn primary" disabled={!ok} data-testid="deal-send" onClick={submit}>Send offer</button><button class="btn" onClick={onClose}>Cancel</button></div>
      </div>
    </div>
  );
}

/** The decision area for the seat on turn. `me` is null for spectators. */
export function Decision({ v, me, names, send, onDeal, onInfo }: { v: PlayerView; me: number | null; names: Names; send: Send; onDeal: () => void; onInfo: (d: number) => void }) {
  const p = v.pending;
  if (!p) return <div class="tt-decision waiting"><p>…</p></div>;
  if (p.kind === "deal") return <div class="tt-decision waiting"><p>{waitingText(p, names)}</p></div>;
  if (me === null || p.seat !== me) return <div class="tt-decision waiting"><p>{waitingText(p, names)}</p></div>;
  const cash = v.players[me].cash;
  switch (p.kind) {
    case "roll": {
      const inLine = v.players[me].line !== null;
      return (
        <div class="tt-decision" data-testid="decision-roll">
          <span class="tt-kicker">{v.turnRolled ? "Roll again" : "Your turn"}</span>
          {inLine && <p class="small">You are in the Rental Car line: roll doubles to leave, or you move on your third turn.</p>}
          <div class="tt-actionrow">
            <button class="btn primary big" data-testid="roll" onClick={() => send({ type: "roll" })}>{v.turnRolled ? "Roll again" : inLine ? "Roll for doubles" : "Roll the dice"}</button>
            {!v.turnRolled && ownedBy(v, me).length + v.players.length > 0 && v.deals < DEALS_PER_TURN && <button class="btn" data-testid="open-deal" onClick={onDeal}>Offer a trade</button>}
          </div>
          {!v.turnRolled && ownedBy(v, me).length > 0 && <><h4 class="tt-sub">Your properties (build, sell, mortgage before you roll)</h4><ManagePanel v={v} me={me} send={send} mode="manage" onInfo={onInfo} /></>}
          {v.turnRolled && <p class="muted small">Doubles! No building or trading until your next turn.</p>}
        </div>
      );
    }
    case "buy": {
      const D = DEEDS[p.deed];
      return (
        <div class="tt-decision" data-testid="decision-buy">
          <span class="tt-kicker">{p.half ? "Half price" : "For sale"}</span>
          <p><span class="tt-chip" style={{ background: deedColor(p.deed) }} /> <b>{deedName(p.deed)}</b> · level {D.level} · {money(p.price)}{p.half && <small class="muted"> (list {money(D.price)})</small>}</p>
          <div class="tt-actionrow"><button class="btn primary big" data-testid="buy" onClick={() => send({ type: "buy" })}>Buy for {money(p.price)}</button><button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>Pass</button></div>
          <p class="muted small">You have {money(cash)}. A property you pass on stays with the bank (no auctions).</p>
          <button class="btn small ghost" onClick={() => onInfo(p.deed)}>Show rents</button>
        </div>
      );
    }
    case "elevator":
      return (
        <div class="tt-decision" data-testid="decision-elevator">
          <span class="tt-kicker">Elevator</span>
          <p>You must change levels. Where to?</p>
          <div class="tt-actionrow">{p.options.map((l) => <button key={l} class="btn primary" data-testid={`elevator-${l}`} onClick={() => send({ type: "elevator", level: l as Level })}>Level {l} <small>{LEVEL_NAME[l]}</small></button>)}</div>
        </div>
      );
    case "pick":
      return (
        <div class="tt-decision" data-testid="decision-pick">
          <span class="tt-kicker">{p.why === "travel" ? "Travel" : p.why === "level1Half" ? "Real estate liquidation" : "Transportation deal"}</span>
          <p>{p.why === "travel" ? "Choose your destination (or click a highlighted space on the board)." : "Move to a property: if it is for sale you may buy it at half price."}</p>
          <ul class="tt-picklist">{p.options.map((t, i) => {
            const sp = spaceName(t.level, t.idx);
            return <li key={i}><button class="btn small" data-testid={`pick-${i}`} onClick={() => send({ type: "go", pick: i })}>L{t.level} · {sp}</button></li>;
          })}</ul>
        </div>
      );
    case "gamble":
      return (
        <div class="tt-decision" data-testid="decision-gamble">
          <span class="tt-kicker">{p.at === "vegas" ? "Las Vegas" : "Atlantic City"}</span>
          <p>Roll {p.rolls === 0 ? "at least once (up to 3 times)" : `again (${p.rolls} of 3 so far)`}: even wins, odd loses. Losses go to the bank.</p>
          <p class="tt-net">Running total: <b class={p.net >= 0 ? "good" : "bad"}>{p.net >= 0 ? "+" : ""}{money(p.net)}</b> (settled when you stop)</p>
          <div class="tt-actionrow">
            <button class="btn" data-testid="gamble-10" onClick={() => send({ type: "gamble", mult: 10 })}>Bet 10× the dice</button>
            <button class="btn primary" data-testid="gamble-100" onClick={() => send({ type: "gamble", mult: 100 })}>Bet 100× the dice</button>
            {p.rolls >= 1 && <button class="btn ghost" data-testid="gamble-stop" onClick={() => send({ type: "stop" })}>Stop and settle</button>}
          </div>
        </div>
      );
    case "foreclose":
      return (
        <div class="tt-decision" data-testid="decision-foreclose">
          <span class="tt-kicker">Foreclosure</span>
          <p>Claim a mortgaged property by paying its mortgage value to the bank.</p>
          <ul class="tt-picklist">{p.options.map((d) => <li key={d}><button class="btn small" onClick={() => send({ type: "foreclose", deed: d })}>{deedName(d)} · {money(DEEDS[d].mortgage)}</button></li>)}</ul>
          <button class="btn ghost" onClick={() => send({ type: "skip" })}>No thanks</button>
        </div>
      );
    case "raise": {
      const short = Math.max(0, p.owed - cash);
      return (
        <div class="tt-decision debt" data-testid="decision-raise">
          <span class="tt-kicker">You owe {money(p.owed)}</span>
          <p>You have {money(cash)}; raise {money(short)} more by selling buildings back (half price) and mortgaging properties. Everything you could raise: {money(liquidation(v, me))}.</p>
          <ManagePanel v={v} me={me} send={send} mode="raise" onInfo={onInfo} />
          {v.deals < DEALS_PER_TURN && <button class="btn small" onClick={onDeal}>Offer a trade</button>}
        </div>
      );
    }
  }
}

export { STOCK_CARDS, TRAVEL_CARDS, groupDeeds };
