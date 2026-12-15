import {
  ANNIVERSARY_LIFE, BABY_GIFT, CARS, CHILD_SALARY_CUT, DEBT_INTEREST, DEGREE_LIFE, HOUSE_GROWTH, HOUSES, INVEST_MAX, INVEST_MIN,
  LIFE_MARRIED, LIFE_PER_CHILD, LIFE_PER_HOUSE, LOTTERY_GROWTH, LOTTERY_LANDER_PICKS, LOTTERY_MAX, LOTTERY_PRIZE_MAX, LOTTERY_PRIZE_MIN, MAX_BABIES, PHD_LIFE, SPIN_MAX,
  SPIN_MIN, TRAVEL_COST, WEDDING_LIFE,
} from "@bgo/life-lanes-engine";
import { money, pts } from "./fmt";

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The rules in plain language. */
export function HowTo() {
  return (
    <div class="ll-howto">
      <h2>How to play</h2>
      <p><b>Goal:</b> finish with the most <b>LIFE points</b>. Money counts too: at the end everything is sold and your money turns into LIFE points at a <b>secret rate</b> that nobody knows until the game is over.</p>
      <h3>The board</h3>
      <ul>
        <li>Four sections: <b>Earn It</b> (promotions, business ventures), <b>Learn It</b> (degrees, a Ph.D, career changes), <b>Live It</b> (travel, good times, auctions) and <b>Love It</b> (marriage and children).</li>
        <li>The four START spaces sit on a ring in the middle. From a START you either go a short way round the ring to the next START, or take the long track through its section, which also comes back to the ring before the next START. The tracks fork: at every fork you choose your lane.</li>
        <li><b>Red</b> spaces are stops: you stop there even with moves left. <b>Pink</b> spaces count when you pass them. Every other space counts only when you land on it.</li>
        <li>A space you cannot use (a degree you already have, say) gives you a LIFE card instead.</li>
      </ul>
      <h3>Your turn</h3>
      <ul>
        <li>The Life Pad pays your salary, adds your LIFE points for being married ({pts(LIFE_MARRIED)}), each child ({pts(LIFE_PER_CHILD)}) and each house ({pts(LIFE_PER_HOUSE)}), and charges {pct(DEBT_INTEREST)} interest on any debt.</li>
        <li>Then <b>spin</b> ({SPIN_MIN}–{SPIN_MAX}) and move, or <b>jump</b> straight to any START space instead (that ends your turn).</li>
        <li>A car adds moves to every spin: +1 for the {CARS[0].name}, +2 for the {CARS[1].name}.</li>
      </ul>
      <h3>Spaces</h3>
      <ul>
        <li><b>Promotion</b> (+1 or +2): climb your career ladder. Some steps need a degree (d) or a Ph.D (P): without it your salary stays where it is. A risky step (c) needs a CHANCE spin of 1 or 2; on a +2 a 0 gets one more try.</li>
        <li><b>Business Venture</b> / <b>Auction</b>: stake {money(INVEST_MIN)} to {money(INVEST_MAX)}. A CHANCE spin of 1 or 2 doubles it, 0 loses it. Or pass and take a LIFE card.</li>
        <li><b>Pay Tuition</b> (always paid, also in passing) on the way to <b>Earn a Degree</b> (+{pts(DEGREE_LIFE)} LIFE) and <b>Earn a Ph.D</b> (+{pts(PHD_LIFE)} LIFE and a promotion). <b>May Choose a New Career</b>: switch to another career at the same step.</li>
        <li><b>Pay Travel Expenses</b> ({money(TRAVEL_COST)}), <b>Good Times</b> and <b>Awesome Adventure</b> (+LIFE).</li>
        <li><b>Get Married</b>: +{pts(WEDDING_LIFE)} LIFE (an anniversary later: +{pts(ANNIVERSARY_LIFE)}). <b>Try for a Baby</b> and the baby spaces add children (up to {MAX_BABIES}): each new child brings {money(BABY_GIFT)} from each other player and +{pts(LIFE_PER_CHILD)} LIFE. Each child cuts your salary by {pct(CHILD_SALARY_CUT)} (at most 40%).</li>
        <li><b>House</b>: buy the {HOUSES.map((h) => `${h.name} (${money(h.price)})`).join(", ")}; houses gain {pct(HOUSE_GROWTH)} a year. <b>Car</b>: buy a car (it loses value). Or sell, or pass and take a LIFE card.</li>
        <li><b>Lottery</b>: you pick {LOTTERY_LANDER_PICKS} numbers from 1–{LOTTERY_MAX}, everyone else picks one, and the wheel spins until a picked number comes up. The Life Pad first settles on a random prize ({money(LOTTERY_PRIZE_MIN)} to {money(LOTTERY_PRIZE_MAX)}), which grows {money(LOTTERY_GROWTH)} with every spin that nobody wins.</li>
        <li><b>LIFE card</b> (every other space): one event for the section you are in. Some ask you to choose another player who has already had a turn; if nobody can be chosen, you draw another card.</li>
      </ul>
      <h3>The end</h3>
      <p>After the chosen number of years every house and car is sold, money is converted at the secret rate, and the most LIFE points wins. You may go into debt; it simply counts against you.</p>
    </div>
  );
}
