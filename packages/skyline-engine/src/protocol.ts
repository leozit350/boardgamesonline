// WebSocket protocol between the web client and the Skyline room Durable Object.
// All messages are JSON. Client -> server: ClientMsg. Server -> client: ServerMsg.
//
// Turn engine: the client sends `action` with the PlayerView.version it saw; the server applies it
// with applyAction(state, seat, action, Date.now()) and broadcasts `state` (viewFor each recipient
// + the events, which are all public) together with the server clock `now`.
//
// Timed decisions (auctions and deal offers) run on their own clock (timedEndsAt(pending)):
//   - Auctions: every seat in view.toAct may `bid` or `pass` at any time. Bids race by design: the
//     server accepts a stale `version` for bid/pass while the same auction runs (the engine rejects
//     a bid that no longer beats the high bid). The clock is fixed (AUCTION_MS); it does not extend.
//   - Deal offers: deal.to may `accept` / `reject`, deal.from may `cancel`.
//   - The server keeps one timer at endsAt and then applies applyAction(state, HOST, { type: "timeUp" }, now).
//     Treat a timer within a small slack of endsAt as due, but never pass a `now` below endsAt.
//   - Bot bidders: after each state change, (re)schedule each bot in auctionActors(state) at
//     now + auctionBotDelayMs(view, now, rng) and apply chooseBotAction(view, level, rng) (null = nothing).
// Other decisions are single-seat. On timeout (TIMEOUTS) the server applies defaultAction(state, seat).
// Solo mode runs exactly the same steps in the browser with local timers.

import type { Action, BotLevel, GameEvent, PlayerView } from "./types";

export type BotLevelName = BotLevel;
export type SeatKind = "human" | "bot";

export interface SeatInfo {
  seat: number;
  kind: SeatKind;
  name: string;
  connected: boolean;
  botLevel?: BotLevelName;
  status?: "active" | "away" | "disconnected";
  absent?: boolean;
  afkInMs?: number;
}

export interface RoomInfo {
  code: string;
  isPublic: boolean;
  numPlayers: number; // 2..6
  /** Game length in rounds (0 = until all but one are bankrupt). */
  rounds: number;
  botLevel?: BotLevelName;
  hostId: string | null;
  status: "lobby" | "playing" | "finished";
  seats: SeatInfo[];
  spectators: number;
}

export type ClientMsg =
  | { t: "hello"; playerId: string; name: string }
  | { t: "sit"; seat: number }
  | { t: "stand" }
  | { t: "config"; numPlayers?: number; botLevel?: BotLevelName; rounds?: number }
  | { t: "seatLevel"; seat: number; level: BotLevelName }
  | { t: "continueWithout"; seat: number }
  | { t: "reclaim" }
  | { t: "stillHere" }
  | { t: "start" }
  | { t: "action"; action: Action; version: number }
  | { t: "rematch" }
  | { t: "chat"; text: string }
  | { t: "ping" };

export type ServerMsg =
  | { t: "welcome"; you: { playerId: string; seat: number | null }; room: RoomInfo }
  | { t: "room"; room: RoomInfo; youSeat: number | null; youCanReclaim?: boolean }
  /** `now` = server clock (ms) when the message was sent, for the auction / offer countdown. */
  | { t: "state"; view: PlayerView; events: GameEvent[]; now: number }
  | { t: "error"; code: string; message: string }
  | { t: "chat"; from: string; text: string; at: number }
  | { t: "pong"; now?: number };

/** HTTP API on the worker (all JSON, CORS-enabled), same shape as the other games:
 *  POST /api/skyline/quickplay        -> { code }  body { playerId?, fresh?: boolean, numPlayers?: 2..6 }
 *  GET  /api/skyline/lobby            -> { joinable, playersOnline }
 *  POST /api/skyline/rooms            body { playerId?, isPublic: boolean, numPlayers: 2..6, botLevel?, rounds? } -> { code }
 *  GET  /api/skyline/rooms/:code      -> RoomInfo (404 if missing)
 *  GET  /api/skyline/rooms/:code/ws   (WebSocket upgrade)
 *  GET  /api/stats                    -> { games: { "skyline": { playersOnline, joinable } } }
 */
export const API_VERSION = 1;
