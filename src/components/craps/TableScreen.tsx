import { useMemo, useState } from 'react';
import {
  addMenuBet, addOdds, advanceSystem, AREA_HELP, areaFacts, areaOf, betName, canTakeDown, gradeRoll, MENU, menuBlocked, oddsAvailable, placeSystemBet,
  planSteps, planTable, resolutionText, SYSTEM_KINDS, systemBase, systemStrategy, takeDown, takeDownOdds,
  type Grade, type MenuItem, type SystemKind, type SystemPlacement, type TableSystem,
} from '../../craps/coach';
import { CRAPS_SYSTEMS, findProgression, offered, systemsFor, type ProgressionId } from '../../craps/systems';
import { firstStage, type Stage } from '../../roulette/progressions';
import { seeded } from '../../craps/simulate';
import { loadCrapsSettings, loadCrapsSystems, oddsTakenLabel, playRulesFrom, takesFullOdds } from '../../craps/storage';
import { findStrategy, STRATEGIES } from '../../craps/strategies';
import { emptyTable, onTable, rollTable, type Table } from '../../craps/table';
import { load, save } from '../../storage/store';
import { money } from '../../planner/math';
import { Chips, Page, Section } from '../common';
import { gradeFor } from './BetsScreen';
import { CrapsFooter } from './CrapsHelp';
import { TableLayout } from './TableLayout';

interface Tally { rolls: number; onPlan: number; myCost: number; planCost: number }
const emptyTally = (): Tally => ({ rolls: 0, onPlan: 0, myCost: 0, planCost: 0 });
interface LastRoll { die1: number; die2: number; lines: string[]; grade: Grade; credit: number }
/** The table as it stood when this turn began, to grade against and to undo to. */
interface Turn { table: Table; rack: number }

type PlanMode = 'strategy' | 'system';
interface PlanChoice { mode: PlanMode; systemId: ProgressionId }
const BET_WORDS: Record<SystemKind, string> = { pass: 'the pass line', dontPass: "don't pass", field: 'the field', place6: 'the 6', place8: 'the 8' };

const whole = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export function TableScreen() {
  const settings = useMemo(loadCrapsSettings, []);
  const rules = useMemo(() => playRulesFrom(settings), [settings]);
  const random = useMemo(() => seeded(Date.now()), []);
  const [strategyId, setStrategyId] = useState<string>(() => load('craps.tableStrategy', 'pass-odds'));
  const strategy = findStrategy(strategyId) ?? STRATEGIES[0];
  const [choice, setChoice] = useState<PlanChoice>(() => {
    const saved = load<Partial<PlanChoice>>('craps.tablePlan', {});
    return { mode: saved.mode === 'system' ? 'system' : 'strategy', systemId: CRAPS_SYSTEMS.some((x) => x.id === saved.systemId) ? (saved.systemId as ProgressionId) : 'martingale' };
  });
  const isSystem = choice.mode === 'system';
  // The system's bet and sizes come from the betting systems screen.
  const systemsState = useMemo(loadCrapsSystems, []);
  const wanted = systemsState.betId as string;
  const sys: TableSystem = useMemo(() => {
    const kind: SystemKind = (SYSTEM_KINDS as string[]).includes(wanted) ? (wanted as SystemKind) : 'pass';
    return {
    // A regression needs a place bet; on any other bet the session falls back to flat betting.
    id: offered(choice.systemId, kind) ? choice.systemId : 'flat', kind,
    base: systemBase(kind, rules.minimumCents), maxBet: systemsState.maxBetCents, targetUnits: systemsState.targetUnits, startUnits: systemsState.startUnits,
  }; }, [choice.systemId, wanted, rules.minimumCents, systemsState.maxBetCents, systemsState.targetUnits, systemsState.startUnits]);
  /** A fresh table, with the system's first bet already placed when a system is the plan. */
  const opening = (c: PlanChoice, system: TableSystem) => {
    const base: Turn = { table: emptyTable(), rack: settings.bankrollCents };
    const placed = c.mode === 'system' ? placeSystemBet(base.table, system, firstStage(), base.rack) : null;
    return { base, placed, start: placed ? { table: placed.table, rack: base.rack - placed.spent } : base };
  };
  const first = useMemo(() => opening(choice, sys), []); // eslint-disable-line react-hooks/exhaustive-deps
  /** The table before the system's bet for this turn went on: what a roll is graded from. */
  const [base, setBase] = useState<Turn>(first.base);
  const [placed, setPlaced] = useState<SystemPlacement | null>(first.placed);
  const [stage, setStage] = useState<Stage>(first.placed?.stage ?? firstStage());
  const [start, setStart] = useState<Turn>(first.start);
  const [table, setTable] = useState<Table>(start.table);
  const [rack, setRack] = useState(start.rack);
  const [last, setLast] = useState<LastRoll | null>(null);
  const [session, setSession] = useState<Tally>(emptyTally);
  const [allTime, setAllTime] = useState<Tally>(() => ({ ...emptyTally(), ...load<Partial<Tally>>('craps.tableTally', {}) }));
  const [showPlan, setShowPlan] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const newSession = (id = strategyId, next: PlanChoice = choice) => {
    const o = opening(next, { ...sys, id: next.systemId });
    setBase(o.base); setPlaced(o.placed); setStage(o.placed?.stage ?? firstStage());
    setStart(o.start); setTable(o.start.table); setRack(o.start.rack); setLast(null); setSession(emptyTally()); setShowPlan(false); setSelected(null);
    setStrategyId(id); save('craps.tableStrategy', id);
    setChoice(next); save('craps.tablePlan', next);
  };
  /** The plan a roll is graded against: the chosen strategy, or the system's bet for this turn. */
  const planStrategy = isSystem ? systemStrategy(sys, placed?.amount ?? 0) : strategy;
  const gradeFrom = isSystem ? base : start;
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
    const grade = gradeRoll(gradeFrom.table, table, planStrategy, rules, gradeFrom.rack);
    const die1 = 1 + Math.floor(random() * 6), die2 = 1 + Math.floor(random() * 6);
    const result = rollTable(table, die1, die2, rules);
    const nextRack = rack + result.credit;
    const add = (t: Tally): Tally => ({ rolls: t.rolls + 1, onPlan: t.onPlan + (grade.onPlan ? 1 : 0), myCost: t.myCost + grade.myCost, planCost: t.planCost + grade.planCost });
    const total = add(allTime);
    setSession(add(session)); setAllTime(total); save('craps.tableTally', total);
    setLast({ die1, die2, lines: result.resolutions.map(resolutionText), grade, credit: result.credit });
    setShowPlan(false);
    if (isSystem) {
      // The system moves on if its bet settled, and its next bet goes on the table.
      const p = placeSystemBet(result.table, sys, advanceSystem(sys, stage, result.resolutions), nextRack);
      setStage(p.stage); setPlaced(p); setBase({ table: result.table, rack: nextRack });
      setTable(p.table); setRack(nextRack - p.spent); setStart({ table: p.table, rack: nextRack - p.spent });
    } else { setTable(result.table); setRack(nextRack); setStart({ table: result.table, rack: nextRack }); }
  };

  const target = planTable(gradeFrom.table, planStrategy, rules, gradeFrom.rack);
  const prog = findProgression(sys.id);
  const isPlace = sys.kind === 'place6' || sys.kind === 'place8';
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
        <p className="muted small">New to the game? <a href="#/craps-primer">How to play</a> walks through one round first.</p>
        <Chips label="Plan type" options={['strategy', 'system'] as const} value={choice.mode} onChange={(m) => newSession(strategyId, { ...choice, mode: m })} format={(m) => (m === 'strategy' ? 'A strategy' : 'A betting system')} />
        {isSystem ? (
          <>
            <label className="plan-select">
              <span>System to follow</span>
              <select aria-label="System to follow" value={sys.id} onChange={(e) => newSession(strategyId, { ...choice, systemId: e.target.value as ProgressionId })}>
                {systemsFor(sys.kind).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <p className="muted small">
              {prog.summary} Here: {money(sys.base)} base on {BET_WORDS[sys.kind]}, {money(sys.maxBet)} table maximum
              {sys.id === 'target' ? `, ${money(sys.targetUnits * sys.base)} target per run` : ''}{sys.id === 'regression' ? `, starting each run at ${money((sys.startUnits ?? 1) * sys.base)}` : ''}. Change the bet and the sizes on the{' '}
              <a href="#/craps-systems">betting systems</a> screen. Choosing a system starts a new session.
            </p>
            {isPlace && (
              <p className="muted small">
                A place bet goes up once a point is set and stays up after it wins, so the system changes its size for you instead of placing a
                new bet. It settles on about one roll in three; on the others the system waits.
              </p>
            )}
          </>
        ) : (
          <>
            <label className="plan-select">
              <span>Strategy to follow</span>
              <select aria-label="Strategy to follow" value={strategy.id} onChange={(e) => newSession(e.target.value)}>
                {STRATEGIES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <p className="muted small">
              {strategy.summary} Your table: {money(settings.minimumCents)} minimum, taking {oddsTakenLabel(settings).toLowerCase()} odds (set on the strategy screen). Changing the strategy starts a new session.
            </p>
          </>
        )}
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

        {isSystem && placed && (
          <p className="small center layout-hint" role="status" aria-label="The system's bet">
            {placed.was > 0 ? `The system changed its bet on ${BET_WORDS[sys.kind]} from ${money(placed.was)} to ${money(placed.amount)} for you.`
              : placed.amount > 0 ? `The system's bet for this turn: ${money(placed.amount)} on ${BET_WORDS[sys.kind]}, placed for you.`
              : placed.waiting === 'up' ? `The system's bet is on ${BET_WORDS[sys.kind]} and stays there until it wins or loses.`
                : placed.waiting === 'point' ? `The system's next bet goes on ${BET_WORDS[sys.kind]} ${isPlace ? 'once a point is set' : 'at the next come-out roll'}.`
                  : 'The system has no bet it can make.'}
            {placed.abandoned && !broke && ' The system called for a bet over the maximum or the money left, so that run is abandoned and it restarts at the base bet.'}
          </p>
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
