import { ANIM_MS, DEALS_PER_TURN, STOCK_CARDS, TRAVEL_CARDS, ownedBy, worth, type Action, type GameEvent, type PlayerView } from "@bgo/three-tiers-engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useRerender } from "../../../shared/hooks";
import type { GameController, Update } from "../game/controller";
import type { OnlineGame } from "../game/online";
import { Board, type Pos } from "./Board";
import { DealComposer, DealPanel, Decision, DeedCard, ManagePanel, waitingText } from "./Decision";
import { SEAT_COLORS, deedColor, deedName, eventText, makeNames, money, spaceName } from "./fmt";
import { Logo } from "./Logo";
import { PlayerPanel, type Floater } from "./Players";
import { Presence } from "./Presence";
import { BOARDS } from "@bgo/three-tiers-engine";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
/** Debug hook: window.__tt.animScale (0 = no animation). */
const animScale = () => {
  const s = (window as unknown as { __tt?: { animScale?: number } }).__tt?.animScale;
  return typeof s === "number" ? s : 1;
};
const LEVEL: Record<string, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const PIPS: Record<number, number[][]> = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]] };

interface LogLine { id: number; text: string; cls: string }
interface Toast { id: number; text: string; cls: string }
interface Dice { vals: [number, number]; rolling: boolean; key: number }

function Die({ n, rolling }: { n: number; rolling: boolean }) {
  return (
    <svg class={`tt-die${rolling ? " rolling" : ""}`} viewBox="0 0 30 30" aria-label={String(n)}>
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

const short = (n: number) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));

function moneyFloaters(e: GameEvent): { seat: number; amt: number }[] {
  switch (e.type) {
    case "money": return [...(e.from !== null ? [{ seat: e.from, amt: -e.amount }] : []), ...(e.to !== null ? [{ seat: e.to, amt: e.amount }] : [])];
    case "payday": return [{ seat: e.seat, amt: e.amount }];
    default: return [];
  }
}

export function Table({ ctrl, onLeave, roomCode }: { ctrl: GameController; onLeave: () => void; roomCode?: string }) {
  const tick = useCtrl(ctrl);
  const [shown, setShown] = useState<PlayerView | null>(null);
  const [pawns, setPawns] = useState<Pos[]>([]);
  const pawnsRef = useRef<Pos[]>([]);
  const [dice, setDice] = useState<Dice | null>(null);
  const [landed, setLanded] = useState<Pos | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string; cls: string } | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [info, setInfo] = useState<number | null>(null);
  const [focus, setFocus] = useState<Pos | null>(null);
  const [dealOpen, setDealOpen] = useState(false);
  const [mine, setMine] = useState(false);
  const idRef = useRef(0);

  const me = ctrl.mySeat;
  const seats = ctrl.seats;
  const names = useMemo(() => makeNames(seats, me), [seats, me]);

  const setPawnsBoth = (p: Pos[]) => { pawnsRef.current = p; setPawns(p); };
  const setPawn = (seat: number, pos: Pos) => { const p = pawnsRef.current.slice(); p[seat] = pos; setPawnsBoth(p); };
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
    const k = animScale() * (backlog > 3 ? 0.15 : backlog > 1 ? 0.5 : 1);
    if (pawnsRef.current.length !== u.view.players.length) setPawnsBoth(u.view.players.map((p) => ({ level: p.level, idx: p.idx })));
    for (const e of u.events) {
      const line = eventText(e, names);
      if (line) addLog(line, e.type === "turnStart" ? "turn" : e.type === "gameOver" || e.type === "bankrupt" ? "big" : e.type === "card" ? "card" : "");
      for (const f of moneyFloaters(e)) {
        if (f.amt === 0 || f.seat < 0) continue;
        const fl: Floater = { id: ++idRef.current, seat: f.seat, text: `${f.amt > 0 ? "+" : "−"}${short(Math.abs(f.amt))}`, good: f.amt > 0 };
        setFloaters((x) => [...x, fl]);
        setTimeout(() => setFloaters((x) => x.filter((y) => y.id !== fl.id)), 1800);
      }
      if (e.type === "turnStart") setLanded(null);
      if (e.type === "bankrupt") toast(`${names.who(e.seat)} ${names.v(e.seat, "are", "is")} bankrupt!`, "big");
      if (e.type === "lottery") toast(`${names.who(e.seat)} ${names.v(e.seat, "win", "wins")} the lottery: ${money(e.amount)}!`, "big");
      if (e.type === "dealEnd" && e.result === "accepted") toast(`Trade done between ${names.who(e.from)} and ${names.who(e.to)}.`, "");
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
          if (e.kind === "walk") for (const i of e.path) { setPawn(e.seat, { level: e.level, idx: i }); await sleep(ANIM_MS.step * k); }
          else { setPawn(e.seat, { level: e.level, idx: e.to }); await sleep(ANIM_MS.level * k); }
          break;
        case "level": {
          showBanner(`${names.who(e.seat)} to level ${e.to}`, "level", 1200 * Math.max(k, 0.4));
          await sleep(ANIM_MS.level * k);
          break;
        }
        case "landed": setLanded({ level: e.level, idx: e.idx }); await sleep(220 * k); break;
        case "money": case "payday": await sleep(ANIM_MS.money * 0.6 * k); break;
        case "card":
          showBanner(`${e.deck === "travel" ? "Travel" : "Stock Market"}: ${(e.deck === "travel" ? TRAVEL_CARDS : STOCK_CARDS)[e.card]?.text ?? ""}`, "card", ANIM_MS.card * 1.8 * Math.max(k, 0.4));
          await sleep(ANIM_MS.card * k);
          break;
        case "gamble":
          showBanner(`${e.mult}x: ${e.total} ${e.win ? "wins" : "loses"} ${money(e.amount)}`, e.win ? "sale" : "card", 1400 * Math.max(k, 0.4));
          await sleep(ANIM_MS.build * 1.5 * k);
          break;
        case "built": case "sold": await sleep(ANIM_MS.build * k); break;
        case "dealProposed": case "dealEnd": await sleep(ANIM_MS.deal * k); break;
      }
    }
    setShown(u.view);
    setPawnsBoth(u.view.players.map((p) => ({ level: p.level, idx: p.idx })));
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
  useEffect(() => { if (pk !== "roll" && pk !== "raise") setDealOpen(false); }, [pk]);

  const send = (a: Action) => { ctrl.send(a); };
  const v = shown;
  if (!v) {
    return <div class="tt tt-table"><main class="screen center"><p class="muted">{ctrl.connected ? "Setting up the towers…" : "Connecting…"}</p><button class="btn ghost" onClick={onLeave}>Leave</button></main></div>;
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
  const lv = ctrl.view;
  const liveDeal = lv?.pending?.kind === "deal" && v.pending?.kind === "deal" && v.pending.deal.id === lv.pending.deal.id ? lv.pending.deal : null;
  const order = me !== null && me < n ? [me, ...Array.from({ length: n - 1 }, (_, i) => (me + 1 + i) % n)] : Array.from({ length: n }, (_, i) => i);
  const pickCells: Pos[] = settled && me !== null && v.pending?.kind === "pick" && v.pending.seat === me ? v.pending.options.map((t) => ({ level: t.level, idx: t.idx })) : [];

  let action: preact.ComponentChildren;
  if (v.phase === "gameOver") action = <div class="tt-decision"><p>The game is over.</p></div>;
  else if (liveDeal && lv) action = <DealPanel ctrl={ctrl} v={lv} deal={liveDeal} names={names} />;
  else if (v.pending?.kind === "deal") action = <div class="tt-decision waiting"><p>Closing…</p></div>;
  else if (settled) action = <Decision v={v} me={me} names={names} send={send} onDeal={() => setDealOpen(true)} onInfo={(d) => setInfo(d)} />;
  else action = <div class="tt-decision waiting"><p>{v.pending ? waitingText(v.pending, names) : "…"}</p></div>;

  const sorted = v.phase === "gameOver" && v.scores ? order.slice().sort((a, b) => v.scores![b] - v.scores![a]) : [];
  const canDeal = dealOpen && me !== null && settled && (pk === "roll" || pk === "raise") && v.pending && "seat" in v.pending && v.pending.seat === me && v.deals < DEALS_PER_TURN;
  const onSpace = (l: Pos["level"], i: number) => {
    const pick = v.pending?.kind === "pick" && me !== null && v.pending.seat === me ? v.pending.options.findIndex((t) => t.level === l && t.idx === i) : -1;
    if (pick >= 0 && settled) { send({ type: "go", pick }); return; }
    const sp = BOARDS[l][i];
    if (sp.kind === "deed") { setFocus(null); setInfo(info === sp.deed ? null : sp.deed); return; }
    setInfo(null);
    setFocus(focus && focus.level === l && focus.idx === i ? null : { level: l, idx: i });
  };
  return (
    <div class="tt tt-table" data-testid="table">
      <header class="tt-bar">
        <button class="btn ghost small" onClick={onLeave}>Leave</button>
        <Logo height={24} />
        <span class="bar-info">{roomCode && <span class="room-code">Room {roomCode} · </span>}Round {v.round}{v.rounds ? ` of ${v.rounds}` : ""}{turnSeat !== null && <> · <b style={{ color: SEAT_COLORS[turnSeat] }}>{names.who(turnSeat)}</b>{turnSeat === me ? "r turn" : "'s turn"}</>}</span>
        {!ctrl.connected && <span class="bar-warn">Reconnecting…</span>}
      </header>
      {online && <Presence ctrl={online} />}
      <div class="tt-main">
        <section class="tt-left">
          <Board v={v} pawns={pawns.length === n ? pawns : v.players.map((p) => ({ level: p.level, idx: p.idx }))} turnSeat={turnSeat} landed={landed} focus={focus} pickCells={pickCells} onSpace={onSpace}>
            <div class="tt-lotto">Lottery fund <b>{money(v.lottery)}</b></div>
            <div class="tt-dice" aria-live="polite">{dice && <><Die key={`a${dice.key}`} n={dice.vals[0]} rolling={dice.rolling} /><Die key={`b${dice.key}`} n={dice.vals[1]} rolling={dice.rolling} /></>}</div>
            {banner && <div key={banner.id} class={`tt-banner ${banner.cls}`} role="status">{banner.text}</div>}
          </Board>
          {info !== null && <DeedCard v={v} d={info} names={names} onClose={() => setInfo(null)} />}
          {focus && (
            <div class="tt-spaceinfo" role="status">
              <b>Level {focus.level}: {spaceName(focus.level, focus.idx)}</b>
              {v.players.some((p) => p.level === focus.level && p.idx === focus.idx && p.alive) && <span class="muted"> · {v.players.map((p, s) => (p.level === focus.level && p.idx === focus.idx && p.alive ? names.who(s) : "")).filter(Boolean).join(", ")}</span>}
              <button class="btn small ghost" onClick={() => setFocus(null)}>Close</button>
            </div>
          )}
        </section>
        <aside class="tt-side">
          <div class="tt-action">{action}</div>
          {ctrl.lastError && <p class="error" role="alert" data-testid="error">{ctrl.lastError}</p>}
          {me !== null && v.players[me]?.alive && v.phase === "play" && v.pending?.kind !== "roll" && v.pending?.kind !== "raise" && ownedBy(v, me).length > 0 && (
            <div class="tt-mine">
              <button class="btn small ghost" aria-expanded={mine} onClick={() => setMine(!mine)}>{mine ? "Hide my properties" : "My properties"}</button>
              {mine && <ManagePanel v={v} me={me} send={send} mode="view" onInfo={(d) => setInfo(d)} />}
            </div>
          )}
          <div class="tt-players">
            {order.map((s) => <PlayerPanel key={s} v={v} seat={s} info={seats[s]} me={s === me} turn={s === turnSeat} floaters={floaters} levelLabel={levelLabel(s)} onDeed={(d) => setInfo(d)} />)}
          </div>
          {me === null && online && <Spectate ctrl={online} />}
          <section class="tt-log" aria-label="Game log">
            <h3>Game log</h3>
            <ol>{log.map((l) => <li key={l.id} class={l.cls}>{l.text}</li>)}</ol>
          </section>
        </aside>
      </div>
      <div class="tt-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} class={`tt-toast ${t.cls}`} data-testid="toast">{t.text}</div>)}</div>
      {canDeal && <DealComposer v={v} me={me!} names={names} onSend={send} onClose={() => setDealOpen(false)} />}
      {v.phase === "gameOver" && settled && v.scores && (
        <div class="tt-over" role="dialog" aria-label="Game over" data-testid="game-over">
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
                    <div class="ol-sub">{p.alive ? `Cash ${money(p.cash)} + assets ${money(worth(v, s) - p.cash)} · ${ds.length} propert${ds.length === 1 ? "y" : "ies"}` : "Bankrupt"}</div>
                    {ds.length > 0 && <div class="ol-deeds">{ds.map((d) => <span key={d} title={deedName(d)} class="p-deed" style={{ background: deedColor(d) }} />)}</div>}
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
    <div class="tt-spectate">
      <p class="muted">You are watching.{bots.length > 0 && " Take a bot's seat to join in:"}</p>
      {bots.length > 0 && <div class="btn-row">{bots.map((s) => <button key={s.seat} class="btn small" onClick={() => ctrl.sit(s.seat)}>Sit in for {s.name}</button>)}</div>}
    </div>
  );
}
