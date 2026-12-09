import { chooseBotAction, type Action, type BotLevel, type PlayerView } from "@bgo/life-lanes-engine";
import { serveBot } from "../../../shared/botWorker";

serveBot<PlayerView, Action | null, BotLevel>((view, level) => chooseBotAction(view, level, Math.random));
