import type { Action, GameEvent, PlayerView, SeatInfo } from "@bgo/skyline-engine";

export interface Update { view: PlayerView; events: GameEvent[] }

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
  /** Bumped on every error (lets the auction panel drop an optimistic bid). */
  errorSeq: number;
  connected: boolean;
  /** The game clock (ms) that auction and offer `endsAt` values are measured in: the server's clock online. */
  now(): number;
  /** Returns false if the action could not be sent. */
  send(action: Action): boolean;
  rematch(): void;
  subscribe(fn: () => void): () => void;
  dispose(): void;
}

export class Emitter {
  private subs = new Set<() => void>();
  subscribe(fn: () => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  protected emit() { for (const f of [...this.subs]) f(); }
}
