import type { GameState, PlayerView } from "./types";
import { clone } from "./clone";
import { toAct } from "./game";

/**
 * What `seat` (null = spectator) may see: everything except the Lucky break deck order and the RNG.
 * Skyline has no other secrets (cash, districts and buildings are all on the table).
 */
export function viewFor(state: GameState, seat: number | null): PlayerView {
  const s = state;
  return {
    viewer: seat,
    numPlayers: s.config.numPlayers,
    rounds: s.config.rounds,
    maxTurns: s.config.maxTurns,
    phase: s.phase,
    players: clone(s.players),
    districts: clone(s.districts),
    deckCount: s.deck.length,
    rentPass: s.rentPass,
    supply: clone(s.supply),
    turn: s.turn,
    turnCount: s.turnCount,
    round: s.round,
    doubles: s.doubles,
    again: s.again,
    lastRoll: s.lastRoll ? [s.lastRoll[0], s.lastRoll[1]] : null,
    roll: clone(s.roll),
    pending: s.pending ? clone(s.pending) : null,
    toAct: toAct(s),
    log: s.log.slice(), // entries are immutable (never mutated by the engine)
    winners: s.winners ? s.winners.slice() : null,
    scores: s.scores ? s.scores.slice() : null,
    endReason: s.endReason,
    version: s.version,
  };
}
