import {
  DARE_LEAD_MS, HOST, applyAction, botDelayMs, chooseBotAction, createGame, simulateDare, toAct, viewFor,
  type Action, type BotLevel, type DareState, type GameEvent, type GameState, type PlayerView, type SeatInfo,
} from "@bgo/some-up-ship-engine";
import { BotRunner } from "../../../shared/botRunner";
import { getName } from "../../../shared/playerId";
import { DARE_LINGER_MS, Emitter, type GameController, type LiveDare, type Update } from "./controller";
import { LocalDare } from "./localDare";

const BOT_NAMES = ["Bunny", "Chip", "Muffy", "Biff", "Kiki", "Trip", "Pippa", "Rex", "Coco", "Bitsy"];

/** Debug / test knobs (window.__sus). */
export interface SoloDebug {
  /** Multiplies every bot delay and the dare linger; 0 = as fast as possible. */
  delayScale: number;
  /** A normal bot plays the human seat too (turn decisions and dares). */
  autopilot: boolean;
  /** Dares are simulated instantly instead of played live. */
  instantDares: boolean;
}

export class SoloGame extends Emitter implements GameController {
  readonly kind = "solo" as const;
  view: PlayerView | null = null;
  readonly queue: Update[] = [];
  seats: SeatInfo[] = [];
  readonly mySeat = 0;
  lastError: string | null = null;
  connected = true;
  dare: LiveDare | null = null;
  state!: GameState;
  debug: SoloDebug = { delayScale: 1, autopilot: false, instantDares: false };
  private local: LocalDare | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private runner: BotRunner<PlayerView, Action, BotLevel> | null = null;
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

  private levelOf(seat: number): BotLevel { return seat === 0 ? "normal" : this.seats[seat]?.botLevel ?? "normal"; }
  private isBot(seat: number) { return seat !== 0 || this.debug.autopilot; }

  private startGame() {
    const r = createGame({ numPlayers: this.n, seed: (Math.random() * 2 ** 32) >>> 0 });
    this.state = r.state;
    this.lastActorBot = false;
    this.publish(r.events);
  }

  /** Replace the whole state (debug / tests). */
  load(s: GameState) { this.state = s; this.endDare(); this.publish([]); }

  private publish(events: GameEvent[]) {
    this.epoch++;
    this.lastEvents = events;
    this.view = viewFor(this.state, 0);
    this.queue.push({ view: this.view, events });
    this.emit();
    this.schedule();
  }

  private after(ms: number, fn: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.disposed) fn(); }, ms);
    this.timers.add(t);
  }

  private schedule() {
    const s = this.state;
    if (s.phase !== "play") return;
    const who = toAct(s);
    if (who === null) return;
    if (who === HOST) {
      if (s.pending?.kind === "dare" && (!this.dare || this.dare.dare.id !== s.pending.dare.id)) this.startDare(s.pending.dare);
      return;
    }
    if (!this.isBot(who)) return;
    const epoch = this.epoch;
    const delay = botDelayMs(this.lastEvents, this.lastActorBot) * this.debug.delayScale;
    const at = Date.now() + delay;
    const view = viewFor(s, who);
    const level = this.levelOf(who);
    this.runner ??= new BotRunner<PlayerView, Action, BotLevel>(() => new Worker(new URL("./bot.worker.ts", import.meta.url), { type: "module" }));
    this.runner.choose(view, level, 0)
      .catch(() => chooseBotAction(view, level))
      .then((action) => this.after(Math.max(0, at - Date.now()), () => {
        if (this.epoch !== epoch) return;
        this.botAct(who, action);
      }));
  }

  private botAct(seat: number, action: Action) {
    try { this.apply(seat, action); }
    catch (e) {
      console.error("bot failed", e);
      try { this.apply(seat, chooseBotAction(viewFor(this.state, seat), "normal")); } catch (e2) { console.error("fallback bot failed", e2); }
    }
  }

  private apply(seat: number, action: Action) {
    this.lastActorBot = seat !== 0;
    const r = applyAction(this.state, seat, action);
    this.state = r.state;
    this.publish(r.events);
  }

  // ------------------------------------------------------------------ dares

  private startDare(dare: DareState) {
    const bots = dare.participants.filter((p) => this.isBot(p)).map((seat) => ({ seat, level: this.levelOf(seat) }));
    const allBots = bots.length === dare.participants.length;
    if (this.debug.instantDares) {
      const winners = simulateDare(dare, dare.participants.map((p) => this.levelOf(p)));
      this.dare = { dare, startsAt: Date.now(), tick: 0, view: null, end: { winners, reason: "simulated" }, speed: 1 };
      this.emit();
      this.after(200 * this.debug.delayScale, () => this.applyDare(dare, winners));
      return;
    }
    const speed = allBots ? 3 : 1;
    const startsAt = Date.now() + DARE_LEAD_MS * (allBots ? 0.6 : 1);
    const live: LiveDare = { dare, startsAt, tick: 0, view: null, end: null, speed };
    this.dare = live;
    this.local = new LocalDare(dare, startsAt, bots, 0, () => {
      if (this.dare !== live || !this.local) return;
      live.tick = this.local.tick;
      live.view = this.local.view;
      this.emitDare();
    }, (winners, reason) => {
      if (this.dare !== live) return;
      live.end = { winners, reason };
      this.emit();
      this.emitDare();
      this.after(DARE_LINGER_MS * this.debug.delayScale, () => this.applyDare(dare, winners));
    }, speed);
    live.view = this.local.view;
    if (allBots) live.skip = () => this.local?.skip();
    this.emit();
  }

  private applyDare(dare: DareState, winners: number[]) {
    this.endDare();
    const p = this.state.pending;
    if (p?.kind !== "dare" || p.dare.id !== dare.id) return;
    this.lastActorBot = true;
    const r = applyAction(this.state, HOST, { type: "dareResult", winners });
    this.state = r.state;
    this.publish(r.events);
  }

  private endDare() { this.local?.stop(); this.local = null; this.dare = null; }

  dareInput(input: unknown) { this.local?.input(0, input); }

  /** Debug: let a bot take over or give back the human seat. */
  setAutopilot(on: boolean) { this.debug.autopilot = on; this.schedule(); }

  send(action: Action): boolean {
    try { this.apply(0, action); this.lastError = null; return true; }
    catch (e) {
      this.lastError = e instanceof Error ? e.message : "Illegal move";
      this.emit();
      const msg = this.lastError;
      this.after(4000, () => { if (this.lastError === msg) { this.lastError = null; this.emit(); } });
      return false;
    }
  }

  rematch() {
    if (this.state.phase !== "gameOver") return;
    this.endDare();
    this.startGame();
  }

  dispose() { this.disposed = true; this.endDare(); this.runner?.dispose(); this.timers.forEach(clearTimeout); this.timers.clear(); }
}
