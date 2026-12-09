/** Hash routes of Skyline. Every in-game link goes through these. */
export const GAME_ID = "skyline";
export const HOME = `#/${GAME_ID}`;
export const roomHash = (code: string) => `#/${GAME_ID}/room/${code}`;
export const soloHash = (n: number, levels: string[], rounds: number) =>
  `#/${GAME_ID}/solo?n=${n}&rounds=${rounds}&level=${levels[0] ?? "normal"}&levels=${levels.join(",")}`;
