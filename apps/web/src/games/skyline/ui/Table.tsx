import { ANIM_MS, DEALS_PER_ROLL, LUCKY_CARDS, SPACES, ownedBy, rentValue, worth, type Action, type GameEvent, type PlayerView } from "@bgo/skyline-engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useRerender } from "../../../shared/hooks";
import type { GameController, Update } from "../game/controller";
import type { OnlineGame } from "../game/online";
import { Board, CityPlan } from "./Board";
import { AuctionPanel, DealComposer, DealPanel, Decision, DistrictInfo, waitingText } from "./Decision";
import { SEAT_COLORS, dName, eventText, gColor, makeNames, money, spaceName } from "./fmt";
import { Logo } from "./Logo";
import { PlayerPanel, type Floater } from "./Players";
import { Presence } from "./Presence";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
/** Debug hook: window.__sk.animScale (0 = no animation). */
const animScale = () => {
  const s = (window as unknown as { __sk?: { animScale?: number } }).__sk?.animScale;
  return typeof s === "number" ? s : 1;
};
const LEVEL: Record<string, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const PIPS: Record<number, number[][]> = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]] };

interface LogLine { id: number; text: string; cls: string }
interface Toast { id: number; text: string; cls: string }
interface Dice { vals: [number, number]; rolling: boolean; key: number }

function Die({ n, rolling }: { n: number; rolling: boolean }) {
  return (
    <svg class={`sk-die${rolling ? " rolling" : ""}`} viewBox="0 0 30 30" aria-label={String(n)}>
      <rect x="1" y="1" width="28" height="28" rx="6" fill="#fff" stroke="#24324a" stroke-width="1.5" />
      {(PIPS[n] ?? []).map(([r, c], i) => <circle key={i} cx={7 + c * 8} cy={7 + r * 8} r="2.6" fill="#24324a" />)}
    </svg>
  );
}

function useCtrl(ctrl: GameController): number {
  const [bump, n] = useRerender();
  useEffect(() => { const un = ctrl.subscribe(bump); bump(); return un; }, [ctrl, bump]);
  return n;
}

const short = (n: number) => (n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(2)}m` : `${Math.round(n / 1000)}k`);

function moneyFloaters(e: GameEvent): { seat: number; amt: number }[] {
  switch (e.type) {
    case "money": return [...(e.from !== null ? [{ seat: e.from, amt: -e.amount }] : []), ...(e.to !== null ? [{ seat: e.to, amt: e.amount }] : [])];
    case "wage": return [{ seat: e.seat, amt: e.amount }];
    default: return [];
  }
}

export function Table({ ctrl, onLeave, roomCode }: { ctrl: GameController; onLeave: () => void; roomCode?: string }) {
  const tick = useCtrl(ctrl);
  const [shown, setShown] = useState<PlayerView | null>(null);
  const [pawns, setPawns] = useState<number[]>([]);
  const pawnsRef = useRef<number[]>([]);
  const [dice, setDice] = useState<Dice | null>(null);
  const [landed, setLanded] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string; cls: string } | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [info, setInfo] = useState<number | null>(null);
  const [spaceInfo, setSpaceInfo] = useState<number | null>(null);
  const [dealOpen, setDealOpen] = useState(false);
  const idRef = useRef(0);

  const me = ctrl.mySeat;
  const seats = ctrl.seats;
  const names = useMemo(() => makeNames(seats, me), [seats, me]);

  const setPawnsBoth = (p: number[]) => { pawnsRef.current = p; setPawns(p); };
  const setPawn = (seat: number, pos: number) => { const p = pawnsRef.current.slice(); p[seat] = pos; setPawnsBoth(p); };
  const addLog = (text: string, cls = "") => setLog((l) => [{ id: ++idRef.current, text, cls }, ...l].slice(0, 150));
  const toast = (text: string, cls = "") => {
    const t = { id: ++idRef.current, text, cls };
    setToasts((x) => [...x.slice(-2), t]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== t.id)), 4200);
  };
  const showBanner = (text: string, cls: string, ms: number) => {
    const x = { id: ++idRef.current, text, cls };
    setBanner(x);
    setTimeout(() => setBanner((y) => (y?.id === x.id ? null : y)), ms);
  };

  const play = useCallback(async (u: Update) => {
    const backlog = ctrl.queue.length;
    const hurry = ctrl.view?.pending?.kind === "auction" && ctrl.view !== u.view ? 0.5 : 1;
    const k = animScale() * hurry * (backlog > 3 ? 0.15 : backlog > 1 ? 0.5 : 1);
    if (pawnsRef.current.length !== u.view.players.length) setPawnsBoth(u.view.players.map((p) => p.pos));
    for (const e of u.events) {
      const line = eventText(e, names);
      if (line) addLog(line, e.type === "turnStart" ? "turn" : e.type === "gameOver" || e.type === "bankrupt" ? "big" : e.type === "bid" || e.type === "pass" ? "bid" : e.type === "card" ? "card" : "");
      for (const f of moneyFloaters(e)) {
        if (f.amt === 0 || f.seat < 0) continue;
        const fl: Floater = { id: ++idRef.current, seat: f.seat, text: `${f.amt > 0 ? "+" : "−"}${short(Math.abs(f.amt))}`, good: f.amt > 0 };
        setFloaters((x) => [...x, fl]);
        setTimeout(() => setFloaters((x) => x.filter((y) => y.id !== fl.id)), 1800);
      }
      if (e.type === "turnStart") setLanded(null);
      if (e.type === "bankrupt") toast(`${names.who(e.seat)} ${names.v(e.seat, "are", "is")} bankrupt!`, "big");
      if (e.type === "special" && e.kind !== "stadium") toast(`${names.who(e.seat)} ${names.v(e.seat, "build", "builds")} ${e.kind === "tower" ? "the Skyline Tower" : "a skyscraper"} on ${dName(e.district)}!`, "big");
      if (e.type === "dealEnd" && e.result === "accepted") toast(`Deal done between ${names.who(e.from)} and ${names.who(e.to)}.`, "");
      if (k === 0) continue;
      switch (e.type) {
        case "dice": {
          const key = ++idRef.current;
          setDice({ vals: e.dice, rolling: true, key });
          await sleep(ANIM_MS.dice * 0.65 * k);
          setDice({ vals: e.dice, rolling: false, key });
          await sleep(ANIM_MS.dice * 0.35 * k);
          break;
        }
        case "move":
          if (e.kind === "walk") for (const i of e.path) { setPawn(e.seat, i); await sleep(ANIM_MS.step * k); }
          else { setPawn(e.seat, e.to); await sleep(ANIM_MS.step * 3 * k); }
          break;
        case "landed": setLanded(e.space); await sleep(220 * k); break;
        case "money": await sleep(ANIM_MS.money * 0.6 * k); break;
        case "card":
          showBanner(`Lucky break: ${LUCKY_CARDS[e.card]?.text ?? ""}`, "card", ANIM_MS.card * 1.8 * Math.max(k, 0.4));
          await sleep(ANIM_MS.card * k);
          break;
        case "buildRoll": case "budget":
          showBanner(`Build: ${e.result.kind === "railroad" ? "a railroad!" : `${e.result.blocks} block${e.result.blocks > 1 ? "s" : ""}`}`, "build", 1600 * Math.max(k, 0.4));
          await sleep(ANIM_MS.build * k);
          break;
        case "built": case "special": case "plan": case "railroad": await sleep(ANIM_MS.build * k); break;
        case "auctionStart": await sleep(ANIM_MS.auction * k); break;
        case "auctionEnd":
          showBanner(e.winner === null ? `No bids: ${dName(e.district)} stays unowned` : `Sold to ${names.who(e.winner)} for ${money(e.price)}`, "sale", 2200 * Math.max(k, 0.4));
          await sleep(ANIM_MS.auction * 2 * k);
          break;
        case "dealEnd": await sleep(ANIM_MS.deal * k); break;
      }
    }
    setShown(u.view);
    setPawnsBoth(u.view.players.map((p) => p.pos));
    if (u.view.lastRoll) setDice((d) => (d && d.vals[0] === u.view.lastRoll![0] && d.vals[1] === u.view.lastRoll![1] ? { ...d, rolling: false } : { vals: u.view.lastRoll!, rolling: false, key: ++idRef.current }));
  }, [ctrl, names]);

  useEffect(() => {
    if (busyRef.current || ctrl.queue.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    const u = ctrl.queue.shift()!;
    play(u).catch((e) => console.error(e)).finally(() => { busyRef.current = false; setBusy(false); });
  }, [tick, busy, play, ctrl]);

  const pk = shown?.pending?.kind;
  useEffect(() => { if (pk !== "build" && pk !== "raiseFunds") setDealOpen(false); }, [pk]);

  const send = (a: Action) => { ctrl.send(a); };
  const v = shown;
  if (!v) {
    return <div class="sk sk-table"><main class="screen center"><p class="muted">{ctrl.connected ? "Laying out the streets…" : "Connecting…"}</p><button class="btn ghost" onClick={onLeave}>Leave</button></main></div>;
  }
  const settled = !busy && ctrl.queue.length === 0;
  const n = v.numPlayers;
  const turnSeat = v.phase === "play" ? v.turn : null;
  const online = ctrl.kind === "online" ? (ctrl as OnlineGame) : null;
  const levelLabel = (s: number) => {
    const si = seats[s];
    if (si?.kind !== "bot" || !si.botLevel || online?.room?.isPublic) return undefined;
    return LEVEL[si.botLevel];
  };
  // Timed windows use the live view once the table has caught up to them.
  const lv = ctrl.view;
  const liveAuction = lv?.pending?.kind === "auction" && v.pending?.kind === "auction" && v.pending.auction.id === lv.pending.auction.id ? lv.pending.auction : null;
  const liveDeal = lv?.pending?.kind === "deal" && v.pending?.kind === "deal" && v.pending.deal.id === lv.pending.deal.id ? lv.pending.deal : null;
  const order = me !== null && me < n ? [me, ...Array.from({ length: n - 1 }, (_, i) => (me + 1 + i) % n)] : Array.from({ length: n }, (_, i) => i);

  let action: preact.ComponentChildren;
  if (v.phase === "gameOver") action = <div class="sk-decision"><p>The game is over.</p></div>;
  else if (liveAuction && lv) action = <AuctionPanel ctrl={ctrl} v={lv} a={liveAuction} names={names} />;
  else if (liveDeal && lv) action = <DealPanel ctrl={ctrl} v={lv} deal={liveDeal} names={names} />;
  else if (v.pending?.kind === "auction" || v.pending?.kind === "deal") action = <div class="sk-decision waiting"><p>Closing…</p></div>;
  else if (settled) action = <Decision v={v} me={me} names={names} send={send} onDeal={() => setDealOpen(true)} />;
  else action = <div class="sk-decision waiting"><p>{v.pending ? waitingText(v.pending, names) : "…"}</p></div>;

  const sorted = v.phase === "gameOver" && v.scores ? order.slice().sort((a, b) => v.scores![b] - v.scores![a]) : [];
  const canDeal = dealOpen && me !== null && settled && (pk === "build" || pk === "raiseFunds") && v.pending && "seat" in v.pending && v.pending.seat === me && v.roll.deals < DEALS_PER_ROLL;
  return (
    <div class="sk sk-table" data-testid="table">
      <header class="sk-bar">
        <button class="btn ghost small" onClick={onLeave}>Leave</button>
        <Logo height={24} />
        <span class="bar-info">{roomCode && <span class="room-code">Room {roomCode} · </span>}Round {v.round}{v.rounds ? ` of ${v.rounds}` : ""}{turnSeat !== null && <> · <b style={{ color: SEAT_COLORS[turnSeat] }}>{names.who(turnSeat)}</b>{turnSeat === me ? "r turn" : "'s turn"}</>}</span>
        {!ctrl.connected && <span class="bar-warn">Reconnecting…</span>}
      </header>
      {online && <Presence ctrl={online} />}
      <div class="sk-main">
        <section class="sk-left">
          <Board v={v} pawns={pawns.length === n ? pawns : v.players.map((p) => p.pos)} turnSeat={turnSeat} landed={landed} focus={spaceInfo}
            onDistrict={(d) => { setSpaceInfo(null); setInfo(info === d ? null : d); }} onSpace={(i) => { setInfo(null); setSpaceInfo(spaceInfo === i ? null : i); }}>
            <CityPlan v={v} onDistrict={(d) => setInfo(info === d ? null : d)} hi={info} />
            <div class="sk-dice" aria-live="polite">{dice && <><Die key={`a${dice.key}`} n={dice.vals[0]} rolling={dice.rolling} /><Die key={`b${dice.key}`} n={dice.vals[1]} rolling={dice.rolling} /></>}</div>
            {banner && <div key={banner.id} class={`sk-banner ${banner.cls}`} role="status">{banner.text}</div>}
          </Board>
          {info !== null && <DistrictInfo v={v} d={info} names={names} onClose={() => setInfo(null)} />}
          {spaceInfo !== null && (
            <div class="sk-spaceinfo" role="status">
              <b>{spaceName(SPACES[spaceInfo])}</b>
              {v.players.some((p) => p.pos === spaceInfo && p.alive) && <span class="muted"> · {v.players.map((p, s) => (p.pos === spaceInfo && p.alive ? names.who(s) : "")).filter(Boolean).join(", ")}</span>}
              <button class="btn small ghost" onClick={() => setSpaceInfo(null)}>Close</button>
            </div>
          )}
        </section>
        <aside class="sk-side">
          <div class="sk-action">{action}</div>
          {ctrl.lastError && <p class="error" role="alert" data-testid="error">{ctrl.lastError}</p>}
          <div class="sk-players">
            {order.map((s) => <PlayerPanel key={s} v={v} seat={s} info={seats[s]} me={s === me} turn={s === turnSeat} floaters={floaters} levelLabel={levelLabel(s)} />)}
          </div>
          {me === null && online && <Spectate ctrl={online} />}
          <section class="sk-log" aria-label="Game log">
            <h3>City news</h3>
            <ol>{log.map((l) => <li key={l.id} class={l.cls}>{l.text}</li>)}</ol>
          </section>
        </aside>
      </div>
      <div class="sk-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} class={`sk-toast ${t.cls}`} data-testid="toast">{t.text}</div>)}</div>
      {canDeal && <DealComposer v={v} me={me!} names={names} onSend={send} onClose={() => setDealOpen(false)} />}
      {v.phase === "gameOver" && settled && v.scores && (
        <div class="sk-over" role="dialog" aria-label="Game over" data-testid="game-over">
          <div class="over-in">
            <p class="over-kicker">{v.endReason === "lastStanding" ? "Everyone else went bankrupt" : v.endReason === "roundLimit" ? `${v.rounds} rounds played` : "The turn limit was reached"}</p>
            <h2>{v.winners?.includes(me ?? -1) ? (v.winners.length > 1 ? "You share the win!" : "You win!") : `${(v.winners ?? []).map((s) => names.who(s)).join(" and ")} ${(v.winners ?? []).length > 1 ? "share the win" : "wins"}`}</h2>
            <ol class="over-list">
              {sorted.map((s, rank) => {
                const p = v.players[s];
                const ds = ownedBy(v, s);
                return (
                  <li key={s} class={v.winners?.includes(s) ? "win" : ""} style={{ "--pc": SEAT_COLORS[s] }}>
                    <div class="ol-head"><span class="ol-rank">{rank + 1}</span><span class="p-dot" /><span class="ol-name">{names.who(s)}</span><b class="ol-score">{money(v.scores![s])}</b></div>
                    <div class="ol-sub">{p.alive ? `Cash ${money(p.cash)} + rent values ${money(worth(v, s) - p.cash)} · ${ds.length} district${ds.length === 1 ? "" : "s"}` : "Bankrupt"}</div>
                    {ds.length > 0 && <div class="ol-deeds">{ds.map((d) => <span key={d} title={`${dName(d)} ${money(rentValue(v, d))}`} class="p-deed" style={{ background: gColor(d) }} />)}</div>}
                  </li>
                );
              })}
            </ol>
            <div class="btn-row"><button class="btn primary big" data-testid="rematch" onClick={() => ctrl.rematch()}>Play again</button><button class="btn" onClick={onLeave}>Home</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function Spectate({ ctrl }: { ctrl: OnlineGame }) {
  const bots = ctrl.seats.filter((s) => s.kind === "bot");
  return (
    <div class="sk-spectate">
      <p class="muted">You are watching.{bots.length > 0 && " Take a bot's seat to join in:"}</p>
      {bots.length > 0 && <div class="btn-row">{bots.map((s) => <button key={s.seat} class="btn small" onClick={() => ctrl.sit(s.seat)}>Sit in for {s.name}</button>)}</div>}
    </div>
  );
}
