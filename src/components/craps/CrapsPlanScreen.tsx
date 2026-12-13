import { useEffect, useMemo, useRef, useState } from 'react';
import type { GoalId } from '../../data/types';
import { CRAPS, loadCrapsSettings, oddsTakenChoices, oddsTakenLabel, playRulesFrom, saveCrapsSettings, takesFullOdds, type CrapsSettings } from '../../craps/storage';
import { STRATEGIES, type Strategy } from '../../craps/strategies';
import type { SimRequest, SimResponse, StrategyResult } from '../../craps/worker';
import { money } from '../../planner/math';
import { Chips, Page, Section } from '../common';
import { MoneyInput } from '../planner/MoneyInput';
import { CrapsFooter } from './CrapsHelp';
import { TableRulesCard } from './TableRules';

const whole = (cents: number) => `$${Math.round(Math.abs(cents) / 100).toLocaleString('en-US')}`;
const signed = (cents: number) => `${cents < 0 ? '−' : '+'}${whole(cents)}`;
const chance = (p: number) => (p > 0 && p < 0.005 ? '< 1%' : `≈ ${Math.round(p * 100)}%`);

type Lead = 'bust' | 'cost';
const LEADS: Record<Lead, { title: string; order: string }> = {
  bust: { title: 'Least likely to run out', order: 'Ordered by the chance of running out of money, lowest first.' },
  cost: { title: 'Lowest cost per hour', order: 'Ordered by cost per hour, lowest first.' },
};

function StrategyCard({ strategy, result, settings, best }: { strategy: Strategy; result: StrategyResult; settings: CrapsSettings; best: boolean }) {
  const { summary: s, need } = result;
  const costPerHour = (s.costPer100Rolls * settings.rollsPerHour) / 100;
  const thin = s.bustChance >= CRAPS.session.thinBustChance;
  return (
    <section className={`card strategy${best ? ' strategy-best' : ''}`} data-strategy={strategy.id}>
      <h2>{strategy.name}</h2>
      <p className="muted small">{strategy.summary}</p>
      <div className="craps-figures">
        <div><strong>≈ {money(Math.round(costPerHour))}</strong><span>Cost per hour</span></div>
        <div><strong>{signed(s.p10)} to {signed(s.p90)}</strong><span>Typical swing</span></div>
        <div className={thin ? 'figure-warn' : ''}><strong>{chance(s.bustChance)}</strong><span>Run out early</span></div>
      </div>
      {!takesFullOdds(settings) && /odds/i.test(strategy.name) && (
        <p className="muted small">Played with {oddsTakenLabel(settings).toLowerCase()} odds, as you chose, not the table's full odds.</p>
      )}
      {thin && (
        <p className="notice">
          {whole(settings.bankrollCents)} is thin for this. About {whole(need.lasts90)} would last the session 9 times in 10.
        </p>
      )}
      <details className="quick-card">
        <summary>How to play it and more figures</summary>
        <ol className="steps">{strategy.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        <p className="small">{strategy.notes}</p>
        <ul className="plain small">
          <li>Average money on the table: {whole(s.atRisk)}</li>
          <li>Sessions that finish ahead: {chance(s.aheadChance)}</li>
          {settings.winGoalCents > 0 && <li>Sessions that reach the {whole(settings.winGoalCents)} win goal: {chance(s.goalChance)}</li>}
          <li>Middle session result: {signed(s.median)}</li>
          <li>Bankroll that lasts the full session: half the time {whole(need.lasts50)}, 9 in 10 {whole(need.lasts90)}, 19 in 20 {whole(need.lasts95)}</li>
        </ul>
      </details>
    </section>
  );
}

export function CrapsPlanScreen({ goal }: { goal: GoalId }) {
  const [settings, setSettings] = useState<CrapsSettings>(loadCrapsSettings);
  const [results, setResults] = useState<StrategyResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const worker = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const update = (change: Partial<CrapsSettings>) => { const next = { ...settings, ...change }; setSettings(next); saveCrapsSettings(next); };

  useEffect(() => {
    try {
      const w = new Worker(new URL('../../craps/worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (event: MessageEvent<SimResponse>) => { if (event.data.id === requestId.current) setResults(event.data.results); };
      w.onerror = () => setFailed(true);
      worker.current = w;
      return () => w.terminate();
    } catch {
      setFailed(true);
    }
  }, []);

  const ready = settings.bankrollCents >= settings.minimumCents;
  useEffect(() => {
    if (!worker.current || !ready) return;
    setResults(null);
    const request: SimRequest = {
      id: ++requestId.current, rules: playRulesFrom(settings),
      plan: { bankroll: settings.bankrollCents, rolls: settings.hours * settings.rollsPerHour, winGoal: settings.winGoalCents },
      sessions: CRAPS.session.sessions, needSessions: CRAPS.session.needSessions,
    };
    // A short pause so typing a bankroll does not start a run on every keystroke.
    const timer = setTimeout(() => worker.current?.postMessage(request), 250);
    return () => clearTimeout(timer);
  }, [settings, ready]);

  // The goal chosen on the home screen decides which figure leads.
  const lead: Lead = goal === 'preserve' ? 'bust' : 'cost';
  const ordered = useMemo(() => {
    if (!results) return [];
    const key = (r: StrategyResult) => (lead === 'bust' ? [r.summary.bustChance, r.summary.atRisk] : [r.summary.costPer100Rolls, r.summary.atRisk]);
    return [...results].sort((a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1]; });
  }, [results, lead]);
  const session = CRAPS.session;

  return (
    <Page title="Craps strategy">
      <TableRulesCard settings={settings} update={update} full={false} />

      <Section title="Your session">
        <p className="field-label">Odds you take</p>
        <Chips
          label="Odds you take" options={oddsTakenChoices(settings.oddsId)} value={takesFullOdds(settings) ? 'full' : settings.oddsTakenId}
          onChange={(v) => update({ oddsTakenId: v })} format={(v) => oddsTakenLabel({ oddsId: settings.oddsId, oddsTakenId: v })}
        />
        <p className="muted small">Odds have no house edge, so this does not change the cost. Less odds means smaller swings and a lower chance of running out.</p>
        <p className="field-label">Bankroll for this session</p>
        <MoneyInput label="Bankroll" initial={settings.bankrollCents} onChange={(c) => update({ bankrollCents: c ?? 0 })} />
        <p className="field-label">Stop when ahead by (optional)</p>
        <MoneyInput label="Win goal" initial={settings.winGoalCents || undefined} onChange={(c) => update({ winGoalCents: c ?? 0 })} />
        <p className="field-label">Hours at the table</p>
        <Chips label="Hours at the table" options={session.hoursChoices} value={settings.hours} onChange={(v) => update({ hours: v })} format={(v) => `${v} h`} />
        <p className="field-label">Table pace, rolls per hour</p>
        <Chips
          label="Table pace" options={session.rollsPerHourChoices} value={settings.rollsPerHour} onChange={(v) => update({ rollsPerHour: v })}
          format={(v) => `${v === session.rollsPerHourChoices[0] ? 'Crowded' : v === session.rollsPerHourChoices[session.rollsPerHourChoices.length - 1] ? 'Fast' : 'Typical'} · ${v}`}
        />
        <p className="muted small">Pace is your own estimate. A crowded table rolls less often, which lowers the cost per hour.</p>
      </Section>

      {!ready && <p className="notice on-felt">Enter a bankroll of at least the table minimum to compare strategies.</p>}
      {failed && <p className="notice on-felt">The comparison could not be run on this device.</p>}
      {ready && !failed && !results && <p className="notice on-felt" role="status">Playing {session.sessions.toLocaleString('en-US')} sessions of each strategy…</p>}

      {results && ready && (
        <>
          <div className="advice" role="status">
            <span>{LEADS[lead].title}</span>
            <strong>{STRATEGIES.find((s) => s.id === ordered[0].strategyId)?.name}</strong>
            <span>
              {whole(settings.bankrollCents)}, {money(settings.minimumCents)} minimum, {takesFullOdds(settings) ? 'full' : oddsTakenLabel(settings).toLowerCase()} odds, {settings.hours} h.{' '}
              {LEADS[lead].order} Change the goal on the home screen to lead with {lead === 'bust' ? 'cost' : 'the chance of running out'}.
            </span>
          </div>
          {ordered.map((r, i) => {
            const strategy = STRATEGIES.find((s) => s.id === r.strategyId);
            return strategy ? <StrategyCard key={r.strategyId} strategy={strategy} result={r} settings={settings} best={i === 0} /> : null;
          })}
          <p className="muted small pad">
            Cost per hour is exact for the bets each strategy makes. Swing and the chance of running out come
            from {session.sessions.toLocaleString('en-US')} simulated sessions, so they are estimates. Typical swing is the range 8 sessions in 10 end
            inside; 1 in 10 ends below it and 1 in 10 above.
          </p>
        </>
      )}

      <Section title="Lowering the risk">
        <ul className="plain">
          <li><strong>Cost comes from the flat bets.</strong> Fewer line and come bets working means a lower cost per hour.</li>
          <li><strong>Odds are free of house edge, not free of risk.</strong> They widen the swings. With a small bankroll, take less odds than the table allows.</li>
          <li><strong>A seven-out takes every pass, come and place bet at once.</strong> More numbers working means bigger single losses.</li>
          <li><strong>A stop-loss or win goal ends the session sooner.</strong> That limits what one session can cost. It does not change the edge on any bet.</li>
          <li><strong>No way of sizing bets after wins or losses changes the edge.</strong> The app leaves those systems out for that reason.</li>
        </ul>
        <a className="btn secondary" href="#/craps">Bets and odds</a>
      </Section>
      <CrapsFooter />
    </Page>
  );
}
