import type { GameState, PlayerView } from "./types";
import { clone } from "./clone";
import { toAct } from "./game";

/**
 * What `seat` (null = spectator) may see: everything except the card deck orders and the RNG.
 * Three Tiers has no other secrets (cash, properties and buildings are all on the table).
 */
export function viewFor(state: GameState, seat: number | null): PlayerView {
  const s = state;
  return {
    viewer: seat,
    numPlayers: s.config.numPlayers,
    variant: s.config.variant,
    rounds: s.config.rounds,
    maxTurns: s.config.maxTurns,
    phase: s.phase,
    players: clone(s.players),
    props: clone(s.props),
    supply: clone(s.supply),
    lottery: s.lottery,
    turn: s.turn,
    turnCount: s.turnCount,
    round: s.round,
    again: s.again,
    turnRolled: s.turnRolled,
    deals: s.deals,
    lastRoll: s.lastRoll ? [s.lastRoll[0], s.lastRoll[1]] : null,
    pending: s.pending ? clone(s.pending) : null,
    toAct: toAct(s),
    log: s.log.slice(), // entries are immutable (never mutated by the engine)
    winners: s.winners ? s.winners.slice() : null,
    scores: s.scores ? s.scores.slice() : null,
    endReason: s.endReason,
    version: s.version,
  };
}
