import type { Action, DareState, GameEvent, PlayerView, SeatInfo } from "@bgo/some-up-ship-engine";

export interface Update { view: PlayerView; events: GameEvent[] }

/** A real-time dare as the client sees it. */
export interface LiveDare {
  dare: DareState;
  /** Local epoch ms of tick 0 (an estimate online; ticks from the server are authoritative). */
  startsAt: number;
  /** Latest simulation tick. */
  tick: number;
  /** Latest mini-game view for this client (type depends on dare.kind); null before the first tick. */
  view: unknown;
  end: { winners: number[]; reason: string } | null;
  /** Simulation speed (solo bot-only dares run faster). */
  speed: number;
  /** Solo only: finish a bot-only dare right away. */
  skip?: () => void;
}

/** Common interface the table UI uses; implemented by OnlineGame and SoloGame. */
export interface GameController {
  readonly kind: "online" | "solo";
  /** Latest authoritative view (may be ahead of what the table is animating). */
  view: PlayerView | null;
  /** Updates not yet presented by the table (consumed with shift()). */
  readonly queue: Update[];
  readonly seats: SeatInfo[];
  readonly mySeat: number | null;
  lastError: string | null;
  connected: boolean;
  /** The dare being played right now (or just finished, for a short result screen). */
  dare: LiveDare | null;
  /** Returns false if the action could not be sent. */
  send(action: Action): boolean;
  /** Real-time input for the running dare (ignored when not a participant). */
  dareInput(input: unknown): void;
  rematch(): void;
  /** Subscribe to turn-level changes (view, seats, status, dare start/end). */
  subscribe(fn: () => void): () => void;
  /** Subscribe to dare ticks (about 10-20 per second while a dare runs). */
  subscribeDare(fn: () => void): () => void;
  dispose(): void;
}

export class Emitter {
  private subs = new Set<() => void>();
  private dareSubs = new Set<() => void>();
  subscribe(fn: () => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  subscribeDare(fn: () => void) { this.dareSubs.add(fn); return () => { this.dareSubs.delete(fn); }; }
  protected emit() { for (const f of [...this.subs]) f(); }
  protected emitDare() { for (const f of [...this.dareSubs]) f(); }
}

/** How long the result of a dare stays on screen before the game moves on. */
export const DARE_LINGER_MS = 2600;
