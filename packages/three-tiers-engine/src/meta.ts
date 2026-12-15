// Game metadata for the hub and the UI footer. No imports, so the web hub can load it cheaply.

export const GAME_META = {
  id: "three-tiers",
  name: "Three Tiers",
  tagline: "Buy cities across three stacked boards, ride the elevators, build it up.",
  minPlayers: 2,
  maxPlayers: 8,
  /** Credit line for the README and the game's footer. The only place the original title may appear. */
  credit: "Unofficial recreation of the rules of Triopoly (Reveal Entertainment, 1996-1998). Not affiliated with or endorsed by Reveal Entertainment.",
} as const;
