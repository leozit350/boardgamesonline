import { describe, expect, it } from "vitest";
import {
  CARD_IDS, COMPANY_IDS, DEEDS, HOST, RuleError, SPACES, TROPHY_IDS, applyAction, createGame, isLegal, leaseDue, lowestPrice, moveNeedle,
  netWorth, pillAmount, priceAt, taxDue, trophyCashOutFor, viewFor, type GameState,
} from "../src";
import { aboutToRoll, act, drawNext, fresh, rngFor, setup } from "./helpers";

const s0 = fresh(2, 7);
const s4 = fresh(4, 7);

describe("setup", () => {
  it("deals the starting position", () => {
    expect(s0.players.every((p) => p.cash === 5000 && p.pos === null && !p.bust)).toBe(true);
    expect(s0.jar).toBe(2000);
    expect(s0.needle).toBe(0);
    expect(s0.deck.length).toBe(32);
    expect(new Set(s0.deck).size).toBe(32);
    expect(s0.trophyPool.length).toBe(8);
    expect(s0.pending).toEqual({ kind: "preRoll", seat: s0.turn });
    expect(s4.players.map((p) => p.home)).toEqual(["duchess", "bud", "vinnie", "thaddeus"]);
  });
  it("rejects bad configs", () => {
    expect(() => createGame({ numPlayers: 1, seed: 1 })).toThrow(RuleError);
    expect(() => createGame({ numPlayers: 5, seed: 1 })).toThrow(RuleError);
    expect(() => createGame({ numPlayers: 2, seed: 1.5 })).toThrow(RuleError);
  });
  it("is deterministic and never mutates its input", () => {
    expect(JSON.stringify(fresh(3, 9))).toBe(JSON.stringify(fresh(3, 9)));
    const s = aboutToRoll(s0, 0, 20, [3, 4]);
    const before = JSON.stringify(s);
    const r = applyAction(s, 0, { type: "roll" });
    expect(JSON.stringify(s)).toBe(before);
    expect(r.state.version).toBe(s.version + 1);
  });
  it("only the seat on the clock may act", () => {
    const s = aboutToRoll(s0, 0, 20, [3, 4]);
    expect(() => applyAction(s, 1, { type: "roll" })).toThrow(/not your decision/);
    expect(() => applyAction(s, 0, { type: "endTurn" })).toThrow(RuleError);
  });
});

describe("movement", () => {
  it("enters from home: the entry space is step 1 and sets the direction", () => {
    const r = applyAction(aboutToRoll(s0, 0, null, [1, 2]), 0, { type: "roll" });
    const mv = r.events.find((e) => e.type === "move");
    expect(mv).toMatchObject({ path: [43, 0, 1] });
    expect(r.state.players[0].pos).toBe(1);
    // Thaddeus (seat 3) enters on 32, whose arrow points counter-clockwise
    const r4 = applyAction(aboutToRoll(s4, 3, null, [1, 3]), 3, { type: "roll" });
    expect(r4.events.find((e) => e.type === "move")).toMatchObject({ path: [32, 31, 30, 29] });
  });
  it("follows the arrow of the space you stand on", () => {
    const r = applyAction(aboutToRoll(s0, 0, 6, [2, 3]), 0, { type: "roll" }); // 6 points ccw
    expect(r.state.players[0].pos).toBe(1);
  });
  it("pays Payday for passing and for landing, and asks for a direction from it", () => {
    const passed = applyAction(aboutToRoll(s0, 0, 36, [1, 2]), 0, { type: "roll" }).state; // 37, 38, 39
    expect(passed.players[0].cash).toBe(6000);
    const landed = applyAction(aboutToRoll(s0, 0, 36, [1, 1]), 0, { type: "roll" }).state; // 37, 38
    expect(landed.players[0].pos).toBe(38);
    expect(landed.players[0].cash).toBe(6000);
    expect(landed.pending).toEqual({ kind: "preRoll", seat: 0 }); // doubles: roll again
    expect(() => applyAction(landed, 0, { type: "roll" })).toThrow(/direction/);
    const back = applyAction(setup(landed, (c) => (c.rngState = rngFor([1, 2]))), 0, { type: "roll", dir: "ccw" }).state;
    expect(back.players[0].pos).toBe(35);
  });
  it("moves the needle on landing with the bounce rule", () => {
    expect(moveNeedle(17, 5)).toBe(16);
    expect(moveNeedle(-18, -15)).toBe(-5);
    expect(moveNeedle(19, 20)).toBe(-1);
    const r = applyAction(aboutToRoll(s0, 0, 20, [1, 2]), 0, { type: "roll" }); // lands 23 (Up 1)
    expect(r.state.needle).toBe(1);
  });
  it("doubles roll again; anyone's doubles pay charity to bankrupt players up to $2,000", () => {
    let s = setup(aboutToRoll(s0, 0, 20, [2, 2]), (c) => {
      c.players[1].bust = true;
      c.players[1].charity = 1500;
    });
    s = applyAction(s, 0, { type: "roll" }).state;
    expect(s.players[1].cash).toBe(5500);
    expect(s.players[1].charity).toBe(2000);
  });
});

describe("company spaces and stock", () => {
  it("pays dividends on shares held when landing, then offers a purchase at the new price", () => {
    let s = setup(aboutToRoll(s0, 0, 1, [1, 1]), (c) => (c.players[0].shares.blandco = 10)); // 1 -> 3 Blandco ($9, Up 3)
    s = applyAction(s, 0, { type: "roll" }).state;
    expect(s.players[0].cash).toBe(5090);
    expect(s.needle).toBe(3);
    expect(s.pending).toMatchObject({ kind: "company", company: "blandco" });
    expect(() => act(s, 0, { type: "buyShares", company: "tincan", shares: 1 })).toThrow(RuleError);
    const b = act(s, 0, { type: "buyShares", company: "blandco", shares: 10 });
    expect(b.players[0].shares.blandco).toBe(20);
    expect(b.players[0].cash).toBe(5090 - 10 * priceAt("blandco", 3));
  });
  it("declining a company space draws a Hustle card", () => {
    const s = drawNext(s0, 0, "regatta");
    expect(s.players[0].cash).toBe(6000);
    expect(s.deck[31]).toBe("regatta");
  });
  it("sells at board price before rolling and caps purchases at the supply", () => {
    let s = setup(s0, (c) => {
      c.turn = 0;
      c.pending = { kind: "preRoll", seat: 0 };
      c.players[0].shares.skyhigh = 100;
      c.players[1].shares.skyhigh = 1300;
      c.needle = 5;
    });
    s = act(s, 0, { type: "sellStock", company: "skyhigh", shares: 40 });
    expect(s.players[0].cash).toBe(5000 + 40 * 126);
    const c = setup(s, (c) => ((c.pending = { kind: "openMarket", seat: 0, purchases: 0 }), (c.players[0].cash = 50_000)));
    expect(isLegal(c, 0, { type: "buyShares", company: "skyhigh", shares: 90 })).toBe(true);
    expect(isLegal(c, 0, { type: "buyShares", company: "skyhigh", shares: 91 })).toBe(false);
  });
  it("Board Meeting: buy one share, roll a die, receive roll x shares more", () => {
    const s = setup(s0, (c) => {
      c.pending = { kind: "meeting", seat: 0, company: "tincan" };
      c.players[0].shares.tincan = 10;
      c.rngState = rngFor([6]);
      c.todo = [{ k: "endLanding", seat: 0, doubles: false }];
    });
    const r = act(s, 0, { type: "attend" });
    expect(r.players[0].shares.tincan).toBe(11 + 66);
    expect(r.players[0].cash).toBe(5000 - priceAt("tincan", 0));
    expect(r.pending).toEqual({ kind: "turnEnd", seat: 0 });
  });
});

describe("property", () => {
  const owned = (o: (c: GameState) => void) => setup(s0, o);
  it("buys a deed, or auctions it without the lander", () => {
    let s = owned((c) => {
      c.pending = { kind: "deed", seat: 0, deed: "monolith" };
      c.todo = [{ k: "endLanding", seat: 0, doubles: false }];
    });
    expect(act(s, 0, { type: "buyDeed" }).deeds.monolith.owner).toBe(0);
    s = act(s, 0, { type: "decline" });
    expect(s.pending).toMatchObject({ kind: "auction", seat: 1, high: 0 });
    expect(() => act(s, 1, { type: "bid", amount: 700 })).toThrow(RuleError);
    s = act(s, 1, { type: "bid", amount: 800 });
    expect(s.deeds.monolith.owner).toBe(1);
    expect(s.players[1].cash).toBe(4200);
  });
  it("charges lease x multiplier, waived when mortgaged or for the unique tallest building", () => {
    const s = owned((c) => {
      c.deeds.monolith = { owner: 1, stories: 2, mortgaged: false };
      c.deeds.ladder = { owner: 1, stories: 0, mortgaged: false };
    });
    expect(leaseDue(s, "monolith", 0)).toBe(900 * 2);
    expect(leaseDue(s, "monolith", 1)).toBe(0);
    const tall = setup(s, (c) => (c.deeds.penthouse = { owner: 0, stories: 3, mortgaged: false }));
    expect(leaseDue(tall, "monolith", 0)).toBe(0);
    const tie = setup(s, (c) => (c.deeds.penthouse = { owner: 0, stories: 2, mortgaged: false }));
    expect(leaseDue(tie, "monolith", 0)).toBe(900 * 2);
    const capped = setup(s, (c) => (c.deeds.monolith.stories = 9));
    expect(leaseDue(capped, "monolith", 0)).toBe(1500 * 2);
    const mort = setup(s, (c) => (c.deeds.monolith.mortgaged = true));
    expect(leaseDue(mort, "monolith", 0)).toBe(0);
  });
  it("landing on an owned deed pays the owner", () => {
    let s = setup(aboutToRoll(s0, 0, 35, [1, 1]), (c) => (c.deeds.monolith = { owner: 1, stories: 0, mortgaged: false }));
    s = act(s, 0, { type: "roll" }); // 36, 37
    expect(s.players[0].cash).toBe(4450);
    expect(s.players[1].cash).toBe(5550);
  });
  it("builds, mortgages and lifts mortgages at the right prices", () => {
    let s = owned((c) => {
      c.pending = { kind: "turnEnd", seat: 0 };
      c.deeds.ladder = { owner: 0, stories: 0, mortgaged: false };
    });
    s = act(s, 0, { type: "build", deed: "ladder", stories: 2 });
    expect(s.players[0].cash).toBe(4700);
    s = act(s, 0, { type: "mortgage", deed: "ladder" });
    expect(s.players[0].cash).toBe(4700 + 500 + 150);
    expect(() => act(s, 0, { type: "build", deed: "ladder", stories: 1 })).toThrow(/mortgage/);
    s = act(s, 0, { type: "unmortgage", deed: "ladder" });
    expect(s.players[0].cash).toBe(5350 - 715);
  });
  it("counts property cash-out by deeds owned", () => {
    const s = owned((c) => {
      c.deeds.ladder = { owner: 0, stories: 2, mortgaged: false };
      c.deeds.blueprint = { owner: 0, stories: 0, mortgaged: false };
    });
    expect(netWorth(s, 0)).toBe(5000 + 5 * 1000 + 300 + 5 * 900);
  });
});

describe("trophies, fees and tax", () => {
  it("uses the trophy cash-out scale", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(trophyCashOutFor)).toEqual([5000, 15000, 30000, 50000, 75000, 120000, 140000, 160000]);
  });
  it("buys a trophy or auctions the first unsold one", () => {
    const s = setup(s0, (c) => {
      c.pending = { kind: "trophyShop", seat: 0 };
      c.todo = [{ k: "endLanding", seat: 0, doubles: false }];
    });
    const b = act(s, 0, { type: "buyTrophy", trophy: "yacht" });
    expect(b.players[0].trophies).toEqual(["yacht"]);
    expect(b.players[0].cash).toBe(3000);
    const a = act(s, 0, { type: "decline" });
    expect(a.pending).toMatchObject({ kind: "auction", item: { kind: "trophy", trophy: TROPHY_IDS[0] } });
    const passed = act(a, 1, { type: "pass" });
    expect(passed.trophyPool.length).toBe(8);
  });
  it("Market Meltdown and Middleman's Cut charge $10 a share to the Jar", () => {
    const s = setup(aboutToRoll(s0, 0, 31, [1, 1]), (c) => {
      c.players[0].shares.glitterpit = 30;
      c.players[0].shares.tincan = 20;
    }); // 31 is cw: 32, 33 (Middleman)
    const r = act(s, 0, { type: "roll" });
    expect(r.players[0].cash).toBe(4500);
    expect(r.jar).toBe(2500);
  });
  it("Audit Day takes 20% of cash, property and trophies but not stock", () => {
    const s = setup(s0, (c) => {
      c.players[0].trophies = ["yacht", "chef"];
      c.players[0].hocked = ["chef"];
      c.players[0].shares.skyhigh = 500;
      c.deeds.ladder = { owner: 0, stories: 1, mortgaged: false };
      c.deeds.monolith = { owner: 0, stories: 0, mortgaged: true };
    });
    expect(taxDue(s, 0)).toBe(Math.floor((5000 + 2000 + 1150) * 0.2));
  });
  it("a Loophole cancels a fee", () => {
    let s = setup(aboutToRoll(s0, 0, 31, [1, 1]), (c) => {
      c.players[0].shares.glitterpit = 30;
      c.players[0].keepers = ["loophole"];
      c.deck = c.deck.filter((x) => x !== "loophole");
    });
    s = act(s, 0, { type: "roll" });
    expect(s.pending).toMatchObject({ kind: "raise", seat: 0 });
    s = act(s, 0, { type: "useLoophole" });
    expect(s.players[0].cash).toBe(5000);
    expect(s.players[0].keepers).toEqual([]);
    expect(s.deck.length).toBe(32);
  });
  it("Jackpot Jar pays the whole kitty", () => {
    const s = act(aboutToRoll(s0, 0, 27, [1, 1]), 0, { type: "roll" });
    expect(s.players[0].cash).toBe(7000);
    expect(s.jar).toBe(0);
  });
});

describe("debts and bankruptcy", () => {
  it("forces sales at the lowest board price and pays automatically", () => {
    let s = setup(aboutToRoll(s0, 0, 35, [1, 1]), (c) => {
      c.players[0].cash = 100;
      c.players[0].shares.skyhigh = 20;
      c.deeds.monolith = { owner: 1, stories: 0, mortgaged: false };
    });
    s = act(s, 0, { type: "roll" });
    expect(s.pending).toMatchObject({ kind: "raise", seat: 0, debt: { amount: 550, to: 1 } });
    s = act(s, 0, { type: "sellStock", company: "skyhigh", shares: 15 });
    expect(s.players[0].cash).toBe(100 + 15 * 30 - 550);
    expect(s.players[1].cash).toBe(5550);
  });
  it("goes bankrupt when everything cannot cover the debt: assets back, home, Bust badge", () => {
    let s = setup(aboutToRoll(s0, 0, 35, [1, 1]), (c) => {
      c.players[0].cash = 100;
      c.players[0].trophies = ["yacht"];
      c.trophyPool = c.trophyPool.filter((t) => t !== "yacht");
      c.deeds.monolith = { owner: 1, stories: 4, mortgaged: false };
    });
    s = act(s, 0, { type: "roll" });
    const p = s.players[0];
    expect(p.bust).toBe(true);
    expect(p.cash).toBe(0);
    expect(p.pos).toBeNull();
    expect(p.trophies).toEqual([]);
    expect(s.trophyPool.length).toBe(8);
    expect(s.players[1].cash).toBe(5000); // the landlord gets nothing
    expect(s.turn).toBe(1); // the turn ended
  });
});

describe("declaring victory and the Bitter Pill", () => {
  const rich = (o?: (c: GameState) => void) =>
    setup(s0, (c) => {
      c.turn = 0;
      c.pending = { kind: "turnEnd", seat: 0 };
      c.players[0].cash = 100_500;
      o?.(c);
    });
  it("cannot declare below the target", () => {
    expect(() => act(fresh(2, 1), fresh(2, 1).turn, { type: "declare" })).toThrow(/declare/);
  });
  it("wins when nobody swallows", () => {
    let s = act(rich(), 0, { type: "declare" });
    expect(s.pending).toMatchObject({ kind: "pill", seat: 1, declarer: 0 });
    s = act(s, 1, { type: "pass" });
    expect(s.phase).toBe("gameOver");
    expect(s.winner).toBe(0);
    expect(s.endReason).toBe("declared");
  });
  it("a swallowed pill bankrupts the taker and costs the declarer the same amount", () => {
    let s = act(rich(), 0, { type: "declare" });
    const amount = pillAmount(s, 1);
    s = act(s, 1, { type: "swallow" });
    expect(s.players[1].bust).toBe(true);
    expect(s.players[1].pillUsed).toBe(true);
    expect(s.players[0].cash).toBe(100_500 - amount);
    expect(s.phase).toBe("play");
    expect(s.pending).toEqual({ kind: "turnEnd", seat: 0 }); // the turn goes on
  });
  it("the declarer survives a pill that is too small", () => {
    let s = act(rich((c) => (c.players[0].cash = 120_000)), 0, { type: "declare" });
    s = act(s, 1, { type: "swallow" });
    expect(s.winner).toBe(0);
  });
  it("used pills are not offered again", () => {
    const s = act(rich((c) => (c.players[1].pillUsed = true)), 0, { type: "declare" });
    expect(s.winner).toBe(0);
  });
  it("the stalemate valve ends the game with the richest player", () => {
    let s = createGame({ numPlayers: 2, seed: 3, maxTurns: 2 }).state;
    s = setup(s, (c) => {
      c.pending = { kind: "turnEnd", seat: c.turn };
      c.players[1 - c.turn].cash = 9000;
    });
    s = act(s, s.turn, { type: "endTurn" });
    s = act(setup(s, (c) => (c.pending = { kind: "turnEnd", seat: c.turn })), s.turn, { type: "endTurn" });
    expect(s.endReason).toBe("stalemate");
    expect(s.winner).toBe(1 - fresh(2, 3).turn);
  });
});

describe("Showdown and High Roller", () => {
  it("Showdown forces opponents to play and the losers owe the stake", () => {
    const s = setup(s4, (c) => {
      c.turn = 0;
      c.pending = { kind: "showdown", seat: 0 };
      c.todo = [{ k: "endLanding", seat: 0, doubles: false }];
      c.rngState = rngFor([6, 2, 3]);
    });
    const r = act(s, 0, { type: "challenge", opponents: [1, 2], stake: 1000 });
    expect(r.players.map((p) => p.cash)).toEqual([7000, 4000, 4000, 5000]);
    expect(() => act(s, 0, { type: "challenge", opponents: [1], stake: 6000 })).toThrow(RuleError);
  });
  it("a bank bet pays from the Bank or loses to the Jar", () => {
    const s = setup(s0, (c) => {
      c.pending = { kind: "highRoller", seat: 0 };
      c.todo = [{ k: "endLanding", seat: 0, doubles: false }];
    });
    const win = act(setup(s, (c) => (c.rngState = rngFor([6, 6, 1, 1]))), 0, { type: "bankBet", stake: 700 });
    expect(win.players[0].cash).toBe(5700);
    const lose = act(setup(s, (c) => (c.rngState = rngFor([1, 1, 6, 6]))), 0, { type: "bankBet", stake: 700 });
    expect(lose.players[0].cash).toBe(4300);
    expect(lose.jar).toBe(2700);
  });
  it("player bets need acceptance", () => {
    let s = setup(s4, (c) => {
      c.turn = 0;
      c.pending = { kind: "highRoller", seat: 0 };
      c.todo = [{ k: "endLanding", seat: 0, doubles: false }];
      c.players[2].cash = 100;
    });
    s = act(s, 0, { type: "challenge", opponents: [1, 2, 3], stake: 500 });
    expect(s.pending).toMatchObject({ kind: "wager", seat: 1 });
    s = act(s, 1, { type: "respond", accept: false });
    expect(s.pending).toMatchObject({ kind: "wager", seat: 3 }); // seat 2 cannot cover it
    s = act(s, 3, { type: "respond", accept: true });
    const total = s.players.reduce((a, p) => a + p.cash, 0);
    expect(total).toBe(5000 + 5000 + 100 + 5000);
    expect([4500, 5500]).toContain(s.players[0].cash);
  });
});

describe("dares", () => {
  it("duel cards start a dare that only the host can settle", () => {
    let s = drawNext(s0, 0, "elbows");
    expect(s.pending).toMatchObject({ kind: "pickOpponents", dare: "armWrestle", rule: "one" });
    s = act(s, 0, { type: "challenge", opponents: [1] });
    expect(s.pending).toMatchObject({ kind: "dare", seat: HOST, dare: { kind: "armWrestle", participants: [0, 1], stake: 1000, mode: "duel" } });
    expect(viewFor(s, 0).toAct).toBe(HOST);
    expect(() => applyAction(s, 0, { type: "dareResult", winners: [0] })).toThrow(/host/);
    expect(() => applyAction(s, HOST, { type: "dareResult", winners: [3] })).toThrow(RuleError);
    const won = applyAction(s, HOST, { type: "dareResult", winners: [1] }).state;
    expect(won.players[0].cash).toBe(4000);
    expect(won.players[1].cash).toBe(6000);
    const draw = applyAction(s, HOST, { type: "dareResult", winners: [] }).state;
    expect(draw.players[0].cash).toBe(5000);
  });
  it("each loser pays each winner", () => {
    let s = drawNext(s4, 0, "serialBluffer");
    expect(() => act(s, 0, { type: "challenge", opponents: [1, 2] })).toThrow(/one opponent or all/);
    s = act(s, 0, { type: "challenge", opponents: [1, 2, 3] });
    s = applyAction(s, HOST, { type: "dareResult", winners: [1, 2, 3] }).state;
    expect(s.players.map((p) => p.cash)).toEqual([2000, 6000, 6000, 6000]);
  });
  it("penance: Push-Up Penance fail pays the fine; One-Foot Anthem fail skips a turn", () => {
    let s = drawNext(s0, 0, "golfCarts");
    expect(s.pending).toMatchObject({ kind: "cardChoice", options: ["pay", "penance"] });
    s = act(s, 0, { type: "choose", option: "penance" });
    expect(s.pending).toMatchObject({ kind: "dare", dare: { kind: "pushUp", participants: [0], mode: "penance" } });
    expect(applyAction(s, HOST, { type: "dareResult", winners: [0] }).state.players[0].cash).toBe(5000);
    expect(applyAction(s, HOST, { type: "dareResult", winners: [] }).state.players[0].cash).toBe(4000);
    let a = drawNext(s0, 0, "companySong");
    a = act(a, 0, { type: "choose", option: "perform" });
    a = applyAction(a, HOST, { type: "dareResult", winners: [] }).state;
    expect(a.players[0].skipTurns).toBe(1);
  });
  it("a skipped turn is lost", () => {
    let s = drawNext(s4, 0, "goodTiming");
    s = act(s, 0, { type: "choose", option: "skip" });
    s = act(s, 0, { type: "endTurn" });
    expect(s.turn).toBe(1);
    for (const q of [1, 2, 3]) s = act(setup(s, (c) => (c.pending = { kind: "turnEnd", seat: q })), q, { type: "endTurn" });
    expect(s.turn).toBe(1); // seat 0 skipped
    expect(s.players[0].skipTurns).toBe(0);
  });
});

describe("Hustle cards", () => {
  it("covers every card id", () => {
    expect(CARD_IDS.length).toBe(32);
  });
  it("windfalls and fines", () => {
    expect(drawNext(s0, 0, "photoFinish").players[0].cash).toBe(6500);
    const t = drawNext(s0, 0, "towed");
    expect(t.players[0].cash).toBe(4500);
    expect(t.jar).toBe(2500);
    const sock = act(drawNext(s0, 0, "mismatchedSocks"), 0, { type: "choose", option: "pay" });
    expect(sock.players[0].cash).toBe(4250);
  });
  it("Gala of Generosity gives half of everything away", () => {
    const s = drawNext(
      setup(s0, (c) => {
        c.players[0].cash = 5001;
        c.players[0].shares.tincan = 11;
        c.players[0].trophies = ["yacht", "chef", "crater"];
        c.trophyPool = c.trophyPool.filter((t) => !["yacht", "chef", "crater"].includes(t));
        c.deeds.ladder.owner = 0;
        c.deeds.monolith.owner = 0;
      }),
      0,
      "gala",
    );
    const p = s.players[0];
    expect(p.cash).toBe(2501);
    expect(p.shares.tincan).toBe(6);
    expect(p.trophies.length).toBe(2);
    expect(s.deeds.ladder.owner).toBeNull();
    expect(s.deeds.monolith.owner).toBe(0);
  });
  it("Old Roommate buys Skyhigh at $30; Soft Landing sells Blandco at $58", () => {
    let s = drawNext(s0, 0, "roommate");
    s = act(s, 0, { type: "buyShares", company: "skyhigh", shares: 100 });
    expect(s.players[0].cash).toBe(2000);
    const soft = drawNext(setup(s0, (c) => (c.players[0].shares.blandco = 10)), 0, "softLanding");
    expect(soft.players[0].cash).toBe(5580);
  });
  it("Corporate Raider is kept and buys an opponent's shares at the lowest price", () => {
    let s = drawNext(setup(s0, (c) => (c.players[1].shares.glitterpit = 50)), 0, "raider");
    expect(s.players[0].keepers).toEqual(["raider"]);
    expect(s.deck.length).toBe(31);
    s = act(s, 0, { type: "raid", target: 1, purchases: [{ company: "glitterpit", shares: 50 }] });
    expect(s.players[0].shares.glitterpit).toBe(50);
    expect(s.players[0].cash).toBe(5000 - 50 * 30);
    expect(s.players[1].cash).toBe(5000 + 50 * 30);
    expect(s.deck.length).toBe(32);
  });
  it("Double or Nothing and Perfect Timing act on one chosen holding", () => {
    const base = setup(s0, (c) => (c.players[0].shares.boxwell = 40));
    let s = drawNext(base, 0, "doubleOrNothing");
    expect(act(s, 0, { type: "pickCompany", company: null }).players[0].shares.boxwell).toBe(40);
    s = act(s, 0, { type: "pickCompany", company: "boxwell" });
    expect([0, 80]).toContain(s.players[0].shares.boxwell);
    const pt = act(drawNext(base, 0, "perfectTiming"), 0, { type: "pickCompany", company: "boxwell" });
    expect(pt.players[0].cash).toBe(5000 + 40 * 94);
  });
  it("needle cards", () => {
    expect(drawNext(s0, 0, "rumourMill").needle).toBe(5);
    expect(drawNext(s0, 0, "coldFeet").needle).toBe(-5);
    expect(act(drawNext(s0, 0, "lever"), 0, { type: "pickDirection", dir: "down" }).needle).toBe(-18); // -20 bounces off the end to -18
  });
  it("Bad Haircut sells the most valuable holding at its lowest price", () => {
    const s = drawNext(setup(s0, (c) => ((c.players[0].shares.skyhigh = 10), (c.players[0].shares.blandco = 20))), 0, "badHaircut");
    expect(s.players[0].shares.skyhigh).toBe(0);
    expect(s.players[0].shares.blandco).toBe(20);
    expect(s.players[0].cash).toBe(5000 + 10 * lowestPrice("skyhigh"));
  });
  it("Jetpack Rental resolves the chosen space", () => {
    const s = act(drawNext(s0, 0, "jetpack"), 0, { type: "pickSpace", space: 29 });
    expect(s.players[0].pos).toBe(29);
    expect(s.players[0].cash).toBe(7000);
  });
  it("Switcheroo swaps everything with the player on the left", () => {
    const s = drawNext(setup(s0, (c) => ((c.players[1].cash = 9999), (c.deeds.ladder.owner = 1))), 0, "switcheroo");
    expect(s.players[0].cash).toBe(9999);
    expect(s.players[0].home).toBe("bud");
    expect(s.deeds.ladder.owner).toBe(0);
  });
});

describe("views", () => {
  it("hide only the deck order", () => {
    const v = viewFor(s0, 0);
    expect((v as unknown as Record<string, unknown>).deck).toBeUndefined();
    expect(v.deckCount).toBe(32);
    expect(v.players[0].worth).toBe(5000);
    expect(Object.keys(v.prices)).toEqual([...COMPANY_IDS]);
    expect(SPACES.length).toBe(44);
    expect(DEEDS.monolith.price).toBe(1250);
  });
});
