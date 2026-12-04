import { minigames } from "@bgo/some-up-ship-engine";
import { TimerBar, useKeys, type DareProps } from "./common";

const { HANDS, RPS } = minigames;

type RpsView = minigames.RpsView;
type Hand = minigames.Hand;
const LABEL: Record<Hand, string> = { rock: "Rock", paper: "Paper", scissors: "Scissors" };

export function HandIcon({ hand, color }: { hand: Hand | null; color: string }) {
  return (
    <svg viewBox="0 0 80 80" class="rps-hand" role="img" aria-label={hand ? LABEL[hand] : "Hidden"}>
      {hand === "rock" && <><circle cx="40" cy="42" r="26" fill={color} /><path d="M22 34 h36 M22 44 h36" class="rps-line" /></>}
      {hand === "paper" && <><rect x="16" y="10" width="48" height="60" rx="8" fill={color} /><path d="M26 24 h28 M26 36 h28 M26 48 h20" class="rps-line" /></>}
      {hand === "scissors" && <><circle cx="24" cy="58" r="11" fill="none" stroke={color} stroke-width="7" /><circle cx="56" cy="58" r="11" fill="none" stroke={color} stroke-width="7" /><path d="M30 50 L58 10 M50 50 L22 10" stroke={color} stroke-width="7" stroke-linecap="round" /></>}
      {hand === null && <text x="40" y="52" text-anchor="middle" font-size="36" class="rps-q">?</text>}
    </svg>
  );
}

/** Rock-paper-scissors, first to two. */
export function Rps({ view: s, me, names, colors, send, over }: DareProps<RpsView>) {
  const m = me === 1 ? 1 : 0, o = 1 - m;
  const paused = s.tick < s.pauseUntil;
  const last = s.history[s.history.length - 1];
  const canThrow = me >= 0 && !over && !paused && !s.thrown[me];
  useKeys((e) => { if (!canThrow) return; const k = { r: "rock", p: "paper", s: "scissors", "1": "rock", "2": "paper", "3": "scissors" }[e.key]; if (k) send({ t: "throw", hand: k }); });
  const showLast = (paused || over) && last;
  const lastOf = (p: number) => (last ? (p === 0 ? last.a : last.b) : null);
  return (
    <div class="dz-rps">
      <div class="rps-score"><span style={{ color: colors[m] }}>{me >= 0 ? "You" : names[m]} {s.wins[m]}</span><span class="muted">first to {RPS.firstTo} · round {Math.min(s.round + (paused ? 0 : 1), RPS.maxRounds)}</span><span style={{ color: colors[o] }}>{s.wins[o]} {names[o]}</span></div>
      <div class="rps-table">
        <div class="rps-side"><HandIcon hand={showLast ? lastOf(m) : s.throws[m] ?? null} color={colors[m]} /><small>{showLast ? "" : s.thrown[m] ? "thrown" : "thinking…"}</small></div>
        <div class="rps-vs">{showLast ? (last!.winner === null ? "Tie!" : `${last!.winner === me ? "You win" : names[last!.winner]} the round`) : "vs"}</div>
        <div class="rps-side"><HandIcon hand={showLast ? lastOf(o) : null} color={colors[o]} /><small>{showLast ? "" : s.thrown[o] ? "thrown" : "thinking…"}</small></div>
      </div>
      {me >= 0 && (
        <div class="rps-btns">
          {HANDS.map((h) => <button key={h} class={`btn big${s.throws[me] === h ? " primary" : ""}`} data-testid={`rps-${h}`} disabled={!canThrow} onClick={() => send({ t: "throw", hand: h })}><HandIcon hand={h} color="#e8c15a" />{LABEL[h]}</button>)}
        </div>
      )}
      {!paused && !over && <TimerBar start={s.roundStart} len={RPS.roundTicks} tick={s.tick} label="Throw time" />}
    </div>
  );
}
