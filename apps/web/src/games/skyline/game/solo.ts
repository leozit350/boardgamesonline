// Solo Skyline: the engine and the bots run in the browser, with the same steps as the worker room:
// one timer at the auction / offer clock (HOST timeUp), one timer per bot that may bid (re-rolled with
// auctionBotDelayMs after every state change), and botDelayMs-paced single-seat decisions (including
// a bot answering the player's deal offer). Single-seat decisions are chosen in a Web Worker; auction
// moves are chosen at fire time (they need the freshest view and take microseconds).
import {
  HOST, applyAction, auctionActors, auctionBotDelayMs, botDelayMs, chooseBotAction, createGame, legalActions, timedEndsAt, viewFor,
  type Action, type BotLevel, type GameEvent, type GameState, type PlayerView, type SeatInfo,
} from "@bgo/skyline-engine";
import { BotRunner } from "../../../shared/botRunner";
import { getName } from "../../../shared/playerId";
import { Emitter, type GameController, type Update } from "./controller";

const BOT_NAMES = ["Girder", "Rivet", "Crane", "Beacon", "Spire", "Atrium", "Plaza", "Arcade", "Gable", "Lintel", "Turret", "Pylon"];

/** Debug / test knobs (window.__sk.debug). */
export interface SoloDebug {
  /** Multiplies every bot delay (decisions and auction moves); 0 = as fast as possible. */
  delayScale: number;
  /** A normal bot plays the human seat too. */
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
  private stepTimers = new Set<ReturnType<typeof setTimeout>>();
  private otherTimers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private runner: BotRunner<PlayerView, Action | null, BotLevel> | null = null;
  private lastEvents: GameEvent[] = [];
  private lastActorBot = false;
  private epoch = 0;

  constructor(public n: number, public levels: BotLevel[], public rounds: number) {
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
    const r = createGame({ numPlayers: this.n, seed: (Math.random() * 2 ** 31) | 0, rounds: this.rounds });
    this.state = r.state;
    this.lastActorBot = false;
    this.publish(r.events);
  }

  /** Replace the whole state (debug / tests). A running clock is re-timed from now. */
  load(s: GameState) {
    const c: GameState = JSON.parse(JSON.stringify(s));
    const p = c.pending;
    if (p?.kind === "auction") { const left = p.auction.endsAt - p.auction.openedAt; p.auction.openedAt = Date.now(); p.auction.endsAt = Date.now() + Math.max(1000, left); }
    if (p?.kind === "deal") { const left = p.deal.endsAt - p.deal.openedAt; p.deal.openedAt = Date.now(); p.deal.endsAt = Date.now() + Math.max(1000, left); }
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
    const end = timedEndsAt(p);
    if (end !== null) this.after(end - Date.now() + 5, () => this.closeIfDue());
    if (p.kind === "auction") {
      const now = Date.now();
      for (const seat of auctionActors(s)) {
        if (!this.isBot(seat)) continue;
        const delay = auctionBotDelayMs(viewFor(s, seat), now, Math.random) * this.debug.delayScale;
        this.after(delay, () => { if (this.epoch === epoch) this.auctionBot(seat); });
      }
      return;
    }
    const who = p.kind === "deal" ? p.deal.to : p.seat;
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
    const end = timedEndsAt(this.state.pending);
    if (this.state.phase !== "play" || end === null) return;
    const now = Date.now();
    if (now < end) { this.schedule(); return; }
    this.lastActorBot = false;
    const r = applyAction(this.state, HOST, { type: "timeUp" }, Math.max(now, end));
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
