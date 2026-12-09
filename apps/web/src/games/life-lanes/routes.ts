/** Hash routes of Life Lanes. Every in-game link goes through these. */
export const GAME_ID = "life-lanes";
export const HOME = `#/${GAME_ID}`;
export const roomHash = (code: string) => `#/${GAME_ID}/room/${code}`;
export const soloHash = (n: number, levels: string[], years: number) => `#/${GAME_ID}/solo?n=${n}&years=${years}&level=${levels[0] ?? "normal"}&levels=${levels.join(",")}`;
