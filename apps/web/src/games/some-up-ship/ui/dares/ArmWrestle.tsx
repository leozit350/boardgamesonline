import { minigames } from "@bgo/some-up-ship-engine";
import { useRef, useState } from "preact/hooks";
import { Countdown, useEvery, useKeys, type DareProps } from "./common";

const { ARM } = minigames;

type ArmState = minigames.ArmState;
/** Pull units per full pad width scrubbed (the engine caps pull at 30 per 50 ms tick). */
const PULL_PER_WIDTH = 160;

/** Arm wrestle: scrub back and forth on the grip pad to push the clasped hands to the other side. */
export function ArmWrestle({ view: s, me, names, colors, send, over }: DareProps<ArmState>) {
  const playing = me >= 0 && !over;
  const pad = useRef<HTMLDivElement>(null);
  const acc = useRef(0);
  const last = useRef<{ x: number; y: number; id: number } | null>(null);
  const [knob, setKnob] = useState(0.5);
  const [power, setPower] = useState(0);
  const lastKey = useRef("");
  const bottom = me === 1 ? 1 : 0; // the side drawn on the left is "you" (or participant 0 for spectators)
  const top = 1 - bottom;
  const mine = bottom === 0 ? s.angle : -s.angle; // > 0: the left arm is winning
  const theta = (mine / 100) * 78 * (Math.PI / 180);
  const px = 200 + 78 * Math.sin(theta), py = 205 - 78 * Math.cos(theta);
  const started = s.tick >= ARM.countdownTicks;

  useEvery(50, () => {
    const w = pad.current?.clientWidth || 300;
    const amount = (acc.current / w) * PULL_PER_WIDTH;
    acc.current = 0;
    setPower((p) => p * 0.6 + Math.min(1, amount / ARM.pullCapPerTick) * 0.4);
    if (playing && started && amount > 0.2) send({ t: "pull", amount: Math.min(120, amount) });
  });
  useKeys((e) => {
    if (!playing || (e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.key === lastKey.current) return;
    e.preventDefault();
    lastKey.current = e.key;
    acc.current += (pad.current?.clientWidth || 300) * 0.16;
    setKnob(e.key === "ArrowLeft" ? 0.2 : 0.8);
  });

  const move = (e: PointerEvent) => {
    if (!playing || !last.current || last.current.id !== e.pointerId) return;
    const r = pad.current!.getBoundingClientRect();
    acc.current += Math.abs(e.clientX - last.current.x) + Math.abs(e.clientY - last.current.y) * 0.5;
    last.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    setKnob(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  const down = (e: PointerEvent) => {
    if (!playing) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    last.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    move(e);
  };
  const up = () => { last.current = null; };

  return (
    <div class="dz-arm">
      <div class="dz-vs"><span style={{ color: colors[bottom] }}>{names[bottom]}</span><span class="muted">vs</span><span style={{ color: colors[top] }}>{names[top]}</span></div>
      <svg viewBox="0 95 400 155" class="dz-arm-svg" aria-label={`Arm wrestle: ${mine > 0 ? names[bottom] : names[top]} ahead`}>
        <rect x="10" y="205" width="380" height="40" rx="8" class="arm-table" />
        <rect x="18" y="196" width="60" height="12" rx="4" class={`arm-pad${mine <= -70 ? " hot" : ""}`} fill={colors[bottom]} />
        <rect x="322" y="196" width="60" height="12" rx="4" class={`arm-pad${mine >= 70 ? " hot" : ""}`} fill={colors[top]} />
        <line x1="110" y1="205" x2={px} y2={py} class="arm-fore" stroke={colors[bottom]} />
        <line x1="290" y1="205" x2={px} y2={py} class="arm-fore" stroke={colors[top]} />
        <circle cx="110" cy="205" r="14" class="arm-elbow" fill={colors[bottom]} />
        <circle cx="290" cy="205" r="14" class="arm-elbow" fill={colors[top]} />
        <g transform={`translate(${px} ${py}) rotate(${(theta * 180) / Math.PI})`}>
          <rect x="-20" y="-24" width="40" height="44" rx="16" class="arm-fist" />
          <path d="M-14 -10 h28 M-14 0 h28 M-14 10 h28" class="arm-knuckles" />
        </g>
        <line x1="200" y1="110" x2="200" y2="200" class="arm-mid" />
      </svg>
      <div class="dz-stam">
        {[bottom, top].map((p) => <div key={p} class="stam"><span>{p === me ? "Your" : `${names[p]}'s`} stamina</span><span class="stam-bar"><span style={{ width: `${s.stamina[p]}%`, background: colors[p] }} /></span></div>)}
      </div>
      {me >= 0 ? (
        <div ref={pad} class={`dz-grip${last.current ? " active" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="arm-pad"
          role="slider" aria-label="Grip: drag back and forth to pull" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(power * 100)} tabIndex={0}>
          <span class="grip-knob" style={{ left: `${knob * 100}%` }} />
          <span class="grip-label">{started ? "Scrub ← → as fast as you can!" : "Get a grip…"}</span>
          <span class="grip-power" style={{ width: `${power * 100}%` }} />
        </div>
      ) : <p class="hint center">Watching. Pins at either pad win.</p>}
      <Countdown tick={s.tick} ticks={ARM.countdownTicks} go="PULL!" />
    </div>
  );
}
