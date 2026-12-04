// Alphabet Chain (memory). Players take turns in order. On your turn you first recite the whole
// chain so far, one word at a time, by picking each word from four look-alike options that start
// with the right letter; then you add the next letter's word by picking one of three offered words.
// A wrong pick or running out of time (per pick) knocks you out. The last player standing wins;
// if the chain reaches Z, everyone still in wins (a draw if nobody was knocked out).
// Views hide the chain (only its letters are shown) except the word just added, for a moment.

import type { BotLevel } from "../types";
import { makeRng, shuffle } from "../rng";
import { CHAIN_WORDS, LETTERS } from "./words";
import { type BaseMiniState, type MiniGame, finish, isObj } from "./types";

export const CHAIN = { pickTicks: 160, showAddedTicks: 50, playTicks: 4000 } as const;

export interface ChainState extends BaseMiniState {
  players: number;
  alive: boolean[];
  turn: number;
  chain: string[];
  stage: "recall" | "add";
  /** Position being recalled (stage "recall"). */
  pos: number;
  options: string[];
  stepStart: number;
  /** Words correctly recited or added, per player. */
  score: number[];
  lastAdded: { word: string; tick: number; by: number } | null;
  out: { player: number; tick: number; expected: string }[];
  rngState: number;
}
export type ChainView = Omit<ChainState, "chain" | "rngState"> & { chain: (string | null)[]; letters: string[] };
export type ChainInput = { t: "pick"; word: string };

const BOT_ACC: Record<BotLevel, number> = { easy: 0.9, normal: 0.955, hard: 0.985 };

function makeOptions(s: ChainState): ChainState {
  const r = makeRng(s.rngState);
  let options: string[];
  if (s.stage === "recall") options = shuffle(CHAIN_WORDS[LETTERS[s.pos]].slice(), r.next);
  else options = shuffle(CHAIN_WORDS[LETTERS[s.chain.length]].slice(), r.next).slice(0, 3);
  return { ...s, options, rngState: r.state };
}

function beginTurn(s: ChainState, player: number): ChainState {
  const n: ChainState = { ...s, turn: player, stage: s.chain.length > 0 ? "recall" : "add", pos: 0, stepStart: s.tick };
  return makeOptions(n);
}

function nextAlive(s: ChainState, from: number): number {
  for (let i = 1; i <= s.players; i++) {
    const q = (from + i) % s.players;
    if (s.alive[q]) return q;
  }
  return from;
}

function knockOut(s: ChainState, expected: string): ChainState {
  const alive = s.alive.slice();
  alive[s.turn] = false;
  let n: ChainState = { ...s, alive, out: [...s.out, { player: s.turn, tick: s.tick, expected }] };
  const left = alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
  if (left.length <= 1) return finish(n, left, "lastStanding");
  return beginTurn(n, nextAlive(n, s.turn));
}

function allIn(s: ChainState): number[] {
  return s.alive.map((a, i) => (a ? i : -1)).filter((i) => i >= 0);
}

export const alphabetChain: MiniGame<ChainState, ChainInput, ChainView> = {
  kind: "alphabetChain",
  minPlayers: 2,
  maxPlayers: 4,
  maxTicks: CHAIN.playTicks,
  init(n, seed) {
    const s: ChainState = {
      tick: 0, over: false, winners: null, endReason: null, players: n, alive: new Array(n).fill(true), turn: 0, chain: [], stage: "add", pos: 0,
      options: [], stepStart: 0, score: new Array(n).fill(0), lastAdded: null, out: [], rngState: seed | 0,
    };
    return beginTurn(s, 0);
  },
  parseInput: (raw) => (isObj(raw) && raw.t === "pick" && typeof raw.word === "string" && raw.word.length <= 40 ? { t: "pick", word: raw.word } : null),
  input(s, p, inp) {
    if (s.over || p !== s.turn || !s.options.includes(inp.word)) return s;
    const score = s.score.slice();
    if (s.stage === "recall") {
      const expected = s.chain[s.pos];
      if (inp.word !== expected) return knockOut(s, expected);
      score[p]++;
      const pos = s.pos + 1;
      if (pos < s.chain.length) return makeOptions({ ...s, score, pos, stepStart: s.tick });
      if (s.chain.length >= LETTERS.length) return finish({ ...s, score }, allIn(s).length === s.players ? [] : allIn(s), "alphabetDone");
      return makeOptions({ ...s, score, stage: "add", stepStart: s.tick });
    }
    score[p]++;
    const chain = [...s.chain, inp.word];
    const n: ChainState = { ...s, score, chain, lastAdded: { word: inp.word, tick: s.tick, by: p } };
    return beginTurn(n, nextAlive(n, p));
  },
  step(s) {
    if (s.over) return s;
    let n: ChainState = { ...s, tick: s.tick + 1 };
    if (n.tick - n.stepStart >= CHAIN.pickTicks) n = knockOut(n, n.stage === "recall" ? n.chain[n.pos] : "");
    if (!n.over && n.tick >= alphabetChain.maxTicks) n = finish(n, alphabetChain.timeout(n), "timeout");
    return n;
  },
  timeout: (s) => (allIn(s).length === s.players ? [] : allIn(s)),
  view(s) {
    const { rngState: _r, chain, ...rest } = s;
    const showLast = s.lastAdded && s.tick - s.lastAdded.tick < CHAIN.showAddedTicks;
    return {
      ...rest,
      chain: chain.map((w, i) => (s.over || (showLast && i === chain.length - 1) ? w : null)),
      letters: chain.map((_, i) => LETTERS[i]),
    };
  },
  bot(s, p, level, rng) {
    if (s.over || p !== s.turn || s.tick - s.stepStart < 12 || rng() > 0.12) return null;
    if (s.stage === "add") return { t: "pick", word: s.options[Math.floor(rng() * s.options.length)] };
    // a bot "remembers" each word with a level-dependent accuracy
    const expected = s.chain[s.pos];
    if (rng() < BOT_ACC[level]) return { t: "pick", word: expected };
    const wrong = s.options.filter((w) => w !== expected);
    return { t: "pick", word: wrong[Math.floor(rng() * wrong.length)] };
  },
};
