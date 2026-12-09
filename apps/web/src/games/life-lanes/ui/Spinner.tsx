import { useEffect, useRef, useState } from "preact/hooks";

export interface SpinState { faces: readonly number[]; value: number; key: number; label: string }

const PALETTE = ["#f0a632", "#4c7bd9", "#3aa974", "#e0628b", "#8e6bd6", "#f07a4a", "#2fb1c2", "#c9a227", "#6c8b3c", "#d4588a"];

/**
 * An animated spinning wheel. Each new `spin.key` spins it to land `spin.value` under the pointer.
 * `durationMs` = the spin time (the table waits for it).
 */
export function Spinner({ spin, durationMs, size = 150 }: { spin: SpinState | null; durationMs: number; size?: number }) {
  const faces = spin?.faces ?? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  // Small wheels repeat their faces so they still look like wheels.
  const segs = faces.length < 6 ? [...faces, ...faces] : faces.slice();
  const seg = 360 / segs.length;
  const [angle, setAngle] = useState(0);
  const [moving, setMoving] = useState(false);
  const last = useRef<number | null>(null);
  useEffect(() => {
    if (!spin || last.current === spin.key) return;
    last.current = spin.key;
    const idxs = segs.map((f, i) => (f === spin.value ? i : -1)).filter((i) => i >= 0);
    const i = idxs[Math.floor(Math.random() * idxs.length)] ?? 0;
    const jitter = (Math.random() - 0.5) * seg * 0.6;
    setAngle((prev) => {
      const want = (((-i * seg + jitter - prev) % 360) + 360) % 360;
      return prev + (durationMs > 0 ? 360 * 3 : 0) + want;
    });
    setMoving(true);
    const t = setTimeout(() => setMoving(false), durationMs);
    return () => clearTimeout(t);
  }, [spin?.key]);
  const r = 46;
  const arc = (i: number) => {
    const a0 = ((i - 0.5) * seg - 90) * (Math.PI / 180), a1 = ((i + 0.5) * seg - 90) * (Math.PI / 180);
    return `M50 50 L${50 + r * Math.cos(a0)} ${50 + r * Math.sin(a0)} A${r} ${r} 0 0 1 ${50 + r * Math.cos(a1)} ${50 + r * Math.sin(a1)} Z`;
  };
  return (
    <div class={`ll-spinner${moving ? " moving" : ""}`} style={{ width: `${size}px` }} data-testid="spinner">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="49" fill="#2c2838" />
        <g class="ll-wheel" style={{ transform: `rotate(${angle}deg)`, transitionDuration: `${durationMs}ms` }}>
          {segs.map((f, i) => (
            <g key={i}>
              <path d={arc(i)} fill={PALETTE[(f + (faces.length < 6 ? 2 : 0)) % PALETTE.length]} stroke="#2c2838" stroke-width="0.8" />
              <text x="50" y="15" transform={`rotate(${i * seg} 50 50)`} class="ll-wheel-num">{f}</text>
            </g>
          ))}
        </g>
        <circle cx="50" cy="50" r="9" fill="#fffdf8" stroke="#2c2838" stroke-width="2" />
        <path d="M50 1 L44 -1 L50 12 L56 -1 Z" fill="#fffdf8" stroke="#2c2838" stroke-width="1.5" transform="translate(0 2)" />
      </svg>
      <div class="ll-spin-label" aria-live="polite">{spin ? (moving ? spin.label : <><b>{spin.value}</b> <span>{spin.label}</span></>) : "Spin to move"}</div>
    </div>
  );
}
