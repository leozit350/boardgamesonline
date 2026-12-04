// Game metadata for the hub and the UI footer. No imports, so the web hub can load it cheaply.

export const GAME_META = {
  id: "art",
  name: "Art",
  tagline: "Bid on masterpieces. Spot the forgeries.",
  minPlayers: 3,
  maxPlayers: 6,
  /** Credit line for the README and the game's footer. The only place the original title may appear. */
  credit: "Rules inspired by Masterpiece (Parker Brothers, 1970).",
} as const;
