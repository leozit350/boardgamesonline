import { DEFAULT_ROUNDS, GAME_META, MAX_PLAYERS, MIN_PLAYERS, ROUND_OPTIONS, quickplayVariant, type BotLevel, type Variant } from "@bgo/three-tiers-engine";
import { useEffect, useState } from "preact/hooks";
import { Seg } from "../../../shared/Seg";
import { go } from "../../../shared/nav";
import { getName, setName } from "../../../shared/playerId";
import { createRoom, getLobbyStats, quickPlay, quickStartNew } from "../api";
import { roomHash, soloHash } from "../routes";
import { Thumb } from "../Thumb";
import { HowTo } from "./HowTo";
import { LEVELS, LevelSelect, loadLevels, saveLevels } from "./levels";
import { Logo } from "./Logo";
import { VARIANT_BLURB, VARIANT_NAME } from "./fmt";

const COUNTS = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => ({ v: MIN_PLAYERS + i, t: String(MIN_PLAYERS + i) }));
export const LENGTHS = ROUND_OPTIONS.map((r) => ({ v: r as number, t: r === 0 ? "No limit" : String(r) }));

export const VARIANTS = (["deluxe", "standard", "short"] as const).map((v) => ({ v: v as Variant, t: VARIANT_NAME[v] }));

export function Footer() {
  return (
    <footer class="foot">
      <p data-testid="credit">{GAME_META.credit}</p>
      <p>Board, names, cards and art are original to this site.</p>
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
  const [roomVariant, setRoomVariant] = useState<Variant>("standard");
  const [soloVariant, setSoloVariant] = useState<Variant>("deluxe");
  const [roomRounds, setRoomRounds] = useState<number>(DEFAULT_ROUNDS);
  const [pub, setPub] = useState(false);
  const [soloN, setSoloN] = useState(4);
  const [soloRounds, setSoloRounds] = useState<number>(DEFAULT_ROUNDS);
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
    <div class="tt tt-page">
      <main class="screen tt-home">
        <a class="tt-back" href="#/">← All games</a>
        <div class="hero tt-hero">
          <h1 class="sr-only">Three Tiers</h1>
          <Logo height={64} />
          <p class="tag">{GAME_META.tagline} Roll through three concentric boards, swap levels in the elevators, buy up whole cities and build gas stations, malls and skyscrapers.</p>
          <div class="tt-hero-art" aria-hidden="true"><Thumb /></div>
        </div>

        <section class="card-panel">
          <label class="field">
            <span>Your name</span>
            <input value={name} maxLength={20} onInput={(e) => setNameState((e.target as HTMLInputElement).value)} onBlur={commitName} autocomplete="nickname" />
          </label>
          <div class="tt-qp">
            <div>
              <button class="btn primary big" data-testid="quickplay" disabled={busy} onClick={() => run(() => quickPlay())}>
                {stats && stats.joinable > 0 ? <><span class="live-dot" aria-hidden="true" />Join a game in progress</> : "Quick play"}
              </button>
              <p class="hint">{stats === null ? "Join a public game and take over a bot's seat." : stats.joinable > 0 ? `${stats.joinable} game${stats.joinable === 1 ? "" : "s"} running · ${stats.playersOnline} online` : "No games running right now: bots keep you company until someone joins."}</p>
            </div>
            <div>
              <button class="btn big" data-testid="quickstart" disabled={busy} onClick={() => run(() => quickStartNew())}>Start a new public game</button>
              <p class="hint">A fresh 4-seat game with bots (Deluxe, 40 rounds); other players can drop in.</p>
            </div>
          </div>
        </section>

        <div class="grid2">
          <section class="card-panel">
            <h2>Play vs bots</h2>
            <div class="row"><span>Players</span><Seg label="Solo players" value={soloN} onChange={setSoloN} options={COUNTS} /></div>
            <div class="row"><span>Variant</span><Seg label="Solo variant" value={soloVariant} onChange={setSoloVariant} options={VARIANTS} /></div>
            <p class="hint">{VARIANT_BLURB[soloVariant]}</p>
            <div class="row"><span>Rounds</span><Seg label="Solo game length" value={soloRounds} onChange={setSoloRounds} options={LENGTHS} /></div>
            <div class="row"><span>All bots</span><Seg<BotLevel | "mixed"> label="All bots" value={bots.every((b) => b === bots[0]) ? bots[0] : "mixed"} onChange={(l) => { if (l !== "mixed") { const nx = levels.map(() => l); setLevels(nx); saveLevels(nx); } }} options={LEVELS} /></div>
            <div class="tt-bots">{bots.map((l, i) => <label key={i}><span>Bot {i + 1}</span><LevelSelect value={l} label={`Bot ${i + 1} difficulty`} onChange={(x) => setBot(i, x)} /></label>)}</div>
            <button class="btn primary" data-testid="solo-start" onClick={() => { commitName(); go(soloHash(soloN, bots, soloVariant, soloRounds)); }}>Start the game</button>
            <p class="hint">Runs right in your browser, no server needed.</p>
          </section>

          <section class="card-panel">
            <h2>Private room</h2>
            <div class="row"><span>Players</span><Seg label="Players" value={roomN} onChange={setRoomN} options={COUNTS} /></div>
            <div class="row"><span>Variant</span><Seg label="Room variant" value={roomVariant} onChange={setRoomVariant} options={VARIANTS} /></div>
            <div class="row"><span>Rounds</span><Seg label="Room game length" value={roomRounds} onChange={setRoomRounds} options={LENGTHS} /></div>
            <div class="row"><span>Visibility</span><Seg label="Visibility" value={pub ? "public" : "private"} onChange={(x) => setPub(x === "public")} options={[{ v: "private", t: "Private" }, { v: "public", t: "Public" }]} /></div>
            {!pub && <div class="row"><span>Bots</span><Seg<BotLevel> label="Bot difficulty" value={roomLevel} onChange={setRoomLevel} options={LEVELS} /></div>}
            <button class="btn" data-testid="create-room" disabled={busy} onClick={() => run(() => createRoom(pub, roomN, roomLevel, pub ? quickplayVariant(roomN) : roomVariant, roomRounds))}>Create room</button>
            <form class="tt-join" onSubmit={(e) => { e.preventDefault(); const c = code.trim().toUpperCase(); if (c) go(roomHash(c)); }}>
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
