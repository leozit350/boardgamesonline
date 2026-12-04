// Solo Art: the engine and the bots run in the browser, with the same steps as the worker room:
// one timer at auction.endsAt (HOST closeAuction), one timer per bot that may bid (re-rolled with
// auctionBotDelayMs after every state change), and botDelayMs-paced turn decisions. Turn decisions
// are chosen in a Web Worker; auction moves are chosen at fire time (they need the freshest view and
// take microseconds).
import {
  HOST, applyAction, auctionActors, auctionBotDelayMs, botDelayMs, chooseBotAction, createGame, legalActions, viewFor,
  type Action, type BotLevel, type GameEvent, type GameState, type PlayerView, type SeatInfo,
} from "@bgo/art-engine";
import { BotRunner } from "../../../shared/botRunner";
import { getName } from "../../../shared/playerId";
import { Emitter, type GameController, type Update } from "./controller";

const BOT_NAMES = ["Ochre", "Umber", "Sienna", "Cobalt", "Vermilion", "Indigo", "Gesso", "Sepia", "Ivory", "Viridian", "Carmine", "Saffron"];

/** Debug / test knobs (window.__art.debug). */
export interface SoloDebug {
  /** Multiplies every bot delay (turn decisions and auction moves); 0 = as fast as possible. */
  delayScale: number;
  /** A normal bot plays the human seat too (decisions and auctions). */
  autopilot: boolean;
}

export class SoloGame extends Emitter implements GameController {
  readonly kind = "solo" as const;
  view: PlayerView | null = null;
  readonly queue: Update[] = [];
  seats: SeatInfo[] = [];
  readonly mySeat = 0;
  lastError: string | null = null;
  errorSeq = 0;
  connected = true;
  state!: GameState;
  debug: SoloDebug = { delayScale: 1, autopilot: false };
  /** Timers that belong to the current state (cleared on every change). */
  private stepTimers = new Set<ReturnType<typeof setTimeout>>();
  private otherTimers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private runner: BotRunner<PlayerView, Action | null, BotLevel> | null = null;
  private lastEvents: GameEvent[] = [];
  private lastActorBot = false;
  /** Bumped on every state change; stale bot answers are dropped. */
  private epoch = 0;

  constructor(public n: number, public levels: BotLevel[]) {
    super();
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    this.seats = [{ seat: 0, kind: "human", name: getName(), connected: true, status: "active" }];
    for (let i = 1; i < n; i++) this.seats.push({ seat: i, kind: "bot", name: names[i - 1], connected: true, botLevel: levels[i - 1] ?? "normal" });
    this.startGame();
  }

  now(): number { return Date.now(); }

  private levelOf(seat: number): BotLevel { return seat === 0 ? "normal" : this.seats[seat]?.botLevel ?? "normal"; }
  private isBot(seat: number) { return seat !== 0 || this.debug.autopilot; }

  private startGame() {
    const r = createGame({ numPlayers: this.n, seed: (Math.random() * 2 ** 31) | 0 });
    this.state = r.state;
    this.lastActorBot = false;
    this.publish(r.events);
  }

  /** Replace the whole state (debug / tests). A running auction is re-timed from now. */
  load(s: GameState) {
    const c: GameState = JSON.parse(JSON.stringify(s));
    if (c.pending?.kind === "auction") {
      const left = c.pending.auction.endsAt - c.pending.auction.openedAt;
      c.pending.auction.openedAt = Date.now();
      c.pending.auction.endsAt = Date.now() + Math.max(1000, left);
    }
    c.version = this.state.version + 1;
    this.state = c;
    this.publish([]);
  }

  private publish(events: GameEvent[]) {
    this.epoch++;
    this.lastEvents = events;
    this.view = viewFor(this.state, 0);
    this.queue.push({ view: this.view, events });
    this.emit();
    this.schedule();
  }

  private after(ms: number, fn: () => void, step = true) {
    const set = step ? this.stepTimers : this.otherTimers;
    const t = setTimeout(() => { set.delete(t); if (!this.disposed) fn(); }, Math.max(0, ms));
    set.add(t);
  }

  private schedule() {
    this.stepTimers.forEach(clearTimeout);
    this.stepTimers.clear();
    const s = this.state;
    if (s.phase !== "play" || !s.pending) return;
    const p = s.pending;
    const epoch = this.epoch;
    if (p.kind === "auction") {
      this.after(p.auction.endsAt - Date.now() + 5, () => this.closeIfDue());
      const now = Date.now();
      for (const seat of auctionActors(s)) {
        if (!this.isBot(seat)) continue;
        const delay = auctionBotDelayMs(viewFor(s, seat), now, Math.random) * this.debug.delayScale;
        this.after(delay, () => { if (this.epoch === epoch) this.auctionBot(seat); });
      }
      return;
    }
    const who = p.seat;
    if (!this.isBot(who)) return;
    const delay = botDelayMs(this.lastEvents, this.lastActorBot, Math.random) * this.debug.delayScale;
    const at = Date.now() + delay;
    const view = viewFor(s, who);
    const level = this.levelOf(who);
    this.runner ??= new BotRunner<PlayerView, Action | null, BotLevel>(() => new Worker(new URL("./bot.worker.ts", import.meta.url), { type: "module" }));
    this.runner.choose(view, level, 0)
      .catch(() => chooseBotAction(view, level, Math.random))
      .then((action) => this.after(Math.max(0, at - Date.now()), () => {
        if (this.epoch !== epoch) return;
        this.botAct(who, action);
      }, false));
  }

  private closeIfDue() {
    const p = this.state.pending;
    if (this.state.phase !== "play" || p?.kind !== "auction") return;
    const now = Date.now();
    if (now < p.auction.endsAt) { this.schedule(); return; }
    this.lastActorBot = false;
    const r = applyAction(this.state, HOST, { type: "closeAuction" }, Math.max(now, p.auction.endsAt));
    this.state = r.state;
    this.publish(r.events);
  }

  private auctionBot(seat: number) {
    const s = this.state;
    if (s.pending?.kind !== "auction" || !auctionActors(s).includes(seat) || Date.now() >= s.pending.auction.endsAt) return;
    const action = chooseBotAction(viewFor(s, seat), this.levelOf(seat), Math.random);
    if (!action) return;
    try { this.apply(seat, action); }
    catch { try { this.apply(seat, { type: "pass" }); } catch (e) { console.error("auction bot failed", e); } }
  }

  private botAct(seat: number, action: Action | null) {
    try { if (action) { this.apply(seat, action); return; } } catch (e) { console.error("bot failed", e); }
    for (const a of legalActions(this.state, seat)) {
      try { this.apply(seat, a); return; } catch { /* next */ }
    }
  }

  private apply(seat: number, action: Action) {
    const r = applyAction(this.state, seat, action, Date.now());
    this.lastActorBot = this.isBot(seat);
    this.state = r.state;
    this.publish(r.events);
  }

  /** Debug: let a bot take over or give back the human seat. */
  setAutopilot(on: boolean) { this.debug.autopilot = on; this.schedule(); }

  send(action: Action): boolean {
    try { this.apply(0, action); this.lastError = null; return true; }
    catch (e) {
      this.errorSeq++;
      this.lastError = e instanceof Error ? e.message : "Illegal move";
      this.emit();
      const msg = this.lastError;
      this.after(3500, () => { if (this.lastError === msg) { this.lastError = null; this.emit(); } }, false);
      return false;
    }
  }

  rematch() {
    if (this.state.phase !== "gameOver") return;
    this.startGame();
  }

  dispose() {
    this.disposed = true;
    this.runner?.dispose();
    this.stepTimers.forEach(clearTimeout);
    this.otherTimers.forEach(clearTimeout);
    this.stepTimers.clear();
    this.otherTimers.clear();
  }
}
