// Game metadata for the hub and the UI footer. No imports, so the web hub can load it cheaply.

export const GAME_META = {
  id: "skyline",
  name: "Skyline",
  tagline: "Buy districts, build blocks, top it with a tower.",
  minPlayers: 2,
  maxPlayers: 6,
  /** Credit line for the README and the game's footer. The only place the original title may appear. */
  credit: "Unofficial recreation of the rules of Monopoly City (Hasbro, 2009). Not affiliated with or endorsed by Hasbro.",
} as const;
