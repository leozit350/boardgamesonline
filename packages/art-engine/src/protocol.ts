// WebSocket protocol between the web client and the Art room Durable Object.
// All messages are JSON. Client -> server: ClientMsg. Server -> client: ServerMsg.
//
// Turn engine: the client sends `action` with the PlayerView.version it saw; the server applies it
// with applyAction(state, seat, action, Date.now()) and broadcasts `state` (viewFor each recipient
// + the events, which are all public) together with the server clock `now`.
//
// Auctions are real time. While view.pending.kind === "auction":
//   - Every seat in view.toAct may send `action` { type: "bid", amount } or { type: "pass" } at any
//     time. Version check: for bid/pass the server should accept a stale `version` as long as the
//     auction id is unchanged (bids race by design; the engine rejects a bid that no longer beats
//     the current high bid by AUCTION_MIN_RAISE, and the client shows that error briefly).
//   - The server keeps one timer at auction.endsAt and then applies
//     applyAction(state, HOST, { type: "closeAuction" }, now). Treat a timer within a small slack of
//     endsAt as due (alarms fire slightly early) but never pass a `now` below endsAt.
//   - Bot seats: after each state change, (re)schedule each bot in auctionActors(state) at
//     now + auctionBotDelayMs(view, now, rng) and apply chooseBotAction(view, level, rng) (null = nothing).
//   - The auction may close by itself on any bid/pass (everyone else dropped out or cannot afford
//     the next bid); the `state` broadcast then already shows the next turn.
//   - Clients display the countdown from auction.endsAt corrected by (serverNow - client clock).
// Other decisions are single-seat (view.toAct has one seat). On timeout (TIMEOUTS) the server
// applies defaultAction(state, seat).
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
  numPlayers: number; // 3..6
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
  | { t: "config"; numPlayers?: number; botLevel?: BotLevelName }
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
  /** `now` = server clock (ms) when the message was sent, for the auction countdown. */
  | { t: "state"; view: PlayerView; events: GameEvent[]; now: number }
  | { t: "error"; code: string; message: string }
  | { t: "chat"; from: string; text: string; at: number }
  | { t: "pong"; now?: number };

/** HTTP API on the worker (all JSON, CORS-enabled), same shape as the other games:
 *  POST /api/art/quickplay        -> { code }  body { playerId?, fresh?: boolean, numPlayers?: 3..6 }
 *  GET  /api/art/lobby            -> { joinable, playersOnline }
 *  POST /api/art/rooms            body { playerId?, isPublic: boolean, numPlayers: 3..6, botLevel? } -> { code }
 *  GET  /api/art/rooms/:code      -> RoomInfo (404 if missing)
 *  GET  /api/art/rooms/:code/ws   (WebSocket upgrade)
 *  GET  /api/stats                -> { games: { "art": { playersOnline, joinable } } }
 */
export const API_VERSION = 1;
