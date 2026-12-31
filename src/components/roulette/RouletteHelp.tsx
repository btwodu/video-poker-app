import { fracText, percent } from '../../craps/frac';
import { findSpot, spotMath, WHEELS, type Spot } from '../../roulette/bets';
import { ROULETTE } from '../../roulette/storage';
import { Page, Section } from '../common';

/** The one line that follows the player around the roulette section. */
export const ROULETTE_LINE = 'Spreading bets changes how often you win, not what the game costs. The wheel has no memory.';

export function RouletteFooter() {
  return <p className="muted small pad roulette-footer">{ROULETTE_LINE} <a href="#/roulette-help">How this section works ›</a></p>;
}

/** Plain-language notes on what the roulette section does and does not tell you. */
export function RouletteHelp() {
  const { payouts, builder } = ROULETTE;
  const double = WHEELS.find((w) => w.id === 'double')!;
  const topLine = spotMath(findSpot(double, 'basket:0-00-1-2-3') as Spot, double).edge;
  return (
    <Page title="Roulette help" back="#/roulette">
      <Section title="New to the game?">
        <p>
          <a href="#/roulette-primer">How to play</a> walks through the pockets, each kind of bet and what a payout means, on the layout. Start
          there if you have not played before.
        </p>
      </Section>

      <Section title="What this is">
        <p>
          A way to lay out any pattern of roulette bets and see exactly what it does: the result on every pocket, how often a spin wins,
          and what it costs on average. It does not claim an edge. Every bet on a roulette wheel has a house edge, and no pattern removes it.
        </p>
        <p>{ROULETTE_LINE}</p>
      </Section>

      <Section title="The wheel decides the cost">
        <p>Count the green pockets. Each one is a pocket on which almost every bet loses, and the payouts do not make up for it.</p>
        <ul className="plain">
          {WHEELS.map((w) => {
            const edge = spotMath(findSpot(w, 'red') as Spot, w).edge;
            return <li key={w.id}><strong>{w.label}</strong> ({w.pockets.length} pockets): house edge {fracText(edge)}, {percent(edge)}</li>;
          })}
        </ul>
        <p>
          On a double-zero wheel one bet is worse than the rest: the top line (0, 00, 1, 2, 3) at {percent(topLine)}. Every other bet on a wheel
          has that wheel's edge, whether it covers one number or eighteen.
        </p>
        <p className="muted small">
          Even-money bets are assumed to lose in full on a green pocket. Some single-zero tables hand half back; if yours does, those bets cost
          less than shown here.
        </p>
      </Section>

      <Section title="What to check on a machine">
        <ul className="plain">
          <li>
            <strong>“To 1” or “for 1”.</strong> “2 to 1” means you win 2 and keep your bet. “2 for 1” means you get 2 back including your bet,
            which is only 1 to 1. Some machines print “for”. A quick test: bet 1 on a box by itself and see how much your credit ends
            above where it started when it wins.
          </li>
          <li><strong>The payouts.</strong> This app uses the usual ones: {payouts.straight} to 1 on a number, {payouts.split} split, {payouts.street} street, {payouts.corner} corner, {payouts.sixLine} six line, {payouts.dozen} on a dozen or column, {payouts.evenMoney} on red, black, odd, even, 1–18 and 19–36. If the machine pays less on anything, it costs more than shown here.</li>
          <li><strong>A box that seems too good.</strong> Eighteen numbers paying 2 to 1 would favour the player heavily. No casino offers that; reread the label. If you want to see what it would mean, the builder lets you set what the 19–36 box pays.</li>
          <li><strong>The speed.</strong> A machine can spin several times as often as a table. The cost per hour rises with every extra spin.</li>
        </ul>
        <p className="muted small">The app assumes every pocket is equally likely. It cannot check how a particular machine picks its numbers.</p>
      </Section>

      <Section title="Reading the results">
        <ul className="plain">
          <li><strong>Spins that win</strong> is the share of pockets that leave you ahead on that spin. A high figure usually means small wins and larger losses.</li>
          <li><strong>Average loss per spin</strong> and <strong>cost per hour</strong> are exact for the bets shown: the house edge times the money bet.</li>
          <li><strong>Run out early</strong>, <strong>typical swing</strong> and <strong>finish ahead</strong> come from {builder.sessions.toLocaleString('en-US')} simulated sessions of the same pattern bet every spin. They are estimates, shown with ≈.</li>
          <li><strong>Run out early</strong> means the bankroll could no longer cover the whole pattern before the last planned spin.</li>
          <li>Spins per hour is your own estimate. The choices offered are not measured figures.</li>
        </ul>
      </Section>

      <Section title="The practice table">
        <p>
          The practice table spins a fair wheel and settles the pattern you chose. No roulette bet on a wheel is a better buy than another, so
          there is no clever play to grade. What it checks is whether you did what you planned.
        </p>
        <ul className="plain">
          <li><strong>On plan</strong> means the bets matched the plan exactly and none of your limits had been reached.</li>
          <li>The plan can be <strong>a pattern of bets</strong>, the same every spin, or <strong>a betting system</strong>, where one bet is resized after each spin by the system's rule. The system's next bet is placed for you; adding to it, or spinning past a limit, is off plan.</li>
          <li>A system moves on by its own bet and the number that came up, whatever you actually staked. When it calls for a bet over the maximum or the money left, that run is abandoned and it restarts at the base bet.</li>
          <li><strong>Off plan</strong> means you raised, added, lowered or left off a bet, or spun after a limit. Raising after a loss is the usual way a session costs more than intended.</li>
          <li><strong>Limits</strong> (a loss limit, a win goal, a number of spins) do not change the house edge. They cap how much money goes through the wheel, and the cost follows that.</li>
          <li><strong>Average for the bets you made</strong> is exact: the house edge times the money bet. <strong>Result so far</strong> is luck around it.</li>
          <li>The line comparing the two is a rough guide. “About what these bets usually do” covers roughly two sessions in three; “much better” or “much worse” roughly one in twenty between them.</li>
          <li>A good practice session does not show that a pattern works, and a bad one does not show that a win is coming. The spins are random and the money is not real.</li>
        </ul>
      </Section>

      <Section title="Payout drills">
        <ul className="plain">
          <li><strong>What it wins</strong> is the payout “to 1”: the money added on top of your bet.</li>
          <li><strong>What comes back</strong> is that win plus your own bet. A payout written “for 1” is counted this way.</li>
          <li><strong>A whole spin</strong> adds the winning bets and takes off the losing ones, which is what a pattern actually does to your balance.</li>
          <li>The drills use the wheel and payouts set in the bet builder. They practise reading payouts, which helps you check a machine. They do not make any bet cheaper.</li>
        </ul>
      </Section>

      <Section title="Betting systems">
        <p>
          A betting system, or progression, is a rule for changing the size of a bet after a win or a loss. The comparison screen plays five of
          them, and flat betting, on one bet over many simulated sessions.
        </p>
        <ul className="plain">
          <li>No progression changes the house edge. The average cost of a session is the edge times the money bet, and raising bets raises the money bet.</li>
          <li><strong>Raising after a loss</strong> (Martingale, Grand Martingale, Target per run, Fibonacci, D'Alembert) makes winning sessions more common and losing sessions much larger. The bankroll or the maximum bet ends every such run eventually.</li>
          <li><strong>Grand Martingale</strong> and <strong>Target per run</strong> make each winning run worth more than one base bet. They do it with larger bets, so they reach the maximum bet or the end of the bankroll in fewer losses.</li>
          <li>A session with a win goal is reached most often by betting more and sooner, because less money passes through the house edge. A single bet of the whole bankroll on an even-money box is the limit of that idea.</li>
          <li><strong>Raising after a win</strong> (Paroli) keeps losses near flat betting and makes large wins rare but possible.</li>
          <li>When a progression calls for a bet over the maximum or over the money left, the comparison abandons that run and restarts at the base bet.</li>
          <li>
            <strong>Session boundaries.</strong> The stop is a share of the starting bankroll and is a hard one: no bet is made that could take the
            session past it. The chase limit is the most losing bets in a row a system may make before it gives the run up and goes back to the
            base bet. Each raising system then says what a failed run costs and the largest chip that keeps four failed runs inside the stop.
            These are rules for how much is at risk. They do not change the house edge, and a session inside them still loses on average.
          </li>
          <li>
            <strong>The rising stop and the step-up.</strong> With the rising stop on, each further step the session's best result reaches moves
            the stop up to one step behind it, so part of a good run cannot be given back. It ends some sessions early that would have gone on
            to win more. The step-up plays a run with a bigger system only when the run starts at least one failed run of that system ahead, so
            a failure costs the session's winnings and not the starting bankroll. It still puts more money through the wheel, and in the
            simulations it lowers the share of sessions that finish ahead.
          </li>
          <li>
            <strong>Two machines.</strong> The Machine buttons switch between the $1 to $100 chips and the 25¢ to $2 chips. Each machine keeps its
            own base bet, bankroll and limits. The low-limit machine takes at most 50 chips on a bet, and a chip is worth up to 10 credits: 500 credits at whatever denomination is in play, so its
            maximum follows the base bet. A bigger chip changes the size of every win and loss by the same factor, and nothing else.
          </li>
          <li>
            <strong>Two dozens or two columns together</strong> count as one bet with the same amount on each box. It wins on 24 numbers, but a win
            brings in one base bet and a loss costs two, so a system that recovers its losses has to raise much faster: a Martingale triples
            where it would double on red. The house edge is unchanged. Paroli is not offered on it, because the winnings are too small to leave on both boxes.
          </li>
          <li>The losing-run tables are exact. The session figures are estimates from simulated sessions.</li>
          <li>“Finish ahead” over a short session says little about a long one: the more spins, the more likely the one run that undoes the wins.</li>
        </ul>
      </Section>

      <Section title="What is left out, and why">
        <ul className="plain">
          <li>
            <strong>Betting systems.</strong> Doubling after a loss, raising after a win and similar plans change how results are spread out, not
            their average. Each spin carries the same edge whatever came before. Systems that chase losses also raise the chance of losing the
            whole bankroll quickly. The betting systems screen shows that spread so you can see it; it does not recommend any of them.
          </li>
          <li><strong>“Due” numbers and hot or cold streaks.</strong> On a fair wheel every spin is independent. Past results say nothing about the next one.</li>
          <li><strong>Covering the table.</strong> Betting most or all of the numbers makes wins frequent and small. The cost is still the house edge on everything bet, so covering more usually costs more per spin.</li>
          <li><strong>Called bets and racetrack layouts.</strong> They are combinations of the bets already here.</li>
        </ul>
      </Section>

      <p className="muted small pad">
        Gambling can cost more than you plan. Decide what you can afford to lose before you play, and stop when it is gone.
      </p>
    </Page>
  );
}
