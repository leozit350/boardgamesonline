// Art smoke test against a running worker (BASE, default http://localhost:8787).
// Local runs: delete apps/worker/.wrangler first, then `npx wrangler dev`.
// Checks: private room create/join, host-only start, stale version, client closeAuction rejected,
// malformed actions rejected, two humans + a bot playing several turns with live auctions in which
// the humans bid (racing bids with stale versions accepted inside one auction), the human views
// never carrying another player's secret value (or the deck / RNG), a spectator seeing no secret
// at all, bots moving in an all-bot fresh quick-play game, quick play joining a room with a human,
// /api/stats ("art"), /lobby and input validation. Prints SMOKE OK.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:8787";
const WS = BASE.replace(/^http/, "ws");
const API = BASE + "/api/art";
const rid = () => "smoke-" + Math.random().toString(36).slice(2, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms, step = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return true; await sleep(step); }
  return cond();
}

// Bundle the engine so the smoke clients can play with its bot (the engine is TypeScript source).
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = join(mkdtempSync(join(tmpdir(), "artsmoke-")), "engine.mjs");
execFileSync(join(root, "node_modules/.bin/esbuild"), [join(root, "packages/art-engine/src/index.ts"), "--bundle", "--format=esm", `--outfile=${out}`, "--log-level=error"]);
const { chooseBotAction, minBid } = await import(out);

async function post(path, body) {
  const r = await fetch(API + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}
async function get(path) {
  const r = await fetch(API + path);
  return { status: r.status, body: await r.json() };
}

/**
 * A WebSocket client. auto=true plays its own decisions with the engine's normal bot; in auctions it
 * bids the minimum while that stays under `bidCap`, then drops out.
 */
function client(code, name, playerId = rid(), opts = {}) {
  const c = {
    playerId, name, seat: null, view: null, room: null, errors: [], versions: 0, lastSent: -1, auto: opts.auto ?? true,
    bidCap: opts.bidCap ?? 300_000, stateEvents: [], leaks: [], owned: new Set(), bidsSent: 0, nowSeen: 0,
    ws: new WebSocket(`${WS}/api/art/rooms/${code}/ws`),
  };
  c.ws.addEventListener("open", () => send(c, { t: "hello", playerId, name }));
  c.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === "welcome") { c.seat = m.you.seat; c.room = m.room; }
    else if (m.t === "room") { c.room = m.room; c.seat = m.youSeat; }
    else if (m.t === "error") { c.errors.push(m); if (!opts.quietErrors) console.log(name, "error", m.code, m.message); }
    else if (m.t === "state") {
      if (typeof m.now === "number") c.nowSeen++;
      c.view = m.view; c.versions++; c.stateEvents.push(...m.events);
      audit(c, m);
      act(c);
    }
  });
  return c;
}
const send = (c, msg) => c.ws.readyState === 1 && c.ws.send(JSON.stringify(msg));

/** Secret check: a value is visible only for paintings the viewer owns or owned earlier (or at game over). */
function audit(c, m) {
  const v = m.view;
  const raw = JSON.stringify(m);
  for (const k of ['"deck"', '"knows"', '"rngState"']) if (raw.includes(k)) c.leaks.push(`key ${k}`);
  for (const e of m.events) {
    if (e.type === "gameStart" && v.viewer !== null) for (const p of e.paintings[v.viewer] ?? []) c.owned.add(p);
    if (e.type === "acquired" && e.seat === v.viewer) c.owned.add(e.painting);
  }
  if (v.viewer !== null) for (const p of v.players[v.viewer].paintings) c.owned.add(p.painting);
  if (v.phase === "gameOver") return;
  for (const p of v.players) {
    if (p.seat === v.viewer) continue;
    for (const h of p.paintings) {
      if (h.value !== null && (v.viewer === null || !c.owned.has(h.painting))) c.leaks.push(`seat ${p.seat} painting ${h.painting} value ${h.value} seen by ${v.viewer}`);
    }
  }
}

function act(c) {
  const v = c.view;
  if (!c.auto || !v || v.viewer === null || v.phase !== "play" || !v.toAct.includes(v.viewer) || c.lastSent === v.version) return;
  c.lastSent = v.version;
  const p = v.pending;
  if (p.kind === "auction") {
    const m = minBid(p.auction);
    const delay = 150 + Math.random() * 400;
    setTimeout(() => {
      // Deliberately sends the version seen when deciding: other bids may land first (racing).
      if (m <= c.bidCap && m <= v.players[v.viewer].cash) { c.bidsSent++; send(c, { t: "action", version: v.version, action: { type: "bid", amount: m } }); }
      else send(c, { t: "action", version: v.version, action: { type: "pass" } });
    }, delay);
    return;
  }
  send(c, { t: "action", version: v.version, action: chooseBotAction(v, "normal", Math.random) });
}

const results = {};

// ---------------------------------------------------------------- 1. private room, two humans + a bot
const idA = rid();
const created = await post("/rooms", { playerId: idA, isPublic: false, numPlayers: 3, botLevel: "easy" });
if (created.status !== 200) throw new Error("create room failed " + created.status);
const code = created.body.code;
console.log("private room", code);
const A = client(code, "Alice", idA, { bidCap: 400_000 });
await until(() => A.seat !== null, 5000);
const idB = rid();
const B = client(code, "  Bob\u0007 the extremely long-named   player  ", idB, { bidCap: 350_000 });
await until(() => B.seat !== null, 5000);
const info = (await get(`/rooms/${code}`)).body;
const bobName = info.seats[1]?.name ?? "";
results.privateJoin = info.status === "lobby" && !info.isPublic && info.botLevel === "easy" && A.seat === 0 && B.seat === 1 && info.seats[2].kind === "bot" && info.hostId === idA;
results.nameSanitized = bobName.length > 0 && bobName.length <= 20 && !/[\u0000-\u001f]/.test(bobName);

A.auto = false; B.auto = false; // hold still for the rejection checks
send(B, { t: "start" }); // not the host
await sleep(300);
const notHost = B.errors.some((e) => e.code === "not_host");
send(A, { t: "start" });
await until(() => A.view !== null && B.view !== null, 5000);
results.hostOnlyStart = notHost && A.view !== null;
results.serverClock = A.nowSeen > 0;

send(A, { t: "action", version: (A.view?.version ?? 0) + 7, action: { type: "roll" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "closeAuction" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "bid", amount: 1.5 } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "sell", painting: 99 } });
await sleep(500);
results.stale = A.errors.some((e) => e.code === "stale");
results.closeAuctionRejected = A.errors.some((e) => e.code === "host_only");
results.badActionRejected = A.errors.filter((e) => e.code === "bad_action").length >= 2;
A.auto = true; B.auto = true;
act(A); act(B);

// play until several auctions ended and both humans have bid in at least one of them
const auctionsWithBids = () => {
  const ends = A.stateEvents.filter((e) => e.type === "auctionEnd").map((e) => e.auctionId);
  const bidders = new Map();
  for (const e of A.stateEvents) if (e.type === "bid") { if (!bidders.has(e.auctionId)) bidders.set(e.auctionId, new Set()); bidders.get(e.auctionId).add(e.seat); }
  return { ends, bidders };
};
const humanBid = (seat) => { const { ends, bidders } = auctionsWithBids(); return ends.some((id) => bidders.get(id)?.has(seat)); };
const bothBid = () => { const { ends, bidders } = auctionsWithBids(); return ends.some((id) => bidders.get(id)?.has(A.seat) && bidders.get(id)?.has(B.seat)); };
await until(() => (humanBid(A.seat) && humanBid(B.seat) && bothBid() && auctionsWithBids().ends.length >= 3) || A.view?.phase === "gameOver", 180_000, 300);
const { ends } = auctionsWithBids();
const turns = A.stateEvents.filter((e) => e.type === "turnStart").length;
const wonByHuman = A.stateEvents.filter((e) => e.type === "auctionEnd" && (e.winner === A.seat || e.winner === B.seat)).length;
console.log("private game: turns", turns, "auctions ended", ends.length, "won by humans", wonByHuman, "bids sent A/B", A.bidsSent, B.bidsSent, "version", A.view?.version);
results.auctionsPlayed = ends.length >= 3;
results.humanBidInAuction = humanBid(A.seat) && humanBid(B.seat);
results.bothHumansBidSameAuction = bothBid();
results.turnsPlayed = turns >= 4;
results.noSecretLeaks = A.leaks.length === 0 && B.leaks.length === 0;
if (!results.noSecretLeaks) console.log("leaks", A.leaks.slice(0, 5), B.leaks.slice(0, 5));
// allowed races: a bid that no longer beats the high bid, an auction that closed under us
const okCodes = ["stale", "host_only", "bad_action", "not_host", "bid_too_low", "already_high", "auction_over", "passed"];
const unexpected = [...A.errors, ...B.errors].filter((e) => !okCodes.includes(e.code));
results.noUnexpectedErrors = unexpected.length === 0;
if (unexpected.length) console.log("unexpected errors", unexpected);

// ---------------------------------------------------------------- 2. fresh quick play, bot-filled game, spectator sees no secrets
const idD = rid();
const fresh = await post("/quickplay", { playerId: idD, fresh: true, numPlayers: 4 });
const D = client(fresh.body.code, "Dee", idD, { auto: false });
await until(() => D.seat !== null && D.view !== null, 5000);
const finfo = (await get(`/rooms/${fresh.body.code}`)).body;
results.freshQuickplay = fresh.status === 200 && finfo.isPublic && finfo.status === "playing" && finfo.numPlayers === 4 && finfo.botLevel === undefined && finfo.seats.every((s) => s.botLevel === undefined) && D.seat !== null;
const statsWhile = await (await fetch(BASE + "/api/stats")).json();
results.statsCountsOnline = (statsWhile.games?.art?.playersOnline ?? 0) >= 1;
send(D, { t: "stand" }); // spectate an all-bot table
await until(() => D.seat === null && D.view?.viewer === null, 3000);
D.leaks = [];
const dv0 = D.view?.version ?? 0;
await until(() => (D.view?.version ?? 0) >= dv0 + 10, 60000);
const moving = new Set(D.stateEvents.filter((e) => e.type === "dice").map((e) => e.seat));
const botAuctions = D.stateEvents.filter((e) => e.type === "auctionEnd").length;
console.log("bot-only game: versions", dv0, "->", D.view?.version, "seats seen rolling", [...moving], "auctions", botAuctions);
results.botsMoving = D.seat === null && (D.view?.version ?? 0) >= dv0 + 10 && moving.size >= 1;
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
const g = stats.games?.art;
results.stats = !!g && typeof g.joinable === "number" && typeof g.playersOnline === "number";
const lob = (await get("/lobby")).body;
results.lobby = typeof lob.joinable === "number" && typeof lob.playersOnline === "number";
const bad2 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 2 });
const bad7 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 7 });
const badLv = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, botLevel: "godlike" });
const badQp = await post("/quickplay", { playerId: "x", fresh: true });
results.validation = bad2.status === 400 && bad7.status === 400 && badLv.status === 400 && badQp.status === 400 && (await get("/rooms/ZZZZZ")).status === 404 && (await get("/rooms/bad!")).status === 404;
console.log("stats", JSON.stringify(stats));

for (const c of [A, B, D, E, F]) c.ws.close();
const ok = Object.values(results).every(Boolean);
console.log(results);
console.log(ok ? "SMOKE OK" : "SMOKE FAILED");
process.exit(ok ? 0 : 1);
