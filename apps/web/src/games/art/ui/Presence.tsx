import { useEffect, useState } from "preact/hooks";
import type { OnlineGame } from "../game/online";

const WARN_MS = 15000;

/** Decision-timeout countdown for me, "away" banners with Continue (private rooms), and the take-it-back prompt. */
export function Presence({ ctrl }: { ctrl: OnlineGame }) {
  const [, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((x) => x + 1), 500); return () => clearInterval(t); }, []);
  const room = ctrl.room;
  if (!room || room.status !== "playing") return null;
  const me = ctrl.mySeat;
  const mine = me !== null ? room.seats[me] : null;
  const left = mine?.afkInMs !== undefined ? ctrl.roomAt + mine.afkInMs - Date.now() : null;
  const away = room.seats.filter((s) => s.kind === "human" && s.absent && s.seat !== me);
  return (
    <div class="art-presence" role="status">
      {left !== null && left > 0 && left <= WARN_MS && (
        <div class="art-afk" role="alertdialog" aria-live="assertive" aria-label="Still there?" data-testid="afk-warn">
          <div>Your decision times out in <b>{Math.ceil(left / 1000)} s</b>: the default choice will be made for you.</div>
          <button class="btn primary" onClick={() => ctrl.stillHere()}>I'm here</button>
        </div>
      )}
      {ctrl.canReclaim && <div class="art-pbanner">A bot took over your seat. <button class="btn small primary" onClick={() => ctrl.reclaim()}>Take it back</button></div>}
      {me !== null && away.map((s) => (
        <div key={s.seat} class="art-pbanner">{s.name} seems to be away. <button class="btn small" onClick={() => ctrl.continueWithout(s.seat)}>Continue without them</button></div>
      ))}
    </div>
  );
}
