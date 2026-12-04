// The 44-space ring, the four home bases and the space names.
// Index 0 is the bottom-left corner; indices increase clockwise (up the left side, along the top,
// down the right side, along the bottom). "cw" moves to index + 1, "ccw" to index - 1.

import type { Arrow, CompanyId, DeedId, HomeId, SpaceType } from "./types";
import { COMPANIES } from "./stocks";
import { DEEDS } from "./realEstate";

export const BOARD_SIZE = 44;

export interface Space {
  index: number;
  type: SpaceType;
  name: string;
  /** Company spaces and Board Meetings. */
  company: CompanyId | null;
  /** Company spaces only: paid per share owned to the player who lands here. */
  dividend: number | null;
  deed: DeedId | null;
  /** Market needle move on landing: > 0 = Up n, < 0 = Down n, 0 = none (Payday). */
  delta: number;
  /** Direction of the NEXT move from this space. */
  arrow: Arrow;
  corner: boolean;
}

export const SPACE_NAMES: Record<Exclude<SpaceType, "company" | "meeting" | "realEstate">, string> = {
  meltdown: "Market Meltdown",
  trophyShop: "Trophy Shop",
  showdown: "Showdown",
  hustle: "Hustle",
  audit: "Audit Day",
  openMarket: "Open Market",
  highRoller: "High Roller Lounge",
  jackpot: "Jackpot Jar",
  middleman: "Middleman's Cut",
  payday: "Payday",
};

type Row = [type: SpaceType, ref: string | null, dividend: number | null, delta: number, arrow: Arrow];

const ROWS: Row[] = [
  ["meltdown", null, null, -15, "cw"], // 0 corner
  ["trophyShop", null, null, 3, "cw"],
  ["meeting", "glitterpit", null, 1, "cw"],
  ["company", "blandco", 9, 3, "cw"],
  ["realEstate", "penthouse", null, 4, "cw"],
  ["meeting", "flopbuster", null, 2, "cw"],
  ["company", "tincan", 12, 3, "ccw"],
  ["showdown", null, null, -4, "ccw"],
  ["hustle", null, null, -2, "cw"],
  ["meeting", "skyhigh", null, 1, "ccw"],
  ["company", "boxwell", 5, -4, "cw"], // 10: entry from Slick Vinnie's base
  ["audit", null, null, 15, "cw"], // 11 corner
  ["company", "flopbuster", 10, 2, "cw"],
  ["company", "tincan", 3, -1, "cw"],
  ["trophyShop", null, null, -3, "ccw"],
  ["openMarket", null, null, -2, "cw"],
  ["realEstate", "ladder", null, 2, "cw"],
  ["company", "glitterpit", 13, -4, "cw"],
  ["hustle", null, null, -1, "cw"],
  ["company", "skyhigh", 4, 2, "cw"],
  ["meeting", "boxwell", null, -3, "cw"],
  ["company", "tincan", 6, -2, "cw"], // 21: entry from Bud's base
  ["highRoller", null, null, -15, "cw"], // 22 corner
  ["company", "blandco", 4, 1, "cw"],
  ["company", "flopbuster", 7, -1, "ccw"],
  ["trophyShop", null, null, -4, "cw"],
  ["realEstate", "blueprint", null, -1, "cw"],
  ["hustle", null, null, -1, "cw"],
  ["company", "boxwell", 9, 2, "cw"],
  ["jackpot", null, null, -1, "cw"],
  ["company", "glitterpit", 4, 2, "cw"],
  ["meeting", "blandco", null, -1, "cw"],
  ["company", "skyhigh", 14, 3, "ccw"], // 32: entry from Thaddeus's base
  ["middleman", null, null, 15, "cw"], // 33 corner
  ["company", "flopbuster", 6, 1, "ccw"],
  ["company", "blandco", 4, 2, "cw"],
  ["trophyShop", null, null, -2, "cw"],
  ["realEstate", "monolith", null, -2, "ccw"],
  ["payday", null, null, 0, "both"],
  ["company", "skyhigh", 11, -1, "cw"],
  ["hustle", null, null, -4, "cw"],
  ["company", "glitterpit", 4, 2, "cw"],
  ["meeting", "tincan", null, -1, "cw"],
  ["company", "boxwell", 5, 2, "cw"], // 43: entry from the Duchess's base
];

export const SPACES: readonly Space[] = ROWS.map(([type, ref, dividend, delta, arrow], index) => {
  const company = type === "company" || type === "meeting" ? (ref as CompanyId) : null;
  const deed = type === "realEstate" ? (ref as DeedId) : null;
  let name: string;
  if (type === "company") name = COMPANIES[company!].name;
  else if (type === "meeting") name = `${COMPANIES[company!].name} Board Meeting`;
  else if (type === "realEstate") name = DEEDS[deed!].name;
  else name = SPACE_NAMES[type];
  return { index, type, name, company, dividend, deed, delta, arrow, corner: index % 11 === 0 };
});

export const PAYDAY_INDEX = 38;

export interface HomeBase {
  id: HomeId;
  name: string;
  /** Short flavour line for the UI. */
  blurb: string;
  /** Board corner the base sits in. */
  corner: "BL" | "TL" | "TR" | "BR";
  /** The notched space you enter on: it counts as step 1 of your first roll and its arrow sets the direction. */
  entry: number;
  color: string;
}

export const HOMES: Record<HomeId, HomeBase> = {
  duchess: { id: "duchess", name: "Duchess Penny Pinchworth", blurb: "Old money, older grudges.", corner: "BL", entry: 43, color: "#c2185b" },
  vinnie: { id: "vinnie", name: "Slick Vinnie Velour", blurb: "Never paid retail in his life.", corner: "TL", entry: 10, color: "#00897b" },
  bud: { id: "bud", name: "Bud Lunchpail", blurb: "Self-made, and he'll tell you about it.", corner: "TR", entry: 21, color: "#6d4c41" },
  thaddeus: { id: "thaddeus", name: "Thaddeus Goldworthy IV", blurb: "Fourth of his name, first in line.", corner: "BR", entry: 32, color: "#3949ab" },
};

/** Home bases assigned by seat (2 players sit in opposite corners). */
export const HOME_ORDER: readonly HomeId[] = ["duchess", "bud", "vinnie", "thaddeus"];
