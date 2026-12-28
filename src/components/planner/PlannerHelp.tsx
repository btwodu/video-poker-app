import { PLANNER } from '../../planner/profiles';
import { Page, Section } from '../common';
import { PlannerFooter } from './PlannerFooter';

/** Plain-language notes on what the planner does and does not tell you. */
export function PlannerHelp() {
  const { volatilityFactor: c, lossRate, defaults } = PLANNER;
  return (
    <Page title="Planner help" back="#/planner">
      <Section title="What this is">
        <p>
          A tool for deciding how much to bring, how much to bet per spin, and when to stop. It does not find good
          machines and it does not claim any edge. Every slot has a house edge, and nothing here changes it.
        </p>
        <p>Bet sizing changes how long a bankroll lasts, not the house edge.</p>
      </Section>

      <Section title="Same bet, different denomination">
        <p>
          Two cells tagged “same bet” cost the same per spin, for example 1¢ × 200 credits and 2¢ × 100 credits.
          It is commonly reported that casinos set a higher payback on higher denominations of the same game, so the
          higher denomination is often the better way to make the same bet.
        </p>
        <p>
          Treat that as a general pattern, not a fact about your machine. The app has no source for it and no way to
          check it: payback settings are chosen by the casino for each machine and are not displayed. It can also be
          false for a given game, and some features or jackpots need a minimum number of credits, which is what the
          checklist at the machine is for.
        </p>
      </Section>

      <Section title="Where the percentages come from">
        <p>The chance of at least one bonus before the bankroll runs out is estimated as</p>
        <p className="formula">P = 1 − exp(−c × B ÷ (d × n))</p>
        <ul className="plain">
          <li><strong>B</strong> is the number of bets the bankroll funds.</li>
          <li><strong>n</strong> is the bonus interval in spins (default {defaults.bonusInterval}).</li>
          <li><strong>d</strong> is the base-game loss rate, the share of each bet lost per spin between bonuses (default {lossRate.default.toFixed(2)}, adjustable from {lossRate.min.toFixed(2)} to {lossRate.max.toFixed(2)}).</li>
          <li><strong>c</strong> is a volatility factor: {c.low} for low, {c.medium} for medium, {c.high} for high.</li>
        </ul>
        <p>
          These constants come from a rough simulation, not from any machine's real maths. That is why every percentage
          is shown as a whole number with “≈”. Use them to compare one bet with another, not as a promise.
        </p>
      </Section>

      <Section title="The two goals">
        <p><strong>Last until a bonus:</strong> one bankroll at one bet, sized so the chance of reaching a bonus meets your target. After a bonus the app checks whether what is left still funds the bets the target needs.</p>
        <p><strong>Bonus shots:</strong> the bankroll is split into shots of (average bonus pay × bet). Each shot is one try at a bonus. After a bonus, if the session is ahead the app says to cash out.</p>
      </Section>

      <Section title="At the machine">
        <ul className="plain">
          <li>The bet is locked. Changing it takes a deliberate re-plan, which is logged, and a higher bet is not offered while the session is behind.</li>
          <li>Spins are estimated from the timer and the pace you pick. Correct the count with the + and − buttons.</li>
          <li>Between meter readings the balance is an estimate: the last figure you entered, less the loss rate for each estimated spin. Update it from the credit meter whenever you like.</li>
          <li>Pocketed money is set aside from the plan even though it is still in the machine's credit meter.</li>
          <li>When the bankroll is gone the session is over. No reloads.</li>
        </ul>
      </Section>

      <Section title="Displays that look nearly ready">
        <p>
          Many games show progress toward a feature: frames around a column, a pot filling up, symbols that stay for a few spins. Some of it is
          real state the game carries from spin to spin; some is decoration. Either way, treat it the same.
        </p>
        <ul className="plain">
          <li><strong>A state you see most of the time is the game's normal state.</strong> If a column looks one step from paying on most spins, “nearly ready” tells you almost nothing about the next few.</li>
          <li><strong>It is already in the payback.</strong> Whatever the display is worth is averaged into the game's percentage. It is not something extra on top.</li>
          <li><strong>A short countdown is a small ask repeated.</strong> Progress that lasts a few spins invites “just a few more”, and new progress usually appears before the old runs out, so there is rarely a moment with nothing pending.</li>
          <li><strong>Another denomination's board is not a better deal.</strong> Games often keep a separate board for each denomination. One that looks further along does not cover the larger bet.</li>
          <li><strong>So the stop rule must not depend on the screen.</strong> “I'll leave when nothing is close” rarely fires. Stop on the bankroll, the spins or the bonus this plan was built around.</li>
        </ul>
        <p className="muted small">
          This is reasoning, not a figure for any particular game. The app has no source for how a game's display relates to its feature odds. To
          measure it yourself, count how often a “nearly ready” state completes before it expires, over several sessions.
        </p>
      </Section>

      <Section title="What the log can tell you">
        <p>
          For each game the log shows the observed spins per bonus as total estimated spins ÷ bonuses (k), with ±1/√k
          beside it. With 10 bonuses that is about ±32%; with 100 it is ±10%. The real uncertainty is larger, because
          the spin counts are themselves estimates. Once a game has {PLANNER.observedMinBonuses} logged bonuses the Plan
          screen offers to use its observed interval and average bonus pay in place of the defaults.
        </p>
      </Section>
      <PlannerFooter />
    </Page>
  );
}
