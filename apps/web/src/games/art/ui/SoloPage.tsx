import type { Action, BotLevel, GameState } from "@bgo/art-engine";
import { useEffect, useRef } from "preact/hooks";
import { go } from "../../../shared/nav";
import { SoloGame } from "../game/solo";
import { HOME } from "../routes";
import { Table } from "./Table";

export function SoloPage({ n, levels }: { n: number; levels: BotLevel[] }) {
  const ref = useRef<SoloGame | null>(null);
  if (!ref.current) ref.current = new SoloGame(n, levels);
  const g = ref.current;
  useEffect(() => {
    const w = window as unknown as { __art?: Record<string, unknown> };
    const prev = w.__art ?? {};
    w.__art = {
      animScale: prev.animScale ?? 1,
      ctrl: g,
      get state() { return g.state; },
      get view() { return g.view; },
      act: (a: Action) => g.send(a),
      load: (s: GameState) => g.load(s),
      autopilot: (on: boolean) => g.setAutopilot(on),
      debug: g.debug,
    };
    return () => g.dispose();
  }, [g]);
  return <Table ctrl={g} onLeave={() => go(HOME)} />;
}
