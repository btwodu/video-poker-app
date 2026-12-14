import { betMath, lineWithOdds } from '../../craps/bets';
import { percent } from '../../craps/frac';
import { CRAPS, loadCrapsSettings, oddsLabel, rulesFrom } from '../../craps/storage';
import { Page, Section } from '../common';

/** The one line that follows the player around the craps section. */
export const CRAPS_LINE = 'No bet, stop rule or way of sizing bets changes the house edge. The dice have no memory.';

export function CrapsFooter() {
  return <p className="muted small pad craps-footer">{CRAPS_LINE} <a href="#/craps-help">How this section works ›</a></p>;
}

/** Plain-language notes on what the craps section does and does not tell you. */
export function CrapsHelp() {
  const settings = loadCrapsSettings();
  const rules = rulesFrom(settings);
  const pass = betMath('pass', rules), dont = betMath('dontPass', rules), six = betMath('place6', rules);
  const withOdds = lineWithOdds('pass', rules);
  const { session, grades } = CRAPS;
  return (
    <Page title="Craps help">
      <Section title="What this is">
        <p>
          A guide to what each craps bet costs, a way to compare low-cost ways of playing against your bankroll, and two
          trainers. It does not claim an edge. Every bet on the table except the odds has a house edge, and nothing here changes it.
        </p>
        <p>{CRAPS_LINE}</p>
      </Section>

      <Section title="Where the numbers come from">
        <p>
          Two dice can land 36 ways. For each bet the app counts the ways it wins, loses and pushes, applies the payouts, and gets the house
          edge as an exact fraction. Nothing is copied from a list.
        </p>
        <ul className="plain">
          <li>Pass line: {pass.edge.n}/{pass.edge.d} of the bet, {percent(pass.edge, 2)}</li>
          <li>Don't pass: {dont.edge.n}/{dont.edge.d}, {percent(dont.edge, 2)}</li>
          <li>Place 6 or 8: {six.edge.n}/{six.edge.d}, {percent(six.edge, 2)}</li>
        </ul>
        <p className="muted small">
          Payouts are the common ones and are kept in one settings file. Three rules differ between tables and can be set on the bets screen:
          the odds allowed, what the field pays on 12, and when the buy-bet commission is charged. If your table pays something else,
          the figures here do not describe it.
        </p>
      </Section>

      <Section title="What the grades mean">
        <ul className="plain">
          {grades.map((g, i) => (
            <li key={g.id}>
              <strong className={`grade grade-${g.id}`}>{g.label}</strong>{' '}
              {i === grades.length - 1 ? `house edge above ${(grades[i - 1].maxEdge * 100).toFixed(0)}%` : `house edge up to ${(g.maxEdge * 100).toFixed(0)}%`}
            </li>
          ))}
        </ul>
        <p className="muted small">The cut-offs are this app's own choice, made to separate the line bets and the 6 and 8 from everything else. They are not an industry standard.</p>
      </Section>

      <Section title="Odds: free of edge, not free of risk">
        <p>
          Odds pay exactly what the dice say, so on average they cost nothing. The cost of a pass line bet in dollars is the same with or
          without them. What changes is the money in play: with {oddsLabel(settings.oddsId)} odds the edge on everything you
          bet is {percent(withOdds.edge, 2)}, because the same cost is spread over more money.
        </p>
        <p>
          More money in play means larger swings and a larger chance of running out on a small bankroll. That is why the strategy screen
          shows cost, swing and the chance of running out side by side. Taking less than full odds is a sound way to lower the risk.
        </p>
      </Section>

      <Section title="How the strategy comparison works">
        <ul className="plain">
          <li><strong>Cost per hour</strong> is exact: the house edge on each bet the strategy makes, times how often it makes it at your table pace.</li>
          <li><strong>Typical swing</strong> and <strong>run out early</strong> come from playing {session.sessions.toLocaleString('en-US')} sessions of each strategy with fair dice. They are estimates, shown with ≈, and would shift a little on another run of different sessions.</li>
          <li><strong>Table pace</strong> is your own estimate. The app has no measured figure for your table.</li>
          <li>A strategy is marked thin when it runs out in {Math.round(session.thinBustChance * 100)}% or more of sessions. That threshold is this app's choice.</li>
          <li>The strategies take the odds you choose under "Odds you take": the table's full odds, or less. The practice table uses the same choice.</li>
        </ul>
      </Section>

      <Section title="What is left out, and why">
        <ul className="plain">
          <li>
            <strong>Betting systems.</strong> Raising bets after losses, pressing after wins, or any other pattern of sizing changes how the
            results are spread out, not their average. Each bet carries its own house edge whatever came before it, so a series of them
            carries the same edge. Systems that chase losses also raise the chance of losing the whole bankroll quickly.
          </li>
          <li>
            <strong>Dice control.</strong> The app assumes fair dice: every one of the 36 combinations is equally likely on every roll. It has no
            evidence it could cite that a shooter can change that, so it gives no advice based on it.
          </li>
          <li>
            <strong>Hedges.</strong> Adding a second bet to protect a first adds the second bet's house edge. The cost goes up, not down.
          </li>
          <li>
            <strong>Stop-losses and win goals as an edge.</strong> They are useful for deciding in advance what a session may cost and when
            it ends. They do not make the bets any cheaper.
          </li>
        </ul>
      </Section>

      <Section title="The trainers">
        <ul className="plain">
          <li><strong>Drills</strong> ask what a bet pays, what a whole roll leaves you up or down, how much to take or lay in odds, and which of three bets is cheapest. Answers come from the same payouts and exact figures as the bets screen.</li>
          <li><strong>The practice table</strong> rolls fair dice and checks your bets against the strategy you chose. "On plan" means you made that strategy's bets and no others. It measures discipline; it is not a prediction of results.</li>
          <li>Average cost on the practice table is what your bets lose in the long run. What you actually win or lose on a few rolls is luck.</li>
        </ul>
      </Section>

      <p className="muted small pad">
        Gambling can cost more than you plan. Decide what you can afford to lose before you play, and stop when it is gone.
      </p>
    </Page>
  );
}
