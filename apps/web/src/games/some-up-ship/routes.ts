/** Hash routes of Some Up Ship. Every in-game link goes through these. */
export const GAME_ID = "some-up-ship";
export const HOME = `#/${GAME_ID}`;
export const roomHash = (code: string) => `#/${GAME_ID}/room/${code}`;
export const soloHash = (n: number, levels: string[]) => `#/${GAME_ID}/solo?n=${n}&level=${levels[0] ?? "normal"}&levels=${levels.join(",")}`;
export const practiceHash = (kind: string, level: string) => `#/${GAME_ID}/practice?kind=${kind}&level=${level}`;
