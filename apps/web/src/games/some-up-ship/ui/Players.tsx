import { CARDS, COMPANIES, COMPANY_IDS, DEEDS, DEED_IDS, HOMES, TROPHIES, type PlayerView, type SeatInfo } from "@bgo/some-up-ship-engine";
import { money, short } from "./fmt";

export interface Floater { id: number; seat: number; text: string; good: boolean }

function Trophy({ hocked, title }: { hocked: boolean; title: string }) {
  return (
    <svg class={`p-trophy${hocked ? " hocked" : ""}`} viewBox="0 0 20 20" role="img" aria-label={title}><title>{title}</title>
      <path d="M4 2h12v4a6 6 0 0 1-12 0zM1 3h3v3a3 3 0 0 1-3-3zm15 0h3a3 3 0 0 1-3 3zM8 12h4v3h3v3H5v-3h3z" />
    </svg>
  );
}

export function PlayerPanel({ v, seat, info, me, turn, floaters, levelLabel }: { v: PlayerView; seat: number; info: SeatInfo | undefined; me: boolean; turn: boolean; floaters: Floater[]; levelLabel?: string }) {
  const p = v.players[seat];
  const home = HOMES[p.home];
  const deeds = DEED_IDS.filter((d) => v.deeds[d].owner === seat);
  const pct = Math.max(0, Math.min(100, (p.worth / v.target) * 100));
  const away = info && info.kind === "human" && (!info.connected || info.status === "away" || info.absent);
  return (
    <article class={`sus-player${me ? " me" : ""}${turn ? " turn" : ""}${p.bust ? " bust" : ""}`} style={{ "--pc": home.color }} data-seat={seat}>
      <header>
        <span class="p-dot" aria-hidden="true" />
        <span class="p-name">{info?.name ?? `Player ${seat + 1}`}{me && <small> (you)</small>}</span>
        {info?.kind === "bot" && <span class="p-tag">bot{levelLabel ? ` · ${levelLabel}` : ""}</span>}
        {away && <span class="p-tag warn">away</span>}
        {p.bust && <span class="p-tag bust" title="Went bankrupt: wears the Bust badge">BUST</span>}
        <span class={`p-pill${p.pillUsed ? " used" : ""}`} title={p.pillUsed ? "Bitter Pill used" : "Bitter Pill available"} aria-label={p.pillUsed ? "Bitter Pill used" : "Bitter Pill available"}><svg viewBox="0 0 24 12" aria-hidden="true"><rect x="1" y="1" width="22" height="10" rx="5" class="pill-a" /><path d="M12 1h6a5 5 0 0 1 0 10h-6z" class="pill-b" /></svg></span>
      </header>
      <div class="p-char">{home.name}{p.skipTurns > 0 && <span class="p-skip"> · skips {p.skipTurns}</span>}</div>
      <div class="p-money">
        <div><span class="lbl">Cash</span><b class="p-cash">{money(p.cash)}</b></div>
        <div><span class="lbl">Net worth</span><b class="p-worth">{money(p.worth)}</b></div>
      </div>
      <div class="p-bar" role="meter" aria-valuemin={0} aria-valuemax={v.target} aria-valuenow={p.worth} aria-label="Net worth toward the target"><span style={{ width: `${pct}%` }} /></div>
      <div class="p-shares">
        {COMPANY_IDS.filter((c) => p.shares[c] > 0).map((c) => (
          <span key={c} class="p-share" style={{ "--cc": COMPANIES[c].color }} title={`${COMPANIES[c].name}: ${p.shares[c]} shares, worth ${money(p.shares[c] * v.prices[c])}`}>
            {COMPANIES[c].short} <b>{p.shares[c].toLocaleString("en-US")}</b>
          </span>
        ))}
        {COMPANY_IDS.every((c) => p.shares[c] === 0) && <span class="muted small">No shares</span>}
      </div>
      {(deeds.length > 0 || p.trophies.length > 0 || p.keepers.length > 0) && (
        <div class="p-assets">
          {deeds.map((d) => {
            const st = v.deeds[d];
            return (
              <span key={d} class={`p-deed${st.mortgaged ? " mort" : ""}`} title={`${DEEDS[d].name}: ${st.stories} ${st.stories === 1 ? "story" : "stories"}${st.mortgaged ? ", mortgaged" : ""}`}>
                <svg viewBox="0 0 14 20" aria-hidden="true"><rect x="2" y={18 - Math.min(st.stories, 6) * 2.6 - 4} width="10" height={Math.min(st.stories, 6) * 2.6 + 4} /></svg>
                {DEEDS[d].name.split(" ")[0]} <b>{st.stories}F</b>{st.mortgaged && " (M)"}
              </span>
            );
          })}
          {p.trophies.map((t) => <Trophy key={t} hocked={p.hocked.includes(t)} title={`${TROPHIES[t].name}${p.hocked.includes(t) ? " (hocked)" : ""}`} />)}
          {p.keepers.map((k, i) => <span key={i} class="p-keeper" title={CARDS[k].text}>{CARDS[k].title}</span>)}
        </div>
      )}
      <div class="p-floaters" aria-hidden="true">
        {floaters.filter((f) => f.seat === seat).map((f) => <span key={f.id} class={`p-float ${f.good ? "good" : "bad"}`}>{f.text}</span>)}
      </div>
    </article>
  );
}

/** The race to the target: one bar per player. */
export function WorthRace({ v, names }: { v: PlayerView; names: string[] }) {
  const max = Math.max(v.target, ...v.players.map((p) => p.worth));
  return (
    <div class="sus-race" aria-label="Net worth race">
      {v.players.map((p, s) => (
        <div key={s} class="race-row" style={{ "--pc": HOMES[p.home].color }}>
          <span class="race-name">{names[s]}</span>
          <span class="race-track"><span class="race-fill" style={{ width: `${(Math.max(0, p.worth) / max) * 100}%` }} /><span class="race-goal" style={{ left: `${(v.target / max) * 100}%` }} /></span>
          <span class="race-amt">{short(p.worth)}</span>
        </div>
      ))}
    </div>
  );
}
