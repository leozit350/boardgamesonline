import { MAX_PLAYERS, MIN_PLAYERS, type BotLevel } from "@bgo/life-lanes-engine";
import { useEffect, useRef, useState } from "preact/hooks";
import { Seg } from "../../../shared/Seg";
import { useRerender } from "../../../shared/hooks";
import { go } from "../../../shared/nav";
import { OnlineGame } from "../game/online";
import { HOME, roomHash } from "../routes";
import { LEVELS, LevelSelect } from "./levels";
import { Logo } from "./Logo";
import { Table } from "./Table";

import { YEARS } from "./Home";

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function RoomPage({ code }: { code: string }) {
  const ref = useRef<OnlineGame | null>(null);
  if (!ref.current || ref.current.code !== code) { ref.current?.dispose(); ref.current = new OnlineGame(code); }
  const g = ref.current;
  const [bump] = useRerender();
  useEffect(() => { const un = g.subscribe(bump); bump(); return un; }, [g, bump]);
  useEffect(() => {
    const w = window as unknown as { __ll?: Record<string, unknown> };
    w.__ll = {
      animScale: w.__ll?.animScale ?? 1, ctrl: g,
      get state() { return g.view; }, get view() { return g.view; },
      act: (a: Parameters<OnlineGame["send"]>[0]) => g.send(a),
    };
    return () => g.dispose();
  }, [g]);
  const [copied, setCopied] = useState(false);

  const leave = () => { g.stand(); go(HOME); };
  const room = g.room;
  const inGame = g.view !== null || g.queue.length > 0 || (room && room.status !== "lobby");
  if (inGame) return <Table ctrl={g} onLeave={leave} roomCode={code} />;

  const link = location.origin + location.pathname + roomHash(code);
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } };

  if (!room) {
    return (
      <div class="ll ll-page"><main class="screen center">
        <Logo height={56} />
        <p class="muted">{g.connected ? "Joining room…" : "Connecting…"}</p>
        <p>Room <b class="ll-code">{code}</b></p>
        {g.lastError && <p class="error">{g.lastError}</p>}
        <button class="btn ghost" onClick={leave}>Home</button>
      </main></div>
    );
  }
  const host = g.isHost;
  const me = g.mySeat;
  const priv = !room.isPublic;
  return (
    <div class="ll ll-page"><main class="screen ll-lobby">
      <header class="ll-lobby-bar"><button class="btn ghost small" onClick={leave}>Leave</button><Logo height={40} /></header>
      <section class="card-panel">
        <h2>Room <span class="ll-code">{room.code}</span> <small class="muted">{room.isPublic ? "public" : "private"} · {room.years} years</small></h2>
        <div class="ll-share">
          <input readOnly value={link} aria-label="Share link" onFocus={(e) => (e.target as HTMLInputElement).select()} />
          <button class="btn" onClick={copy}>{copied ? "Copied" : "Copy link"}</button>
        </div>
        <ul class="ll-seats">
          {room.seats.map((s) => (
            <li key={s.seat} class={me === s.seat ? "me" : ""}>
              <span class={`seat-dot ${s.kind === "human" && !s.connected ? "off" : ""}`} />
              <span class="seat-name">{s.name}{me === s.seat && " (you)"}</span>
              <span class="seat-badge">{s.kind === "bot" ? `bot${s.botLevel && priv && !host ? ` · ${cap(s.botLevel)}` : ""}` : s.connected ? "human" : "away"}</span>
              {s.kind === "bot" && host && priv && <LevelSelect value={(s.botLevel ?? room.botLevel ?? "normal") as BotLevel} label={`Seat ${s.seat + 1} bot difficulty`} onChange={(l) => g.seatLevel(s.seat, l)} />}
              {s.kind === "bot" && me === null && <button class="btn small" onClick={() => g.sit(s.seat)}>Sit here</button>}
              {s.kind === "bot" && me !== null && me !== s.seat && <button class="btn small ghost" onClick={() => g.sit(s.seat)}>Move here</button>}
              {me === s.seat && <button class="btn small ghost" onClick={() => g.stand()}>Stand</button>}
            </li>
          ))}
        </ul>
        {room.spectators > 0 && <p class="hint">{room.spectators} watching</p>}
        {host ? (
          <div class="ll-host">
            <div class="row"><span>Players</span><Seg label="Players" value={room.numPlayers} onChange={(n) => g.config({ numPlayers: n })} options={Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ v: MIN_PLAYERS + i, t: String(MIN_PLAYERS + i) }))} /></div>
            <div class="row"><span>Years</span><Seg label="Years" value={room.years} onChange={(y) => g.config({ years: y })} options={YEARS} /></div>
            {priv && <div class="row"><span>All bots</span><Seg<BotLevel> label="Bot difficulty" value={(room.botLevel ?? "normal") as BotLevel} onChange={(l) => g.config({ botLevel: l })} options={LEVELS} /></div>}
            <button class="btn primary big" data-testid="start" onClick={() => g.start()}>Start game</button>
            <p class="hint">Empty seats are played by bots.</p>
          </div>
        ) : <p class="muted">{room.hostId ? "Waiting for the host to start…" : "Waiting for the game to start…"}{room.isPublic && " Public rooms start automatically shortly after the first player sits."}</p>}
        {g.lastError && <p class="error" role="alert">{g.lastError}</p>}
        {!g.connected && <p class="hint">Reconnecting…</p>}
      </section>
    </main></div>
  );
}
