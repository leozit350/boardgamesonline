// Game metadata for the hub and the UI footer. No imports, so the web hub can load it cheaply.

export const GAME_META = {
  id: "life-lanes",
  name: "Life Lanes",
  tagline: "Four lanes, one life: earn, learn, live and love your way to the most LIFE points.",
  minPlayers: 2,
  maxPlayers: 4,
  /** Credit line for the README and the game's footer. The only place the original title may appear. */
  credit: "Unofficial recreation of the rules of The Game of Life: Twists & Turns (Hasbro, 2007). Not affiliated with or endorsed by Hasbro.",
} as const;
