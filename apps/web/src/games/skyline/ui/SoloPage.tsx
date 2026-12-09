import type { Action, BotLevel, GameState } from "@bgo/skyline-engine";
import { useEffect, useRef } from "preact/hooks";
import { go } from "../../../shared/nav";
import { SoloGame } from "../game/solo";
import { HOME } from "../routes";
import { Table } from "./Table";

export function SoloPage({ n, levels, rounds }: { n: number; levels: BotLevel[]; rounds: number }) {
  const ref = useRef<SoloGame | null>(null);
  if (!ref.current) ref.current = new SoloGame(n, levels, rounds);
  const g = ref.current;
  useEffect(() => {
    const w = window as unknown as { __sk?: Record<string, unknown> };
    const prev = w.__sk ?? {};
    w.__sk = {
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
