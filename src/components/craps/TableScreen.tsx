import { useMemo, useState } from 'react';
import {
  addMenuBet, addOdds, AREA_HELP, areaFacts, areaOf, betName, canTakeDown, gradeRoll, MENU, menuBlocked, oddsAvailable, planSteps, planTable,
  resolutionText, takeDown, takeDownOdds, type Grade, type MenuItem,
} from '../../craps/coach';
import { seeded } from '../../craps/simulate';
import { loadCrapsSettings, oddsTakenLabel, playRulesFrom, takesFullOdds } from '../../craps/storage';
import { findStrategy, STRATEGIES } from '../../craps/strategies';
import { emptyTable, onTable, rollTable, type Table } from '../../craps/table';
import { load, save } from '../../storage/store';
import { money } from '../../planner/math';
import { Page, Section } from '../common';
import { gradeFor } from './BetsScreen';
import { CrapsFooter } from './CrapsHelp';
import { TableLayout } from './TableLayout';

interface Tally { rolls: number; onPlan: number; myCost: number; planCost: number }
const emptyTally = (): Tally => ({ rolls: 0, onPlan: 0, myCost: 0, planCost: 0 });
interface LastRoll { die1: number; die2: number; lines: string[]; grade: Grade; credit: number }
/** The table as it stood when this turn began, to grade against and to undo to. */
interface Turn { table: Table; rack: number }

const whole = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export function TableScreen() {
  const settings = useMemo(loadCrapsSettings, []);
  const rules = useMemo(() => playRulesFrom(settings), [settings]);
  const random = useMemo(() => seeded(Date.now()), []);
  const [strategyId, setStrategyId] = useState<string>(() => load('craps.tableStrategy', 'pass-odds'));
  const strategy = findStrategy(strategyId) ?? STRATEGIES[0];
  const [start, setStart] = useState<Turn>(() => ({ table: emptyTable(), rack: settings.bankrollCents }));
  const [table, setTable] = useState<Table>(start.table);
  const [rack, setRack] = useState(start.rack);
  const [last, setLast] = useState<LastRoll | null>(null);
  const [session, setSession] = useState<Tally>(emptyTally);
  const [allTime, setAllTime] = useState<Tally>(() => ({ ...emptyTally(), ...load<Partial<Tally>>('craps.tableTally', {}) }));
  const [showPlan, setShowPlan] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const newSession = (id = strategyId) => {
    const fresh = { table: emptyTable(), rack: settings.bankrollCents };
    setStart(fresh); setTable(fresh.table); setRack(fresh.rack); setLast(null); setSession(emptyTally()); setShowPlan(false); setSelected(null);
    setStrategyId(id); save('craps.tableStrategy', id);
  };
  const apply = (result: { table: Table; spent: number }) => { setTable(result.table); setRack(rack - result.spent); };
  const give = (result: { table: Table; returned: number }) => { setTable(result.table); setRack(rack + result.returned); };
  const undo = () => { setTable(start.table); setRack(start.rack); };
  /** A tap on the layout: bet there if the area is empty and open, and show what the area is either way. */
  const tap = (item: MenuItem) => {
    setSelected(item.id);
    const empty = !table.bets.some((b) => areaOf(b) === item.id);
    if (empty && menuBlocked(table, item, rules, rack) === null) apply(addMenuBet(table, item, rules, rack));
  };

  const roll = () => {
    const grade = gradeRoll(start.table, table, strategy, rules, start.rack);
    const die1 = 1 + Math.floor(random() * 6), die2 = 1 + Math.floor(random() * 6);
    const result = rollTable(table, die1, die2, rules);
    const nextRack = rack + result.credit;
    const add = (t: Tally): Tally => ({ rolls: t.rolls + 1, onPlan: t.onPlan + (grade.onPlan ? 1 : 0), myCost: t.myCost + grade.myCost, planCost: t.planCost + grade.planCost });
    const total = add(allTime);
    setSession(add(session)); setAllTime(total); save('craps.tableTally', total);
    setLast({ die1, die2, lines: result.resolutions.map(resolutionText), grade, credit: result.credit });
    setTable(result.table); setRack(nextRack); setStart({ table: result.table, rack: nextRack }); setShowPlan(false);
  };

  const target = planTable(start.table, strategy, rules, start.rack);
  const steps = planSteps(table, target);
  const changed = table !== start.table;
  const oddsOffers = table.bets.map((b, index) => ({ b, index, amount: oddsAvailable(table, b, rules) })).filter((o) => o.amount > 0);
  const area = MENU.find((m) => m.id === selected) ?? null;
  const facts = area ? areaFacts(area, rules) : { pays: '', edge: 0 };
  const grade = gradeFor(facts.edge);
  const areaBets = area ? table.bets.map((b, index) => ({ b, index })).filter(({ b }) => areaOf(b) === area.id) : [];
  const areaBlocked = area ? menuBlocked(table, area, rules, rack) : null;
  const net = rack + onTable(table) - settings.bankrollCents;
  const broke = table.bets.length === 0 && rack < rules.minimumCents;

  return (
    <Page title="Craps table">
      <Section title="The plan">
        <label className="plan-select">
          <span>Strategy to follow</span>
          <select aria-label="Strategy to follow" value={strategy.id} onChange={(e) => newSession(e.target.value)}>
            {STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <p className="muted small">
          {strategy.summary} Your table: {money(settings.minimumCents)} minimum, taking {oddsTakenLabel(settings).toLowerCase()} odds (set on the strategy screen). Changing the strategy starts a new session.
        </p>
      </Section>

      <Section title="Table" felt>
        <div className="scores">
          <div><strong>{whole(rack)}</strong><span>In the rack</span></div>
          <div><strong>{whole(onTable(table))}</strong><span>On the table</span></div>
          <div><strong>{net < 0 ? '−' : '+'}{whole(Math.abs(net))}</strong><span>Session</span></div>
        </div>
        <div className={`puck ${table.point === null ? 'puck-off' : 'puck-on'}`} role="status" aria-label="Point">
          {table.point === null ? 'OFF · come-out roll' : `ON · point is ${table.point}`}
        </div>

        {last && (
          <div className="roll-result">
            <p className="dice" aria-label="Last roll">
              <span>{last.die1}</span><span>{last.die2}</span><strong>{last.die1 + last.die2}</strong>
            </p>
            {last.lines.length === 0 ? <p className="small">No bet was settled.</p> : <ul className="roll-lines">{last.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
            <div className={last.grade.onPlan ? 'verdict verdict-play' : 'verdict verdict-pass'}>
              <strong>{last.grade.onPlan ? 'On plan' : 'Off plan'}</strong>
              {last.grade.missed.map((m) => <span key={m}>Missed: {m}</span>)}
              {last.grade.extra.map((x) => <span key={x}>Extra: {x}</span>)}
              <span>
                Average cost of your bets for that roll: {money(Math.round(last.grade.myCost))}. The plan's: {money(Math.round(last.grade.planCost))}.
              </span>
            </div>
          </div>
        )}

        <TableLayout table={table} rules={rules} rack={rack} selected={selected} onTap={tap} />
        <p className="small center layout-hint">Tap an area to bet. Tap it again to read what it is, add odds or take the bet down.</p>

        {oddsOffers.length > 0 && (
          <div className="chips" role="group" aria-label="Odds available">
            {oddsOffers.map(({ index, amount, b }) => (
              <button key={`${b.kind}:${b.number}`} type="button" className="chip" disabled={amount > rack} onClick={() => apply(addOdds(table, index, rules, rack))}>
                {takesFullOdds(settings) ? 'Full odds' : 'Odds'} {whole(amount)} · {betName(b).toLowerCase()}
              </button>
            ))}
          </div>
        )}

        {area && (
          <div className="area-panel" role="region" aria-label="Selected area">
            <h3>{area.label}</h3>
            <p>{AREA_HELP[area.id]}</p>
            <p className="area-facts">
              Pays {facts.pays} · house edge {(facts.edge * 100).toFixed(2)}% · <span className={`grade grade-${grade.id}`}>{grade.label}</span>
            </p>
            {(area.id === 'pass' || area.id === 'come' || area.id === 'dontPass' || area.id === 'dontCome') && (
              <p className="small">Once this bet has a number, you can add odds to it. Odds pay exactly what the dice say and carry no house edge.</p>
            )}
            {areaBlocked && areaBets.length === 0 && <p className="small"><strong>Not available now:</strong> {areaBlocked.toLowerCase()}.</p>}
            {areaBets.map(({ b, index }) => (
              <div key={`${b.kind}:${b.number}`} className="area-bet">
                <span>{betName(b)} <strong>{whole(b.amount)}</strong>{b.odds > 0 && <> + <strong>{whole(b.odds)}</strong> odds</>}</span>
                <span className="area-bet-actions">
                  {b.odds > 0 && <button type="button" className="chip" onClick={() => give(takeDownOdds(table, index))}>Remove odds</button>}
                  {canTakeDown(table, b)
                    ? <button type="button" className="chip" onClick={() => give(takeDown(table, index, rules))}>Take down</button>
                    : <em className="small">Stays until it wins or loses</em>}
                </span>
              </div>
            ))}
          </div>
        )}

        {broke ? <p className="notice">The bankroll is gone. Start a new session to keep practising.</p> : (
          <>
            <button type="button" className="btn" onClick={roll}>Roll the dice</button>
            <div className="table-actions">
              <button type="button" className="btn ghost" disabled={!changed} onClick={undo}>Take back this turn's bets</button>
              <button type="button" className="btn ghost" aria-expanded={showPlan} onClick={() => setShowPlan(!showPlan)}>{showPlan ? 'Hide the plan' : 'What does the plan say?'}</button>
            </div>
            {showPlan && (
              <div className="verdict verdict-neutral" role="status">
                <strong>{steps.length === 0 ? 'Nothing more. Roll.' : 'Before this roll'}</strong>
                {steps.map((s) => <span key={s}>{s}</span>)}
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="How you are doing">
        <ul className="plain">
          <li>This session: {session.rolls} rolls, {session.onPlan} on plan</li>
          <li>Average cost of your bets: {money(Math.round(session.myCost))}. The plan's: {money(Math.round(session.planCost))}</li>
          <li>All sessions: {allTime.rolls} rolls, {allTime.rolls ? Math.round((allTime.onPlan / allTime.rolls) * 100) : 0}% on plan</li>
          <li>All sessions, cost above the plan: {money(Math.round(Math.max(0, allTime.myCost - allTime.planCost)))}</li>
        </ul>
        <p className="muted small">
          Average cost is what the bets you made lose in the long run, worked out exactly. It is not what you won or lost on these rolls, which is
          luck. Going off plan with extra bets raises it; the dice do not remember earlier rolls.
        </p>
        <button type="button" className="btn ghost" onClick={() => newSession()}>New session</button>
        <button type="button" className="btn ghost" onClick={() => { const fresh = emptyTally(); setAllTime(fresh); save('craps.tableTally', fresh); }}>Reset all-session score</button>
      </Section>
      <CrapsFooter />
    </Page>
  );
}
