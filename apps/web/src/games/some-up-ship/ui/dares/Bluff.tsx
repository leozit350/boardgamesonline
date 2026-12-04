import { minigames } from "@bgo/some-up-ship-engine";
import { useEffect, useState } from "preact/hooks";
import { TimerBar, type DareProps } from "./common";

const { BLUFF, bidBeats } = minigames;

type BluffView = minigames.BluffView;
const DIGITS_BY_RANK = [2, 3, 4, 5, 6, 7, 8, 9, 0, 1];

function Note({ serial, name, color, hl }: { serial: string | null; name: string; color: string; hl: number | null }) {
  return (
    <div class="bl-note" style={{ "--pc": color }}>
      <span class="bl-owner">{name}</span>
      <span class="bl-serial" aria-label={serial ? `Serial ${serial.split("").join(" ")}` : "Serial hidden"}>
        {serial ? serial.split("").map((d, i) => <b key={i} class={hl !== null && Number(d) === hl ? "hl" : ""}>{d}</b>) : <i>• • • • • • • •</i>}
      </span>
    </div>
  );
}

/** Bluff poker on banknote serials: raise the bid or call the bluff. */
export function Bluff({ view: s, me, names, colors, send, over }: DareProps<BluffView>) {
  const myTurn = me >= 0 && s.turn === me && !over;
  const minCount = s.bid ? s.bid.count : 1;
  const [count, setCount] = useState(minCount);
  useEffect(() => setCount((c) => Math.max(c, minCount)), [minCount]);
  const maxCount = BLUFF.digits * s.players;
  const hl = s.revealed && s.bid ? s.bid.digit : null;
  return (
    <div class="dz-bluff">
      <div class="bl-notes">
        {Array.from({ length: s.players }, (_, p) => <Note key={p} serial={s.serials[p]} name={p === me ? "Your note" : names[p]} color={colors[p]} hl={hl} />)}
      </div>
      <div class="bl-bid" aria-live="polite">
        {s.bid ? <>Bid: <b>at least {s.bid.count} × “{s.bid.digit}”</b> on all notes, by {s.bid.by === me ? "you" : names[s.bid.by]}</> : "No bid yet"}
        {s.revealed && s.actualCount !== null && <div class="bl-reveal">There {s.actualCount === 1 ? "is" : "are"} <b>{s.actualCount}</b> × “{s.bid!.digit}”: the bid was {s.actualCount >= s.bid!.count ? "true" : "a bluff"}!</div>}
      </div>
      {!s.revealed && <p class="bl-turn">{myTurn ? "Your turn" : `${names[s.turn]}'s turn`}{s.challengers.length > 0 && ` · called by ${s.challengers.map((c) => (c === me ? "you" : names[c])).join(", ")}`}</p>}
      {!s.revealed && <TimerBar start={s.turnStart} len={BLUFF.turnTicks} tick={s.tick} label="Turn time" />}
      {myTurn && (
        <div class="bl-controls">
          <div class="bl-count">
            <button class="btn small" aria-label="Fewer" disabled={count <= minCount} onClick={() => setCount(count - 1)}>−</button>
            <b data-testid="bluff-count">{count}</b> ×
            <button class="btn small" aria-label="More" disabled={count >= maxCount} onClick={() => setCount(count + 1)}>+</button>
          </div>
          <div class="bl-digits" role="group" aria-label="Bid digit (ranked low to high)">
            {DIGITS_BY_RANK.map((d) => <button key={d} class="btn small" data-testid={`bluff-digit-${d}`} disabled={!bidBeats(count, d, s.bid)} onClick={() => send({ t: "bid", count, digit: d })}>{d}</button>)}
          </div>
          {s.bid && s.bid.by !== me && <button class="btn danger big" data-testid="bluff-call" onClick={() => send({ t: "challenge" })}>Call the bluff</button>}
        </div>
      )}
      <p class="hint center">Each note has 8 random digits; you see only yours. Bid how many of one digit are on all notes together. A higher bid has more of them, or the same count of a higher digit (2 lowest … 9, 0, then 1 highest).</p>
      {s.history.length > 0 && <ol class="bl-hist">{s.history.slice(-6).map((h, i) => <li key={i}>{h.t === "bid" ? `${h.bid.by === me ? "You" : names[h.bid.by]}: ${h.bid.count} × ${h.bid.digit}` : `${h.by === me ? "You" : names[h.by]}: called`}</li>)}</ol>}
    </div>
  );
}
