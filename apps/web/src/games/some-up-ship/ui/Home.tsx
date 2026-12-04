import { DARE_NAMES, GAME_META, type BotLevel, type DareKind } from "@bgo/some-up-ship-engine";
import { useEffect, useState } from "preact/hooks";
import { Seg } from "../../../shared/Seg";
import { go } from "../../../shared/nav";
import { getName, setName } from "../../../shared/playerId";
import { createRoom, getLobbyStats, quickPlay, quickStartNew } from "../api";
import { practiceHash, roomHash, soloHash } from "../routes";
import { HowTo } from "./HowTo";
import { LEVELS, LevelSelect, loadLevels, saveLevels } from "./levels";
import { Logo } from "./Logo";

const COUNTS = [2, 3, 4].map((v) => ({ v, t: String(v) }));
const DARES = Object.keys(DARE_NAMES) as DareKind[];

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
  const [levels, setLevels] = useState<BotLevel[]>(loadLevels);
  const [dare, setDare] = useState<DareKind>("armWrestle");
  const [dareLevel, setDareLevel] = useState<BotLevel>("normal");
  const [how, setHow] = useState(false);
  const [stats, setStats] = useState<{ joinable: number; playersOnline: number } | null>(null);
  useEffect(() => {
    let dead = false;
    const load = () => { if (document.visibilityState !== "visible") return; getLobbyStats().then((s) => { if (!dead) setStats(s); }, () => { if (!dead) setStats(null); }); };
    load();
    const t = setInterval(load, 10_000);
    document.addEventListener("visibilitychange", load);
    return () => { dead = true; clearInterval(t); document.removeEventListener("visibilitychange", load); };
  }, []);

  const commitName = () => { const n = name.trim() || "Guest"; setNameState(n); setName(n); };
  const run = async (f: () => Promise<{ code: string }>) => {
    commitName(); setBusy(true); setErr("");
    try { const r = await f(); go(roomHash(r.code)); }
    catch (e) { setErr(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Could not reach the game server. Try solo mode, or check your connection."); }
    finally { setBusy(false); }
  };
  const bots = levels.slice(0, soloN - 1);
  const setBot = (i: number, l: BotLevel) => { const nx = levels.map((x, j) => (j === i ? l : x)); setLevels(nx); saveLevels(nx); };

  return (
    <div class="sus sus-page">
      <main class="screen sus-home">
        <a class="sus-back" href="#/">← All games</a>
        <div class="hero">
          <h1 class="sr-only">Some Up Ship</h1>
          <Logo height={80} />
          <p class="tag">{GAME_META.tagline} Play online with friends or bots, and settle scores with arm wrestling, thumb wars and staring contests.</p>
        </div>

        <section class="card-panel">
          <label class="field">
            <span>Your name</span>
            <input value={name} maxLength={20} onInput={(e) => setNameState((e.target as HTMLInputElement).value)} onBlur={commitName} autocomplete="nickname" />
          </label>
          <div class="sus-qp">
            <div>
              <button class="btn primary big" data-testid="quickplay" disabled={busy} onClick={() => run(() => quickPlay())}>
                {stats && stats.joinable > 0 ? <><span class="live-dot" aria-hidden="true" />Join a game in progress</> : "Quick play"}
              </button>
              <p class="hint">{stats === null ? "Join a public game and take over a bot's seat." : stats.joinable > 0 ? `${stats.joinable} game${stats.joinable === 1 ? "" : "s"} running · ${stats.playersOnline} online` : "No games running right now: bots will keep you company until someone joins."}</p>
            </div>
            <div>
              <button class="btn big" data-testid="quickstart" disabled={busy} onClick={() => run(() => quickStartNew())}>Start a new public game</button>
              <p class="hint">A fresh 4-seat table with bots; other players can drop in.</p>
            </div>
          </div>
        </section>

        <div class="grid2">
          <section class="card-panel">
            <h2>Private room</h2>
            <div class="row"><span>Players</span><Seg label="Players" value={roomN} onChange={setRoomN} options={COUNTS} /></div>
            <div class="row"><span>Visibility</span><Seg label="Visibility" value={pub ? "public" : "private"} onChange={(x) => setPub(x === "public")} options={[{ v: "private", t: "Private" }, { v: "public", t: "Public" }]} /></div>
            {!pub && <div class="row"><span>Bots</span><Seg<BotLevel> label="Bot difficulty" value={roomLevel} onChange={setRoomLevel} options={LEVELS} /></div>}
            <button class="btn" data-testid="create-room" disabled={busy} onClick={() => run(() => createRoom(pub, roomN, roomLevel))}>Create room</button>
            <form class="sus-join" onSubmit={(e) => { e.preventDefault(); const c = code.trim().toUpperCase(); if (c) go(roomHash(c)); }}>
              <input value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value.toUpperCase())} placeholder="Room code" maxLength={8} aria-label="Room code" />
              <button class="btn" type="submit" disabled={!code.trim()}>Join</button>
            </form>
          </section>

          <section class="card-panel">
            <h2>Solo vs bots</h2>
            <div class="row"><span>Players</span><Seg label="Solo players" value={soloN} onChange={setSoloN} options={COUNTS} /></div>
            <div class="row"><span>All bots</span><Seg<BotLevel | "mixed"> label="All bots" value={bots.every((b) => b === bots[0]) ? bots[0] : "mixed"} onChange={(l) => { if (l !== "mixed") { const nx = levels.map(() => l); setLevels(nx); saveLevels(nx); } }} options={LEVELS} /></div>
            <div class="sus-bots">{bots.map((l, i) => <label key={i}><span>Bot {i + 1}</span><LevelSelect value={l} label={`Bot ${i + 1} difficulty`} onChange={(x) => setBot(i, x)} /></label>)}</div>
            <button class="btn primary" data-testid="solo-start" onClick={() => { commitName(); go(soloHash(soloN, bots)); }}>Start solo game</button>
            <p class="hint">Runs right in your browser, no server needed.</p>
          </section>
        </div>

        <section class="card-panel">
          <h2>Practise a dare</h2>
          <p class="hint">Warm up before a real challenge: play any mini-game against a bot.</p>
          <div class="sus-practice">
            <select aria-label="Dare" value={dare} onChange={(e) => setDare((e.target as HTMLSelectElement).value as DareKind)}>{DARES.map((d) => <option key={d} value={d}>{DARE_NAMES[d]}</option>)}</select>
            <LevelSelect value={dareLevel} onChange={setDareLevel} label="Practice bot difficulty" />
            <button class="btn" data-testid="practice" onClick={() => go(practiceHash(dare, dareLevel))}>Practise</button>
          </div>
        </section>

        {err && <p class="error" role="alert">{err}</p>}
        <button class="btn ghost" onClick={() => setHow(!how)} aria-expanded={how}>{how ? "Hide rules" : "How to play"}</button>
        {how && <section class="card-panel"><HowTo /></section>}
        <Footer />
      </main>
    </div>
  );
}
