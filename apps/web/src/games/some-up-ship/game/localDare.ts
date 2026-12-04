// Runs a mini-game session in the browser exactly like the worker does: one step per TICK_MS of
// wall time since startsAt, bot inputs before each step, inputs applied at the current tick.
// Used by solo games and by the practice screen.
import { MINIGAMES, TICK_MS, mulberry32, sessionBots, sessionInput, sessionStep, sessionView, sessionWinners, startSession, type BotLevel, type DareSession, type DareState } from "@bgo/some-up-ship-engine";

export class LocalDare {
  readonly sess: DareSession;
  private timer: ReturnType<typeof setInterval> | null = null;
  private rng: () => number;
  private done = false;
  /** Wall-clock deadline (local ms). */
  readonly deadline: number;

  constructor(
    readonly dare: DareState,
    readonly startsAt: number,
    private bots: { seat: number; level: BotLevel }[],
    private viewer: number | null,
    private onTick: () => void,
    private onEnd: (winners: number[], reason: string) => void,
    readonly speed = 1,
  ) {
    this.sess = startSession(dare);
    this.rng = mulberry32((dare.seed ^ 0x2545f491) >>> 0);
    this.deadline = startsAt + dare.timeLimitMs / speed;
    this.timer = setInterval(() => this.pump(), Math.max(16, Math.round(TICK_MS / 2)));
  }

  get tick(): number { return this.sess.state.tick; }
  get view(): unknown { return sessionView(this.sess, this.viewer); }

  /** Advance the simulation to the current wall-clock time. */
  pump(now = Date.now()) {
    if (this.done) return;
    const target = Math.floor(((now - this.startsAt) * this.speed) / TICK_MS);
    const max = MINIGAMES[this.dare.kind].maxTicks + 1;
    let stepped = false;
    while (this.sess.state.tick < target && this.sess.state.tick <= max && !this.sess.state.over) {
      sessionBots(this.sess, this.bots, this.rng);
      sessionStep(this.sess);
      stepped = true;
    }
    if (this.sess.state.over) return this.finish(this.sess.state.endReason ?? "over");
    if (now >= this.deadline) return this.finish("timeout");
    if (stepped) this.onTick();
  }

  input(seat: number, raw: unknown): boolean {
    if (this.done) return false;
    this.pump();
    const ok = sessionInput(this.sess, seat, raw);
    if (ok) {
      if (this.sess.state.over) this.finish(this.sess.state.endReason ?? "over");
      else this.onTick();
    }
    return ok;
  }

  /** Run the rest of the session instantly (bots for everyone left). */
  skip() {
    if (this.done) return;
    const all = this.dare.participants.map((seat) => this.bots.find((b) => b.seat === seat) ?? { seat, level: "normal" as BotLevel });
    this.bots = all;
    const max = MINIGAMES[this.dare.kind].maxTicks + 1;
    while (this.sess.state.tick <= max && !this.sess.state.over) {
      sessionBots(this.sess, this.bots, this.rng);
      sessionStep(this.sess);
    }
    this.finish(this.sess.state.endReason ?? "over");
  }

  private finish(reason: string) {
    if (this.done) return;
    this.done = true;
    this.stop();
    this.onTick();
    this.onEnd(sessionWinners(this.sess), reason);
  }

  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; }
}
