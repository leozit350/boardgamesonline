// The Hustle deck: 32 cards. Every card's wording is our own; effects are listed as data.

import type { CardId, CompanyId, DareKind } from "./types";

export type CardEffect =
  | { type: "gain"; amount: number }
  /** Fine paid to the Jackpot Jar (a Loophole cancels it). */
  | { type: "fine"; amount: number }
  /** Pay a fine to the Jar, or skip your next turn. */
  | { type: "payOrSkip"; amount: number }
  /** Pay a fine to the Jar, or attempt Push-Up Penance (fail = pay anyway). */
  | { type: "payOrPenance"; amount: number; dare: "pushUp" }
  /** Attempt the One-Foot Anthem, or skip your next turn (fail = skip). */
  | { type: "performOrSkip"; dare: "oneFootAnthem" }
  /** Challenge opponents to a mini-game; each loser pays each winner the stake. */
  | { type: "duel"; dare: DareKind; stake: number; opponents: "one" | "oneOrAll" | "any" }
  /** Give half of everything (cash, each holding of shares, trophies, deeds) to the Bank. */
  | { type: "halfFortune" }
  /** Buy any number of shares of one company at a fixed price. */
  | { type: "cheapBuy"; company: CompanyId; price: number }
  /** Sell all your shares of one company at a fixed price. */
  | { type: "sellAllAt"; company: CompanyId; price: number }
  /** Optionally flip a coin on one holding: heads lose it all, tails double it. */
  | { type: "coinFlip" }
  /** Move to any space now. */
  | { type: "jetpack" }
  /** Move the needle this many steps, up or down (your choice). */
  | { type: "needleChoice"; amount: number }
  /** Move the needle a fixed amount (> 0 Up). */
  | { type: "needle"; delta: number }
  /** Sell all of your most valuable holding at its lowest board price. */
  | { type: "haircut" }
  /** Optionally sell all of one holding at its highest board price. */
  | { type: "peakSale" }
  /** Swap everything (seat identity) with the player on your left. */
  | { type: "swapLeft" }
  /** Keep this card until you use it. */
  | { type: "keeper"; use: "raider" | "loophole" };

export interface HustleCard {
  id: CardId;
  title: string;
  text: string;
  effect: CardEffect;
}

const list: HustleCard[] = [
  { id: "regatta", title: "Smooth Sailing", text: "Your rubber-duck regatta team crosses the line first. Collect $1,000 in prize money.", effect: { type: "gain", amount: 1000 } },
  { id: "photoFinish", title: "Photo Finish", text: "The racing tortoise you sponsor wins by a nose. Collect $1,500.", effect: { type: "gain", amount: 1500 } },
  { id: "elbows", title: "Elbows on the Table", text: "Challenge any opponent to an arm-wrestling match. The loser pays the winner $1,000.", effect: { type: "duel", dare: "armWrestle", stake: 1000, opponents: "one" } },
  { id: "serialBluffer", title: "Serial Bluffer", text: "Start a round of Bluff Poker against one opponent or the whole table. Each loser pays the winner $1,000.", effect: { type: "duel", dare: "bluffPoker", stake: 1000, opponents: "oneOrAll" } },
  { id: "gala", title: "Gala of Generosity", text: "You pledged half of everything you own at a charity gala, and the cameras were rolling. Give half your cash, shares, trophies and property to the Bank.", effect: { type: "halfFortune" } },
  { id: "golfCarts", title: "Carbon Footprint", text: "Your fleet of gold-plated golf carts made the evening news. Pay a $1,000 fine to the Jackpot Jar, or work it off with Push-Up Penance.", effect: { type: "payOrPenance", amount: 1000, dare: "pushUp" } },
  { id: "goodTiming", title: "Suspiciously Good Timing", text: "The regulators would like a word about that trade. Pay a $1,000 fine, or sit in the corner and skip your next turn.", effect: { type: "payOrSkip", amount: 1000 } },
  { id: "knuckles", title: "Bare-Knuckle Boardroom", text: "Challenge any opponent to Knuckles. The loser pays the winner $2,000.", effect: { type: "duel", dare: "knuckles", stake: 2000, opponents: "one" } },
  { id: "roommate", title: "Old Roommate", text: "Your college roommate just became chief executive of Skyhigh Air. Buy as many Skyhigh shares as you like at $30 each.", effect: { type: "cheapBuy", company: "skyhigh", price: 30 } },
  { id: "allThumbs", title: "All Thumbs", text: "Challenge any opponent to a thumb war. The loser pays the winner $500.", effect: { type: "duel", dare: "thumbWar", stake: 500, opponents: "one" } },
  { id: "raider", title: "Corporate Raider", text: "Keep this card. On your turn, buy some or all of one opponent's shares at each company's lowest board price.", effect: { type: "keeper", use: "raider" } },
  { id: "mismatchedSocks", title: "Mismatched Socks", text: "You wore odd socks to the shareholders' gala. Skip your next turn to go shopping, or pay $750 to the Jackpot Jar.", effect: { type: "payOrSkip", amount: 750 } },
  { id: "unblinking", title: "Unblinking Ambition", text: "Challenge any opponent to a staring contest. The loser pays the winner $1,000.", effect: { type: "duel", dare: "staringContest", stake: 1000, opponents: "one" } },
  { id: "lostWallet", title: "Good Samaritan", text: "You returned a lost wallet stuffed with cash. The grateful owner tips you $1,000.", effect: { type: "gain", amount: 1000 } },
  { id: "companySong", title: "Company Song", text: "Prove your loyalty: stand on one foot and belt out the company anthem. Refuse, or wobble off, and you skip your next turn.", effect: { type: "performOrSkip", dare: "oneFootAnthem" } },
  { id: "loophole", title: "Loophole", text: "Keep this card. The next time you owe a fine, fee or tax, show it and pay nothing.", effect: { type: "keeper", use: "loophole" } },
  { id: "softLanding", title: "Soft Landing", text: "Blandco hands you a golden goodbye. Sell all your Blandco shares to the Bank at $58 each.", effect: { type: "sellAllAt", company: "blandco", price: 58 } },
  { id: "memoryLane", title: "Memory Lane", text: "Challenge one or more opponents to the Alphabet Chain. Each loser pays the winner $1,000.", effect: { type: "duel", dare: "alphabetChain", stake: 1000, opponents: "any" } },
  { id: "doubleOrNothing", title: "Double or Nothing", text: "You may pick one company you hold and flip a coin: heads you lose every share of it, tails you double your holding.", effect: { type: "coinFlip" } },
  { id: "jetpack", title: "Jetpack Rental", text: "Strap in: fly to any space on the board right now.", effect: { type: "jetpack" } },
  { id: "lever", title: "Hand on the Lever", text: "Yank the market needle 20 steps, up or down. Your call.", effect: { type: "needleChoice", amount: 20 } },
  { id: "badHaircut", title: "Bad Haircut", text: "The barber and the market both took too much off the top. Sell all of your most valuable holding at its lowest board price.", effect: { type: "haircut" } },
  { id: "switcheroo", title: "Switcheroo", text: "Trade places with the player on your left: cash, shares, property, trophies, cards, pawn and badge. Play on as each other.", effect: { type: "swapLeft" } },
  { id: "earlyPayday", title: "Payday Came Early", text: "Somebody in accounting likes you. Collect a $1,000 bonus right now.", effect: { type: "gain", amount: 1000 } },
  // The eight cards below fill the slots of the deck that are not documented anywhere (HOUSE RULE).
  { id: "rockPaperShares", title: "Rock, Paper, Shares", text: "Challenge any opponent to rock-paper-scissors. The loser pays the winner $1,000.", effect: { type: "duel", dare: "rps", stake: 1000, opponents: "one" } },
  { id: "surpriseDividend", title: "Surprise Dividend", text: "An accounting error in your favour. Collect $1,000.", effect: { type: "gain", amount: 1000 } },
  { id: "towed", title: "Valet Trouble", text: "Your limousine was towed from a fire hydrant. Pay $500 to the Jackpot Jar.", effect: { type: "fine", amount: 500 } },
  { id: "rumourMill", title: "Rumour Mill", text: "A hot tip sweeps the trading floor. Move the market needle Up 5.", effect: { type: "needle", delta: 5 } },
  { id: "coldFeet", title: "Cold Feet", text: "A gloomy forecast spooks investors. Move the market needle Down 5.", effect: { type: "needle", delta: -5 } },
  { id: "perfectTiming", title: "Perfect Timing", text: "You may pick one company you hold and sell all of it at its highest board price.", effect: { type: "peakSale" } },
  { id: "officePool", title: "Office Pool", text: "The office lottery pool finally hits. Collect $1,000 as your share.", effect: { type: "gain", amount: 1000 } },
  { id: "viralCat", title: "Viral Video", text: "Your cat's piano solo goes viral. Collect $1,000 in ad revenue.", effect: { type: "gain", amount: 1000 } },
];

export const HUSTLE_CARDS: readonly HustleCard[] = list;
export const CARD_IDS: readonly CardId[] = list.map((c) => c.id);
export const CARDS: Record<CardId, HustleCard> = Object.fromEntries(list.map((c) => [c.id, c])) as Record<CardId, HustleCard>;
