import { useMemo, useState, type ReactNode } from 'react';
import { percent } from '../../craps/frac';
import { colourOf, findSpot, type Spot } from '../../roulette/bets';
import { narrateSpin, primerFigures, STEP_TITLES, toOne, trialPattern, type BetRow, type Picture, type SpinStory } from '../../roulette/primer';
import { spinPocket } from '../../roulette/practice';
import { loadBuilder, loadMachine, playWheel } from '../../roulette/storage';
import { cash as dollars } from '../../roulette/format';
import { Page, Section } from '../common';
import { RouletteFooter } from './RouletteHelp';
import { RouletteLayout } from './RouletteLayout';

const words = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}` : items[0]);

interface Trial { net: number; won: number; lost: number; spins: (SpinStory & { n: number })[] }
const freshTrial = (): Trial => ({ net: 0, won: 0, lost: 0, spins: [] });
const SHOWN = 6;

/** A walk-through of roulette on a machine for someone who has never played. */
export function RoulettePrimerScreen() {
  const w = useMemo(() => { const b = loadBuilder(); return playWheel(b.wheelId, b.highPays); }, []);
  // The example bets are in the chips of the machine in use: its smallest on a number, the next on an outside bet.
  const chips = useMemo(() => loadMachine().chipsCents, []);
  const f = useMemo(() => primerFigures(w, chips[0], chips[1]), [w, chips]);
  const [step, setStep] = useState(0);
  const [trial, setTrial] = useState<Trial>(freshTrial);
  /** One spin of the try-it step. Both bets stay up from spin to spin. */
  const spin = () => {
    const story = narrateSpin(w, spinPocket(w, Math.random), f.inside, f.outside);
    setTrial({
      net: trial.net + story.net, won: trial.won + (story.net > 0 ? 1 : 0), lost: trial.lost + (story.net < 0 ? 1 : 0),
      spins: [{ ...story, n: (trial.spins[0]?.n ?? 0) + 1 }, ...trial.spins].slice(0, SHOWN),
    });
  };
  const latest = trial.spins[0];
  const go = (to: number) => { setStep(to); window.scrollTo(0, 0); };
  const row = (id: string) => f.rows.find((r) => r.id === id) as BetRow;
  const straight = row('straight:17'), red = row('red'), dozen = row('dozen:2');
  const between = ['split:2-3', 'street:7-8-9', 'corner:13-14-16-17', 'sixLine:25-26-27-28-29-30'].map(row);
  const high = findSpot(w, 'high') as Spot;
  const greens = words(w.greens);
  const last = STEP_TITLES.length - 1;
  const of = (r: BetRow) => `${r.covers} of ${f.pockets}`;

  const steps: { text: ReactNode; picture?: Picture; caption: string; strip?: boolean; trial?: boolean }[] = [
    {
      picture: f.pictures.empty, caption: 'The layout, turned to fit a phone: numbers down the middle, the other bets around them.',
      text: (
        <>
          <p>A ball is spun around a wheel and drops into one of {f.pockets} numbered pockets. You bet on where it will land. Every bet on the layout is settled by that one result.</p>
          <p>On a machine: choose a chip size, tap the layout to put chips down, and press spin. Winnings go to your credit meter. You may make as many bets as you like on one spin, or just one.</p>
          <p>Nothing you do changes where the ball lands, and no bet is a better guess than another. The bets differ in how often they win and how much they pay.</p>
        </>
      ),
    },
    {
      strip: true, caption: `All ${f.pockets} pockets. Each is equally likely on every spin.`,
      text: (
        <>
          <p>The pockets are numbered 1 to 36, plus {greens}. Of the 36 numbers, {f.colours.red} are red and {f.colours.black} are black. The {w.greens.length === 1 ? 'pocket' : 'pockets'} marked {greens} {w.greens.length === 1 ? 'is' : 'are'} green.</p>
          <p>The colours do not follow odd and even: they are fixed by tradition and printed on the layout, so you never need to remember them.</p>
          <p>This is a {w.label.toLowerCase()} wheel, as set in the <a href="#/roulette">bet builder</a>. Count the green pockets on your machine before you play: the number of them decides what the game costs.</p>
        </>
      ),
    },
    {
      picture: f.pictures.straight, caption: `${dollars(f.inside)} straight up on 17.`,
      text: (
        <>
          <p>The simplest bet is on one number, called a straight-up bet. Tap the number to put a chip on it.</p>
          <p>It wins when the ball lands on that number: {of(straight)} pockets, {percent(straight.win, 1)} of spins. It pays {straight.pays} to 1, so {dollars(f.inside)} wins {dollars(f.inside * straight.pays)} and you keep the {dollars(f.inside)} you bet.</p>
          <p>The green pockets are numbers like any other and can be bet the same way.</p>
        </>
      ),
    },
    {
      picture: f.pictures.evenMoney, caption: `${dollars(f.outside)} on red. The lit numbers are the ones it wins on.`,
      text: (
        <>
          <p>Down the side of the layout are six boxes that each cover 18 numbers: red, black, odd, even, 1–18 and 19–36. They are called even-money bets because they pay {red.pays} to 1: {dollars(f.outside)} wins {dollars(f.outside * red.pays)}.</p>
          <p>Each wins on {of(red)} pockets, {percent(red.win, 1)} of spins. That is a little less than half, because none of them wins on green.</p>
          <p>These are the bets that win most often and pay least. Red and black are opposites, but betting both is not a safe pair: both lose on green.</p>
        </>
      ),
    },
    {
      picture: f.pictures.dozens, caption: `${dollars(f.outside)} on the 2nd dozen (13–24) and ${dollars(f.outside)} on the third column.`,
      text: (
        <>
          <p>A dozen covers twelve numbers in a row: 1–12, 13–24 or 25–36. A column covers the twelve numbers in one line down the layout; its box is at the foot of that line and is marked “2 to 1”.</p>
          <p>Both win on {of(dozen)} pockets, {percent(dozen.win, 1)} of spins, and pay {dozen.pays} to 1: {dollars(f.outside)} wins {dollars(f.outside * dozen.pays)}.</p>
          <p>“2 to 1” is printed only on the column boxes. It is not the payout of the boxes beside it.</p>
        </>
      ),
    },
    {
      picture: f.pictures.between, caption: 'A split on 2 and 3, a street on 7–9, a corner on 13, 14, 16 and 17, and a six line on 25–30.',
      text: (
        <>
          <p>A chip placed on a line between numbers covers all the numbers it touches. The more numbers, the more often it wins and the less it pays.</p>
          <table className="paytable outcome-table">
            <thead><tr><th>Bet</th><th>Numbers</th><th>Pays</th><th>Wins</th></tr></thead>
            <tbody>
              {between.map((r) => (
                <tr key={r.id}><td><strong>{r.name}</strong><small>{r.how}</small></td><td className="num">{r.covers}</td><td className="num">{r.pays} to 1</td><td className="num">{percent(r.win, 1)}</td></tr>
              ))}
            </tbody>
          </table>
          <p>In the <a href="#/roulette">bet builder</a> these are placed by tapping dots on the lines. On a machine you tap the line itself.</p>
        </>
      ),
    },
    {
      picture: f.pictures.greens, caption: `The green ${w.greens.length === 1 ? 'pocket is' : 'pockets are'} where the cost of the game comes from.`,
      text: (
        <>
          <p>Every payout is set as if the wheel had 36 pockets. It has {f.pockets}. The difference is what the game costs you.</p>
          <table className="paytable outcome-table">
            <thead><tr><th>Bet</th><th>Numbers</th><th>Pays</th><th>Fair would be</th></tr></thead>
            <tbody>
              {f.rows.filter((r) => r.id !== 'column:3').map((r) => (
                <tr key={r.id}><td>{r.id === 'dozen:2' ? 'Dozen or column' : r.id === 'red' ? 'Even-money bets' : r.name}</td><td className="num">{r.covers}</td><td className="num">{r.pays} to 1</td><td className="num">{toOne(r.fair)}</td></tr>
              ))}
            </tbody>
          </table>
          <p>
            The shortfall works out the same on every one of these bets: {percent(f.edge)} of whatever you bet, on average.
            {f.worse ? ` One bet is worse: ${f.worse.name} costs ${percent(f.worse.edge)}.` : ''}
          </p>
          <p>So no choice of bets, and no way of combining them, lowers the cost. Spreading chips around changes how often you win and how much, not what you pay over time. The wheel has no memory: a number is never “due”.</p>
        </>
      ),
    },
    {
      picture: f.pictures.high, caption: `${dollars(f.outside)} on 19–36.`,
      text: (
        <>
          <p>A payout is written “to 1” or “for 1”, and they are not the same.</p>
          <ul className="plain">
            <li><strong>{high.pays} to 1</strong> means you win {high.pays} for each 1 you bet and keep your bet. {dollars(f.outside)} on 19–36 wins {dollars(f.outside * high.pays)}, so {dollars(f.outside * (high.pays + 1))} comes back.</li>
            <li><strong>{high.pays + 1} for 1</strong> describes the same result by counting your own bet as part of what comes back.</li>
          </ul>
          <p>A machine that shows “pays {dollars(f.outside * (high.pays + 1))}” on a {dollars(f.outside)} bet is showing what comes back. The win is {dollars(f.outside * high.pays)}.</p>
          <p>
            From here: the <a href="#/roulette-drills">payout drills</a> practise exactly this, the <a href="#/roulette">bet builder</a> shows what any set of bets
            does on every number, and the <a href="#/roulette-table">practice table</a> spins with no money at stake.
          </p>
        </>
      ),
    },
    {
      trial: true,
      picture: { pattern: trialPattern(f.inside, f.outside), lit: latest ? latest.lit : ['red', 'straight:17'] },
      caption: latest ? `The ball landed on ${latest.pocket}. Both bets stay up for the next spin.` : `${dollars(f.outside)} on red and ${dollars(f.inside)} on 17, ready to spin.`,
      text: (
        <>
          <p>Now watch it happen. Two bets are down for you: {dollars(f.outside)} on red and {dollars(f.inside)} straight up on 17. Spin and read what each result does to them.</p>
          <p>Nothing here is real money, and the wheel is random. A run of reds, or a long wait for 17, says nothing about the next spin.</p>
        </>
      ),
    },
  ];
  const s = steps[step];

  return (
    <Page title="How to play roulette">
      <Section title={STEP_TITLES[step]}>
        <p className="primer-step">Step {step + 1} of {STEP_TITLES.length}</p>
        {s.text}
      </Section>

      <Section title={s.strip ? `The ${f.pockets} pockets` : 'On the layout'} felt>
        {s.strip ? (
          <div className="pocket-strip" role="img" aria-label={`${f.colours.red} red pockets, ${f.colours.black} black and ${f.colours.green} green`}>
            {w.pockets.map((p) => <span key={p} data-pocket={p} className={`pocket small pocket-${colourOf(p)}`}>{p}</span>)}
          </div>
        ) : s.picture && (
          <>
            {s.trial && (
              <>
                {latest && <p className="spin-result"><span className={`pocket pocket-${latest.colour}`} aria-label={`The ball landed on ${latest.pocket}`}>{latest.pocket}</span></p>}
                <button type="button" className="btn" onClick={spin}>Spin the wheel</button>
                <div className="scores primer-scores">
                  <div><strong>{trial.won}</strong><span>Spins ahead</span></div>
                  <div><strong>{trial.lost}</strong><span>Spins behind</span></div>
                  <div><strong>{trial.net < 0 ? '−' : trial.net > 0 ? '+' : ''}{dollars(Math.abs(trial.net))}</strong><span>Result</span></div>
                </div>
                {trial.spins.length === 0 ? <p className="small center">No spin yet.</p> : (
                  <ol className="primer-throws" aria-label="The spins so far, newest first" aria-live="polite">
                    {trial.spins.map((t, i) => <li key={t.n} className={`throw-${t.net > 0 ? 'win' : 'lose'}${i === 0 ? ' newest' : ''}`}>{t.text}</li>)}
                  </ol>
                )}
              </>
            )}
            <RouletteLayout wheel={w} pattern={s.picture.pattern} lit={s.picture.lit} caption={s.caption} />
          </>
        )}
        <p className="small center layout-hint">{s.caption}</p>
        <div className="primer-nav">
          <button type="button" className="btn ghost" disabled={step === 0} onClick={() => go(step - 1)}>Back</button>
          {step < last
            ? <button type="button" className="btn" onClick={() => go(step + 1)}>Next: {STEP_TITLES[step + 1].toLowerCase()}</button>
            : <a className="btn" href="#/roulette-table">Open the practice table</a>}
        </div>
        <ol className="primer-dots" aria-hidden="true">{STEP_TITLES.map((t, i) => <li key={t} className={i === step ? 'here' : ''} />)}</ol>
      </Section>
      <RouletteFooter />
    </Page>
  );
}
