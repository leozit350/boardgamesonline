// The 30 spaces of the track, clockwise. Index 0 is the first space ("space 1" in the rules text).

export type SpaceKind =
  | "privateAuction" // the roller's painting is auctioned to the others (left neighbour picks which)
  | "buyFromBank" // roller may buy the top painting for `amount`; otherwise it is auctioned without them
  | "collect" // gain `amount` from the bank
  | "bankAuction" // the top painting is auctioned, everyone may bid
  | "maySell" // roller may sell one painting to the bank for its value
  | "buyFromPlayer" // roller may buy any opponent's painting for `amount`
  | "forcedSale" // roller must sell one painting to the bank for `amount`
  | "inherit"; // roller takes the top painting free

export interface Space {
  index: number;
  kind: SpaceKind;
  /** Price or amount for buyFromBank, collect, buyFromPlayer and forcedSale; absent otherwise. */
  amount?: number;
}

const LAYOUT: ReadonlyArray<[SpaceKind, number?]> = [
  ["privateAuction"], // 1
  ["buyFromBank", 400_000], // 2
  ["collect", 100_000], // 3
  ["bankAuction"], // 4
  ["privateAuction"], // 5
  ["buyFromBank", 300_000], // 6
  ["maySell"], // 7
  ["collect", 200_000], // 8
  ["privateAuction"], // 9
  ["maySell"], // 10
  ["bankAuction"], // 11
  ["privateAuction"], // 12
  ["maySell"], // 13
  ["buyFromBank", 350_000], // 14
  ["collect", 400_000], // 15
  ["privateAuction"], // 16
  ["maySell"], // 17
  ["buyFromBank", 250_000], // 18
  ["bankAuction"], // 19
  ["buyFromBank", 400_000], // 20
  ["privateAuction"], // 21
  ["maySell"], // 22
  ["buyFromPlayer", 400_000], // 23
  ["collect", 500_000], // 24
  ["bankAuction"], // 25
  ["privateAuction"], // 26
  ["forcedSale", 350_000], // 27
  ["inherit"], // 28
  ["collect", 300_000], // 29
  ["maySell"], // 30
];

export const SPACES: readonly Space[] = LAYOUT.map(([kind, amount], index) => (amount === undefined ? { index, kind } : { index, kind, amount }));
export const BOARD_SIZE = SPACES.length;

/** Short English labels for logs and tooltips. */
export function spaceLabel(sp: Space): string {
  const m = (n: number) => "$" + n.toLocaleString("en-US");
  switch (sp.kind) {
    case "privateAuction": return "Private auction";
    case "buyFromBank": return `Buy from the bank for ${m(sp.amount!)}`;
    case "collect": return `Collect ${m(sp.amount!)}`;
    case "bankAuction": return "Bank auction";
    case "maySell": return "May sell a painting to the bank";
    case "buyFromPlayer": return `Buy from any player for ${m(sp.amount!)}`;
    case "forcedSale": return `Must sell a painting to the bank for ${m(sp.amount!)}`;
    case "inherit": return "Inherit a painting";
  }
}
