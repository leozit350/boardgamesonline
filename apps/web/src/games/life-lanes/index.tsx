import { DEFAULT_YEARS, MAX_PLAYERS, MAX_YEARS, MIN_PLAYERS, MIN_YEARS } from "@bgo/life-lanes-engine";
import "./style.css";
import { Home } from "./ui/Home";
import { parseLevels } from "./ui/levels";
import { RoomPage } from "./ui/RoomPage";
import { SoloPage } from "./ui/SoloPage";

/** Game entry point loaded lazily by the router. `path` = segments after `#/life-lanes`. */
export default function LifeLanes({ path, query }: { path: string[]; query: URLSearchParams }) {
  if (path[0] === "room" && path[1]) return <RoomPage key={path[1].toUpperCase()} code={path[1].toUpperCase()} />;
  if (path[0] === "solo") {
    const nq = Number(query.get("n"));
    const n = nq >= MIN_PLAYERS && nq <= MAX_PLAYERS ? Math.floor(nq) : 4;
    const yq = Number(query.get("years"));
    const years = yq >= MIN_YEARS && yq <= MAX_YEARS ? Math.floor(yq) : DEFAULT_YEARS;
    return <SoloPage key={query.toString()} n={n} levels={parseLevels(query, n - 1)} years={years} />;
  }
  return <Home />;
}
