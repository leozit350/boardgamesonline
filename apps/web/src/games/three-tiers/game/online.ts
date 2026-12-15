import type { Action, BotLevel, ClientMsg, PlayerView, RoomInfo, SeatInfo, ServerMsg, Variant } from "@bgo/three-tiers-engine";
import { Connection } from "../../../shared/net";
import { getName, getPlayerId } from "../../../shared/playerId";
import { Emitter, type GameController, type Update } from "./controller";

export interface ChatLine { from: string; text: string; at: number }

/** Clock offset samples (server now - local receive time) kept for the trade offer countdown. */
const SAMPLES = 8;

export class OnlineGame extends Emitter implements GameController {
  readonly kind = "online" as const;
  view: PlayerView | null = null;
  readonly queue: Update[] = [];
  room: RoomInfo | null = null;
  mySeat: number | null = null;
  lastError: string | null = null;
  errorSeq = 0;
  connected = false;
  /** A bot holds the seat this player left (AFK takeover): they can take it back. */
  canReclaim = false;
  /** When the last room message arrived (afkInMs is relative to it). */
  roomAt = 0;
  chat: ChatLine[] = [];
  private offsets: number[] = [];
  private offset = 0;
  private conn: Connection<ServerMsg, ClientMsg>;

  constructor(public code: string) {
    super();
    this.conn = new Connection<ServerMsg, ClientMsg>(`/api/three-tiers/rooms/${encodeURIComponent(code)}/ws`, () => ({ t: "hello", playerId: getPlayerId(), name: getName() }), (m) => this.onMsg(m), (s) => {
      this.connected = s === "open";
      this.emit();
    });
  }

  get seats(): SeatInfo[] { return this.room?.seats ?? []; }
  get isHost(): boolean { return !!this.room && this.room.hostId === getPlayerId(); }

  /**
   * Server time estimate. Each sample (server send time - local receive time) is the true offset
   * minus the one-way latency, so the largest recent sample is the best estimate.
   */
  now(): number { return Date.now() + this.offset; }

  private sample(serverNow: number | undefined) {
    if (typeof serverNow !== "number" || !Number.isFinite(serverNow)) return;
    this.offsets.push(serverNow - Date.now());
    if (this.offsets.length > SAMPLES) this.offsets.shift();
    this.offset = Math.max(...this.offsets);
  }

  private onMsg(m: ServerMsg) {
    switch (m.t) {
      case "welcome":
        this.roomAt = Date.now();
        this.room = m.room;
        this.mySeat = m.you.seat;
        break;
      case "room":
        this.room = m.room;
        this.mySeat = m.youSeat;
        this.canReclaim = !!m.youCanReclaim;
        this.roomAt = Date.now();
        break;
      case "state":
        this.sample(m.now);
        this.view = m.view;
        this.mySeat = m.view.viewer;
        this.queue.push({ view: m.view, events: m.events });
        break;
      case "error":
        this.errorSeq++;
        // A stale action is simply dropped: the server resends the current state right after.
        if (m.code !== "stale") {
          this.lastError = m.message;
          setTimeout(() => { if (this.lastError === m.message) { this.lastError = null; this.emit(); } }, 3500);
        }
        break;
      case "chat":
        this.chat = [...this.chat.slice(-49), { from: m.from, text: m.text, at: m.at }];
        break;
      case "pong":
        this.sample(m.now);
        return;
    }
    this.emit();
  }

  sit(seat: number) { this.conn.send({ t: "sit", seat }); }
  stand() { this.conn.send({ t: "stand" }); }
  config(c: { numPlayers?: number; botLevel?: BotLevel; rounds?: number; variant?: Variant }) { this.conn.send({ t: "config", ...c }); }
  seatLevel(seat: number, level: BotLevel) { this.conn.send({ t: "seatLevel", seat, level }); }
  continueWithout(seat: number) { this.conn.send({ t: "continueWithout", seat }); }
  reclaim() { this.conn.send({ t: "reclaim" }); }
  stillHere() { this.conn.send({ t: "stillHere" }); }
  start() { this.conn.send({ t: "start" }); }
  say(text: string) { const t = text.trim().slice(0, 200); if (t) this.conn.send({ t: "chat", text: t }); }
  send(action: Action) { return this.conn.send({ t: "action", action, version: this.view?.version ?? 0 }); }
  rematch() { this.conn.send({ t: "rematch" }); }
  dispose() { this.conn.close(); }
}
