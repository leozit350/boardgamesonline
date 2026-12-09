// Solo Life Lanes: the engine and the bots run in the browser, with the same pacing as the worker
// room (botDelayMs after each change). Bot decisions are chosen in a Web Worker.
import {
  applyAction, botDelayMs, chooseBotAction, createGame, legalActions, viewFor,
  type Action, type BotLevel, type GameEvent, type GameState, type PlayerView, type SeatInfo,
} from "@bgo/life-lanes-engine";
import { BotRunner } from "../../../shared/botRunner";
import { getName } from "../../../shared/playerId";
import { Emitter, type GameController, type Update } from "./controller";

const BOT_NAMES = ["Maple", "Juniper", "Clover", "Robin", "Wren", "Hazel", "Basil", "Poppy", "Sage", "Finch", "Rowan", "Ivy"];

/** Debug / test knobs (window.__ll.debug). */
export interface SoloDebug {
  /** Multiplies every bot delay; 0 = as fast as possible. */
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
  connected = true;
  state!: GameState;
  debug: SoloDebug = { delayScale: 1, autopilot: false };
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;
  private runner: BotRunner<PlayerView, Action | null, BotLevel> | null = null;
  private lastEvents: GameEvent[] = [];
  private lastActorBot = false;
  /** Bumped on every state change; stale bot answers are dropped. */
  private epoch = 0;

  constructor(public n: number, public levels: BotLevel[], public years: number) {
    super();
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    this.seats = [{ seat: 0, kind: "human", name: getName(), connected: true, status: "active" }];
    for (let i = 1; i < n; i++) this.seats.push({ seat: i, kind: "bot", name: names[i - 1], connected: true, botLevel: levels[i - 1] ?? "normal" });
    this.startGame();
  }

  private levelOf(seat: number): BotLevel { return seat === 0 ? "normal" : this.seats[seat]?.botLevel ?? "normal"; }
  private isBot(seat: number) { return seat !== 0 || this.debug.autopilot; }

  private startGame() {
    const r = createGame({ numPlayers: this.n, seed: (Math.random() * 2 ** 31) | 0, years: this.years });
    this.state = r.state;
    this.lastActorBot = false;
    this.publish(r.events);
  }

  /** Replace the whole state (debug / tests). */
  load(s: GameState) {
    const c: GameState = JSON.parse(JSON.stringify(s));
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

  private after(ms: number, fn: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.disposed) fn(); }, Math.max(0, ms));
    this.timers.add(t);
  }

  private schedule() {
    const s = this.state;
    if (s.phase !== "play" || !s.pending) return;
    const who = s.pending.seat;
    if (!this.isBot(who)) return;
    const epoch = this.epoch;
    const at = Date.now() + botDelayMs(this.lastEvents, this.lastActorBot, Math.random) * this.debug.delayScale;
    const view = viewFor(s, who);
    const level = this.levelOf(who);
    this.runner ??= new BotRunner<PlayerView, Action | null, BotLevel>(() => new Worker(new URL("./bot.worker.ts", import.meta.url), { type: "module" }));
    this.runner.choose(view, level, 0)
      .catch(() => chooseBotAction(view, level, Math.random))
      .then((action) => this.after(Math.max(0, at - Date.now()), () => {
        if (this.epoch !== epoch) return;
        this.botAct(who, action);
      }));
  }

  private botAct(seat: number, action: Action | null) {
    try { if (action) { this.apply(seat, action); return; } } catch (e) { console.error("bot failed", e); }
    for (const a of legalActions(this.state, seat)) {
      try { this.apply(seat, a); return; } catch { /* next */ }
    }
  }

  private apply(seat: number, action: Action) {
    const r = applyAction(this.state, seat, action);
    this.lastActorBot = this.isBot(seat);
    this.state = r.state;
    this.publish(r.events);
  }

  /** Debug: let a bot take over or give back the human seat. */
  setAutopilot(on: boolean) { this.debug.autopilot = on; this.epoch++; this.schedule(); }

  send(action: Action): boolean {
    try { this.apply(0, action); this.lastError = null; return true; }
    catch (e) {
      this.lastError = e instanceof Error ? e.message : "Illegal move";
      this.emit();
      const msg = this.lastError;
      this.after(3500, () => { if (this.lastError === msg) { this.lastError = null; this.emit(); } });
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
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
}
