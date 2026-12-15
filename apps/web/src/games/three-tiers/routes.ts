/** Hash routes of Three Tiers. Every in-game link goes through these. */
export const GAME_ID = "three-tiers";
export const HOME = `#/${GAME_ID}`;
export const roomHash = (code: string) => `#/${GAME_ID}/room/${code}`;
export const soloHash = (n: number, levels: string[], variant: string, rounds: number) =>
  `#/${GAME_ID}/solo?n=${n}&variant=${variant}&rounds=${rounds}&level=${levels[0] ?? "normal"}&levels=${levels.join(",")}`;
