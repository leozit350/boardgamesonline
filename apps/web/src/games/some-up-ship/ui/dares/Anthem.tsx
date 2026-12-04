import { TICK_MS, minigames } from "@bgo/some-up-ship-engine";
import { useEffect, useRef, useState } from "preact/hooks";
import { lsGet, lsSet } from "../../../../shared/storage";
import { Countdown, TimerBar, useEvery, useKeys, type DareProps } from "./common";

const { ANTHEM } = minigames;

type AnthemState = minigames.AnthemState;

// An original, deliberately pompous little march (MIDI note, beats). Not based on any existing anthem.
const TUNE: [number, number][] = [
  [67, 1], [72, 1.5], [71, .5], [72, 1], [76, 1], [74, 1.5], [72, .5], [74, 2],
  [76, 1], [79, 1.5], [77, .5], [76, 1], [74, 1], [72, 1], [71, 1], [72, 2],
  [69, 1], [71, 1], [72, 1], [74, 1], [76, 1.5], [74, .5], [72, 2], [67, 1], [72, 3],
];
const BEAT_S = 0.42;

/** Plays the tune with simple WebAudio tones; returns a stop function. */
function playTune(offsetS: number): () => void {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return () => {};
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0.12;
  master.connect(ctx.destination);
  let t = ctx.currentTime + 0.05 - offsetS;
  for (const [note, beats] of TUNE) {
    const dur = beats * BEAT_S;
    if (t + dur > ctx.currentTime) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = 440 * 2 ** ((note - 69) / 12);
      const st = Math.max(ctx.currentTime, t);
      g.gain.setValueAtTime(0, st);
      g.gain.linearRampToValueAtTime(1, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + dur * 0.95);
      o.connect(g); g.connect(master);
      o.start(st); o.stop(st + dur);
    }
    t += dur;
  }
  return () => { ctx.close().catch(() => {}); };
}

const SOUND_KEY = "bgo.sus.sound";
export function useSound(): [boolean, (b: boolean) => void] {
  const [on, setOn] = useState(lsGet(SOUND_KEY) === "on");
  return [on, (b) => { lsSet(SOUND_KEY, b ? "on" : "off"); setOn(b); }];
}

/** One-Foot Anthem: keep your balance on one foot while the anthem plays. */
export function Anthem({ view: s, me, colors, send, over }: DareProps<AnthemState>) {
  const pad = useRef<HTMLDivElement>(null);
  const lean = useRef(0);
  const sent = useRef(0);
  const dragging = useRef(false);
  const [sound, setSound] = useSound();
  const go = s.tick >= ANTHEM.countdownTicks;
  const can = me >= 0 && !over;
  const goRef = useRef(go); goRef.current = go;
  const tickRef = useRef(s.tick); tickRef.current = s.tick;

  useEffect(() => {
    if (!sound || over || !go) return;
    return playTune(((tickRef.current - ANTHEM.countdownTicks) * TICK_MS) / 1000);
  }, [sound, over, go]);

  useEvery(50, () => {
    if (!can || Math.abs(lean.current - sent.current) < 0.03) return;
    sent.current = lean.current;
    send({ t: "lean", x: lean.current });
  });
  // Pull the tilt toward the pointer: pointer left of centre = lean +1 (pushes the tilt toward -1, i.e. left).
  const fromPointer = (e: PointerEvent) => {
    const r = pad.current!.getBoundingClientRect();
    const off = ((e.clientX - r.left) / r.width) * 2 - 1;
    lean.current = Math.max(-1, Math.min(1, -off * 1.3));
  };
  useKeys((e) => {
    if (!can) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); lean.current = 1; }
    else if (e.key === "ArrowRight") { e.preventDefault(); lean.current = -1; }
  }, (e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") lean.current = 0; });

  const w = Math.max(-1.1, Math.min(1.1, s.w));
  return (
    <div class="dz-anthem">
      <button class="btn small ghost an-sound" aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? "Sound on" : "Sound off"}</button>
      <svg viewBox="0 0 200 170" class={`an-fig${over && s.winners?.length === 0 ? " fell" : ""}`} role="img" aria-label="Singer on one foot">
        <rect x="40" y="160" width="120" height="6" rx="3" class="an-floor" />
        <g style={{ transform: `rotate(${w * 38}deg)`, transformOrigin: "100px 160px" }}>
          <line x1="100" y1="160" x2="100" y2="100" class="an-limb" stroke={colors[0]} />
          <path d="M100 118 L78 108 L84 96" class="an-limb" stroke={colors[0]} fill="none" />
          <line x1="100" y1="100" x2="100" y2="58" class="an-body" stroke={colors[0]} />
          <path d="M100 70 L74 84 M100 70 L128 50" class="an-limb" stroke={colors[0]} />
          <circle cx="100" cy="42" r="15" fill={colors[0]} />
          <ellipse cx="104" cy="47" rx="5" ry={go && !over && s.tick % 8 < 4 ? 4 : 1.5} class="an-mouth" />
        </g>
        {go && !over && <text x="150" y="40" class="an-note" font-size="18">♪</text>}
      </svg>
      <div class="an-bar" aria-label="Balance"><span class="an-safe" /><span class="an-dot" style={{ left: `${50 + w * 50}%` }} /></div>
      {me >= 0 ? (
        <div ref={pad} class="an-pad" data-testid="anthem-pad" style={{ touchAction: "none" }}
          onPointerDown={(e) => { if (!can) return; dragging.current = true; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); fromPointer(e); }}
          onPointerMove={(e) => { if (can && (dragging.current || e.pointerType === "mouse")) fromPointer(e); }}
          onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; lean.current = 0; }}
          onPointerLeave={(e) => { if (e.pointerType === "mouse") lean.current = 0; }}>
          <span>◀ pull the dot back to the centre ▶</span>
        </div>
      ) : <p class="hint center">Watching the anthem.</p>}
      {go && <TimerBar start={ANTHEM.countdownTicks} len={ANTHEM.playTicks} tick={s.tick} label="Anthem time left" />}
      <Countdown tick={s.tick} ticks={ANTHEM.countdownTicks} go="SING!" />
    </div>
  );
}
