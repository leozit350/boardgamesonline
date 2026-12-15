// Three Tiers smoke test against a running worker (BASE, default http://localhost:8787).
// Local runs: delete apps/worker/.wrangler first, then `npx wrangler dev`.
// Checks: private room create/join, name sanitizing, host-only start and config (variant, game length),
// stale version, client timeUp rejected, malformed actions rejected, two humans + a bot playing
// turns, a trade offered by one human and accepted by the other, the views never carrying the card
// decks or the RNG, bots moving in an all-bot fresh quick-play game (variant by player count),
// quick play joining a room with a human, /api/stats ("three-tiers"), /lobby and input validation.
// Prints SMOKE OK.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:8787";
const WS = BASE.replace(/^http/, "ws");
const API = BASE + "/api/three-tiers";
const rid = () => "smoke-" + Math.random().toString(36).slice(2, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms, step = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return true; await sleep(step); }
  return cond();
}

// Bundle the engine so the smoke clients can play with its bot (the engine is TypeScript source).
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = join(mkdtempSync(join(tmpdir(), "tiersmoke-")), "engine.mjs");
execFileSync(join(root, "node_modules/.bin/esbuild"), [join(root, "packages/three-tiers-engine/src/index.ts"), "--bundle", "--format=esm", `--outfile=${out}`, "--log-level=error"]);
const { chooseBotAction } = await import(out);

async function post(path, body) {
  const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}
async function get(path) {
  const r = await fetch(API + path);
  return { status: r.status, body: await r.json() };
}

/**
 * A WebSocket client. auto=true plays its decisions with the engine's normal bot, accepts every trade
 * offered to it, and offers one trade (`offerTo`) at the start of its first turn in which it owns a property.
 */
function client(code, name, playerId = rid(), opts = {}) {
  const c = {
    playerId, name, seat: null, view: null, room: null, errors: [], lastSent: -1, auto: opts.auto ?? true, offerTo: opts.offerTo ?? null,
    offered: false, stateEvents: [], leaks: [], nowSeen: 0,
    ws: new WebSocket(`${WS}/api/three-tiers/rooms/${code}/ws`),
  };
  c.ws.addEventListener("open", () => send(c, { t: "hello", playerId, name }));
  c.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === "welcome") { c.seat = m.you.seat; c.room = m.room; }
    else if (m.t === "room") { c.room = m.room; c.seat = m.youSeat; }
    else if (m.t === "error") { c.errors.push(m); if (!opts.quietErrors) console.log(name, "error", m.code, m.message); }
    else if (m.t === "state") {
      if (typeof m.now === "number") c.nowSeen++;
      c.view = m.view; c.stateEvents.push(...m.events);
      const raw = JSON.stringify(m);
      for (const k of ['"travelDeck"', '"stockDeck"', '"travelDiscard"', '"stockDiscard"', '"rngState"']) if (raw.includes(k)) c.leaks.push(k);
      act(c);
    }
  });
  return c;
}
const send = (c, msg) => c.ws.readyState === 1 && c.ws.send(JSON.stringify(msg));

function act(c) {
  const v = c.view;
  if (!c.auto || !v || v.viewer === null || v.phase !== "play" || !v.toAct.includes(v.viewer) || c.lastSent === v.version) return;
  c.lastSent = v.version;
  const p = v.pending;
  const me = v.viewer;
  if (p.kind === "deal") { send(c, { t: "action", version: v.version, action: { type: "accept" } }); return; }
  if (p.kind === "roll" && !v.turnRolled && c.offerTo !== null && !c.offered && v.deals === 0) {
    const mine = v.props.findIndex((x) => x.owner === me && !x.mortgaged);
    if (mine >= 0 && v.players[c.offerTo].alive) {
      c.offered = true;
      send(c, { t: "action", version: v.version, action: { type: "propose", deal: { to: c.offerTo, give: { deeds: [mine], cash: 0 }, get: { deeds: [], cash: 10 } } } });
      return;
    }
  }
  const a = chooseBotAction(v, "normal", Math.random);
  if (a) setTimeout(() => send(c, { t: "action", version: v.version, action: a }), 50 + Math.random() * 150);
}

const results = {};

// ---------------------------------------------------------------- 1. private room, two humans + a bot
const idA = rid();
const created = await post("/rooms", { playerId: idA, isPublic: false, numPlayers: 3, botLevel: "easy", variant: "standard", rounds: 40 });
if (created.status !== 200) throw new Error("create room failed " + created.status);
const code = created.body.code;
console.log("private room", code);
const A = client(code, "Alice", idA);
await until(() => A.seat !== null, 5000);
const idB = rid();
const B = client(code, "  Bob\u0007 the extremely long-named   player  ", idB);
await until(() => B.seat !== null, 5000);
let info = (await get(`/rooms/${code}`)).body;
const bobName = info.seats[1]?.name ?? "";
results.privateJoin = info.status === "lobby" && !info.isPublic && info.botLevel === "easy" && info.variant === "standard" && info.rounds === 40 && A.seat === 0 && B.seat === 1 && info.seats[2].kind === "bot" && info.hostId === idA;
results.nameSanitized = bobName.length > 0 && bobName.length <= 20 && !/[\u0000-\u001f]/.test(bobName);
A.offerTo = B.seat;

A.auto = false; B.auto = false; // hold still for the rejection checks
send(B, { t: "config", variant: "short" }); // not the host
send(A, { t: "config", variant: "giant" }); // not a variant
send(A, { t: "config", rounds: 7 }); // not an offered length
await sleep(300);
send(A, { t: "config", variant: "deluxe", rounds: 0 });
await until(() => A.room?.variant === "deluxe" && A.room?.rounds === 0, 3000);
const cfgOk = B.errors.some((e) => e.code === "not_host") && A.errors.filter((e) => e.code === "bad_config").length >= 2 && A.room?.variant === "deluxe" && A.room?.rounds === 0;
send(B, { t: "start" }); // not the host
await sleep(300);
const notHost = B.errors.filter((e) => e.code === "not_host").length >= 2;
send(A, { t: "start" });
await until(() => A.view !== null && B.view !== null, 5000);
results.hostOnlyConfigAndStart = cfgOk && notHost && A.view !== null && A.view.variant === "deluxe" && A.view.rounds === 0;
results.serverClock = A.nowSeen > 0;

send(A, { t: "action", version: (A.view?.version ?? 0) + 7, action: { type: "roll" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "timeUp" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "gamble", mult: 7 } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "elevator", level: 9 } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "propose", deal: { to: 1, give: { deeds: [999], cash: 0 }, get: { deeds: [], cash: 0 } } } });
await sleep(500);
results.stale = A.errors.some((e) => e.code === "stale");
results.timeUpRejected = A.errors.some((e) => e.code === "host_only");
results.badActionRejected = A.errors.filter((e) => e.code === "bad_action").length >= 3;
A.auto = true; B.auto = true;
act(A); act(B);

const dealDone = () => A.stateEvents.some((e) => e.type === "dealEnd" && e.result === "accepted" && e.from === A.seat && e.to === B.seat);
const turns = () => A.stateEvents.filter((e) => e.type === "turnStart").length;
await until(() => (dealDone() && turns() >= 10) || A.view?.phase === "gameOver", 240_000, 300);
console.log("private game: turns", turns(), "trade accepted", dealDone(), "version", A.view?.version);
results.dealAccepted = dealDone();
results.turnsPlayed = turns() >= 10;
results.diceAndMoves = A.stateEvents.some((e) => e.type === "dice") && A.stateEvents.some((e) => e.type === "move");
results.noSecretLeaks = A.leaks.length === 0 && B.leaks.length === 0;
const okCodes = ["stale", "host_only", "bad_action", "not_host", "bad_config", "bad_deal", "bad_level", "bad_stake", "not_your_turn"];
const unexpected = [...A.errors, ...B.errors].filter((e) => !okCodes.includes(e.code));
results.noUnexpectedErrors = unexpected.length === 0;
if (unexpected.length) console.log("unexpected errors", unexpected);

// ---------------------------------------------------------------- 2. fresh quick play, bot-filled game, spectator
const idD = rid();
const fresh = await post("/quickplay", { playerId: idD, fresh: true, numPlayers: 4 });
const D = client(fresh.body.code, "Dee", idD, { auto: false });
await until(() => D.seat !== null && D.view !== null, 5000);
const finfo = (await get(`/rooms/${fresh.body.code}`)).body;
results.freshQuickplay = fresh.status === 200 && finfo.isPublic && finfo.status === "playing" && finfo.numPlayers === 4 && finfo.variant === "deluxe" && finfo.rounds === 40 && finfo.botLevel === undefined && finfo.seats.every((s) => s.botLevel === undefined) && D.seat !== null;
const statsWhile = await (await fetch(BASE + "/api/stats")).json();
results.statsCountsOnline = (statsWhile.games?.["three-tiers"]?.playersOnline ?? 0) >= 1;
send(D, { t: "stand" });
await until(() => D.seat === null && D.view?.viewer === null, 3000);
const dv0 = D.view?.version ?? 0;
const rollers = () => new Set(D.stateEvents.filter((e) => e.type === "dice").map((e) => e.seat)).size;
await until(() => (D.view?.version ?? 0) >= dv0 + 20 && rollers() >= 2, 150_000);
const moving = new Set(D.stateEvents.filter((e) => e.type === "dice").map((e) => e.seat));
console.log("bot-only game: versions", dv0, "->", D.view?.version, "seats seen rolling", [...moving]);
results.botsMoving = D.seat === null && (D.view?.version ?? 0) >= dv0 + 20 && moving.size >= 2;
results.spectatorNoSecrets = D.leaks.length === 0;
const idS = rid();
const fresh3 = await post("/quickplay", { playerId: idS, fresh: true, numPlayers: 3 });
results.smallQuickplayIsStandard = (await get(`/rooms/${fresh3.body.code}`)).body.variant === "standard";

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
const g = stats.games?.["three-tiers"];
results.stats = !!g && typeof g.joinable === "number" && typeof g.playersOnline === "number";
const lob = (await get("/lobby")).body;
results.lobby = typeof lob.joinable === "number" && typeof lob.playersOnline === "number";
const bad1 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 1 });
const bad9 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 9 });
const ok8 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 8, variant: "short" });
const badLv = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, botLevel: "godlike" });
const badVariant = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, variant: "tiny" });
const badRounds = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, rounds: 13 });
const badQp = await post("/quickplay", { playerId: "x", fresh: true });
results.validation = bad1.status === 400 && bad9.status === 400 && ok8.status === 200 && badLv.status === 400 && badVariant.status === 400 && badRounds.status === 400 && badQp.status === 400 && (await get("/rooms/ZZZZZ")).status === 404 && (await get("/rooms/bad!")).status === 404;
console.log("stats", JSON.stringify(stats));

for (const c of [A, B, D, E, F]) c.ws.close();
const ok = Object.values(results).every(Boolean);
console.log(results);
console.log(ok ? "SMOKE OK" : "SMOKE FAILED");
process.exit(ok ? 0 : 1);
