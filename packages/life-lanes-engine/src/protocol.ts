// WebSocket protocol between the web client and the Life Lanes room Durable Object.
// All messages are JSON. Client -> server: ClientMsg. Server -> client: ServerMsg.
//
// Turn engine: the client sends `action` with the PlayerView.version it saw; the server applies it
// with applyAction(state, seat, action) and broadcasts `state` (viewFor each recipient + the events,
// which are all public). Every decision is single-seat (view.toAct has at most one seat); on timeout
// (TIMEOUTS) the server applies defaultAction(state, seat). Bots act after botDelayMs.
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
  numPlayers: number; // 2..4
  /** Game length in years (MIN_YEARS..MAX_YEARS). */
  years: number;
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
  | { t: "config"; numPlayers?: number; botLevel?: BotLevelName; years?: number }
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
  | { t: "state"; view: PlayerView; events: GameEvent[] }
  | { t: "error"; code: string; message: string }
  | { t: "chat"; from: string; text: string; at: number }
  | { t: "pong"; now?: number };

/** HTTP API on the worker (all JSON, CORS-enabled), same shape as the other games:
 *  POST /api/life-lanes/quickplay      -> { code }  body { playerId?, fresh?: boolean, numPlayers?: 2..4 }
 *  GET  /api/life-lanes/lobby          -> { joinable, playersOnline }
 *  POST /api/life-lanes/rooms          body { playerId?, isPublic: boolean, numPlayers: 2..4, botLevel?, years? } -> { code }
 *  GET  /api/life-lanes/rooms/:code    -> RoomInfo (404 if missing)
 *  GET  /api/life-lanes/rooms/:code/ws (WebSocket upgrade)
 *  GET  /api/stats                     -> { games: { "life-lanes": { playersOnline, joinable } } }
 */
export const API_VERSION = 1;
