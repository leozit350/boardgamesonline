import { describe, expect, it } from "vitest";
import {
  AUCTION_MS, DEAL_MS, DISTRICTS, DISTRICT_SPACE, GO_WAGE, GROUP_DISTRICTS, HOST, LOCKUP_FINE, LOCKUP_SPACE, LUCKY_CARDS, STADIUM_INCOME,
  STARTING_CASH, SUPPLY, applyAction, createGame, isLegal, rentValue, viewFor, worth, type Action, type GameState,
} from "../src";
import { T0, act, checkInvariants, fresh, landOn, own, rollFrom, rngFor, setup } from "./helpers";

const CLOCK = 16; // Clocktower Way: the district with the known real numbers
const M = 1_000_000;
const k = 1_000;
const sp = (d: number) => DISTRICT_SPACE[d];
/** Set a seat's cash, keeping the bank ledger balanced. */
const cash = (c: GameState, seat: number, v: number) => { c.ledger.bankReceived += c.players[seat].cash - v; c.players[seat].cash = v; };
const err = (s: GameState, seat: number, a: Action, now = T0) => {
  try { applyAction(s, seat, a, now); return null; } catch (e) { return (e as { code: string }).code; }
};
/** Put the player on turn into their build phase with `blocks` allowance. */
function buildPhase(s: GameState, blocks = 0, railroads = 0): GameState {
  return setup(s, (c) => {
    c.pending = { kind: "build", seat: c.turn };
    c.roll = { pressed: blocks > 0 || railroads > 0, result: null, blocksLeft: blocks, railroadsLeft: railroads, deals: 0 };
  });
}

describe("setup and data", () => {
  it("starts everyone on Start with 37.7M and a shuffled 25-card deck", () => {
    const s = fresh(4, 3);
    expect(s.players.every((p) => p.cash === STARTING_CASH && p.pos === 0)).toBe(true);
    expect(STARTING_CASH).toBe(37_700_000);
    expect(s.deck.length).toBe(25);
    expect(LUCKY_CARDS.length).toBe(25);
    expect(DISTRICTS.length).toBe(22);
    expect(GROUP_DISTRICTS.length).toBe(8);
    expect(s.pending).toEqual({ kind: "roll", seat: s.turn });
    checkInvariants(s);
  });
  it("rejects bad configs", () => {
    expect(() => createGame({ numPlayers: 1, seed: 1 })).toThrow();
    expect(() => createGame({ numPlayers: 7, seed: 1 })).toThrow();
    expect(() => createGame({ numPlayers: 3, seed: 1.5 })).toThrow();
  });
  it("the known district has the published numbers", () => {
    const d = DISTRICTS[CLOCK];
    expect([d.price, d.land, d.resCost, d.indCost, d.skyscraper, d.rent[0], d.rent[7]]).toEqual([2.8 * M, 240 * k, 1.5 * M, 3 * M, 4 * M, 1.2 * M, 15 * M]);
  });
});

describe("rent value", () => {
  const base = own(fresh(), 0, CLOCK);
  it("land rent, block rent, up to 8 blocks", () => {
    expect(rentValue(base, CLOCK)).toBe(240 * k);
    expect(rentValue(setup(base, (c) => { c.districts[CLOCK].res = 1; }), CLOCK)).toBe(1.2 * M);
    expect(rentValue(setup(base, (c) => { c.districts[CLOCK].res = 3; c.districts[CLOCK].ind = 5; }), CLOCK)).toBe(15 * M);
  });
  it("a hazard makes residential blocks worthless (industrial still count)", () => {
    const s = setup(base, (c) => { const x = c.districts[CLOCK]; x.res = 2; x.ind = 4; x.hazard = "power"; });
    expect(rentValue(s, CLOCK)).toBe(DISTRICTS[CLOCK].rent[3]);
    const onlyRes = setup(base, (c) => { const x = c.districts[CLOCK]; x.res = 5; x.hazard = "dump"; });
    expect(rentValue(onlyRes, CLOCK)).toBe(240 * k);
  });
  it("a skyscraper doubles its whole group; the tower doubles all; never both", () => {
    const g = GROUP_DISTRICTS[DISTRICTS[CLOCK].group];
    const s = setup(own(base, 0, ...g), (c) => { c.districts[CLOCK].res = 1; c.districts[g[0]].skyscraper = true; });
    expect(rentValue(s, CLOCK)).toBe(2.4 * M);
    expect(rentValue(s, g[1])).toBe(DISTRICTS[g[1]].land * 2);
    const t = setup(s, (c) => { c.districts[0].owner = 0; c.districts[0].tower = true; });
    expect(rentValue(t, CLOCK)).toBe(2.4 * M);
    expect(rentValue(t, 0)).toBe(DISTRICTS[0].land * 2);
  });
});

describe("landing on districts", () => {
  it("buy at the printed price", () => {
    let s = landOn(fresh(), sp(CLOCK));
    const seat = s.turn;
    expect(s.pending).toMatchObject({ kind: "buyOffer", district: CLOCK, price: 2.8 * M });
    s = act(s, seat, { type: "buy" });
    expect(s.districts[CLOCK].owner).toBe(seat);
    expect(s.players[seat].cash).toBe(STARTING_CASH - 2.8 * M);
    expect(s.pending).toEqual({ kind: "build", seat });
    checkInvariants(s);
  });
  it("declining opens a 50 s live auction everyone may bid in; the high bid wins at the bell", () => {
    let s = landOn(fresh(), sp(CLOCK));
    const seat = s.turn;
    s = act(s, seat, { type: "decline" });
    expect(s.pending?.kind).toBe("auction");
    const a = (s.pending as { auction: { endsAt: number; eligible: number[] } }).auction;
    expect(a.endsAt).toBe(T0 + AUCTION_MS);
    expect(a.eligible.length).toBe(3);
    expect(err(s, seat, { type: "bid", amount: 5_000 })).toBe("bid_too_low");
    expect(err(s, seat, { type: "bid", amount: STARTING_CASH + 1 })).toBe("cash");
    s = act(s, seat, { type: "bid", amount: 10_000 }, T0 + 1000);
    const o = (seat + 1) % 3;
    expect(err(s, o, { type: "bid", amount: 15_000 })).toBe("bid_too_low");
    s = act(s, o, { type: "bid", amount: 1 * M }, T0 + 2000);
    // bids do not extend the clock
    expect((s.pending as { auction: { endsAt: number } }).auction.endsAt).toBe(T0 + AUCTION_MS);
    expect(err(s, HOST, { type: "timeUp" }, T0 + AUCTION_MS - 1)).toBe("too_early");
    expect(err(s, o, { type: "timeUp" }, T0 + AUCTION_MS)).toBe("host_only");
    s = act(s, HOST, { type: "timeUp" }, T0 + AUCTION_MS);
    expect(s.districts[CLOCK].owner).toBe(o);
    expect(s.players[o].cash).toBe(STARTING_CASH - 1 * M);
    expect(s.pending).toEqual({ kind: "build", seat });
    checkInvariants(s);
  });
  it("an auction ends early when everyone else passes; with no bids the district stays unowned", () => {
    let s = act(landOn(fresh(), sp(CLOCK)), 0, { type: "decline" });
    const seats = [0, 1, 2];
    for (const x of seats) s = act(s, x, { type: "pass" });
    expect(s.districts[CLOCK].owner).toBeNull();
    expect(s.pending?.kind).toBe("build");
  });
  it("cannot afford: straight to auction", () => {
    const s = landOn(setup(fresh(), (c) => { cash(c, c.turn, 100 * k); }), sp(CLOCK));
    expect(s.pending?.kind).toBe("auction");
  });
  it("pays rent to the owner", () => {
    let s = fresh();
    const seat = s.turn, o = (seat + 1) % 3;
    s = setup(own(s, o, CLOCK), (c) => { c.districts[CLOCK].res = 2; });
    s = landOn(s, sp(CLOCK));
    expect(s.players[seat].cash).toBe(STARTING_CASH - DISTRICTS[CLOCK].rent[1]);
    expect(s.players[o].cash).toBe(STARTING_CASH + DISTRICTS[CLOCK].rent[1]);
    checkInvariants(s);
  });
  it("no rent on a mortgaged district", () => {
    let s = fresh();
    s = setup(own(s, 1, CLOCK), (c) => { c.districts[CLOCK].mortgaged = 240 * k; c.turn = 0; c.pending = { kind: "roll", seat: 0 }; });
    s = landOn(s, sp(CLOCK));
    expect(s.players[0].cash).toBe(STARTING_CASH);
  });
});

describe("passing Start, stadiums", () => {
  it("wage when passing Start, plus 1M per stadium", () => {
    let s = setup(fresh(), (c) => { c.turn = 0; c.pending = { kind: "roll", seat: 0 }; c.districts[0].owner = 0; c.districts[1].owner = 0; c.districts[0].stadium = true; c.supply.stadiums = 1; });
    s = rollFrom(s, 38, 2, 3);
    expect(s.players[0].pos).toBe(3);
    expect(s.players[0].cash).toBe(STARTING_CASH + GO_WAGE + STADIUM_INCOME);
  });
  it("stadium needs two districts of a colour, one per group, only two in the game", () => {
    let s = buildPhase(setup(fresh(), (c) => { c.turn = 0; }));
    s = own(s, 0, 2);
    expect(err(s, 0, { type: "special", district: 2, kind: "stadium" })).toBe("need_two");
    s = own(s, 0, 3, 5, 6, 8, 9);
    s = act(s, 0, { type: "special", district: 2, kind: "stadium" });
    expect(s.players[0].cash).toBe(STARTING_CASH - 2 * M);
    expect(err(s, 0, { type: "special", district: 3, kind: "stadium" })).toBe("one_per_group");
    s = act(s, 0, { type: "special", district: 5, kind: "stadium" });
    expect(err(s, 0, { type: "special", district: 8, kind: "stadium" })).toBe("none_left");
    checkInvariants(s);
  });
});

describe("building", () => {
  const g = GROUP_DISTRICTS[DISTRICTS[CLOCK].group];
  it("the Build button works once per roll and sets the allowance", () => {
    let s = buildPhase(own(setup(fresh(), (c) => { c.turn = 0; }), 0, CLOCK));
    expect(err(s, 0, { type: "build", district: CLOCK, res: 1, ind: 0 })).toBe("allowance");
    s = act(s, 0, { type: "pressBuild" });
    expect(s.roll.pressed).toBe(true);
    expect(s.roll.blocksLeft + s.roll.railroadsLeft).toBeGreaterThan(0);
    expect(err(s, 0, { type: "pressBuild" })).toBe("pressed");
  });
  it("builds residential and industrial blocks at the card price, at most 8 per district", () => {
    let s = buildPhase(own(setup(fresh(), (c) => { c.turn = 0; }), 0, CLOCK), 3);
    s = act(s, 0, { type: "build", district: CLOCK, res: 1, ind: 2 });
    expect(s.players[0].cash).toBe(STARTING_CASH - 1.5 * M - 6 * M);
    expect(s.districts[CLOCK]).toMatchObject({ res: 1, ind: 2 });
    expect(err(s, 0, { type: "build", district: CLOCK, res: 1, ind: 0 })).toBe("allowance");
    s = setup(s, (c) => { c.districts[CLOCK].res = 7; c.roll.blocksLeft = 3; });
    expect(err(s, 0, { type: "build", district: CLOCK, res: 1, ind: 0 })).toBe("max_blocks");
    expect(err(s, 0, { type: "build", district: 0, res: 1, ind: 0 })).toBe("not_owner");
  });
  it("skyscraper needs the full group; tower needs two full groups and costs 7M", () => {
    let s = buildPhase(own(setup(fresh(), (c) => { c.turn = 0; }), 0, g[0], g[1]));
    expect(err(s, 0, { type: "special", district: g[0], kind: "skyscraper" })).toBe("need_group");
    s = own(s, 0, g[2]);
    s = act(s, 0, { type: "special", district: g[0], kind: "skyscraper" });
    expect(s.players[0].cash).toBe(STARTING_CASH - 4 * M);
    expect(err(s, 0, { type: "special", district: g[1], kind: "skyscraper" })).toBe("one_per_group");
    expect(err(s, 0, { type: "special", district: g[0], kind: "tower" })).toBe("need_two_groups");
    s = own(s, 0, 0, 1);
    expect(err(s, 0, { type: "special", district: 5, kind: "tower" })).toBe("not_owner");
    s = act(s, 0, { type: "special", district: 0, kind: "tower" });
    expect(s.players[0].cash).toBe(STARTING_CASH - 11 * M);
    expect(rentValue(s, 0)).toBe(DISTRICTS[0].land * 2);
    expect(rentValue(s, CLOCK)).toBe(DISTRICTS[CLOCK].land * 2); // skyscraper + tower: still only x2
    checkInvariants(s);
  });
  it("railroad from the Build button goes on any district", () => {
    let s = buildPhase(setup(fresh(), (c) => { c.turn = 0; }), 0, 1);
    s = act(s, 0, { type: "railroad", district: 5 });
    expect(s.districts[5].railroad).toBe(true);
    expect(s.supply.railroads).toBe(SUPPLY.railroads - 1);
    expect(err(s, 0, { type: "railroad", district: 6 })).toBe("allowance");
  });
});

describe("planning permission, hazards and bonus buildings", () => {
  const plan = (seat: number) => (s: GameState) => { s.turn = seat; s.pending = { kind: "planning", seat, pieces: ["dump", "power", "sewage", "prison", "school", "park", "waterTower", "windFarm"], anyOwner: false }; };
  it("bonus on own or unowned, hazard on a rival's or unowned; each blocks the other", () => {
    let s = setup(own(fresh(), 1, 5), plan(0));
    s = own(s, 0, 6);
    expect(err(s, 0, { type: "plan", district: 6, piece: "prison" })).toBe("bad_plan");
    expect(err(s, 0, { type: "plan", district: 5, piece: "school" })).toBe("bad_plan");
    const a = act(s, 0, { type: "plan", district: 5, piece: "prison" });
    expect(a.districts[5].hazard).toBe("prison");
    expect(a.pending?.kind).toBe("build");
    expect(err(setup(a, plan(1)), 1, { type: "plan", district: 5, piece: "park" })).toBe("bad_plan"); // hazard blocks bonus
    const b = act(s, 0, { type: "plan", district: 6, piece: "school" });
    expect(err(setup(b, plan(1)), 1, { type: "plan", district: 6, piece: "dump" })).toBe("bad_plan"); // bonus blocks hazard
    expect(isLegal(s, 0, { type: "plan", district: 7, piece: "dump" }, T0)).toBe(true); // unowned
    expect(isLegal(s, 0, { type: "plan", district: 7, piece: "windFarm" }, T0)).toBe(true);
  });
  it("removing a hazard costs 500k per hazard block", () => {
    let s = buildPhase(setup(own(fresh(), 0, 5), (c) => { c.turn = 0; c.districts[5].hazard = "prison"; c.supply.hazards.prison--; }));
    s = act(s, 0, { type: "removeHazard", district: 5 });
    expect(s.players[0].cash).toBe(STARTING_CASH - 2 * M);
    expect(s.districts[5].hazard).toBeNull();
    checkInvariants(s);
  });
  it("a planning permission space offers its own hazard and bonus building", () => {
    let s = own(fresh(), 1, 5);
    s = landOn(s, 5); // rubbish dump or park
    expect(s.pending).toMatchObject({ kind: "planning", pieces: ["dump", "park"], anyOwner: false });
    expect(err(s, 0, { type: "plan", district: 5, piece: "prison" })).toBe("bad_plan");
    expect(act(s, 0, { type: "plan", district: 5, piece: "dump" }).districts[5].hazard).toBe("dump");
  });
});

describe("special spaces", () => {
  it("industry tax only for owners of industrial blocks", () => {
    let s = rollFrom(fresh(), 1, 1, 2);
    expect(s.players[s.turn].cash).toBe(STARTING_CASH);
    s = fresh();
    s = setup(own(s, s.turn, CLOCK), (c) => { c.districts[CLOCK].ind = 1; });
    s = rollFrom(s, 1, 1, 2);
    expect(s.players[s.turn].cash).toBe(STARTING_CASH - 2 * M);
  });
  it("the rest stop hands over the rent pass, which cancels one rent payment", () => {
    let s = setup(fresh(), (c) => { c.turn = 0; c.pending = { kind: "roll", seat: 0 }; c.rentPass = 2; });
    s = landOn(s, 20);
    expect(s.rentPass).toBe(0);
    s = setup(own(s, 1, CLOCK), (c) => { c.pending = { kind: "roll", seat: 0 }; c.districts[CLOCK].res = 4; });
    s = landOn(s, sp(CLOCK));
    expect(s.pending).toMatchObject({ kind: "rentDue", to: 1, amount: DISTRICTS[CLOCK].rent[3] });
    const paid = act(s, 0, { type: "payRent" });
    expect(paid.players[1].cash).toBe(STARTING_CASH + DISTRICTS[CLOCK].rent[3]);
    expect(paid.rentPass).toBe(0);
    const used = act(s, 0, { type: "usePass" });
    expect(used.players[0].cash).toBe(STARTING_CASH);
    expect(used.rentPass).toBeNull();
  });
  it("auction space: pick any unowned district to auction", () => {
    let s = landOn(fresh(), 12);
    expect(s.pending?.kind).toBe("auctionPick");
    s = act(s, s.turn, { type: "pick", district: 21 });
    expect(s.pending).toMatchObject({ kind: "auction", auction: { district: 21 } });
  });
  it("lucky break cards are drawn and go to the bottom", () => {
    let s = fresh();
    const top = s.deck[0];
    s = landOn(s, 2);
    expect(s.log.some((e) => e.type === "card" && e.card === top)).toBe(true);
    if (LUCKY_CARDS[top].effect.kind !== "exit") expect(s.deck[s.deck.length - 1]).toBe(top);
    checkInvariants(s);
  });
  it("every card can be resolved", () => {
    for (let id = 0; id < LUCKY_CARDS.length; id++) {
      let s = setup(fresh(), (c) => { c.deck = [id, ...c.deck.filter((x) => x !== id)]; c.districts[3].owner = c.turn; c.districts[3].res = 2; c.districts[3].ind = 1; });
      s = landOn(s, 2);
      expect(s.phase).toBe("play");
      checkInvariants(s);
    }
  });
});

describe("held and choice cards", () => {
  const draw = (kind: string, patch: (c: GameState) => void = () => {}) => {
    const id = LUCKY_CARDS.findIndex((c) => c.effect.kind === kind || (c.effect.kind === "choose" && c.effect.task === kind));
    return landOn(setup(fresh(), (c) => { c.deck = [id, ...c.deck.filter((x) => x !== id)]; patch(c); }), 2);
  };
  it("cab ride: kept, then used to move up to 2 more or fewer", () => {
    let s = draw("taxi");
    expect(s.players[0].taxiCards).toBe(1);
    expect(s.deck.length).toBe(24);
    s = setup(s, (c) => { c.pending = { kind: "roll", seat: 0 }; c.again = false; });
    s = rollFrom(s, 1, 2, 3);
    expect(s.pending).toEqual({ kind: "taxi", seat: 0, total: 5 });
    expect(err(s, 0, { type: "taxi", steps: 3 })).toBe("bad_taxi");
    s = act(s, 0, { type: "taxi", steps: 2 }); // 1 + 7 = space 8
    expect(s.players[0].pos).toBe(8);
    expect(s.players[0].taxiCards).toBe(0);
    expect(s.deck.length).toBe(25);
  });
  it("tax waiver is used automatically on industry tax", () => {
    let s = draw("taxDodge", (c) => { c.districts[3].owner = 0; c.districts[3].ind = 1; });
    s = setup(s, (c) => { c.pending = { kind: "roll", seat: 0 }; });
    s = rollFrom(s, 1, 1, 2);
    expect(s.players[0].taxDodges).toBe(0);
    expect(s.log.some((e) => e.type === "cardUsed" && e.card === "taxDodge")).toBe(true);
    checkInvariants(s);
  });
  it("hostile takeover: not from a complete colour group", () => {
    const s = draw("steal", (c) => { c.districts[0].owner = 1; c.districts[1].owner = 1; c.districts[2].owner = 2; c.districts[2].res = 2; });
    expect(s.pending).toMatchObject({ kind: "cardPick", task: "steal" });
    expect(err(s, 0, { type: "choose", district: 0 })).toBe("bad_choice");
    const t = act(s, 0, { type: "choose", district: 2 });
    expect(t.districts[2]).toMatchObject({ owner: 0, res: 2 });
  });
  it("repossessed: the bank pays 1M and the buildings go back", () => {
    const s = draw("repossess", (c) => { c.districts[CLOCK].owner = 0; c.districts[CLOCK].res = 3; });
    const t = act(s, 0, { type: "choose", district: CLOCK });
    expect(t.districts[CLOCK]).toMatchObject({ owner: null, res: 0 });
    expect(t.players[0].cash).toBe(STARTING_CASH + GO_WAGE + 1 * M);
    const none = draw("repossess");
    expect(none.players[0].cash).toBe(STARTING_CASH + GO_WAGE - 1 * M);
  });
  it("skyscrapers run out after five", () => {
    let s = buildPhase(setup(fresh(), (c) => { c.supply.skyscrapers = 0; }));
    s = own(s, 0, 0, 1);
    expect(err(s, 0, { type: "special", district: 0, kind: "skyscraper" })).toBe("none_left");
  });
});

describe("railroads", () => {
  it("landing on a railroad district lets you jump to another one (pay rent first)", () => {
    let s = setup(fresh(), (c) => { c.turn = 0; c.pending = { kind: "roll", seat: 0 }; c.districts[CLOCK].railroad = true; c.districts[0].railroad = true; c.supply.railroads -= 2; });
    s = own(s, 1, CLOCK);
    s = landOn(s, sp(CLOCK));
    expect(s.players[0].cash).toBe(STARTING_CASH - 240 * k);
    expect(s.pending).toEqual({ kind: "railroadJump", seat: 0, from: CLOCK });
    s = act(s, 0, { type: "jump", district: 0 });
    expect(s.players[0].pos).toBe(sp(0));
    expect(s.players[0].cash).toBe(STARTING_CASH - 240 * k + GO_WAGE); // passed Start
    expect(s.pending).toMatchObject({ kind: "buyOffer", district: 0, cont: { k: "after", jump: true } });
    s = act(s, 0, { type: "buy" });
    expect(s.pending?.kind).toBe("build"); // no second jump
    checkInvariants(s);
  });
});

describe("mortgages and debt", () => {
  it("mortgage value = current rent value; buying back costs the same", () => {
    let s = buildPhase(setup(own(fresh(), 0, CLOCK), (c) => { c.turn = 0; c.districts[CLOCK].res = 3; }));
    s = act(s, 0, { type: "mortgage", district: CLOCK });
    expect(s.players[0].cash).toBe(STARTING_CASH + DISTRICTS[CLOCK].rent[2]);
    expect(s.districts[CLOCK].mortgaged).toBe(DISTRICTS[CLOCK].rent[2]);
    expect(err(s, 0, { type: "build", district: CLOCK, res: 1, ind: 0 })).toBe("mortgaged");
    s = act(s, 0, { type: "unmortgage", district: CLOCK });
    expect(s.players[0].cash).toBe(STARTING_CASH);
    expect(s.districts[CLOCK].mortgaged).toBe(0);
  });
  it("short of cash: mortgage until the debt is paid, then carry on", () => {
    let s = setup(fresh(), (c) => {
      c.turn = 0; c.pending = { kind: "roll", seat: 0 }; cash(c, 0, 100 * k);
      c.districts[0].owner = 0; c.districts[0].res = 6; c.districts[CLOCK].owner = 1; c.districts[CLOCK].res = 1;
    });
    s = landOn(s, sp(CLOCK));
    expect(s.pending).toMatchObject({ kind: "raiseFunds", owed: 1.2 * M });
    s = act(s, 0, { type: "mortgage", district: 0 });
    expect(s.players[0].cash).toBe(100 * k + DISTRICTS[0].rent[5] - 1.2 * M);
    expect(s.players[1].cash).toBe(STARTING_CASH + 1.2 * M);
    expect(s.pending?.kind).toBe("build");
    checkInvariants(s);
  });
  it("bankrupt to a player: they take the cash and districts (buildings stay)", () => {
    let s = setup(fresh(), (c) => {
      c.turn = 0; c.pending = { kind: "roll", seat: 0 }; cash(c, 0, 50 * k); c.players[0].exitCards = 1; c.deck.pop();
      c.districts[2].owner = 0; c.districts[2].res = 1; c.districts[2].mortgaged = 450 * k; c.districts[CLOCK].owner = 1; c.districts[CLOCK].res = 1;
    });
    s = landOn(s, sp(CLOCK));
    expect(s.players[0].alive).toBe(false);
    expect(s.players[1].cash).toBe(STARTING_CASH + 50 * k);
    expect(s.districts[2]).toMatchObject({ owner: 1, res: 1, mortgaged: 450 * k });
    expect(s.players[1].exitCards).toBe(1);
    expect(s.turn).toBe(1);
    checkInvariants(s);
  });
  it("bankrupt to the bank: districts return unowned without blocks; last player standing wins", () => {
    let s = setup(fresh(2), (c) => {
      c.turn = 0; c.pending = { kind: "roll", seat: 0 }; cash(c, 0, 50 * k);
      c.districts[2].owner = 0; c.districts[2].res = 0; c.districts[2].mortgaged = 90 * k; c.districts[2].stadium = true; c.supply.stadiums--;
      c.districts[5].owner = 0; c.districts[5].ind = 1;
    });
    s = landOn(s, 38); // industry tax 2M
    expect(s.phase).toBe("gameOver");
    expect(s.winners).toEqual([1]);
    expect(s.endReason).toBe("lastStanding");
    expect(s.districts[2]).toMatchObject({ owner: null, res: 0, stadium: false, mortgaged: 0 });
    checkInvariants(s);
  });
});

describe("the Lockup and doubles", () => {
  it("doubles roll again; three doubles in a row go to the Lockup", () => {
    let s = setup(fresh(), (c) => { c.turn = 0; c.pending = { kind: "roll", seat: 0 }; });
    s = rollFrom(s, 3, 1, 1); // auction space
    expect(s.again).toBe(true);
    s = setup(s, (c) => { c.pending = { kind: "build", seat: 0 }; });
    s = act(s, 0, { type: "endTurn" });
    expect(s.pending).toEqual({ kind: "roll", seat: 0 });
    s = setup(s, (c) => { c.doubles = 2; });
    s = rollFrom(s, 0, 2, 2);
    expect(s.players[0].inLockup).toBe(true);
    expect(s.players[0].pos).toBe(LOCKUP_SPACE);
    expect(s.turn).toBe(1);
  });
  it("leave by fine, card, doubles; the third failed try forces the fine", () => {
    const base = setup(fresh(), (c) => { c.turn = 0; c.pending = { kind: "roll", seat: 0 }; c.players[0].inLockup = true; c.players[0].pos = LOCKUP_SPACE; });
    const fined = act(base, 0, { type: "payFine" });
    expect(fined.players[0].cash).toBe(STARTING_CASH - LOCKUP_FINE);
    expect(fined.players[0].inLockup).toBe(false);
    expect(fined.pending?.kind).toBe("roll");
    expect(err(base, 0, { type: "useCard" })).toBe("no_card");
    const out = rollFrom(base, LOCKUP_SPACE, 3, 3);
    expect(out.players[0].inLockup).toBe(false);
    expect(out.players[0].pos).toBe(16);
    expect(out.again).toBe(false);
    let stay = rollFrom(base, LOCKUP_SPACE, 1, 2);
    expect(stay.players[0].inLockup).toBe(true);
    expect(stay.pending?.kind).toBe("build"); // may still build
    stay = setup(stay, (c) => { c.pending = { kind: "roll", seat: 0 }; c.players[0].lockupTries = 2; c.rngState = rngFor(1, 2); });
    const forced = act(stay, 0, { type: "roll" });
    expect(forced.players[0].inLockup).toBe(false);
    expect(forced.players[0].pos).toBe(13);
    expect(forced.players[0].cash).toBe(STARTING_CASH - LOCKUP_FINE);
  });
  it("go-to-Lockup space ends the turn without the wage", () => {
    const s = landOn(setup(fresh(), (c) => { c.turn = 0; c.pending = { kind: "roll", seat: 0 }; }), 30);
    expect(s.players[0]).toMatchObject({ inLockup: true, pos: LOCKUP_SPACE, cash: STARTING_CASH });
    expect(s.turn).toBe(1);
  });
});

describe("deals", () => {
  const start = () => buildPhase(own(own(setup(fresh(), (c) => { c.turn = 0; }), 0, 0), 1, CLOCK));
  const offer: Action = { type: "propose", deal: { to: 1, give: { districts: [0], cash: 1 * M }, get: { districts: [CLOCK], cash: 0 } } };
  it("propose, then accept swaps districts and cash", () => {
    let s = act(start(), 0, offer);
    expect(s.pending?.kind).toBe("deal");
    expect(viewFor(s, null).toAct).toEqual([1]);
    expect(err(s, 0, { type: "accept" })).toBe("not_your_turn");
    s = act(s, 1, { type: "accept" });
    expect(s.districts[0].owner).toBe(1);
    expect(s.districts[CLOCK].owner).toBe(0);
    expect(s.players[0].cash).toBe(STARTING_CASH - 1 * M);
    expect(s.pending?.kind).toBe("build");
    checkInvariants(s);
  });
  it("reject, cancel, expire all return to the build phase", () => {
    const s = act(start(), 0, offer, T0);
    for (const [seat, a, now] of [[1, { type: "reject" }, T0], [0, { type: "cancel" }, T0], [HOST, { type: "timeUp" }, T0 + DEAL_MS]] as [number, Action, number][]) {
      const r = act(s, seat, a, now);
      expect(r.districts[0].owner).toBe(0);
      expect(r.pending?.kind).toBe("build");
    }
    expect(err(s, HOST, { type: "timeUp" }, T0 + DEAL_MS - 1)).toBe("too_early");
  });
  it("validates offers", () => {
    const s = start();
    const bad = (deal: unknown) => err(s, 0, { type: "propose", deal } as Action);
    expect(bad({ to: 0, give: { districts: [], cash: 0 }, get: { districts: [CLOCK], cash: 0 } })).toBe("bad_deal");
    expect(bad({ to: 1, give: { districts: [CLOCK], cash: 0 }, get: { districts: [], cash: 0 } })).toBe("bad_deal");
    expect(bad({ to: 1, give: { districts: [], cash: STARTING_CASH + 1 }, get: { districts: [CLOCK], cash: 0 } })).toBe("bad_deal");
    expect(bad({ to: 1, give: { districts: [], cash: 5 }, get: { districts: [], cash: 0 } })).toBe("bad_deal");
  });
});

describe("game end", () => {
  it("round limit ends the game; score = cash + rent values", () => {
    let s = createGame({ numPlayers: 2, seed: 5, rounds: 1 }).state;
    s = own(s, 0, CLOCK);
    const first = s.turn;
    s = setup(s, (c) => { c.pending = { kind: "build", seat: first }; c.again = false; });
    s = act(s, first, { type: "endTurn" });
    expect(s.phase).toBe("play");
    s = setup(s, (c) => { c.pending = { kind: "build", seat: c.turn }; c.again = false; });
    s = act(s, s.turn, { type: "endTurn" });
    expect(s.phase).toBe("gameOver");
    expect(s.endReason).toBe("roundLimit");
    expect(s.scores![0]).toBe(worth(s, 0));
    expect(s.scores![0]).toBe(STARTING_CASH + 240 * k);
    expect(s.winners).toEqual([0]);
  });
});
