import { useMemo, useState } from 'react';
import { type BetId } from '../../craps/bets';
import { percent } from '../../craps/frac';
import { CRAPS, loadCrapsSettings, loadCrapsSystems, oddsTakenLabel, playRulesFrom, saveCrapsSettings, saveCrapsSystems, type CrapsSettings, type CrapsSystemsState } from '../../craps/storage';
import { compareSystems, decisionsIn, findProgression, losingRun, offered, oddsReference, proposition, SYSTEM_BETS, type SystemPlan } from '../../craps/systems';
import { money } from '../../planner/math';
import { Chips, Page, Section } from '../common';
import { MoneyInput } from '../planner/MoneyInput';
import { CrapsFooter } from './CrapsHelp';

const approx = (p: number) => (p > 0 && p < 0.005 ? '< 1%' : `≈ ${Math.round(p * 100)}%`);
const whole = (cents: number) => `${cents < 0 ? '−' : cents > 0 ? '+' : ''}$${Math.round(Math.abs(cents) / 100).toLocaleString('en-US')}`;
const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`;
const tiny = (p: number) => (p < 0.001 ? '< 0.1%' : `${(p * 100).toFixed(1)}%`);

/** Betting systems on one craps bet, side by side, with a flat pass line and odds for comparison. */
export function CrapsSystemsScreen() {
  const [settings, setSettings] = useState<CrapsSettings>(loadCrapsSettings);
  const [st, setSt] = useState<CrapsSystemsState>(loadCrapsSystems);
  const update = (change: Partial<CrapsSystemsState>) => { const next = { ...st, ...change }; setSt(next); saveCrapsSystems(next); };
  const updateSettings = (change: Partial<CrapsSettings>) => { const next = { ...settings, ...change }; setSettings(next); saveCrapsSettings(next); };
  const { systems: cfg, session } = CRAPS;

  const rules = useMemo(() => playRulesFrom(settings), [settings]);
  const prop = useMemo(() => proposition(st.betId, rules), [st.betId, rules]);
  const rolls = settings.hours * settings.rollsPerHour;
  const plan: SystemPlan = useMemo(
    () => ({ maxBet: st.maxBetCents, bankroll: settings.bankrollCents, rolls, lossLimit: st.lossLimit, winGoal: st.winGoal, targetUnits: st.targetUnits, startUnits: st.startUnits }),
    [st.maxBetCents, settings.bankrollCents, rolls, st.lossLimit, st.winGoal, st.targetUnits, st.startUnits],
  );
  const results = useMemo(() => compareSystems(prop, plan), [prop, plan]);
  const reference = useMemo(() => (results.length ? oddsReference(rules, plan) : null), [results.length, rules, plan]);
  const flat = results.find((r) => r.id === 'flat');
  const decisions = decisionsIn(prop, rolls);
  const takesOdds = Object.values(rules.oddsMultiples).some((m) => m > 0);
  const heavy = (p10: number) => (p10 <= -settings.bankrollCents * cfg.heavyLossShare ? 'figure-warn' : '');

  return (
    <Page title="Betting systems">
      <Section title="What this compares">
        <p>
          Flat betting and six standard ways of changing one bet after it wins or loses. None of them changes the house edge. Raising bets puts
          more money on the table, so it costs more; what you get for it is a different mix of small wins and large losses.
        </p>
        <p className="muted small">The last card is a flat pass line bet with odds: the one way at a craps table to get bigger swings without paying more.</p>
      </Section>

      <Section title="The bet and the session">
        <label className="plan-select">
          <span>Bet</span>
          <select aria-label="Bet" value={st.betId} onChange={(e) => update({ betId: e.target.value as BetId })}>
            {SYSTEM_BETS.map((id) => { const p = proposition(id, rules); return <option key={id} value={id}>{p.name} · pays {p.math.pays}</option>; })}
          </select>
        </label>
        <p className="muted small">
          House edge {percent(prop.math.edge)}. A settled bet loses {(prop.loseWhenDecided * 100).toFixed(1)}% of the time and takes {prop.rollsPerDecision.toFixed(1)}{' '}
          {prop.rollsPerDecision === 1 ? 'roll' : 'rolls'} on average. Base bet {money(prop.base)}, from your {money(settings.minimumCents)} table minimum
          (set on the <a href="#/craps">bets screen</a>){prop.base !== settings.minimumCents ? '; the 6 and 8 are bet in $6 steps so they are paid in full' : ''}.
        </p>
        <p className="field-label">Target per run</p>
        <Chips label="Target per run" options={cfg.targetChoices} value={st.targetUnits} onChange={(v) => update({ targetUnits: v })} format={(v) => dollars(v * prop.base)} />
        <p className="muted small">Used only by the “Target per run” system below.</p>
        {offered('regression', prop.id) && (
          <>
            <p className="field-label">Regression starts at</p>
            <Chips label="Regression starts at" options={cfg.startChoices} value={st.startUnits} onChange={(v) => update({ startUnits: v })} format={(v) => dollars(v * prop.base)} />
            <p className="muted small">Used only by the “Regression” system below. It is offered on the place bets, which stay up and can be made smaller.</p>
          </>
        )}
        <p className="field-label">Largest bet the table takes</p>
        <MoneyInput label="Maximum bet" initial={st.maxBetCents} onChange={(c) => update({ maxBetCents: c ?? 0 })} />
        <p className="field-label">Bankroll for the session</p>
        <MoneyInput label="Systems bankroll" initial={settings.bankrollCents} onChange={(c) => updateSettings({ bankrollCents: c ?? 0 })} />
        <p className="field-label">Hours</p>
        <Chips label="Hours" options={session.hoursChoices} value={settings.hours} onChange={(v) => updateSettings({ hours: v })} format={(v) => `${v} h`} />
        <p className="field-label">Rolls per hour</p>
        <Chips label="Rolls per hour" options={session.rollsPerHourChoices} value={settings.rollsPerHour} onChange={(v) => updateSettings({ rollsPerHour: v })} />
        <p className="field-label">Stop when this far behind (optional)</p>
        <MoneyInput label="Systems loss limit" initial={st.lossLimit || undefined} onChange={(c) => update({ lossLimit: c ?? 0 })} />
        <p className="field-label">Stop when this far ahead (optional)</p>
        <MoneyInput label="Systems win goal" initial={st.winGoal || undefined} onChange={(c) => update({ winGoal: c ?? 0 })} />
        <p className="muted small">
          {rolls} rolls is about {decisions} decisions of this bet. A system moves once per decision, not once per roll. The bankroll, hours and pace
          are shared with the strategy screen.
        </p>
      </Section>

      {results.length === 0 ? (
        <Section title="Results"><p className="notice">The bankroll and the maximum bet must each cover at least one base bet.</p></Section>
      ) : results.map((r) => {
        const p = findProgression(r.id);
        const run = losingRun(r.id, prop, st.maxBetCents, st.targetUnits);
        const times = flat && flat.cost > 0 ? r.cost / flat.cost : 1;
        return (
          <Section key={r.id} title={p.name}>
            <div data-system={r.id}>
              <p className="small">{p.summary}{r.id === 'target' ? ` Target: ${dollars(st.targetUnits * prop.base)}.` : ''}{r.id === 'regression' ? ` Here: ${dollars(st.startUnits * prop.base)}, then ${dollars(prop.base)} after the first hit, until a seven takes it down.` : ''}</p>
              <div className="craps-figures four">
                <div><strong>{approx(r.aheadChance)}</strong><span>Finish ahead</span></div>
                <div><strong>{whole(r.median)}</strong><span>Middle result</span></div>
                <div className={heavy(r.p10)}><strong>{whole(r.p10)}</strong><span>1 in 10 worse than</span></div>
                <div><strong>{dollars(r.cost)}</strong><span>Average cost</span></div>
              </div>
              <ul className="plain small">
                <li>1 session in 10 ends better than {whole(r.p90)}; the worst simulated was {whole(r.worst)}</li>
                <li>
                  Money bet: {dollars(r.wagered)} on average
                  {r.id !== 'flat' && times >= 1.05 ? `, so it costs ${times.toFixed(1)} times what flat betting does` : ''}
                </li>
                {r.id !== 'flat' && <li>Largest bet in a typical session: {dollars(r.typicalBiggest)}; the largest simulated: {dollars(r.biggest)}</li>}
                {r.brokeChance > 0 && <li>A run had to be abandoned (next bet over the maximum or the money left): {approx(r.brokeChance)} of sessions</li>}
                {r.ranOutChance > 0 && <li>Could not cover even the base bet before the end: {approx(r.ranOutChance)} of sessions</li>}
                {st.winGoal > 0 && <li>Reached the win goal: {approx(r.goalChance)} of sessions</li>}
              </ul>
              {p.raises === 'after a loss' && (
                <details className="run-details">
                  <summary>What a losing run does</summary>
                  <table className="paytable outcome-table">
                    <thead><tr><th>Losses in a row</th><th>Next bet</th><th>Down if it loses</th><th>Chance</th></tr></thead>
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
                  <p className="muted small">
                    Chance is exact: the chance of losing that bet and every one before it, counted from any fresh base bet, with pushes left
                    aside. Over a session there are many fresh starts, so a long run is much more likely to turn up than one row suggests.
                  </p>
                </details>
              )}
            </div>
          </Section>
        );
      })}

      {reference && (
        <Section title={takesOdds ? 'For comparison: flat pass line with odds' : 'For comparison: flat pass line'}>
          <div data-system="odds">
            <p className="small">
              {money(settings.minimumCents)} on the pass line every time{takesOdds ? `, taking ${oddsTakenLabel(settings).toLowerCase()} odds once a point is set` : ''}. The bet never
              changes size. {takesOdds ? 'Odds pay exactly what the dice say, so they add swing without adding cost.' : 'You have odds set to none; set them on the strategy screen to see what they add.'}
            </p>
            <div className="craps-figures four">
              <div><strong>{approx(reference.aheadChance)}</strong><span>Finish ahead</span></div>
              <div><strong>{whole(reference.median)}</strong><span>Middle result</span></div>
              <div className={heavy(reference.p10)}><strong>{whole(reference.p10)}</strong><span>1 in 10 worse than</span></div>
              <div><strong>{dollars(reference.cost)}</strong><span>Average cost</span></div>
            </div>
            <ul className="plain small">
              <li>1 session in 10 ends better than {whole(reference.p90)}</li>
              <li>Ran out of money before the end: {approx(reference.bustChance)} of sessions</li>
              {st.winGoal > 0 && <li>Reached the win goal: {approx(reference.goalChance)} of sessions</li>}
            </ul>
            {reference.bustChance >= session.thinBustChance && (
              <p className="notice">This bankroll is thin for these odds: a pass line bet with its odds is a large bet. Take less odds or bring more for the comparison to be fair.</p>
            )}
            <p className="muted small">
              From the strategy simulation, which rolls the dice{st.lossLimit > 0 ? '. It has no loss limit, so yours is not applied to this card' : ''}.
              Change the odds you take on the <a href="#/craps-plan">strategy screen</a>.
            </p>
          </div>
        </Section>
      )}

      {results.length > 0 && (
        <Section title="Reading these">
          <ul className="plain small">
            <li><strong>Average cost</strong> is the house edge on the average money bet. It is the only figure a system cannot improve.</li>
            <li><strong>Finish ahead</strong> rising while <strong>1 in 10 worse than</strong> falls is the whole trade: more winning sessions, paid for by worse losing ones.</li>
            <li>Everything except the house edge and the losing-run chances comes from {cfg.sessions.toLocaleString('en-US')} simulated sessions and is an estimate.</li>
            <li>A losing run does not make a win more likely. The dice have no memory.</li>
          </ul>
        </Section>
      )}
      <CrapsFooter />
    </Page>
  );
}
