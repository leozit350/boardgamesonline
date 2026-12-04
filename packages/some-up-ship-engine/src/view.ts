import type { GameState, PlayerView } from "./types";
import { clone } from "./clone";
import { COMPANY_IDS } from "./stocks";
import { emptyShares, netWorth, prices, stockValue, storiesLeft, supplyLeft } from "./rules";
import { toAct } from "./game";

/** Everything in Some Up Ship is public except the Hustle deck order and the RNG state. */
export function viewFor(state: GameState, seat: number | null): PlayerView {
  const s = state;
  const supply = emptyShares();
  for (const c of COMPANY_IDS) supply[c] = supplyLeft(s, c);
  return {
    viewer: seat,
    numPlayers: s.config.numPlayers,
    target: s.config.target,
    maxTurns: s.config.maxTurns,
    phase: s.phase,
    turn: s.turn,
    turnCount: s.turnCount,
    needle: s.needle,
    prices: prices(s.needle),
    supplyLeft: supply,
    storiesLeft: storiesLeft(s),
    players: s.players.map((p, i) => ({ ...clone(p), seat: i, worth: netWorth(s, i), stockValue: stockValue(s, i) })),
    deeds: clone(s.deeds),
    trophyPool: s.trophyPool.slice(),
    jar: s.jar,
    deckCount: s.deck.length,
    lastRoll: s.lastRoll ? [s.lastRoll[0], s.lastRoll[1]] : null,
    pending: s.pending ? clone(s.pending) : null,
    toAct: toAct(s),
    queuedDebts: clone(s.debts),
    winner: s.winner,
    endReason: s.endReason,
    version: s.version,
  };
}
