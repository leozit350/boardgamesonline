// WebSocket protocol between the web client and the Three Tiers room Durable Object.
// All messages are JSON. Client -> server: ClientMsg. Server -> client: ServerMsg.
//
// Turn engine: the client sends `action` with the PlayerView.version it saw; the server applies it
// with applyAction(state, seat, action, Date.now()) and broadcasts `state` (viewFor each recipient
// + the events, which are all public) together with the server clock `now`.
//
// Timed decisions: only trade offers have a clock (timedEndsAt(pending)): deal.to may `accept` /
// `reject`, deal.from may `cancel`; the server keeps one timer at endsAt and then applies
// applyAction(state, HOST, { type: "timeUp" }, now). Treat a timer within a small slack of endsAt as
// due, but never pass a `now` below endsAt. Every other decision is single-seat; on timeout
// (TIMEOUTS) the server applies defaultAction(state, seat). Solo mode runs exactly the same steps in
// the browser with local timers.

import type { Action, BotLevel, GameEvent, PlayerView, Variant } from "./types";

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
  numPlayers: number; // 2..8
  /** Which game: Deluxe (3 levels), Standard (2) or Short (1). */
  variant: Variant;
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
  | { t: "config"; numPlayers?: number; botLevel?: BotLevelName; rounds?: number; variant?: Variant }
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
  /** `now` = server clock (ms) when the message was sent, for the trade offer countdown. */
  | { t: "state"; view: PlayerView; events: GameEvent[]; now: number }
  | { t: "error"; code: string; message: string }
  | { t: "chat"; from: string; text: string; at: number }
  | { t: "pong"; now?: number };

/** HTTP API on the worker (all JSON, CORS-enabled), same shape as the other games:
 *  POST /api/three-tiers/quickplay        -> { code }  body { playerId?, fresh?: boolean, numPlayers?: 2..8 }
 *  GET  /api/three-tiers/lobby            -> { joinable, playersOnline }
 *  POST /api/three-tiers/rooms            body { playerId?, isPublic: boolean, numPlayers: 2..8, botLevel?, variant?, rounds? } -> { code }
 *  GET  /api/three-tiers/rooms/:code      -> RoomInfo (404 if missing)
 *  GET  /api/three-tiers/rooms/:code/ws   (WebSocket upgrade)
 *  GET  /api/stats                        -> { games: { "three-tiers": { playersOnline, joinable } } }
 */
export const API_VERSION = 1;
