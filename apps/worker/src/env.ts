import type { SusLobby } from "./some-up-ship/lobby";
import type { SusRoom } from "./some-up-ship/room";
import type { ArtLobby } from "./art/lobby";
import type { ArtRoom } from "./art/room";
import type { SkylineLobby } from "./skyline/lobby";
import type { SkylineRoom } from "./skyline/room";
import type { LifeLobby } from "./life-lanes/lobby";
import type { LifeRoom } from "./life-lanes/room";
import type { TiersLobby } from "./three-tiers/lobby";
import type { TiersRoom } from "./three-tiers/room";

export interface Env {
  SUS_ROOM: DurableObjectNamespace<SusRoom>;
  SUS_LOBBY: DurableObjectNamespace<SusLobby>;
  ART_ROOM: DurableObjectNamespace<ArtRoom>;
  ART_LOBBY: DurableObjectNamespace<ArtLobby>;
  SKY_ROOM: DurableObjectNamespace<SkylineRoom>;
  SKY_LOBBY: DurableObjectNamespace<SkylineLobby>;
  LL_ROOM: DurableObjectNamespace<LifeRoom>;
  LL_LOBBY: DurableObjectNamespace<LifeLobby>;
  TIERS_ROOM: DurableObjectNamespace<TiersRoom>;
  TIERS_LOBBY: DurableObjectNamespace<TiersLobby>;
  /** Comma-separated CORS origins ("*" allowed). Production values are passed at deploy time. */
  ALLOWED_ORIGINS?: string;
  /** Optional test overrides (milliseconds, as strings). */
  TAKEOVER_MS?: string;
  AUTOSTART_MS?: string;
  AFK_MS?: string;
  /** "1" enables test-only WebSocket messages (local smoke tests). Never set in production. */
  TEST_HOOKS?: string;
}
