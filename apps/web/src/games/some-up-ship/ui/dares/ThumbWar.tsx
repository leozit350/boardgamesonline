import { minigames } from "@bgo/some-up-ship-engine";
import { useRef } from "preact/hooks";
import { Countdown, TimerBar, useEvery, useKeys, type DareProps } from "./common";

const { THUMB } = minigames;

type ThumbState = minigames.ThumbState;

function Thumb({ x, color, up, pinned, pinning, label }: { x: number; color: string; up: boolean; pinned: boolean; pinning: boolean; label: string }) {
  const y = up ? (pinning ? 78 : 40) : pinning ? 72 : 110;
  return (
    <g class={`tw-thumb${pinned ? " pinned" : ""}`} style={{ transform: `translate(${40 + x * 320}px, ${y}px)` }} aria-label={label}>
      <rect x="-22" y={up ? -40 : 0} width="44" height="70" rx="22" fill={color} class="tw-skin" />
      <rect x="-13" y={up ? 12 : 6} width="26" height="20" rx="9" class="tw-nail" />
    </g>
  );
}

/** Thumb war: slide your thumb, time the pin when the thumbs line up, wiggle out of a pin. */
export function ThumbWar({ view: s, me, names, colors, send, over }: DareProps<ThumbState>) {
  const arena = useRef<HTMLDivElement>(null);
  const want = useRef<number | null>(null);
  const sentX = useRef(-1);
  const downAt = useRef<{ t: number; x: number; y: number } | null>(null);
  const playing = me >= 0 && !over;
  const o = me === 1 ? 0 : 1, m = me === 1 ? 1 : 0;
  const close = Math.abs(s.x[0] - s.x[1]) <= THUMB.pinRange;
    const action = () => {
    if (!playing) return;
    if (s.pin && s.pin.by !== me) send({ t: "wiggle" });
    else if (!s.pin) send({ t: "pin" });
  };
  useEvery(50, () => {
    if (!playing || want.current === null || Math.abs(want.current - sentX.current) < 0.01) return;
    sentX.current = want.current;
    send({ t: "move", x: want.current });
  });
  useKeys((e) => {
    if (!playing) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      want.current = Math.max(0, Math.min(1, (want.current ?? s.target[me]) + (e.key === "ArrowLeft" ? -0.08 : 0.08)));
    } else if (e.key === " " || e.key === "Enter") { e.preventDefault(); action(); }
  });
  const posX = (e: PointerEvent) => { const r = arena.current!.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left - r.width * 0.1) / (r.width * 0.8))); };
  return (
    <div class="dz-thumb">
      <div ref={arena} class="tw-arena" data-testid="thumb-arena" style={{ touchAction: "none" }}
        onPointerDown={(e) => { if (!playing) return; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); downAt.current = { t: Date.now(), x: e.clientX, y: e.clientY }; want.current = posX(e); }}
        onPointerMove={(e) => { if (playing && (downAt.current || e.pointerType === "mouse")) want.current = posX(e); }}
        onPointerUp={(e) => { const d = downAt.current; downAt.current = null; if (d && Date.now() - d.t < 250 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) action(); }}>
        <svg viewBox="0 0 400 190" class="tw-svg">
          <rect x="20" y="88" width="360" height="14" rx="7" class="tw-track" />
          <rect x={40 + Math.min(s.x[0], s.x[1]) * 320 - 4} y="84" width={Math.abs(s.x[0] - s.x[1]) * 320 + 8} height="22" rx="11" class={`tw-gap${close ? " close" : ""}`} />
          {(s.pin?.by === o ? [m, o] : [o, m]).map((q) => (
            <Thumb key={q} x={s.x[q]} color={colors[q]} up={q === o} pinned={!!s.pin && s.pin.by !== q} pinning={s.pin?.by === q} label={names[q]} />
          ))}
        </svg>
      </div>
      <div class="tw-status">
        {s.pin ? (
          <>
            <b>{s.pin.by === me ? "You pinned them! Hold on…" : s.pin.by === m || me < 0 ? `${names[s.pin.by]} has a pin!` : "You're pinned! Wiggle!"}</b>
            <span class="tw-bars"><span>Pin <i><u style={{ width: `${(s.pin.ticks / THUMB.pinHoldTicks) * 100}%` }} /></i></span><span>Escape <i><u style={{ width: `${(s.pin.escape / THUMB.escapeWiggles) * 100}%` }} /></i></span></span>
          </>
        ) : me >= 0 ? <span>{s.cooldown[me] > 0 ? "Missed! Recovering…" : close ? "In range: PIN NOW!" : "Slide toward their thumb"}</span> : <span>Thumbs at the ready</span>}
      </div>
      {me >= 0 && <button type="button" class={`btn big ${s.pin && s.pin.by !== me ? "danger" : "primary"} tw-btn`} data-testid="thumb-pin" disabled={over || (!s.pin && s.cooldown[me] > 0)} onPointerDown={(e) => { e.preventDefault(); action(); }}>{s.pin && s.pin.by !== me ? "WIGGLE!" : "PIN!"}</button>}
      <p class="hint center">{me >= 0 ? "Drag across the arena to slide your thumb (or ← →). Tap or press space to pin when they line up." : "Watching. A pin held for 1.5 s wins."}</p>
      {s.tick >= THUMB.countdownTicks && <TimerBar start={THUMB.countdownTicks} len={THUMB.playTicks} tick={s.tick} />}
      <Countdown tick={s.tick} ticks={THUMB.countdownTicks} go="WAR!" />
    </div>
  );
}
