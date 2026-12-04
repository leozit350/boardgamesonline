import { ANIM_MS, SPACES, spaceLabel, type Action, type GameEvent, type PlayerView } from "@bgo/art-engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useRerender } from "../../../shared/hooks";
import type { GameController, Update } from "../game/controller";
import type { OnlineGame } from "../game/online";
import { PAINTINGS } from "../paintings";
import { AuctionPanel, BidBar, Decision, waitingText } from "./Actions";
import { Board, type DiceState } from "./Board";
import { SEAT_COLORS, eventText, makeNames, money, short, title } from "./fmt";
import { Lightbox, Pic, type LightboxInfo } from "./Lightbox";
import { Logo } from "./Logo";
import { PlayerPanel, type Floater } from "./Players";
import { Presence } from "./Presence";
import { Stage, type StageBanner } from "./Stage";
import { ValueChart } from "./ValueChart";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
/** Debug hook: window.__art.animScale (0 = no animation). */
const animScale = () => {
  const s = (window as unknown as { __art?: { animScale?: number } }).__art?.animScale;
  return typeof s === "number" ? s : 1;
};
const LEVEL: Record<string, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
/** Toasts for sales at or above this price. */
const BIG_SALE = 700_000;

interface LogLine { id: number; text: string; cls: string }
interface Toast { id: number; text: string; cls: string }

function useCtrl(ctrl: GameController): number {
  const [bump, n] = useRerender();
  useEffect(() => { const un = ctrl.subscribe(bump); bump(); return un; }, [ctrl, bump]);
  return n;
}

function moneyFloaters(e: GameEvent): { seat: number; amt: number }[] {
  switch (e.type) {
    case "collect": return [{ seat: e.seat, amt: e.amount }];
    case "acquired": return [{ seat: e.seat, amt: -e.price }, ...(typeof e.from === "number" ? [{ seat: e.from, amt: e.price }] : [])];
    case "sold": return [{ seat: e.seat, amt: e.price }];
    default: return [];
  }
}

export function Table({ ctrl, onLeave, roomCode }: { ctrl: GameController; onLeave: () => void; roomCode?: string }) {
  const tick = useCtrl(ctrl);
  const [shown, setShown] = useState<PlayerView | null>(null);
  const [pawns, setPawns] = useState<number[]>([]);
  const pawnsRef = useRef<number[]>([]);
  const [dice, setDice] = useState<DiceState | null>(null);
  const [landed, setLanded] = useState<number | null>(null);
  const [banner, setBanner] = useState<StageBanner | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [info, setInfo] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [box, setBox] = useState<LightboxInfo | null>(null);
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
  const showBanner = (b: Omit<StageBanner, "id">, ms: number) => {
    const x = { ...b, id: ++idRef.current };
    setBanner(x);
    setTimeout(() => setBanner((y) => (y?.id === x.id ? null : y)), ms);
  };

  const play = useCallback(async (u: Update) => {
    const backlog = ctrl.queue.length;
    // Hurry when behind, and when an auction is already running (every second counts).
    const hurry = ctrl.view?.pending?.kind === "auction" && ctrl.view !== u.view ? 0.5 : 1;
    const k = animScale() * hurry * (backlog > 3 ? 0.15 : backlog > 1 ? 0.5 : 1);
    if (pawnsRef.current.length !== u.view.players.length) setPawnsBoth(u.view.players.map((p) => p.pos));
    for (const e of u.events) {
      const line = eventText(e, names);
      if (line) addLog(line, e.type === "turnStart" ? "turn" : e.type === "gameOver" ? "big" : e.type === "sold" || e.type === "auctionEnd" ? "sale" : e.type === "bid" || e.type === "pass" ? "bid" : "");
      for (const f of moneyFloaters(e)) {
        if (f.amt === 0 || f.seat < 0) continue;
        const fl: Floater = { id: ++idRef.current, seat: f.seat, text: `${f.amt > 0 ? "+" : "−"}${short(Math.abs(f.amt))}`, good: f.amt > 0 };
        setFloaters((x) => [...x, fl]);
        setTimeout(() => setFloaters((x) => x.filter((y) => y.id !== fl.id)), 1800);
      }
      if (e.type === "sold") {
        if (e.value === 0) toast(`Forgery! ${names.pos(e.seat)} ${title(e.painting)} was worth nothing${e.forced ? `, but the bank paid ${money(e.price)}` : ""}.`, "forgery");
        else if (e.price >= BIG_SALE) toast(`${title(e.painting)} sold to the bank for ${money(e.price)}.`, "big");
      }
      if (e.type === "auctionEnd" && e.winner !== null && e.price >= BIG_SALE) toast(`Sold! ${title(e.painting)} goes to ${names.who(e.winner)} for ${money(e.price)}.`, "big");
      if (e.type === "acquired") {
        const pid = e.painting;
        setFresh((s) => new Set(s).add(pid));
        setTimeout(() => setFresh((s) => { const n = new Set(s); n.delete(pid); return n; }), 2200);
      }
      if (e.type === "turnStart") setLanded(null);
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
          for (const i of e.path) { setPawn(e.seat, i); await sleep(ANIM_MS.step * k); }
          break;
        case "landed":
          setLanded(e.space);
          await sleep(250 * k);
          break;
        case "collect":
          await sleep(ANIM_MS.money * 0.6 * k);
          break;
        case "acquired":
          await sleep(ANIM_MS.painting * 0.6 * k);
          break;
        case "sold":
          showBanner({ text: `${names.who(e.seat)} ${names.v(e.seat, "sell", "sells")} to the bank: ${e.value === 0 ? "a forgery" : `worth ${money(e.value)}`}`, painting: e.painting, sold: true }, ANIM_MS.reveal * 1.6 * k);
          await sleep(ANIM_MS.reveal * k);
          break;
        case "auctionStart": case "picked":
          await sleep(ANIM_MS.auction * k);
          break;
        case "auctionEnd":
          showBanner(e.winner === null
            ? { text: `No bids: ${e.source === "bank" ? "back to the bank" : `stays with ${names.who(e.owner!)}`}`, painting: e.painting, sold: false }
            : { text: `Sold to ${names.who(e.winner)} for ${money(e.price)}`, painting: e.painting, sold: true }, 2400 * Math.max(k, 0.4));
          await sleep(ANIM_MS.auction * 2 * k);
          break;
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

  // A new decision clears the painting picked in a grid.
  const pendKey = shown?.pending ? `${shown.version}:${shown.pending.kind}` : "";
  useEffect(() => { setSel(null); }, [pendKey]);

  const send = (a: Action) => { setSel(null); ctrl.send(a); };
  const v = shown;
  if (!v) {
    return <div class="art art-table"><main class="screen center"><p class="muted">{ctrl.connected ? "Hanging the paintings…" : "Connecting…"}</p><button class="btn ghost" onClick={onLeave}>Leave</button></main></div>;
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
  // The auction on screen: the live one once the table has caught up to its start.
  const lv = ctrl.view;
  const liveAuction = lv?.pending?.kind === "auction" && v.pending?.kind === "auction" && v.pending.auction.id === lv.pending.auction.id ? lv.pending.auction : null;
  const shownAuction = liveAuction ?? (v.pending?.kind === "auction" ? v.pending.auction : null);
  const order = me !== null && me < n ? [me, ...Array.from({ length: n - 1 }, (_, i) => (me + 1 + i) % n)] : Array.from({ length: n }, (_, i) => i);
  const openPainting = (pid: number) => {
    const owner = v.players.find((q) => q.paintings.some((h) => h.painting === pid));
    const h = owner?.paintings.find((x) => x.painting === pid);
    const removed = v.revealed.find((r) => r.painting === pid);
    setBox({
      id: pid,
      owner: owner ? names.pos(owner.seat) : undefined,
      value: h ? h.value : removed ? removed.value : undefined,
      note: removed ? "Sold to the bank: out of the game." : !owner && v.bankTop === pid ? "Top of the bank pile: the next lot." : undefined,
    });
  };
  const previewNote = sel !== null && v.pending && v.pending.kind !== "auction" && v.pending.kind !== "roll"
    ? (v.pending.kind === "forcedSale" || v.pending.kind === "maySell" ? "To sell" : v.pending.kind === "buyFromPlayer" ? "To buy" : "To auction") : null;

  let action: preact.ComponentChildren;
  if (v.phase === "gameOver") action = <div class="art-decision"><p>The game is over.</p></div>;
  else if (liveAuction && lv) action = <AuctionPanel ctrl={ctrl} v={lv} a={liveAuction} names={names} />;
  else if (shownAuction) action = <div class="art-decision waiting"><p>Closing the auction…</p></div>;
  else if (settled) action = <Decision v={v} me={me} names={names} send={send} sel={sel} setSel={setSel} />;
  else action = <div class="art-decision waiting"><p>{v.pending && v.pending.kind !== "auction" && v.pending.seat !== me ? waitingText(v.pending, names) : "…"}</p></div>;

  const showBar = !!(liveAuction && lv && me !== null && lv.toAct.includes(me));
  const sorted = v.phase === "gameOver" && v.scores ? order.slice().sort((a, b) => v.scores![b] - v.scores![a]) : [];
  return (
    <div class={`art art-table${showBar ? " has-bar" : ""}`} data-testid="table">
      <header class="art-bar">
        <button class="btn ghost small" onClick={onLeave}>Leave</button>
        <Logo height={26} />
        <span class="bar-info">{roomCode && <span class="room-code">Room {roomCode} · </span>}Turn {v.turnCount}{turnSeat !== null && <> · <b style={{ color: SEAT_COLORS[turnSeat] }}>{names.who(turnSeat)}</b>{turnSeat === me ? "r move" : "'s move"}</>} · {v.bankCount} in the bank</span>
        {!ctrl.connected && <span class="bar-warn">Reconnecting…</span>}
      </header>
      {online && <Presence ctrl={online} />}
      <div class="art-main">
        <section class="art-left">
          <Board pawns={pawns.length === n ? pawns : v.players.map((p) => p.pos)} turnSeat={turnSeat} landed={landed} focus={info} onSpace={(i) => setInfo(info === i ? null : i)}>
            <Stage v={v} auction={shownAuction} now={() => ctrl.now()} preview={sel} previewNote={previewNote} names={names} dice={dice} banner={banner} onOpen={openPainting} />
          </Board>
          {info !== null && (
            <div class="art-spaceinfo" role="status">
              <b>Space {info + 1}</b> {spaceLabel(SPACES[info])}
              {v.players.some((p) => p.pos === info) && <span class="muted"> · {v.players.filter((p) => p.pos === info).map((p) => names.who(p.seat)).join(", ")}</span>}
              <button class="btn small ghost" onClick={() => setInfo(null)}>Close</button>
            </div>
          )}
        </section>
        <aside class="art-side">
          <div class="art-action">{action}</div>
          {ctrl.lastError && <p class="error" role="alert" data-testid="error">{ctrl.lastError}</p>}
          <div class="art-players">
            {order.map((s) => <PlayerPanel key={s} v={v} seat={s} info={seats[s]} me={s === me} turn={s === turnSeat} floaters={floaters} levelLabel={levelLabel(s)} fresh={fresh} onOpen={openPainting} />)}
          </div>
          <ValueChart v={v} />
          {me === null && online && <Spectate ctrl={online} />}
          <section class="art-log" aria-label="Game log">
            <h3>Sale record</h3>
            <ol>{log.map((l) => <li key={l.id} class={l.cls}>{l.text}</li>)}</ol>
          </section>
        </aside>
      </div>
      <div class="art-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} class={`art-toast ${t.cls}`} data-testid="toast">{t.text}</div>)}</div>
      {v.phase === "gameOver" && settled && v.scores && (
        <div class="art-over" role="dialog" aria-label="Game over" data-testid="game-over">
          <div class="over-in">
            <p class="over-kicker">{v.endReason === "bankEmpty" ? "The bank has sold its last painting" : "The turn limit was reached"}</p>
            <h2>{v.winners?.includes(me ?? -1) ? (v.winners.length > 1 ? "You share the win!" : "You win!") : `${(v.winners ?? []).map((s) => names.who(s)).join(" and ")} ${(v.winners ?? []).length > 1 ? "share the win" : "wins"}`}</h2>
            <ol class="over-list">
              {sorted.map((s, rank) => {
                const p = v.players[s];
                const art = p.paintings.reduce((a, h) => a + (h.value ?? 0), 0);
                return (
                  <li key={s} class={v.winners?.includes(s) ? "win" : ""} style={{ "--pc": SEAT_COLORS[s] }}>
                    <div class="ol-head"><span class="ol-rank">{rank + 1}</span><span class="p-dot" /><span class="ol-name">{names.who(s)}</span><b class="ol-score">{money(v.scores![s])}</b></div>
                    <div class="ol-sub">Cash {money(p.cash)} + paintings {money(art)}</div>
                    <div class="ol-coll">
                      {p.paintings.map((h) => (
                        <button key={h.painting} type="button" class="ol-p" onClick={() => openPainting(h.painting)} title={PAINTINGS[h.painting]?.title}>
                          <Pic id={h.painting} /><span class={h.value === 0 ? "forgery" : ""}>{h.value === 0 ? "Forgery" : short(h.value ?? 0)}</span>
                        </button>
                      ))}
                      {p.paintings.length === 0 && <span class="muted small">No paintings</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
            <div class="btn-row"><button class="btn primary big" data-testid="rematch" onClick={() => ctrl.rematch()}>Play again</button><button class="btn" onClick={onLeave}>Home</button></div>
          </div>
        </div>
      )}
      {showBar && liveAuction && lv && <BidBar ctrl={ctrl} v={lv} a={liveAuction} names={names} />}
      {box && <Lightbox info={box} onClose={() => setBox(null)} />}
    </div>
  );
}

function Spectate({ ctrl }: { ctrl: OnlineGame }) {
  const bots = ctrl.seats.filter((s) => s.kind === "bot");
  return (
    <div class="art-spectate">
      <p class="muted">You are watching.{bots.length > 0 && " Take a bot's seat to join in:"}</p>
      {bots.length > 0 && <div class="btn-row">{bots.map((s) => <button key={s.seat} class="btn small" onClick={() => ctrl.sit(s.seat)}>Sit in for {s.name}</button>)}</div>}
    </div>
  );
}
