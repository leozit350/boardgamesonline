import type { SusLobby } from "./some-up-ship/lobby";
import type { SusRoom } from "./some-up-ship/room";

export interface Env {
  SUS_ROOM: DurableObjectNamespace<SusRoom>;
  SUS_LOBBY: DurableObjectNamespace<SusLobby>;
  /** Comma-separated CORS origins ("*" allowed). Production values are passed at deploy time. */
  ALLOWED_ORIGINS?: string;
  /** Optional test overrides (milliseconds, as strings). */
  TAKEOVER_MS?: string;
  AUTOSTART_MS?: string;
  AFK_MS?: string;
  /** "1" enables test-only WebSocket messages (local smoke tests). Never set in production. */
  TEST_HOOKS?: string;
}
