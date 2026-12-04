// Deep import keeps the engine out of the hub chunk (meta.ts has no dependencies).
import { GAME_META } from "@bgo/some-up-ship-engine/src/meta";
import type { GameEntry } from "../hub/types";
import { Thumb as SomeUpShipThumb } from "./some-up-ship/Thumb";

/** All games shown in the hub, in display order. A new game = its folder under games/ + one entry here. */
export const GAMES: GameEntry[] = [
  {
    id: GAME_META.id,
    name: GAME_META.name,
    tagline: GAME_META.tagline,
    players: `${GAME_META.minPlayers}–${GAME_META.maxPlayers} players`,
    route: `#/${GAME_META.id}`,
    Thumb: SomeUpShipThumb,
    statsKey: GAME_META.id,
    load: () => import("./some-up-ship"),
  },
];

export function findGame(id: string | undefined): GameEntry | undefined {
  return id ? GAMES.find((g) => g.id === id) : undefined;
}
