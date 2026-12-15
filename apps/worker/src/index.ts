// Board Games Online worker entry point.
//
// Every game owns its Durable Object classes and its routes under /api/<gameId>/...
// GET /api/stats aggregates one entry per game (key = the game's `statsKey` in the web registry),
// each from a single cheap call to that game's lobby DO.
//
// Some Up Ship (packages/some-up-ship-engine/src/protocol.ts), DOs SusRoom (one per code) / SusLobby (singleton):
//   GET  /                                    health text
//   GET  /api/stats                           -> { games: { "some-up-ship": {...}, "art": {...}, "skyline": {...}, "life-lanes": {...}, "three-tiers": { playersOnline, joinable } } }
//   POST /api/some-up-ship/quickplay          body { playerId?, fresh?, numPlayers? } -> { code }
//   GET  /api/some-up-ship/lobby              -> { joinable, playersOnline }
//   POST /api/some-up-ship/rooms              body { playerId?, isPublic, numPlayers, botLevel? } -> { code }
//   GET  /api/some-up-ship/rooms/:code        -> RoomInfo (404 if missing)
//   GET  /api/some-up-ship/rooms/:code/ws     WebSocket upgrade, handled by SusRoom
// Art (packages/art-engine/src/protocol.ts), DOs ArtRoom (one per code) / ArtLobby (singleton): the same
// routes under /api/art/... (numPlayers 3..6), and "art" in /api/stats.
// Skyline (packages/skyline-engine/src/protocol.ts), DOs SkylineRoom / SkylineLobby: the same routes under
// /api/skyline/... (numPlayers 2..6; POST /rooms also takes `rounds`), and "skyline" in /api/stats.
// Life Lanes (packages/life-lanes-engine/src/protocol.ts), DOs LifeRoom / LifeLobby: the same routes under
// /api/life-lanes/... (numPlayers 2..4, optional `years` on room creation), and "life-lanes" in /api/stats.
// Three Tiers (packages/three-tiers-engine/src/protocol.ts), DOs TiersRoom / TiersLobby: the same routes under
// /api/three-tiers/... (numPlayers 2..8, optional `variant` and `rounds` on room creation), and "three-tiers" in /api/stats.
// `playerId` (the client's random id) lets the server reserve a seat for 30 s before the socket opens.
// CORS origins come from env ALLOWED_ORIGINS (comma separated, "*" allowed).

import type { Env } from "./env";
import { CODE_RE, generateCode, originAllowed, validPlayerId } from "./util";
import { QUICKPLAY_PLAYERS } from "./some-up-ship/lobby";
import { isBotLevel, isPlayerCount } from "./some-up-ship/room";
import { QUICKPLAY_PLAYERS as ART_QUICKPLAY_PLAYERS } from "./art/lobby";
import { isBotLevel as isArtBotLevel, isPlayerCount as isArtPlayerCount } from "./art/room";
import { QUICKPLAY_PLAYERS as SKY_QUICKPLAY_PLAYERS } from "./skyline/lobby";
import { isBotLevel as isSkyBotLevel, isPlayerCount as isSkyPlayerCount } from "./skyline/room";
import { isRoundOption } from "@bgo/skyline-engine";
import { QUICKPLAY_PLAYERS as LL_QUICKPLAY_PLAYERS } from "./life-lanes/lobby";
import { isBotLevel as isLlBotLevel, isPlayerCount as isLlPlayerCount, isYears as isLlYears } from "./life-lanes/room";
import { QUICKPLAY_PLAYERS as TT_QUICKPLAY_PLAYERS } from "./three-tiers/lobby";
import { isBotLevel as isTtBotLevel, isPlayerCount as isTtPlayerCount } from "./three-tiers/room";
import { isRoundOption as isTtRoundOption, isVariant as isTtVariant } from "@bgo/three-tiers-engine";

export { SusRoom } from "./some-up-ship/room";
export { SusLobby } from "./some-up-ship/lobby";
export { ArtRoom } from "./art/room";
export { ArtLobby } from "./art/lobby";
export { SkylineRoom } from "./skyline/room";
export { SkylineLobby } from "./skyline/lobby";
export { LifeRoom } from "./life-lanes/room";
export { LifeLobby } from "./life-lanes/lobby";
export { TiersRoom } from "./three-tiers/room";
export { TiersLobby } from "./three-tiers/lobby";

function corsHeaders(env: Env, req: Request): Record<string, string> {
  const allow = originAllowed(env, req.headers.get("Origin"));
  const h: Record<string, string> = { Vary: "Origin" };
  if (allow) {
    h["Access-Control-Allow-Origin"] = allow;
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

function json(data: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...cors } });
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const text = await req.text();
    if (text.length > 4096) return {};
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const SUS = "/api/some-up-ship";
const ART = "/api/art";
const SKY = "/api/skyline";
const LL = "/api/life-lanes";
const TT = "/api/three-tiers";

/** Art routes (same shape as Some Up Ship's); null when the path is not one of them. */
async function artRoutes(req: Request, env: Env, path: string, cors: Record<string, string>): Promise<Response | null> {
  if (path === `${ART}/quickplay` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    let n = ART_QUICKPLAY_PLAYERS;
    if (body.numPlayers !== undefined) {
      if (!isArtPlayerCount(body.numPlayers)) return json({ error: "bad_num_players" }, 400, cors);
      n = body.numPlayers;
    }
    const lobby = env.ART_LOBBY.get(env.ART_LOBBY.idFromName("lobby"));
    const code = await lobby.quickplay((body.playerId as string | undefined) ?? null, body.fresh === true, n);
    return json({ code }, 200, cors);
  }

  if (path === `${ART}/lobby` && req.method === "GET") {
    return json(await env.ART_LOBBY.get(env.ART_LOBBY.idFromName("lobby")).stats(), 200, cors);
  }

  if (path === `${ART}/rooms` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    const n = body.numPlayers === undefined ? ART_QUICKPLAY_PLAYERS : body.numPlayers;
    if (!isArtPlayerCount(n)) return json({ error: "bad_num_players" }, 400, cors);
    if (body.botLevel !== undefined && !isArtBotLevel(body.botLevel)) return json({ error: "bad_bot_level" }, 400, cors);
    const playerId = (body.playerId as string | undefined) ?? null;
    for (let i = 0; i < 8; i++) {
      const code = generateCode();
      const room = env.ART_ROOM.get(env.ART_ROOM.idFromName(code));
      const ok = await room.init({ code, isPublic: body.isPublic === true, numPlayers: n, hostId: playerId, reservePlayerId: playerId, startNow: false, botLevel: body.botLevel as never });
      if (ok) return json({ code }, 200, cors);
    }
    return json({ error: "no_code" }, 503, cors);
  }

  const rm = path.match(/^\/api\/art\/rooms\/([^/]+)(\/ws)?$/);
  if (rm && req.method === "GET") {
    const code = decodeURIComponent(rm[1]).toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: "not_found" }, 404, cors);
    const stub = env.ART_ROOM.get(env.ART_ROOM.idFromName(code));
    if (rm[2]) {
      if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "upgrade_required" }, 426, cors);
      const origin = req.headers.get("Origin");
      if (origin && !originAllowed(env, origin)) return json({ error: "origin_not_allowed" }, 403, cors);
      return stub.fetch(req);
    }
    const info = await stub.info();
    if (!info) return json({ error: "not_found" }, 404, cors);
    return json(info, 200, cors);
  }
  return null;
}

/** Skyline routes (same shape as Some Up Ship's); null when the path is not one of them. */
async function skylineRoutes(req: Request, env: Env, path: string, cors: Record<string, string>): Promise<Response | null> {
  if (path === `${SKY}/quickplay` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    let n = SKY_QUICKPLAY_PLAYERS;
    if (body.numPlayers !== undefined) {
      if (!isSkyPlayerCount(body.numPlayers)) return json({ error: "bad_num_players" }, 400, cors);
      n = body.numPlayers;
    }
    const lobby = env.SKY_LOBBY.get(env.SKY_LOBBY.idFromName("lobby"));
    const code = await lobby.quickplay((body.playerId as string | undefined) ?? null, body.fresh === true, n);
    return json({ code }, 200, cors);
  }

  if (path === `${SKY}/lobby` && req.method === "GET") {
    return json(await env.SKY_LOBBY.get(env.SKY_LOBBY.idFromName("lobby")).stats(), 200, cors);
  }

  if (path === `${SKY}/rooms` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    const n = body.numPlayers === undefined ? SKY_QUICKPLAY_PLAYERS : body.numPlayers;
    if (!isSkyPlayerCount(n)) return json({ error: "bad_num_players" }, 400, cors);
    if (body.botLevel !== undefined && !isSkyBotLevel(body.botLevel)) return json({ error: "bad_bot_level" }, 400, cors);
    if (body.rounds !== undefined && !isRoundOption(body.rounds)) return json({ error: "bad_rounds" }, 400, cors);
    const playerId = (body.playerId as string | undefined) ?? null;
    for (let i = 0; i < 8; i++) {
      const code = generateCode();
      const room = env.SKY_ROOM.get(env.SKY_ROOM.idFromName(code));
      const ok = await room.init({ code, isPublic: body.isPublic === true, numPlayers: n, hostId: playerId, reservePlayerId: playerId, startNow: false, botLevel: body.botLevel as never, rounds: body.rounds as number | undefined });
      if (ok) return json({ code }, 200, cors);
    }
    return json({ error: "no_code" }, 503, cors);
  }

  const rm = path.match(/^\/api\/skyline\/rooms\/([^/]+)(\/ws)?$/);
  if (rm && req.method === "GET") {
    const code = decodeURIComponent(rm[1]).toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: "not_found" }, 404, cors);
    const stub = env.SKY_ROOM.get(env.SKY_ROOM.idFromName(code));
    if (rm[2]) {
      if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "upgrade_required" }, 426, cors);
      const origin = req.headers.get("Origin");
      if (origin && !originAllowed(env, origin)) return json({ error: "origin_not_allowed" }, 403, cors);
      return stub.fetch(req);
    }
    const info = await stub.info();
    if (!info) return json({ error: "not_found" }, 404, cors);
    return json(info, 200, cors);
  }
  return null;
}

/** Life Lanes routes (same shape as Art's, plus `years` on room creation); null when the path is not one of them. */
async function lifeLanesRoutes(req: Request, env: Env, path: string, cors: Record<string, string>): Promise<Response | null> {
  if (path === `${LL}/quickplay` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    let n = LL_QUICKPLAY_PLAYERS;
    if (body.numPlayers !== undefined) {
      if (!isLlPlayerCount(body.numPlayers)) return json({ error: "bad_num_players" }, 400, cors);
      n = body.numPlayers;
    }
    const lobby = env.LL_LOBBY.get(env.LL_LOBBY.idFromName("lobby"));
    const code = await lobby.quickplay((body.playerId as string | undefined) ?? null, body.fresh === true, n);
    return json({ code }, 200, cors);
  }

  if (path === `${LL}/lobby` && req.method === "GET") {
    return json(await env.LL_LOBBY.get(env.LL_LOBBY.idFromName("lobby")).stats(), 200, cors);
  }

  if (path === `${LL}/rooms` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    const n = body.numPlayers === undefined ? LL_QUICKPLAY_PLAYERS : body.numPlayers;
    if (!isLlPlayerCount(n)) return json({ error: "bad_num_players" }, 400, cors);
    if (body.botLevel !== undefined && !isLlBotLevel(body.botLevel)) return json({ error: "bad_bot_level" }, 400, cors);
    if (body.years !== undefined && !isLlYears(body.years)) return json({ error: "bad_years" }, 400, cors);
    const playerId = (body.playerId as string | undefined) ?? null;
    for (let i = 0; i < 8; i++) {
      const code = generateCode();
      const room = env.LL_ROOM.get(env.LL_ROOM.idFromName(code));
      const ok = await room.init({ code, isPublic: body.isPublic === true, numPlayers: n, hostId: playerId, reservePlayerId: playerId, startNow: false, botLevel: body.botLevel as never, years: body.years as number | undefined });
      if (ok) return json({ code }, 200, cors);
    }
    return json({ error: "no_code" }, 503, cors);
  }

  const rm = path.match(/^\/api\/life-lanes\/rooms\/([^/]+)(\/ws)?$/);
  if (rm && req.method === "GET") {
    const code = decodeURIComponent(rm[1]).toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: "not_found" }, 404, cors);
    const stub = env.LL_ROOM.get(env.LL_ROOM.idFromName(code));
    if (rm[2]) {
      if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "upgrade_required" }, 426, cors);
      const origin = req.headers.get("Origin");
      if (origin && !originAllowed(env, origin)) return json({ error: "origin_not_allowed" }, 403, cors);
      return stub.fetch(req);
    }
    const info = await stub.info();
    if (!info) return json({ error: "not_found" }, 404, cors);
    return json(info, 200, cors);
  }
  return null;
}

/** Three Tiers routes (same shape as Skyline's, plus `variant` on room creation); null when the path is not one of them. */
async function threeTiersRoutes(req: Request, env: Env, path: string, cors: Record<string, string>): Promise<Response | null> {
  if (path === `${TT}/quickplay` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    let n = TT_QUICKPLAY_PLAYERS;
    if (body.numPlayers !== undefined) {
      if (!isTtPlayerCount(body.numPlayers)) return json({ error: "bad_num_players" }, 400, cors);
      n = body.numPlayers;
    }
    const lobby = env.TIERS_LOBBY.get(env.TIERS_LOBBY.idFromName("lobby"));
    const code = await lobby.quickplay((body.playerId as string | undefined) ?? null, body.fresh === true, n);
    return json({ code }, 200, cors);
  }

  if (path === `${TT}/lobby` && req.method === "GET") {
    return json(await env.TIERS_LOBBY.get(env.TIERS_LOBBY.idFromName("lobby")).stats(), 200, cors);
  }

  if (path === `${TT}/rooms` && req.method === "POST") {
    const body = await readBody(req);
    if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
    const n = body.numPlayers === undefined ? TT_QUICKPLAY_PLAYERS : body.numPlayers;
    if (!isTtPlayerCount(n)) return json({ error: "bad_num_players" }, 400, cors);
    if (body.botLevel !== undefined && !isTtBotLevel(body.botLevel)) return json({ error: "bad_bot_level" }, 400, cors);
    if (body.variant !== undefined && !isTtVariant(body.variant)) return json({ error: "bad_variant" }, 400, cors);
    if (body.rounds !== undefined && !isTtRoundOption(body.rounds)) return json({ error: "bad_rounds" }, 400, cors);
    const playerId = (body.playerId as string | undefined) ?? null;
    for (let i = 0; i < 8; i++) {
      const code = generateCode();
      const room = env.TIERS_ROOM.get(env.TIERS_ROOM.idFromName(code));
      const ok = await room.init({ code, isPublic: body.isPublic === true, numPlayers: n, hostId: playerId, reservePlayerId: playerId, startNow: false, botLevel: body.botLevel as never, variant: body.variant as never, rounds: body.rounds as number | undefined });
      if (ok) return json({ code }, 200, cors);
    }
    return json({ error: "no_code" }, 503, cors);
  }

  const rm = path.match(/^\/api\/three-tiers\/rooms\/([^/]+)(\/ws)?$/);
  if (rm && req.method === "GET") {
    const code = decodeURIComponent(rm[1]).toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: "not_found" }, 404, cors);
    const stub = env.TIERS_ROOM.get(env.TIERS_ROOM.idFromName(code));
    if (rm[2]) {
      if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "upgrade_required" }, 426, cors);
      const origin = req.headers.get("Origin");
      if (origin && !originAllowed(env, origin)) return json({ error: "origin_not_allowed" }, 403, cors);
      return stub.fetch(req);
    }
    const info = await stub.info();
    if (!info) return json({ error: "not_found" }, 404, cors);
    return json(info, 200, cors);
  }
  return null;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const cors = corsHeaders(env, req);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (path === "/" && req.method === "GET") return new Response("Board Games Online server OK\n", { headers: { "Content-Type": "text/plain", ...cors } });

    try {
      if (path === "/api/stats" && req.method === "GET") {
        const games: Record<string, { playersOnline: number; joinable: number }> = {};
        try {
          games["some-up-ship"] = await env.SUS_LOBBY.get(env.SUS_LOBBY.idFromName("lobby")).stats();
        } catch (e) {
          console.error("some-up-ship stats failed", e);
        }
        try {
          games["art"] = await env.ART_LOBBY.get(env.ART_LOBBY.idFromName("lobby")).stats();
        } catch (e) {
          console.error("art stats failed", e);
        }
        try {
          games["skyline"] = await env.SKY_LOBBY.get(env.SKY_LOBBY.idFromName("lobby")).stats();
        } catch (e) {
          console.error("skyline stats failed", e);
        }
        try {
          games["life-lanes"] = await env.LL_LOBBY.get(env.LL_LOBBY.idFromName("lobby")).stats();
        } catch (e) {
          console.error("life-lanes stats failed", e);
        }
        try {
          games["three-tiers"] = await env.TIERS_LOBBY.get(env.TIERS_LOBBY.idFromName("lobby")).stats();
        } catch (e) {
          console.error("three-tiers stats failed", e);
        }
        return json({ games }, 200, cors);
      }

      if (path === `${SUS}/quickplay` && req.method === "POST") {
        const body = await readBody(req);
        if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
        let n = QUICKPLAY_PLAYERS;
        if (body.numPlayers !== undefined) {
          if (!isPlayerCount(body.numPlayers)) return json({ error: "bad_num_players" }, 400, cors);
          n = body.numPlayers;
        }
        const lobby = env.SUS_LOBBY.get(env.SUS_LOBBY.idFromName("lobby"));
        const code = await lobby.quickplay((body.playerId as string | undefined) ?? null, body.fresh === true, n);
        return json({ code }, 200, cors);
      }

      if (path === `${SUS}/lobby` && req.method === "GET") {
        return json(await env.SUS_LOBBY.get(env.SUS_LOBBY.idFromName("lobby")).stats(), 200, cors);
      }

      if (path === `${SUS}/rooms` && req.method === "POST") {
        const body = await readBody(req);
        if (body.playerId !== undefined && !validPlayerId(body.playerId)) return json({ error: "bad_player_id" }, 400, cors);
        const n = body.numPlayers === undefined ? QUICKPLAY_PLAYERS : body.numPlayers;
        if (!isPlayerCount(n)) return json({ error: "bad_num_players" }, 400, cors);
        if (body.botLevel !== undefined && !isBotLevel(body.botLevel)) return json({ error: "bad_bot_level" }, 400, cors);
        const playerId = (body.playerId as string | undefined) ?? null;
        for (let i = 0; i < 8; i++) {
          const code = generateCode();
          const room = env.SUS_ROOM.get(env.SUS_ROOM.idFromName(code));
          const ok = await room.init({ code, isPublic: body.isPublic === true, numPlayers: n, hostId: playerId, reservePlayerId: playerId, startNow: false, botLevel: body.botLevel as never });
          if (ok) return json({ code }, 200, cors);
        }
        return json({ error: "no_code" }, 503, cors);
      }

      const rm = path.match(/^\/api\/some-up-ship\/rooms\/([^/]+)(\/ws)?$/);
      if (rm && req.method === "GET") {
        const code = decodeURIComponent(rm[1]).toUpperCase();
        if (!CODE_RE.test(code)) return json({ error: "not_found" }, 404, cors);
        const stub = env.SUS_ROOM.get(env.SUS_ROOM.idFromName(code));
        if (rm[2]) {
          if (req.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "upgrade_required" }, 426, cors);
          const origin = req.headers.get("Origin");
          if (origin && !originAllowed(env, origin)) return json({ error: "origin_not_allowed" }, 403, cors);
          return stub.fetch(req);
        }
        const info = await stub.info();
        if (!info) return json({ error: "not_found" }, 404, cors);
        return json(info, 200, cors);
      }

      if (path.startsWith(ART + "/")) {
        const r = await artRoutes(req, env, path, cors);
        if (r) return r;
      }

      if (path.startsWith(SKY + "/")) {
        const r = await skylineRoutes(req, env, path, cors);
        if (r) return r;
      }

      if (path.startsWith(LL + "/")) {
        const r = await lifeLanesRoutes(req, env, path, cors);
        if (r) return r;
      }

      if (path.startsWith(TT + "/")) {
        const r = await threeTiersRoutes(req, env, path, cors);
        if (r) return r;
      }

      return json({ error: "not_found" }, 404, cors);
    } catch (e) {
      console.error("request failed", e);
      return json({ error: "internal" }, 500, cors);
    }
  },
} satisfies ExportedHandler<Env>;
