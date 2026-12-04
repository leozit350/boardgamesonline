import { DARE_NAMES, type DareKind } from "@bgo/some-up-ship-engine";
import "./style.css";
import { Home } from "./ui/Home";
import { isLevel, parseLevels } from "./ui/levels";
import { PracticePage } from "./ui/PracticePage";
import { RoomPage } from "./ui/RoomPage";
import { SoloPage } from "./ui/SoloPage";

/** Game entry point loaded lazily by the router. `path` = segments after `#/some-up-ship`. */
export default function SomeUpShip({ path, query }: { path: string[]; query: URLSearchParams }) {
  if (path[0] === "room" && path[1]) return <RoomPage key={path[1].toUpperCase()} code={path[1].toUpperCase()} />;
  if (path[0] === "solo") {
    const nq = Number(query.get("n"));
    const n = nq >= 2 && nq <= 4 ? Math.floor(nq) : 4;
    return <SoloPage key={query.toString()} n={n} levels={parseLevels(query, n - 1)} />;
  }
  if (path[0] === "practice") {
    const k = query.get("kind") ?? "";
    const kind = (k in DARE_NAMES ? k : "armWrestle") as DareKind;
    const l = query.get("level");
    return <PracticePage key={query.toString()} kind={kind} level={isLevel(l) ? l : "normal"} />;
  }
  return <Home />;
}
