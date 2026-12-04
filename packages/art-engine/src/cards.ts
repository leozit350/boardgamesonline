// The 24 value cards. A card id is its index in VALUE_CARDS; 0 means a forgery.

/** The value chart: each value and how many cards carry it. Total $10,100,000. */
export const VALUE_CHART: ReadonlyArray<{ value: number; count: number }> = [
  { value: 0, count: 2 },
  { value: 100_000, count: 1 },
  { value: 150_000, count: 1 },
  { value: 200_000, count: 2 },
  { value: 250_000, count: 1 },
  { value: 300_000, count: 2 },
  { value: 350_000, count: 1 },
  { value: 400_000, count: 2 },
  { value: 450_000, count: 2 },
  { value: 500_000, count: 2 },
  { value: 550_000, count: 1 },
  { value: 600_000, count: 2 },
  { value: 650_000, count: 1 },
  { value: 700_000, count: 2 },
  { value: 750_000, count: 1 },
  { value: 1_000_000, count: 1 },
];

/** Value of each card id (index), ascending. */
export const VALUE_CARDS: readonly number[] = VALUE_CHART.flatMap(({ value, count }) => Array.from({ length: count }, () => value));
export const VALUE_CARD_COUNT = VALUE_CARDS.length;
export const FORGERY = 0;

export function cardValue(card: number): number {
  return VALUE_CARDS[card];
}
