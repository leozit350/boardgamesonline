import {
  CARDS, COMPANIES, COMPANY_IDS, DARE_NAMES, DEEDS, DEED_IDS, DEED_AUCTION_START, HOUSE_RULES, MINIGAMES, SPACES, TROPHIES, TROPHY_AUCTION_START,
  TROPHY_PRICE, TROPHY_REDEEM_COST, legalActions, lowestPrice, pillAmount, unmortgageCost, mortgageValue,
  type Action, type CompanyId, type DeedId, type Pending, type PlayerView,
} from "@bgo/some-up-ship-engine";
import { useEffect, useState } from "preact/hooks";
import { itemName, money, plural } from "./fmt";

type Send = (a: Action) => void;

/** Integer picker: number box, slider and quick buttons. */
function Amount({ value, min, max, onChange, label, step = 1 }: { value: number; min: number; max: number; onChange: (n: number) => void; label: string; step?: number }) {
  const clampV = (n: number) => Math.max(min, Math.min(max, Math.round(n)));
  return (
    <div class="amt">
      <input type="number" inputMode="numeric" aria-label={label} min={min} max={max} value={value} onInput={(e) => { const n = Number((e.target as HTMLInputElement).value); if (Number.isFinite(n)) onChange(clampV(n)); }} />
      {max > min && <input type="range" aria-label={`${label} slider`} min={min} max={max} step={step} value={value} onInput={(e) => onChange(clampV(Number((e.target as HTMLInputElement).value)))} />}
      {max > min && <span class="amt-q"><button type="button" class="btn small ghost" onClick={() => onChange(clampV(Math.max(min, Math.floor(max / 2))))}>½</button><button type="button" class="btn small ghost" onClick={() => onChange(max)}>Max</button></span>}
    </div>
  );
}

function useNum(init: number, deps: unknown[]): [number, (n: number) => void] {
  const [n, setN] = useState(init);
  useEffect(() => setN(init), deps); // eslint-disable-line react-hooks/exhaustive-deps
  return [n, setN];
}

function BuyShares({ v, me, co, price, send, verb = "Buy" }: { v: PlayerView; me: number; co: CompanyId; price: number; send: Send; verb?: string }) {
  const max = Math.max(0, Math.min(v.supplyLeft[co], Math.floor(v.players[me].cash / price)));
  const [n, setN] = useNum(Math.min(max, Math.max(1, Math.floor(max / 4))), [co, max]);
  if (max < 1) return <p class="hint">You can't afford any {COMPANIES[co].short} shares at {money(price)}.</p>;
  return (
    <div class="buy-row">
      <Amount value={n} min={1} max={max} onChange={setN} label={`${COMPANIES[co].short} shares`} />
      <button class="btn primary" data-testid="buy" onClick={() => send({ type: "buyShares", company: co, shares: n })}>{verb} {plural(n, "share")} · {money(n * price)}</button>
    </div>
  );
}


function Opponents({ v, me, names, mode, max, value, onChange }: { v: PlayerView; me: number; names: string[]; mode: "one" | "oneOrAll" | "any"; max: number; value: number[]; onChange: (s: number[]) => void }) {
  const others = v.players.map((_, i) => (me + i) % v.numPlayers).filter((s) => s !== me);
  const all = others.length > 1 && mode !== "one" && others.length <= max;
  return (
    <div class="opps" role="group" aria-label="Opponents">
      {others.map((s) => {
        const on = value.includes(s);
        const click = () => {
          if (mode === "any") {
            const nx = on ? value.filter((x) => x !== s) : [...value, s];
            if (nx.length <= max) onChange(nx);
          } else onChange([s]);
        };
        return <button key={s} type="button" class={`btn small${on ? " primary" : ""}`} aria-pressed={on} onClick={click}>{names[s]} <small>({money(v.players[s].cash)})</small></button>;
      })}
      {all && mode === "oneOrAll" && <button type="button" class={`btn small${value.length === others.length ? " primary" : ""}`} aria-pressed={value.length === others.length} onClick={() => onChange(others)}>Everyone</button>}
    </div>
  );
}

function Manage({ v, me, pre, send, names, forced }: { v: PlayerView; me: number; pre: boolean; send: Send; names: string[]; forced?: boolean }) {
  const p = v.players[me];
  const held = COMPANY_IDS.filter((c) => p.shares[c] > 0);
  const [co, setCo] = useState<CompanyId | null>(held[0] ?? null);
  const c = co && p.shares[co] > 0 ? co : held[0] ?? null;
  const [n, setN] = useNum(c ? p.shares[c] : 0, [c, c ? p.shares[c] : 0]);
  const own = DEED_IDS.filter((d) => v.deeds[d].owner === me);
  const price = c ? (forced ? lowestPrice(c) : v.prices[c]) : 0;
  return (
    <div class="manage">
      {(pre || forced) && held.length > 0 && c && (
        <div class="m-sec">
          <h4>{forced ? "Sell shares (forced: lowest price)" : "Sell shares"}</h4>
          <div class="co-pick">
            {held.map((h) => <button key={h} type="button" class={`co-btn${h === c ? " on" : ""}`} style={{ "--cc": COMPANIES[h].color }} onClick={() => setCo(h)}>{COMPANIES[h].short} <small>{p.shares[h]}</small></button>)}
          </div>
          <div class="buy-row">
            <Amount value={Math.min(n, p.shares[c])} min={1} max={p.shares[c]} onChange={setN} label="Shares to sell" />
            <button class="btn" data-testid="sell" onClick={() => send({ type: "sellStock", company: c, shares: Math.min(n, p.shares[c]) })}>Sell · {money(Math.min(n, p.shares[c]) * price)}</button>
          </div>
        </div>
      )}
      {own.length > 0 && (
        <div class="m-sec">
          <h4>Property</h4>
          {own.map((d) => <DeedRow key={d} v={v} me={me} d={d} send={send} forced={!!forced} />)}
        </div>
      )}
      {!forced && p.hocked.length > 0 && (
        <div class="m-sec">
          <h4>Hocked trophies</h4>
          {p.hocked.map((t) => <button key={t} class="btn small" disabled={p.cash < TROPHY_REDEEM_COST} onClick={() => send({ type: "redeem", trophy: t })}>Redeem {TROPHIES[t].name} · {money(TROPHY_REDEEM_COST)}</button>)}
        </div>
      )}
      {forced && p.trophies.some((t) => !p.hocked.includes(t)) && (
        <div class="m-sec">
          <h4>Hock a trophy ($1,000)</h4>
          <div class="btn-wrap">{p.trophies.filter((t) => !p.hocked.includes(t)).map((t) => <button key={t} class="btn small" onClick={() => send({ type: "hock", trophy: t })}>{TROPHIES[t].name}</button>)}</div>
        </div>
      )}
    </div>
  );
}

function DeedRow({ v, me, d, send, forced }: { v: PlayerView; me: number; d: DeedId; send: Send; forced: boolean }) {
  const st = v.deeds[d];
  const deed = DEEDS[d];
  const cash = v.players[me].cash;
  const maxB = Math.min(v.storiesLeft, Math.floor(cash / deed.perStory));
  const [k, setK] = useNum(1, [d, maxB]);
  return (
    <div class="deed-row">
      <span class="deed-name">{deed.name} <small>{st.stories}F{st.mortgaged ? " · mortgaged" : ""}</small></span>
      <span class="deed-acts">
        {!forced && !st.mortgaged && maxB >= 1 && <>
          <Amount value={Math.min(k, maxB)} min={1} max={maxB} onChange={setK} label={`Stories on ${deed.name}`} />
          <button class="btn small" onClick={() => send({ type: "build", deed: d, stories: Math.min(k, maxB) })}>Build · {money(Math.min(k, maxB) * deed.perStory)}</button>
        </>}
        {!st.mortgaged && <button class="btn small ghost" onClick={() => send({ type: "mortgage", deed: d })}>Mortgage +{money(mortgageValue(d, st.stories))}</button>}
        {!forced && st.mortgaged && <button class="btn small" disabled={cash < unmortgageCost(d, st.stories)} onClick={() => send({ type: "unmortgage", deed: d })}>Lift mortgage · {money(unmortgageCost(d, st.stories))}</button>}
      </span>
    </div>
  );
}

function Raid({ v, me, send, names }: { v: PlayerView; me: number; send: Send; names: string[] }) {
  const targets = v.players.filter((q) => q.seat !== me && COMPANY_IDS.some((c) => q.shares[c] > 0)).map((q) => q.seat);
  const [t, setT] = useState<number | null>(targets[0] ?? null);
  const tgt = t !== null && targets.includes(t) ? t : targets[0] ?? null;
  const theirs = tgt === null ? [] : COMPANY_IDS.filter((c) => v.players[tgt].shares[c] > 0);
  const [amt, setAmt] = useState<Partial<Record<CompanyId, number>>>({});
  useEffect(() => setAmt({}), [tgt]);
  const cash = v.players[me].cash;
  const picks = theirs.map((c) => ({ company: c, shares: Math.min(amt[c] ?? 0, v.players[tgt!].shares[c]) })).filter((x) => x.shares > 0);
  const cost = picks.reduce((a, x) => a + x.shares * lowestPrice(x.company), 0);
  const count = picks.reduce((a, x) => a + x.shares, 0);
  if (tgt === null) return <div class="m-sec raid"><h4>Corporate Raider</h4><p class="hint">Nobody has shares to raid yet. Keep the card for later.</p></div>;
  const spentElsewhere = (c: CompanyId) => cost - Math.min(amt[c] ?? 0, v.players[tgt].shares[c]) * lowestPrice(c);
  return (
    <div class="m-sec raid" data-testid="raid">
      <h4>Corporate Raider</h4>
      <p class="hint">Buy any of one opponent's shares at each company's lowest board price. The card is used up after one raid, so pick everything you want first.</p>
      <div class="opps">{targets.map((s) => <button key={s} type="button" class={`btn small${s === tgt ? " primary" : ""}`} aria-pressed={s === tgt} onClick={() => setT(s)}>{names[s]}</button>)}</div>
      {theirs.map((c) => {
        const held = v.players[tgt].shares[c];
        const max = Math.max(0, Math.min(held, Math.floor((cash - spentElsewhere(c)) / lowestPrice(c))));
        const val = Math.min(amt[c] ?? 0, max);
        return (
          <div key={c} class="raid-row">
            <span class="co-btn on" style={{ "--cc": COMPANIES[c].color }}>{COMPANIES[c].short} <small>{held} @ {money(lowestPrice(c))}</small></span>
            {max >= 1 ? <Amount value={val} min={0} max={max} onChange={(n) => setAmt({ ...amt, [c]: n })} label={`${COMPANIES[c].short} shares to raid`} /> : <small class="hint">can't afford</small>}
          </div>
        );
      })}
      <div class="d-main">
        <button class="btn primary" data-testid="raid-go" disabled={count === 0 || cost > cash} onClick={() => send({ type: "raid", target: tgt, purchases: picks })}>
          {count === 0 ? "Pick shares to raid" : `Raid ${plural(count, "share")} · ${money(cost)}`}
        </button>
      </div>
    </div>
  );
}

function Stake({ cash, value, onChange }: { cash: number; value: number; onChange: (n: number) => void }) {
  return <label class="stake"><span>Stake</span><Amount value={value} min={1} max={Math.max(1, cash)} onChange={onChange} label="Stake" step={50} /></label>;
}

/** What the player on the clock must decide. */
export function Decision({ v, me, names, send, picking, setPicking }: { v: PlayerView; me: number | null; names: string[]; send: Send; picking: boolean; setPicking: (b: boolean) => void }) {
  const pend = v.pending;
  const [opps, setOpps] = useState<number[]>([]);
  const [stake, setStake] = useState(500);
  const [bid, setBid] = useState(0);
  const [manage, setManage] = useState(false);
  const pkey = pend ? `${pend.kind}:${pend.seat}:${v.turnCount}` : "";
  useEffect(() => { setOpps([]); setPicking(false); }, [pkey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (v.phase === "gameOver" || !pend) return null;
  const mine = me !== null && pend.seat === me;
  if (!mine) return <div class="sus-decision waiting" data-testid="waiting"><p>{waitingText(pend, names)}</p></div>;
  const p = v.players[me];
  const legal = legalActions(v, me);
  const can = (t: Action["type"]) => legal.some((a) => a.type === t);
  const sp = p.pos !== null ? SPACES[p.pos] : null;
  const body = ((): preact.JSX.Element => {
    switch (pend.kind) {
      case "preRoll":
      case "turnEnd": {
        const pre = pend.kind === "preRoll";
        return (
          <>
            <div class="d-main">
              {can("declare") && <button class="btn primary big declare" data-testid="declare" onClick={() => send({ type: "declare" })}>Declare victory ({money(p.worth)})</button>}
              {pre && (sp && sp.arrow === "both"
                ? <><button class="btn primary big" data-testid="roll" onClick={() => send({ type: "roll", dir: "ccw" })}>Roll ↺ back</button><button class="btn primary big" data-testid="roll-cw" onClick={() => send({ type: "roll", dir: "cw" })}>Roll ↻ forward</button></>
                : <button class="btn primary big" data-testid="roll" onClick={() => send({ type: "roll" })}>Roll the dice</button>)}
              {!pre && <button class="btn primary big" data-testid="end-turn" onClick={() => send({ type: "endTurn" })}>End turn</button>}
              <button class="btn ghost" aria-expanded={manage} onClick={() => setManage(!manage)}>{manage ? "Hide" : pre ? "Sell / build / mortgage" : "Build / mortgage"}</button>
            </div>
            {p.keepers.includes("raider") && <Raid v={v} me={me} send={send} names={names} />}
            {manage && <Manage v={v} me={me} pre={pre} send={send} names={names} />}
          </>
        );
      }
      case "company": {
        const co = COMPANIES[pend.company];
        return (
          <>
            <p>Buy shares of <b style={{ color: co.color }}>{co.name}</b> at <b>{money(v.prices[pend.company])}</b> each, or decline and draw a Hustle card.</p>
            <BuyShares v={v} me={me} co={pend.company} price={v.prices[pend.company]} send={send} />
            <div class="d-main"><button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>Decline · draw a Hustle card</button></div>
          </>
        );
      }
      case "meeting": {
        const co = COMPANIES[pend.company];
        return (
          <>
            <p><b>{co.name}</b> board meeting: buy 1 share at {money(v.prices[pend.company])}, then roll a die for bonus shares (roll × all your {co.short} shares).</p>
            <div class="d-main">
              <button class="btn primary big" data-testid="attend" disabled={!can("attend")} onClick={() => send({ type: "attend" })}>Attend · {money(v.prices[pend.company])}</button>
              <button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>Decline · draw a Hustle card</button>
            </div>
          </>
        );
      }
      case "deed": {
        const d = DEEDS[pend.deed];
        return (
          <>
            <p><b>{d.name}</b> is for sale for <b>{money(d.price)}</b>. Leases: {d.leases.map(money).join(" / ")}. If you decline it goes to auction (from {money(DEED_AUCTION_START)}).</p>
            <div class="d-main">
              <button class="btn primary big" data-testid="buy-deed" disabled={!can("buyDeed")} onClick={() => send({ type: "buyDeed" })}>Buy · {money(d.price)}</button>
              <button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>Decline · auction it</button>
            </div>
          </>
        );
      }
      case "trophyShop":
        return (
          <>
            <p>Trophy Shop: buy a trophy for {money(TROPHY_PRICE)}, or decline and it goes to auction (from {money(TROPHY_AUCTION_START)}).</p>
            <div class="btn-wrap">
              {v.trophyPool.map((t) => <button key={t} class="btn" data-testid="buy-trophy" disabled={p.cash < TROPHY_PRICE} onClick={() => send({ type: "buyTrophy", trophy: t })}>{TROPHIES[t].name}</button>)}
            </div>
            <div class="d-main"><button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>Decline · auction one</button></div>
          </>
        );
      case "openMarket":
        return <OpenMarket v={v} me={me} send={send} />;
      case "cheapBuy":
        return (
          <>
            <p>Insider deal: buy {COMPANIES[pend.company].name} shares at <b>{money(pend.price)}</b> each.</p>
            <BuyShares v={v} me={me} co={pend.company} price={pend.price} send={send} />
            <div class="d-main"><button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>No thanks</button></div>
          </>
        );
      case "showdown":
      case "highRoller": {
        const sd = pend.kind === "showdown";
        const st = Math.max(1, Math.min(stake, p.cash));
        return (
          <>
            <p>{sd ? "Showdown: challenge any opponents to a one-die roll-off. They must play; every loser pays the winner the stake." : "High Roller Lounge: bet against the Bank (two dice each) or invite opponents to a two-dice roll-off. Losses to the Bank go to the Jar."}</p>
            {p.cash >= 1 && <Stake cash={p.cash} value={st} onChange={setStake} />}
            {p.cash >= 1 && !sd && <div class="d-main"><button class="btn primary" data-testid="bank-bet" onClick={() => send({ type: "bankBet", stake: st })}>Bet {money(st)} against the Bank</button></div>}
            {p.cash >= 1 && <Opponents v={v} me={me} names={names} mode="any" max={9} value={opps} onChange={setOpps} />}
            <div class="d-main">
              {p.cash >= 1 && <button class="btn primary" data-testid="challenge" disabled={opps.length === 0} onClick={() => send({ type: "challenge", opponents: opps, stake: st })}>{sd ? "Challenge" : "Invite"} for {money(st)}</button>}
              <button class="btn" data-testid="decline" onClick={() => send({ type: "decline" })}>Walk away</button>
            </div>
          </>
        );
      }
      case "wager":
        return (
          <>
            <p><b>{names[pend.from]}</b> invites you to a High Roller roll-off for <b>{money(pend.stake)}</b>.</p>
            <div class="d-main">
              <button class="btn primary big" data-testid="accept" onClick={() => send({ type: "respond", accept: true })}>Accept</button>
              <button class="btn" data-testid="refuse" onClick={() => send({ type: "respond", accept: false })}>Decline</button>
            </div>
          </>
        );
      case "auction": {
        const min = pend.leader === null ? (pend.item.kind === "deed" ? DEED_AUCTION_START : TROPHY_AUCTION_START) : pend.high + HOUSE_RULES.auctionMinRaise;
        const b = Math.max(min, Math.min(bid || min, p.cash));
        return (
          <>
            <p>Auction: <b>{itemName(pend.item)}</b>. {pend.leader === null ? `Opening bid ${money(min)}.` : `${names[pend.leader]} leads with ${money(pend.high)}.`}</p>
            {p.cash >= min ? (
              <div class="buy-row">
                <Amount value={b} min={min} max={p.cash} onChange={setBid} label="Bid" step={50} />
                <button class="btn primary" data-testid="bid" onClick={() => send({ type: "bid", amount: b })}>Bid {money(b)}</button>
              </div>
            ) : <p class="hint">You can't afford the minimum bid.</p>}
            <div class="d-main"><button class="btn" data-testid="pass" onClick={() => send({ type: "pass" })}>Pass</button></div>
          </>
        );
      }
      case "cardChoice": {
        const label = { pay: `Pay ${money(pend.amount)}`, skip: "Skip my next turn", penance: "Push-Up Penance", perform: "Sing the anthem on one foot" } as const;
        return (
          <>
            <p><b>{CARDS[pend.card].title}</b>: {CARDS[pend.card].text}</p>
            <div class="d-main">{pend.options.map((o) => <button key={o} class={`btn${o === "penance" || o === "perform" ? " primary" : ""}`} data-testid={`choose-${o}`} onClick={() => send({ type: "choose", option: o })}>{label[o]}</button>)}</div>
          </>
        );
      }
      case "pickOpponents": {
        const max = MINIGAMES[pend.dare].maxPlayers - 1;
        const ok = opps.length >= 1 && (pend.rule !== "one" || opps.length === 1) && opps.length <= max;
        return (
          <>
            <p><b>{CARDS[pend.card].title}</b>: pick {pend.rule === "one" ? "an opponent" : pend.rule === "oneOrAll" ? "one opponent or everyone" : "one or more opponents"} for <b>{DARE_NAMES[pend.dare]}</b>.</p>
            <Opponents v={v} me={me} names={names} mode={pend.rule} max={max} value={opps} onChange={setOpps} />
            <div class="d-main"><button class="btn primary big" data-testid="challenge" disabled={!ok} onClick={() => send({ type: "challenge", opponents: opps })}>Start the dare</button></div>
          </>
        );
      }
      case "pickCompany": {
        const held = COMPANY_IDS.filter((c) => p.shares[c] > 0);
        return (
          <>
            <p><b>{CARDS[pend.card].title}</b>: {CARDS[pend.card].text}</p>
            <div class="co-pick">{held.map((c) => <button key={c} class="co-btn" style={{ "--cc": COMPANIES[c].color }} onClick={() => send({ type: "pickCompany", company: c })}>{COMPANIES[c].short} <small>{p.shares[c]}</small></button>)}</div>
            <div class="d-main"><button class="btn" data-testid="pick-none" onClick={() => send({ type: "pickCompany", company: null })}>{held.length ? "Not this time" : "I hold no shares"}</button></div>
          </>
        );
      }
      case "pickSpace":
        return (
          <>
            <p><b>Jetpack Rental</b>: {picking ? "tap any space on the board." : "fly to any space."}</p>
            <div class="d-main">
              <button class="btn primary" data-testid="pick-on-board" onClick={() => setPicking(!picking)}>{picking ? "Cancel" : "Pick on the board"}</button>
              <select aria-label="Destination" onChange={(e) => { const i = Number((e.target as HTMLSelectElement).value); if (i >= 0) send({ type: "pickSpace", space: i }); }}>
                <option value="-1">or choose from the list…</option>
                {SPACES.map((s) => <option key={s.index} value={s.index}>{s.index}: {s.name}</option>)}
              </select>
            </div>
          </>
        );
      case "pickDirection":
        return (
          <>
            <p><b>Hand on the Lever</b>: move the market needle {pend.amount} steps.</p>
            <div class="d-main">
              <button class="btn primary big" data-testid="lever-up" onClick={() => send({ type: "pickDirection", dir: "up" })}>Up {pend.amount}</button>
              <button class="btn primary big" data-testid="lever-down" onClick={() => send({ type: "pickDirection", dir: "down" })}>Down {pend.amount}</button>
            </div>
          </>
        );
      case "raise": {
        const d = pend.debt;
        return (
          <>
            <p class="debt">You owe <b>{money(d.amount)}</b> to {d.to === "bank" ? "the Bank" : d.to === "jar" ? "the Jackpot Jar" : names[d.to]} ({d.reason}). Cash: {money(p.cash)}.</p>
            <div class="d-main">
              {can("useLoophole") && <button class="btn primary" data-testid="loophole" onClick={() => send({ type: "useLoophole" })}>Use Loophole</button>}
              <button class="btn primary" data-testid="pay" disabled={p.cash < d.amount} onClick={() => send({ type: "pay" })}>Pay {money(d.amount)}</button>
            </div>
            {p.cash < d.amount && <p class="hint">Raise {money(d.amount - p.cash)} more: sell shares, mortgage, or hock trophies.</p>}
            <Manage v={v} me={me} pre={false} forced send={send} names={names} />
          </>
        );
      }
      case "pill": {
        const amt = pillAmount(v, me);
        return (
          <>
            <p><b>{names[pend.declarer]}</b> declared victory with {money(v.players[pend.declarer].worth)}! Swallow your Bitter Pill to stop them? You go bust (everything you own, {money(amt)}), and they lose the same amount.</p>
            <div class="d-main">
              <button class="btn danger big" data-testid="swallow" onClick={() => send({ type: "swallow" })}>Swallow the pill</button>
              <button class="btn" data-testid="pill-pass" onClick={() => send({ type: "pass" })}>Let it go</button>
            </div>
          </>
        );
      }
      case "dare":
        return <p>Dare in progress…</p>;
    }
  })();
  return <div class={`sus-decision mine k-${pend.kind}`} data-testid="decision" data-kind={pend.kind}>{body}</div>;
}

function OpenMarket({ v, me, send }: { v: PlayerView; me: number; send: Send }) {
  const [co, setCo] = useState<CompanyId>(COMPANY_IDS[0]);
  return (
    <>
      <p>Open Market: buy shares of any company at board price, as often as you like.</p>
      <div class="co-pick">{COMPANY_IDS.map((c) => <button key={c} class={`co-btn${c === co ? " on" : ""}`} style={{ "--cc": COMPANIES[c].color }} onClick={() => setCo(c)}>{COMPANIES[c].short} <small>{money(v.prices[c])}</small></button>)}</div>
      <BuyShares v={v} me={me} co={co} price={v.prices[co]} send={send} />
      <div class="d-main"><button class="btn primary" data-testid="done" onClick={() => send({ type: "done" })}>Done</button></div>
    </>
  );
}

export function waitingText(p: Pending, names: string[]): string {
  const n = p.seat >= 0 ? names[p.seat] : "";
  switch (p.kind) {
    case "preRoll": return `${n} is about to roll…`;
    case "turnEnd": return `${n} is wrapping up the turn…`;
    case "auction": return `Auction of the ${itemName(p.item)}: ${n} to bid…`;
    case "wager": return `${n} is deciding whether to accept the bet…`;
    case "pill": return `${n} is deciding whether to swallow the Bitter Pill…`;
    case "raise": return `${n} must raise ${money(p.debt.amount)}…`;
    case "dare": return "Dare in progress…";
    case "pickOpponents": return `${n} is picking an opponent for ${DARE_NAMES[p.dare]}…`;
    default: return `${n} is thinking…`;
  }
}
