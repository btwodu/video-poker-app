import { useState } from 'react';
import { allBets, lineWithOdds, type BetGroup, type BetMath } from '../../craps/bets';
import { percent, toNumber } from '../../craps/frac';
import { CRAPS, loadCrapsSettings, oddsLabel, rulesFrom, saveCrapsSettings, type CrapsSettings } from '../../craps/storage';
import { money } from '../../planner/math';
import { Page, Section } from '../common';
import { CrapsFooter } from './CrapsHelp';
import { TableRulesCard } from './TableRules';

const GROUPS: { id: BetGroup; title: string; note: string }[] = [
  { id: 'line', title: 'Line bets', note: 'The lowest-cost bets on the table that you can make on their own.' },
  { id: 'place', title: 'Place, buy and big 6 / 8', note: 'Bets on one number to roll before a seven. Placing the 6 and 8 is far cheaper than the rest; the big 6 and big 8 are the same bet at a worse price.' },
  { id: 'field', title: 'Field', note: 'A one-roll bet on 2, 3, 4, 9, 10, 11 or 12. What it pays on the 12 changes its cost.' },
  { id: 'hardway', title: 'Hardways', note: 'A pair must roll before a seven and before the same total any other way.' },
  { id: 'proposition', title: 'One-roll propositions', note: 'Decided on the next roll. The highest prices on the layout.' },
];

export interface Grade { id: string; label: string }
export function gradeFor(edge: number): Grade {
  return CRAPS.grades.find((g) => edge <= g.maxEdge + 1e-12) ?? CRAPS.grades[CRAPS.grades.length - 1];
}

function BetRow({ bet, minimum }: { bet: BetMath; minimum: number }) {
  const edge = toNumber(bet.edge);
  const grade = gradeFor(edge);
  return (
    <details className="bet-row">
      <summary>
        <span className="bet-name">{bet.name}<small>Pays {bet.pays}</small></span>
        <span className="bet-edge">{percent(bet.edge)}<small className={`grade grade-${grade.id}`}>{grade.label}</small></span>
      </summary>
      <ul className="plain small">
        <li>Wins {percent(bet.win, 1)} of the time{toNumber(bet.push) > 0 ? `, pushes ${percent(bet.push, 1)}` : ''}</li>
        <li>Decided in {toNumber(bet.rolls).toFixed(toNumber(bet.rolls) === 1 ? 0 : 1)} {toNumber(bet.rolls) === 1 ? 'roll' : 'rolls on average'}</li>
        <li>Expected cost of a {money(minimum)} bet: {money(Math.round(minimum * edge * toNumber(bet.outlay)))}</li>
        <li>Per roll it is working: {money(Math.round(minimum * toNumber(bet.edgePerRoll) * toNumber(bet.outlay)))}</li>
      </ul>
    </details>
  );
}

export function BetsScreen() {
  const [settings, setSettings] = useState<CrapsSettings>(loadCrapsSettings);
  const update = (change: Partial<CrapsSettings>) => { const next = { ...settings, ...change }; setSettings(next); saveCrapsSettings(next); };
  const rules = rulesFrom(settings);
  const bets = allBets(rules);
  const pass = lineWithOdds('pass', rules), dont = lineWithOdds('dontPass', rules);
  const noOdds = settings.oddsId === 'none';

  return (
    <Page title="Craps bets">
      <TableRulesCard settings={settings} update={update} />

      <Section title="Odds: the only bet with no house edge">
        <p>
          Once a point is set you may back a pass, come, don't pass or don't come bet with odds. Odds pay exactly what the dice say they should, so
          they cost nothing on average. They do not lower what the line bet costs you; they add money in play, and with it larger swings.
        </p>
        <ul className="plain">
          <li>Take odds: 2 to 1 on 4 and 10, 3 to 2 on 5 and 9, 6 to 5 on 6 and 8</li>
          <li>Lay odds: 1 to 2 against 4 and 10, 2 to 3 against 5 and 9, 5 to 6 against 6 and 8</li>
        </ul>
        {!noOdds && (
          <p className="notice">
            With {oddsLabel(settings.oddsId)} odds, the house edge on everything you bet falls to {percent(pass.edge, 2)} on the pass line
            and {percent(dont.edge, 2)} on don't pass. The cost in dollars is the same as the line bet alone.
          </p>
        )}
      </Section>

      {GROUPS.map((group) => (
        <Section key={group.id} title={group.title}>
          <p className="muted small">{group.note} House edge shown; tap a bet for detail.</p>
          {bets.filter((b) => b.group === group.id).map((b) => <BetRow key={b.id} bet={b} minimum={settings.minimumCents} />)}
        </Section>
      ))}

      <p className="muted small pad">
        Every figure here is worked out in the app from the 36 ways two dice can land and the payouts shown. House edge is the average loss as a
        share of the bet. It describes the long run, not what the next roll will do.
      </p>
      <a className="btn" href="#/craps-plan">Strategy and bankroll</a>
      <CrapsFooter />
    </Page>
  );
}
