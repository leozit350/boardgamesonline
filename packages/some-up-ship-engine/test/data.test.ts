import { describe, expect, it } from "vitest";
import {
  CARDS, CARD_IDS, COMPANIES, COMPANY_IDS, DEEDS, DEED_IDS, GAME_META, HOMES, HUSTLE_CARDS, SHARE_SUPPLY, SPACES, STOCK_CARD_SET, TROPHIES,
  TROPHY_IDS, highestPrice, lowestPrice, shareCards, stripRow,
} from "../src";

describe("board", () => {
  it("has 44 spaces with the right mix", () => {
    expect(SPACES.length).toBe(44);
    const count = (t: string) => SPACES.filter((s) => s.type === t).length;
    expect(count("company")).toBe(18);
    expect(count("meeting")).toBe(6);
    expect(count("realEstate")).toBe(4);
    expect(count("trophyShop")).toBe(4);
    expect(count("hustle")).toBe(4);
    for (const t of ["openMarket", "showdown", "jackpot", "payday", "meltdown", "audit", "highRoller", "middleman"]) expect(count(t)).toBe(1);
    for (const c of COMPANY_IDS) {
      expect(SPACES.filter((s) => s.type === "company" && s.company === c).length).toBe(3);
      expect(SPACES.filter((s) => s.type === "meeting" && s.company === c).length).toBe(1);
    }
  });
  it("corners move the needle 15 and point clockwise", () => {
    for (const i of [0, 11, 22, 33]) {
      expect(Math.abs(SPACES[i].delta)).toBe(15);
      expect(SPACES[i].arrow).toBe("cw");
    }
  });
  it("has the counter-clockwise exceptions and a two-way Payday", () => {
    expect(SPACES.filter((s) => s.arrow === "ccw").map((s) => s.index)).toEqual([6, 7, 9, 14, 24, 32, 34, 37]);
    expect(SPACES[38].arrow).toBe("both");
    expect(SPACES[38].delta).toBe(0);
  });
  it("dividends per company", () => {
    const divs = (c: string) => SPACES.filter((s) => s.company === c && s.type === "company").map((s) => s.dividend).sort((a, b) => a! - b!);
    expect(divs("glitterpit")).toEqual([4, 4, 13]);
    expect(divs("tincan")).toEqual([3, 6, 12]);
    expect(divs("flopbuster")).toEqual([6, 7, 10]);
    expect(divs("blandco")).toEqual([4, 4, 9]);
    expect(divs("boxwell")).toEqual([5, 5, 9]);
    expect(divs("skyhigh")).toEqual([4, 11, 14]);
  });
  it("home bases enter on notched company spaces", () => {
    expect(Object.values(HOMES).map((h) => h.entry).sort((a, b) => a - b)).toEqual([10, 21, 32, 43]);
    for (const h of Object.values(HOMES)) expect(SPACES[h.entry].type).toBe("company");
  });
});

describe("market strip", () => {
  it("has 39 columns with the published extremes", () => {
    const ranges = Object.fromEntries(COMPANY_IDS.map((c) => [c, [lowestPrice(c), highestPrice(c)]]));
    expect(ranges).toEqual({ glitterpit: [30, 182], tincan: [10, 124], flopbuster: [10, 124], blandco: [20, 58], boxwell: [18, 94], skyhigh: [30, 182] });
    for (const c of COMPANY_IDS) expect(stripRow(c).length).toBe(39);
    expect(stripRow("glitterpit")[19]).toBe(106);
    expect(stripRow("blandco")[19]).toBe(39);
  });
  it("stock cards add up to the supply", () => {
    expect(STOCK_CARD_SET.reduce((a, [d, n]) => a + d * n, 0)).toBe(SHARE_SUPPLY);
    expect(shareCards(1234)).toEqual([500, 500, 100, 100, 20, 10, 1, 1, 1, 1]);
  });
  it("every company has a name and colour", () => {
    for (const c of COMPANY_IDS) expect(COMPANIES[c].name.length).toBeGreaterThan(3);
  });
});

describe("content", () => {
  it("deeds, trophies and the Hustle deck", () => {
    expect(DEED_IDS.map((d) => DEEDS[d].price)).toEqual([1100, 1000, 900, 1250]);
    for (const d of DEED_IDS) expect(SPACES[DEEDS[d].board].deed).toBe(d);
    expect(TROPHY_IDS.length).toBe(8);
    expect(new Set(TROPHY_IDS.map((t) => TROPHIES[t].name)).size).toBe(8);
    expect(HUSTLE_CARDS.length).toBe(32);
    expect(new Set(CARD_IDS).size).toBe(32);
    expect(HUSTLE_CARDS.filter((c) => c.effect.type === "keeper").map((c) => c.id)).toEqual(["raider", "loophole"]);
    expect(HUSTLE_CARDS.filter((c) => c.effect.type === "duel").length).toBe(7);
    for (const id of CARD_IDS) expect(CARDS[id].text.length).toBeGreaterThan(20);
  });
  it("meta carries the credit line", () => {
    expect(GAME_META.id).toBe("some-up-ship");
    expect(GAME_META.credit).toMatch(/^Unofficial fan re-implementation/);
  });
});
