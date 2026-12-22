import { useMemo, useState, type ReactNode } from 'react';
import { betMath } from '../../craps/bets';
import { percent } from '../../craps/frac';
import type { Point } from '../../craps/bets';
import { comeOut, diceGrid, EXAMPLE_POINT, narrate, pointChances, primerFigures, STEP_TITLES, toOne, type Picture, type Throw } from '../../craps/primer';
import { seeded } from '../../craps/simulate';
import { bet } from '../../craps/table';
import { loadCrapsSettings, oddsTakenLabel, playRulesFrom } from '../../craps/storage';
import { Page, Section } from '../common';
import { CrapsFooter } from './CrapsHelp';
import { LINE_HEIGHT, TableLayout } from './TableLayout';

const dollars = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const list = (totals: number[]) => (totals.length > 1 ? `${totals.slice(0, -1).join(', ')} or ${totals[totals.length - 1]}` : String(totals[0]));

const Off = () => <span className="puck-inline puck-off">OFF</span>;
const On = () => <span className="puck-inline puck-on">ON</span>;

/** The 36 ways two dice can land, with the 7s and the example point picked out. */
function WaysGrid() {
  const grid = diceGrid();
  return (
    <>
      <div className="ways-grid" role="img" aria-label={`The 36 ways two dice can land: 6 make a 7, 5 make a ${EXAMPLE_POINT}`}>
        <span className="ways-corner" />
        {[1, 2, 3, 4, 5, 6].map((d) => <span key={`top${d}`} className="ways-die">{d}</span>)}
        {grid.map((row, a) => [
          <span key={`side${a}`} className="ways-die">{a + 1}</span>,
          ...row.map((total, b) => (
            <span key={`${a}-${b}`} data-total={total} className={total === 7 ? 'ways-seven' : total === EXAMPLE_POINT ? 'ways-point' : ''}>{total}</span>
          )),
        ])}
      </div>
      <p className="ways-key">
        <span><i style={{ background: '#b3261e' }} />a 7: 6 ways</span>
        <span><i style={{ background: '#f6f0df' }} />a {EXAMPLE_POINT}: 5 ways</span>
      </p>
    </>
  );
}

interface Trial { point: Point | null; net: number; won: number; lost: number; throws: (Throw & { dice: [number, number]; n: number })[] }
const freshTrial = (): Trial => ({ point: null, net: 0, won: 0, lost: 0, throws: [] });
const SHOWN = 6;

/** A walk-through of one round of craps for someone who has never played. */
export function PrimerScreen() {
  const settings = useMemo(loadCrapsSettings, []);
  const rules = useMemo(() => playRulesFrom(settings), [settings]);
  const f = useMemo(() => primerFigures(rules), [rules]);
  const [step, setStep] = useState(0);
  const random = useMemo(() => seeded(Date.now()), []);
  const [trial, setTrial] = useState<Trial>(freshTrial);
  /** One throw of the try-it round. The pass line bet is put back for every new round. */
  const roll = () => {
    const dice: [number, number] = [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)];
    const t = narrate(trial.point, dice[0], dice[1], f.minimum);
    const change = t.outcome === 'win' ? f.minimum : t.outcome === 'lose' ? -f.minimum : 0;
    setTrial({
      point: t.point, net: trial.net + change, won: trial.won + (t.outcome === 'win' ? 1 : 0), lost: trial.lost + (t.outcome === 'lose' ? 1 : 0),
      throws: [{ ...t, dice, n: (trial.throws[0]?.n ?? 0) + 1 }, ...trial.throws].slice(0, SHOWN),
    });
  };
  const go = (to: number) => { setStep(to); window.scrollTo(0, 0); };
  const c = comeOut(), chances = pointChances();
  const edge = (id: Parameters<typeof betMath>[0]) => percent(betMath(id, rules).edge);
  const last = STEP_TITLES.length - 1;

  const trialPicture: Picture = {
    table: { point: trial.point, bets: [bet('pass', f.minimum)] },
    lit: trial.point === null ? ['pass'] : ['pass', `place${trial.point}`],
    dice: trial.throws[0]?.dice,
  };
  const steps: { text: ReactNode; picture?: Picture; full?: boolean; caption: string; grid?: boolean; trial?: boolean }[] = [
    {
      picture: f.pictures.empty, full: true, caption: 'The whole layout. You need one area of it to play.',
      text: (
        <>
          <p>Craps is a dice game. One player, the shooter, throws two dice, and everyone at the table bets on the total. You do not have to throw the dice to bet, and you can decline when they are offered to you.</p>
          <p>The layout looks crowded because it offers many bets. You need only one of them to play: the pass line. This walk-through follows that one bet through a round.</p>
          <p>At a table, put cash down on the felt and the dealer changes it for chips. Dealers do not take money from your hand.</p>
        </>
      ),
    },
    {
      picture: f.pictures.empty, caption: 'The puck is OFF, top right: a new round is about to start.',
      text: (
        <>
          <p>A round is a series of throws by one shooter. A plastic disc called the puck tells you where the round stands.</p>
          <p><Off /> means the next throw starts a new round. That throw is called the come-out roll.</p>
          <p><On /> means a number has been set as the point, and the puck sits on that number. The round now continues until the point or a 7 is thrown.</p>
          <p>Look for the puck before you bet. It tells you which bets can be made right now.</p>
        </>
      ),
    },
    {
      picture: f.pictures.pass, caption: `${dollars(f.minimum)} on the pass line, before the come-out roll.`,
      text: (
        <>
          <p>The pass line is the long strip nearest the players. Put your chips on it while the puck is <Off />. You place this bet yourself.</p>
          <p>It is a bet that the shooter wins the round. Most of the table makes it, so the table usually wins and loses together.</p>
          <p>This table's minimum is {dollars(f.minimum)}. The bet pays even money: {dollars(f.minimum)} wins {dollars(f.minimum)}.</p>
        </>
      ),
    },
    {
      picture: f.pictures.pass, caption: 'The same bet, waiting for the come-out roll.',
      text: (
        <>
          <p>The come-out roll does one of three things to a pass line bet:</p>
          <table className="paytable outcome-table">
            <thead><tr><th>Total</th><th>What happens</th><th>Ways</th><th>Chance</th></tr></thead>
            <tbody>
              <tr><td>{list(c.win.totals)}</td><td>You win even money</td><td className="num">{c.win.ways} of 36</td><td className="num">{percent(c.win.chance, 1)}</td></tr>
              <tr><td>{list(c.lose.totals)}</td><td>You lose (“craps”)</td><td className="num">{c.lose.ways} of 36</td><td className="num">{percent(c.lose.chance, 1)}</td></tr>
              <tr><td>{list(c.point.totals)}</td><td>That number is the point</td><td className="num">{c.point.ways} of 36</td><td className="num">{percent(c.point.chance, 1)}</td></tr>
            </tbody>
          </table>
          <p>After a win or a loss the puck stays <Off /> and the next throw is another come-out roll. Two times in three, a point is set and the round goes on.</p>
        </>
      ),
    },
    {
      picture: f.pictures.point, caption: `The come-out roll was a ${EXAMPLE_POINT}. The puck is ON the ${EXAMPLE_POINT} and the pass line bet stays where it is.`,
      text: (
        <>
          <p>Say the come-out roll is a {EXAMPLE_POINT}. The dealer turns the puck <On /> and puts it on the {EXAMPLE_POINT}. Your bet stays on the pass line; you cannot take it back now.</p>
          <p>From here only two totals matter to your bet:</p>
          <ul className="plain">
            <li><strong>The point ({EXAMPLE_POINT})</strong> thrown again: you win even money.</li>
            <li><strong>A 7</strong>: you lose. This is “seven out”, and the dice pass to the next shooter.</li>
            <li><strong>Anything else</strong>: nothing happens to your bet. The shooter throws again.</li>
          </ul>
          <p>Either way the puck goes back to <Off /> and a new round begins. Notice that the 7 has changed sides: it won on the come-out roll and it loses now.</p>
        </>
      ),
    },
    {
      grid: true, caption: 'Each square is one way the two dice can land. All 36 are equally likely.',
      text: (
        <>
          <p>Two dice can land 36 ways. Six of them add up to 7, more than any other total. That one fact shapes the whole game.</p>
          <p>Once a point is set, the round is a race between the point and the 7, and the 7 always has more ways:</p>
          <table className="paytable outcome-table">
            <thead><tr><th>Point</th><th>Ways to throw it</th><th>Ways to throw a 7</th><th>Point comes first</th></tr></thead>
            <tbody>
              {chances.map((x) => (
                <tr key={x.points[0]}><td>{x.points[0]} or {x.points[1]}</td><td className="num">{x.ways}</td><td className="num">{x.sevenWays}</td><td className="num">{percent(x.win, 1)}</td></tr>
              ))}
            </tbody>
          </table>
          <p>
            Put the come-out roll and the points together and a pass line bet wins {percent(f.passWin, 1)} of the time. It pays even money, so it costs{' '}
            {percent(f.passEdge)} of what you bet on average. That is among the lowest costs in the casino, and it is still a cost.
          </p>
          <p>Earlier throws do not change later ones. A 7 is never “due”.</p>
        </>
      ),
    },
    {
      picture: f.pictures.odds, caption: `${dollars(f.minimum)} on the pass line with ${dollars(f.odds)} odds beside it, on a point of ${EXAMPLE_POINT}.`,
      text: (
        <>
          <p>Once a point is set you may add a second bet behind your pass line bet, called odds. Set the chips down just behind your line bet, on your side of it.</p>
          <p>Odds win and lose with the pass line bet, but they are paid at the true chance of the point beating the 7:</p>
          <table className="paytable outcome-table">
            <thead><tr><th>Point</th><th>Odds pay</th></tr></thead>
            <tbody>{chances.map((x) => <tr key={x.points[0]}><td>{x.points[0]} or {x.points[1]}</td><td className="num">{toOne(x.odds)}</td></tr>)}</tbody>
          </table>
          <p>
            Because the payout matches the chance, the odds bet itself costs nothing on average. It is the only such bet on the table, and it is not marked
            on the layout. Here: {dollars(f.odds)} odds on the {EXAMPLE_POINT} wins {dollars(f.oddsWin)} ({oddsTakenLabel(settings).toLowerCase()} odds, set on the strategy screen).
          </p>
          <p>Odds cost nothing on average but they are real money at risk: a 7 takes them along with the line bet. You may take odds down at any time; the line bet has to stay.</p>
        </>
      ),
    },
    {
      picture: f.pictures.rest, full: true, caption: 'The rest of the layout. None of it is needed to play.',
      text: (
        <>
          <p>You can play all night on the pass line with odds. The other areas, in brief:</p>
          <ul className="plain">
            <li><strong>Don't pass</strong> is the opposite bet: it wins when the shooter loses. Cost {edge('dontPass')}.</li>
            <li><strong>Come</strong> is a pass line bet started in the middle of a round: the next throw is its own come-out roll. Cost {edge('come')}.</li>
            <li><strong>The numbers</strong> (place bets) are bets that one number is thrown before a 7. The 6 and 8 cost {edge('place6')}; the others cost more.</li>
            <li><strong>The field</strong> is settled by the next throw alone. Cost {edge('field')}.</li>
            <li><strong>The centre bets</strong> pay the most and cost the most: any seven costs {edge('anySeven')}. The dealer places these for you.</li>
          </ul>
          <p>
            <a href="#/craps">Bets and odds</a> has every bet's payout and cost for your table. The <a href="#/craps-table">practice table</a> lets you
            play rounds with no money at stake; choose “Pass line with odds” there to follow what this walk-through covered.
          </p>
        </>
      ),
    },
    {
      picture: trialPicture, trial: true,
      caption: trial.point === null ? 'The puck is OFF: the next throw is a come-out roll.' : `The puck is ON the ${trial.point}: a ${trial.point} wins, a 7 loses.`,
      text: (
        <>
          <p>Now watch it happen. A {dollars(f.minimum)} pass line bet is put down for you at the start of every round. Throw the dice and read what each throw does to it.</p>
          <p>Nothing here is real money, and the dice are random. A run of wins or losses says nothing about the next throw.</p>
        </>
      ),
    },
  ];
  const s = steps[step];

  return (
    <Page title="How to play craps">
      <Section title={STEP_TITLES[step]}>
        <p className="primer-step">Step {step + 1} of {STEP_TITLES.length}</p>
        {s.text}
      </Section>

      <Section title={s.grid ? 'The 36 ways' : 'On the table'} felt>
        {s.grid ? <WaysGrid /> : s.picture && (
          <>
            <div className={`puck ${s.picture.table.point === null ? 'puck-off' : 'puck-on'}`}>
              {s.picture.table.point === null ? 'OFF · come-out roll' : `ON · point is ${s.picture.table.point}`}
            </div>
            {s.picture.dice && (
              <p className="dice" aria-label="The roll"><span>{s.picture.dice[0]}</span><span>{s.picture.dice[1]}</span><strong>{s.picture.dice[0] + s.picture.dice[1]}</strong></p>
            )}
            {s.trial && (
              <>
                <button type="button" className="btn" onClick={roll}>Roll the dice</button>
                <div className="scores primer-scores">
                  <div><strong>{trial.won}</strong><span>Rounds won</span></div>
                  <div><strong>{trial.lost}</strong><span>Rounds lost</span></div>
                  <div><strong>{trial.net < 0 ? '−' : trial.net > 0 ? '+' : ''}{dollars(Math.abs(trial.net))}</strong><span>Result</span></div>
                </div>
                {trial.throws.length === 0 ? <p className="small center">No throw yet.</p> : (
                  <ol className="primer-throws" aria-label="The throws so far, newest first" aria-live="polite">
                    {trial.throws.map((t, i) => <li key={t.n} className={`throw-${t.outcome}${i === 0 ? ' newest' : ''}`}>{t.text}</li>)}
                  </ol>
                )}
              </>
            )}
            <TableLayout table={s.picture.table} rules={rules} lit={s.picture.lit} height={s.full ? undefined : LINE_HEIGHT} label={s.caption} />
          </>
        )}
        <p className="small center layout-hint">{s.caption}</p>
        <div className="primer-nav">
          <button type="button" className="btn ghost" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
          {step < last
            ? <button type="button" className="btn" onClick={() => go(step + 1)}>Next: {STEP_TITLES[step + 1].toLowerCase()}</button>
            : <a className="btn" href="#/craps-table">Open the practice table</a>}
        </div>
        <ol className="primer-dots" aria-hidden="true">{STEP_TITLES.map((t, i) => <li key={t} className={i === step ? 'here' : ''} />)}</ol>
      </Section>
      <CrapsFooter />
    </Page>
  );
}
