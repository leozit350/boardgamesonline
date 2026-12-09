import type { GameState, PlayerView } from "./types";
import { clone } from "./clone";
import { toAct } from "./game";
import { carValue, salaryPaid } from "./rules";

/**
 * What `seat` (null = spectator) may see. Everything is public (the pad shows every balance) except
 * the LIFE deck order, the RNG, and the secret money-to-LIFE rate, which is revealed at game over.
 */
export function viewFor(state: GameState, seat: number | null): PlayerView {
  const s = state;
  return {
    viewer: seat,
    numPlayers: s.config.numPlayers,
    years: s.config.years,
    phase: s.phase,
    turn: s.turn,
    first: s.first,
    year: s.year,
    turnCount: s.turnCount,
    players: s.players.map((p, i) => ({
      seat: i,
      started: p.started,
      pos: p.pos,
      career: p.career,
      step: p.step,
      salary: salaryPaid(p),
      money: p.money,
      life: p.life,
      degree: p.degree,
      phd: p.phd,
      married: p.married,
      kids: p.kids,
      babiesThisYear: p.babiesThisYear,
      houses: p.houses.map((h) => ({ id: h.id, value: h.value })),
      cars: p.cars.map((c) => ({ id: c.id, age: c.age, value: carValue(c) })),
    })),
    move: s.move ? { ...s.move } : null,
    pending: s.pending ? clone(s.pending) : null,
    lottery: s.lottery ? clone(s.lottery) : null,
    lotteryPot: s.lotteryPot,
    deckCount: s.deck.length,
    lastSpin: s.lastSpin,
    rate: s.phase === "gameOver" ? s.rate : null,
    toAct: toAct(s),
    log: s.log.slice(), // entries are immutable (never mutated by the engine)
    winners: s.winners ? s.winners.slice() : null,
    scores: s.scores ? s.scores.slice() : null,
    version: s.version,
  };
}
