import { DARE_LEAD_MS, type Action, type BotLevel, type ClientMsg, type PlayerView, type RoomInfo, type SeatInfo, type ServerMsg } from "@bgo/some-up-ship-engine";
import { Connection } from "../../../shared/net";
import { getName, getPlayerId } from "../../../shared/playerId";
import { DARE_LINGER_MS, Emitter, type GameController, type LiveDare, type Update } from "./controller";

export interface ChatLine { from: string; text: string; at: number }

export class OnlineGame extends Emitter implements GameController {
  readonly kind = "online" as const;
  view: PlayerView | null = null;
  readonly queue: Update[] = [];
  room: RoomInfo | null = null;
  mySeat: number | null = null;
  lastError: string | null = null;
  connected = false;
  dare: LiveDare | null = null;
  /** A bot holds the seat this player left (AFK takeover): they can take it back. */
  canReclaim = false;
  /** When the last room message arrived (afkInMs is relative to it). */
  roomAt = 0;
  chat: ChatLine[] = [];
  private conn: Connection<ServerMsg, ClientMsg>;
  private lingerTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(public code: string) {
    super();
    this.conn = new Connection<ServerMsg, ClientMsg>(`/api/some-up-ship/rooms/${encodeURIComponent(code)}/ws`, () => ({ t: "hello", playerId: getPlayerId(), name: getName() }), (m) => this.onMsg(m), (s) => {
      this.connected = s === "open";
      this.emit();
    });
  }

  get seats(): SeatInfo[] { return this.room?.seats ?? []; }
  get isHost(): boolean { return !!this.room && this.room.hostId === getPlayerId(); }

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
      case "state": {
        this.view = m.view;
        if (m.view.viewer !== null) this.mySeat = m.view.viewer;
        this.queue.push({ view: m.view, events: m.events });
        const p = m.view.pending;
        if (p?.kind === "dare") {
          // Joined or reconnected mid-dare without a dareStart: show it from the pending decision.
          if (!this.dare || this.dare.dare.id !== p.dare.id) this.setDare({ dare: p.dare, startsAt: Date.now(), tick: 0, view: null, end: null, speed: 1 });
        } else if (this.dare && !this.dare.end) {
          this.endSoon(); // missed the dareEnd
        }
        break;
      }
      case "dareStart":
        this.setDare({ dare: m.dare, startsAt: Date.now() + Math.min(DARE_LEAD_MS, Math.max(0, m.startsAt - Date.now())), tick: 0, view: null, end: null, speed: 1 });
        break;
      case "dareTick":
        if (this.dare && this.dare.dare.id === m.dareId && !this.dare.end) {
          this.dare.tick = m.tick;
          this.dare.view = m.view;
          this.emitDare();
        }
        return;
      case "dareEnd":
        if (this.dare && this.dare.dare.id === m.dareId) {
          this.dare.end = { winners: m.winners, reason: m.reason };
          this.emitDare();
          this.endSoon();
        }
        break;
      case "error":
        // A stale action is simply dropped: the server resends the current state right after.
        if (m.code !== "stale") {
          this.lastError = m.message;
          setTimeout(() => { if (this.lastError === m.message) { this.lastError = null; this.emit(); } }, 4000);
        }
        break;
      case "chat":
        this.chat = [...this.chat.slice(-49), { from: m.from, text: m.text, at: m.at }];
        break;
      case "pong":
        return;
    }
    this.emit();
  }

  private setDare(d: LiveDare) {
    if (this.lingerTimer) clearTimeout(this.lingerTimer);
    this.lingerTimer = null;
    this.dare = d;
  }

  private endSoon() {
    if (this.lingerTimer) return;
    const d = this.dare;
    this.lingerTimer = setTimeout(() => {
      this.lingerTimer = null;
      if (this.dare === d) { this.dare = null; this.emit(); }
    }, DARE_LINGER_MS);
  }

  sit(seat: number) { this.conn.send({ t: "sit", seat }); }
  stand() { this.conn.send({ t: "stand" }); }
  config(c: { numPlayers?: number; botLevel?: BotLevel }) { this.conn.send({ t: "config", ...c }); }
  seatLevel(seat: number, level: BotLevel) { this.conn.send({ t: "seatLevel", seat, level }); }
  continueWithout(seat: number) { this.conn.send({ t: "continueWithout", seat }); }
  reclaim() { this.conn.send({ t: "reclaim" }); }
  stillHere() { this.conn.send({ t: "stillHere" }); }
  start() { this.conn.send({ t: "start" }); }
  say(text: string) { const t = text.trim().slice(0, 200); if (t) this.conn.send({ t: "chat", text: t }); }
  send(action: Action) { return this.conn.send({ t: "action", action, version: this.view?.version ?? 0 }); }
  dareInput(input: unknown) {
    if (!this.dare || this.dare.end || this.mySeat === null || !this.dare.dare.participants.includes(this.mySeat)) return;
    this.conn.send({ t: "dareInput", dareId: this.dare.dare.id, input });
  }
  rematch() { this.conn.send({ t: "rematch" }); }
  dispose() { if (this.lingerTimer) clearTimeout(this.lingerTimer); this.conn.close(); }
}
