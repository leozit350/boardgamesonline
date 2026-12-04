import { TICK_MS } from "@bgo/some-up-ship-engine";
import { useEffect, useRef } from "preact/hooks";
import type { LiveDare } from "../../game/controller";

/** Props every mini-game component receives. */
export interface DareProps<V> {
  live: LiveDare;
  view: V;
  /** My participant index, or -1 when watching. */
  me: number;
  /** Display names and colours by participant index. */
  names: string[];
  colors: string[];
  send: (input: unknown) => void;
  over: boolean;
}

/** A shrinking bar for a time limit measured in ticks. */
export function TimerBar({ start, len, tick, label }: { start: number; len: number; tick: number; label?: string }) {
  const left = Math.max(0, Math.min(1, 1 - (tick - start) / len));
  const secs = Math.ceil((left * len * TICK_MS) / 1000);
  return (
    <div class={`dz-timer${left < 0.25 ? " low" : ""}`} role="timer" aria-label={label ?? "Time left"}>
      <span style={{ width: `${left * 100}%` }} /><b>{secs}s</b>
    </div>
  );
}

/** "3, 2, 1, GO" from an in-game countdown measured in ticks. */
export function Countdown({ tick, ticks, go = "GO!" }: { tick: number; ticks: number; go?: string }) {
  if (tick >= ticks + 16) return null;
  const left = Math.ceil(((ticks - tick) * TICK_MS) / 1000);
  return <div class={`dz-count${tick >= ticks ? " go" : ""}`} aria-live="assertive">{tick >= ticks ? go : left}</div>;
}

/** Window key listener while mounted. */
export function useKeys(down: (e: KeyboardEvent) => void, up?: (e: KeyboardEvent) => void) {
  const d = useRef(down), u = useRef(up);
  d.current = down; u.current = up;
  useEffect(() => {
    const kd = (e: KeyboardEvent) => d.current(e);
    const ku = (e: KeyboardEvent) => u.current?.(e);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => { window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); };
  }, []);
}

/** Calls fn every `ms` while mounted. */
export function useEvery(ms: number, fn: () => void) {
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => { const t = setInterval(() => f.current(), ms); return () => clearInterval(t); }, [ms]);
}

export const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
