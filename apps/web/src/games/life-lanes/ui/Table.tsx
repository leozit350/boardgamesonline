import { ANIM_MS, CHANCE_FACES, LOTTERY_MAX, SPACES, SPIN_MAX, SPIN_MIN, type Action, type GameEvent, type PlayerView } from "@bgo/life-lanes-engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useRerender } from "../../../shared/hooks";
import type { GameController, Update } from "../game/controller";
import type { OnlineGame } from "../game/online";
import { Board } from "./Board";
import { Decision, waitingText } from "./Decision";
import { SECTION_COLORS, SECTION_NAMES, SEAT_COLORS, colorWord, eventText, makeNames, money, pts, short, spaceName } from "./fmt";
import { Logo } from "./Logo";
import { Pad, type Floater } from "./Pad";
import { Presence } from "./Presence";
import { Spinner, type SpinState } from "./Spinner";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
/** Debug hook: window.__ll.animScale (0 = no animation). */
const animScale = () => {
  const s = (window as unknown as { __ll?: { animScale?: number } }).__ll?.animScale;
  return typeof s === "number" ? s : 1;
};
const LEVEL: Record<string, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };
const SPIN_FACES = Array.from({ length: SPIN_MAX - SPIN_MIN + 1 }, (_, i) => SPIN_MIN + i);
const LOTTO_FACES = Array.from({ length: LOTTERY_MAX }, (_, i) => i + 1);
const CHANCE_WHAT: Record<string, string> = { promotion: "for a promotion", venture: "for the venture", auction: "for the auction", baby: "for a baby", career: "for the new career" };

interface LogLine { id: number; text: string; cls: string }
interface CardShow { id: number; section: number; text: string; who: string }

function useCtrl(ctrl: GameController): number {
  const [bump, n] = useRerender();
  useEffect(() => { const un = ctrl.subscribe(bump); bump(); return un; }, [ctrl, bump]);
  return n;
}

/** Money and LIFE changes shown as floaters on the pad. */
function floatersOf(e: GameEvent): { seat: number; amt: number; life?: boolean }[] {
  switch (e.type) {
    case "cash": return [{ seat: e.seat, amt: e.amount }];
    case "life": return [{ seat: e.seat, amt: e.amount, life: true }];
    case "transfer": return [{ seat: e.from, amt: -e.amount }, { seat: e.to, amt: e.amount }];
    case "pad": return [{ seat: e.seat, amt: e.salary - e.interest }, ...(e.life ? [{ seat: e.seat, amt: e.life, life: true }] : [])];
    case "asset": return [{ seat: e.seat, amt: e.bought ? -e.price : e.price }];
    case "invest": return [{ seat: e.seat, amt: e.won ? e.amount : -e.amount }];
    case "lotteryWin": return [{ seat: e.seat, amt: e.pot }];
    default: return [];
  }
}

export function Table({ ctrl, onLeave, roomCode }: { ctrl: GameController; onLeave: () => void; roomCode?: string }) {
  const tick = useCtrl(ctrl);
  const [shown, setShown] = useState<PlayerView | null>(null);
  const [pawns, setPawns] = useState<(number | null)[]>([]);
  const pawnsRef = useRef<(number | null)[]>([]);
  const [spin, setSpin] = useState<SpinState | null>(null);
  const [spinMs, setSpinMs] = useState(ANIM_MS.spin);
  const [landed, setLanded] = useState<number | null>(null);
  const [card, setCard] = useState<CardShow | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [info, setInfo] = useState<number | null>(null);
  const [padSeat, setPadSeat] = useState<number | null>(null);
  const idRef = useRef(0);

  const me = ctrl.mySeat;
  const seats = ctrl.seats;
  const names = useMemo(() => makeNames(seats, me), [seats, me]);

  const posOf = (v: PlayerView) => v.players.map((p) => (p.started ? p.pos : null));
  const setPawnsBoth = (p: (number | null)[]) => { pawnsRef.current = p; setPawns(p); };
  const setPawn = (seat: number, pos: number) => { const p = pawnsRef.current.slice(); p[seat] = pos; setPawnsBoth(p); };
  const addLog = (text: string, cls = "") => setLog((l) => [{ id: ++idRef.current, text, cls }, ...l].slice(0, 150));
  const showCard = (c: Omit<CardShow, "id">, ms: number) => {
    const x = { ...c, id: ++idRef.current };
    setCard(x);
    setTimeout(() => setCard((y) => (y?.id === x.id ? null : y)), ms);
  };

  const play = useCallback(async (u: Update) => {
    const backlog = ctrl.queue.length;
    const k = animScale() * (backlog > 3 ? 0.15 : backlog > 1 ? 0.5 : 1);
    if (pawnsRef.current.length !== u.view.players.length) setPawnsBoth(posOf(u.view));
    for (const e of u.events) {
      const line = eventText(e, names);
      if (line) addLog(line, e.type === "turnStart" ? "turn" : e.type === "gameOver" || e.type === "lotteryWin" ? "big" : e.type === "card" ? "card" : "");
      for (const f of floatersOf(e)) {
        if (f.amt === 0 || k === 0) continue;
        const fl: Floater = { id: ++idRef.current, seat: f.seat, text: f.life ? `${f.amt > 0 ? "+" : "−"}${pts(Math.abs(f.amt))} LIFE` : `${f.amt > 0 ? "+" : "−"}${short(Math.abs(f.amt))}`, good: f.amt > 0, life: f.life };
        setFloaters((x) => [...x, fl]);
        setTimeout(() => setFloaters((x) => x.filter((y) => y.id !== fl.id)), 1900);
      }
      if (e.type === "turnStart") setLanded(null);
      if (e.type === "setup") setPawn(e.seat, SPACES.find((s) => s.lane === "start" && s.section === e.start)!.id);
      if (k === 0) {
        if (e.type === "move") setPawn(e.seat, e.to);
        if (e.type === "jump" || e.type === "sent") setPawn(e.seat, e.to);
        continue;
      }
      switch (e.type) {
        case "spin": {
          const ms = ANIM_MS.spin * k;
          setSpinMs(ms);
          setSpin({ faces: SPIN_FACES, value: e.value, key: ++idRef.current, label: `${names.who(e.seat)} ${names.v(e.seat, "spin", "spins")}${e.bonus ? ` (+${e.bonus} car)` : ""}` });
          await sleep(ms + 150 * k);
          break;
        }
        case "chance": {
          const ms = ANIM_MS.chance * 0.8 * k;
          setSpinMs(ms);
          setSpin({ faces: CHANCE_FACES, value: e.value, key: ++idRef.current, label: `CHANCE ${CHANCE_WHAT[e.purpose] ?? ""}: ${e.ok ? "yes!" : "no luck"}` });
          await sleep(ms + 250 * k);
          break;
        }
        case "lotterySpin": {
          const ms = ANIM_MS.lottery * 0.8 * k;
          setSpinMs(ms);
          setSpin({ faces: LOTTO_FACES, value: e.value, key: ++idRef.current, label: e.winner === null ? `Lottery: no winner yet, pot ${short(e.pot)}` : `Lottery: ${names.pos(e.winner)} number!` });
          await sleep(ms + 150 * k);
          break;
        }
        case "move":
          for (const i of e.path) { setPawn(e.seat, i); await sleep(ANIM_MS.step * k); }
          break;
        case "jump": case "sent":
          setPawn(e.seat, e.to);
          await sleep(ANIM_MS.money * k);
          break;
        case "space":
          if (!e.passing) setLanded(e.space);
          await sleep(120 * k);
          break;
        case "card":
          showCard({ section: e.section, text: e.text, who: names.who(e.seat) }, ANIM_MS.card * 2 * Math.max(k, 0.5));
          await sleep(ANIM_MS.card * k);
          break;
        case "pad":
          await sleep(ANIM_MS.pad * 0.6 * k);
          break;
        case "promotion": case "demotion": case "babies": case "married": case "invest": case "asset":
          await sleep(ANIM_MS.money * k);
          break;
      }
    }
    setShown(u.view);
    setPawnsBoth(posOf(u.view));
  }, [ctrl, names]);

  useEffect(() => {
    if (busyRef.current || ctrl.queue.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    const u = ctrl.queue.shift()!;
    play(u).catch((e) => console.error(e)).finally(() => { busyRef.current = false; setBusy(false); });
  }, [tick, busy, play, ctrl]);

  const send = (a: Action) => ctrl.send(a);
  const v = shown;
  if (!v) {
    return <div class="ll ll-table"><main class="screen center"><p class="muted">{ctrl.connected ? "Setting up the board…" : "Connecting…"}</p><button class="btn ghost" onClick={onLeave}>Leave</button></main></div>;
  }
  const settled = !busy && ctrl.queue.length === 0;
  const n = v.numPlayers;
  const turnSeat = v.phase === "play" ? v.turn : null;
  const online = ctrl.kind === "online" ? (ctrl as OnlineGame) : null;
  const levelLabel = (s: number) => {
    const si = seats[s];
    if (si?.kind !== "bot" || !si.botLevel || online?.room?.isPublic) return "";
    return ` · ${LEVEL[si.botLevel]}`;
  };
  const order = me !== null && me < n ? [me, ...Array.from({ length: n - 1 }, (_, i) => (me + 1 + i) % n)] : Array.from({ length: n }, (_, i) => i);
  const padShown = padSeat ?? (me !== null && me < n ? me : turnSeat ?? 0);
  const mine = settled && v.pending && v.pending.seat === me;
  const options = mine && v.pending?.kind === "route" ? v.pending.options : [];

  let action: preact.ComponentChildren;
  if (v.phase === "gameOver") action = <div class="ll-decision"><p>The game is over.</p></div>;
  else if (settled) action = <Decision v={v} me={me} names={names} send={send} />;
  else action = <div class="ll-decision waiting"><p>{v.pending && v.pending.seat !== me ? waitingText(v.pending, names) : "…"}</p></div>;

  const over = v.phase === "gameOver" && settled && v.scores ? [...v.log].reverse().find((e) => e.type === "gameOver") as Extract<GameEvent, { type: "gameOver" }> | undefined : undefined;
  const ranked = v.scores ? order.slice().sort((a, b) => v.scores![b] - v.scores![a]) : [];
  return (
    <div class="ll ll-table" data-testid="table">
      <header class="ll-bar">
        <button class="btn ghost small" onClick={onLeave}>Leave</button>
        <Logo height={24} />
        <span class="bar-info">
          {roomCode && <span class="room-code">Room {roomCode} · </span>}Year <b>{Math.min(v.year, v.years)}</b>/{v.years}
          {turnSeat !== null && <> · <b style={{ color: SEAT_COLORS[turnSeat] }}>{names.who(turnSeat)}</b>{turnSeat === me ? "r turn" : "'s turn"}</>}
          {v.lottery && <span class="ll-pot"> · Lottery {short(v.lotteryPot)}</span>}
        </span>
        {!ctrl.connected && <span class="bar-warn">Reconnecting…</span>}
      </header>
      {online && <Presence ctrl={online} />}
      <div class="ll-main">
        <section class="ll-left">
          <div class="ll-boardwrap">
            <Board pawns={pawns.length === n ? pawns : posOf(v)} turnSeat={turnSeat} options={options} onPick={(o) => send({ type: "route", to: o })} landed={landed} focus={info} onSpace={(i) => setInfo(info === i ? null : i)} />
            {card && (
              <div class="ll-card" key={card.id} style={{ "--sc": SECTION_COLORS[card.section] }} role="status" data-testid="life-card" onClick={() => setCard(null)}>
                <span class="ll-card-head">LIFE card · {SECTION_NAMES[card.section]}</span>
                <p>{card.text}</p>
                <span class="ll-card-who">{card.who}</span>
              </div>
            )}
          </div>
          {info !== null && (
            <div class="ll-spaceinfo" role="status">
              <b>{spaceName(SPACES[info])}</b> <span class="muted">({SECTION_NAMES[SPACES[info].section]}, {colorWord(SPACES[info])})</span>
              {v.players.some((p) => p.started && p.pos === info) && <span class="muted"> · {v.players.filter((p) => p.started && p.pos === info).map((p) => names.who(p.seat)).join(", ")}</span>}
              <button class="btn small ghost" onClick={() => setInfo(null)}>Close</button>
            </div>
          )}
        </section>
        <aside class="ll-side">
          <div class="ll-actionrow">
            <Spinner spin={spin} durationMs={spinMs} size={118} />
            <div class="ll-action">{action}</div>
          </div>
          {ctrl.lastError && <p class="error" role="alert" data-testid="error">{ctrl.lastError}</p>}
          <Pad v={v} seat={padShown} seats={seats} me={me} onSeat={setPadSeat} floaters={floaters} />
          <ul class="ll-standings" aria-label="Players">
            {order.map((s) => {
              const p = v.players[s];
              return (
                <li key={s} class={`${s === turnSeat ? "turn" : ""}${s === padShown ? " shown" : ""}`} style={{ "--pc": SEAT_COLORS[s] }} onClick={() => setPadSeat(s)}>
                  <span class="dot" /><span class="nm">{names.who(s)}<small>{levelLabel(s)}</small></span>
                  <span class="mo">{short(p.money)}</span><span class="li">{pts(p.life)} L</span>
                  <span class="sec" style={{ color: p.started ? SECTION_COLORS[SPACES[p.pos].section] : undefined }}>{p.started ? SECTION_NAMES[SPACES[p.pos].section] : "—"}</span>
                </li>
              );
            })}
          </ul>
          {me === null && online && <Spectate ctrl={online} />}
          <section class="ll-log" aria-label="Game log">
            <h3>Life story</h3>
            <ol>{log.map((l) => <li key={l.id} class={l.cls}>{l.text}</li>)}</ol>
          </section>
        </aside>
      </div>
      {over && v.scores && (
        <div class="ll-over" role="dialog" aria-label="Game over" data-testid="game-over">
          <div class="over-in">
            <p class="over-kicker">The secret rate was</p>
            <p class="ll-rate" data-testid="rate">${over.rate} = 1 LIFE point</p>
            <h2>{v.winners?.includes(me ?? -1) ? (v.winners.length > 1 ? "You share the win!" : "You win!") : `${(v.winners ?? []).map((s) => names.who(s)).join(" and ")} ${(v.winners ?? []).length > 1 ? "share the win" : "wins"}`}</h2>
            <ol class="over-list">
              {ranked.map((s, rank) => (
                <li key={s} class={v.winners?.includes(s) ? "win" : ""} style={{ "--pc": SEAT_COLORS[s] }}>
                  <div class="ol-head"><span class="ol-rank">{rank + 1}</span><span class="dot" /><span class="ol-name">{names.who(s)}</span><b class="ol-score">{pts(v.scores![s])} LIFE</b></div>
                  <div class="ol-sub">{pts(over.life[s])} LIFE points + {money(over.money[s])} ({over.sales[s] ? `incl. ${money(over.sales[s])} from sales` : "nothing to sell"}) = {over.moneyLife[s] >= 0 ? "+" : ""}{pts(over.moneyLife[s])}</div>
                </li>
              ))}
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
    <div class="ll-spectate">
      <p class="muted">You are watching.{bots.length > 0 && " Take a bot's seat to join in:"}</p>
      {bots.length > 0 && <div class="btn-row">{bots.map((s) => <button key={s.seat} class="btn small" onClick={() => ctrl.sit(s.seat)}>Sit in for {s.name}</button>)}</div>}
    </div>
  );
}
