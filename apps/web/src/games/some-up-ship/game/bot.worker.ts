import { chooseBotAction, type Action, type BotLevel, type PlayerView } from "@bgo/some-up-ship-engine";
import { serveBot } from "../../../shared/botWorker";

serveBot<PlayerView, Action, BotLevel>((view, level) => chooseBotAction(view, level, Math.random));
