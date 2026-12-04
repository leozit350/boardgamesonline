// Some Up Ship smoke test against a running worker (BASE, default http://localhost:8787).
// Local runs: delete apps/worker/.wrangler first, then `npx wrangler dev --var TEST_HOOKS:1`
// (TEST_HOOKS lets the script put a duel card on top of the deck so a dare happens on demand).
// Checks: private room create/join, name sanitizing, stale version, client dareResult rejected,
// a real-time dare (human vs bot) resolving with human inputs, bots moving in a bot-filled game,
// fresh quick play, quick play joining a room with a human, /api/stats and validation.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:8787";
const LOCAL = /localhost|127\.0\.0\.1/.test(BASE);
const WS = BASE.replace(/^http/, "ws");
const API = BASE + "/api/some-up-ship";
const rid = () => "smoke-" + Math.random().toString(36).slice(2, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms, step = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return true; await sleep(step); }
  return cond();
}

// Bundle the engine so the smoke clients can play with its bot (the engine is TypeScript source).
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = join(mkdtempSync(join(tmpdir(), "sussmoke-")), "engine.mjs");
execFileSync(join(root, "node_modules/.bin/esbuild"), [join(root, "packages/some-up-ship-engine/src/index.ts"), "--bundle", "--format=esm", `--outfile=${out}`, "--log-level=error"]);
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
    playerId, name, seat: null, view: null, room: null, errors: [], versions: 0, lastSent: -1, auto: opts.auto ?? true,
    dareStarts: [], dareTicks: 0, dareEnds: [], dareInputs: 0, stateEvents: [], hook: opts.hook ?? null,
    ws: new WebSocket(`${WS}/api/some-up-ship/rooms/${code}/ws`),
  };
  c.ws.addEventListener("open", () => send(c, { t: "hello", playerId, name }));
  c.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === "welcome") { c.seat = m.you.seat; c.room = m.room; }
    else if (m.t === "room") { c.room = m.room; c.seat = m.youSeat; }
    else if (m.t === "error") { c.errors.push(m); if (!opts.quietErrors) console.log(name, "error", m.code, m.message); }
    else if (m.t === "state") { c.view = m.view; c.versions++; c.stateEvents.push(...m.events); act(c); }
    else if (m.t === "dareStart") c.dareStarts.push(m);
    else if (m.t === "dareTick") { c.dareTicks++; dare(c, m); }
    else if (m.t === "dareEnd") c.dareEnds.push(m);
  });
  return c;
}
const send = (c, msg) => c.ws.readyState === 1 && c.ws.send(JSON.stringify(msg));

function act(c) {
  const v = c.view;
  if (!v || v.viewer === null || v.phase !== "play" || v.toAct !== v.viewer || c.lastSent === v.version) return;
  if (c.hook && c.hook(c, v)) return;
  if (!c.auto) return;
  c.lastSent = v.version;
  send(c, { t: "action", version: v.version, action: chooseBotAction(v, "normal") });
}

// Rock-paper-scissors: throw whenever this player may throw.
function dare(c, m) {
  const start = c.dareStarts.find((d) => d.dare.id === m.dareId);
  if (!start || start.dare.kind !== "rps") return;
  const p = start.dare.participants.indexOf(c.seat);
  const v = m.view;
  if (p < 0 || v.over || v.throws[p] || v.tick < v.pauseUntil || c.thrownRound === v.round) return;
  c.thrownRound = v.round;
  c.dareInputs++;
  send(c, { t: "dareInput", dareId: m.dareId, input: { t: "throw", hand: ["rock", "paper", "scissors"][c.dareInputs % 3] } });
}

const results = {};

// ---------------------------------------------------------------- 1. private room
const idA = rid();
const created = await post("/rooms", { playerId: idA, isPublic: false, numPlayers: 3, botLevel: "easy" });
if (created.status !== 200) throw new Error("create room failed " + created.status);
const code = created.body.code;
console.log("private room", code);

let hookState = "idle"; // idle -> sent -> declined -> challenged
const A = client(code, "Alice", idA, {
  hook(c, v) {
    if (!LOCAL && process.env.TEST_HOOKS !== "1") return false;
    const p = v.pending;
    if (hookState === "idle" && p.kind === "preRoll") {
      hookState = "sent"; c.lastSent = v.version;
      send(c, { t: "testCard", card: "rockPaperShares" });
      return true;
    }
    if (hookState === "sent" && p.kind === "company") {
      hookState = "declined"; c.lastSent = v.version;
      send(c, { t: "action", version: v.version, action: { type: "decline" } });
      return true;
    }
    if (hookState === "declined" && p.kind === "pickOpponents") {
      hookState = "challenged"; c.lastSent = v.version;
      send(c, { t: "action", version: v.version, action: { type: "challenge", opponents: [2] } });
      return true;
    }
    return false;
  },
});
await until(() => A.seat !== null, 5000);
const idB = rid();
const B = client(code, "  Bob\u0007 the extremely long-named   player  ", idB);
await until(() => B.seat !== null, 5000);
const info = (await get(`/rooms/${code}`)).body;
const bobName = info.seats[1]?.name ?? "";
results.privateJoin = info.status === "lobby" && !info.isPublic && info.botLevel === "easy" && A.seat === 0 && B.seat === 1 && info.seats[2].kind === "bot" && info.hostId === idA;
results.nameSanitized = bobName.length > 0 && bobName.length <= 20 && !/[\u0000-\u001f]/.test(bobName);
console.log("private join", A.seat, B.seat, JSON.stringify(bobName));

send(B, { t: "start" }); // not the host
await sleep(300);
const notHost = B.errors.some((e) => e.code === "not_host");
send(A, { t: "start" });
await until(() => A.view !== null, 5000);
results.hostOnlyStart = notHost && A.view !== null;

// stale version and a client dareResult must be rejected
send(A, { t: "action", version: (A.view?.version ?? 0) + 7, action: { type: "roll" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "dareResult", winners: [0] } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "buyShares", company: "nope", shares: 1.5 } });
await sleep(500);
results.stale = A.errors.some((e) => e.code === "stale");
results.dareResultRejected = A.errors.some((e) => e.code === "host_only");
results.badActionRejected = A.errors.some((e) => e.code === "bad_action");

// the dare: A draws Rock, Paper, Shares and challenges the bot in seat 2
const hooksWanted = LOCAL || process.env.TEST_HOOKS === "1";
const hookAvailable = hooksWanted && await until(() => hookState === "challenged" || A.errors.some((e) => e.code === "bad_message"), 60000);
if (!hooksWanted || (A.errors.some((e) => e.code === "bad_message") && hookState !== "challenged")) {
  console.log("TEST_HOOKS is off on this server: dare check skipped");
  results.dare = !LOCAL;
} else {
  await until(() => A.dareEnds.length > 0, 90000);
  const start = A.dareStarts[0];
  const end = A.dareEnds[0];
  await until(() => A.view && A.view.pending?.kind !== "dare", 5000);
  const settled = A.stateEvents.some((e) => e.type === "dareEnd" && e.dareId === start?.dare.id);
  console.log("dare", start?.dare.kind, "participants", start?.dare.participants, "ticks seen", A.dareTicks, "inputs", A.dareInputs, "end", JSON.stringify(end), "spectator ticks (B)", B.dareTicks);
  results.dare = hookAvailable && !!start && start.dare.kind === "rps" && start.dare.participants.join() === "0,2" && A.dareInputs >= 1 && A.dareTicks > 3 && B.dareTicks > 3 &&
    !!end && end.dareId === start.dare.id && Array.isArray(end.winners) && settled && A.view.pending?.kind !== "dare";
}

// bots in the private game keep moving after the dare
const v0 = A.versions;
await until(() => A.versions >= v0 + 5, 30000);
results.privateProgress = A.versions >= v0 + 5;
const unexpected = [...A.errors, ...B.errors].filter((e) => !["stale", "host_only", "bad_action", "not_host"].includes(e.code));
results.noUnexpectedErrors = unexpected.length === 0;
if (unexpected.length) console.log("unexpected errors", unexpected);

// ---------------------------------------------------------------- 2. fresh quick play, bot-filled game
const idD = rid();
const fresh = await post("/quickplay", { playerId: idD, fresh: true, numPlayers: 4 });
const D = client(fresh.body.code, "Dee", idD, { auto: false });
await until(() => D.seat !== null && D.view !== null, 5000);
const finfo = (await get(`/rooms/${fresh.body.code}`)).body;
results.freshQuickplay = fresh.status === 200 && finfo.isPublic && finfo.status === "playing" && finfo.numPlayers === 4 && finfo.botLevel === undefined && finfo.seats.every((s) => s.botLevel === undefined) && D.seat !== null;
const statsWhile = await (await fetch(BASE + "/api/stats")).json();
results.statsCountsOnline = (statsWhile.games?.["some-up-ship"]?.playersOnline ?? 0) >= 1;
send(D, { t: "stand" }); // spectate an all-bot table
await until(() => D.seat === null, 3000);
const dv0 = D.view?.version ?? 0;
await until(() => (D.view?.version ?? 0) >= dv0 + 8, 40000);
const botEvents = new Set(D.stateEvents.filter((e) => e.type === "dice" || e.type === "move" || e.type === "turnStart").map((e) => e.seat));
console.log("bot-only game: versions", dv0, "->", D.view?.version, "seats seen moving", [...botEvents]);
results.botsMoving = D.seat === null && (D.view?.version ?? 0) >= dv0 + 8 && botEvents.size >= 1;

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
const g = stats.games?.["some-up-ship"];
results.stats = !!g && typeof g.joinable === "number" && typeof g.playersOnline === "number";
const lob = (await get("/lobby")).body;
results.lobby = typeof lob.joinable === "number" && typeof lob.playersOnline === "number";
const bad5 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 5 });
const badLv = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 2, botLevel: "godlike" });
const badQp = await post("/quickplay", { playerId: "x", fresh: true });
results.validation = bad5.status === 400 && badLv.status === 400 && badQp.status === 400 && (await get("/rooms/ZZZZZ")).status === 404 && (await get("/rooms/bad!")).status === 404;
console.log("stats", JSON.stringify(stats));

for (const c of [A, B, D, E, F]) c.ws.close();
const ok = Object.values(results).every(Boolean);
console.log(results);
console.log(ok ? "SMOKE OK" : "SMOKE FAILED");
process.exit(ok ? 0 : 1);
