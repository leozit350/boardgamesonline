import { minigames } from "@bgo/some-up-ship-engine";
import { Countdown, TimerBar, useKeys, type DareProps } from "./common";

const { KNUCKLES } = minigames;

type KnucklesView = minigames.KnucklesView;
const OUTCOME: Record<string, string> = { hit: "SMACK!", miss: "Dodged!", flinch: "Flinched! Free hit", feint: "Just a feint…", pass: "Too slow: attack passes" };

function Fist({ color, side, windup, label }: { color: string; side: "l" | "r"; windup: boolean; label: string }) {
  return (
    <svg viewBox="0 0 120 120" class={`kn-fist ${side}${windup ? " windup" : ""}`} role="img" aria-label={label}>
      <g transform={side === "r" ? "translate(120 0) scale(-1 1)" : undefined}>
        <rect x="8" y="44" width="50" height="34" rx="10" fill={color} opacity=".8" />
        <rect x="50" y="30" width="58" height="62" rx="18" fill={color} />
        <path d="M100 40 v44 M88 36 v52 M76 34 v56" class="kn-knuckle" />
      </g>
    </svg>
  );
}

/** Knuckles: attacker strikes or feints; defender dodges real strikes only. */
export function Knuckles({ view: s, me, names, colors, send, over }: DareProps<KnucklesView>) {
  const playing = me >= 0 && !over && s.tick >= KNUCKLES.countdownTicks;
  const attacking = me === s.attacker;
  const m = me === 1 ? 1 : 0, o = 1 - m;
  const act = (t: "strike" | "feint" | "dodge") => { if (playing) send({ t }); };
  useKeys((e) => {
    if (!playing) return;
    if (attacking && (e.key === "s" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); act("strike"); }
    else if (attacking && e.key === "f") act("feint");
    else if (!attacking && (e.key === " " || e.key === "Enter" || e.key === "d")) { e.preventDefault(); act("dodge"); }
  });
  const recent = s.last && s.tick - s.last.tick < 24 ? s.last : null;
  return (
    <div class="dz-knuckles">
      <div class="kn-score">
        <span style={{ color: colors[m] }}>{me >= 0 ? "You" : names[m]}: {s.hits[m]}</span>
        <span class="muted">first to {KNUCKLES.hitsToWin} hits</span>
        <span style={{ color: colors[o] }}>{names[o]}: {s.hits[o]}</span>
      </div>
      <div class={`kn-ring${recent ? ` o-${recent.outcome}` : ""}`} data-testid="knuckles-ring" style={{ touchAction: "none" }}
        onPointerDown={(e) => { if (!attacking) { e.preventDefault(); act("dodge"); } }}>
        <Fist color={colors[m]} side="l" windup={!!s.windup && s.attacker === m} label={`${names[m]}${s.attacker === m ? " (attacking)" : ""}`} />
        <div class="kn-mid">{recent ? <b>{OUTCOME[recent.outcome]}</b> : <span>{s.attacker === m ? (me >= 0 ? "Your attack" : `${names[m]} attacks`) : `${names[o]} attacks`}</span>}</div>
        <Fist color={colors[o]} side="r" windup={!!s.windup && s.attacker === o} label={`${names[o]}${s.attacker === o ? " (attacking)" : ""}`} />
      </div>
      {me >= 0 && (attacking ? (
        <div class="btn-row">
          <button class="btn primary big" data-testid="kn-strike" disabled={!playing || !!s.windup} onPointerDown={(e) => { e.preventDefault(); act("strike"); }}>Strike</button>
          <button class="btn big" data-testid="kn-feint" disabled={!playing || !!s.windup} onPointerDown={(e) => { e.preventDefault(); act("feint"); }}>Feint</button>
        </div>
      ) : (
        <button class="btn danger big kn-dodge" data-testid="kn-dodge" disabled={!playing} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); act("dodge"); }}>DODGE!</button>
      ))}
      <p class="hint center">{me < 0 ? "Watching." : attacking ? "Strike for real, or feint to make them flinch. Strike within 3 s or the attack passes." : "Pull away (tap the ring or space) only when a real strike comes. Flinching gives them a free hit."}</p>
      {s.tick >= KNUCKLES.countdownTicks && !s.windup && <TimerBar start={s.turnStart} len={KNUCKLES.attackWindowTicks} tick={s.tick} label="Attack window" />}
      <Countdown tick={s.tick} ticks={KNUCKLES.countdownTicks} go="FIGHT!" />
    </div>
  );
}
