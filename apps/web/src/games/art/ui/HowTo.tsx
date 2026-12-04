import {
  AUCTION_EXTEND_MS, AUCTION_MIN_OPEN, AUCTION_MIN_RAISE, AUCTION_OPEN_MS, BUY_FROM_PLAYER_PRICE, FORCED_SALE_PRICE, MAX_TURNS, SPACES, STARTING_CASH,
  VALUE_CHART, spaceLabel,
} from "@bgo/art-engine";
import { PAINTINGS } from "../paintings";
import { SpaceIcon } from "./Board";
import { money } from "./fmt";

/** The rules in plain language, the board, the value chart and the painting credits. */
export function HowTo() {
  return (
    <div class="art-howto">
      <h2>How to play</h2>
      <p><b>Goal:</b> finish with the most money, counting cash plus the true value of every painting you own. Each player starts with <b>{money(STARTING_CASH)}</b> and one painting.</p>
      <h3>Secret values</h3>
      <ul>
        <li>Every painting carries a hidden value card. You know the value of the paintings you own, and of any painting you owned before. Everyone else's are a mystery.</li>
        <li>The 24 value cards range from {money(100_000)} to {money(1_000_000)}, and two of them are <b>forgeries</b> worth nothing. The value chart shows which values are still unseen.</li>
        <li>A value becomes public only when its painting is sold to the bank: then the painting and its card leave the game.</li>
      </ul>
      <h3>Your turn</h3>
      <p>Roll two dice, move clockwise around the 30-space track and do what the space says. Doubles have no special effect.</p>
      <ul>
        <li><b>Bank auction:</b> the top painting of the bank pile is auctioned; everyone may bid, including you.</li>
        <li><b>Private auction:</b> one of your paintings is auctioned to the other players and the money goes to you. If you have several, your left-hand neighbour chooses which one.</li>
        <li><b>Buy from the bank:</b> buy the top painting at the printed price, or decline and it is auctioned to the others (you may not bid).</li>
        <li><b>Collect:</b> take the amount from the bank.</li>
        <li><b>May sell:</b> sell one of your paintings to the bank for its value, or keep them.</li>
        <li><b>Buy from any player:</b> buy any other player's painting for {money(BUY_FROM_PLAYER_PRICE)}; the owner cannot refuse.</li>
        <li><b>Must sell:</b> sell one of your paintings to the bank for a fixed {money(FORCED_SALE_PRICE)}, whatever it is worth. Its value is shown to everyone.</li>
        <li><b>Inherit:</b> take the top painting of the bank pile for free.</li>
      </ul>
      <h3>Auctions</h3>
      <ul>
        <li>Auctions are live: anyone who may bid can bid or pass at any time. The opening bid is at least {money(AUCTION_MIN_OPEN)} and every raise at least {money(AUCTION_MIN_RAISE)}.</li>
        <li>The clock starts at {AUCTION_OPEN_MS / 1000} seconds; every bid puts it back to at least {AUCTION_EXTEND_MS / 1000} seconds. When it runs out, or nobody else can or wants to bid, the high bidder pays and takes the painting.</li>
        <li>You cannot bid more than your cash. Passing is final for that auction. With no bids at all, the painting stays where it was.</li>
      </ul>
      <h3>End of the game</h3>
      <p>The game ends when the bank sells or gives away its last painting (or, as a safety valve, after {MAX_TURNS} turns). All values are revealed; cash plus paintings decides the winner, and ties share the win.</p>
      <h3>House rules</h3>
      <ul>
        <li>Pawns start on random spaces and a random player goes first.</li>
        <li>A bid above your cash is simply refused, and bids count in the order they reach the table.</li>
        <li>If you must sell and own exactly one painting, it is sold automatically.</li>
        <li>If you cannot afford a buy-from-the-bank offer, the painting goes straight to auction without you.</li>
        <li>If the value deck runs out, the cards of paintings sold to the bank are shuffled into a new deck.</li>
        <li>Online, a decision you leave too long is made for you (roll, decline, or sell your least valuable painting).</li>
      </ul>

      <h3>The board</h3>
      <ol class="howto-spaces">
        {SPACES.map((sp) => <li key={sp.index} class={`k-${sp.kind}`}><SpaceIcon kind={sp.kind} /><span>{sp.index + 1}. {spaceLabel(sp)}</span></li>)}
      </ol>

      <h3>The value chart</h3>
      <table class="howto-chart">
        <thead><tr><th>Value</th><th>Cards</th></tr></thead>
        <tbody>{VALUE_CHART.map(({ value, count }) => <tr key={value}><td>{value === 0 ? "Forgery ($0)" : money(value)}</td><td>{count}</td></tr>)}</tbody>
        <tfoot><tr><td>Total</td><td>{VALUE_CHART.reduce((a, r) => a + r.count, 0)} cards, {money(VALUE_CHART.reduce((a, r) => a + r.value * r.count, 0))}</td></tr></tfoot>
      </table>
      <p class="hint">Which painting carries which value is dealt at random each game: the picture says nothing about the price.</p>

      <h3>Paintings</h3>
      <p class="hint">All 24 paintings are public-domain works, shown through the museums' open-access (CC0) programmes.</p>
      <ol class="howto-credits" data-testid="credits">
        {PAINTINGS.map((p) => (
          <li key={p.id}>
            <i>{p.title}</i>, {p.date}. {p.artist} ({p.lived}). <a href={p.url} target="_blank" rel="noopener noreferrer">{p.museum}</a>
          </li>
        ))}
      </ol>
    </div>
  );
}
