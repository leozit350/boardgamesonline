import { CAREERS, type PlayerView, type SeatInfo } from "@bgo/life-lanes-engine";
import { SEAT_COLORS, assetName, careerName, money, pts, short } from "./fmt";

export interface Floater { id: number; seat: number; text: string; good: boolean; life?: boolean }

/** The Life Pad: the electronic tracker of one player's money, LIFE points, career and family. */
export function Pad({ v, seat, seats, me, onSeat, floaters }: {
  v: PlayerView; seat: number; seats: SeatInfo[]; me: number | null; onSeat: (s: number) => void; floaters: Floater[];
}) {
  const p = v.players[seat];
  const c = CAREERS[p.career];
  const name = seats[seat]?.name ?? `Player ${seat + 1}`;
  const assets = [...p.houses.map((h) => ({ id: h.id, value: h.value })), ...p.cars.map((x) => ({ id: x.id, value: x.value }))];
  return (
    <section class="ll-pad" aria-label="Life Pad" data-testid="pad" style={{ "--pc": SEAT_COLORS[seat] }}>
      <div class="ll-pad-top">
        <span class="ll-pad-brand">LIFE PAD</span>
        <div class="ll-pad-tabs" role="tablist" aria-label="Show player">
          {v.players.map((q) => (
            <button key={q.seat} role="tab" aria-selected={q.seat === seat} class={q.seat === seat ? "on" : ""} style={{ "--pc": SEAT_COLORS[q.seat] }} onClick={() => onSeat(q.seat)} title={seats[q.seat]?.name}>
              <span class="dot" />{q.seat === me ? "You" : (seats[q.seat]?.name ?? "").replace(/^Bot /, "").slice(0, 8)}
            </button>
          ))}
        </div>
      </div>
      <div class="ll-screen">
        <div class="ll-screen-name"><span class="dot" />{name}{seat === me && <small> (you)</small>}</div>
        <div class="ll-readouts">
          <div class="ll-read"><span>Money</span><b class={p.money < 0 ? "neg" : ""} data-testid="pad-money">{money(p.money)}</b></div>
          <div class="ll-read"><span>LIFE</span><b data-testid="pad-life">{pts(p.life)}</b></div>
        </div>
        {p.started ? (
          <>
            <div class="ll-job"><b>{c.steps[p.step].title}</b> <span>{careerName(p.career)} · step {p.step + 1}/7 · salary {short(p.salary)}/turn</span></div>
            <div class="ll-ladder" aria-label="Salary ladder">
              {c.steps.map((st, i) => (
                <span key={i} class={`${i < p.step ? "done" : i === p.step ? "now" : ""} req-${st.req || "none"}`} title={`${st.title}: ${money(st.salary)}${st.req === "d" ? " (degree)" : st.req === "P" ? " (Ph.D)" : st.req === "c" ? " (CHANCE)" : ""}`}>
                  {short(st.salary).replace("$", "")}{st.req && <i>{st.req === "P" ? "P" : st.req}</i>}
                </span>
              ))}
            </div>
          </>
        ) : <div class="ll-job muted">Choosing a career…</div>}
        <div class="ll-badges">
          {p.degree && <span class="b">Degree</span>}
          {p.phd && <span class="b">Ph.D</span>}
          {p.married && <span class="b">Married</span>}
          {p.kids > 0 && <span class="b">{p.kids} {p.kids === 1 ? "child" : "children"}</span>}
          {assets.map((a) => <span key={a.id} class="b asset">{assetName(a.id)} {short(a.value)}</span>)}
          {!p.degree && !p.married && p.kids === 0 && assets.length === 0 && <span class="muted small">No degree, family or property yet</span>}
        </div>
      </div>
      <div class="ll-floaters" aria-hidden="true">
        {floaters.filter((f) => f.seat === seat).map((f) => <span key={f.id} class={`ll-float ${f.good ? "good" : "bad"}${f.life ? " life" : ""}`}>{f.text}</span>)}
      </div>
    </section>
  );
}
