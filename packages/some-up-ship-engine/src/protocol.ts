// WebSocket protocol between the web client and the Some Up Ship room Durable Object (SusRoom).
// All messages are JSON. Client -> server: ClientMsg. Server -> client: ServerMsg.
//
// Turn engine: the client sends `action` with the PlayerView.version it saw; the server applies it
// with applyAction(state, seat, action) and broadcasts `state` (viewFor each recipient + events).
//
// Real-time dares (mini-games): when the engine's pending decision is { kind: "dare" }, the room
// creates a DareSession (startSession(dare)) and runs it server-authoritatively:
//   1. Server -> all: `dareStart` { dare, tickMs, startsAt, deadline }. `startsAt` is the server
//      epoch ms of tick 0 (now + DARE_LEAD_MS so clients can show the intro); `deadline` =
//      startsAt + dare.timeLimitMs.
//   2. Participants -> server: `dareInput` { dareId, input }. Inputs are untrusted; the server
//      validates them with the mini-game's parseInput, ignores non-participants, and applies them
//      at the current tick (sessionInput). Rate limit: at most DARE_MAX_INPUTS_PER_TICK per player
//      per tick (excess dropped).
//   3. The server advances the simulation one tick per TICK_MS (sessionStep), lazily catching up
//      to wall-clock time on each input and on a ~100 ms timer, runs bot inputs for bot seats and for
//      away/disconnected humans (sessionBots), and broadcasts `dareTick` about every
//      DARE_BROADCAST_TICKS ticks with each recipient's sessionView (hidden information removed).
//   4. When the session is over (or the deadline passes: timeout fallback via sessionWinners), the
//      server sends `dareEnd` { dareId, winners, reason } and applies
//      applyAction(state, HOST, { type: "dareResult", winners }), then broadcasts `state` as usual.
//      Only the host (server, or the solo client) may submit dareResult; a client that sends it in an
//      `action` message gets an error.
//   When every participant is a bot, the server skips the real-time session: no dareStart/dareTick;
//   after about 2 s it sends `dareEnd` with reason "simulated" (clients learn of the dare from the
//   `dareStart` game event in the `state` message and from view.pending).
//   A client that connects mid-dare gets `dareStart` and the current `dareTick` right after `state`.
// Solo mode runs exactly the same steps in the browser with a local timer.

import type { Action, BotLevel, DareState, GameEvent, PlayerView } from "./types";

export type BotLevelName = BotLevel;
export type SeatKind = "human" | "bot";

/** Lead time between dareStart and tick 0 (intro / "ready" screen). */
export const DARE_LEAD_MS = 2500;
/** dareTick is broadcast every this many ticks (2 x 50 ms = 10 Hz). */
export const DARE_BROADCAST_TICKS = 2;
/** Inputs accepted per player per tick; more are dropped. */
export const DARE_MAX_INPUTS_PER_TICK = 4;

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
  | { t: "dareInput"; dareId: number; input: unknown }
  | { t: "rematch" }
  | { t: "chat"; text: string }
  | { t: "ping" };

export type ServerMsg =
  | { t: "welcome"; you: { playerId: string; seat: number | null }; room: RoomInfo }
  | { t: "room"; room: RoomInfo; youSeat: number | null; youCanReclaim?: boolean }
  | { t: "state"; view: PlayerView; events: GameEvent[] }
  | { t: "dareStart"; dare: DareState; tickMs: number; startsAt: number; deadline: number }
  /** view = sessionView(session, recipientSeat): the mini-game's own view type (see src/minigames/<kind>.ts). */
  | { t: "dareTick"; dareId: number; tick: number; view: unknown }
  | { t: "dareEnd"; dareId: number; winners: number[]; reason: string }
  | { t: "error"; code: string; message: string }
  | { t: "chat"; from: string; text: string; at: number }
  | { t: "pong" };

/** HTTP API on the worker (all JSON, CORS-enabled):
 *  POST /api/some-up-ship/quickplay        -> { code }  body { playerId?, fresh?: boolean, numPlayers?: 2..4 (default 4) }
 *  GET  /api/some-up-ship/lobby            -> { joinable, playersOnline }
 *  POST /api/some-up-ship/rooms            body { playerId?, isPublic: boolean, numPlayers: 2..4, botLevel? } -> { code }
 *    playerId (optional; the same id later sent in `hello`) reserves a seat for 30 s and, for
 *    /rooms, makes the creator the host. Without it the first human to sit becomes host.
 *  GET  /api/some-up-ship/rooms/:code      -> RoomInfo (404 if missing)
 *  GET  /api/some-up-ship/rooms/:code/ws   (WebSocket upgrade)
 *  GET  /api/stats                         -> { games: { "some-up-ship": { playersOnline, joinable } } }
 */
export const API_VERSION = 1;
