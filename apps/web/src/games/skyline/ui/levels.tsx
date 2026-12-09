import type { BotLevel } from "@bgo/skyline-engine";
import { lsGet, lsSet } from "../../../shared/storage";

export const LEVELS: { v: BotLevel; t: string }[] = [{ v: "easy", t: "Easy" }, { v: "normal", t: "Normal" }, { v: "hard", t: "Hard" }];
export const isLevel = (x: unknown): x is BotLevel => x === "easy" || x === "normal" || x === "hard";

/** `levels=a,b,c` (one per bot) wins when valid; otherwise `level=` applies to every bot. */
export function parseLevels(q: URLSearchParams, bots: number): BotLevel[] {
  const all = isLevel(q.get("level")) ? (q.get("level") as BotLevel) : "normal";
  const list = (q.get("levels") ?? "").split(",");
  if (list.length >= bots && list.slice(0, bots).every(isLevel)) return list.slice(0, bots) as BotLevel[];
  return Array(bots).fill(all);
}

const KEY = "bgo.skyline.soloLevels";
export function loadLevels(): BotLevel[] {
  try { const r = JSON.parse(lsGet(KEY) ?? "null"); if (Array.isArray(r) && r.length === 5 && r.every(isLevel)) return r; } catch { /* */ }
  return ["normal", "normal", "normal", "normal", "normal"];
}
export function saveLevels(l: BotLevel[]) { lsSet(KEY, JSON.stringify(l)); }

export function LevelSelect({ value, onChange, label }: { value: BotLevel; onChange: (l: BotLevel) => void; label: string }) {
  return (
    <select aria-label={label} value={value} class="lvl-select" onChange={(e) => onChange((e.target as HTMLSelectElement).value as BotLevel)}>
      {LEVELS.map((l) => <option key={l.v} value={l.v}>{l.t}</option>)}
    </select>
  );
}
