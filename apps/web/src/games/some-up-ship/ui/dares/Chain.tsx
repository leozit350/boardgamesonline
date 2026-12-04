import { minigames } from "@bgo/some-up-ship-engine";
import { TimerBar, type DareProps } from "./common";

const { CHAIN } = minigames;

type ChainView = minigames.ChainView;

/** Alphabet chain: recite the hidden chain word by word, then add the next letter's word. */
export function Chain({ view: s, me, names, colors, send, over }: DareProps<ChainView>) {
  const myTurn = me >= 0 && s.turn === me && !over && s.alive[me];
  const letter = s.stage === "recall" ? s.letters[s.pos] : String.fromCharCode(65 + s.chain.length);
  return (
    <div class="dz-chain">
      <div class="ch-players">
        {Array.from({ length: s.players }, (_, p) => (
          <span key={p} class={`ch-p${s.alive[p] ? "" : " out"}${s.turn === p && !over ? " turn" : ""}`} style={{ "--pc": colors[p] }}>{p === me ? "You" : names[p]} <small>{s.score[p]}</small></span>
        ))}
      </div>
      <div class="ch-tiles" aria-label="The chain so far">
        {s.letters.map((l, i) => (
          <span key={i} class={`ch-tile${s.stage === "recall" && i === s.pos && !over ? " now" : ""}${i < s.pos && s.stage === "recall" ? " done" : ""}`}>
            <b>{l}</b><small>{s.chain[i] ?? "?"}</small>
          </span>
        ))}
        {!over && s.stage === "add" && <span class="ch-tile now add"><b>{letter}</b><small>new</small></span>}
      </div>
      {!over && (
        <>
          <p class="ch-prompt">{myTurn ? (s.stage === "recall" ? `Recall word ${s.pos + 1} — the “${letter}” word:` : `Add a word for “${letter}”:`) : `${names[s.turn]} is ${s.stage === "recall" ? `recalling “${letter}”` : `adding a “${letter}” word`}…`}</p>
          <div class="ch-opts">
            {s.options.map((w) => <button key={w} class={`btn${myTurn ? " primary" : ""}`} data-testid="chain-opt" disabled={!myTurn} onClick={() => send({ t: "pick", word: w })}>{w}</button>)}
          </div>
          <TimerBar start={s.stepStart} len={CHAIN.pickTicks} tick={s.tick} label="Pick time" />
        </>
      )}
      {s.out.length > 0 && <ul class="ch-out">{s.out.map((o, i) => <li key={i}>{o.player === me ? "You" : names[o.player]} slipped{o.expected ? ` (it was “${o.expected}”)` : " (out of time)"}.</li>)}</ul>}
      <p class="hint center">Memorise each new word: it is shown only briefly. One wrong pick and you're out.</p>
    </div>
  );
}
