import { DARE_NAMES, type DareKind } from "@bgo/some-up-ship-engine";
import { HOW } from "./dares/DareOverlay";

/** The rules in our own words (see docs/DESIGN.md for the full spec). */
export function HowTo() {
  return (
    <div class="sus-howto">
      <h2>How to play</h2>
      <p><b>Goal:</b> be the first to reach <b>$100,000</b> net worth and declare victory on your turn, then survive your rivals' Bitter Pills. Everyone starts with $5,000.</p>
      <h3>Your turn</h3>
      <ul>
        <li>Before rolling you may sell shares at the current price, build stories, mortgage or lift mortgages, redeem hocked trophies, play a Corporate Raider, or declare victory.</li>
        <li>Roll two dice and move in the direction of the arrow on the space you stand on (on Payday you choose). From your home base, your notched entry space is step 1.</li>
        <li>Landing moves the <b>market needle</b> up or down by the space's number. Every company price is tied to the needle: some rise when it goes up, others fall.</li>
        <li>Doubles: roll again. Each time anyone rolls doubles, players wearing the Bust badge get $1,000 of charity (up to $2,000).</li>
      </ul>
      <h3>Spaces</h3>
      <ul>
        <li><b>Company:</b> collect the dividend on your shares, then buy shares at the board price or decline and draw a Hustle card.</li>
        <li><b>Board Meeting:</b> buy one share, roll a die, receive the roll × all your shares of that company for free.</li>
        <li><b>Property:</b> buy it (or it goes to auction) and build stories to raise the lease. Owning several properties multiplies leases. Owning the single tallest building exempts you from leases.</li>
        <li><b>Trophy Shop:</b> $2,000 trophies. The more you own, the more each is worth at cash-out (up to $20,000 each).</li>
        <li><b>Hustle:</b> draw a card: windfalls, fines, market moves, jetpacks, swaps… and dares.</li>
        <li><b>Open Market</b> (buy any shares), <b>Showdown</b> (one-die duel for a stake), <b>High Roller Lounge</b> (bet against the Bank or rivals), <b>Jackpot Jar</b> (take it all), <b>Audit Day</b> (20% tax), <b>Market Meltdown</b> and <b>Middleman's Cut</b> ($10 per share you hold), <b>Payday</b> ($1,000 when you pass or land).</li>
      </ul>
      <h3>Money trouble</h3>
      <p>If you can't pay, sell shares at their lowest price, mortgage property or hock trophies. If even that isn't enough you go bust: everything goes back to the Bank and you start again from your home base, wearing the Bust badge.</p>
      <h3>Declaring victory and the Bitter Pill</h3>
      <p>Net worth = cash + shares at board price + property cash-out (3× to 15× its price by how many you own) + trophy cash-out. Mortgaged property and hocked trophies count zero. When you declare, each rival who still has their once-a-game <b>Bitter Pill</b> may swallow it: they go bust, and you lose the same amount. If you are still at $100,000 when everyone has answered, you win.</p>
      <h3>Dares</h3>
      <p>Some Hustle cards start a real-time mini-game. Duels: each loser pays each winner the card's stake. Penances: succeed to avoid the fine or the skipped turn.</p>
      <dl class="howto-dares">
        {(Object.keys(HOW) as DareKind[]).map((k) => <div key={k}><dt>{DARE_NAMES[k]}</dt><dd>{HOW[k]}</dd></div>)}
      </dl>
    </div>
  );
}
