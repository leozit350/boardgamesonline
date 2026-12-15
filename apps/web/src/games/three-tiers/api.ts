import type { BotLevel, RoomInfo, Variant } from "@bgo/three-tiers-engine";
import { api } from "../../shared/net";
import { getPlayerId } from "../../shared/playerId";

const P = "/api/three-tiers";
export const quickPlay = (numPlayers?: number) => api<{ code: string }>(`${P}/quickplay`, { playerId: getPlayerId(), numPlayers });
export const quickStartNew = (numPlayers?: number) => api<{ code: string }>(`${P}/quickplay`, { playerId: getPlayerId(), fresh: true, numPlayers });
export const getLobbyStats = () => api<{ joinable: number; playersOnline: number }>(`${P}/lobby`);
export const createRoom = (isPublic: boolean, numPlayers: number, botLevel: BotLevel, variant: Variant, rounds: number) =>
  api<{ code: string }>(`${P}/rooms`, { playerId: getPlayerId(), isPublic, numPlayers, botLevel, variant, rounds });
export const getRoom = (code: string) => api<RoomInfo>(`${P}/rooms/${encodeURIComponent(code)}`);
