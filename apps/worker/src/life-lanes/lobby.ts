// LifeLobby: singleton registry of Life Lanes rooms (idFromName("lobby")).
// Rooms report a LobbySummary on every change; quick play and the hub's stats read it without
// calling any room. Quick play only joins public rooms with a free bot seat AND at least one
// connected human; rooms whose humans have all left are left alone (they clean themselves up).

import type { BotLevel } from "@bgo/life-lanes-engine";
import { DurableObject } from "cloudflare:workers";
import type { Env } from "../env";
import { generateCode } from "../util";

export interface LobbySummary {
  code: string;
  status: "lobby" | "playing" | "finished";
  numPlayers: number;
  humanCount: number;
  botSeats: number;
  openSeats: number;
  /** Seated humans with an open socket. */
  online: number;
  updatedAt: number;
  /** Private rooms count towards playersOnline but are never joinable. */
  isPublic: boolean;
}

export const QUICKPLAY_PLAYERS = 4;
/** Quick-play games are shorter than the default so a drop-in game finishes in reasonable time. */
export const QUICKPLAY_YEARS = 8;
const STALE_MS = 15 * 60 * 1000;

function isJoinable(r: LobbySummary): boolean {
  return r.isPublic && (r.status === "lobby" || r.status === "playing") && r.openSeats > 0 && r.online > 0;
}

export class LifeLobby extends DurableObject<Env> {
  private rooms: Record<string, LobbySummary> = {};

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.rooms = (await ctx.storage.get<Record<string, LobbySummary>>("rooms")) ?? {};
    });
  }

  private async save() {
    await this.ctx.storage.put("rooms", this.rooms);
  }

  async update(s: LobbySummary): Promise<void> {
    this.rooms[s.code] = s;
    await this.save();
  }

  async remove(code: string): Promise<void> {
    if (this.rooms[code]) {
      delete this.rooms[code];
      await this.save();
    }
  }

  /** Cheap stats for the hub and the home page. */
  async stats(): Promise<{ joinable: number; playersOnline: number }> {
    const now = Date.now();
    let joinable = 0, playersOnline = 0;
    for (const r of Object.values(this.rooms)) {
      if (now - r.updatedAt > STALE_MS) continue;
      playersOnline += r.online;
      if (isJoinable(r)) joinable++;
    }
    return { joinable, playersOnline };
  }

  /** Find a joinable public room and reserve a bot seat for the player, or create a fresh one. */
  async quickplay(playerId: string | null, fresh: boolean, numPlayers: number): Promise<string> {
    if (fresh || !playerId) return this.createRoom(playerId, numPlayers);
    const now = Date.now();
    let dirty = false;
    for (const [c, r] of Object.entries(this.rooms)) {
      if (now - r.updatedAt > STALE_MS) { delete this.rooms[c]; dirty = true; }
    }
    if (dirty) await this.save();

    const candidates = Object.values(this.rooms)
      .filter(isJoinable)
      .sort((a, b) => b.online - a.online || b.updatedAt - a.updatedAt);
    for (const c of candidates) {
      const stub = this.env.LL_ROOM.get(this.env.LL_ROOM.idFromName(c.code));
      let ok = false;
      try { ok = await stub.reserve(playerId); } catch { ok = false; }
      if (ok) return c.code;
      delete this.rooms[c.code];
      await this.save();
    }
    return this.createRoom(playerId, QUICKPLAY_PLAYERS);
  }

  /** A brand-new public room, filled with bots and started right away. */
  private async createRoom(playerId: string | null, numPlayers: number): Promise<string> {
    for (let i = 0; i < 8; i++) {
      const code = generateCode();
      const stub = this.env.LL_ROOM.get(this.env.LL_ROOM.idFromName(code));
      const ok = await stub.init({ code, isPublic: true, numPlayers, hostId: null, reservePlayerId: playerId, startNow: true, botLevel: "normal" as BotLevel, years: QUICKPLAY_YEARS });
      if (ok) return code;
    }
    throw new Error("could not allocate room code");
  }
}
