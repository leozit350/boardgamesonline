import { DARE_LEAD_MS, MINIGAMES, dareTimeLimitMs, type BotLevel, type DareKind, type DareState } from "@bgo/some-up-ship-engine";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { go } from "../../../shared/nav";
import { getName } from "../../../shared/playerId";
import { Emitter, type LiveDare } from "../game/controller";
import { LocalDare } from "../game/localDare";
import { HOME } from "../routes";
import { DarePanel } from "./dares/DareOverlay";

class Ticker extends Emitter { fire() { this.emitDare(); } }

/** A dare against a bot, outside a game. */
export function PracticePage({ kind, level }: { kind: DareKind; level: BotLevel }) {
  const [round, setRound] = useState(0);
  const ticker = useMemo(() => new Ticker(), []);
  const [live, setLive] = useState<LiveDare | null>(null);
  const local = useRef<LocalDare | null>(null);
  useEffect(() => {
    const solo = MINIGAMES[kind].maxPlayers === 1;
    const participants = solo ? [0] : [0, 1];
    const dare: DareState = {
      id: round + 1, kind, mode: solo ? "penance" : "duel", challenger: 0, participants, stake: 0,
      failPenalty: solo ? (kind === "pushUp" ? "pay" : "skip") : null, card: "regatta", seed: (Math.random() * 2 ** 32) >>> 0, timeLimitMs: dareTimeLimitMs(kind),
    };
    const startsAt = Date.now() + DARE_LEAD_MS;
    const l: LiveDare = { dare, startsAt, tick: 0, view: null, end: null, speed: 1 };
    const ld = new LocalDare(dare, startsAt, solo ? [] : [{ seat: 1, level }], 0, () => { l.tick = ld.tick; l.view = ld.view; ticker.fire(); },
      (winners, reason) => { l.end = { winners, reason }; ticker.fire(); setLive({ ...l }); }, 1);
    l.view = ld.view;
    local.current = ld;
    setLive(l);
    const w = window as unknown as { __sus?: Record<string, unknown> };
    w.__sus = { ...(w.__sus ?? {}), practice: ld, get dare() { return l; } };
    return () => ld.stop();
  }, [kind, level, round, ticker]);
  if (!live) return null;
  return (
    <div class="sus sus-page">
      <DarePanel live={live} mySeat={0} names={[getName(), `Practice bot (${level})`]} colors={["#e8c15a", "#4fc3f7"]} practice
        send={(i) => local.current?.input(0, i)} subscribe={(f) => ticker.subscribeDare(f)} onClose={() => go(HOME)} />
      {live.end && <div class="sus-practice-again"><button class="btn primary big" data-testid="practice-again" onClick={() => setRound(round + 1)}>Again</button><button class="btn" onClick={() => go(HOME)}>Done</button></div>}
    </div>
  );
}
