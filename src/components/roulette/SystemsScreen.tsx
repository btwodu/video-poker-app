import { useMemo, useState } from 'react';
import { percent } from '../../craps/frac';
import { findSpot, spotMath, spotRisk, type Spot } from '../../roulette/bets';
import { compareProgressions, findProgression, fits, losingRun, type SessionPlan } from '../../roulette/progressions';
import { loadBuilder, loadMachine, loadSystems, lockCents, maxCredits, playWheel, ROULETTE, saveSystems, stopCents, withCap, type Machine, type SystemsState } from '../../roulette/storage';
import { sizing, stepUpPlan } from '../../roulette/boundaries';
import { cash, chipLabel } from '../../roulette/format';
import { MachineSwitch } from './MachineSwitch';
import { Chips, Page, Section } from '../common';
import { MoneyInput } from '../planner/MoneyInput';
import { RouletteFooter } from './RouletteHelp';

const approx = (p: number) => (p > 0 && p < 0.005 ? '< 1%' : `≈ ${Math.round(p * 100)}%`);
const tiny = (p: number) => (p < 0.001 ? '< 0.1%' : `${(p * 100).toFixed(1)}%`);

/** Betting progressions on one bet, side by side: what each does to a session, and what it costs. */
export function SystemsScreen() {
  const [machine, setMachine] = useState<Machine>(loadMachine);
  const [st, setSt] = useState<SystemsState>(() => loadSystems());
  // Bumped when the bankroll is set from a button, so the typed field shows the new figure.
  const [bankKey, setBankKey] = useState(0);
  const update = (change: Partial<SystemsState>) => { const next = withCap({ ...st, ...change }, machine); setSt(next); saveSystems(next, machine); };
  const { progressions: cfg } = ROULETTE;
  // With a base bet under a dollar, whole dollars hide the figures, so amounts keep their cents.
  const fine = st.baseCents % 100 !== 0;
  const dollars = (cents: number) => (fine ? cash(cents) : `$${Math.round(cents / 100).toLocaleString('en-US')}`);
  const whole = (cents: number) => `${cents < 0 ? '−' : cents > 0 ? '+' : ''}${dollars(Math.abs(cents))}`;
  const w = useMemo(() => { const b = loadBuilder(); return playWheel(b.wheelId, b.highPays); }, []);
  const spot = (findSpot(w, st.betId) ?? findSpot(w, cfg.defaultBet)) as Spot;
  const math = spotMath(spot, w);
  // Two dozens or two columns together: the base bet and the maximum are for each box.
  const boxes = spotRisk(spot), paired = boxes > 1;
  // The step-up system, and how far ahead a run must start to use it: one failed run of it.
  const stepUp = useMemo(() => stepUpPlan(st.stepUpId, spot, st.chaseLimit, st.baseCents, st.targetUnits), [st.stepUpId, spot, st.chaseLimit, st.baseCents, st.targetUnits]);
  const lock = lockCents(st);
  const plan: SessionPlan = useMemo(
    () => ({
      base: st.baseCents, maxBet: st.maxBetCents, bankroll: st.bankrollCents, spins: st.spins, lossLimit: stopCents(st), winGoal: st.winGoal,
      targetUnits: st.targetUnits, chaseLimit: st.chaseLimit, hardStop: true, lockStep: lock, stepUp: stepUp ?? undefined,
    }),
    [st.baseCents, st.maxBetCents, st.bankrollCents, st.spins, st.lossLimit, st.winGoal, st.targetUnits, st.stopPercent, st.chaseLimit, lock, stepUp],
  );
  const results = useMemo(() => compareProgressions(spot, w, plan), [spot, w, plan]);
  const flat = results.find((r) => r.id === 'flat');

  return (
    <Page title="Betting systems" back="#/">
      <Section title="What this compares">
        <p>
          Flat betting and six standard ways of changing one bet from spin to spin. None of them changes the house edge. Raising bets puts more money through the
          wheel, so it costs more; what you get for it is a different mix of small wins and large losses.
        </p>
      </Section>

      <Section title="The bet and the session">
        <MachineSwitch value={machine} onChange={(m) => { setMachine(m); setSt(loadSystems(m)); }} />
        <p className="muted small">Each machine keeps its own settings below.</p>
        <label className="plan-select">
          <span>Bet</span>
          <select aria-label="Bet" value={spot.id} onChange={(e) => update({ betId: e.target.value })}>
            {cfg.betChoices.map((id) => findSpot(w, id)).filter((s): s is Spot => !!s).map((s) => <option key={s.id} value={s.id}>{s.label} · {spotRisk(s) > 1 ? `wins ${s.pays} for ${spotRisk(s)} staked` : `pays ${s.pays} to 1`}</option>)}
          </select>
        </label>
        <p className="muted small">
          {w.label} wheel (set in the <a href="#/roulette">bet builder</a>). This bet wins {percent(math.win, 1)} of spins; house edge {percent(math.edge)}.
        </p>
        {paired && (
          <p className="notice">
            The same amount goes on each box. At most one box can win: it pays {spot.pays + 1} to 1 and the other box loses, so a win brings in one
            base bet and a loss costs two. A base bet of {dollars(st.baseCents)} is {dollars(st.baseCents * boxes)} a spin.
          </p>
        )}
        <p className="field-label">{paired ? 'Base bet on each box' : 'Base bet'}</p>
        <Chips label="Base bet" options={machine.chipsCents} value={st.baseCents} onChange={(v) => update({ baseCents: v })} format={chipLabel} />
        <p className="field-label">Target per run</p>
        <Chips label="Target per run" options={cfg.targetChoices} value={st.targetUnits} onChange={(v) => update({ targetUnits: v })} format={(v) => dollars(v * st.baseCents)} />
        <p className="muted small">Used only by the “Target per run” system below: what one win should leave you ahead after a run of losses.</p>
        <p className="field-label">{paired ? 'Largest bet the machine takes on one box' : 'Largest bet the machine takes'}</p>
        {machine.maxChips ? (
          <p className="small" role="status" aria-label="Maximum bet">
            <strong>{cash(st.maxBetCents)}</strong>: {maxCredits(machine)} credits at {chipLabel(st.baseCents)}. This machine takes at most {machine.maxChips} chips
            on a bet and a chip is worth up to {machine.maxChipCredits ?? 1} credits, so the maximum follows the base bet. It is far too high to stop
            a chase: only your own chase limit does that.
          </p>
        ) : <MoneyInput key={`max-${machine.id}`} label="Maximum bet" initial={st.maxBetCents} onChange={(c) => update({ maxBetCents: c ?? 0 })} />}
        <p className="field-label">Bankroll for the session</p>
        <Chips label="Starting bankroll" options={cfg.bankrollChoicesCents} value={cfg.bankrollChoicesCents.includes(st.bankrollCents) ? st.bankrollCents : null} onChange={(v) => { update({ bankrollCents: v }); setBankKey(bankKey + 1); }} format={cash} />
        <MoneyInput key={`bank-${machine.id}-${bankKey}`} label="Systems bankroll" initial={st.bankrollCents} onChange={(c) => update({ bankrollCents: c ?? 0 })} />
        <p className="field-label">Stop for the session when down</p>
        <Chips label="Stop when down" options={cfg.stopChoices} value={st.stopPercent} onChange={(v) => update({ stopPercent: v })} format={(v) => (v === 0 ? 'Off' : `${v}% · ${cash((st.bankrollCents * v) / 100)}`)} />
        <p className="field-label">Chase limit</p>
        <Chips label="Chase limit" options={cfg.chaseChoices} value={st.chaseLimit} onChange={(v) => update({ chaseLimit: v })} format={(v) => (v === 0 ? 'No limit' : `${v} bets`)} />
        <p className="muted small">
          {st.stopPercent > 0
            ? `A hard stop: no bet is made that could take the session more than ${cash(stopCents(st))} down. At the stop, move on or leave.`
            : 'No stop set from the bankroll. A typed loss limit below is used if there is one.'}{' '}
          {st.chaseLimit > 0
            ? `After ${st.chaseLimit} losing bets in a row a system gives the run up and goes back to the base bet.`
            : 'With no chase limit a system raises until the maximum bet or the money stops it.'}
        </p>
        <p className="field-label">Raise the stop as the session wins</p>
        <Chips label="Rising stop" options={cfg.lockChoices} value={st.lockPercent} onChange={(v) => update({ lockPercent: v })} format={(v) => (v === 0 ? 'Off' : `Every ${cash((st.bankrollCents * v) / 100)}`)} />
        <p className="muted small">
          {st.stopPercent === 0 ? 'The rising stop needs a stop to rise from: set one above.'
            : lock > 0 ? `Each time the session's best result reaches another ${cash(lock)} ahead, the stop moves up to ${cash(lock)} behind that mark: break-even at ${cash(lock)} ahead, ${cash(lock)} ahead at ${cash(2 * lock)}, and so on. It never moves back down.`
              : 'The stop stays where it is however far ahead the session gets.'}
        </p>
        <p className="field-label">When ahead, step up to</p>
        <Chips label="Step up to" options={cfg.stepUpChoices} value={st.stepUpId} onChange={(v) => update({ stepUpId: v })} format={(v) => (v === '' ? 'Off' : findProgression(v).name)} />
        <p className="muted small">
          {st.stepUpId === '' ? 'Every run uses the system on its card.'
            : stepUp ? `A run that starts at least ${cash(stepUp.ahead)} ahead, what one failed run of ${findProgression(stepUp.id).name} costs, is played with ${findProgression(stepUp.id).name}. Below that mark every run uses the system on its card. The step-up risks only the session's winnings, but it still costs more per run.`
              : 'The step-up needs a chase limit, so that a failed run of it has a known cost, and a bet it can be played on.'}
        </p>
        <p className="field-label">Spins</p>
        <Chips label="Spins" options={cfg.spinChoices} value={st.spins} onChange={(v) => update({ spins: v })} />
        {st.stopPercent === 0 && (
          <>
            <p className="field-label">Stop when this far behind (optional)</p>
            <MoneyInput key={`loss-${machine.id}`} label="Systems loss limit" initial={st.lossLimit || undefined} onChange={(c) => update({ lossLimit: c ?? 0 })} />
          </>
        )}
        <p className="field-label">Stop when this far ahead (optional)</p>
        <MoneyInput key={`goal-${machine.id}`} label="Systems win goal" initial={st.winGoal || undefined} onChange={(c) => update({ winGoal: c ?? 0 })} />
        <p className="muted small">The maximum bet is on the machine's help screen or the table's sign. It decides how far a losing run can be chased.</p>
      </Section>

      {results.length === 0 ? (
        <Section title="Results"><p className="notice">The bankroll and the maximum bet must each cover at least one base bet{paired ? ', and the bankroll one on each box' : ''}.</p></Section>
      ) : results.map((r) => {
        const p = findProgression(r.id);
        const run = losingRun(r.id, spot, w, st.baseCents, st.maxBetCents, st.chaseLimit || cfg.ladderSteps, st.targetUnits);
        const size = p.raises === 'after a loss' ? sizing(r.id, spot, { bankroll: st.bankrollCents, stopPercent: st.stopPercent, chase: st.chaseLimit, base: st.baseCents, chips: machine.chipsCents, target: st.targetUnits }) : null;
        const times = flat && flat.cost > 0 ? r.cost / flat.cost : 1;
        return (
          <Section key={r.id} title={p.name}>
            <div data-system={r.id}>
              <p className="small">{p.summary}{r.id === 'target' ? ` Target: ${dollars(st.targetUnits * st.baseCents)}.` : ''}</p>
              <div className="craps-figures four">
                <div><strong>{approx(r.aheadChance)}</strong><span>Finish ahead</span></div>
                <div><strong>{whole(r.median)}</strong><span>Middle result</span></div>
                <div className={r.p10 <= -st.bankrollCents * cfg.heavyLossShare ? 'figure-warn' : ''}><strong>{whole(r.p10)}</strong><span>1 in 10 worse than</span></div>
                <div><strong>{dollars(r.cost)}</strong><span>Average cost</span></div>
              </div>
              <ul className="plain small">
                <li>1 session in 10 ends better than {whole(r.p90)}; the worst simulated was {whole(r.worst)}</li>
                <li>
                  Money bet: {dollars(r.wagered)} on average
                  {r.id !== 'flat' && times >= 1.05 ? `, so it costs ${times.toFixed(1)} times what flat betting does` : ''}
                </li>
                {r.id !== 'flat' && <li>{paired ? 'Most staked on one spin, both boxes together, in a typical session' : 'Largest bet in a typical session'}: {dollars(r.typicalBiggest)}; the largest simulated: {dollars(r.biggest)}</li>}
                {r.brokeChance > 0 && <li>A run had to be abandoned (next bet over the maximum or the money left): {approx(r.brokeChance)} of sessions</li>}
                {r.ranOutChance > 0 && <li>Could not cover even the base bet before the end: {approx(r.ranOutChance)} of sessions</li>}
                {st.winGoal > 0 && <li>Reached the win goal: {approx(r.goalChance)} of sessions</li>}
                {plan.lossLimit > 0 && <li>Ended at the stop ({cash(plan.lossLimit)} down): {approx(r.stopChance)} of sessions</li>}
                {lock > 0 && <li>Ended at a raised stop, at break-even or ahead: {approx(r.lockedChance)} of sessions</li>}
                {stepUp && r.id !== stepUp.id && <li>Stepped up to {findProgression(stepUp.id).name} at least once: {approx(r.steppedChance)} of sessions</li>}
              </ul>
              {size && (
                <p className={size.fits ? 'small' : 'notice'} data-sizing={r.id}>
                  A run of {st.chaseLimit} losses costs {size.runUnits} base bets ({cash(size.runUnits * st.baseCents)}). The {cash(size.budget)} stop
                  absorbs {size.absorbs} of them at this base bet.{' '}
                  {size.chip === null
                    ? `Even this machine's smallest chip is too big to keep ${cfg.cushionRuns} failed runs inside the stop.`
                    : size.fits
                      ? `Largest chip that keeps ${cfg.cushionRuns} inside the stop: ${chipLabel(size.chip)}.`
                      : `That is too few: the largest chip that keeps ${cfg.cushionRuns} inside the stop is ${chipLabel(size.chip)}.`}
                </p>
              )}
              {p.raises === 'after a loss' && (
                <details className="run-details">
                  <summary>What a losing run does</summary>
                  <table className="paytable outcome-table">
                    <thead><tr><th>Losses in a row</th><th>{paired ? 'Next bet, both boxes' : 'Next bet'}</th><th>Down if it loses</th><th>Chance</th></tr></thead>
                    <tbody>
                      {run.map((x) => (
                        <tr key={x.losses} className={x.overMax ? 'over-max' : ''}>
                          <td className="num">{x.losses}</td>
                          <td className="num">{dollars(x.bet)}{x.overMax ? ' · over the maximum' : ''}</td>
                          <td className="num">{x.overMax ? '–' : dollars(x.lostIfLoses)}</td>
                          <td className="num">{x.overMax ? '–' : tiny(x.chance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {st.chaseLimit > 0 && <p className="small">The chase limit ends the run here: after {st.chaseLimit} losses the next bet is the base bet again.</p>}
                  <p className="muted small">
                    Chance is exact: the chance of losing that bet and every one before it, counted from any fresh base bet. Over a session there
                    are many fresh starts, so a long run is much more likely to turn up than one row suggests.
                  </p>
                </details>
              )}
            </div>
          </Section>
        );
      })}

      {results.length > 0 && !fits('paroli', spot) && (
        <Section title="Paroli">
          <div data-system="paroli">
            <p className="small">
              Not offered on this bet. Paroli leaves the winnings on the bet, and here a win is half of what was staked: split over the two boxes
              that is less than one base bet more on each, so the bet would never grow.
            </p>
          </div>
        </Section>
      )}

      {results.length > 0 && (
        <Section title="Reading these">
          <ul className="plain small">
            <li><strong>Average cost</strong> is the house edge ({percent(math.edge)}) on the average money bet. It is the only figure a progression cannot improve.</li>
            <li><strong>Finish ahead</strong> rising while <strong>1 in 10 worse than</strong> falls is the whole trade: more winning sessions, paid for by worse losing ones.</li>
            <li>Everything except the house edge and the losing-run chances comes from {cfg.sessions.toLocaleString('en-US')} simulated sessions and is an estimate.</li>
            <li>A losing run does not make a win more likely. Each spin has the same chance as the last.</li>
          </ul>
        </Section>
      )}
      <RouletteFooter />
    </Page>
  );
}
