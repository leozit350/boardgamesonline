/** Hash routes of Art. Every in-game link goes through these. */
export const GAME_ID = "art";
export const HOME = `#/${GAME_ID}`;
export const roomHash = (code: string) => `#/${GAME_ID}/room/${code}`;
export const soloHash = (n: number, levels: string[]) => `#/${GAME_ID}/solo?n=${n}&level=${levels[0] ?? "normal"}&levels=${levels.join(",")}`;
