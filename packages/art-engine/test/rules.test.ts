import { describe, expect, it } from "vitest";
import {
  AUCTION_EXTEND_MS, AUCTION_MIN_OPEN, AUCTION_MIN_RAISE, AUCTION_OPEN_MS, GAME_META, HOST, MAX_TURNS, PAINTING_COUNT, RuleError, SPACES,
  STARTING_CASH, VALUE_CARDS, VALUE_CHART, applyAction, auctionActors, createGame, defaultAction, isLegal, legalActions, toAct, viewFor,
  type Auction, type GameState,
} from "../src";
import { T0, act, checkInvariants, fresh, rollOnto, setup } from "./helpers";

const SP = { private: 0, buy400: 1, collect100: 2, bankAuction: 3, maySell: 6, buyFromPlayer: 22, forced: 26, inherit: 27 };

function auctionOf(s: GameState): Auction {
  expect(s.pending?.kind).toBe("auction");
  return (s.pending as { auction: Auction }).auction;
}
function expectRule(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(RuleError);
    expect((e as RuleError).code).toBe(code);
    return;
  }
  throw new Error("expected RuleError " + code);
}
/** Give `seat` extra paintings from the bank (with cards from the deck). */
function give(s: GameState, seat: number, count: number): GameState {
  return setup(s, (c) => {
    for (let i = 0; i < count; i++) {
      const painting = c.bank.shift()!;
      const card = c.deck.shift()!;
      c.players[seat].paintings.push({ painting, card, via: "inherit", price: 0 });
      c.players[seat].knows.push(painting);
    }
  });
}
function withCard(s: GameState, seat: number, idx: number, value: number): GameState {
  // swap a card of the given value onto the seat's painting idx
  return setup(s, (c) => {
    const want = VALUE_CARDS.findIndex((v, id) => v === value && !c.players.some((p) => p.paintings.some((h) => h.card === id)) && !c.revealed.some((r) => r.card === id));
    const h = c.players[seat].paintings[idx];
    const di = c.deck.indexOf(want);
    expect(di).toBeGreaterThanOrEqual(0);
    c.deck[di] = h.card;
    h.card = want;
  });
}

describe("data", () => {
  it("meta, board and value chart", () => {
    expect(GAME_META).toMatchObject({ id: "art", name: "Art", minPlayers: 3, maxPlayers: 6 });
    expect(SPACES.length).toBe(30);
    const count = (k: string) => SPACES.filter((s) => s.kind === k).length;
    expect([count("privateAuction"), count("maySell"), count("buyFromBank"), count("collect"), count("bankAuction")]).toEqual([7, 6, 5, 5, 4]);
    expect([count("buyFromPlayer"), count("forcedSale"), count("inherit")]).toEqual([1, 1, 1]);
    expect(SPACES[1]).toEqual({ index: 1, kind: "buyFromBank", amount: 400_000 });
    expect(SPACES[26]).toEqual({ index: 26, kind: "forcedSale", amount: 350_000 });
    expect(VALUE_CARDS.length).toBe(24);
    expect(VALUE_CHART.reduce((a, r) => a + r.count, 0)).toBe(24);
    expect(VALUE_CARDS.reduce((a, b) => a + b, 0)).toBe(10_100_000);
    expect(VALUE_CARDS.filter((v) => v === 0).length).toBe(2);
  });
});

describe("setup", () => {
  it("deals one painting and card each, random positions, deterministic", () => {
    for (const n of [3, 4, 5, 6]) {
      const s = fresh(n, 42);
      expect(s.players.length).toBe(n);
      for (const p of s.players) {
        expect(p.cash).toBe(STARTING_CASH);
        expect(p.paintings.length).toBe(1);
        expect(p.knows).toEqual([p.paintings[0].painting]);
        expect(p.pos).toBeGreaterThanOrEqual(0);
        expect(p.pos).toBeLessThan(30);
      }
      expect(s.bank.length).toBe(PAINTING_COUNT - n);
      expect(s.deck.length).toBe(24 - n);
      expect(s.pending).toEqual({ kind: "roll", seat: s.turn });
      checkInvariants(s);
      expect(fresh(n, 42)).toEqual(s);
    }
    expect(() => createGame({ numPlayers: 2, seed: 1 })).toThrow(RuleError);
    expect(() => createGame({ numPlayers: 7, seed: 1 })).toThrow(RuleError);
  });
  it("first player varies with the seed", () => {
    const firsts = new Set(Array.from({ length: 30 }, (_, i) => fresh(4, i).turn));
    expect(firsts.size).toBeGreaterThan(1);
  });
});

describe("turn", () => {
  it("roll moves clockwise by the dice total and the turn passes left", () => {
    const s = fresh(3, 5);
    const r = applyAction(setup(s, (c) => (c.players[c.turn].pos = 0)), s.turn, { type: "roll" }, T0);
    const d = r.events.find((e) => e.type === "dice")!;
    if (d.type !== "dice") throw new Error();
    expect(d.dice[0] + d.dice[1]).toBe(d.total);
    expect(r.state.players[s.turn].pos).toBe(d.total % 30);
    expect(r.state.lastRoll).toEqual(d.dice);
    expect(r.state.version).toBe(s.version + 1);
    expect(s.version).toBe(0); // input untouched
  });
  it("only the seat on turn may roll; unknown actions are rejected", () => {
    const s = fresh(3, 5);
    expectRule(() => applyAction(s, (s.turn + 1) % 3, { type: "roll" }, T0), "not_your_turn");
    expectRule(() => applyAction(s, s.turn, { type: "buy" }, T0), "bad_action");
    expectRule(() => applyAction(s, HOST, { type: "closeAuction" }, T0), "no_auction");
    expect(toAct(s)).toEqual([s.turn]);
  });
});

describe("spaces", () => {
  it("collect", () => {
    const s = fresh(3, 1);
    const t = rollOnto(s, SP.collect100);
    expect(t.players[s.turn].cash).toBe(STARTING_CASH + 100_000);
    expect(t.turn).toBe((s.turn + 1) % 3);
    expect(t.pending).toEqual({ kind: "roll", seat: t.turn });
    checkInvariants(t);
  });
  it("inherit takes the top painting and card free", () => {
    const s = fresh(3, 1);
    const top = s.bank[0];
    const card = s.deck[0];
    const t = rollOnto(s, SP.inherit);
    const me = t.players[s.turn];
    expect(me.paintings.at(-1)).toEqual({ painting: top, card, via: "inherit", price: 0 });
    expect(me.cash).toBe(STARTING_CASH);
    checkInvariants(t);
  });
  it("buy from bank: buy", () => {
    const s = fresh(3, 1);
    const t = rollOnto(s, SP.buy400);
    expect(t.pending).toEqual({ kind: "buyOffer", seat: s.turn, price: 400_000 });
    const u = act(t, s.turn, { type: "buy" });
    expect(u.players[s.turn].cash).toBe(STARTING_CASH - 400_000);
    expect(u.players[s.turn].paintings.length).toBe(2);
    expect(u.ledger.bankReceived).toBe(400_000);
    checkInvariants(u);
  });
  it("buy from bank: decline opens a bank auction the roller may not join", () => {
    const s = fresh(3, 1);
    const t = act(rollOnto(s, SP.buy400), s.turn, { type: "decline" }, T0 + 5);
    const a = auctionOf(t);
    expect(a.source).toBe("bank");
    expect(a.reason).toBe("buyFromBank");
    expect(a.eligible).not.toContain(s.turn);
    expect(a.eligible.length).toBe(2);
    expect(a.endsAt).toBe(T0 + 5 + AUCTION_OPEN_MS);
    expectRule(() => applyAction(t, s.turn, { type: "bid", amount: 200_000 }, T0 + 10), "not_eligible");
  });
  it("buy from bank: an unaffordable offer goes straight to auction", () => {
    const s = setup(fresh(3, 1), (c) => (c.players[c.turn].cash = 100_000));
    const t = rollOnto(s, SP.buy400);
    expect(auctionOf(t).eligible).not.toContain(s.turn);
  });
  it("bank auction: everyone including the roller may bid; winner pays the bank", () => {
    const s = fresh(3, 1);
    const top = s.bank[0];
    const t = rollOnto(s, SP.bankAuction);
    const a = auctionOf(t);
    expect(a.eligible.sort()).toEqual([0, 1, 2]);
    expect(a.painting).toBe(top);
    let u = act(t, s.turn, { type: "bid", amount: 300_000 }, T0 + 100);
    u = act(u, HOST, { type: "closeAuction" }, auctionOf(u).endsAt);
    const me = u.players[s.turn];
    expect(me.cash).toBe(STARTING_CASH - 300_000);
    expect(me.paintings.at(-1)!.painting).toBe(top);
    expect(me.paintings.at(-1)!.via).toBe("bankAuction");
    expect(u.pending).toEqual({ kind: "roll", seat: (s.turn + 1) % 3 });
    checkInvariants(u);
  });
  it("private auction with one painting: others bid, owner is paid", () => {
    const s = fresh(4, 3);
    const owner = s.turn;
    const painting = s.players[owner].paintings[0].painting;
    const t = rollOnto(s, SP.private);
    const a = auctionOf(t);
    expect(a.source).toBe("private");
    expect(a.owner).toBe(owner);
    expect(a.eligible).not.toContain(owner);
    expectRule(() => applyAction(t, owner, { type: "bid", amount: 200_000 }, T0 + 1), "not_eligible");
    const buyer = (owner + 2) % 4;
    let u = act(t, buyer, { type: "bid", amount: 250_000 }, T0 + 1);
    u = act(u, HOST, { type: "closeAuction" }, auctionOf(u).endsAt);
    expect(u.players[owner].paintings.length).toBe(0);
    expect(u.players[owner].cash).toBe(STARTING_CASH + 250_000);
    expect(u.players[buyer].cash).toBe(STARTING_CASH - 250_000);
    expect(u.players[buyer].paintings.at(-1)!.painting).toBe(painting);
    expect(u.players[buyer].knows).toContain(painting);
    expect(u.players[owner].knows).toContain(painting); // earlier owners remember
    checkInvariants(u);
  });
  it("private auction with several paintings: the left neighbour picks", () => {
    const s0 = fresh(3, 3);
    const owner = s0.turn;
    const s = give(s0, owner, 2);
    const t = rollOnto(s, SP.private);
    const left = (owner + 1) % 3;
    expect(t.pending).toEqual({ kind: "pickPainting", seat: left, owner });
    expect(toAct(t)).toEqual([left]);
    const target = s.players[owner].paintings[1].painting;
    expectRule(() => applyAction(t, owner, { type: "pick", painting: target }, T0), "not_your_turn");
    expectRule(() => applyAction(t, left, { type: "pick", painting: 999 }, T0), "bad_painting");
    const u = act(t, left, { type: "pick", painting: target }, T0 + 7);
    expect(auctionOf(u).painting).toBe(target);
    expect(auctionOf(u).openedAt).toBe(T0 + 7);
    const d = defaultAction(t, left)!;
    expect(d.type).toBe("pick");
    expect(isLegal(t, left, d, T0)).toBe(true);
  });
  it("private auction with no paintings does nothing", () => {
    const s = setup(fresh(3, 3), (c) => {
      const me = c.players[c.turn];
      for (const h of me.paintings) {
        c.bank.push(h.painting);
        c.deck.push(h.card);
      }
      me.paintings = [];
    });
    const r = rollOnto(s, SP.private);
    expect(r.pending).toEqual({ kind: "roll", seat: (s.turn + 1) % 3 });
  });
  it("may sell: sells for the card value, reveals it, painting leaves the game", () => {
    const s = withCard(fresh(3, 2), fresh(3, 2).turn, 0, 700_000);
    const me = s.turn;
    const painting = s.players[me].paintings[0].painting;
    const t = rollOnto(s, SP.maySell);
    expect(t.pending).toEqual({ kind: "maySell", seat: me });
    const r = applyAction(t, me, { type: "sell", painting }, T0);
    const u = r.state;
    expect(u.players[me].cash).toBe(STARTING_CASH + 700_000);
    expect(u.revealed).toEqual([{ card: s.players[me].paintings[0].card, value: 700_000, painting, seat: me, forced: false }]);
    expect(u.removedPaintings).toEqual([painting]);
    expect(r.events).toContainEqual({ type: "sold", seat: me, painting, price: 700_000, value: 700_000, forced: false });
    expect(viewFor(u, (me + 1) % 3).revealed.map((r) => r.value)).toEqual([700_000]);
    expect(viewFor(u, (me + 1) % 3).unseenValues.filter((v) => v === 700_000).length).toBe(1);
    checkInvariants(u);
    const dec = act(t, me, { type: "decline" });
    expect(dec.players[me].paintings.length).toBe(1);
    expectRule(() => applyAction(t, me, { type: "sell", painting: (painting + 1) % 24 }, T0), "bad_painting");
  });
  it("may sell with no paintings does nothing", () => {
    const s = setup(fresh(3, 2), (c) => {
      const me = c.players[c.turn];
      c.bank.push(me.paintings[0].painting);
      c.deck.push(me.paintings[0].card);
      me.paintings = [];
    });
    expect(rollOnto(s, SP.maySell).pending?.kind).toBe("roll");
  });
  it("forced sale: 350k regardless of value, card revealed; automatic with one painting", () => {
    const s0 = fresh(3, 4);
    const me = s0.turn;
    const one = rollOnto(withCard(s0, me, 0, 0), SP.forced);
    expect(one.players[me].cash).toBe(STARTING_CASH + 350_000);
    expect(one.revealed[0]).toMatchObject({ value: 0, forced: true, seat: me });
    expect(one.pending?.kind).toBe("roll");
    checkInvariants(one);
    const two = rollOnto(give(s0, me, 1), SP.forced);
    expect(two.pending).toEqual({ kind: "forcedSale", seat: me, price: 350_000 });
    expectRule(() => applyAction(two, me, { type: "decline" }, T0), "bad_action");
    const d = defaultAction(two, me)!;
    expect(d.type).toBe("sell");
    const u = act(two, me, d);
    expect(u.players[me].cash).toBe(STARTING_CASH + 350_000);
    // default sells the lowest value
    const vals = two.players[me].paintings.map((h) => VALUE_CARDS[h.card]);
    expect(u.revealed[0].value).toBe(Math.min(...vals));
  });
  it("forced sale with no paintings does nothing", () => {
    const s = setup(fresh(3, 4), (c) => {
      const me = c.players[c.turn];
      c.bank.push(me.paintings[0].painting);
      c.deck.push(me.paintings[0].card);
      me.paintings = [];
    });
    const r = rollOnto(s, SP.forced);
    expect(r.players[s.turn].cash).toBe(STARTING_CASH);
    expect(r.pending?.kind).toBe("roll");
    expect(r.log.some((e) => e.type === "nothing" && e.reason === "noPaintings")).toBe(true);
  });
  it("buy from any player for 400k: owner must sell", () => {
    const s = fresh(4, 6);
    const me = s.turn;
    const victim = (me + 2) % 4;
    const painting = s.players[victim].paintings[0].painting;
    const t = rollOnto(s, SP.buyFromPlayer);
    expect(t.pending).toEqual({ kind: "buyFromPlayer", seat: me, price: 400_000 });
    expectRule(() => applyAction(t, me, { type: "buyFrom", painting: s.players[me].paintings[0].painting }, T0), "bad_painting");
    const u = act(t, me, { type: "buyFrom", painting });
    expect(u.players[me].cash).toBe(STARTING_CASH - 400_000);
    expect(u.players[victim].cash).toBe(STARTING_CASH + 400_000);
    expect(u.players[victim].paintings.length).toBe(0);
    expect(u.players[me].paintings.at(-1)).toMatchObject({ painting, via: "buyFromPlayer", price: 400_000 });
    checkInvariants(u);
    expect(act(t, me, { type: "decline" }).pending?.kind).toBe("roll");
  });
  it("buy from player is skipped without cash or targets", () => {
    const poor = setup(fresh(3, 6), (c) => (c.players[c.turn].cash = 399_999));
    expect(rollOnto(poor, SP.buyFromPlayer).pending?.kind).toBe("roll");
    const noTargets = setup(fresh(3, 6), (c) => {
      c.players.forEach((p, i) => {
        if (i === c.turn) return;
        for (const h of p.paintings) {
          c.bank.push(h.painting);
          c.deck.push(h.card);
        }
        p.paintings = [];
      });
    });
    expect(rollOnto(noTargets, SP.buyFromPlayer).pending?.kind).toBe("roll");
  });
  it("an empty bank pile makes bank spaces do nothing", () => {
    // empty pile => the game would already be over; emulate by checking the auction space directly
    const s = setup(fresh(3, 1), (c) => {
      c.players[0].paintings.push(...c.bank.map((painting, i) => ({ painting, card: c.deck[i], via: "inherit" as const, price: 0 })));
      c.players[0].knows.push(...c.bank);
      c.bank = [];
      c.deck = [];
    });
    for (const sp of [SP.bankAuction, SP.inherit, SP.buy400]) {
      const t = rollOnto(s, sp);
      expect(t.phase).toBe("gameOver");
      expect(t.log.some((e) => e.type === "nothing" && e.reason === "bankEmpty")).toBe(true);
    }
  });
});

describe("auctions", () => {
  function bankAuction(seed = 1, n = 3): GameState {
    return rollOnto(fresh(n, seed), SP.bankAuction);
  }
  it("opening bid minimum and raise minimum", () => {
    const t = bankAuction();
    expectRule(() => applyAction(t, 0, { type: "bid", amount: AUCTION_MIN_OPEN - 1 }, T0 + 1), "bid_too_low");
    const u = act(t, 0, { type: "bid", amount: AUCTION_MIN_OPEN }, T0 + 1);
    expectRule(() => applyAction(u, 1, { type: "bid", amount: AUCTION_MIN_OPEN + AUCTION_MIN_RAISE - 1 }, T0 + 2), "bid_too_low");
    expect(isLegal(u, 1, { type: "bid", amount: AUCTION_MIN_OPEN + AUCTION_MIN_RAISE }, T0 + 2)).toBe(true);
    expect(isLegal(u, 1, { type: "bid", amount: 123_457 + AUCTION_MIN_RAISE }, T0 + 2)).toBe(true); // any whole dollars
    expectRule(() => applyAction(u, 1, { type: "bid", amount: 160_000.5 }, T0 + 2), "bad_bid");
    expectRule(() => applyAction(u, 0, { type: "bid", amount: 500_000 }, T0 + 2), "already_high");
  });
  it("a bid above cash is rejected", () => {
    const t = setup(bankAuction(), (c) => (c.players[1].cash = 200_000));
    expectRule(() => applyAction(t, 1, { type: "bid", amount: 200_001 }, T0 + 1), "cash");
    expect(isLegal(t, 1, { type: "bid", amount: 200_000 }, T0 + 1)).toBe(true);
  });
  it("bids extend endsAt to at least now + AUCTION_EXTEND_MS", () => {
    const t = bankAuction();
    const end0 = auctionOf(t).endsAt;
    const u = act(t, 0, { type: "bid", amount: 100_000 }, T0 + 1000);
    expect(auctionOf(u).endsAt).toBe(end0); // still far away
    const late = end0 - 1000;
    const v = act(u, 1, { type: "bid", amount: 150_000 }, late);
    expect(auctionOf(v).endsAt).toBe(late + AUCTION_EXTEND_MS);
    expect(auctionOf(v).bids).toBe(2);
    expectRule(() => applyAction(v, 2, { type: "bid", amount: 300_000 }, late + AUCTION_EXTEND_MS), "auction_over");
  });
  it("closeAuction is HOST only and not before endsAt", () => {
    const t = bankAuction();
    const end = auctionOf(t).endsAt;
    expectRule(() => applyAction(t, HOST, { type: "closeAuction" }, end - 1), "too_early");
    expectRule(() => applyAction(t, 0, { type: "closeAuction" }, end), "host_only");
    expect(defaultAction(t, HOST)).toEqual({ type: "closeAuction" });
  });
  it("no bids: a bank painting stays on top", () => {
    const t = bankAuction();
    const top = t.bank[0];
    const u = act(t, HOST, { type: "closeAuction" }, auctionOf(t).endsAt);
    expect(u.bank[0]).toBe(top);
    expect(u.bank.length).toBe(t.bank.length);
    expect(u.log.at(-2)).toMatchObject({ type: "auctionEnd", winner: null, price: 0 });
    checkInvariants(u);
  });
  it("no bids: a private painting stays with its owner", () => {
    const s = fresh(3, 3);
    const t = rollOnto(s, SP.private);
    const u = act(t, HOST, { type: "closeAuction" }, auctionOf(t).endsAt);
    expect(u.players[s.turn].paintings).toEqual(s.players[s.turn].paintings);
    expect(u.players[s.turn].cash).toBe(STARTING_CASH);
  });
  it("everyone passing closes the auction at once; passing is final", () => {
    const t = bankAuction();
    let u = act(t, 0, { type: "pass" }, T0 + 1);
    expectRule(() => applyAction(u, 0, { type: "bid", amount: 100_000 }, T0 + 2), "passed");
    expectRule(() => applyAction(u, 0, { type: "pass" }, T0 + 2), "passed");
    u = act(u, 1, { type: "bid", amount: 100_000 }, T0 + 2);
    expectRule(() => applyAction(u, 1, { type: "pass" }, T0 + 3), "already_high");
    expect(auctionActors(u)).toEqual([2]);
    expect(defaultAction(u, 2)).toEqual({ type: "pass" });
    expect(defaultAction(u, 1)).toBeNull();
    u = act(u, 2, { type: "pass" }, T0 + 3);
    expect(u.pending?.kind).toBe("roll");
    expect(u.players[1].cash).toBe(STARTING_CASH - 100_000);
  });
  it("nobody able to bid closes immediately", () => {
    const s = setup(fresh(3, 1), (c) => c.players.forEach((p) => (p.cash = 50_000)));
    const t = rollOnto(s, SP.bankAuction);
    expect(t.pending?.kind).toBe("roll");
    expect(t.log.some((e) => e.type === "auctionEnd" && e.winner === null)).toBe(true);
  });
  it("players who cannot afford the next bid drop out of the actor list", () => {
    const t = setup(bankAuction(), (c) => (c.players[2].cash = 120_000));
    const u = act(t, 0, { type: "bid", amount: 100_000 }, T0 + 1);
    expect(auctionActors(u)).toEqual([1]);
    expect(toAct(u)).toEqual([1]);
    expect(legalActions(u, 2)).toEqual([]);
    const w = act(u, 1, { type: "bid", amount: 1_500_000 }, T0 + 2);
    // seat 0 cannot top 1.5M with 1.5M cash, seat 2 cannot either: closes immediately
    expect(w.pending?.kind).toBe("roll");
    expect(w.players[1].paintings.length).toBe(2);
  });
  it("the deck reshuffles revealed cards when empty", () => {
    const s = setup(fresh(3, 1), (c) => {
      // move the remaining deck to revealed so that the deck is empty while the bank still has a painting
      for (const card of c.deck) c.revealed.push({ card, value: VALUE_CARDS[card], painting: -1, seat: 0, forced: false });
      c.deck = [];
    });
    const r = applyAction(rollOnto(s, SP.bankAuction), 0, { type: "bid", amount: 100_000 }, T0 + 1);
    const u = applyAction(r.state, HOST, { type: "closeAuction" }, auctionOf(r.state).endsAt);
    expect(u.events.some((e) => e.type === "reshuffle")).toBe(true);
    expect(u.state.revealed).toEqual([]);
    expect(u.state.deck.length).toBe(s.revealed.length - 1);
    expect(u.state.players[0].paintings.length).toBe(2);
  });
});

describe("end and scoring", () => {
  it("taking the last bank painting ends the game; ties share the win", () => {
    const s = setup(fresh(3, 1), (c) => {
      // leave exactly one painting in the bank
      while (c.bank.length > 1) {
        c.removedPaintings.push(c.bank.shift()!);
        const card = c.deck.shift()!;
        c.revealed.push({ card, value: VALUE_CARDS[card], painting: c.removedPaintings.at(-1)!, seat: 0, forced: false });
      }
    });
    const t = rollOnto(s, SP.inherit);
    expect(t.phase).toBe("gameOver");
    expect(t.endReason).toBe("bankEmpty");
    expect(t.pending).toBeNull();
    const scores = t.players.map((p) => p.cash + p.paintings.reduce((a, h) => a + VALUE_CARDS[h.card], 0));
    expect(t.scores).toEqual(scores);
    const best = Math.max(...scores);
    expect(t.winners).toEqual(scores.map((v, i) => (v === best ? i : -1)).filter((i) => i >= 0));
    expect(() => applyAction(t, t.turn, { type: "roll" }, T0)).toThrow(RuleError);
    expect(toAct(t)).toEqual([]);
    // tie
    const tie = setup(s, (c) => {
      c.players.forEach((p) => {
        p.cash = 1_000_000;
        for (const h of p.paintings) {
          c.removedPaintings.push(h.painting);
          c.revealed.push({ card: h.card, value: VALUE_CARDS[h.card], painting: h.painting, seat: 0, forced: false });
        }
        p.paintings = [];
      });
      // seat on turn inherits a forgery
      const f = c.revealed.findIndex((r) => r.value === 0);
      const card = c.revealed[f].card;
      c.revealed.splice(f, 1);
      c.revealed.push({ card: c.deck[0], value: VALUE_CARDS[c.deck[0]], painting: -2, seat: 0, forced: false });
      c.deck[0] = card;
    });
    const tt = rollOnto(tie, SP.inherit);
    expect(tt.winners).toEqual([0, 1, 2]);
  });
  it("the turn limit ends the game", () => {
    const s = createGame({ numPlayers: 3, seed: 1, maxTurns: 1 }).state;
    const t = rollOnto(s, SP.collect100);
    expect(t.phase).toBe("gameOver");
    expect(t.endReason).toBe("turnLimit");
    expect(MAX_TURNS).toBe(400);
  });
});

describe("views", () => {
  it("hide other players' values and the deck, show own and revealed", () => {
    const s = fresh(4, 9);
    const v = viewFor(s, 1);
    expect(JSON.stringify(v)).not.toContain('"deck"');
    expect(JSON.stringify(v)).not.toContain("rngState");
    for (const p of v.players) {
      for (const h of p.paintings) {
        expect(h.cards).toBe(1);
        if (p.seat === 1) expect(h.value).toBe(VALUE_CARDS[s.players[1].paintings[0].card]);
        else expect(h.value).toBeNull();
      }
    }
    expect(v.bankTop).toBe(s.bank[0]);
    expect(v.bankCount).toBe(s.bank.length);
    expect(v.deckCount).toBe(s.deck.length);
    expect(v.unseenValues.length).toBe(23);
    const spec = viewFor(s, null);
    expect(spec.players.every((p) => p.paintings.every((h) => h.value === null))).toBe(true);
    expect(spec.unseenValues.length).toBe(24);
    expect(v.toAct).toEqual([s.turn]);
  });
  it("events and the log never leak a hidden value", () => {
    const s = fresh(3, 1);
    const r = applyAction(rollOnto(s, SP.bankAuction), 0, { type: "bid", amount: 100_000 }, T0 + 1);
    const u = applyAction(r.state, HOST, { type: "closeAuction" }, auctionOf(r.state).endsAt);
    const txt = JSON.stringify(u.events) + JSON.stringify(viewFor(u.state, 1).log);
    expect(txt).not.toContain('"card"');
    expect(txt).not.toContain('"value"');
  });
  it("show everything at game over", () => {
    const s = createGame({ numPlayers: 3, seed: 1, maxTurns: 1 }).state;
    const t = rollOnto(s, SP.collect100);
    const v = viewFor(t, null);
    expect(v.players.every((p) => p.paintings.every((h) => h.value !== null))).toBe(true);
    expect(v.scores).toEqual(t.scores);
  });
});
