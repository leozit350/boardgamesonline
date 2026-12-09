import {
  AUCTION_MS, BUILD_ODDS, DEAL_MS, DISTRICTS, GO_WAGE, GROUPS, HAZARD_REMOVAL_PER_BLOCK, HAZARD_SIZE, LOCKUP_FINE, LUCKY_CARDS, MAX_BLOCKS, SPACES,
  STADIUM_COST, STADIUM_INCOME, STARTING_CASH, SUPPLY, TOWER_COST,
} from "@bgo/skyline-engine";
import { PIECE_NAME, money, spaceName } from "./fmt";

/** The rules in plain language, the board, the district table and the cards. */
export function HowTo() {
  const totalW = BUILD_ODDS.reduce((a, o) => a + o.weight, 0);
  return (
    <div class="sk-howto">
      <h2>How to play</h2>
      <p><b>Goal:</b> be the richest when the game ends: cash plus the rent value of every district you own (mortgaged ones count nothing). Everyone starts with <b>{money(STARTING_CASH)}</b>.</p>
      <h3>Your turn</h3>
      <ol>
        <li><b>Roll</b> two dice and move clockwise. Passing Start pays <b>{money(GO_WAGE)}</b>, plus {money(STADIUM_INCOME)} for each stadium you own. Doubles: roll again after building. Three doubles in a row: straight to the Lockup.</li>
        <li><b>Do what the space says</b> (see below).</li>
        <li><b>Build</b> if you want: press the Build button once per roll to find out whether you may build 1, 2 or 3 blocks, or lay a railroad. Then end your turn.</li>
      </ol>
      <h3>Districts</h3>
      <ul>
        <li>Unowned: buy it at the printed price, or it <b>must</b> go to auction. Auctions are live and last {AUCTION_MS / 1000} seconds; anyone (you too) may bid from $10k up. Highest bid when the clock runs out wins. Everyone passing ends it early.</li>
        <li>Owned by someone else: pay its rent value. Your own: nothing happens, unless it has a railroad.</li>
        <li>Rent: land rent with no blocks, otherwise the rent for the number of blocks (up to {MAX_BLOCKS}). A skyscraper doubles every district of its colour; the <b>Skyline Tower</b> doubles all of its owner's districts. They never double twice.</li>
      </ul>
      <h3>Buildings</h3>
      <ul>
        <li><b>Residential</b> blocks are cheap, but a hazard on the district makes them worth nothing. <b>Industrial</b> blocks cost twice as much and always count.</li>
        <li><b>Stadium</b> ({money(STADIUM_COST)}): needs two districts of a colour; one per colour, only {SUPPLY.stadiums} in the game; +{money(STADIUM_INCOME)} every time you pass Start.</li>
        <li><b>Skyscraper</b>: needs a whole colour group; doubles that group's rent. Only {SUPPLY.skyscrapers} in the box.</li>
        <li><b>Skyline Tower</b> ({money(TOWER_COST)}): needs two whole colour groups; doubles all your rent.</li>
        <li><b>Railroads</b> (from the Build button or a card) go on any district. Land on a district with a railroad and you may jump to any other railroad district (pay any rent first).</li>
      </ul>
      <h3>Planning permission, hazards and bonus buildings</h3>
      <ul>
        <li>Each planning space offers one hazard and one bonus building. Put the hazard on a rival's or an unowned district, or the bonus building on yours or an unowned one.</li>
        <li>Hazards ({Object.entries(HAZARD_SIZE).map(([h, n]) => `${PIECE_NAME[h as "dump"].toLowerCase()} ${n}`).join(", ")} blocks) make residential blocks worthless. Remove one from your district for {money(HAZARD_REMOVAL_PER_BLOCK)} per hazard block.</li>
        <li>A bonus building keeps hazards off a district, and a hazard keeps bonus buildings off.</li>
      </ul>
      <h3>Other spaces</h3>
      <ul>
        <li><b>Industry tax:</b> pay the amount if you own any industrial blocks.</li>
        <li><b>Auction:</b> choose any unowned district to auction.</li>
        <li><b>Rest stop:</b> take the rent pass. Use it later to skip one rent payment, unless someone else lands here first and takes it.</li>
        <li><b>Lucky break:</b> draw a card. Some you keep (leave the Lockup, cab ride, tax waiver).</li>
        <li><b>Lockup:</b> pay {money(LOCKUP_FINE)}, use a card, or try for doubles (three tries, then pay and move). You can still collect rent and build while inside.</li>
      </ul>
      <h3>Money trouble and deals</h3>
      <ul>
        <li>Mortgage a district for its current rent value; buy it back for the same amount. Mortgaged districts charge no rent.</li>
        <li>On your turn you may offer another player a deal (districts and cash both ways). They have {DEAL_MS / 1000} seconds to accept. Buildings stay on traded districts.</li>
        <li>If you owe more than you can raise, you are bankrupt: a creditor player takes everything; debts to the bank return your districts to the bank.</li>
      </ul>
      <h3>End of the game</h3>
      <p>Either after the number of rounds chosen for the game, or when everyone but one player is bankrupt.</p>

      <h3>The Build button</h3>
      <p class="hint">{BUILD_ODDS.map((o) => `${o.result.kind === "railroad" ? "railroad" : `${o.result.blocks} block${o.result.blocks > 1 ? "s" : ""}`} ${Math.round((o.weight / totalW) * 100)}%`).join(" · ")}</p>

      <h3>The board</h3>
      <ol class="sk-hspaces" start={0}>
        {SPACES.map((sp, i) => <li key={i}>{spaceName(sp)}{sp.kind === "planning" && ` (${PIECE_NAME[sp.hazard]} or ${PIECE_NAME[sp.bonus]})`}</li>)}
      </ol>

      <h3>Districts</h3>
      <div class="sk-tablewrap">
        <table class="sk-dtable">
          <thead><tr><th>District</th><th>Price</th><th>Land</th><th>1</th><th>4</th><th>8 blocks</th><th>Res.</th><th>Ind.</th><th>Sky.</th></tr></thead>
          <tbody>{DISTRICTS.map((d, i) => (
            <tr key={i}><td><span class="sk-dot" style={{ background: GROUPS[d.group].color }} />{d.name}</td><td>{money(d.price)}</td><td>{money(d.land)}</td><td>{money(d.rent[0])}</td><td>{money(d.rent[3])}</td><td>{money(d.rent[7])}</td><td>{money(d.resCost)}</td><td>{money(d.indCost)}</td><td>{money(d.skyscraper)}</td></tr>
          ))}</tbody>
        </table>
      </div>

      <h3>Lucky break cards</h3>
      <ol class="sk-hcards">{LUCKY_CARDS.map((c, i) => <li key={i}>{c.text}</li>)}</ol>
    </div>
  );
}
