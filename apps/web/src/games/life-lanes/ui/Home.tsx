import { DEFAULT_YEARS, GAME_META, MAX_PLAYERS, MIN_PLAYERS, type BotLevel } from "@bgo/life-lanes-engine";
import { useEffect, useState } from "preact/hooks";
import { Seg } from "../../../shared/Seg";
import { go } from "../../../shared/nav";
import { getName, setName } from "../../../shared/playerId";
import { lsGet, lsSet } from "../../../shared/storage";
import { createRoom, getLobbyStats, quickPlay, quickStartNew } from "../api";
import { roomHash, soloHash } from "../routes";
import { HowTo } from "./HowTo";
import { LEVELS, LevelSelect, loadLevels, saveLevels } from "./levels";
import { Logo } from "./Logo";

const COUNTS = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ v: MIN_PLAYERS + i, t: String(MIN_PLAYERS + i) }));
/** Game lengths offered in the UI (the engine accepts MIN_YEARS..MAX_YEARS). */
export const YEARS = [5, 8, 10, 15, 30].map((v) => ({ v, t: String(v) }));
const YEARS_KEY = "bgo.ll.years";
const loadYears = () => { const y = Number(lsGet(YEARS_KEY)); return YEARS.some((o) => o.v === y) ? y : DEFAULT_YEARS; };

export function Footer() {
  return (
    <footer class="foot">
      <p data-testid="credit">{GAME_META.credit}</p>
      <p>This site is AI generated: AI coding tools were used extensively to build it.</p>
      <p><a class="gh-link" href="https://github.com/leozit350/boardgamesonline" target="_blank" rel="noopener noreferrer">Source code on GitHub</a></p>
    </footer>
  );
}

export function Home() {
  const [name, setNameState] = useState(getName());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [code, setCode] = useState("");
  const [roomN, setRoomN] = useState(4);
  const [roomLevel, setRoomLevel] = useState<BotLevel>("normal");
  const [pub, setPub] = useState(false);
  const [soloN, setSoloN] = useState(4);
  const [years, setYearsState] = useState(loadYears);
  const [levels, setLevels] = useState<BotLevel[]>(loadLevels);
  const [how, setHow] = useState(() => location.hash.includes("rules"));
  const [stats, setStats] = useState<{ joinable: number; playersOnline: number } | null>(null);
  useEffect(() => {
    let dead = false;
    const load = () => { if (document.visibilityState !== "visible") return; getLobbyStats().then((s) => { if (!dead) setStats(s); }, () => { if (!dead) setStats(null); }); };
    load();
    const t = setInterval(load, 10_000);
    document.addEventListener("visibilitychange", load);
    return () => { dead = true; clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, []);

  const setYears = (y: number) => { setYearsState(y); lsSet(YEARS_KEY, String(y)); };
  const commitName = () => { const n = name.trim() || "Guest"; setNameState(n); setName(n); };
  const run = async (f: () => Promise<{ code: string }>) => {
    commitName(); setBusy(true); setErr("");
    try { const r = await f(); go(roomHash(r.code)); }
    catch (e) { setErr(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Could not reach the game server. Try playing against bots, or check your connection."); }
    finally { setBusy(false); }
  };
  const bots = levels.slice(0, soloN - 1);
  const setBot = (i: number, l: BotLevel) => { const nx = levels.map((x, j) => (j === i ? l : x)); setLevels(nx); saveLevels(nx); };

  return (
    <div class="ll ll-page">
      <main class="screen ll-home">
        <a class="ll-back" href="#/">← All games</a>
        <div class="hero ll-hero">
          <h1 class="sr-only">Life Lanes</h1>
          <Logo height={72} />
          <p class="tag">{GAME_META.tagline} Pick a career, spin, and jump between four corners of life. Money matters, but only the LIFE points count, and nobody knows what a dollar is worth until the end.</p>
        </div>

        <section class="card-panel">
          <label class="field">
            <span>Your name</span>
            <input value={name} maxLength={20} onInput={(e) => setNameState((e.target as HTMLInputElement).value)} onBlur={commitName} autocomplete="nickname" />
          </label>
          <div class="ll-qp">
            <div>
              <button class="btn primary big" data-testid="quickplay" disabled={busy} onClick={() => run(() => quickPlay())}>
                {stats && stats.joinable > 0 ? <><span class="live-dot" aria-hidden="true" />Join a game in progress</> : "Quick play"}
              </button>
              <p class="hint">{stats === null ? "Join a public game and take over a bot's seat." : stats.joinable > 0 ? `${stats.joinable} game${stats.joinable === 1 ? "" : "s"} running · ${stats.playersOnline} online` : "No games running right now: bots keep you company until someone joins."}</p>
            </div>
            <div>
              <button class="btn big" data-testid="quickstart" disabled={busy} onClick={() => run(() => quickStartNew())}>Start a new public game</button>
              <p class="hint">A fresh 4-seat table with bots, 8 years; other players can drop in.</p>
            </div>
          </div>
        </section>

        <div class="grid2">
          <section class="card-panel">
            <h2>Play vs bots</h2>
            <div class="row"><span>Players</span><Seg label="Solo players" value={soloN} onChange={setSoloN} options={COUNTS} /></div>
            <div class="row"><span>Years</span><Seg label="Years" value={years} onChange={setYears} options={YEARS} /></div>
            <div class="row"><span>All bots</span><Seg<BotLevel | "mixed"> label="All bots" value={bots.every((b) => b === bots[0]) ? bots[0] : "mixed"} onChange={(l) => { if (l !== "mixed") { const nx = levels.map(() => l); setLevels(nx); saveLevels(nx); } }} options={LEVELS} /></div>
            <div class="ll-bots">{bots.map((l, i) => <label key={i}><span>Bot {i + 1}</span><LevelSelect value={l} label={`Bot ${i + 1} difficulty`} onChange={(x) => setBot(i, x)} /></label>)}</div>
            <button class="btn primary" data-testid="solo-start" onClick={() => { commitName(); go(soloHash(soloN, bots, years)); }}>Start the game</button>
            <p class="hint">Runs right in your browser, no server needed.</p>
          </section>

          <section class="card-panel">
            <h2>Private room</h2>
            <div class="row"><span>Players</span><Seg label="Players" value={roomN} onChange={setRoomN} options={COUNTS} /></div>
            <div class="row"><span>Years</span><Seg label="Room years" value={years} onChange={setYears} options={YEARS} /></div>
            <div class="row"><span>Visibility</span><Seg label="Visibility" value={pub ? "public" : "private"} onChange={(x) => setPub(x === "public")} options={[{ v: "private", t: "Private" }, { v: "public", t: "Public" }]} /></div>
            {!pub && <div class="row"><span>Bots</span><Seg<BotLevel> label="Bot difficulty" value={roomLevel} onChange={setRoomLevel} options={LEVELS} /></div>}
            <button class="btn" data-testid="create-room" disabled={busy} onClick={() => run(() => createRoom(pub, roomN, roomLevel, years))}>Create room</button>
            <form class="ll-join" onSubmit={(e) => { e.preventDefault(); const c = code.trim().toUpperCase(); if (c) go(roomHash(c)); }}>
              <input value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())} placeholder="Room code" maxLength={8} aria-label="Room code" />
              <button class="btn" type="submit" disabled={!code.trim()}>Join</button>
            </form>
          </section>
        </div>

        {err && <p class="error" role="alert">{err}</p>}
        <button class="btn ghost" onClick={() => setHow(!how)} aria-expanded={how} data-testid="howto-toggle">{how ? "Hide the rules" : "How to play"}</button>
        {how && <section class="card-panel"><HowTo /></section>}
        <Footer />
      </main>
    </div>
  );
}
