// SkylineRoom: one Durable Object per Skyline room code (idFromName(code)).
//
// Owns the GameState, the seats, the WebSocket connections (Hibernation API) and every timer.
// Same room behaviour as the other games: seats 2-6, game length option (rounds), host, per-seat bot levels (public rooms:
// random hidden levels), drop-in on bot seats, drop-out with a held seat and bot takeover,
// decision timeouts (never for a lone human among bots), private-room "continue without them",
// reclaim, rematch, chat, idle cleanup, version checks.
//
// One alarm multiplexes every persisted timer:
//   clock     at the auction / deal offer endsAt (timedEndsAt): HOST timeUp (now = max(now, endsAt))
//   abot      one per bot seat that may bid in the running auction (re-rolled on every state change)
//   bot       the bot seat on a single-seat decision (incl. answering a deal offer)
//   turn      decision timeout of the human on the clock (TIMEOUTS): defaultAction; two misses in a
//             row = away (public: a bot takes over; private: others may continue without them)
//   takeover, autostart, resv, idle  as in the other rooms
// Timers within ALARM_SLACK_MS count as due (production alarms fire slightly early). Bot and turn
// timers are keyed by the state version and kept while it is unchanged: never re-created per commit.
//
// Auctions are real time: bids and passes from humans and bots race and are applied in arrival
// order. A bid/pass carrying a stale `version` is accepted while the same auction is running.
// Deal offers wait for their target (no decision timeout: the offer lapses on its own clock).

import { DurableObject } from "cloudflare:workers";
import {
  DEFAULT_ROUNDS, HOST, MAX_PLAYERS, MIN_PLAYERS, TIMEOUTS,
  applyAction, auctionActors, auctionBotDelayMs, botDelayMs, chooseBotAction, createGame, defaultAction, isRoundOption, legalActions, timedEndsAt, viewFor,
} from "@bgo/skyline-engine";
import type { Action, ApplyResult, BotLevel, ClientMsg, GameEvent, GameState, RoomInfo, SeatInfo, ServerMsg } from "@bgo/skyline-engine";
import type { Env } from "../env";
import type { LobbySummary } from "./lobby";
import { parseAction } from "./parse";
import { isInt, sanitizeText, validPlayerId } from "../util";

const DEFAULT_TAKEOVER_MS = 45_000;
const DEFAULT_AUTOSTART_MS = 20_000;
const IDLE_MS = 10 * 60_000;
const RESERVE_MS = 30_000;
const MAX_SOCKETS = 40;
/** Alarms can fire a little before their scheduled time in production; treat timers this close as due. */
const ALARM_SLACK_MS = 50;
/** Missed decisions in a row before a human counts as away. */
const MAX_MISSES = 2;
const LEVELS: readonly BotLevel[] = ["easy", "normal", "hard"];
const BOT_NAMES = ["Girder", "Rivet", "Crane", "Beacon", "Spire", "Atrium", "Plaza", "Arcade", "Gable", "Lintel", "Dormer", "Turret", "Pylon", "Cornice", "Keystone", "Mezzanine", "Parapet", "Rotunda", "Skylight", "Viaduct"];

interface SeatRec {
  kind: "human" | "bot";
  name: string;
  /** Human's id. Kept while a bot holds the seat after a takeover, so they can reclaim it. */
  playerId: string | null;
  botLevel: BotLevel;
  /** Private rooms: this human missed their decisions or dropped; others may continue without them. */
  away?: boolean;
  /** Decisions in a row that ran out of time. */
  misses?: number;
}
interface Reservation { playerId: string; seat: number; expires: number }
interface Timer { kind: "bot" | "abot" | "clock" | "turn" | "takeover" | "idle" | "resv" | "autostart"; at: number; seat?: number; v?: number; id?: number }
interface Meta {
  code: string;
  isPublic: boolean;
  numPlayers: number;
  /** Game length in rounds (0 = last one standing). */
  rounds: number;
  botLevel: BotLevel;
  hostId: string | null;
  status: "lobby" | "playing" | "finished";
  seats: SeatRec[];
  reservations: Reservation[];
  timers: Timer[];
  /** State version at which the running auction opened (bids/passes with version >= this are not stale). */
  auctionSince: number | null;
}
interface Att { hello: boolean; playerId: string; name: string; seat: number | null }

export interface InitOpts {
  code: string;
  isPublic: boolean;
  numPlayers: number;
  hostId: string | null;
  reservePlayerId: string | null;
  startNow: boolean;
  botLevel?: BotLevel;
  rounds?: number;
}

export const isBotLevel = (v: unknown): v is BotLevel => typeof v === "string" && (LEVELS as readonly string[]).includes(v);
export const isPlayerCount = (v: unknown): v is number => isInt(v, MIN_PLAYERS, MAX_PLAYERS);

export class SkylineRoom extends DurableObject<Env> {
  private meta: Meta | null = null;
  private state: GameState | null = null;
  private chatTimes = new Map<string, number[]>();
  private stillTimes = new Map<string, number[]>();
  /** What clients are animating now; sets how long bots wait (not persisted: falls back to a default beat). */
  private lastEvents: GameEvent[] | null = null;
  private lastActorWasBot = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const got = await ctx.storage.get<unknown>(["meta", "state"]);
      this.meta = (got.get("meta") as Meta | undefined) ?? null;
      this.state = (got.get("state") as GameState | undefined) ?? null;
    });
  }

  private ms(v: string | undefined, def: number): number {
    const n = Number(v);
    return v !== undefined && v !== "" && Number.isFinite(n) && n >= 0 ? n : def;
  }
  private get takeoverMs() { return this.ms(this.env.TAKEOVER_MS, DEFAULT_TAKEOVER_MS); }
  private get autostartMs() { return this.ms(this.env.AUTOSTART_MS, DEFAULT_AUTOSTART_MS); }

  /** Decision timeout for the current single-seat decision (AFK_MS overrides every kind, for tests). */
  private turnMs(): number {
    const p = this.state?.pending;
    const def = !p ? TIMEOUTS.decisionMs : p.kind === "roll" ? TIMEOUTS.rollMs : p.kind === "build" ? TIMEOUTS.buildMs : TIMEOUTS.decisionMs;
    return this.ms(this.env.AFK_MS, def);
  }

  /** Level for a new bot seat: private rooms use the room's level; public rooms roll a hidden random one. */
  private newBotLevel(): BotLevel {
    if (!this.meta?.isPublic) return this.meta?.botLevel ?? "normal";
    return LEVELS[Math.floor(Math.random() * LEVELS.length)];
  }

  // ------------------------------------------------------------ RPC (from the worker and the lobby)

  async init(o: InitOpts): Promise<boolean> {
    if (this.meta) return false;
    const seats: SeatRec[] = [];
    this.meta = { code: o.code, isPublic: o.isPublic, numPlayers: o.numPlayers, rounds: o.rounds ?? DEFAULT_ROUNDS, botLevel: o.botLevel ?? "normal", hostId: o.hostId, status: "lobby", seats, reservations: [], timers: [], auctionSince: null };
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
    if (msg.t === "ping") return this.send(ws, { t: "pong", now: Date.now() });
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
        const rounds = raw.rounds;
        if (lv !== undefined && m.isPublic) return this.err(ws, "not_allowed", "The bot level is fixed in public games");
        if (n !== undefined && m.status === "playing") return this.err(ws, "bad_phase", "Game already started");
        if (rounds !== undefined && m.status !== "lobby") return this.err(ws, "bad_phase", "Game already started");
        if (rounds !== undefined && !isRoundOption(rounds)) return this.err(ws, "bad_config", "rounds must be one of the offered lengths");
        if (n === undefined && lv === undefined && rounds === undefined) return this.err(ws, "bad_config", "Nothing to change");
        if (n !== undefined && !isPlayerCount(n)) return this.err(ws, "bad_config", `numPlayers must be ${MIN_PLAYERS}..${MAX_PLAYERS}`);
        if (lv !== undefined && !isBotLevel(lv)) return this.err(ws, "bad_config", "botLevel must be easy, normal or hard");
        if (n !== undefined && !this.resize(n)) return this.err(ws, "too_many_players", "Too many players seated for that size");
        if (lv !== undefined) { m.botLevel = lv; for (const x of m.seats) if (x.kind === "bot") x.botLevel = lv; }
        if (rounds !== undefined) m.rounds = rounds;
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
        x.misses = 0;
        if (x.away) { x.away = false; this.broadcastRoom(); }
        if (m.timers.some((t) => t.kind === "turn" && t.seat === a.seat)) {
          m.timers = m.timers.filter((t) => !(t.kind === "turn" && t.seat === a.seat));
          this.syncTurnTimers(now);
          this.broadcastRoom();
        }
        return;
      }
      case "start": {
        if (m.status !== "lobby") return this.err(ws, "bad_phase", "Game already started");
        if (m.hostId !== a.playerId) return this.err(ws, "not_host", "Only the host can do that");
        this.startAndBroadcast();
        return;
      }
      case "action":
        return this.humanAction(ws, a, raw);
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
        return this.err(ws, "bad_message", "Unknown message type");
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private humanAction(ws: WebSocket, a: Att, raw: any) {
    const m = this.meta!;
    if (a.seat === null) return this.err(ws, "not_seated", "Spectators cannot act");
    if (!this.state || m.status !== "playing") return this.err(ws, "bad_phase", "No game in progress");
    if (raw.action && typeof raw.action === "object" && raw.action.type === "timeUp") return this.err(ws, "host_only", "Only the host closes auctions and offers");
    const action = parseAction(raw.action);
    if (!action || !isInt(raw.version, 0, 1e9)) return this.err(ws, "bad_action", "Malformed action");
    const rec = m.seats[a.seat];
    if (!rec || rec.kind !== "human" || rec.playerId !== a.playerId) return this.err(ws, "not_your_seat", "A bot holds your seat");
    const now = Date.now();
    // An auction whose clock ran out before its alarm fired is closed first: late bids lose.
    this.closeTimedIfDue(now);
    const s = this.state!;
    // Bids race by design: within one auction a stale version is fine (the engine checks the amount).
    const auctionMove = (action.type === "bid" || action.type === "pass") && s.pending?.kind === "auction" && m.auctionSince !== null && raw.version >= m.auctionSince && raw.version <= s.version;
    if (raw.version !== s.version && !auctionMove) {
      const lateBid = (action.type === "bid" || action.type === "pass") && s.pending?.kind !== "auction";
      if (lateBid) this.err(ws, "auction_over", "The auction has ended");
      else this.err(ws, "stale", "Your view is out of date");
      this.send(ws, { t: "state", view: viewFor(s, a.seat), events: [], now });
      return;
    }
    let res: ApplyResult;
    try {
      res = applyAction(s, a.seat, action, now);
    } catch (e) {
      const ex = e as { code?: unknown; message?: unknown };
      return this.err(ws, typeof ex?.code === "string" ? ex.code : "illegal", typeof ex?.message === "string" ? ex.message : "Illegal action");
    }
    rec.misses = 0;
    if (rec.away) rec.away = false;
    m.timers = m.timers.filter((t) => !(t.kind === "turn" && t.seat === a.seat));
    this.applyResult(res, a.seat);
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
    if (this.state) this.send(ws, { t: "state", view: viewFor(this.state, seat), events: [], now: Date.now() });
    this.broadcastRoom();
    this.reportLobby();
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
    s.misses = 0;
    m.timers = m.timers.filter((t) => !((t.kind === "takeover" || t.kind === "turn" || t.kind === "abot" || t.kind === "bot") && t.seat === seat));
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
    s.misses = 0;
    s.botLevel = this.newBotLevel();
    s.name = this.botName();
    if (forget) s.playerId = null;
    m.timers = m.timers.filter((t) => !((t.kind === "takeover" || t.kind === "turn") && t.seat === seat));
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
    const seed = crypto.getRandomValues(new Uint32Array(1))[0] | 0;
    const r = createGame({ numPlayers: m.numPlayers, seed, rounds: m.rounds });
    this.state = r.state;
    this.lastEvents = r.events;
    this.lastActorWasBot = false;
    if (m.isPublic) for (const x of m.seats) if (x.kind === "bot") x.botLevel = this.newBotLevel();
    for (const x of m.seats) x.misses = 0;
    m.status = "playing";
    m.auctionSince = null;
    m.timers = m.timers.filter((t) => t.kind !== "turn" && t.kind !== "bot" && t.kind !== "abot" && t.kind !== "clock");
    return r;
  }

  private startAndBroadcast() {
    const r = this.startGame();
    this.broadcastState(r.events);
    this.broadcastRoom();
    this.reportLobby();
  }

  /** Install a new state; `actor` = seat that acted (HOST for a clock close). */
  private applyResult(res: ApplyResult, actor: number) {
    const m = this.meta!;
    const before = m.status;
    const prev = this.state?.pending;
    this.state = res.state;
    this.lastEvents = res.events;
    this.lastActorWasBot = actor >= 0 && m.seats[actor]?.kind === "bot";
    const p = res.state.pending;
    if (p?.kind === "auction") {
      if (prev?.kind !== "auction" || prev.auction.id !== p.auction.id || m.auctionSince === null) m.auctionSince = res.state.version;
    } else m.auctionSince = null;
    if (res.state.phase === "gameOver") m.status = "finished";
    this.broadcastState(res.events);
    if (before !== m.status) this.reportLobby();
    this.broadcastRoom(); // decisions moving between seats drive the timeout countdown
  }

  /** Close the running auction or deal offer if its clock has run out (now within the alarm slack counts). */
  private closeTimedIfDue(now: number): boolean {
    const s = this.state;
    if (!s || s.phase !== "play") return false;
    const endsAt = timedEndsAt(s.pending);
    if (endsAt === null || now + ALARM_SLACK_MS < endsAt) return false;
    try {
      this.applyResult(applyAction(s, HOST, { type: "timeUp" }, Math.max(now, endsAt)), HOST);
      return true;
    } catch (e) {
      console.error("timeUp failed", e);
      return false;
    }
  }

  private botSeatToAct(): number {
    const s = this.state, m = this.meta;
    if (!s || !m || m.status !== "playing" || s.phase !== "play" || !s.pending || s.pending.kind === "auction") return -1;
    const t = s.pending.kind === "deal" ? s.pending.deal.to : s.pending.seat;
    return m.seats[t]?.kind === "bot" ? t : -1;
  }

  /** Bot seats that may bid in the running auction right now. */
  private auctionBots(): number[] {
    const s = this.state, m = this.meta;
    if (!s || !m || m.status !== "playing" || s.pending?.kind !== "auction") return [];
    return auctionActors(s).filter((i) => m.seats[i]?.kind === "bot");
  }

  /** Apply `action` for `seat`; on failure the first legal action that applies (never throws). */
  private applyWithFallback(seat: number, action: Action | null, now: number): ApplyResult | null {
    const s = this.state!;
    if (action) {
      try { return applyAction(s, seat, action, now); } catch (e) { console.error("bot action failed, falling back", e); }
    }
    for (const act of legalActions(s, seat)) {
      try { return applyAction(s, seat, act, now); } catch { /* next */ }
    }
    console.error("no legal bot fallback for", s.pending?.kind);
    return null;
  }

  private botStep() {
    const seat = this.botSeatToAct();
    const s = this.state;
    if (seat < 0 || !s) return;
    const level = this.meta!.seats[seat].botLevel;
    let action: Action | null = null;
    try { action = chooseBotAction(viewFor(s, seat), level, Math.random); } catch (e) { console.error("bot failed", e); }
    const res = this.applyWithFallback(seat, action, Date.now());
    if (res) this.applyResult(res, seat);
  }

  private auctionBotStep(seat: number) {
    const s = this.state;
    const now = Date.now();
    if (!s || s.pending?.kind !== "auction" || !this.auctionBots().includes(seat) || now >= s.pending.auction.endsAt) return;
    let action: Action | null = null;
    try { action = chooseBotAction(viewFor(s, seat), this.meta!.seats[seat].botLevel, Math.random); } catch (e) { console.error("auction bot failed", e); }
    if (!action) return;
    let res: ApplyResult | null = null;
    try { res = applyAction(s, seat, action, now); } catch (e) {
      // e.g. the bid no longer beats the high bid: drop out instead
      try { res = applyAction(s, seat, { type: "pass" }, now); } catch { console.error("auction bot fallback failed", e); }
    }
    if (res) this.applyResult(res, seat);
  }

  /** The human decision timed out: play the default for them; repeated misses mark them away. */
  private turnTimeout(seat: number) {
    const m = this.meta!, s = this.state;
    if (!s || s.phase !== "play" || !s.pending || s.pending.kind === "auction" || s.pending.kind === "deal" || s.pending.seat !== seat) return;
    const rec = m.seats[seat];
    if (!rec || rec.kind !== "human") return;
    const res = this.applyWithFallback(seat, defaultAction(s, seat), Date.now());
    if (!res) return;
    rec.misses = (rec.misses ?? 0) + 1;
    this.applyResult(res, seat);
    if (rec.misses >= MAX_MISSES && rec.playerId) {
      if (m.isPublic) this.makeBot(seat, false);
      else rec.away = true;
      this.afterSeatChange();
    }
  }

  /** Single-seat decision waiting for a human (auctions and deal offers run on their own clock). */
  private seatsOnClock(): number[] {
    const s = this.state, m = this.meta;
    if (!s || !m || m.status !== "playing" || s.phase !== "play" || !s.pending || s.pending.kind === "auction" || s.pending.kind === "deal") return [];
    return m.seats[s.pending.seat]?.kind === "human" ? [s.pending.seat] : [];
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
    const v = s?.version;
    // Bot timers are kept while the game version is unchanged: re-creating them on every commit
    // would push them forward forever when alarms fire slightly early.
    const keepBot = m.timers.find((t) => t.kind === "bot" && t.v === v);
    const bidders = this.auctionBots();
    const keepA = m.timers.filter((t) => t.kind === "abot" && t.v === v && bidders.includes(t.seat!));
    m.timers = m.timers.filter((t) => t.kind !== "bot" && t.kind !== "abot" && t.kind !== "clock");
    // The auction / offer clock: one timer at endsAt (absolute, so re-deriving it is harmless).
    const endsAt = s && m.status === "playing" && s.phase === "play" ? timedEndsAt(s.pending) : null;
    if (endsAt !== null) this.addTimer({ kind: "clock", at: endsAt, v });
    const turnKey = () => m.timers.filter((t) => t.kind === "turn").map((t) => `${t.seat}:${t.v}`).sort().join();
    const turnBefore = turnKey();
    this.syncTurnTimers(now, exclude);
    if (turnKey() !== turnBefore) this.broadcastRoom(exclude);
    const humans = m.seats.some((x) => x.kind === "human");
    if (m.isPublic && m.status === "lobby" && humans) {
      if (!m.timers.some((t) => t.kind === "autostart")) this.addTimer({ kind: "autostart", at: now + this.autostartMs });
    } else m.timers = m.timers.filter((t) => t.kind !== "autostart");
    if (sockets > 0) {
      m.timers = m.timers.filter((t) => t.kind !== "idle");
      if (this.botSeatToAct() >= 0) this.addTimer(keepBot ?? { kind: "bot", at: now + botDelayMs(this.lastEvents, this.lastActorWasBot, Math.random), v });
      for (const seat of bidders) {
        const k = keepA.find((t) => t.seat === seat);
        this.addTimer(k ?? { kind: "abot", seat, v, at: now + auctionBotDelayMs(viewFor(s!, seat), now, Math.random) });
      }
    } else if (!m.timers.some((t) => t.kind === "idle")) {
      this.addTimer({ kind: "idle", at: now + IDLE_MS });
    }
    await this.ctx.storage.put({ meta: m, state: this.state });
    if (m.timers.length) await this.ctx.storage.setAlarm(Math.min(...m.timers.map((t) => t.at)));
    else await this.ctx.storage.deleteAlarm();
  }

  /**
   * One decision timer for the human on the clock, keyed by the state version. Not for a lone
   * human among bots (they may take their time) unless they are away or disconnected; never while
   * nobody is connected.
   */
  private syncTurnTimers(now: number, exclude?: WebSocket) {
    const m = this.meta!;
    const v = this.state?.version;
    const present = (i: number) => { const x = m.seats[i]; return !!x && x.kind === "human" && !x.away && !!x.playerId && this.hasOpenSocket(x.playerId, exclude); };
    const count = m.seats.filter((_, i) => present(i)).length;
    const want = new Set(this.openSockets(exclude).length === 0 ? [] : this.seatsOnClock().filter((i) => count >= 2 || !present(i)));
    m.timers = m.timers.filter((t) => t.kind !== "turn" || (want.has(t.seat!) && t.v === v));
    for (const i of want) {
      if (!m.timers.some((t) => t.kind === "turn" && t.seat === i)) this.addTimer({ kind: "turn", at: now + this.turnMs(), seat: i, v });
    }
  }

  async alarm(): Promise<void> {
    const m = this.meta;
    if (!m) return;
    const now = Date.now();
    const due = m.timers.filter((t) => t.at <= now + ALARM_SLACK_MS);
    m.timers = m.timers.filter((t) => t.at > now + ALARM_SLACK_MS);
    // The clock close comes first: bot bids due at the same moment would be too late anyway.
    due.sort((a, b) => (a.kind === "clock" ? -1 : b.kind === "clock" ? 1 : a.at - b.at));
    for (const t of due) {
      if (!this.meta) return;
      switch (t.kind) {
        case "clock":
          this.closeTimedIfDue(Date.now());
          break;
        case "abot":
          if (t.v === this.state?.version) this.auctionBotStep(t.seat!);
          break;
        case "bot":
          if (t.v === this.state?.version) this.botStep();
          break;
        case "turn":
          if (t.v === this.state?.version) this.turnTimeout(t.seat!);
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
        case "autostart":
          if (m.status === "lobby" && m.seats.some((x) => x.kind === "human")) this.startAndBroadcast();
          break;
        case "resv":
          this.purgeReservations();
          this.reportLobby();
          break;
        case "idle":
          if (this.openSockets().length === 0) {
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
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    try { await this.env.SKY_LOBBY.get(this.env.SKY_LOBBY.idFromName("lobby")).remove(code); } catch { /* ignore */ }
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
        const turn = m.timers.find((t) => t.kind === "turn" && t.seat === i);
        if (turn && onClock.includes(i)) base.afkInMs = Math.max(0, turn.at - Date.now());
      }
      return base;
    });
    return { code: m.code, isPublic: m.isPublic, numPlayers: m.numPlayers, rounds: m.rounds, ...(m.isPublic ? {} : { botLevel: m.botLevel }), hostId: m.hostId, status: m.status, seats, spectators: socks.filter((a) => a.seat === null).length };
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
    const now = Date.now();
    const cache = new Map<number | null, string>();
    for (const w of this.openSockets()) {
      const a = this.att(w);
      if (!a.hello) continue;
      try {
        let msg = cache.get(a.seat);
        if (msg === undefined) {
          msg = JSON.stringify({ t: "state", view: viewFor(s, a.seat), events, now } satisfies ServerMsg);
          cache.set(a.seat, msg);
        }
        w.send(msg);
      } catch (e) {
        console.error("state send failed", e);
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
      this.env.SKY_LOBBY.get(this.env.SKY_LOBBY.idFromName("lobby")).update(summary).catch((e) => console.error("lobby update failed", e)),
    );
  }
}
