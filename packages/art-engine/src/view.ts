import type { GameState, PlayerView } from "./types";
import { clone } from "./clone";
import { VALUE_CARDS } from "./cards";
import { toAct } from "./game";

/** Values not yet seen by a viewer: the full chart minus revealed cards minus `known` values. Ascending. */
export function unseenValuesFrom(revealed: readonly number[], known: readonly number[]): number[] {
  const pool = VALUE_CARDS.slice();
  for (const v of revealed.concat(known)) {
    const i = pool.indexOf(v);
    if (i >= 0) pool.splice(i, 1);
  }
  return pool;
}

/**
 * What `seat` (null = spectator) may see. Hidden: the value deck order, the RNG, and every value card
 * except the viewer's own paintings, paintings the viewer owned earlier, and cards revealed when
 * sold to the bank. At game over every value is shown.
 */
export function viewFor(state: GameState, seat: number | null): PlayerView {
  const s = state;
  const over = s.phase === "gameOver";
  const knows = seat !== null && seat >= 0 && seat < s.players.length ? s.players[seat].knows : [];
  const known: number[] = [];
  const players = s.players.map((p, i) => ({
    seat: i,
    cash: p.cash,
    pos: p.pos,
    paintings: p.paintings.map((h) => {
      const visible = over || knows.includes(h.painting);
      if (visible) known.push(VALUE_CARDS[h.card]);
      return { painting: h.painting, cards: 1, value: visible ? VALUE_CARDS[h.card] : null, via: h.via, price: h.price };
    }),
  }));
  return {
    viewer: seat,
    numPlayers: s.config.numPlayers,
    maxTurns: s.config.maxTurns,
    phase: s.phase,
    turn: s.turn,
    turnCount: s.turnCount,
    players,
    bankTop: s.bank.length ? s.bank[0] : null,
    bankCount: s.bank.length,
    deckCount: s.deck.length,
    revealed: clone(s.revealed),
    removedPaintings: s.removedPaintings.slice(),
    unseenValues: unseenValuesFrom(s.revealed.map((r) => r.value), known),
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
