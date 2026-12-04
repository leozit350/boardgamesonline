import { useEffect, useState } from "preact/hooks";
import type { ComponentType } from "preact";
import { findGame } from "./games/registry";
import { Hub } from "./hub/Hub";
import type { GameEntry, GameProps } from "./hub/types";

const SITE = "Board Games Online";

function useHash(): string {
  const [h, setH] = useState(() => location.hash || "#/");
  useEffect(() => {
    const f = () => setH(location.hash || "#/");
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return h;
}

/** Loads a game's chunk on demand and renders it. */
function GameHost({ game, path, query }: { game: GameEntry } & GameProps) {
  const [Comp, setComp] = useState<ComponentType<GameProps> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let dead = false;
    setComp(null); setFailed(false);
    game.load().then((m) => { if (!dead) setComp(() => m.default); }, () => { if (!dead) setFailed(true); });
    return () => { dead = true; };
  }, [game]);
  if (Comp) return <Comp path={path} query={query} />;
  return (
    <main class="screen center">
      <p class="muted">{failed ? "Could not load the game. Check your connection and reload." : "Loading…"}</p>
      <a class="btn ghost" href="#/">All games</a>
    </main>
  );
}

export function App() {
  const hash = useHash();
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  const parts = path.split("/").filter(Boolean);
  const game = findGame(parts[0]);
  useEffect(() => { document.title = game ? `${game.name} — ${SITE}` : SITE; }, [game]);
  useEffect(() => { window.scrollTo(0, 0); }, [parts[0], parts[1]]);
  if (game) return <GameHost game={game} path={parts.slice(1)} query={new URLSearchParams(query)} />;
  return <Hub />;
}
