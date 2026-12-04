import { CARDS, DARE_NAMES, type DareKind } from "@bgo/some-up-ship-engine";
import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { LiveDare } from "../../game/controller";
import { money } from "../fmt";
import { Anthem } from "./Anthem";
import { ArmWrestle } from "./ArmWrestle";
import { Bluff } from "./Bluff";
import { Chain } from "./Chain";
import type { DareProps } from "./common";
import { Knuckles } from "./Knuckles";
import { PushUp } from "./PushUp";
import { Rps } from "./Rps";
import { Staring } from "./Staring";
import { ThumbWar } from "./ThumbWar";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const GAMES: Record<DareKind, ComponentType<DareProps<any>>> = {
  armWrestle: ArmWrestle, thumbWar: ThumbWar, knuckles: Knuckles, staringContest: Staring, bluffPoker: Bluff,
  alphabetChain: Chain, rps: Rps, pushUp: PushUp, oneFootAnthem: Anthem,
};

export const HOW: Record<DareKind, string> = {
  armWrestle: "Grab the grip pad and scrub back and forth as fast as you can to push the hands over. Pace yourself: stamina drains while you pull.",
  thumbWar: "Drag to slide your thumb. When the thumbs line up, tap to pin. Hold the pin 1.5 s to win; if you're pinned, mash to wiggle free.",
  knuckles: "Attacker: strike, or feint to fool them. Defender: pull away only from a real strike. Five hits wins.",
  staringContest: "Press and hold the button during the countdown, then freeze. Moving the pointer, letting go or pressing a key is a blink.",
  bluffPoker: "Bid how many of one digit are on all the banknotes together, or call the last bid a bluff.",
  alphabetChain: "Recite the chain word by word from memory, then add the next letter's word. One slip and you're out.",
  rps: "Throw rock, paper or scissors. First to two rounds.",
  pushUp: "Tap as fast as you can: 25 push-ups in 10 seconds cancels the fine.",
  oneFootAnthem: "Keep the dot near the centre of the balance bar until the anthem ends. Drag toward the side you want it to go.",
};

/** Hook: re-render on every dare tick and on a slow clock (for intro countdowns). */
export function useDareTicks(sub: (fn: () => void) => () => void) {
  const [, setN] = useState(0);
  useEffect(() => sub(() => setN((x) => x + 1)), [sub]);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 250); return () => clearInterval(t); }, []);
}

export interface DarePanelProps {
  live: LiveDare;
  /** My seat (null = spectator). */
  mySeat: number | null;
  /** Names / colours by seat. */
  names: string[];
  colors: string[];
  send: (input: unknown) => void;
  subscribe: (fn: () => void) => () => void;
  onClose?: () => void;
  practice?: boolean;
}

/** Full-screen mini-game: intro, live play (or spectating), and the result. */
export function DarePanel({ live, mySeat, names, colors, send, subscribe, onClose, practice }: DarePanelProps) {
  useDareTicks(subscribe);
  const d = live.dare;
  const me = mySeat === null ? -1 : d.participants.indexOf(mySeat);
  const pNames = d.participants.map((s) => (s === mySeat ? "You" : names[s] ?? `Player ${s + 1}`));
  const pColors = d.participants.map((s) => colors[s] ?? "#e8c15a");
  const intro = live.tick === 0 && Date.now() < live.startsAt;
  const Game = GAMES[d.kind];
  const end = live.end;
  const won = end && me >= 0 && end.winners.includes(mySeat!);
  let result = "";
  if (end) {
    if (d.mode === "penance") result = end.winners.length ? `${pNames[0]} ${me === 0 ? "pull" : "pulls"} it off!` : `${pNames[0]} ${me === 0 ? "don't" : "doesn't"} make it.`;
    else if (end.winners.length === 0 || end.winners.length === d.participants.length) result = "It's a draw: no money changes hands.";
    else result = `${end.winners.map((w) => (w === mySeat ? "You" : names[w])).join(" & ")} ${end.winners.length === 1 && end.winners[0] !== mySeat ? "wins" : "win"}!`;
  }
  return (
    <div class={`sus-dare k-${d.kind}${end ? " ended" : ""}`} role="dialog" aria-modal="true" aria-label={DARE_NAMES[d.kind]} data-testid="dare" data-kind={d.kind}>
      <header class="dz-head">
        <div>
          <h2>{DARE_NAMES[d.kind]}</h2>
          <p class="dz-sub">{practice ? "Practice" : CARDS[d.card]?.title}{d.mode === "duel" ? ` · ${pNames.join(" vs ")}${d.stake ? ` · loser pays ${money(d.stake)}` : ""}` : d.failPenalty === "pay" ? ` · fail = pay ${money(d.stake)}` : " · fail = skip a turn"}</p>
        </div>
        {live.skip && !end && <button class="btn small ghost" onClick={live.skip}>Skip</button>}
        {onClose && <button class="btn small ghost" onClick={onClose}>Close</button>}
      </header>
      {intro ? (
        <div class="dz-intro">
          <p class="dz-how">{HOW[d.kind]}</p>
          <p class="dz-role">{me >= 0 ? "You're in! Get ready…" : "You're watching this one."}</p>
          <div class="dz-count big">{Math.max(1, Math.ceil((live.startsAt - Date.now()) / 1000))}</div>
        </div>
      ) : live.view ? (
        <div class="dz-body"><Game live={live} view={live.view} me={me} names={pNames} colors={pColors} send={send} over={!!end} /></div>
      ) : <p class="muted center dz-wait">{me >= 0 ? "Connecting to the dare…" : `${pNames.join(" and ")} are going at it…`}</p>}
      {end && <div class={`dz-result${won ? " won" : me >= 0 ? " lost" : ""}`} role="status" data-testid="dare-result">{result}</div>}
    </div>
  );
}
