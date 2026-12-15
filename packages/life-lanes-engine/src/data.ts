// =====================================================================================================
// LIFE LANES GAME DATA: everything printed on the board, the cards and the career table.
//
// Everything that is printed on the board, the cards or the career table lives here, plus every
// number the published rules leave unknown. The engine (game.ts) only reads these exports, so this
// file can be replaced wholesale as long as the exported names and shapes stay the same.
//
//   1. PLACEHOLDER NUMBERS     spin range, lottery prize growth
//   2. CAREERS                 24 careers x 7 salary steps (salaries and d/P/c requirements verified against
//                              photos of the career cards; career and job titles are our own words)
//   3. BOARD                   the ring of STARTs and the four section tracks, space by space (verified against
//                              photos of the board), plus our own drawing coordinates
//   4. LIFE CARDS              84 cards, one event per section (effects follow the published cards, text is our own)
//
// Items marked PLACEHOLDER are our own guesses and are listed in docs/DESIGN.md ("Life Lanes").
// =====================================================================================================

// ----------------------------------------------------------------------------- 1. PLACEHOLDER NUMBERS

/** PLACEHOLDER: the spin range (inclusive). The real range is unknown; 1-10 assumed. */
export const SPIN_MIN = 1;
export const SPIN_MAX = 10;
/** CHANCE is a spin of 0, 1 or 2 (confirmed by the rulebook); each assumed equally likely. Lists the faces. */
export const CHANCE_FACES = [0, 1, 2] as const;
/** The lottery prize at the start of every draw: a random multiple of $1,000 in this range (the pod
 *  rolls through amounts and settles on one; range read from a film of the pod). */
export const LOTTERY_PRIZE_MIN = 25_000;
export const LOTTERY_PRIZE_MAX = 140_000;
/** PLACEHOLDER: the prize grows by this much after every spin of a draw that nobody wins. */
export const LOTTERY_GROWTH = 25_000;
/** Lottery numbers are picked from 1..LOTTERY_MAX. */
export const LOTTERY_MAX = 10;
/** Numbers the lander picks; every other player picks LOTTERY_OTHER_PICKS. */
export const LOTTERY_LANDER_PICKS = 3;
export const LOTTERY_OTHER_PICKS = 1;
/** Earn a Degree / Earn a Ph.D LIFE points. The cost is on the Pay Tuition spaces ($20k / $10k), always paid. */
export const DEGREE_LIFE = 2_000;
export const PHD_LIFE = 3_000;
/** Pay Travel Expenses. */
export const TRAVEL_COST = 20_000;
/** Business Venture / Auction stakes: INVEST_MIN..INVEST_MAX in steps of INVEST_STEP. */
export const INVEST_MIN = 10_000;
export const INVEST_MAX = 100_000;
export const INVEST_STEP = 10_000;
/** Marriage: each other player pays this; anniversary (already married) pays the second number. */
export const WEDDING_GIFT = 1_000;
export const ANNIVERSARY_GIFT = 500;
export const WEDDING_LIFE = 3_000;
export const ANNIVERSARY_LIFE = 3_000;
/** Each other player pays this per new baby. */
export const BABY_GIFT = 500;
export const MAX_BABIES_PER_YEAR = 2;
export const MAX_BABIES = 9;
/** The secret money-to-LIFE rate is a whole number of dollars per LIFE point in this range (rulebook: $80..$120, $100 on average). */
export const RATE_MIN = 80;
export const RATE_MAX = 120;

/** Houses (max one of each) and cars (max one of each). */
export const HOUSES = [
  { id: "house1", name: "Garden Flat", price: 200_000 },
  { id: "house2", name: "Family House", price: 500_000 },
  { id: "house3", name: "Hilltop Villa", price: 1_000_000 },
] as const;
export const CARS = [
  { id: "econ", name: "Economy car", price: 10_000, moveBonus: 1, lifePerTurn: 100 },
  { id: "lux", name: "Luxury car", price: 50_000, moveBonus: 2, lifePerTurn: 200 },
] as const;

// ----------------------------------------------------------------------------- 2. CAREERS

/** Requirement for reaching a salary step: "" none, "d" a degree, "P" a Ph.D, "c" a CHANCE spin (1 or 2). */
export type StepReq = "" | "d" | "P" | "c";
export interface CareerStep { salary: number; req: StepReq; title: string }
export interface Career { id: number; name: string; steps: CareerStep[] }

function money(s: string): number {
  const m = s.trim().match(/^([\d.]+)([kM])$/);
  if (!m) throw new Error("bad salary " + s);
  return Math.round(parseFloat(m[1]) * (m[2] === "k" ? 1_000 : 1_000_000));
}
/** `salaries`: seven comma-separated steps like "250k d"; `titles`: seven job titles separated by "|". */
function career(id: number, name: string, titles: string, salaries: string): Career {
  const t = titles.split("|");
  const s = salaries.split(",");
  if (t.length !== 7 || s.length !== 7) throw new Error("career " + name + " needs 7 steps");
  return {
    id,
    name,
    steps: s.map((x, i) => {
      const [amt, req = ""] = x.trim().split(/\s+/);
      return { salary: money(amt), req: req as StepReq, title: t[i].trim() };
    }),
  };
}

/** The 24 careers. Salaries and d/P/c requirements are verified against photos of the published career cards; names are ours. */
export const CAREERS: Career[] = [
  career(0, "Stage & Screen", "Extra|Understudy|Supporting Player|Lead Player|Headliner|Box-Office Draw|Screen Legend", "5k, 18k, 35k, 80k, 500k c, 1M c, 2M c"),
  career(1, "Cartoon Studio", "Sketch Intern|In-Betweener|Storyboarder|Lead Animator|Art Director|Studio Director|Studio Founder", "5k, 18k, 40k, 85k, 250k d, 600k d, 1.3M c"),
  career(2, "Fine Arts", "Gallery Helper|Illustrator|Exhibiting Artist|Art Lecturer|Curator|Museum Director|Celebrated Master", "5k, 21k, 45k d, 110k d, 350k d, 550k d, 900k c"),
  career(3, "Flight", "Ground Crew|Cabin Crew|Tower Assistant|First Officer|Captain|Flight Researcher|Airline Chief", "5k, 22k, 45k, 90k d, 250k d, 500k P, 1.2M c"),
  career(4, "Style Salon", "Salon Sweeper|Stylist|Senior Stylist|Salon Owner|Style Guru|Product Line Founder|Beauty Mogul", "5k, 20k, 45k, 90k, 300k c, 500k c, 2M c"),
  career(5, "On Air", "Studio Runner|Board Operator|Weather Reporter|News Anchor|Talk Show Host|Network Executive|Media Icon", "5k, 20k, 40k, 80k d, 350k d, 650k d, 2M c"),
  career(6, "Construction", "Site Labourer|Carpenter|Foreman|Site Manager|Contractor|Architect|Property Developer", "5k, 22k, 45k, 90k, 250k, 600k d, 1.5M c"),
  career(7, "Software", "Help Desk|Junior Coder|Developer|Senior Engineer|Systems Architect|Tech Lead|App Tycoon", "5k, 20k, 40k, 80k, 300k d, 600k d, 2M c"),
  career(8, "Head Office", "Mail Clerk|Assistant|Analyst|Manager|Vice President|Chief Strategist|Chair of the Board", "5k, 18k, 50k d, 100k d, 300k d, 500k P, 1M c"),
  career(9, "Justice", "Records Clerk|Patrol Officer|Detective|Prosecutor|Judge|Appeals Judge|High Court Justice", "5k, 25k, 50k d, 120k d, 250k P, 500k P, 1.2M c"),
  career(10, "Product Design", "Drafting Aide|Junior Designer|Designer|Senior Designer|Design Lead|Creative Director|Design House Owner", "5k, 22k, 50k d, 90k d, 250k d, 500k d, 1M c"),
  career(11, "Teaching", "Hall Monitor|Tutor|Teacher|Head of Year|Professor|Dean|University President", "5k, 20k, 40k d, 90k d, 250k P, 600k P, 1M c"),
  career(12, "Green Work", "Trail Volunteer|Park Ranger|Recycling Manager|Energy Auditor|Conservation Lead|Climate Scientist|Clean Energy Magnate", "5k, 25k, 45k, 100k, 250k, 500k d, 1.2M c"),
  career(13, "Medicine", "Orderly|Nurse|Pharmacist|Doctor|Surgeon|Chief of Medicine|Medical Pioneer", "5k, 25k, 60k d, 120k P, 300k P, 500k P, 1M c"),
  career(14, "Hotels & Dining", "Dishwasher|Waiter|Sous Chef|Head Chef|Hotel Manager|Restaurateur|Hotel Chain Owner", "5k, 20k, 45k, 85k, 250k, 500k d, 1.2M c"),
  career(15, "News Desk", "Copy Runner|Fact Checker|Reporter|Columnist|Editor|Editor in Chief|Publisher", "5k, 21k, 55k d, 90k d, 200k d, 600k d, 1.5M c"),
  career(16, "Service Corps", "Recruit|Corporal|Sergeant|Lieutenant|Captain|Colonel|General", "5k, 21k, 50k, 100k d, 250k d, 400k d, 1M c"),
  career(17, "Odd Jobs", "Dog Walker|Courier|Handyman|Event Planner|Talent Scout|Fixer|Lucky Tycoon", "5k, 18k, 40k, 80k, 300k, 500k, 2M c"),
  career(18, "Shops", "Stock Clerk|Cashier|Shift Lead|Store Manager|Regional Manager|Head Buyer|Chain Owner", "5k, 21k, 40k, 80k, 250k, 400k d, 1.5M c"),
  career(19, "Music", "Busker|Session Player|Band Member|Touring Act|Chart Topper|Arena Act|Living Legend", "5k, 20k, 30k, 60k, 300k c, 600k c, 1.5M c"),
  career(20, "Lab Science", "Glassware Washer|Lab Technician|Research Assistant|Researcher|Senior Scientist|Lab Director|Prize Winner", "5k, 20k, 40k, 75k d, 320k d, 550k d, 2M c"),
  career(21, "Own Shop", "Market Stall|Kiosk Owner|Shopkeeper|Two-Shop Owner|Franchise Owner|Regional Brand|Household Name", "5k, 19k, 50k, 110k, 250k, 500k d, 1M c"),
  career(22, "Pro Sports", "Ball Fetcher|Amateur|Reserve|Starter|All-Star|Team Captain|Hall of Famer", "5k, 22k, 40k, 120k c, 350k, 600k, 2M c"),
  career(23, "Writing", "Blogger|Copywriter|Staff Writer|Novelist|Bestseller|Screenwriter|Literary Giant", "5k, 25k, 45k d, 120k d, 350k d, 550k d, 1M c"),
];

// ----------------------------------------------------------------------------- 3. BOARD

/** Sections in a fixed order; a space's `section` is an index into this list. */
export const SECTIONS = [
  { key: "earn", name: "Earn It" },
  { key: "learn", name: "Learn It" },
  { key: "live", name: "Live It" },
  { key: "love", name: "Love It" },
] as const;
export const EARN = 0, LEARN = 1, LIVE = 2, LOVE = 3;

export type SpaceKind =
  | "start" | "blank"
  | "promo1" | "promo2" | "venture" // Earn It
  | "pay" | "degree" | "newCareer" | "phd" // Learn It
  | "travel" | "lifePoints" | "auction" // Live It
  | "marriage" | "tryBaby" | "babyBoy" | "babyGirl" | "twins" // Love It
  | "house" | "car" | "lottery"; // anywhere

/**
 * Space colours. red: STOP there even with moves left, resolve, the turn ends. pink: resolve when
 * passed or landed on, then keep moving. plain: resolve only when landed on. start: a START space.
 */
export type SpaceColor = "start" | "red" | "pink" | "plain";
export const KIND_COLOR: Record<SpaceKind, SpaceColor> = {
  start: "start", blank: "plain",
  promo1: "pink", promo2: "pink", venture: "plain",
  pay: "pink", degree: "pink", newCareer: "pink", phd: "red",
  travel: "red", lifePoints: "pink", auction: "plain",
  marriage: "red", tryBaby: "red", babyBoy: "plain", babyGirl: "plain", twins: "plain",
  house: "plain", car: "plain", lottery: "plain",
};

/** A space on a track: a kind, or [kind, amount, printed name] for PAY / +LIFE spaces. */
type Cell = SpaceKind | [SpaceKind, number, string];
/** Pay Tuition on the way to the degree ($20k) and to the Ph.D ($10k). */
const PAY_DEGREE: Cell = ["pay", 20_000, "Pay Tuition"];
const PAY_PHD: Cell = ["pay", 10_000, "Pay Tuition"];
const GOOD_TIMES: Cell = ["lifePoints", 1_000, "Good Times"];
const AWESOME: Cell = ["lifePoints", 5_000, "Awesome Adventure"];

type Pt = [number, number];
/**
 * A run of spaces between two junctions of a section's track. "S" is the section's START, "E" the
 * last ring space before the next START (where the track rejoins the ring); other names are
 * junction spaces (plain blank spaces). The segments leaving a junction are listed in the order
 * of its `next` (the first one is the default). `route` names the choice at a fork; `via` are
 * drawing waypoints.
 */
interface Seg { from: string; to: string; cells: Cell[]; route?: string; via?: Pt[] }
/**
 * A section: `ring` blank ring spaces follow its START (on the way to the next START), and a
 * track runs from the START through junctions to the last of those ring spaces. Node and
 * waypoint coordinates are in a canonical frame (the Love It corner, top left); the other
 * sections are the same frame turned clockwise.
 */
interface Track { ring: number; nodes: Record<string, Pt>; segs: Seg[] }

/**
 * The board, verified against photos of the published board: the ring of STARTs and every
 * track space by space. The number of ring spaces after each START (2 / 3 / 3 / 2) was read from
 * a photo and is the one board detail still assumed. The drawing coordinates are our own
 * schematic layout.
 */
const TRACKS: Record<number, Track> = {
  [EARN]: {
    ring: 2,
    nodes: { A: [34, 37], B: [5, 28], N: [24, 15], M: [34, 22] },
    segs: [
      { from: "S", to: "A", route: "Into Earn It", cells: ["blank"] },
      { from: "A", to: "M", route: "Promotion lane", via: [[27, 30]], cells: ["car", "blank", "lottery", "promo1"] },
      { from: "A", to: "B", route: "Venture lane", via: [[24, 40], [12, 38]], cells: ["blank", "house", "blank", "lottery", "blank", "venture", "car"] },
      { from: "B", to: "N", route: "Short cut", cells: ["venture", "blank"] },
      { from: "B", to: "N", route: "Big venture lane", via: [[3, 15], [16, 10]], cells: ["venture", "house", "venture", "blank", "venture", "venture", "car", "venture"] },
      { from: "N", to: "M", cells: ["car", "promo2"] },
      { from: "M", to: "E", via: [[44, 24], [50, 31]], cells: ["blank", "car", "blank", "house"] },
    ],
  },
  [LOVE]: {
    ring: 2,
    nodes: { F1: [30, 39], F2: [18, 12], K: [40, 24], J: [36, 32] },
    segs: [
      { from: "S", to: "F1", route: "Into Love It", cells: ["blank", "car"] },
      { from: "F1", to: "F2", route: "Wedding lane", via: [[18, 40], [6, 34], [5, 20]], cells: ["blank", "house", "blank", "house", "car", "lottery", "blank", "house", "marriage"] },
      { from: "F1", to: "J", route: "Short cut", via: [[24, 30]], cells: ["car", "blank", "lottery"] },
      { from: "F2", to: "K", route: "Baby lane", via: [[26, 4], [42, 4], [47, 14]], cells: ["babyBoy", "babyGirl", "twins", "house", "babyBoy", "blank", "babyGirl", "tryBaby"] },
      { from: "F2", to: "K", route: "Twins lane", cells: ["blank", "twins"] },
      { from: "K", to: "J", cells: ["car"] },
      { from: "J", to: "E", via: [[44, 30], [50, 32]], cells: ["blank", "house", "blank"] },
    ],
  },
  [LIVE]: {
    ring: 3,
    nodes: { G1: [28, 36], G2: [16, 12], H: [40, 18], L: [54, 29] },
    segs: [
      { from: "S", to: "G1", route: "Into Live It", cells: ["car", "blank"] },
      { from: "G1", to: "G2", route: "Travel lane", via: [[20, 30], [16, 20]], cells: ["travel", "car", "blank", "house", "blank", "lottery"] },
      { from: "G1", to: "L", route: "Good Times lane", via: [[36, 31], [46, 31]], cells: ["lottery", "car", GOOD_TIMES, "blank"] },
      { from: "G2", to: "H", route: "Auction lane", via: [[22, 4], [36, 4], [46, 10]], cells: ["blank", "auction", "lottery", "auction", "auction", "blank", "auction", "blank", "blank"] },
      { from: "G2", to: "H", route: "Short cut", cells: ["blank", "auction", "blank"] },
      { from: "H", to: "L", via: [[49, 21]], cells: ["car", "house", AWESOME] },
      { from: "L", to: "E", cells: ["house"] },
    ],
  },
  [LEARN]: {
    ring: 3,
    nodes: { F: [26, 38], G: [7, 17], N2: [33, 17], Q: [52, 27] },
    segs: [
      { from: "S", to: "F", route: "Into Learn It", cells: ["blank", "blank", "blank"] },
      { from: "F", to: "G", route: "Degree lane", via: [[14, 40], [5, 32]], cells: [PAY_DEGREE, "blank", "blank", "blank", "blank", "lottery", "blank", "car", "degree"] },
      { from: "F", to: "Q", route: "New career lane", via: [[32, 31], [42, 31]], cells: ["blank", "blank", "house", "blank", "blank", "newCareer"] },
      { from: "G", to: "N2", route: "Short cut", cells: ["house", "blank"] },
      { from: "G", to: "N2", route: "Ph.D lane", via: [[17, 6], [28, 3], [40, 7]], cells: [PAY_PHD, "blank", "car", "blank", "blank", "lottery", "blank", "house", "phd"] },
      { from: "N2", to: "Q", via: [[44, 19]], cells: ["blank", "blank"] },
      { from: "Q", to: "E", cells: ["blank"] },
    ],
  },
};
/** Ring order, clockwise from the top left. */
const RING_ORDER = [LOVE, LIVE, LEARN, EARN];

/** Board drawing area: coordinates are in a BOARD_W x BOARD_H box (the web client draws a disc per space). */
export const BOARD_W = 100;
export const BOARD_H = 100;
/** Drawing radius of a space (no two space centres are closer than 2 * SPACE_R). */
export const SPACE_R = 1.75;

/** start: a START space; ring: between STARTs; main: on a section's default route; side: on another branch. */
export type Lane = "start" | "ring" | "main" | "side";
export interface SpaceDef {
  /** Global id = index into SPACES. */
  id: number;
  section: number;
  lane: Lane;
  /** START 0; ring spaces 0.. after their START; track spaces 0.. per section in build order. */
  index: number;
  kind: SpaceKind;
  color: SpaceColor;
  /** PAY amount ($) or +LIFE amount (points) printed on the space. */
  amount?: number;
  /** Printed name, when the space has one (Pay Tuition, Good Times ...). */
  label?: string;
    /** First space of a branch leaving a fork: the name of that choice ("Baby lane" ...). */
  route?: string;
  /** Spaces you may move to next: one, or two at a fork (the first is the default). */
  next: number[];
  x: number;
  y: number;
}

/** `n` points spaced evenly by arc length along a densely sampled curve (endpoints excluded). */
function spaced(pts: Pt[], n: number): Pt[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = cum[cum.length - 1];
  const out: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const d = (total * (k + 1)) / (n + 1);
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    out.push([pts[i - 1][0] + f * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + f * (pts[i][1] - pts[i - 1][1])]);
  }
  return out;
}

/** A smooth (centripetal Catmull-Rom) curve through `pts`, densely sampled. */
function smooth(pts: Pt[]): Pt[] {
  const n = pts.length;
  const ext = (a: Pt, b: Pt): Pt => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const P = [ext(pts[0], pts[1]), ...pts, ext(pts[n - 1], pts[n - 2])];
  const knot = (a: Pt, b: Pt) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    const t1 = knot(p0, p1), t2 = t1 + knot(p1, p2), t3 = t2 + knot(p2, p3);
    for (let s = 1; s <= 60; s++) {
      const t = t1 + ((t2 - t1) * s) / 60;
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => [((tb - t) * a[0] + (t - ta) * b[0]) / (tb - ta), ((tb - t) * a[1] + (t - ta) * b[1]) / (tb - ta)];
      const a1 = lerp(p0, p1, 0, t1), a2 = lerp(p1, p2, t1, t2), a3 = lerp(p2, p3, t2, t3);
      out.push(lerp(lerp(a1, a2, 0, t2), lerp(a2, a3, t1, t3), t1, t2));
    }
  }
  return out;
}

/** Canonical (Love It corner) coordinates turned clockwise into `section`'s corner. */
function turn(section: number, [x, y]: Pt): Pt {
  if (section === LIVE) return [BOARD_W - y, x];
  if (section === LEARN) return [BOARD_W - x, BOARD_H - y];
  if (section === EARN) return [y, BOARD_H - x];
  return [x, y];
}

function buildBoard(): SpaceDef[] {
  const out: SpaceDef[] = [];
  const add = (section: number, lane: Lane, index: number, c: Cell, [x, y]: Pt): SpaceDef => {
    const [kind, amount, label]: [SpaceKind, number?, string?] = typeof c === "string" ? [c] : c;
    const sp: SpaceDef = { id: out.length, section, lane, index, kind, color: KIND_COLOR[kind], next: [], x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    if (amount !== undefined) sp.amount = amount;
    if (label !== undefined) sp.label = label;
    out.push(sp);
    return sp;
  };
  const CX = BOARD_W / 2, CY = BOARD_H / 2, RING_R = 11.5;
  const polar = (deg: number): Pt => [CX + RING_R * Math.cos((deg * Math.PI) / 180), CY + RING_R * Math.sin((deg * Math.PI) / 180)];
  // Ring: each START, then its section's ring spaces, evenly spread up to the next START.
  const ringIds: number[] = [];
  const startOf: Record<number, number> = {};
  const endOf: Record<number, number> = {};
  RING_ORDER.forEach((sec, k) => {
    const a0 = -135 + 90 * k, cnt = TRACKS[sec].ring;
    startOf[sec] = add(sec, "start", 0, "start", polar(a0)).id;
    ringIds.push(startOf[sec]);
    for (let g = 0; g < cnt; g++) ringIds.push((endOf[sec] = add(sec, "ring", g, "blank", polar(a0 + (90 * (g + 1)) / (cnt + 1))).id));
  });
  ringIds.forEach((id, i) => { out[id].next = [ringIds[(i + 1) % ringIds.length]]; });
  // Tracks.
  for (const sec of RING_ORDER) {
    const tr = TRACKS[sec];
    const exits = (name: string) => tr.segs.filter((s) => s.from === name);
    // The default route (first exit at every junction) is the "main" lane.
    const main = new Set<Seg>();
    for (let at = "S"; at !== "E";) {
      const s = exits(at)[0];
      if (!s || main.has(s)) throw new Error("track without an end");
      main.add(s);
      at = s.to;
    }
    const mainNodes = new Set([...main].map((s) => s.to));
    const nodeId: Record<string, number> = { S: startOf[sec], E: endOf[sec] };
    const where = (name: string): Pt => (name in nodeId ? [out[nodeId[name]].x, out[nodeId[name]].y] : turn(sec, tr.nodes[name]));
    const runs: { seg: Seg; spaces: SpaceDef[] }[] = [];
    let index = 0;
    for (const seg of tr.segs) {
      const lane: Lane = main.has(seg) ? "main" : "side";
      const pts = spaced(smooth([where(seg.from), ...(seg.via ?? []).map((p) => turn(sec, p)), where(seg.to)]), seg.cells.length);
      const spaces = seg.cells.map((c, i) => add(sec, lane, index++, c, pts[i]));
      spaces.forEach((sp, i) => { if (i + 1 < spaces.length) sp.next = [spaces[i + 1].id]; });
      if (seg.from === "S" || exits(seg.from).length > 1) {
        if (!seg.route) throw new Error("fork without a route name");
        spaces[0].route = seg.route;
      }
      runs.push({ seg, spaces });
      if (!(seg.to in nodeId)) nodeId[seg.to] = add(sec, mainNodes.has(seg.to) ? "main" : "side", index++, "blank", where(seg.to)).id;
    }
    for (const { seg, spaces } of runs) {
      out[nodeId[seg.from]].next.push(spaces[0].id);
      spaces[spaces.length - 1].next = [nodeId[seg.to]];
    }
  }
  return out;
}

export const SPACES: SpaceDef[] = buildBoard();
/** Global id of each section's START space (index = section). */
export const START_SPACES: number[] = SECTIONS.map((_, s) => SPACES.find((sp) => sp.section === s && sp.kind === "start")!.id);

// ----------------------------------------------------------------------------- 4. LIFE CARDS

/**
 * Effects of a LIFE card event. Amounts follow the published cards; the texts are our own words.
 *   cash n          the bank pays you n (negative: you pay the bank)
 *   life n          you gain n LIFE points (negative: you lose them)
 *   promote         one promotion (step requirements apply; a CHANCE step spins)
 *   demote          your salary moves back one step
 *   loseSalary      pay one year's salary (your current salary) to the bank
 *   goStart n       go straight to the START space of section n (your move ends there)
 *   othersCash n    every other player gets n from the bank (negative: each pays)
 *   lifeAll n       every player gains n LIFE
 *   cashKids n      n dollars per child you have
 *   adoptTwins      if you are married, +2 children
 *   restartCareer   choose another career and start again at step 1
 *   pick            choose another player (with children, if `kids`); `them` happens to that player;
 *                   `join` moves that player's pawn to your space. Always the last effect.
 */
export type Effect =
  | { k: "cash" | "life" | "goStart" | "othersCash" | "lifeAll" | "cashKids"; n: number }
  | { k: "promote" | "demote" | "loseSalary" | "adoptTwins" | "restartCareer" }
  | { k: "pick"; them: Effect[]; kids?: boolean; join?: boolean };

export interface CardEvent { text: string; fx: Effect[] }
/** One LIFE card: one event per section, in SECTIONS order (Earn, Learn, Live, Love). */
export interface LifeCard { id: number; events: [CardEvent, CardEvent, CardEvent, CardEvent] }

type Ev = [string, ...Effect[]];
const C = (n: number): Effect => ({ k: "cash", n });
const L = (n: number): Effect => ({ k: "life", n });
const P: Effect = { k: "promote" };
const D: Effect = { k: "demote" };
const LOSE_SALARY: Effect = { k: "loseSalary" };
const GO = (section: number): Effect => ({ k: "goStart", n: section });
const OTHERS = (n: number): Effect => ({ k: "othersCash", n });
const ALL_LIFE = (n: number): Effect => ({ k: "lifeAll", n });
const PER_KID = (n: number): Effect => ({ k: "cashKids", n });
const ADOPT: Effect = { k: "adoptTwins" };
const RESTART: Effect = { k: "restartCareer" };
const PICK = (them: Effect[], o: { kids?: boolean; join?: boolean } = {}): Effect => ({ k: "pick", them, ...o });
/** "Choose another player. Both: ..." */
const BOTH = (...fx: Effect[]): Effect[] => [...fx, PICK(fx)];

/** The 84 LIFE cards as [Earn It, Learn It, Live It, Love It]. The effects follow the published cards. */
const CARDS: [Ev, Ev, Ev, Ev][] = [
  [["You take a second job mowing lawns.", C(7_000)], ["You join a marching band.", L(300)], ["You swim alongside dolphins.", L(200)], ["Your grandmother's 100th birthday party is a hit: she dances all night.", L(900)]],
  [["You sponsor a local ball team and they win the league.", L(1_000)], ["You finish a programming course.", L(200)], ["A national gallery hangs one of your paintings.", L(1_000)], ["The family plants trees together.", L(100)]],
  [["Dinosaur bones turn up in your garden; a museum buys them.", C(200_000)], ["An art dealer buys one of your paintings.", C(5_000)], ["You become a backing singer for a famous band.", L(500), C(100_000)], ["A secret admirer sends you a valentine.", L(200)]],
  [["A network buys your idea for a TV series.", C(150_000)], ["You volunteer for a cause close to your heart.", L(800)], ["You spend a whole year on tropical beaches.", L(3_000)], ["Your team votes you most valuable player.", L(200)]],
  [["You are caught making personal calls on the work phone.", C(-1_000)], ["Your mother shares a secret family recipe.", L(500)], ["Your rental car goes up in flames (you were not in it).", C(-20_000)], ["You adopt a kitten from the shelter.", L(1_000)]],
  [["You win a week in your dream job.", L(150)], ["You learn French by post.", L(100), C(-1_000)], ["You sit in a tub of spiders on live TV.", L(1_000)], ["A spa day with a friend: choose a player to share the bill.", ...BOTH(L(100), C(-1_000))]],
  [["You buy an island and open a resort.", L(5_000), C(-500_000)], ["You fail a self-help class.", C(-1_000)], ["You model in a fashion show abroad.", L(300), C(50_000)], ["Your little brother wrecks your tyres learning to drive.", C(-5_000)]],
  [["Your grandmother's doughnut recipe becomes a shop.", C(200_000)], ["A wilderness weekend teaches you to survive.", L(500)], ["You talk a friend into skydiving: bring them to your space.", L(1_000), PICK([L(1_000)], { join: true })], ["You send your mother flowers.", L(100)]],
  [["Your investments pay off.", C(10_000)], ["Fresh from plumbing class, you flood the bathroom.", C(-1_000)], ["You help clean up the town.", L(500)], ["You help your grandmother plant her garden.", L(1_000)]],
  [["A summer job tasting sweets at a factory.", L(100), C(10_000)], ["Helping at the vet's, you give the wrong medicine.", C(-10_000)], ["You relax on a South Seas beach.", L(800), C(-2_000)], ["You are evicted from your home.", C(-15_000)]],
  [["You work part time for a celebrity.", C(1_000)], ["Caught using a texted exam answer.", L(-250)], ["You and a friend land parts as film extras: choose a player.", ...BOTH(L(100), C(10_000))], ["Karaoke with a friend lands you both in a stage musical: choose a player.", ...BOTH(C(20_000))]],
  [["You are hired as a consultant.", C(20_000)], ["A gym class puts your back out.", L(-300)], ["You and a friend volunteer abroad: choose a player.", ...BOTH(L(1_000))], ["You back a friend's indie film: choose a player who gets your money.", C(-10_000), PICK([C(10_000)])]],
  [["You sell your autograph online.", C(1_000)], ["A friend's phrasebook lessons offend everyone you meet: choose a player.", ...BOTH(L(-100))], ["You bungee jump for the first time, far from home.", L(1_000), C(-2_000)], ["Ants move into your home.", C(-3_000)]],
  [["You are paid for a baby photo shoot from long ago.", C(5_000)], ["Your cereal advert idea wins a contest.", C(30_000)], ["You dive a coral reef and climb in the outback.", L(4_000)], ["You move closer to family; your salary moves back a step.", L(1_000), D]],
  [["An online venture turns out to be a scam.", C(-30_000)], ["You get into a basketball camp.", L(300)], ["Hip hop lessons turn out to be belly dancing.", C(-1_000)], ["Your sister's film premieres and you are there.", L(300)]],
  [["Work sends you on a course and you fail it.", C(-1_000)], ["A friend teaches you guitar: choose a player.", ...BOTH(L(300))], ["You camp in the desert with a friend and it rains every day: choose a player.", ...BOTH(L(-300))], ["An all-night concert with a friend: choose a player.", ...BOTH(L(200))]],
  [["You coach your boss's child's team.", L(300), P], ["Your team wins the division.", L(500)], ["You call for help in an emergency.", L(400)], ["You make your neighbour's home wheelchair-friendly.", L(700)]],
  [["Advertising on your website takes off.", C(50_000)], ["Friend for life: bring another player to your space.", PICK([], { join: true })], ["Trail riding with the family.", L(300), C(-10_000)], ["You donate a kidney to someone you love.", L(4_000)]],
  [["A job interview means a new suit.", C(-5_000), P], ["Your niece paints the living room floor.", C(-5_000)], ["You earn your pilot's licence.", L(700)], ["Stranded at the airport, you take a taxi home.", C(-1_000)]],
  [["You sponsor a wildlife sanctuary.", L(500)], ["Exams are over: party time.", L(500)], ["You explore deep caves.", L(300)], ["Your brother moves in while he gets back on his feet.", L(400)]],
  [["You are laid off; your salary moves back a step.", D], ["After many tries you master landscaping.", L(200), C(20_000)], ["You live on chocolate.", L(-200)], ["You plant a community garden.", L(200)]],
  [["A year of jury service: lose a year's salary.", LOSE_SALARY], ["You make your first short film.", L(300)], ["Six months helping orphans abroad.", L(1_200)], ["Your football team reaches the final.", L(200)]],
  [["A toy company buys a game you invented.", C(10_000)], ["You join a nature club.", L(500)], ["You finish your first triathlon.", L(300)], ["You find old family photos and send everyone copies.", L(300)]],
  [["You get a job at a comedy club.", L(500), C(2_000)], ["Philosophy in your spare time.", L(400)], ["A ride in your uncle's private jet.", L(300)], ["A famous chef loves your home cooking.", L(250)]],
  [["Your company backs your team rebuilding an orphanage.", L(750)], ["You learn to drive a lorry.", L(300), C(-5_000)], ["You take a tourist trip to space.", L(3_000), C(-100_000)], ["A surprise party for you: choose a player to chip in.", L(800), PICK([C(-1_000)])]],
  [["You land a magazine cover.", C(500_000)], ["You start a quit-smoking club.", L(500)], ["You win gold in speed skating.", L(500)], ["You declare your love on national TV.", L(350)]],
  [["You and a friend sell second-hand phones: choose a player.", ...BOTH(C(10_000))], ["Smoothie practice means joining a gym.", L(100), C(-1_000)], ["You dive with giant sea turtles.", L(800)], ["Your colleagues celebrate your success without you.", L(-300)]],
  [["You join the reserves to pay for school.", C(20_000)], ["Your college team wins the big game.", L(500)], ["A hot-air balloon ride.", L(200)], ["You stop a burglar next door.", L(1_000)]],
  [["A bonus for outstanding work.", L(5_000), C(50_000), P], ["Obedience school fails your dog.", C(-1_000)], ["You march in a televised parade.", L(200)], ["Your father snores through your recital.", L(-100)]],
  [["You and a friend win a TV quiz: choose a player.", ...BOTH(C(50_000))], ["You faint in biology class.", L(-100)], ["A drive through giant redwoods.", L(200)], ["The family adopts a stray dog.", L(200)]],
  [["You own up to being paid twice and get promoted for it.", P], ["Hang-gliding lessons with a friend: choose a player.", ...BOTH(L(300), C(-1_000))], ["Your robot butler design is a hit.", C(85_000)], ["You make a new friend: choose a player.", ...BOTH(L(1_000))]],
  [["Your work team wins the championship.", L(1_000)], ["You change your major three times.", C(-10_000)], ["You host a dinner to save the rain forest.", L(900), C(-5_000)], ["Your homemade sushi makes the family ill.", C(-1_000)]],
  [["A paintball accident costs you your bonus but wins you friends.", C(-15_000), L(300)], ["Scuba lessons with a friend: choose a player.", ...BOTH(L(200), C(-1_000))], ["Someone makes a doll of you.", L(2_000)], ["A long-distance romance.", L(1_000)]],
  [["You back a hit show with company money and get promoted.", P], ["A web design class.", L(200)], ["Your holiday photo wins a national prize.", C(17_000)], ["You watch your niece and nephew in the school play.", L(300)]],
  [["You cure baldness.", C(900_000)], ["You publish a book of poems.", L(1_000)], ["Security throws you off a rock band's stage.", C(-5_000)], ["Holiday baking with your mum.", L(200)]],
  [["Your shares crash.", C(-100_000)], ["A rock-climbing clinic.", L(100)], ["A hire car breaks down ten minutes in: choose a player.", ...BOTH(C(-2_000))], ["A night at a musical.", L(500), C(-1_000)]],
  [["Your loan to a friend's sandwich shop is lost.", C(-50_000)], ["Self-defence classes.", L(200), C(-1_000)], ["You make a pro team and break your ankle.", L(-500)], ["Your parents pay for more school: go to the Learn It START.", GO(LEARN), C(20_000)]],
  [["Employee of the month.", L(300), P], ["You teach a friend to skate and they break a leg: choose a player.", PICK([L(-300)])], ["A new star is named after you.", L(5_000)], ["A friend pays your fine for paddling in a fountain: choose a player.", PICK([C(-5_000)])]],
  [["Royalties from your prize-winning book.", L(500), C(100_000)], ["A friend pays you for sign language lessons: choose a player.", C(5_000), PICK([C(-5_000)])], ["You are mistaken for a film star.", L(100)], ["You host a match-day party.", L(100)]],
  [["You publish your travel tales.", C(40_000)], ["You learn to parasail.", L(500), C(-5_000)], ["Fundraising! Choose a player to donate to your cause.", PICK([L(100), C(-15_000)])], ["A family trip to a great canyon: go to the Live It START.", GO(LIVE), C(10_000)]],
  [["You lose your pay cheque.", C(-1_000)], ["White-water kayaking.", L(300), C(-1_000)], ["You join an undersea expedition.", L(1_000)], ["You take a junior team to an all-star game.", L(700)]],
  [["A banker funds your start-up, backed by a friend: choose a player.", C(50_000), PICK([C(-50_000)])], ["A pottery class.", L(200)], ["You ride the world's biggest roller coasters.", L(800)], ["You paint a family portrait everyone loves.", L(200)]],
  [["You finally win the sweepstakes.", C(500_000)], ["Ballroom dancing lessons.", L(100)], ["A holiday home on a quiet island.", L(5_000), C(-5_000)], ["A designer shopping spree, plus school uniforms for each child.", C(-10_000), PER_KID(-1_000)]],
  [["An inheritance from your great-grandfather.", C(100_000)], ["You learn to ride a jet ski.", L(300)], ["A three-day hike with a friend: bring them to your space.", L(800), C(-20_000), PICK([L(800), C(-20_000)], { join: true })], ["A friend treats you to a beach weekend: choose a player to pay.", L(500), PICK([C(-1_000)])]],
  [["Shares in an online auction site.", C(10_000)], ["You flunk dance class.", C(-1_000)], ["You join an animal rights group.", L(300)], ["Your guitar is run over on the way to a gig.", C(-10_000)]],
  [["Your company sends you abroad with a promotion.", P], ["Your bonsai turns out to be a pine.", L(100), C(-2_000)], ["Two marathons and an ironman.", L(700)], ["Your dog eats its toy: an emergency vet visit.", C(-20_000)]],
  [["An invitation to a black-tie gala.", L(800)], ["You learn to balance your chequebook.", L(200)], ["White-water rafting.", L(300)], ["A time-share in the desert with your cousin.", C(-50_000)]],
  [["A thousand lottery tickets and not one winner.", C(-5_000)], ["You win your first motocross race.", L(100), C(5_000)], ["Your fishing boat runs out of fuel at sea.", C(-3_000)], ["Your neighbour proposes a business: choose a player; you both go to the Earn It START.", ...BOTH(GO(EARN), C(50_000))]],
  [["A shopping spree.", C(-1_000)], ["You learn first aid.", L(500)], ["Fear of heights at the top of a skyscraper.", L(-2_000)], ["A cruise for two: choose a player; you both go to the Live It START.", ...BOTH(GO(LIVE), C(10_000))]],
  [["A virus hits the office network.", C(-5_000)], ["Public speaking class.", L(300)], ["Your hair dye comes out bright pink.", L(-100)], ["Family games night.", L(500)]],
  [["You design the toy of the season.", C(40_000)], ["You skip a grade.", L(100)], ["A haunted night becomes a best-selling story.", C(40_000)], ["You adopt twins (if married); either way you give to the orphanage.", ADOPT, L(1_000), C(-5_000)]],
  [["You start a band with a friend: choose a player.", ...BOTH(L(400), C(1_000))], ["You learn Swahili.", L(200)], ["Your mountain-top photos sell to a magazine.", C(200_000)], ["You take your grandfather to a ball game.", L(400), C(-1_000)]],
  [["Tired of working: go to the Live It START.", GO(LIVE)], ["Your dog chases a stick and is gone for a week.", L(-200)], ["Backstage passes with a friend: choose a player.", ...BOTH(L(500))], ["You set fire to your grandparents' kitchen.", C(-20_000)]],
  [["A rude e-mail goes to the whole company.", L(-700)], ["You rebuild your computer from a book.", L(100)], ["Your website gets thousands of visits a day.", L(250)], ["You start a car pool.", L(200), C(1_000)]],
  [["Your new software sells.", C(500_000)], ["You teach your niece to count.", L(1_000)], ["A ski weekend.", L(500)], ["You take your parents to the theatre.", L(500), C(-1_000)]],
  [["A game you invented makes a fortune.", C(900_000)], ["You teach young children to read.", L(1_000)], ["Second place in a national car race.", L(2_000), C(50_000)], ["You visit the elderly.", L(300)]],
  [["You resell sports tickets at a profit.", C(20_000)], ["Top marks in history.", L(200)], ["A modelling agency signs you.", C(60_000)], ["You sing in a charity talent show.", L(300)]],
  [["Your web page wins an award.", C(5_000)], ["Drum lessons until the neighbours complain.", L(100), C(-5_000)], ["You sing the anthem for a visiting president.", L(800)], ["You give blood three times this year.", L(500)]],
  [["You raise money for endangered animals; every other player donates.", L(500), OTHERS(-1_000)], ["You wreck a go-kart on your first lap.", L(-300), C(-5_000)], ["A bike race across Europe.", L(700)], ["A TV makeover show pays for your renovation.", C(100_000)]],
  [["You sell a rare trading card.", C(15_000)], ["Street hockey breaks the neighbour's window.", C(-1_000)], ["You adopt a koala.", L(1_000)], ["A tree falls on your parents' house and they move in.", L(-300)]],
  [["A sports shoe brand signs you up.", C(800_000)], ["A week of beans and no friends.", L(-500)], ["A northern cruise.", L(500), C(-5_000)], ["The flowers you gave your mother give her a rash.", L(-100), C(-1_000)]],
  [["A reorganisation gets you promoted.", P], ["Your restaurant French gets you pickles.", L(-100)], ["A photo safari.", L(900)], ["You crash a car on a test drive.", C(-30_000)]],
  [["Your ice cream stand with a friend goes bust: choose a player.", ...BOTH(C(-20_000))], ["You learn lacrosse.", L(300)], ["Robbed six times on one holiday.", C(-20_000)], ["The tooth fairy pays up.", C(1_000)]],
  [["Your business flight is overbooked.", L(-300)], ["You learn to juggle.", L(100)], ["You eat a blowfish and regret it.", L(-500)], ["You mind a friend's children: choose a player with children to pay you.", C(1_000), PICK([C(-1_000)], { kids: true })]],
  [["You miss out on a job.", L(-300)], ["Woodwork class: you build a bedroom set.", L(500)], ["A jellyfish stings you.", L(-300)], ["Your parents tell stories of your childhood.", L(500)]],
  [["Off sick and forgot to call in.", C(-5_000)], ["Your father teaches you poker.", L(500)], ["A cruise in hurricane season.", L(-200), C(-10_000)], ["Your reference gets a friend promoted: choose a player.", L(500), PICK([P])]],
  [["You lose your planner and miss a week of meetings.", L(-500)], ["You teach your nephew baseball.", L(800)], ["You pay to remove a tattoo you hate.", C(-5_000)], ["A family reunion at a theme park.", L(1_000), C(-5_000)]],
  [["A bump in the company car.", C(-10_000)], ["You learn to whistle.", L(100)], ["Your luggage flies somewhere else.", C(-1_000)], ["Your missing cat comes home.", L(200)]],
  [["You buy into a coffee franchise.", C(80_000)], ["Bagpipe lessons.", L(100)], ["You sail around the world on your own yacht.", L(5_000), C(-200_000)], ["You wear the jumper your grandmother knitted.", L(200)]],
  [["Promoted for outstanding work.", P], ["Water skiing.", L(100)], ["You climb the world's highest mountain.", L(5_000), C(-65_000)], ["Your brother gives you his old motorbike.", L(300)]],
  [["A plaque for community service.", L(500)], ["A friend pays you for piano lessons: choose a player.", C(1_000), PICK([C(-1_000)])], ["A pizza road trip across the country: every player is happier.", ALL_LIFE(500)], ["Your sister bakes you brownies.", L(100)]],
  [["You return a lost wallet and get a reward.", L(500), C(1_000)], ["You forget the oil in car repair class.", C(-10_000)], ["You party with a celebrity.", L(800)], ["You back into your cousin's car.", L(-300), C(-10_000)]],
  [["You write a money column for a newspaper.", C(15_000)], ["Dance lessons.", L(100), C(-1_000)], ["A magazine calls you a style icon.", L(150)], ["Your youth team reaches the state finals.", L(300)]],
  [["You open a sushi bar.", C(70_000)], ["A two-day portrait class.", L(100)], ["Whale watching.", L(300)], ["You take your niece to a butterfly house.", L(100)]],
  [["You lose your voice on presentation day.", L(-700)], ["You learn Spanish.", L(300)], ["Customs delays make you and a friend miss your flight: choose a player.", ...BOTH(L(-200))], ["You direct plays for the community theatre.", L(700)]],
  [["You walk dogs for spare cash.", C(1_000)], ["Your boat capsizes in shallow water.", L(-500)], ["You reach level 9 of your favourite game.", L(100)], ["You lend your brother money and never see it again.", C(-20_000)]],
  [["A part-time job keeping the books for a bank.", C(25_000)], ["You invent a mind-controlled TV.", L(1_000)], ["A month hiking across a continent.", L(1_000)], ["A TV show about your family.", C(100_000)]],
  [["You appear as an extra in a music video.", L(300), C(10_000)], ["Calculus finally clicks.", L(200)], ["A surfing sponsorship.", L(4_000), C(900_000)], ["A fishing weekend with your father.", L(200)]],
  [["You find a winning lottery ticket in the street.", C(100_000)], ["Your map reading gets your brother lost.", L(-200)], ["You visit a famous monument.", L(200)], ["Your uncle the police officer doubles your speeding fine.", C(-8_000)]],
  [["A lucky day at the races.", C(23_000)], ["A top business school accepts you.", L(1_000)], ["Seasick for a whole cruise.", C(-25_000)], ["You are in your best friend's wedding.", L(500), C(-2_000)]],
  [["A second job driving celebrities.", C(10_000)], ["You run your father's boat aground.", C(-5_000)], ["You join a reality show.", L(800), C(100_000)], ["Your sister moves in after her divorce.", L(-100)]],
  [["Change of heart: pick a new career and start again at step 1.", L(5_000), RESTART], ["You pat your head and rub your tummy at last.", L(100)], ["You fall off the ski lift.", L(-100)], ["Your father names his boat after you.", L(100)]],
  [["Your boss treats you to a weekend away and you come back richer.", C(32_000)], ["You ace your exam.", L(500)], ["A summer backpacking.", L(500), C(-15_000)], ["You help renovate a neighbour's house: choose a player.", PICK([L(200)])]],
  [["The company dinner gives you food poisoning.", C(-1_000)], ["You take a motorcycle safety class.", L(100)], ["Mountain biking with your brother, you hit a tree and break your arm.", L(-500), C(-10_000)], ["You buy a camper van and take the whole family on holiday.", L(5_000), C(-30_000)]],
];

function buildCards(): LifeCard[] {
  const ev = (e: Ev): CardEvent => ({ text: e[0], fx: e.slice(1) as Effect[] });
  return CARDS.map((c, id) => ({ id, events: [ev(c[0]), ev(c[1]), ev(c[2]), ev(c[3])] }));
}

/** The LIFE deck: 84 cards, one event per section each. */
export const LIFE_CARDS: LifeCard[] = buildCards();
