import type { BotLevel, RoomInfo } from "@bgo/skyline-engine";
import { api } from "../../shared/net";
import { getPlayerId } from "../../shared/playerId";

const P = "/api/skyline";
export const quickPlay = (numPlayers?: number) => api<{ code: string }>(`${P}/quickplay`, { playerId: getPlayerId(), numPlayers });
export const quickStartNew = (numPlayers?: number) => api<{ code: string }>(`${P}/quickplay`, { playerId: getPlayerId(), fresh: true, numPlayers });
export const getLobbyStats = () => api<{ joinable: number; playersOnline: number }>(`${P}/lobby`);
export const createRoom = (isPublic: boolean, numPlayers: number, botLevel: BotLevel, rounds: number) =>
  api<{ code: string }>(`${P}/rooms`, { playerId: getPlayerId(), isPublic, numPlayers, botLevel, rounds });
export const getRoom = (code: string) => api<RoomInfo>(`${P}/rooms/${encodeURIComponent(code)}`);
