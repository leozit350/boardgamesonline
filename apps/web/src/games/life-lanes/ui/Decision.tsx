import {
  CAREERS, CARS, HOUSES, LIFE_CARDS, INVEST_MAX, INVEST_MIN, INVEST_STEP, LOTTERY_MAX, SECTIONS, SPACES, START_SPACES, shopChoices,
  type Action, type Pending, type PlayerView,
} from "@bgo/life-lanes-engine";
import { useEffect, useState } from "preact/hooks";
import { SECTION_COLORS, SECTION_NAMES, assetName, careerName, money, short, type Names } from "./fmt";

/** "Waiting for Maple to …" for decisions that are not the viewer's. */
export function waitingText(p: Pending, n: Names): string {
  const w = n.who(p.seat);
  switch (p.kind) {
    case "setup": return `${w} is choosing a career and a START space…`;
    case "turn": return `${w} is about to spin…`;
    case "route": return `${w} is choosing a lane…`;
    case "career": return p.restart ? `${w} is choosing a new career…` : `${w} may choose a new career…`;
    case "target": return `${w} is choosing another player…`;
    case "invest": return `${w} is deciding on ${p.what === "venture" ? "a business venture" : "an auction"}…`;
    case "shop": return `${w} is at the ${p.what === "house" ? "house" : "car"} space…`;
    case "lottery": return `${w} is picking lottery numbers…`;
  }
}

const reqText = (r: string) => (r === "d" ? "degree" : r === "P" ? "Ph.D" : r === "c" ? "CHANCE" : "");

function Ladder({ career, from = 0 }: { career: number; from?: number }) {
  return (
    <span class="ll-mini-ladder">
      {CAREERS[career].steps.map((s, i) => <span key={i} class={`${i === from ? "now" : ""} req-${s.req || "none"}`} title={`${s.title}${s.req ? ` (${reqText(s.req)})` : ""}`}>{short(s.salary).replace("$", "")}{s.req && <i>{s.req}</i>}</span>)}
    </span>
  );
}

function Setup({ send }: { send: (a: Action) => void }) {
  const [career, setCareer] = useState<number | null>(null);
  const [start, setStart] = useState(0);
  return (
    <div class="ll-decision" data-testid="setup">
      <p class="dc-title">Start your life</p>
      <p class="dc-text">Pick a career (everyone starts on $5,000) and the START space you begin on. Letters mark steps that need a <b>d</b>egree, a <b>P</b>h.D or a <b>c</b>HANCE spin.</p>
      <div class="ll-careers" role="radiogroup" aria-label="Career">
        {CAREERS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={career === c.id} class={`ll-career${career === c.id ? " on" : ""}`} onClick={() => setCareer(c.id)} data-career={c.id}>
            <b>{c.name}</b><span>{c.steps[0].title} → {c.steps[6].title}</span><Ladder career={c.id} />
          </button>
        ))}
      </div>
      <div class="ll-starts" role="radiogroup" aria-label="START space">
        {SECTIONS.map((s, i) => (
          <button key={s.key} type="button" role="radio" aria-checked={start === i} class={`btn small${start === i ? " on" : ""}`} style={{ "--sc": SECTION_COLORS[i] }} onClick={() => setStart(i)}>{s.name}</button>
        ))}
      </div>
      <button class="btn primary big" disabled={career === null} data-testid="setup-go" onClick={() => career !== null && send({ type: "setup", career, start })}>
        {career === null ? "Pick a career" : `Start as ${CAREERS[career].steps[0].title} in ${SECTION_NAMES[start]}`}
      </button>
    </div>
  );
}

function Invest({ v, p, send }: { v: PlayerView; p: Extract<Pending, { kind: "invest" }>; send: (a: Action) => void }) {
  const me = v.players[p.seat];
  const [amt, setAmt] = useState(Math.min(INVEST_MAX, Math.max(INVEST_MIN, Math.floor(Math.max(0, me.money) / INVEST_STEP) * INVEST_STEP)));
  const amounts: number[] = [];
  for (let a = INVEST_MIN; a <= INVEST_MAX; a += INVEST_STEP) amounts.push(a);
  return (
    <div class="ll-decision" data-testid="invest">
      <p class="dc-title">{p.what === "venture" ? "Business Venture" : "Auction"}</p>
      <p class="dc-text">Stake {short(INVEST_MIN)} to {short(INVEST_MAX)}. CHANCE 1 or 2 doubles it, 0 loses it. Or pass and draw a LIFE card. You have {money(me.money)}.</p>
      <div class="ll-amounts">
        {amounts.map((a) => <button key={a} type="button" class={`btn small${a === amt ? " on" : ""}${a > me.money ? " debt" : ""}`} onClick={() => setAmt(a)}>{short(a)}</button>)}
      </div>
      <div class="btn-row">
        <button class="btn primary" data-testid="invest-go" onClick={() => send({ type: "invest", amount: amt })}>Stake {short(amt)}</button>
        <button class="btn" onClick={() => send({ type: "decline" })}>Pass: LIFE card</button>
      </div>
    </div>
  );
}

function Shop({ v, p, send }: { v: PlayerView; p: Extract<Pending, { kind: "shop" }>; send: (a: Action) => void }) {
  const me = v.players[p.seat];
  const ch = shopChoices(me, p.what);
  const list = p.what === "house" ? HOUSES : CARS;
  const value = (id: string) => me.houses.find((h) => h.id === id)?.value ?? me.cars.find((c) => c.id === id)?.value ?? 0;
  return (
    <div class="ll-decision" data-testid="shop">
      <p class="dc-title">{p.what === "house" ? "House space" : "Car space"}</p>
      <p class="dc-text">
        {p.what === "house" ? "Houses gain 6% a year and add 100 LIFE every turn." : "A car adds moves to every spin and LIFE every turn, but cuts your salary by 10% and loses value."} Buy, sell, or pass and draw a LIFE card. You have {money(me.money)}.
      </p>
      <div class="ll-shop">
        {list.map((it) => {
          const own = ch.sell.includes(it.id);
          return (
            <div key={it.id} class={`ll-item${own ? " own" : ""}`}>
              <b>{it.name}</b>
              <span>{own ? `worth ${money(value(it.id))}` : money(it.price)}</span>
              {own ? <button class="btn small" onClick={() => send({ type: "sell", item: it.id })}>Sell</button>
                : <button class={`btn small primary${it.price > me.money ? " debt" : ""}`} onClick={() => send({ type: "buy", item: it.id })} title={it.price > me.money ? "You would go into debt (10% interest each turn)" : undefined}>Buy</button>}
            </div>
          );
        })}
      </div>
      <button class="btn" data-testid="shop-pass" onClick={() => send({ type: "decline" })}>Pass: LIFE card</button>
    </div>
  );
}

function Lottery({ v, p, send, names }: { v: PlayerView; p: Extract<Pending, { kind: "lottery" }>; send: (a: Action) => void; names: Names }) {
  const [sel, setSel] = useState<number[]>([]);
  useEffect(() => setSel([]), [p.need, p.taken.join()]);
  const toggle = (x: number) => setSel((s) => (s.includes(x) ? s.filter((y) => y !== x) : s.length < p.need ? [...s, x] : [...s.slice(1), x]));
  const owner = (x: number) => v.lottery?.picks.findIndex((ns) => ns.includes(x)) ?? -1;
  return (
    <div class="ll-decision" data-testid="lottery">
      <p class="dc-title">Lottery · pot {money(v.lotteryPot)}</p>
      <p class="dc-text">Pick {p.need === 1 ? "a number" : `${p.need} numbers`}. The wheel spins until one of the picked numbers comes up; its owner takes the pot.</p>
      <div class="ll-lotto">
        {Array.from({ length: LOTTERY_MAX }, (_, i) => i + 1).map((x) => {
          const o = owner(x);
          return (
            <button key={x} type="button" disabled={p.taken.includes(x)} class={sel.includes(x) ? "on" : ""} onClick={() => toggle(x)} aria-pressed={sel.includes(x)} title={o >= 0 ? names.who(o) : undefined}>{x}</button>
          );
        })}
      </div>
      <button class="btn primary" disabled={sel.length !== p.need} data-testid="lottery-go" onClick={() => send({ type: "pick", numbers: sel })}>Lock in {sel.length === p.need ? sel.slice().sort((a, b) => a - b).join(", ") : ""}</button>
    </div>
  );
}

/** The viewer's decision (or what we are waiting for). */
export function Decision({ v, me, names, send }: { v: PlayerView; me: number | null; names: Names; send: (a: Action) => void }) {
  const p = v.pending;
  if (!p) return null;
  if (p.seat !== me) return <div class="ll-decision waiting"><p>{waitingText(p, names)}</p></div>;
  const pl = v.players[p.seat];
  switch (p.kind) {
    case "setup": return <Setup send={send} />;
    case "turn": {
      const here = SPACES[pl.pos];
      return (
        <div class="ll-decision" data-testid="turn">
          <button class="btn primary big ll-spin-btn" data-testid="spin" onClick={() => send({ type: "spin" })}>Spin</button>
          <p class="dc-text">Or jump to a START space instead (that ends your turn):</p>
          <div class="ll-starts">
            {START_SPACES.map((sp, i) => sp === pl.pos ? null : (
              <button key={i} class="btn small" style={{ "--sc": SECTION_COLORS[i] }} data-testid={`jump-${i}`} onClick={() => send({ type: "jump", start: i })}>{SECTION_NAMES[i]}</button>
            ))}
          </div>
          <p class="hint">You are in {SECTION_NAMES[here.section]}.</p>
        </div>
      );
    }
    case "route": {
      const label = (o: number) => {
        const sp = SPACES[o], at = SPACES[p.at];
        if (sp.lane === "main" && at.lane === "start") return `Into ${SECTION_NAMES[sp.section]}`;
        if (sp.lane === "side") return sp.section === 0 ? "Venture lane" : sp.section === 2 ? "Auction lane" : sp.section === 3 ? "Baby lane" : "Ph.D lane";
        if (at.lane === "start") return `On to ${SECTION_NAMES[sp.section]}`;
        return "Stay on the main loop";
      };
      return (
        <div class="ll-decision" data-testid="route">
          <p class="dc-title">Which way? {p.left} {p.left === 1 ? "move" : "moves"} left</p>
          <div class="btn-row">
            {p.options.map((o, i) => (
              <button key={o} class={`btn ${i === 0 ? "" : "primary"}`} style={{ "--sc": SECTION_COLORS[SPACES[o].section] }} data-testid={`route-${i}`} onClick={() => send({ type: "route", to: o })}>{label(o)}</button>
            ))}
          </div>
          <p class="hint">You can also tap a highlighted space on the board.</p>
        </div>
      );
    }
    case "target": {
      const ev = LIFE_CARDS[p.card].events[p.section];
      return (
        <div class="ll-decision" data-testid="target">
          <p class="dc-title">Choose another player</p>
          <p class="dc-text">{ev.text}</p>
          <div class="btn-row">
            {p.options.map((s) => <button key={s} class="btn primary" data-testid={`target-${s}`} onClick={() => send({ type: "target", seat: s })}>{names.who(s)}</button>)}
          </div>
        </div>
      );
    }
    case "career":
      if (p.restart) return (
        <div class="ll-decision" data-testid="career">
          <p class="dc-title">A new career</p>
          <p class="dc-text">Pick a different career. You start again at its first step.</p>
          <div class="ll-careers small">
            {p.options.map((id) => (
              <button key={id} type="button" class="ll-career" onClick={() => send({ type: "career", career: id })} data-career={id}>
                <b>{CAREERS[id].name}</b><span>{CAREERS[id].steps[0].title} → {CAREERS[id].steps[6].title}</span><Ladder career={id} />
              </button>
            ))}
          </div>
        </div>
      );
      return (
        <div class="ll-decision" data-testid="career">
          <p class="dc-title">May Choose a New Career</p>
          <p class="dc-text">Switch to another career at the same step (step {pl.step + 1}), or keep {careerName(pl.career)} ({money(CAREERS[pl.career].steps[pl.step].salary)}).</p>
          <div class="ll-careers small">
            {p.options.slice().sort((a, b) => CAREERS[b].steps[pl.step].salary - CAREERS[a].steps[pl.step].salary).map((id) => (
              <button key={id} type="button" class="ll-career" onClick={() => send({ type: "career", career: id })} data-career={id}>
                <b>{CAREERS[id].name}</b><span>{CAREERS[id].steps[pl.step].title}: {money(CAREERS[id].steps[pl.step].salary)}{CAREERS[id].steps[pl.step].req === "c" ? " (needs CHANCE)" : ""}</span><Ladder career={id} from={pl.step} />
              </button>
            ))}
          </div>
          <button class="btn" data-testid="career-keep" onClick={() => send({ type: "decline" })}>Keep my career</button>
        </div>
      );
    case "invest": return <Invest key={v.version} v={v} p={p} send={send} />;
    case "shop": return <Shop v={v} p={p} send={send} />;
    case "lottery": return <Lottery v={v} p={p} send={send} names={names} />;
  }
}

export { assetName };
