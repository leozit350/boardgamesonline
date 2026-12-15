import { DEFAULT_ROUNDS, MAX_PLAYERS, MIN_PLAYERS, isRoundOption, isVariant, type Variant } from "@bgo/three-tiers-engine";
import "./style.css";
import { Home } from "./ui/Home";
import { parseLevels } from "./ui/levels";
import { RoomPage } from "./ui/RoomPage";
import { SoloPage } from "./ui/SoloPage";

/** Game entry point loaded lazily by the router. `path` = segments after `#/three-tiers`. */
export default function ThreeTiers({ path, query }: { path: string[]; query: URLSearchParams }) {
  if (path[0] === "room" && path[1]) return <RoomPage key={path[1].toUpperCase()} code={path[1].toUpperCase()} />;
  if (path[0] === "solo") {
    const nq = Number(query.get("n"));
    const n = nq >= MIN_PLAYERS && nq <= MAX_PLAYERS ? Math.floor(nq) : 4;
    const rq = Number(query.get("rounds"));
    const rounds = query.has("rounds") && isRoundOption(rq) ? rq : DEFAULT_ROUNDS;
    const vq = query.get("variant");
    const variant: Variant = isVariant(vq) ? vq : n >= 4 ? "deluxe" : "standard";
    return <SoloPage key={query.toString()} n={n} variant={variant} rounds={rounds} levels={parseLevels(query, n - 1)} />;
  }
  return <Home />;
}
