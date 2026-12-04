import { VALUE_CHART, type PlayerView } from "@bgo/art-engine";
import { money, short } from "./fmt";

/** The 24 value cards: removed cards crossed out, values the viewer knows marked, plus the unseen pool. */
export function ValueChart({ v }: { v: PlayerView }) {
  const revealed = new Map<number, number>();
  for (const r of v.revealed) revealed.set(r.value, (revealed.get(r.value) ?? 0) + 1);
  const known = new Map<number, number>();
  for (const p of v.players) for (const h of p.paintings) if (h.value !== null) known.set(h.value, (known.get(h.value) ?? 0) + 1);
  const unseen = v.unseenValues;
  const avg = unseen.length ? unseen.reduce((a, b) => a + b, 0) / unseen.length : 0;
  const over = v.phase === "gameOver";
  return (
    <section class="art-chart" aria-label="Value chart" data-testid="value-chart">
      <h3>Value chart</h3>
      <ol class="vc-rows">
        {VALUE_CHART.map(({ value, count }) => {
          const r = revealed.get(value) ?? 0;
          const k = known.get(value) ?? 0;
          return (
            <li key={value} class="vc-row">
              <span class="vc-val">{value === 0 ? "Forgery" : short(value)}</span>
              <span class="vc-cards">
                {Array.from({ length: count }, (_, i) => {
                  const cls = i < r ? "out" : i < r + k ? "known" : "";
                  const t = i < r ? "sold to the bank (out of the game)" : i < r + k ? (over ? "held at the end" : "a value you know") : "unseen";
                  return <span key={i} class={`vc-card ${cls}`} title={`${value === 0 ? "Forgery" : money(value)}: ${t}`} />;
                })}
              </span>
            </li>
          );
        })}
      </ol>
      <p class="vc-legend"><span class="vc-card" /> unseen <span class="vc-card known" /> {over ? "held" : "known to you"} <span class="vc-card out" /> sold to the bank</p>
      {!over && <p class="vc-unseen">Unseen: <b>{unseen.length}</b> card{unseen.length === 1 ? "" : "s"} · average <b>{money(Math.round(avg / 1000) * 1000)}</b> · {unseen.filter((x) => x === 0).length} forger{unseen.filter((x) => x === 0).length === 1 ? "y" : "ies"}</p>}
    </section>
  );
}
