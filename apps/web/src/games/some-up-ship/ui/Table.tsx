import {
  ANIM_MS, CARDS, COMPANIES, DEEDS, HOMES, SPACES, leaseDue,
  type CardId, type GameEvent, type PlayerView,
} from "@bgo/some-up-ship-engine";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useRerender } from "../../../shared/hooks";
import type { GameController, Update } from "../game/controller";
import type { OnlineGame } from "../game/online";
import { Board, Die } from "./Board";
import { Decision, waitingText } from "./Decision";
import { DarePanel } from "./dares/DareOverlay";
import { eventText, makeNameOf, money, needleLabel } from "./fmt";
import { PlayerPanel, WorthRace, type Floater } from "./Players";
import { Presence } from "./Presence";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
/** Debug hook: window.__sus.animScale (0 = no animation). */
const animScale = () => {
  const s = (window as unknown as { __sus?: { animScale?: number } }).__sus?.animScale;
  return typeof s === "number" ? s : 1;
};
const LEVEL: Record<string, string> = { easy: "Easy", normal: "Normal", hard: "Hard" };

interface LogLine { id: number; text: string; cls: string }
interface CardShow { id: number; card: CardId; seat: number }
interface Banner { id: number; text: string; dice?: number[] }

function useCtrl(ctrl: GameController): number {
  const [bump, n] = useRerender();
  useEffect(() => { const un = ctrl.subscribe(bump); bump(); return un; }, [ctrl, bump]);
  return n;
}

function moneyFloaters(e: GameEvent): { seat: number; amt: number }[] {
  switch (e.type) {
    case "dividend": return [{ seat: e.seat, amt: e.amount }];
    case "gain": return [{ seat: e.seat, amt: e.amount }];
    case "payday": return [{ seat: e.seat, amt: e.amount }];
    case "buyShares": return [{ seat: e.seat, amt: -e.shares * e.price }];
    case "sellShares": return [{ seat: e.seat, amt: e.shares * e.price }];
    case "paid": return [...(e.amount > 0 ? [{ seat: e.from, amt: -e.amount }] : []), ...(typeof e.to === "number" ? [{ seat: e.to, amt: e.amount }] : [])];
    case "built": return [{ seat: e.seat, amt: -e.cost }];
    case "mortgaged": return [{ seat: e.seat, amt: e.amount }];
    case "unmortgaged": return [{ seat: e.seat, amt: -e.amount }];
    default: return [];
  }
}

function spaceInfo(v: PlayerView, i: number, names: string[]): string[] {
  const sp = SPACES[i];
  const out = [`Needle ${sp.delta === 0 ? "does not move" : `${sp.delta > 0 ? "Up" : "Down"} ${Math.abs(sp.delta)}`} · next move ${sp.arrow === "both" ? "either way" : sp.arrow === "cw" ? "clockwise" : "counter-clockwise"}`];
  switch (sp.type) {
    case "company": out.unshift(`Dividend $${sp.dividend} per ${COMPANIES[sp.company!].short} share you hold, then buy shares at ${money(v.prices[sp.company!])} or draw a Hustle card.`); break;
    case "meeting": out.unshift(`Buy 1 share at ${money(v.prices[sp.company!])}, roll a die, get roll × your ${COMPANIES[sp.company!].short} shares free.`); break;
    case "realEstate": {
      const d = DEEDS[sp.deed!], st = v.deeds[sp.deed!];
      out.unshift(st.owner === null ? `For sale: ${money(d.price)}.` : `Owned by ${names[st.owner]}: ${st.stories} ${st.stories === 1 ? "story" : "stories"}${st.mortgaged ? ", mortgaged (no lease)" : ""}. Lease now ${money(v.viewer !== null && v.viewer !== st.owner ? leaseDue(v, sp.deed!, v.viewer) : d.leases[Math.min(4, st.stories)])}.`);
      break;
    }
    case "trophyShop": out.unshift(`Buy a trophy for $2,000 (${v.trophyPool.length} left), or it goes to auction.`); break;
    case "hustle": out.unshift("Draw a Hustle card."); break;
    case "showdown": out.unshift("Challenge opponents to a one-die roll-off for a stake."); break;
    case "openMarket": out.unshift("Buy shares of any company at board price."); break;
    case "jackpot": out.unshift(`Take the whole Jackpot Jar (${money(v.jar)}).`); break;
    case "payday": out.unshift("Collect $1,000 for passing or landing; choose your direction."); break;
    case "audit": out.unshift("Pay 20% of cash, property and trophies to the Jar."); break;
    case "meltdown": case "middleman": out.unshift("Pay $10 per share you hold to the Jar."); break;
    case "highRoller": out.unshift("Gamble against the Bank or other players."); break;
  }
  return out;
}

export function Table({ ctrl, onLeave, roomCode }: { ctrl: GameController; onLeave: () => void; roomCode?: string }) {
  const tick = useCtrl(ctrl);
  const [shown, setShown] = useState<PlayerView | null>(null);
  const [pawns, setPawns] = useState<(number | null)[]>([]);
  const pawnsRef = useRef<(number | null)[]>([]);
  const [needle, setNeedle] = useState(0);
  const [dice, setDice] = useState<{ vals: [number, number]; rolling: boolean } | null>(null);
  const [card, setCard] = useState<CardShow | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [log, setLog] = useState<LogLine[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [info, setInfo] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const idRef = useRef(0);
  const [, setNow] = useState(0);

  const me = ctrl.mySeat;
  const seats = ctrl.seats;
  const nameOf = useMemo(() => makeNameOf(seats, me), [seats, me]);
  const n = shown?.numPlayers ?? ctrl.view?.numPlayers ?? 0;
  const names = Array.from({ length: n }, (_, s) => seats[s]?.name ?? `Player ${s + 1}`);
  const meNames = names.map((x, s) => (s === me ? "You" : x));
  const colors = shown ? shown.players.map((p) => HOMES[p.home].color) : [];

  const setPawnsBoth = (p: (number | null)[]) => { pawnsRef.current = p; setPawns(p); };
  const setPawn = (seat: number, pos: number | null) => { const p = pawnsRef.current.slice(); p[seat] = pos; setPawnsBoth(p); };
  const addLog = (text: string, cls = "") => setLog((l) => [{ id: ++idRef.current, text, cls }, ...l].slice(0, 120));

  const play = useCallback(async (u: Update) => {
    const backlog = ctrl.queue.length;
    const k = animScale() * (backlog > 2 ? 0.2 : backlog > 0 ? 0.6 : 1);
    if (pawnsRef.current.length !== u.view.players.length) setPawnsBoth(u.view.players.map((p) => p.pos));
    for (const e of u.events) {
      const line = eventText(e, nameOf);
      if (line) addLog(line, e.type === "turnStart" ? "turn" : e.type === "gameOver" || e.type === "declare" ? "big" : e.type === "dareStart" || e.type === "dareEnd" ? "dare" : "");
      for (const f of moneyFloaters(e)) {
        if (f.amt === 0 || f.seat < 0) continue;
        const fl: Floater = { id: ++idRef.current, seat: f.seat, text: `${f.amt > 0 ? "+" : "−"}${money(Math.abs(f.amt))}`, good: f.amt > 0 };
        setFloaters((x) => [...x, fl]);
        setTimeout(() => setFloaters((x) => x.filter((y) => y.id !== fl.id)), 1700);
      }
      if (k === 0) continue;
      switch (e.type) {
        case "dice":
          setDice({ vals: e.dice, rolling: true });
          await sleep(ANIM_MS.dice * 0.65 * k);
          setDice({ vals: e.dice, rolling: false });
          await sleep(ANIM_MS.dice * 0.35 * k);
          break;
        case "move":
          for (const i of e.path) { setPawn(e.seat, i); await sleep(ANIM_MS.step * k); }
          break;
        case "teleport":
          setPawn(e.seat, e.to);
          await sleep(ANIM_MS.step * 6 * k);
          break;
        case "needle":
          setNeedle(e.to);
          await sleep(ANIM_MS.needle * k);
          break;
        case "card": {
          const c = { id: ++idRef.current, card: e.card, seat: e.seat };
          setCard(c);
          setTimeout(() => setCard((x) => (x && x.id === c.id ? null : x)), 3600 * Math.max(k, 0.5));
          await sleep(ANIM_MS.card * k);
          break;
        }
        case "meeting": {
          const b = { id: ++idRef.current, text: `Board meeting: rolled ${e.roll} → +${e.received} shares`, dice: [e.roll] };
          setBanner(b); setTimeout(() => setBanner((x) => (x?.id === b.id ? null : x)), 2400);
          await sleep(ANIM_MS.rolls * k);
          break;
        }
        case "rolls": {
          const last = e.rolls[e.rolls.length - 1] ?? [];
          const b = { id: ++idRef.current, text: `${last.map((r) => `${r.seat === "bank" ? "Bank" : nameOf(r.seat)} ${r.roll}`).join(" · ")} → ${e.winner === "bank" ? "the Bank" : nameOf(e.winner)} ${e.winner === me ? "win" : "wins"}${e.rolls.length > 1 ? ` (after ${e.rolls.length - 1} re-roll${e.rolls.length > 2 ? "s" : ""})` : ""}` };
          setBanner(b); setTimeout(() => setBanner((x) => (x?.id === b.id ? null : x)), 3000);
          await sleep(ANIM_MS.rolls * k);
          break;
        }
        case "coinFlip": {
          const b = { id: ++idRef.current, text: `Coin flip: ${e.heads ? "HEADS — shares lost" : "TAILS — shares doubled"}` };
          setBanner(b); setTimeout(() => setBanner((x) => (x?.id === b.id ? null : x)), 2600);
          await sleep(ANIM_MS.rolls * k);
          break;
        }
        case "bankrupt": {
          setPawn(e.seat, null);
          const b = { id: ++idRef.current, text: `${nameOf(e.seat)} ${e.seat === me ? "go" : "goes"} BUST!` };
          setBanner(b); setTimeout(() => setBanner((x) => (x?.id === b.id ? null : x)), 2600);
          await sleep(ANIM_MS.bankrupt * k);
          break;
        }
        case "declare": case "pill": case "declareFailed": case "swap": {
          const b = { id: ++idRef.current, text: line ?? "" };
          setBanner(b); setTimeout(() => setBanner((x) => (x?.id === b.id ? null : x)), 3000);
          await sleep(ANIM_MS.bankrupt * k);
          break;
        }
        case "dividend": case "paid": case "gain": case "buyShares": case "sellShares": case "payday":
          await sleep(ANIM_MS.money * 0.6 * k);
          break;
        case "auctionStart": case "bid": case "auctionEnd":
          await sleep(ANIM_MS.auction * k);
          break;
      }
    }
    setShown(u.view);
    setPawnsBoth(u.view.players.map((p) => p.pos));
    setNeedle(u.view.needle);
    if (u.view.lastRoll) setDice({ vals: u.view.lastRoll, rolling: false });
  }, [ctrl, nameOf, me]);

  useEffect(() => {
    if (busyRef.current || ctrl.queue.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    const u = ctrl.queue.shift()!;
    play(u).catch((e) => console.error(e)).finally(() => { busyRef.current = false; setBusy(false); });
  }, [tick, busy, play, ctrl]);

  // Clock for the AFK countdown and intro timers.
  useEffect(() => { const t = setInterval(() => setNow((x) => x + 1), 1000); return () => clearInterval(t); }, []);

  const send = (a: Parameters<GameController["send"]>[0]) => { setPicking(false); ctrl.send(a); };
  const v = shown;
  if (!v) {
    return <div class="sus"><main class="screen center"><p class="muted">{ctrl.connected ? "Shuffling the Hustle deck…" : "Connecting…"}</p><button class="btn ghost" onClick={onLeave}>Leave</button></main></div>;
  }
  const settled = !busy && ctrl.queue.length === 0;
  const turnSeat = v.phase === "play" ? v.turn : null;
  const pend = v.pending;
  const live = ctrl.dare;
  const online = ctrl.kind === "online" ? (ctrl as OnlineGame) : null;
  const levelLabel = (s: number) => {
    const info = seats[s];
    if (info?.kind !== "bot" || !info.botLevel) return undefined;
    if (online?.room?.isPublic) return undefined;
    return LEVEL[info.botLevel];
  };
  const order = me !== null && me < n ? [me, ...Array.from({ length: n - 1 }, (_, i) => (me + 1 + i) % n)] : Array.from({ length: n }, (_, i) => i);
  const sorted = v.phase === "gameOver" ? v.players.slice().sort((a, b) => b.worth - a.worth) : [];
  return (
    <div class="sus sus-table" data-testid="table">
      <header class="sus-bar">
        <button class="btn ghost small" onClick={onLeave}>Leave</button>
        <span class="bar-title">Some Up Ship</span>
        <span class="bar-info">{roomCode && <span class="room-code">Room {roomCode} · </span>}Turn {v.turnCount}{turnSeat !== null && <> · <b style={{ color: colors[turnSeat] }}>{meNames[turnSeat]}</b>{turnSeat === me ? "r move" : "'s move"}</>}</span>
        {!ctrl.connected && <span class="bar-warn">Reconnecting…</span>}
      </header>
      {online && <Presence ctrl={online} />}
      <div class="sus-main">
        <section class="sus-board-wrap">
          <Board v={v} pawns={pawns.length === n ? pawns : v.players.map((p) => p.pos)} needle={needle} dice={dice} turnSeat={turnSeat} names={names}
            pick={picking && settled && pend?.kind === "pickSpace" && pend.seat === me ? (i) => send({ type: "pickSpace", space: i }) : null}
            onSpace={(i) => setInfo(info === i ? null : i)} focus={info} />
          {banner && <div class="sus-banner" role="status" key={banner.id}>{banner.dice && <svg viewBox="-30 -30 60 60" class="banner-die"><Die value={banner.dice[0]} x={0} y={0} size={44} /></svg>}{banner.text}</div>}
          {card && (
            <button class="sus-card" key={card.id} onClick={() => setCard(null)} aria-label="Hustle card, tap to dismiss" data-testid="card">
              <span class="hc-top">HUSTLE · {meNames[card.seat]}</span>
              <span class="hc-title">{CARDS[card.card].title}</span>
              <span class="hc-text">{CARDS[card.card].text}</span>
            </button>
          )}
          {info !== null && (
            <div class="sus-info" role="dialog" aria-label={SPACES[info].name}>
              <b>{SPACES[info].name}</b>
              {spaceInfo(v, info, meNames).map((l, k) => <p key={k}>{l}</p>)}
              <button class="btn small ghost" onClick={() => setInfo(null)}>Close</button>
            </div>
          )}
          {v.phase === "gameOver" && settled && !live && (
            <div class="sus-over" role="dialog" aria-label="Game over" data-testid="game-over">
              <h2>{v.winner === me ? "You out-bragged them all!" : `${meNames[v.winner ?? 0]} wins!`}</h2>
              <p class="muted">{v.endReason === "stalemate" ? "The turn limit was reached: the richest player wins." : `Declared victory with ${money(v.players[v.winner ?? 0].worth)} and survived the Bitter Pills.`}</p>
              <ol class="over-list">{sorted.map((p) => <li key={p.seat} style={{ "--pc": HOMES[p.home].color }}><span>{meNames[p.seat]}</span><b>{money(p.worth)}</b></li>)}</ol>
              <div class="btn-row"><button class="btn primary big" data-testid="rematch" onClick={() => ctrl.rematch()}>Play again</button><button class="btn" onClick={onLeave}>Home</button></div>
            </div>
          )}
        </section>
        <aside class="sus-side">
          <div class="sus-status">
            <span>Needle <b>{needleLabel(v.needle)}</b></span>
            <span>Jar <b>{money(v.jar)}</b></span>
            <span>Target <b>{money(v.target)}</b></span>
          </div>
          {settled && !live ? <Decision v={v} me={me} names={meNames} send={send} picking={picking} setPicking={setPicking} /> : <div class="sus-decision waiting"><p>{live ? "Dare in progress…" : ctrl.view?.pending && ctrl.view.pending.seat !== me ? waitingText(ctrl.view.pending, meNames) : "…"}</p></div>}
          {ctrl.lastError && <p class="error" role="alert">{ctrl.lastError}</p>}
          <WorthRace v={v} names={meNames} />
          <div class="sus-players">
            {order.map((s) => <PlayerPanel key={s} v={v} seat={s} info={seats[s]} me={s === me} turn={s === turnSeat} floaters={floaters} levelLabel={levelLabel(s)} />)}
          </div>
          {me === null && online && <Spectate ctrl={online} />}
          <section class="sus-log" aria-label="Game log">
            <h3>Ticker tape</h3>
            <ol>{log.map((l) => <li key={l.id} class={l.cls}>{l.text}</li>)}</ol>
          </section>
        </aside>
      </div>
      {live && <DarePanel live={live} mySeat={me} names={names} colors={colors} send={(i) => ctrl.dareInput(i)} subscribe={(f) => ctrl.subscribeDare(f)} />}
    </div>
  );
}

function Spectate({ ctrl }: { ctrl: OnlineGame }) {
  const bots = ctrl.seats.filter((s) => s.kind === "bot");
  return (
    <div class="sus-spectate card-panel">
      <p class="muted">You are watching.{bots.length > 0 && " Take a bot's seat to join in:"}</p>
      {bots.length > 0 && <div class="btn-row">{bots.map((s) => <button key={s.seat} class="btn small" onClick={() => ctrl.sit(s.seat)}>Sit in for {s.name}</button>)}</div>}
    </div>
  );
}
