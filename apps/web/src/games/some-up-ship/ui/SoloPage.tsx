import type { Action, BotLevel } from "@bgo/some-up-ship-engine";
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
    const w = window as unknown as { __sus?: Record<string, unknown> };
    const prev = w.__sus ?? {};
    w.__sus = {
      animScale: prev.animScale ?? 1,
      ctrl: g,
      get state() { return g.state; },
      get view() { return g.view; },
      get dare() { return g.dare; },
      act: (a: Action) => g.send(a),
      dareInput: (i: unknown) => g.dareInput(i),
      load: (s: typeof g.state) => g.load(s),
      autopilot: (on: boolean) => g.setAutopilot(on),
      debug: g.debug,
    };
    return () => g.dispose();
  }, [g]);
  return <Table ctrl={g} onLeave={() => go(HOME)} />;
}
