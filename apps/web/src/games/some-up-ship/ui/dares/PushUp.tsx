import { minigames } from "@bgo/some-up-ship-engine";
import { Countdown, TimerBar, useKeys, type DareProps } from "./common";

const { PUSHUP } = minigames;

type PushUpState = minigames.PushUpState;

function Figure({ down, color }: { down: boolean; color: string }) {
  // a side-on figure: hands on the floor, body a plank that dips on every other tap
  const sy = down ? 96 : 70, hy = down ? 90 : 62;
  return (
    <svg viewBox="0 0 240 130" class="pu-fig" role="img" aria-label={down ? "Down" : "Up"}>
      <rect x="0" y="118" width="240" height="8" rx="4" class="pu-floor" />
      <line x1="200" y1="116" x2={160} y2={sy + 6} class="pu-limb" stroke={color} />
      <line x1={60} y1={hy + 8} x2="60" y2="116" class="pu-limb" stroke={color} />
      <line x1={60} y1={hy + 6} x2={160} y2={sy} class="pu-body" stroke={color} />
      <circle cx={40} cy={hy} r="14" fill={color} />
      <line x1={75} y1={hy + 10} x2={down ? 56 : 62} y2="116" class="pu-limb" stroke={color} />
    </svg>
  );
}

/** Push-Up Penance: mash to do 25 push-ups in 10 seconds. */
export function PushUp({ view: s, me, colors, send, over }: DareProps<PushUpState>) {
  const go = s.tick >= PUSHUP.countdownTicks;
  const can = me >= 0 && !over && go;
  const done = Math.floor(s.taps / PUSHUP.tapsPerPushUp);
  useKeys((e) => { if (can && (e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); send({ t: "tap" }); } });
  return (
    <div class="dz-pushup">
      <Figure down={s.taps % 2 === 1} color={colors[0]} />
      <div class="pu-meter" role="meter" aria-valuemin={0} aria-valuemax={PUSHUP.pushUps} aria-valuenow={done} aria-label="Push-ups">
        <span style={{ width: `${Math.min(100, (done / PUSHUP.pushUps) * 100)}%` }} /><b>{done} / {PUSHUP.pushUps}</b>
      </div>
      {me >= 0 ? <button class="dz-tap" data-testid="pushup-tap" disabled={!can} style={{ touchAction: "manipulation" }} onPointerDown={(e) => { e.preventDefault(); if (can) send({ t: "tap" }); }}>{go ? "TAP! TAP! TAP!" : "Get down…"}</button>
        : <p class="hint center">Watching the penance.</p>}
      {go && <TimerBar start={PUSHUP.countdownTicks} len={PUSHUP.playTicks} tick={s.tick} />}
      <Countdown tick={s.tick} ticks={PUSHUP.countdownTicks} go="PUSH!" />
    </div>
  );
}
