// Deep import keeps the engine out of the hub chunk (meta.ts has no dependencies).
import { GAME_META } from "@bgo/some-up-ship-engine/src/meta";
import { GAME_META as ART_META } from "@bgo/art-engine/src/meta";
import { GAME_META as SKY_META } from "@bgo/skyline-engine/src/meta";
import { GAME_META as TT_META } from "@bgo/three-tiers-engine/src/meta";
import { GAME_META as LL_META } from "@bgo/life-lanes-engine/src/meta";
import type { GameEntry } from "../hub/types";
import { Thumb as ArtThumb } from "./art/Thumb";
import { Thumb as SkylineThumb } from "./skyline/Thumb";
import { Thumb as ThreeTiersThumb } from "./three-tiers/Thumb";
import { Thumb as LifeLanesThumb } from "./life-lanes/Thumb";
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
  {
    id: ART_META.id,
    name: ART_META.name,
    tagline: ART_META.tagline,
    players: `${ART_META.minPlayers}–${ART_META.maxPlayers} players`,
    route: `#/${ART_META.id}`,
    Thumb: ArtThumb,
    statsKey: ART_META.id,
    load: () => import("./art"),
  },
  {
    id: SKY_META.id,
    name: SKY_META.name,
    tagline: SKY_META.tagline,
    players: `${SKY_META.minPlayers}–${SKY_META.maxPlayers} players`,
    route: `#/${SKY_META.id}`,
    Thumb: SkylineThumb,
    statsKey: SKY_META.id,
    load: () => import("./skyline"),
  },
  {
    id: LL_META.id,
    name: LL_META.name,
    tagline: LL_META.tagline,
    players: `${LL_META.minPlayers}–${LL_META.maxPlayers} players`,
    route: `#/${LL_META.id}`,
    Thumb: LifeLanesThumb,
    statsKey: LL_META.id,
    load: () => import("./life-lanes"),
  },
  {
    id: TT_META.id,
    name: TT_META.name,
    tagline: TT_META.tagline,
    players: `${TT_META.minPlayers}–${TT_META.maxPlayers} players`,
    route: `#/${TT_META.id}`,
    Thumb: ThreeTiersThumb,
    statsKey: TT_META.id,
    load: () => import("./three-tiers"),
  },
];

export function findGame(id: string | undefined): GameEntry | undefined {
  return id ? GAMES.find((g) => g.id === id) : undefined;
}
