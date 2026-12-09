// Skyline smoke test against a running worker (BASE, default http://localhost:8787).
// Local runs: delete apps/worker/.wrangler first, then `npx wrangler dev`.
// Checks: private room create/join, name sanitizing, host-only start and config (game length),
// stale version, client timeUp rejected, malformed actions rejected, two humans + a bot playing
// turns with live auctions in which both humans bid (racing bids with stale versions accepted
// inside one auction), a deal offered by one human and accepted by the other, the views never
// carrying the card deck or the RNG, bots moving in an all-bot fresh quick-play game, quick play
// joining a room with a human, /api/stats ("skyline"), /lobby and input validation. Prints SMOKE OK.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.BASE ?? "http://localhost:8787";
const WS = BASE.replace(/^http/, "ws");
const API = BASE + "/api/skyline";
const rid = () => "smoke-" + Math.random().toString(36).slice(2, 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(cond, ms, step = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (cond()) return true; await sleep(step); }
  return cond();
}

// Bundle the engine so the smoke clients can play with its bot (the engine is TypeScript source).
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const out = join(mkdtempSync(join(tmpdir(), "skysmoke-")), "engine.mjs");
execFileSync(join(root, "node_modules/.bin/esbuild"), [join(root, "packages/skyline-engine/src/index.ts"), "--bundle", "--format=esm", `--outfile=${out}`, "--log-level=error"]);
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
 * A WebSocket client. auto=true plays its decisions with the engine's normal bot; in auctions it bids
 * the minimum while that stays under `bidCap`, then drops out. It accepts every deal offered to it,
 * and offers one deal (`offerTo`) in its first build phase that owns a district.
 */
function client(code, name, playerId = rid(), opts = {}) {
  const c = {
    playerId, name, seat: null, view: null, room: null, errors: [], lastSent: -1, auto: opts.auto ?? true, offerTo: opts.offerTo ?? null,
    offered: false, bidCap: opts.bidCap ?? 1_500_000, stateEvents: [], leaks: [], bidsSent: 0, nowSeen: 0,
    ws: new WebSocket(`${WS}/api/skyline/rooms/${code}/ws`),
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
      for (const k of ['"deck"', '"rngState"']) if (raw.includes(k)) c.leaks.push(k);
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
  if (p.kind === "auction") {
    const m = minBid(p.auction);
    setTimeout(() => {
      // Deliberately sends the version seen when deciding: other bids may land first (racing).
      if (m <= c.bidCap && m <= v.players[me].cash) { c.bidsSent++; send(c, { t: "action", version: v.version, action: { type: "bid", amount: m + 40_000 } }); }
      else send(c, { t: "action", version: v.version, action: { type: "pass" } });
    }, 150 + Math.random() * 400);
    return;
  }
  // Humans send every district they land on to auction, so auctions come up often enough.
  if (p.kind === "buyOffer") { send(c, { t: "action", version: v.version, action: { type: "decline" } }); return; }
  if (p.kind === "deal") { send(c, { t: "action", version: v.version, action: { type: "accept" } }); return; }
  if (p.kind === "build" && c.offerTo !== null && !c.offered && v.roll.deals === 0) {
    const mine = v.districts.findIndex((x) => x.owner === me && !x.mortgaged);
    if (mine >= 0 && v.players[c.offerTo].alive) {
      c.offered = true;
      send(c, { t: "action", version: v.version, action: { type: "propose", deal: { to: c.offerTo, give: { districts: [mine], cash: 0 }, get: { districts: [], cash: 10_000 } } } });
      return;
    }
  }
  send(c, { t: "action", version: v.version, action: chooseBotAction(v, "normal", Math.random) });
}

const results = {};

// ---------------------------------------------------------------- 1. private room, two humans + a bot
const idA = rid();
const created = await post("/rooms", { playerId: idA, isPublic: false, numPlayers: 3, botLevel: "easy", rounds: 30 });
if (created.status !== 200) throw new Error("create room failed " + created.status);
const code = created.body.code;
console.log("private room", code);
const A = client(code, "Alice", idA, { bidCap: 2_000_000 });
await until(() => A.seat !== null, 5000);
const idB = rid();
const B = client(code, "  Bob\u0007 the extremely long-named   player  ", idB, { bidCap: 1_800_000 });
await until(() => B.seat !== null, 5000);
let info = (await get(`/rooms/${code}`)).body;
const bobName = info.seats[1]?.name ?? "";
results.privateJoin = info.status === "lobby" && !info.isPublic && info.botLevel === "easy" && info.rounds === 30 && A.seat === 0 && B.seat === 1 && info.seats[2].kind === "bot" && info.hostId === idA;
results.nameSanitized = bobName.length > 0 && bobName.length <= 20 && !/[\u0000-\u001f]/.test(bobName);
A.offerTo = B.seat;

A.auto = false; B.auto = false; // hold still for the rejection checks
send(B, { t: "config", rounds: 10 }); // not the host
send(A, { t: "config", rounds: 7 }); // not an offered length
await sleep(300);
send(A, { t: "config", rounds: 0 });
await until(() => A.room?.rounds === 0, 3000);
const cfgOk = B.errors.some((e) => e.code === "not_host") && A.errors.some((e) => e.code === "bad_config") && A.room?.rounds === 0;
send(B, { t: "start" }); // not the host
await sleep(300);
const notHost = B.errors.filter((e) => e.code === "not_host").length >= 2;
send(A, { t: "start" });
await until(() => A.view !== null && B.view !== null, 5000);
results.hostOnlyConfigAndStart = cfgOk && notHost && A.view !== null && A.view.rounds === 0;
results.serverClock = A.nowSeen > 0;

send(A, { t: "action", version: (A.view?.version ?? 0) + 7, action: { type: "roll" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "timeUp" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "bid", amount: 1.5 } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "plan", district: 3, piece: "volcano" } });
send(A, { t: "action", version: A.view?.version ?? 0, action: { type: "propose", deal: { to: 1, give: { districts: [99], cash: 0 }, get: { districts: [], cash: 0 } } } });
await sleep(500);
results.stale = A.errors.some((e) => e.code === "stale");
results.timeUpRejected = A.errors.some((e) => e.code === "host_only");
results.badActionRejected = A.errors.filter((e) => e.code === "bad_action").length >= 3;
A.auto = true; B.auto = true;
act(A); act(B);

const auctionsWithBids = () => {
  const ends = A.stateEvents.filter((e) => e.type === "auctionEnd").map((e) => e.auctionId);
  const bidders = new Map();
  for (const e of A.stateEvents) if (e.type === "bid") { if (!bidders.has(e.auctionId)) bidders.set(e.auctionId, new Set()); bidders.get(e.auctionId).add(e.seat); }
  return { ends, bidders };
};
const humanBid = (seat) => { const { ends, bidders } = auctionsWithBids(); return ends.some((id) => bidders.get(id)?.has(seat)); };
const dealDone = () => A.stateEvents.some((e) => e.type === "dealEnd" && e.result === "accepted" && e.from === A.seat && e.to === B.seat);
const turns = () => A.stateEvents.filter((e) => e.type === "turnStart").length;
await until(() => (humanBid(A.seat) && humanBid(B.seat) && auctionsWithBids().ends.length >= 2 && dealDone() && turns() >= 6) || A.view?.phase === "gameOver", 300_000, 300);
const { ends } = auctionsWithBids();
console.log("private game: turns", turns(), "auctions ended", ends.length, "bids sent A/B", A.bidsSent, B.bidsSent, "deal accepted", dealDone(), "version", A.view?.version);
results.auctionsPlayed = ends.length >= 2;
results.humanBidInAuction = humanBid(A.seat) && humanBid(B.seat);
results.dealAccepted = dealDone();
results.turnsPlayed = turns() >= 6;
results.built = A.stateEvents.some((e) => e.type === "buildRoll");
results.noSecretLeaks = A.leaks.length === 0 && B.leaks.length === 0;
const okCodes = ["stale", "host_only", "bad_action", "not_host", "bad_config", "bid_too_low", "already_high", "auction_over", "passed", "not_eligible"];
const unexpected = [...A.errors, ...B.errors].filter((e) => !okCodes.includes(e.code));
results.noUnexpectedErrors = unexpected.length === 0;
if (unexpected.length) console.log("unexpected errors", unexpected);

// ---------------------------------------------------------------- 2. fresh quick play, bot-filled game, spectator
const idD = rid();
const fresh = await post("/quickplay", { playerId: idD, fresh: true, numPlayers: 4 });
const D = client(fresh.body.code, "Dee", idD, { auto: false });
await until(() => D.seat !== null && D.view !== null, 5000);
const finfo = (await get(`/rooms/${fresh.body.code}`)).body;
results.freshQuickplay = fresh.status === 200 && finfo.isPublic && finfo.status === "playing" && finfo.numPlayers === 4 && finfo.botLevel === undefined && finfo.seats.every((s) => s.botLevel === undefined) && D.seat !== null;
const statsWhile = await (await fetch(BASE + "/api/stats")).json();
results.statsCountsOnline = (statsWhile.games?.skyline?.playersOnline ?? 0) >= 1;
send(D, { t: "stand" });
await until(() => D.seat === null && D.view?.viewer === null, 3000);
const dv0 = D.view?.version ?? 0;
// Auctions run a fixed 50 s clock even between bots, so allow a couple of them.
const rollers = () => new Set(D.stateEvents.filter((e) => e.type === "dice").map((e) => e.seat)).size;
await until(() => (D.view?.version ?? 0) >= dv0 + 15 && rollers() >= 2, 150000);
const moving = new Set(D.stateEvents.filter((e) => e.type === "dice").map((e) => e.seat));
console.log("bot-only game: versions", dv0, "->", D.view?.version, "seats seen rolling", [...moving]);
results.botsMoving = D.seat === null && (D.view?.version ?? 0) >= dv0 + 15 && moving.size >= 2;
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
const g = stats.games?.skyline;
results.stats = !!g && typeof g.joinable === "number" && typeof g.playersOnline === "number";
const lob = (await get("/lobby")).body;
results.lobby = typeof lob.joinable === "number" && typeof lob.playersOnline === "number";
const bad1 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 1 });
const bad7 = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 7 });
const badLv = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, botLevel: "godlike" });
const badRounds = await post("/rooms", { playerId: rid(), isPublic: false, numPlayers: 3, rounds: 13 });
const badQp = await post("/quickplay", { playerId: "x", fresh: true });
results.validation = bad1.status === 400 && bad7.status === 400 && badLv.status === 400 && badRounds.status === 400 && badQp.status === 400 && (await get("/rooms/ZZZZZ")).status === 404 && (await get("/rooms/bad!")).status === 404;
console.log("stats", JSON.stringify(stats));

for (const c of [A, B, D, E, F]) c.ws.close();
const ok = Object.values(results).every(Boolean);
console.log(results);
console.log(ok ? "SMOKE OK" : "SMOKE FAILED");
process.exit(ok ? 0 : 1);
