// SusRoom: one Durable Object per Some Up Ship room code (idFromName(code)).
//
// Owns the GameState, the seats, the WebSocket connections (Hibernation API) and every timer.
// Modelled on the sister project's rooms: seats 2-4, host, per-seat bot levels (public rooms:
// random hidden levels), drop-in on bot seats, drop-out with a held seat and bot takeover, AFK
// handling (never for a lone human among bots), private-room "continue without them", reclaim,
// rematch, chat, idle cleanup, version checks. One alarm multiplexes all persisted timers.
//
// Real-time dares: while state.pending is { kind: "dare" } the room runs the mini-game session
// server-authoritatively (see the "Dares" section below and packages/.../src/protocol.ts).

import { DurableObject } from "cloudflare:workers";
import {
  DARE_BROADCAST_TICKS, DARE_LEAD_MS, DARE_MAX_INPUTS_PER_TICK, HOST, MAX_PLAYERS, MIN_PLAYERS, TICK_MS, CARD_IDS,
  applyAction, botDelayMs, chooseBotAction, createGame, legalActions, sessionBots, sessionInput, sessionStep, sessionView,
  sessionWinners, simulateDare, startSession, toAct, viewFor, MINIGAMES,
} from "@bgo/some-up-ship-engine";
import type {
  ApplyResult, BotLevel, CardId, ClientMsg, DareSession, DareState, GameEvent, GameState, RoomInfo, SeatInfo, ServerMsg,
} from "@bgo/some-up-ship-engine";
import type { Env } from "../env";
import type { LobbySummary } from "./lobby";
import { parseAction } from "./parse";
import { isInt, sanitizeText, validPlayerId } from "../util";

const DEFAULT_TAKEOVER_MS = 45_000;
const DEFAULT_AFK_MS = 90_000;
const DEFAULT_AUTOSTART_MS = 20_000;
const IDLE_MS = 10 * 60_000;
const RESERVE_MS = 30_000;
const MAX_SOCKETS = 40;
/** Alarms can fire a little before their scheduled time in production; treat timers this close as due. */
const ALARM_SLACK_MS = 50;
/** In-memory dare loop period (catch-up stepping, bots, broadcasts). */
const DARE_LOOP_MS = 100;
/** Watchdog alarm while a real-time dare runs: resumes the session after an eviction. */
const DARE_WATCHDOG_MS = 5_000;
/** How often the running session is persisted. */
const DARE_SAVE_MS = 1_000;
/** All-bot dares are simulated at once; the result is applied after this pause. */
const DARE_SIM_MS = 2_000;
const LEVELS: readonly BotLevel[] = ["easy", "normal", "hard"];
const BOT_NAMES = ["Pip", "Juno", "Mox", "Fig", "Nova", "Tilly", "Rex", "Olive", "Zed", "Maple", "Quill", "Bean", "Echo", "Sprout", "Wren", "Dash", "Kiwi", "Otto", "Luna", "Biscuit"];

interface SeatRec {
  kind: "human" | "bot";
  name: string;
  /** Human's id. Kept while a bot holds the seat after a takeover, so they can reclaim it. */
  playerId: string | null;
  botLevel: BotLevel;
  /** Private rooms: this human passed the away timeout; others may continue without them. */
  away?: boolean;
}
interface Reservation { playerId: string; seat: number; expires: number }
interface Timer { kind: "bot" | "takeover" | "idle" | "resv" | "autostart" | "afk" | "dare"; at: number; seat?: number; v?: number }
interface Meta {
  code: string;
  isPublic: boolean;
  numPlayers: number;
  botLevel: BotLevel;
  hostId: string | null;
  status: "lobby" | "playing" | "finished";
  seats: SeatRec[];
  reservations: Reservation[];
  timers: Timer[];
}
interface Att { hello: boolean; playerId: string; name: string; seat: number | null }

/** Persisted dare runtime (storage key "dare"). */
interface DareRt {
  dareId: number;
  /** Every participant is a bot: the result was simulated at once and is applied at `deadline`. */
  sim: boolean;
  startsAt: number;
  deadline: number;
  winners?: number[];
  /** Last saved session (real-time dares). */
  snap?: DareSession;
}
/** In-memory dare state. */
interface DareLive {
  rt: DareRt;
  sess: DareSession | null;
  lastBroadcastTick: number;
  lastSave: number;
  inputs: Map<number, { tick: number; n: number }>;
}

export interface InitOpts {
  code: string;
  isPublic: boolean;
  numPlayers: number;
  hostId: string | null;
  reservePlayerId: string | null;
  startNow: boolean;
  botLevel?: BotLevel;
}

export const isBotLevel = (v: unknown): v is BotLevel => typeof v === "string" && (LEVELS as readonly string[]).includes(v);
export const isPlayerCount = (v: unknown): v is number => isInt(v, MIN_PLAYERS, MAX_PLAYERS);

export class SusRoom extends DurableObject<Env> {
  private meta: Meta | null = null;
  private state: GameState | null = null;
  private storedDare: DareRt | null = null;
  private dare: DareLive | null = null;
  private loopRunning = false;
  private chatTimes = new Map<string, number[]>();
  private stillTimes = new Map<string, number[]>();
  /** What clients are animating now; sets how long bots wait (not persisted: falls back to a default beat). */
  private lastEvents: GameEvent[] | null = null;
  private lastActorWasBot = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const got = await ctx.storage.get<unknown>(["meta", "state", "dare"]);
      this.meta = (got.get("meta") as Meta | undefined) ?? null;
      this.state = (got.get("state") as GameState | undefined) ?? null;
      this.storedDare = (got.get("dare") as DareRt | undefined) ?? null;
    });
  }

  private ms(v: string | undefined, def: number): number {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : def;
  }
  private get takeoverMs() { return this.ms(this.env.TAKEOVER_MS, DEFAULT_TAKEOVER_MS); }
  private get afkMs() { return this.ms(this.env.AFK_MS, DEFAULT_AFK_MS); }
  private get autostartMs() { return this.ms(this.env.AUTOSTART_MS, DEFAULT_AUTOSTART_MS); }

  /** Level for a new bot seat: private rooms use the room's level; public rooms roll a hidden random one. */
  private newBotLevel(): BotLevel {
    if (!this.meta?.isPublic) return this.meta?.botLevel ?? "normal";
    return LEVELS[Math.floor(Math.random() * LEVELS.length)];
  }

  // ------------------------------------------------------------ RPC (from the worker and the lobby)

  async init(o: InitOpts): Promise<boolean> {
    if (this.meta) return false;
    const seats: SeatRec[] = [];
    this.meta = { code: o.code, isPublic: o.isPublic, numPlayers: o.numPlayers, botLevel: o.botLevel ?? "normal", hostId: o.hostId, status: "lobby", seats, reservations: [], timers: [] };
    for (let i = 0; i < o.numPlayers; i++) seats.push({ kind: "bot", name: this.botName(), playerId: null, botLevel: this.newBotLevel() });
    if (o.reservePlayerId) {
      const seat = o.isPublic ? Math.floor(Math.random() * o.numPlayers) : 0;
      this.meta.reservations.push({ playerId: o.reservePlayerId, seat, expires: Date.now() + RESERVE_MS });
      this.addTimer({ kind: "resv", at: Date.now() + RESERVE_MS + 50 });
    }
    if (o.startNow) this.startGame();
    this.reportLobby();
    await this.commit();
    return true;
  }

  /** Reserve a bot seat for quick play. False if this room can't take another player. */
  async reserve(playerId: string): Promise<boolean> {
    const m = this.meta;
    if (!m || !m.isPublic || m.status === "finished" || !validPlayerId(playerId)) return false;
    this.purgeReservations();
    if (m.seats.some((s) => s.playerId === playerId)) return true;
    if (m.reservations.some((r) => r.playerId === playerId)) return true;
    const free = m.seats.map((_, i) => i).filter((i) => m.seats[i].kind === "bot" && !m.seats[i].playerId && !m.reservations.some((r) => r.seat === i));
    if (!free.length) return false;
    const seat = free[Math.floor(Math.random() * free.length)];
    m.reservations.push({ playerId, seat, expires: Date.now() + RESERVE_MS });
    this.addTimer({ kind: "resv", at: Date.now() + RESERVE_MS + 50 });
    this.reportLobby();
    await this.commit();
    return true;
  }

  async info(): Promise<RoomInfo | null> {
    return this.meta ? this.roomInfo() : null;
  }

  // ------------------------------------------------------------ HTTP / WS

  async fetch(req: Request): Promise<Response> {
    if (!this.meta) return new Response("not found", { status: 404 });
    if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response("expected websocket", { status: 426 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS) return new Response("room full", { status: 503 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ hello: false, playerId: "", name: "", seat: null } satisfies Att);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (!this.meta || typeof data !== "string" || data.length > 8192) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(data);
      if (!msg || typeof msg !== "object" || typeof (msg as { t?: unknown }).t !== "string") throw new Error();
    } catch {
      return this.err(ws, "bad_message", "Malformed message");
    }
    this.resumeDare();
    // Hot paths: no persistence per message.
    if (msg.t === "ping") return this.send(ws, { t: "pong" });
    if (msg.t === "dareInput") {
      try { await this.dareInput(ws, msg); } catch (e) { console.error("dareInput error", e); }
      return;
    }
    try {
      await this.handle(ws, msg);
    } catch (e) {
      console.error("handler error", e);
      this.err(ws, "internal", "Internal error");
    }
    await this.commit();
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try { ws.close(code && code !== 1005 && code !== 1006 ? code : 1000, reason); } catch { /* already closed */ }
    await this.onDisconnect(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try { ws.close(1011, "error"); } catch { /* ignore */ }
    await this.onDisconnect(ws);
  }

  private async onDisconnect(ws: WebSocket) {
    const m = this.meta;
    if (!m) return;
    const a = this.att(ws);
    if (a.hello && a.seat !== null && !this.hasOpenSocket(a.playerId, ws)) {
      const seat = m.seats[a.seat];
      if (seat && seat.kind === "human" && seat.playerId === a.playerId && !m.timers.some((t) => t.kind === "takeover" && t.seat === a.seat)) {
        this.addTimer({ kind: "takeover", at: Date.now() + this.takeoverMs, seat: a.seat });
      }
    }
    this.broadcastRoom(ws);
    this.reportLobby(ws);
    await this.commit(ws);
  }

  // ------------------------------------------------------------ message handling

  private async handle(ws: WebSocket, msg: ClientMsg) {
    const m = this.meta!;
    const a = this.att(ws);
    if (msg.t === "hello") return this.hello(ws, a, msg);
    if (!a.hello) return this.err(ws, "hello_required", "Send hello first");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw = msg as any;

    switch (msg.t) {
      case "sit": {
        if (!isInt(raw.seat, 0, m.numPlayers - 1)) return this.err(ws, "bad_seat", "Invalid seat");
        if (m.status === "finished") return this.err(ws, "bad_phase", "Game is over");
        if (a.seat !== null && m.status !== "lobby") return this.err(ws, "already_seated", "You already have a seat");
        this.purgeReservations();
        const target = m.seats[raw.seat];
        if (target.kind !== "bot" || (target.playerId && target.playerId !== a.playerId) || m.reservations.some((r) => r.seat === raw.seat && r.playerId !== a.playerId)) {
          return this.err(ws, "seat_taken", "Seat not available");
        }
        if (a.seat === raw.seat) return;
        if (a.seat !== null) this.makeBot(a.seat, true);
        this.seatHuman(raw.seat, a.playerId, a.name);
        this.afterSeatChange();
        return;
      }
      case "stand": {
        if (a.seat === null) return;
        this.makeBot(a.seat, true);
        this.afterSeatChange();
        return;
      }
      case "config": {
        if (m.status === "finished") return this.err(ws, "bad_phase", "Game is over");
        if (m.hostId !== a.playerId) return this.err(ws, "not_host", "Only the host can do that");
        const n = raw.numPlayers;
        const lv = raw.botLevel;
        if (lv !== undefined && m.isPublic) return this.err(ws, "not_allowed", "The bot level is fixed in public games");
        if (n !== undefined && m.status === "playing") return this.err(ws, "bad_phase", "Game already started");
        if (n === undefined && lv === undefined) return this.err(ws, "bad_config", "Nothing to change");
        if (n !== undefined && !isPlayerCount(n)) return this.err(ws, "bad_config", `numPlayers must be ${MIN_PLAYERS}..${MAX_PLAYERS}`);
        if (lv !== undefined && !isBotLevel(lv)) return this.err(ws, "bad_config", "botLevel must be easy, normal or hard");
        if (n !== undefined && !this.resize(n)) return this.err(ws, "too_many_players", "Too many players seated for that size");
        if (lv !== undefined) { m.botLevel = lv; for (const x of m.seats) if (x.kind === "bot") x.botLevel = lv; }
        this.afterSeatChange();
        return;
      }
      case "seatLevel": {
        if (m.hostId !== a.playerId) return this.err(ws, "not_host", "Only the host can do that");
        if (m.isPublic) return this.err(ws, "not_allowed", "The bot level is fixed in public games");
        if (m.status === "finished") return this.err(ws, "bad_phase", "Game is over");
        if (!isInt(raw.seat, 0, m.numPlayers - 1)) return this.err(ws, "bad_seat", "Invalid seat");
        if (!isBotLevel(raw.level)) return this.err(ws, "bad_config", "level must be easy, normal or hard");
        if (m.seats[raw.seat].kind !== "bot") return this.err(ws, "not_bot", "That seat is not a bot");
        m.seats[raw.seat].botLevel = raw.level;
        this.afterSeatChange();
        return;
      }
      case "continueWithout": {
        if (!isInt(raw.seat, 0, m.numPlayers - 1)) return this.err(ws, "bad_seat", "Invalid seat");
        if (m.isPublic) return this.err(ws, "not_allowed", "Bots take over automatically in public games");
        if (a.seat === null) return this.err(ws, "not_seated", "Only seated players can do that");
        const t = m.seats[raw.seat];
        if (!(t.kind === "human" && t.away === true && t.playerId !== a.playerId)) return this.err(ws, "not_away", "That player is not away");
        this.makeBot(raw.seat, false);
        this.afterSeatChange();
        return;
      }
      case "reclaim": {
        if (a.seat !== null) return;
        const i = m.seats.findIndex((x) => x.playerId === a.playerId && x.kind === "bot");
        if (i < 0) return this.err(ws, "nothing_to_reclaim", "No seat to take back");
        this.seatHuman(i, a.playerId, a.name);
        this.afterSeatChange();
        return;
      }
      case "stillHere": {
        if (a.seat === null || m.status !== "playing") return;
        const now = Date.now();
        const times = (this.stillTimes.get(a.playerId) ?? []).filter((t) => now - t < 5_000);
        if (times.length >= 5) return this.err(ws, "rate_limited", "Slow down");
        times.push(now);
        this.stillTimes.set(a.playerId, times);
        const x = m.seats[a.seat];
        if (!x || x.kind !== "human" || x.playerId !== a.playerId) return;
        if (x.away) { x.away = false; this.broadcastRoom(); }
        if (this.seatsOnClock().includes(a.seat)) this.resetAfk(a.seat);
        return;
      }
      case "start": {
        if (m.status !== "lobby") return this.err(ws, "bad_phase", "Game already started");
        if (m.hostId !== a.playerId) return this.err(ws, "not_host", "Only the host can do that");
        this.startAndBroadcast();
        return;
      }
      case "action": {
        const s = this.state;
        if (a.seat === null) return this.err(ws, "not_seated", "Spectators cannot act");
        if (!s || m.status !== "playing") return this.err(ws, "bad_phase", "No game in progress");
        if (raw.action && typeof raw.action === "object" && raw.action.type === "dareResult") return this.err(ws, "host_only", "Only the host reports dare results");
        const action = parseAction(raw.action);
        if (!action || !isInt(raw.version, 0, 1e9)) return this.err(ws, "bad_action", "Malformed action");
        if (raw.version !== s.version) {
          this.err(ws, "stale", "Your view is out of date");
          this.send(ws, { t: "state", view: viewFor(s, a.seat), events: [] });
          return;
        }
        const rec = m.seats[a.seat];
        if (!rec || rec.kind !== "human" || rec.playerId !== a.playerId) return this.err(ws, "not_your_seat", "A bot holds your seat");
        let res: ApplyResult;
        try {
          res = applyAction(s, a.seat, action);
        } catch (e) {
          const ex = e as { code?: unknown; message?: unknown };
          return this.err(ws, typeof ex?.code === "string" ? ex.code : "illegal", typeof ex?.message === "string" ? ex.message : "Illegal action");
        }
        if (rec.away) rec.away = false;
        m.timers = m.timers.filter((t) => !(t.kind === "afk" && t.seat === a.seat));
        this.applyResult(res, a.seat);
        return;
      }
      case "rematch": {
        if (a.seat === null) return this.err(ws, "not_seated", "Spectators cannot do that");
        if (!this.state || this.state.phase !== "gameOver") return this.err(ws, "bad_phase", "Game is not over");
        this.startAndBroadcast();
        return;
      }
      case "chat": {
        const text = sanitizeText(raw.text, 200);
        if (!text) return;
        const now = Date.now();
        const times = (this.chatTimes.get(a.playerId) ?? []).filter((t) => now - t < 10_000);
        if (times.length >= 5) return this.err(ws, "rate_limited", "Slow down");
        times.push(now);
        this.chatTimes.set(a.playerId, times);
        const from = a.seat !== null ? m.seats[a.seat].name : a.name;
        for (const w of this.openSockets()) if (this.att(w).hello) this.send(w, { t: "chat", from, text, at: now });
        return;
      }
      default:
        if (raw.t === "testCard" && this.env.TEST_HOOKS === "1") return this.testCard(ws, a, raw.card);
        return this.err(ws, "bad_message", "Unknown message type");
    }
  }

  private hello(ws: WebSocket, a: Att, msg: ClientMsg & { t: "hello" }) {
    const m = this.meta!;
    if (a.hello) return this.err(ws, "already_hello", "Already said hello");
    if (!validPlayerId(msg.playerId)) return this.err(ws, "bad_player_id", "Invalid playerId");
    const pid = msg.playerId;
    const name = sanitizeText(msg.name, 20) || "Player";
    this.purgeReservations();

    // Kick older connections of the same player.
    for (const w of this.openSockets(ws)) {
      if (this.att(w).hello && this.att(w).playerId === pid) {
        try { w.serializeAttachment({ ...this.att(w), seat: null, hello: false }); w.close(4001, "replaced"); } catch { /* ignore */ }
      }
    }

    let seat: number | null = null;
    const owned = m.seats.findIndex((s) => s.playerId === pid);
    const resv = m.reservations.find((r) => r.playerId === pid);
    if (owned >= 0) {
      seat = owned; // back to their seat (human, or a bot that took over)
    } else if (m.status !== "finished") {
      const taken = (i: number) => m.seats[i].kind !== "bot" || !!m.seats[i].playerId || m.reservations.some((r) => r.seat === i && r.playerId !== pid);
      if (resv && !taken(resv.seat)) seat = resv.seat;
      else if (m.isPublic || m.status === "lobby") {
        const free = m.seats.map((_, i) => i).find((i) => !taken(i));
        if (free !== undefined) seat = free;
      }
    }
    m.reservations = m.reservations.filter((r) => r.playerId !== pid);
    ws.serializeAttachment({ hello: true, playerId: pid, name, seat: null } satisfies Att);
    if (seat !== null) this.seatHuman(seat, pid, name);
    if (m.hostId === null && seat !== null) m.hostId = pid;

    this.send(ws, { t: "welcome", you: { playerId: pid, seat }, room: this.roomInfo() });
    if (this.state) this.send(ws, { t: "state", view: viewFor(this.state, seat), events: [] });
    // Joining mid-dare: show the running mini-game.
    const d = this.dare;
    if (d && !d.rt.sim && d.sess && this.state?.pending?.kind === "dare") {
      this.send(ws, { t: "dareStart", dare: this.state.pending.dare, tickMs: TICK_MS, startsAt: d.rt.startsAt, deadline: d.rt.deadline });
      this.send(ws, { t: "dareTick", dareId: d.rt.dareId, tick: d.sess.state.tick, view: sessionView(d.sess, seat) });
    }
    this.broadcastRoom();
    this.reportLobby();
  }

  /** TEST_HOOKS only: the caller, deciding before their roll, is put on a declined company space with `card` on top of the deck. */
  private testCard(ws: WebSocket, a: Att, card: unknown) {
    const s = this.state;
    if (a.seat === null || !s || s.pending?.kind !== "preRoll" || s.pending.seat !== a.seat) return this.err(ws, "bad_phase", "Only before your roll");
    if (typeof card !== "string" || !(CARD_IDS as readonly string[]).includes(card) || !s.deck.includes(card as CardId)) return this.err(ws, "bad_card", "Card not in the deck");
    const c: GameState = JSON.parse(JSON.stringify(s));
    c.pending = { kind: "company", seat: a.seat, company: "blandco" };
    c.deck = [card as CardId, ...c.deck.filter((x) => x !== card)];
    c.todo = [{ k: "endLanding", seat: a.seat, doubles: false }];
    c.version = s.version + 1;
    this.state = c;
    this.broadcastState([]);
  }

  // ------------------------------------------------------------ seats

  private botName(): string {
    const used = new Set(this.meta?.seats.map((s) => s.name) ?? []);
    const free = BOT_NAMES.filter((n) => !used.has("Bot " + n));
    const pool = free.length ? free : BOT_NAMES;
    return "Bot " + pool[Math.floor(Math.random() * pool.length)];
  }

  private seatHuman(seat: number, playerId: string, name: string) {
    const m = this.meta!;
    const s = m.seats[seat];
    s.kind = "human";
    s.playerId = playerId;
    s.name = name;
    s.away = false;
    m.timers = m.timers.filter((t) => !((t.kind === "takeover" || t.kind === "afk") && t.seat === seat));
    m.reservations = m.reservations.filter((r) => r.seat !== seat && r.playerId !== playerId);
    this.setSocketSeat(playerId, seat);
    if (m.hostId === null) m.hostId = playerId;
  }

  /** Hand the seat to a bot. forget=true means the human gave it up (no reclaim). */
  private makeBot(seat: number, forget: boolean) {
    const m = this.meta!;
    const s = m.seats[seat];
    const pid = s.playerId;
    s.kind = "bot";
    s.away = false;
    s.botLevel = this.newBotLevel();
    s.name = this.botName();
    if (forget) s.playerId = null;
    m.timers = m.timers.filter((t) => !((t.kind === "takeover" || t.kind === "afk") && t.seat === seat));
    if (pid) this.setSocketSeat(pid, null);
    if (pid && m.hostId === pid) this.reassignHost(pid);
  }

  private reassignHost(leaving: string) {
    const m = this.meta!;
    const humans = m.seats.filter((s) => s.kind === "human" && s.playerId !== leaving);
    const connected = humans.find((s) => s.playerId && this.hasOpenSocket(s.playerId));
    m.hostId = (connected ?? humans[0])?.playerId ?? null;
  }

  private setSocketSeat(playerId: string, seat: number | null) {
    for (const w of this.ctx.getWebSockets()) {
      const a = this.att(w);
      if (a.hello && a.playerId === playerId) w.serializeAttachment({ ...a, seat });
    }
  }

  /** Restart this seat's AFK countdown; refreshes everyone's room info. */
  private resetAfk(seat: number) {
    const m = this.meta!;
    m.timers = m.timers.filter((t) => !(t.kind === "afk" && t.seat === seat));
    this.syncAfkTimers(Date.now());
    this.broadcastRoom();
  }

  private afterSeatChange() {
    this.broadcastRoom();
    if (this.state) this.broadcastState([]);
    this.reportLobby();
  }

  private resize(n: number): boolean {
    const m = this.meta!;
    if (n === m.numPlayers) return true;
    if (n > m.numPlayers) {
      while (m.seats.length < n) m.seats.push({ kind: "bot", name: this.botName(), playerId: null, botLevel: this.newBotLevel() });
    } else {
      const tail = m.seats.slice(n);
      const humans = tail.filter((s) => s.kind === "human");
      const headFree: number[] = [];
      for (let i = 0; i < n; i++) if (m.seats[i].kind === "bot" && !m.seats[i].playerId) headFree.push(i);
      if (humans.length > headFree.length) return false;
      for (const h of humans) {
        const to = headFree.shift()!;
        m.seats[to] = { ...h };
        if (h.playerId) this.setSocketSeat(h.playerId, to);
      }
      m.seats.length = n;
      m.reservations = m.reservations.filter((r) => r.seat < n);
      m.timers = m.timers.filter((t) => t.kind !== "takeover");
      m.seats.forEach((s, i) => {
        if (s.kind === "human" && s.playerId && !this.hasOpenSocket(s.playerId)) this.addTimer({ kind: "takeover", at: Date.now() + this.takeoverMs, seat: i });
      });
    }
    m.numPlayers = n;
    return true;
  }

  // ------------------------------------------------------------ game flow

  private startGame(): ApplyResult {
    const m = this.meta!;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const r = createGame({ numPlayers: m.numPlayers, seed });
    this.state = r.state;
    this.lastEvents = r.events;
    this.lastActorWasBot = false;
    if (m.isPublic) for (const x of m.seats) if (x.kind === "bot") x.botLevel = this.newBotLevel();
    m.status = "playing";
    m.timers = m.timers.filter((t) => t.kind !== "afk" && t.kind !== "bot" && t.kind !== "dare");
    this.syncDare();
    return r;
  }

  private startAndBroadcast() {
    const r = this.startGame();
    this.broadcastState(r.events);
    this.broadcastRoom();
    this.reportLobby();
  }

  /** Install a new state; `actor` = seat that acted (HOST for dare results). */
  private applyResult(res: ApplyResult, actor: number) {
    const m = this.meta!;
    const before = m.status;
    this.state = res.state;
    this.lastEvents = res.events;
    this.lastActorWasBot = actor >= 0 && m.seats[actor]?.kind === "bot";
    if (res.state.phase === "gameOver") m.status = "finished";
    this.broadcastState(res.events);
    if (before !== m.status) this.reportLobby();
    this.broadcastRoom(); // decisions moving between seats drive the AFK countdown
    this.syncDare();
  }

  private botSeatToAct(): number {
    const s = this.state, m = this.meta;
    if (!s || !m || m.status !== "playing") return -1;
    const t = toAct(s);
    return t !== null && t >= 0 && m.seats[t]?.kind === "bot" ? t : -1;
  }

  private botStep() {
    const seat = this.botSeatToAct();
    const s = this.state;
    if (seat < 0 || !s) return;
    const level = this.meta!.seats[seat].botLevel;
    let res: ApplyResult | null = null;
    try {
      res = applyAction(s, seat, chooseBotAction(viewFor(s, seat), level));
    } catch (e) {
      console.error("bot action failed, falling back", e);
      for (const act of legalActions(s, seat)) {
        try { res = applyAction(s, seat, act); break; } catch { /* next */ }
      }
      if (!res) console.error("no legal bot fallback for", s.pending?.kind);
    }
    if (res) this.applyResult(res, seat);
  }

  /** Seat that must decide right now (none while a dare runs). */
  private seatsOnClock(): number[] {
    const s = this.state, m = this.meta;
    if (!s || !m || m.status !== "playing") return [];
    const t = toAct(s);
    return t !== null && t >= 0 ? [t] : [];
  }

  // ------------------------------------------------------------ dares

  /** Make the in-memory dare match state.pending: start, restore after an eviction, or clear. */
  private syncDare() {
    const s = this.state;
    const pend = s && s.phase === "play" ? s.pending : null;
    if (!pend || pend.kind !== "dare") {
      this.dare = null;
      this.storedDare = null;
      return;
    }
    if (this.dare && this.dare.rt.dareId === pend.dare.id) return;
    const stored = this.storedDare && this.storedDare.dareId === pend.dare.id ? this.storedDare : null;
    if (stored) {
      const sess = stored.sim ? null : stored.snap ?? startSession(pend.dare);
      this.dare = { rt: stored, sess, lastBroadcastTick: -DARE_BROADCAST_TICKS, lastSave: Date.now(), inputs: new Map() };
    } else this.beginDare(pend.dare);
    if (!this.dare!.rt.sim) this.startLoop();
  }

  /** Called on every wake-up path: an evicted room rebuilds its dare from storage and resumes the loop. */
  private resumeDare() {
    if (this.state?.pending?.kind === "dare") {
      if (!this.dare) this.syncDare();
      else if (!this.dare.rt.sim) this.startLoop();
    }
  }

  private beginDare(dare: DareState) {
    const m = this.meta!;
    const now = Date.now();
    const allBots = dare.participants.every((q) => m.seats[q]?.kind === "bot");
    if (allBots) {
      let winners: number[] = [];
      try { winners = simulateDare(dare, dare.participants.map((q) => m.seats[q].botLevel), (Math.random() * 4294967296) >>> 0); } catch (e) { console.error("simulateDare failed", e); }
      this.dare = { rt: { dareId: dare.id, sim: true, startsAt: now, deadline: now + DARE_SIM_MS, winners }, sess: null, lastBroadcastTick: 0, lastSave: now, inputs: new Map() };
      return;
    }
    const sess = startSession(dare);
    const startsAt = now + DARE_LEAD_MS;
    this.dare = { rt: { dareId: dare.id, sim: false, startsAt, deadline: startsAt + dare.timeLimitMs, snap: sess }, sess, lastBroadcastTick: -DARE_BROADCAST_TICKS, lastSave: now, inputs: new Map() };
    for (const w of this.openSockets()) {
      if (this.att(w).hello) this.send(w, { t: "dareStart", dare, tickMs: TICK_MS, startsAt, deadline: startsAt + dare.timeLimitMs });
    }
  }

  /** Participants played by a bot this tick: bot seats at their level, away/disconnected humans at normal. */
  private dareBots(sess: DareSession): { seat: number; level: BotLevel }[] {
    const m = this.meta!;
    const out: { seat: number; level: BotLevel }[] = [];
    for (const q of sess.seats) {
      const x = m.seats[q];
      if (!x) continue;
      if (x.kind === "bot") out.push({ seat: q, level: x.botLevel });
      else if (x.away || !x.playerId || !this.hasOpenSocket(x.playerId)) out.push({ seat: q, level: "normal" });
    }
    return out;
  }

  /** Step the session up to wall-clock time, broadcast, save; finishes the dare when over or past the deadline. */
  private async pumpDare(): Promise<void> {
    const d = this.dare;
    if (!d) return;
    const now = Date.now();
    if (d.rt.sim) {
      if (now + ALARM_SLACK_MS >= d.rt.deadline) await this.finishDare();
      return;
    }
    const sess = d.sess!;
    const target = Math.floor((now - d.rt.startsAt) / TICK_MS);
    const cap = MINIGAMES[sess.kind].maxTicks + 2;
    if (target > 0) {
      const bots = this.dareBots(sess);
      for (let i = 0; i < cap && sess.state.tick < target && !sess.state.over; i++) {
        sessionBots(sess, bots, Math.random);
        sessionStep(sess);
      }
    }
    if (sess.state.over || now >= d.rt.deadline) {
      await this.finishDare();
      return;
    }
    if (sess.state.tick - d.lastBroadcastTick >= DARE_BROADCAST_TICKS) this.broadcastDareTick(d);
    if (now - d.lastSave >= DARE_SAVE_MS) {
      d.lastSave = now;
      d.rt.snap = sess;
      await this.ctx.storage.put("dare", d.rt);
    }
  }

  private broadcastDareTick(d: DareLive) {
    const sess = d.sess!;
    d.lastBroadcastTick = sess.state.tick;
    const views = new Map<number | null, string>();
    for (const w of this.openSockets()) {
      const a = this.att(w);
      if (!a.hello) continue;
      const key = a.seat !== null && sess.seats.includes(a.seat) ? a.seat : null;
      let msg = views.get(key);
      if (msg === undefined) {
        msg = JSON.stringify({ t: "dareTick", dareId: d.rt.dareId, tick: sess.state.tick, view: sessionView(sess, key) } satisfies ServerMsg);
        views.set(key, msg);
      }
      try { w.send(msg); } catch { /* socket gone */ }
    }
  }

  private async finishDare() {
    const d = this.dare, s = this.state;
    if (!d || !s || s.pending?.kind !== "dare" || s.pending.dare.id !== d.rt.dareId) {
      this.dare = null;
      return;
    }
    let winners: number[];
    let reason: string;
    if (d.rt.sim) {
      winners = d.rt.winners ?? [];
      reason = "simulated";
    } else {
      const sess = d.sess!;
      winners = sessionWinners(sess);
      reason = sess.state.over ? sess.state.endReason ?? "win" : "timeout";
      this.broadcastDareTick(d);
    }
    this.dare = null;
    this.storedDare = null;
    for (const w of this.openSockets()) if (this.att(w).hello) this.send(w, { t: "dareEnd", dareId: d.rt.dareId, winners, reason });
    let res: ApplyResult;
    try {
      res = applyAction(s, HOST, { type: "dareResult", winners });
    } catch (e) {
      console.error("dareResult rejected, settling as a draw", e);
      res = applyAction(s, HOST, { type: "dareResult", winners: [] });
    }
    this.meta!.timers = this.meta!.timers.filter((t) => t.kind !== "dare");
    this.applyResult(res, HOST);
    await this.commit();
  }

  /** In-memory loop while a real-time dare runs. Brief by design (a dare lasts minutes at most). */
  private startLoop() {
    if (this.loopRunning) return;
    this.loopRunning = true;
    const tick = async () => {
      try {
        await this.pumpDare();
      } catch (e) {
        console.error("dare loop error", e);
      }
      if (this.dare && !this.dare.rt.sim) setTimeout(tick, DARE_LOOP_MS);
      else this.loopRunning = false;
    };
    setTimeout(tick, DARE_LOOP_MS);
  }

  private async dareInput(ws: WebSocket, msg: ClientMsg & { t: "dareInput" }) {
    const a = this.att(ws);
    const d = this.dare;
    if (!a.hello || a.seat === null || !d || d.rt.sim || !d.sess || msg.dareId !== d.rt.dareId) return;
    const rec = this.meta!.seats[a.seat];
    if (!rec || rec.kind !== "human" || rec.playerId !== a.playerId || !d.sess.seats.includes(a.seat)) return;
    await this.pumpDare();
    if (this.dare !== d || d.sess.state.over) return;
    const tick = d.sess.state.tick;
    const r = d.inputs.get(a.seat);
    if (r && r.tick === tick) {
      if (r.n >= DARE_MAX_INPUTS_PER_TICK) return;
      r.n++;
    } else d.inputs.set(a.seat, { tick, n: 1 });
    if (rec.away) { rec.away = false; this.broadcastRoom(); }
    sessionInput(d.sess, a.seat, msg.input);
    if (d.sess.state.over) await this.finishDare();
  }

  // ------------------------------------------------------------ timers

  private addTimer(t: Timer) {
    this.meta!.timers.push(t);
  }

  /** Recompute derived timers, persist, and (re)arm the single alarm. */
  private async commit(exclude?: WebSocket) {
    const m = this.meta;
    if (!m) return;
    const now = Date.now();
    const sockets = this.openSockets(exclude).length;
    const s = this.state;
    // Keep a pending bot timer for the same game version: re-creating it on every commit would
    // push it forward forever when alarms fire slightly early.
    const keepBot = m.timers.find((t) => t.kind === "bot" && t.v === s?.version);
    m.timers = m.timers.filter((t) => t.kind !== "bot");
    const afkKey = () => m.timers.filter((t) => t.kind === "afk").map((t) => t.seat).sort().join();
    const afkBefore = afkKey();
    this.syncAfkTimers(now);
    if (afkKey() !== afkBefore) this.broadcastRoom(exclude);
    const humans = m.seats.some((x) => x.kind === "human");
    if (m.isPublic && m.status === "lobby" && humans) {
      if (!m.timers.some((t) => t.kind === "autostart")) this.addTimer({ kind: "autostart", at: now + this.autostartMs });
    } else m.timers = m.timers.filter((t) => t.kind !== "autostart");
    // Dare: one watchdog / settle timer, kept as is while it is pending.
    const d = this.dare;
    if (!d) m.timers = m.timers.filter((t) => t.kind !== "dare");
    else if (!m.timers.some((t) => t.kind === "dare")) this.addTimer({ kind: "dare", at: d.rt.sim ? d.rt.deadline : Math.min(d.rt.deadline, now + DARE_WATCHDOG_MS) });
    if (sockets > 0) {
      m.timers = m.timers.filter((t) => t.kind !== "idle");
      if (this.botSeatToAct() >= 0) this.addTimer(keepBot ?? { kind: "bot", at: now + botDelayMs(this.lastEvents, this.lastActorWasBot), v: s!.version });
    } else if (!m.timers.some((t) => t.kind === "idle")) {
      this.addTimer({ kind: "idle", at: now + IDLE_MS });
    }
    if (d) {
      if (d.sess) d.rt.snap = d.sess;
      d.lastSave = now;
      this.storedDare = d.rt;
    }
    await this.ctx.storage.put({ meta: m, state: this.state, ...(d ? { dare: d.rt } : {}) });
    if (!d) await this.ctx.storage.delete("dare");
    if (m.timers.length) await this.ctx.storage.setAlarm(Math.min(...m.timers.map((t) => t.at)));
    else await this.ctx.storage.deleteAlarm();
  }

  /** One AFK timer for the connected human on the clock; only when at least two humans are present. */
  private syncAfkTimers(now: number) {
    const m = this.meta!;
    const present = (i: number) => { const x = m.seats[i]; return !!x && x.kind === "human" && !x.away && !!x.playerId && this.hasOpenSocket(x.playerId); };
    const count = m.seats.filter((_, i) => present(i)).length;
    const want = new Set(count < 2 ? [] : this.seatsOnClock().filter(present));
    m.timers = m.timers.filter((t) => t.kind !== "afk" || want.has(t.seat!));
    for (const i of want) {
      if (!m.timers.some((t) => t.kind === "afk" && t.seat === i)) this.addTimer({ kind: "afk", at: now + this.afkMs, seat: i });
    }
  }

  async alarm(): Promise<void> {
    const m = this.meta;
    if (!m) return;
    const now = Date.now();
    const due = m.timers.filter((t) => t.at <= now + ALARM_SLACK_MS);
    m.timers = m.timers.filter((t) => t.at > now + ALARM_SLACK_MS);
    this.resumeDare();
    for (const t of due) {
      switch (t.kind) {
        case "bot":
          if (t.v === this.state?.version) this.botStep();
          break;
        case "dare":
          await this.pumpDare();
          break;
        case "takeover": {
          const seat = m.seats[t.seat!];
          if (seat && seat.kind === "human" && seat.playerId && !this.hasOpenSocket(seat.playerId)) {
            if (m.isPublic || m.status === "lobby") this.makeBot(t.seat!, false);
            else seat.away = true; // private game: wait for someone to press "Continue without them"
            this.afterSeatChange();
          }
          break;
        }
        case "afk": {
          const seat = m.seats[t.seat!];
          if (seat && seat.kind === "human" && seat.playerId && this.seatsOnClock().includes(t.seat!)) {
            if (m.isPublic) this.makeBot(t.seat!, false);
            else seat.away = true;
            this.afterSeatChange();
          }
          break;
        }
        case "autostart":
          if (m.status === "lobby" && m.seats.some((x) => x.kind === "human")) this.startAndBroadcast();
          break;
        case "resv":
          this.purgeReservations();
          this.reportLobby();
          break;
        case "idle":
          if (this.openSockets().length === 0 && !this.dare) {
            await this.destroy();
            return;
          }
          break;
      }
    }
    await this.commit();
  }

  private async destroy() {
    const code = this.meta!.code;
    this.meta = null;
    this.state = null;
    this.dare = null;
    this.storedDare = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    try { await this.env.SUS_LOBBY.get(this.env.SUS_LOBBY.idFromName("lobby")).remove(code); } catch { /* ignore */ }
  }

  // ------------------------------------------------------------ helpers

  private purgeReservations() {
    const m = this.meta!;
    const now = Date.now();
    m.reservations = m.reservations.filter((r) => r.expires > now);
  }

  private att(ws: WebSocket): Att {
    return (ws.deserializeAttachment() as Att | null) ?? { hello: false, playerId: "", name: "", seat: null };
  }

  private openSockets(exclude?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((w) => w !== exclude && w.readyState === 1);
  }

  private hasOpenSocket(playerId: string, exclude?: WebSocket): boolean {
    return this.openSockets(exclude).some((w) => { const a = this.att(w); return a.hello && a.playerId === playerId; });
  }

  private roomInfo(exclude?: WebSocket): RoomInfo {
    const m = this.meta!;
    const socks = this.openSockets(exclude).map((w) => this.att(w)).filter((a) => a.hello);
    const onClock = this.seatsOnClock();
    const seats: SeatInfo[] = m.seats.map((s, i) => {
      const base: SeatInfo = { seat: i, kind: s.kind, name: s.name, connected: s.kind === "bot" || socks.some((a) => a.playerId === s.playerId) };
      if (s.kind === "bot") { if (!m.isPublic) base.botLevel = s.botLevel; }
      else {
        base.status = !base.connected ? "disconnected" : s.away ? "away" : "active";
        if (s.away && m.status === "playing") base.absent = true;
        const afk = m.timers.find((t) => t.kind === "afk" && t.seat === i);
        if (afk && onClock.includes(i)) base.afkInMs = Math.max(0, afk.at - Date.now());
      }
      return base;
    });
    return { code: m.code, isPublic: m.isPublic, numPlayers: m.numPlayers, ...(m.isPublic ? {} : { botLevel: m.botLevel }), hostId: m.hostId, status: m.status, seats, spectators: socks.filter((a) => a.seat === null).length };
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try { ws.send(JSON.stringify(msg)); } catch { /* socket gone */ }
  }

  private err(ws: WebSocket, code: string, message: string) {
    this.send(ws, { t: "error", code, message });
  }

  private broadcastRoom(exclude?: WebSocket) {
    if (!this.meta) return;
    const room = this.roomInfo(exclude);
    for (const w of this.openSockets(exclude)) {
      const a = this.att(w);
      if (!a.hello) continue;
      const can = a.seat === null && this.meta.seats.some((x) => x.kind === "bot" && x.playerId === a.playerId);
      this.send(w, can ? { t: "room", room, youSeat: a.seat, youCanReclaim: true } : { t: "room", room, youSeat: a.seat });
    }
  }

  private broadcastState(events: GameEvent[]) {
    const s = this.state;
    if (!s) return;
    for (const w of this.openSockets()) {
      const a = this.att(w);
      if (!a.hello) continue;
      try {
        this.send(w, { t: "state", view: viewFor(s, a.seat), events });
      } catch (e) {
        console.error("viewFor failed", e);
      }
    }
  }

  private reportLobby(exclude?: WebSocket) {
    const m = this.meta;
    if (!m) return;
    const now = Date.now();
    const botSeats = m.seats.filter((s) => s.kind === "bot").length;
    const freeBots = m.seats.filter((s) => s.kind === "bot" && !s.playerId).length;
    const reserved = m.reservations.filter((r) => r.expires > now).length;
    const summary: LobbySummary = {
      code: m.code,
      status: m.status,
      numPlayers: m.numPlayers,
      humanCount: m.seats.length - botSeats,
      botSeats,
      openSeats: m.status === "finished" ? 0 : Math.max(0, freeBots - reserved),
      online: m.seats.filter((x) => x.kind === "human" && !!x.playerId && this.hasOpenSocket(x.playerId, exclude)).length,
      updatedAt: now,
      isPublic: m.isPublic,
    };
    this.ctx.waitUntil(
      this.env.SUS_LOBBY.get(this.env.SUS_LOBBY.idFromName("lobby")).update(summary).catch((e) => console.error("lobby update failed", e)),
    );
  }
}
