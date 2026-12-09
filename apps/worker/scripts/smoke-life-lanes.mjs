// Life Lanes smoke test against a running worker (BASE, default http://localhost:8787).
// Local runs: delete apps/worker/.wrangler first, then `npx wrangler dev`.
// Checks: private room create/join, host-only start and config (years), stale version, malformed
// actions rejected, two humans + a bot playing a whole short game (every decision kind the board
// throws at them), views never carrying the secret rate / deck / RNG before the end and revealing the
// rate at game over, bots moving in an all-bot fresh quick-play game watched by a spectator, quick
// play joining a room with a human, /api/stats ("life-lanes"), /lobby and input validation.
// Prints SMOKE OK.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:8787";
const WS = BASE.replace(/^http/, "ws");
const API = BASE + "/api/life-lanes";
const rid = () => "smoke-" + Math.random().toString(36).slice(2, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms, step = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return true; await sleep(step); }
  return cond();
}

// Bundle the engine so the smoke clients can play with its bot (the engine is TypeScript source).
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = join(mkdtempSync(join(tmpdir(), "llsmoke-")), "engine.mjs");
execFileSync(join(root, "node_modules/.bin/esbuild"), [join(root, "packages/life-lanes-engine/src/index.ts"), "--bundle", "--format=esm", `--outfile=${out}`, "--log-level=error"]);
const { chooseBotAction } = await import(out);

async function post(path, body) {
  const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}
async function get(path) {
  const r = await fetch(API + path);
  return { status: r.status, body: await r.json() };
}

/** A WebSocket client. auto=true plays its own decisions with the engine's normal bot. */
function client(code, name, playerId = rid(), opts = {}) {
  const c = {
    playerId, name, seat: null, view: null, room: null, errors: [], auto: opts.auto ?? true, lastSent: -1, stateEvents: [], leaks: [], kinds: new Set(),
    ws: new WebSocket(`${WS}/api/life-lanes/rooms/${code}/ws`),
  };
  c.ws.addEventListener("open", () => send(c, { t: "hello", playerId, name }));
  c.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === "welcome") { c.seat = m.you.seat; c.room = m.room; }
    else if (m.t === "room") { c.room = m.room; c.seat = m.youSeat; }
    else if (m.t === "error") { c.errors.push(m); if (!opts.quietErrors) console.log(name, "error", m.code, m.message); }
    else if (m.t === "state") {
      c.view = m.view; c.stateEvents.push(...m.events);
      audit(c, m);
      act(c);
    }
  });
  return c;
}
const send = (c, msg) => c.ws.readyState === 1 && c.ws.send(JSON.stringify(msg));

/** Secret check: the deck order, RNG and rate never travel before game over. */
function audit(c, m) {
  const raw = JSON.stringify(m);
  for (const k of ['"deck"', '"discard"', '"rngState"']) if (raw.includes(k)) c.leaks.push(`key ${k}`);
  if (m.view.phase !== "gameOver" && m.view.rate !== null) c.leaks.push("rate visible before the end");
  if (m.events.some((e) => e.type === "gameOver") && m.view.rate === null) c.leaks.push("rate missing at the end");
}

function act(c) {
  const v = c.view;
  if (!c.auto || !v || v.viewer === null || v.phase !== "play" || !v.toAct.includes(v.viewer) || c.lastSent === v.version) return;
  c.lastSent = v.version;
  c.kinds.add(v.pending.kind);
  const a = chooseBotAction(v, "normal", Math.random);
  setTimeout(() => send(c, { t: "action", version: v.version, action: a }), 30 + Math.random() * 120);
}

const results = {};

// ---------------------------------------------------------------- 1. private room, two humans + a bot, a whole short game
const idA = rid();
const created = await post("/rooms", { playerId: idA, isPublic: false, numPlayers: 3, botLevel: "easy", years: 4 });
if (created.status !== 200) throw new Error("create room failed " + created.status);
const code = created.body.code;
console.log("private room", code);
const A = client(code, "Alice", idA);
await until(() => A.seat !== null, 5000);
const idB = rid();
const B = client(code, "  Bob\u0007 the extremely long-named   player  ", idB);
await until(() => B.seat !== null, 5000);
const info = (await get(`/rooms/${code}`)).body;
const bobName = info.seats[1]?.name ?? "";
results.privateJoin = info.status === "lobby" && !info.isPublic && info.botLevel === "easy" && info.years === 4 && A.seat === 0 && B.seat === 1 && info.seats[2].kind === "bot" && info.hostId === idA;
results.nameSanitized = bobName.length > 0 && bobName.length <= 20 && !/[\u0000-\u001f]/.test(bobName);

A.auto = false; B.auto = false; // hold still for the rejection checks
send(B, { t: "config", years: 5 });
send(A, { t: "config", years: 99 });
await sleep(300);
send(A, { t: "config", years: 3 });
await until(() => A.room?.years === 3, 3000);
results.hostOnlyConfig = B.errors.some((e) => e.code === "not_host") && A.errors.some((e) => e.code === "bad_config") && A.room?.years === 3;
send(B, { t: "start" }); // not the host
await sleep(300);
const notHostStart = B.errors.filter((e) => e.code === "not_host").length >= 2;
send(A, { t: "start" });
await until(() => A.view !== null && B.view !== null, 5000);
results.hostOnlyStart = notHostStart && A.view !== null && A.view.years === 3;

// Let the turn reach a human, then poke it with bad messages.
await until(() => A.view && A.view.toAct.length && A.view.toAct[0] !== 2, 20_000);
const human = A.view.toAct[0] === A.seat ? A : B;
send(human, { t: "action", version: (human.view?.version ?? 0) + 7, action: { type: "spin" } });
send(human, { t: "action", version: human.view?.version ?? 0, action: { type: "invest", amount: 1.5 } });
send(human, { t: "action", version: human.view?.version ?? 0, action: { type: "buy", item: "castle" } });
send(human, { t: "action", version: human.view?.version ?? 0, action: { type: "pick", numbers: [0, 11] } });
await sleep(500);
results.stale = human.errors.some((e) => e.code === "stale");
results.badActionRejected = human.errors.filter((e) => e.code === "bad_action").length >= 3;
A.auto = true; B.auto = true;
act(A); act(B);

await until(() => A.view?.phase === "gameOver", 240_000, 300);
const turns = A.stateEvents.filter((e) => e.type === "turnStart").length;
const over = A.stateEvents.find((e) => e.type === "gameOver");
console.log("private game: turns", turns, "version", A.view?.version, "decisions seen", [...A.kinds, ...B.kinds].join(","), over ? `scores ${over.scores} rate ${over.rate}` : "not over");
results.gameFinished = A.view?.phase === "gameOver" && turns >= 9 && !!over && over.rate >= 80 && over.rate <= 120 && A.view.rate === over.rate;
results.noSecretLeaks = A.leaks.length === 0 && B.leaks.length === 0;
if (!results.noSecretLeaks) console.log("leaks", A.leaks.slice(0, 5), B.leaks.slice(0, 5));
const okCodes = ["stale", "bad_action", "not_host", "bad_config"];
const unexpected = [...A.errors, ...B.errors].filter((e) => !okCodes.includes(e.code));
results.noUnexpectedErrors = unexpected.length === 0;
if (unexpected.length) console.log("unexpected errors", unexpected);
send(A, { t: "rematch" });
await until(() => A.view?.phase === "play" && A.view.turnCount <= 2, 5000);
results.rematch = A.view?.phase === "play";

// ---------------------------------------------------------------- 2. fresh quick play, bot-filled game, spectator
const idD = rid();
const fresh = await post("/quickplay", { playerId: idD, fresh: true, numPlayers: 4 });
const D = client(fresh.body.code, "Dee", idD, { auto: false });
await until(() => D.seat !== null && D.view !== null, 5000);
const finfo = (await get(`/rooms/${fresh.body.code}`)).body;
results.freshQuickplay = fresh.status === 200 && finfo.isPublic && finfo.status === "playing" && finfo.numPlayers === 4 && finfo.botLevel === undefined && finfo.seats.every((s) => s.botLevel === undefined) && D.seat !== null;
const statsWhile = await (await fetch(BASE + "/api/stats")).json();
results.statsCountsOnline = (statsWhile.games?.["life-lanes"]?.playersOnline ?? 0) >= 1;
send(D, { t: "stand" }); // spectate an all-bot table
await until(() => D.seat === null && D.view?.viewer === null, 3000);
D.leaks = [];
const dv0 = D.view?.version ?? 0;
await until(() => (D.view?.version ?? 0) >= dv0 + 8, 60000);
const moving = new Set(D.stateEvents.filter((e) => e.type === "spin" || e.type === "setup").map((e) => e.seat));
console.log("bot-only game: versions", dv0, "->", D.view?.version, "seats seen acting", [...moving]);
results.botsMoving = D.seat === null && (D.view?.version ?? 0) >= dv0 + 8 && moving.size >= 2;
results.spectatorNoSecrets = D.leaks.length === 0;

// ---------------------------------------------------------------- 3. quick play joins a room with a human online
const idE = rid();
const qe = await post("/quickplay", { playerId: idE, fresh: true, numPlayers: 4 });
const E = client(qe.body.code, "Eve", idE, { quietErrors: true });
await until(() => E.seat !== null, 5000);
await sleep(500);
const idF = rid();
const qf = await post("/quickplay", { playerId: idF });
const F = client(qf.body.code, "Finn", idF, { quietErrors: true });
await until(() => F.seat !== null, 5000);
console.log("quick play joined", qf.body.code, "seat", F.seat, qf.body.code === qe.body.code ? "(Eve's room)" : "(another room)");
results.quickplayJoin = qf.status === 200 && F.seat !== null;

// ---------------------------------------------------------------- 4. stats, lobby, validation
const stats = await (await fetch(BASE + "/api/stats")).json();
const g = stats.games?.["life-lanes"];
results.stats = !!g && typeof g.joinable === "number" && typeof g.playersOnline === "number";
const lob = (await get("/lobby")).body;
results.lobby = typeof lob.joinable === "number" && typeof lob.playersOnline === "number";
const bad1 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 1 });
const bad5 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 5 });
const badY = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 2, years: 2 });
const badLv = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, botLevel: "godlike" });
const badQp = await post("/quickplay", { playerId: "x", fresh: true });
results.validation = bad1.status === 400 && bad5.status === 400 && badY.status === 400 && badLv.status === 400 && badQp.status === 400 && (await get("/rooms/ZZZZZ")).status === 404 && (await get("/rooms/bad!")).status === 404;
console.log("stats", JSON.stringify(stats));

for (const c of [A, B, D, E, F]) c.ws.close();
const ok = Object.values(results).every(Boolean);
console.log(results);
console.log(ok ? "SMOKE OK" : "SMOKE FAILED");
process.exit(ok ? 0 : 1);
