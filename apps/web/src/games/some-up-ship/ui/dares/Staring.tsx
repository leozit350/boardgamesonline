import { minigames } from "@bgo/some-up-ship-engine";
import { useEffect, useRef } from "preact/hooks";
import { Countdown, TimerBar, type DareProps } from "./common";

const { STARE } = minigames;

type StareState = minigames.StareState;
const MOVE_PX = 12;

function Eyes({ open, wide, color, label }: { open: boolean; wide: boolean; color: string; label: string }) {
  return (
    <svg viewBox="0 0 200 110" class={`dz-eyes${open ? "" : " shut"}${wide ? " wide" : ""}`} role="img" aria-label={`${label}: ${open ? "eyes open" : "blinked"}`}>
      <rect x="4" y="4" width="192" height="102" rx="40" fill={color} opacity=".22" />
      {[60, 140].map((cx) => (
        <g key={cx}>
          {open ? <>
            <ellipse cx={cx} cy="55" rx="32" ry={wide ? 26 : 20} class="eye-white" />
            <circle cx={cx} cy="55" r="12" fill={color} /><circle cx={cx} cy="55" r="6" class="eye-pupil" /><circle cx={cx + 4} cy="51" r="2.5" fill="#fff" />
          </> : <path d={`M${cx - 30} 58 q30 18 60 0`} class="eye-lid" />}
          <path d={`M${cx - 30} ${open ? 22 : 36} q30 -12 60 0`} class="eye-brow" />
        </g>
      ))}
    </svg>
  );
}

const DISTRACT_TEXT: Record<string, string> = { fly: "bzzzz", sneeze: "ACHOO!", phone: "RING RING", confetti: "SURPRISE!", pigeon: "coo coo", alarm: "BEEP BEEP" };

/** Staring contest: press and hold during the countdown, then don't move a muscle. */
export function Staring({ view: s, me, names, colors, send, over }: DareProps<StareState>) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const holdingRef = useRef(false);
  const blinkedRef = useRef(false);
  const st = useRef(s); st.current = s;
  const playing = me >= 0 && !over;
  const go = s.tick >= STARE.countdownTicks;
  if (me >= 0) blinkedRef.current = s.blinked[me];

  useEffect(() => {
    if (me < 0) return;
    const live = () => !st.current.over && !blinkedRef.current;
    const blink = () => { if (live() && st.current.tick >= STARE.countdownTicks) send({ t: "moved" }); };
    const hold = () => { if (live() && !holdingRef.current) { holdingRef.current = true; send({ t: "hold" }); } };
    const release = () => {
      if (!holdingRef.current) return;
      holdingRef.current = false;
      start.current = null;
      if (live()) send({ t: "release" });
    };
    const pm = (e: PointerEvent) => {
      if (!start.current) { if (st.current.tick >= STARE.countdownTicks && Math.abs(e.movementX) + Math.abs(e.movementY) > 2) blink(); return; }
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_PX) blink();
    };
    const kd = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) { if (holdingRef.current && st.current.tick >= STARE.countdownTicks) return; hold(); } return; }
      blink();
    };
    const ku = (e: KeyboardEvent) => { if (e.key === " " || e.key === "Enter") release(); };
    const pu = () => release();
    const wheel = () => blink();
    const vis = () => { if (document.visibilityState !== "visible") { blink(); release(); } };
    const blur = () => { blink(); release(); };
    window.addEventListener("pointermove", pm);
    window.addEventListener("pointerup", pu);
    window.addEventListener("pointercancel", pu);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("wheel", wheel, { passive: true });
    window.addEventListener("blur", blur);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pointermove", pm);
      window.removeEventListener("pointerup", pu);
      window.removeEventListener("pointercancel", pu);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("wheel", wheel);
      window.removeEventListener("blur", blur);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [me]);

  const down = (e: PointerEvent) => {
    if (!playing) return;
    e.preventDefault();
    start.current = { x: e.clientX, y: e.clientY };
    if (!holdingRef.current) { holdingRef.current = true; send({ t: "hold" }); }
  };

  const active = s.distractions.filter((d) => s.tick >= d.tick && s.tick < d.tick + 40);
  const other = me === 1 ? 0 : 1;
  const self = me === 1 ? 1 : 0;
  return (
    <div class="dz-stare">
      <div class="stare-faces">
        <div class="stare-face"><Eyes open={!s.blinked[other]} wide={s.holding[other]} color={colors[other]} label={names[other]} /><span>{names[other]}{s.holding[other] && !go ? " · ready" : ""}</span></div>
        <div class="stare-face"><Eyes open={!s.blinked[self]} wide={s.holding[self]} color={colors[self]} label={names[self]} /><span>{me >= 0 ? "You" : names[self]}{s.holding[self] && !go ? " · ready" : ""}</span></div>
      </div>
      {active.map((d) => <div key={d.tick} class={`stare-distract k-${d.kind}`} style={{ left: `${10 + ((d.tick * 37) % 70)}%` }} aria-hidden="true">{DISTRACT_TEXT[d.kind]}</div>)}
      {me >= 0 && (
        <button type="button" class={`dz-hold${s.holding[me] ? " held" : ""}${s.blinked[me] ? " blinked" : ""}`} onPointerDown={down} data-testid="stare-hold"
          aria-label="Press and hold to keep your eyes open" style={{ touchAction: "none" }}>
          {s.blinked[me] ? "You blinked!" : !go ? (s.holding[me] ? "Holding… now freeze" : "Press and HOLD here") : s.holding[me] ? "Don't move. Don't blink." : "Too late!"}
        </button>
      )}
      {me < 0 && <p class="hint center">Watching. The first to blink loses.</p>}
      {go && <TimerBar start={STARE.countdownTicks} len={STARE.playTicks} tick={s.tick} label="Contest time left" />}
      <Countdown tick={s.tick} ticks={STARE.countdownTicks} go="STARE!" />
    </div>
  );
}
