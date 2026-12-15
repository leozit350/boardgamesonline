import { LINE_MISSES, LOTTERY_SEED, PAY_DAY, SHOPPING_COST, UNMORTGAGE_FEE, VARIANT_RULES } from "@bgo/three-tiers-engine";
import { VARIANT_NAME, money } from "./fmt";

/** The rules in plain language. */
export function HowTo() {
  return (
    <div class="tt-howto">
      <h2>How to play</h2>
      <p><b>Goal:</b> be the last player with money. Or, in a game with a round limit, have the most net worth (cash + the price of your properties + what you spent on buildings) when the rounds run out.</p>
      <h3>Variants</h3>
      <ul>
        {(["deluxe", "standard", "short"] as const).map((v) => {
          const r = VARIANT_RULES[v];
          return <li key={v}><b>{VARIANT_NAME[v]}</b>: {r.levels} level{r.levels > 1 ? "s" : ""}, {money(r.startCash)} each. Building supply: {r.gas} gas stations, {r.mall} malls, {r.sky} skyscrapers.{v === "short" ? " No Travel spaces, and the Elevator sends you to the Rental Car line. A full city does not double unbuilt rent." : ""}</li>;
        })}
      </ul>
      <h3>Your turn</h3>
      <ol>
        <li><b>Before you roll</b> you may build, sell buildings back (half price), mortgage, lift mortgages and offer trades.</li>
        <li><b>Roll</b> two dice and move clockwise around your level's track. Doubles: take the space's effect, then roll again (there is no limit).</li>
        <li>Passing <b>Pay Day</b> pays {money(PAY_DAY[1])} on level 1, {money(PAY_DAY[2])} on level 2 and {money(PAY_DAY[3])} on level 3. Travel-card jumps do not pay Pay Day.</li>
      </ol>
      <h3>Three levels</h3>
      <p>Each level is its own square track, drawn inside the one below it. The three <b>Elevator</b> corners line up on one diagonal. Land on an Elevator and you must change to another level. Level 1 is the outside track, level 3 the innermost.</p>
      <h3>Properties</h3>
      <ul>
        <li>Land on an unowned property: buy it at its price, or pass. There are no auctions: a property you pass on stays with the bank until someone lands there again.</li>
        <li>Land on someone else's: you pay rent automatically. Mortgaged properties collect nothing.</li>
        <li><b>Cities</b> come in colour groups. Own every city of a group on the levels in play ("a full city") and unbuilt properties of it pay double rent.</li>
        <li><b>Transport</b> rent grows with how many companies of that kind the owner has. <b>Utilities:</b> you roll and pay 10x the roll (20x if the owner has both).</li>
      </ul>
      <h3>Building</h3>
      <ul>
        <li><b>Gas station:</b> one per property; no full city needed.</li>
        <li><b>Malls</b> (up to two) and <b>skyscrapers</b> (up to two) need a full city. A mall replaces the gas station, and a skyscraper replaces the malls, with no refund. Jumping straight to a skyscraper pays for the malls you skipped plus the skyscraper.</li>
        <li>You may only build before your first roll of the turn. Building supplies are limited.</li>
      </ul>
      <h3>Special spaces</h3>
      <ul>
        <li><b>Rent a Car</b> on levels 2 and 3 sends you to the line on level 1: leave with doubles, otherwise miss {LINE_MISSES} turns and move on the third. The level-1 corner is just a pass-through.</li>
        <li><b>Lottery</b> (level 1): win the whole fund. It starts at {money(LOTTERY_SEED)} and the bank reseeds {money(LOTTERY_SEED)} after a win. Fines and card losses feed it.</li>
        <li><b>Las Vegas</b> (level 3) and <b>Atlantic City</b> (level 2): roll up to three times at 10x or 100x the dice. Even wins, odd loses. Losses go to the bank.</li>
        <li><b>Travel:</b> draw a card that moves you, possibly to another level. <b>Stock Market:</b> a card that pays or charges you.</li>
        <li><b>Shopping Spree:</b> pay {money(SHOPPING_COST)}.</li>
      </ul>
      <h3>Money trouble and trades</h3>
      <ul>
        <li>If you owe more than you hold you must raise cash: sell buildings back at half price, then mortgage properties. A mortgage pays the deed value; lifting it costs the value + {money(UNMORTGAGE_FEE)}.</li>
        <li>If you still cannot pay you are bankrupt: a creditor player takes everything; debts to the bank return your properties to the market.</li>
        <li>Offer a trade (properties and cash both ways) before you roll or while raising cash. The other player has 60 seconds. Mortgaged properties stay mortgaged and buildings stay in place. Auctions are not part of this game.</li>
      </ul>
    </div>
  );
}
