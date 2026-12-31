import { useMemo } from 'react';
import { percent } from '../../craps/frac';
import { findSpot, spotMath } from '../../roulette/bets';
import { cash, chipLabel } from '../../roulette/format';
import { METHOD, methodFigures } from '../../roulette/method';
import { loadBuilder, machineById, maxCredits, playWheel } from '../../roulette/storage';
import { Page, Section } from '../common';
import { RouletteFooter } from './RouletteHelp';

const share = (p: number) => `${(p * 100).toFixed(1)}%`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

/** The player's own method, written down so it can be repeated, with what its ladder costs. */
export function RouletteMethodScreen() {
  const w = useMemo(() => { const b = loadBuilder(); return playWheel(b.wheelId, b.highPays); }, []);
  const f = useMemo(() => methodFigures(w), [w]);
  const m = METHOD, g = m.greens;
  const red = spotMath(findSpot(w, 'red')!, w);
  const split = findSpot(w, 'split:0-00');
  const cap = maxCredits(machineById('low'));
  const last = m.ladderCredits[m.ladderCredits.length - 1];

  return (
    <Page title="My method" back="#/">
      <Section title="What this is">
        <p>
          Your own method for the low-limit machine, as you described it, written down so it can be repeated. It is a record, not a recommendation.
          Nothing in it changes the house edge ({percent(red.edge)} on a {w.label.toLowerCase()} wheel): it decides how much is at risk and when.
        </p>
      </Section>

      <Section title="Staging">
        <ul className="plain">
          <li>Start from a single {cash(m.stakeCents)} at the {chipLabel(m.startDenominationCents)} denomination and double it, protecting the profit each time. Repeat.</li>
          <li>From there the working bankroll is money won. Your own stake at risk stays at the first {cash(m.stakeCents)}.</li>
          <li>Session target: {cash(m.sessionBankrollCents * m.targetMultiple)} from {cash(m.sessionBankrollCents)}. Stop when it is reached.</li>
          <li>Move up a denomination only when the profit covers {m.runsToAbsorb} failed runs at that size (see the table below).</li>
        </ul>
      </Section>

      <Section title="Each bet">
        <ul className="plain">
          <li>Bet the colour that just won. After a loss, switch to the colour that won.</li>
          <li>A run starts at {m.ladderCredits[0]} credits. Later in the session, with enough profit, at {m.lateResetCredits}.</li>
          <li>After each loss, the next bet up the ladder: {m.ladderCredits.join(', ')} credits.</li>
          <li>
            After a win: collect, and bet {m.winCredits[0]} on the same colour. If that wins, bet {m.winCredits[1]}. Then back to {m.winCredits[0]} whatever
            happens. The cautious version is {m.cautiousWinCredits[0]}, then {m.cautiousWinCredits[1]}.
          </li>
          <li>Never size a bet to win back a particular loss. After a failed run the next bet is the starting bet.</li>
        </ul>
      </Section>

      <Section title="The losing ladder">
        <table className="paytable outcome-table" aria-label="The losing ladder">
          <thead><tr><th>Bet</th><th>Credits</th><th>Lost before it</th><th>Ahead if it wins</th><th>Reached</th></tr></thead>
          <tbody>
            {f.full.rows.map((r) => (
              <tr key={r.step} className={r.step > m.ownChaseLimit ? 'over-max' : ''}>
                <td className="num">{r.step}</td><td className="num">{r.credits}</td><td className="num">{r.lostBefore}</td>
                <td className="num">{signed(r.netIfWins)}</td><td className="num">{share(r.reach)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="plain small">
          <li><strong>A failed run costs {f.full.failCredits} credits</strong> and happens {share(f.full.failChance)} of the time, about 1 run in {Math.round(1 / f.full.failChance)}.</li>
          <li>On average a run costs {f.full.costCredits.toFixed(1)} credits: the house edge on the credits it puts through the wheel.</li>
          <li>
            Bets {m.ownChaseLimit + 1} and {m.ladderCredits.length} are past the {m.ownChaseLimit}-bet chase limit you set for yourself. Stopping at bet {m.ownChaseLimit} caps
            a failed run at {f.short.failCredits} credits, {share(f.short.failChance)} of the time.
          </li>
          {cap !== null && <li>The machine takes up to {cap} credits on a bet, so it will not stop this ladder at {last}. Only your own limit does.</li>}
        </ul>
      </Section>

      <Section title="The greens">
        <ul className="plain">
          <li>
            After {g.afterSpins} or more spins without a green, split 0 and 00 with {g.credits} credit, or {g.bigCredits} when the main bet is over {g.bigOverCredits}.
            Stop once a green hits.
          </li>
        </ul>
        <p className="muted small">
          For the record: a green is as likely on the next spin after {g.afterSpins} without one as after 2.
          {split ? ` The split wins ${percent(spotMath(split, w).win, 1)} of spins and pays ${split.pays} to 1 every time.` : ''} The bet is small and costs little,
          but the wait does not make it better value.
        </p>
      </Section>

      <Section title="When a denomination is affordable">
        <table className="paytable outcome-table" aria-label="Denominations">
          <thead><tr><th>Denomination</th><th>One failed run</th><th>Profit to absorb {m.runsToAbsorb}</th></tr></thead>
          <tbody>
            {f.denominations.map((d) => (
              <tr key={d.cents}><td className="num">{chipLabel(d.cents)}</td><td className="num">{cash(d.failedRun)}</td><td className="num">{cash(d.toAbsorb)}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="small">With less profit than the right-hand figure, stay at the denomination below.</p>
      </Section>

      <Section title="Before the first spin">
        <ul className="plain">
          <li>Decide the stake, the target and where the night ends if it goes badly. Write the stop down; do not move it during the session.</li>
          <li>
            One good session does not show the ladder works. Over 25 runs the chance of no failed run at all is {share(f.cleanChance(25))}; over 50 runs, {share(f.cleanChance(50))}.
            The same method will have nights where a failed run comes early.
          </li>
          <li>A long run of one colour, or of the colours alternating, says nothing about the next spin.</li>
        </ul>
        <p className="muted small">
          The <a href="#/roulette-systems">betting systems</a> screen sets a stop, a chase limit and a rising stop for a session, and the{' '}
          <a href="#/roulette-table">practice table</a> plays them with no money at stake.
        </p>
      </Section>
      <RouletteFooter />
    </Page>
  );
}
