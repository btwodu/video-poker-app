import { useMemo, useState } from 'react';
import { toNumber } from '../../craps/frac';
import { DOT_MODES, type DotMode } from '../../roulette/layout';
import { analyse, colourOf, findSpot, spotRisk, type Pattern, type Spot } from '../../roulette/bets';
import {
  gradeSpin, LIMIT_TEXT, limitReached, luck, playSpin, sessionNet, spinBlocked, spinPocket, startPractice, stopOf, stopRaised, systemAdvance, systemBet, totalOf,
  type Grade, type LuckBand, type Settled,
} from '../../roulette/practice';
import { findProgression, firstStage, fits, PROGRESSIONS, type ProgressionId } from '../../roulette/progressions';
import { loadBuilder, loadMachine, loadSaved, loadSystems, loadTable, playWheel, ROULETTE, saveTable, type Machine, type TableState } from '../../roulette/storage';
import { chipLabel } from '../../roulette/format';
import { MachineSwitch } from './MachineSwitch';
import { stepUpPlan } from '../../roulette/boundaries';
import { money } from '../../planner/math';
import { Chips, Page, Section } from '../common';
import { MoneyInput } from '../planner/MoneyInput';
import { RouletteFooter } from './RouletteHelp';
import { RouletteLayout } from './RouletteLayout';

const signed = (cents: number) => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${money(Math.abs(cents))}`;
const LUCK_TEXT: Record<LuckBand, string> = {
  'well above': 'Much better than these bets usually do. Roughly 1 session in 40 runs this well. It is luck, not the pattern: the average is still a loss.',
  above: 'Better than these bets usually do. That is luck, not the pattern: the average is still a loss.',
  ordinary: 'About what these bets usually do over this many spins.',
  below: 'Worse than these bets usually do. That is luck too: the bets cost the same on every spin.',
  'well below': 'Much worse than these bets usually do. Roughly 1 session in 40 runs this badly. It is luck, and it does not make a win more likely next.',
};

interface Source { id: string; name: string; wheelId: TableState['wheelId']; highPays: number; pattern: Pattern }

/** The patterns a session can follow: the one in the bet builder, then the saved ones. */
function sources(): Source[] {
  const b = loadBuilder();
  return [
    { id: 'builder', name: 'Bet builder pattern', wheelId: b.wheelId, highPays: b.highPays, pattern: b.pattern },
    ...loadSaved().map((p) => ({ id: p.id, name: p.name, wheelId: p.wheelId, highPays: p.highPays ?? 1, pattern: p.pattern })),
  ].filter((s) => totalOf(s.pattern) > 0);
}

/** The rack a system will not bet below: the loss limit as a hard stop. */
const floorOf = (limits: TableState['limits'], session: TableState['session']): number => { const level = stopOf(session, limits); return level === null ? 0 : Math.max(0, session.bankroll + level); };

/** A fresh session following a betting system, with its bet and sizes taken from the betting systems screen. */
function beginSystem(keep: TableState): TableState {
  const b = loadBuilder(), y = loadSystems();
  const w = playWheel(b.wheelId, b.highPays);
  const spot = findSpot(w, y.betId);
  // Paroli cannot be played on two boxes at once, so such a session falls back to flat betting.
  const id: ProgressionId = spot && !fits(keep.system.id, spot) ? 'flat' : keep.system.id;
  const up = spot ? stepUpPlan(y.stepUpId, spot, y.chaseLimit, y.baseCents, y.targetUnits) : null;
  const system = { id, betId: y.betId, base: y.baseCents, maxBet: y.maxBetCents, targetUnits: y.targetUnits, chaseLimit: y.chaseLimit, stepUpId: up && up.id !== id ? up.id : undefined, stepUpAhead: up?.ahead };
  const session = startPractice(keep.bankrollCents);
  // The stop set on the betting systems screen becomes this session's loss limit, as the same share of its bankroll.
  const limits = y.stopPercent > 0
    ? { ...keep.limits, lossLimit: Math.round((keep.bankrollCents * y.stopPercent) / 100), lockStep: Math.round((keep.bankrollCents * y.lockPercent) / 100) }
    : { ...keep.limits, lockStep: 0 };
  return { ...keep, mode: 'system', wheelId: b.wheelId, highPays: b.highPays, system, limits, stage: firstStage(), session, bets: systemBet(system, firstStage(), w, session.rack, floorOf(limits, session)).pattern };
}

/** A fresh session following `src`, with the pattern already on the felt. */
const begin = (src: Source, keep: TableState): TableState => ({
  ...keep, mode: 'pattern', source: src.id, name: src.name, wheelId: src.wheelId, highPays: src.highPays,
  pattern: { ...src.pattern }, bets: { ...src.pattern }, session: startPractice(keep.bankrollCents),
});

function initial(list: Source[]): TableState {
  const st = loadTable();
  if (st.mode === 'system') return st.session.spins > 0 ? st : beginSystem(st);
  // Before the first spin, pick up any change made to the pattern since the last visit.
  if (st.session.spins > 0 && totalOf(st.pattern) > 0) return st;
  const src = list.find((s) => s.id === st.source) ?? list[0];
  return src ? begin(src, st) : st;
}

export function RouletteTableScreen() {
  const list = useMemo(sources, []);
  const [machine, setMachine] = useState<Machine>(loadMachine);
  const [st, setSt] = useState<TableState>(() => initial(list));
  const [mode, setMode] = useState<DotMode | 'number'>('number');
  const [removing, setRemoving] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [last, setLast] = useState<{ settled: Settled; grade: Grade } | null>(null);
  const update = (change: Partial<TableState>) => { const next = { ...st, ...change }; setSt(next); saveTable(next); };
  const { practice } = ROULETTE;

  const isSystem = st.mode === 'system';
  const noPattern = !isSystem && totalOf(st.pattern) === 0;
  const w = playWheel(st.wheelId, st.highPays);
  const s = st.session;
  // A system's plan is the one bet it calls for now; a pattern's plan never changes.
  const sb = isSystem ? systemBet(st.system, st.stage, w, s.rack, floorOf(st.limits, s), sessionNet(s)) : null;
  const planPattern = sb ? sb.pattern : st.pattern;
  const plan = { pattern: planPattern, limits: st.limits };
  const sysSpot = isSystem ? findSpot(w, st.system.betId) : undefined;
  const prog = findProgression(st.system.id);
  const boxes = sysSpot ? spotRisk(sysSpot) : 1, paired = boxes > 1;
  const total = totalOf(st.bets);
  const net = sessionNet(s);
  const hit = limitReached(s, st.limits);
  const stopNet = stopOf(s, st.limits), raised = stopRaised(s, st.limits);
  const blocked = spinBlocked(st.bets, s);
  const now = gradeSpin(st.bets, plan, s, w);
  const a = analyse(st.bets, w);
  const results = a.total > 0 ? new Map(a.byPocket.map((r) => [r.pocket, r.net])) : null;
  const l = luck(s);
  const options = list.some((x) => x.id === st.source) ? list : [{ id: st.source, name: st.name, wheelId: st.wheelId, highPays: st.highPays, pattern: st.pattern }, ...list];
  const cannotCover = isSystem ? st.system.base * boxes > s.rack : s.rack < totalOf(st.pattern) && s.rack < total;

  const restart = (change: Partial<TableState> = {}) => {
    const base = { ...st, ...change };
    const src = list.find((x) => x.id === base.source) ?? (totalOf(base.pattern) > 0 ? undefined : list[0]);
    const next = base.mode === 'system' ? beginSystem(base)
      : src ? begin(src, base) : { ...base, bets: { ...base.pattern }, session: startPractice(base.bankrollCents) };
    setLast(null); setSelected(null); setRemoving(false); setSt(next); saveTable(next);
  };
  const tap = (spot: Spot) => {
    setSelected(spot.id);
    const have = st.bets[spot.id] ?? 0;
    if (removing) {
      if (have > 0) { const next = { ...st.bets }; delete next[spot.id]; update({ bets: next }); }
    } else update({ bets: { ...st.bets, [spot.id]: have + st.chipCents } });
  };
  const spin = () => {
    if (blocked) return;
    const pocket = spinPocket(w, Math.random);
    const played = playSpin(s, st.bets, plan, w, pocket);
    setLast({ settled: played.settled, grade: played.grade });
    if (sb) {
      // The system moves on by its own bet, and its next bet goes on the felt.
      const stage = systemAdvance(st.system, sb, w, pocket);
      update({ session: played.state, stage, bets: systemBet(st.system, stage, w, played.state.rack, floorOf(st.limits, played.state), sessionNet(played.state)).pattern });
    } else update({ session: played.state });
  };
  const changes = (g: Grade) => [
    ...g.more.map((c) => (c.planned === 0 ? `Added: ${c.label} ${money(c.bet)}` : `Raised: ${c.label} ${money(c.planned)} to ${money(c.bet)}`)),
    ...g.less.map((c) => (c.bet === 0 ? `Left off: ${c.label} ${money(c.planned)}` : `Lowered: ${c.label} ${money(c.planned)} to ${money(c.bet)}`)),
  ];
  const winners = last ? last.settled.lines.filter((x) => x.net > 0) : [];
  const lost = last ? last.settled.lines.filter((x) => x.net < 0) : [];

  return (
    <Page title="Roulette table" back="#/">
      <Section title="The plan">
        <p className="muted small">New to the game? <a href="#/roulette-primer">How to play</a> walks through the bets first.</p>
        {/* Another machine means other chips and its own system settings, so the session starts again on its bankroll. */}
        <MachineSwitch value={machine} onChange={(m) => { setMachine(m); restart({ chipCents: m.defaultChipCents, bankrollCents: loadSystems(m).bankrollCents }); }} />
        <Chips label="Plan type" options={['pattern', 'system'] as const} value={st.mode} onChange={(m) => restart({ mode: m })} format={(m) => (m === 'pattern' ? 'A pattern of bets' : 'A betting system')} />
        {isSystem ? (
          <>
            <label className="plan-select">
              <span>System to follow</span>
              <select aria-label="System to follow" value={st.system.id} onChange={(e) => restart({ system: { ...st.system, id: e.target.value as ProgressionId } })}>
                {PROGRESSIONS.filter((x) => !sysSpot || fits(x.id, sysSpot)).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <p className="muted small">
              {prog.summary} Here: {paired
                ? `${money(st.system.base)} base on each box (${sysSpot?.label}, ${money(st.system.base * boxes)} a spin), ${money(st.system.maxBet)} maximum a box`
                : `${money(st.system.base)} base on ${sysSpot?.label ?? 'a bet this wheel does not have'}, ${money(st.system.maxBet)} maximum`}
              {st.system.id === 'target' ? `, ${money(st.system.targetUnits * st.system.base)} target per run` : ''}{st.system.chaseLimit ? `, chase limit ${st.system.chaseLimit} bets` : ''}{st.system.stepUpId ? `, stepping up to ${findProgression(st.system.stepUpId).name} when ${money(st.system.stepUpAhead ?? 0)} ahead` : ''}{st.limits.lockStep ? `, stop rising every ${money(st.limits.lockStep)} ahead` : ''}, on a {w.label.toLowerCase()} wheel. Change the bet
              and the sizes on the <a href="#/roulette-systems">betting systems</a> screen. Choosing a system starts a new session.
            </p>
            {paired && (
              <p className="muted small">
                At most one of the two boxes can win, so a win brings in one base bet and a loss costs two; the systems are sized on that.
                Paroli is not offered on this bet.
              </p>
            )}
          </>
        ) : noPattern ? (
          <>
            <p>A pattern plan needs a pattern. Lay one out in the bet builder, then come back here to play it.</p>
            <a className="btn" href="#/roulette">Open the bet builder</a>
          </>
        ) : (
          <>
            <label className="plan-select">
              <span>Pattern to follow</span>
              <select aria-label="Pattern to follow" value={st.source} onChange={(e) => restart({ source: e.target.value })}>
                {options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <p className="muted small">
              {money(totalOf(st.pattern))} a spin on a {w.label.toLowerCase()} wheel, costing {money(Math.round(-toNumber(analyse(st.pattern, w).ev)))} a spin on
              average. Change the bets in the <a href="#/roulette">bet builder</a>. Choosing a pattern starts a new session.
            </p>
          </>
        )}
        {!noPattern && (<>
        <p className="field-label">Bankroll</p>
        <MoneyInput key={`b${s.bankroll}`} label="Practice bankroll" initial={st.bankrollCents} onChange={(c) => update({ bankrollCents: c ?? 0 })} />
        {st.bankrollCents !== s.bankroll && <p className="muted small">The new bankroll applies from the next session.</p>}
        <p className="field-label">Stop when this far behind</p>
        <MoneyInput key={`l${s.bankroll}-${st.mode}-${st.system.base}`} label="Loss limit" initial={st.limits.lossLimit || undefined} onChange={(c) => update({ limits: { ...st.limits, lossLimit: c ?? 0 } })} />
        <p className="field-label">Stop when this far ahead</p>
        <MoneyInput label="Win goal" initial={st.limits.winGoal || undefined} onChange={(c) => update({ limits: { ...st.limits, winGoal: c ?? 0 } })} />
        <p className="field-label">Stop after this many spins</p>
        <Chips label="Spins planned" options={practice.spinChoices} value={st.limits.spins} onChange={(v) => update({ limits: { ...st.limits, spins: v } })} format={(v) => (v === 0 ? 'No limit' : String(v))} />
        <p className="muted small">Leave a limit empty to play without it. Limits do not change what the bets cost; they decide how much you put through the wheel.</p>
        </>)}
      </Section>

      {!noPattern && (<>

      <Section title="Table" felt>
        <div className="scores">
          <div><strong>{money(s.rack)}</strong><span>Bankroll</span></div>
          <div><strong>{money(total)}</strong><span>Bet this spin</span></div>
          <div><strong>{signed(net)}</strong><span>Session</span></div>
        </div>

        {last && (
          <div className="roll-result">
            <p className="spin-result" aria-label="Last spin">
              <span className={`pocket pocket-${colourOf(last.settled.pocket)}`}>{last.settled.pocket}</span>
              <strong>{signed(last.settled.net)}</strong>
            </p>
            <ul className="roll-lines">
              {winners.map((x) => <li key={x.id}>{x.label} won {money(x.net)}</li>)}
              {lost.length > 0 && <li>{lost.length === 1 ? `${lost[0].label} lost` : `${lost.length} other bets lost`} {money(-lost.reduce((t, x) => t + x.net, 0))}</li>}
            </ul>
            <div className={last.grade.onPlan ? 'verdict verdict-play' : 'verdict verdict-pass'}>
              <strong>{last.grade.onPlan ? 'On plan' : 'Off plan'}</strong>
              {last.grade.limit && <span>{LIMIT_TEXT[last.grade.limit]}, and the plan was to stop.</span>}
              {changes(last.grade).map((c) => <span key={c}>{c}</span>)}
              {last.grade.extra > 0 && <span>Money bet beyond the plan on that spin: {money(last.grade.extra)}.</span>}
            </div>
          </div>
        )}

        {sb && (
          <p className="small center layout-hint" role="status" aria-label="The plan's next bet">
            {sb.units === 0 ? (raised ? `The stop has risen to ${stopNet === 0 ? 'break-even' : `${money(stopNet ?? 0)} ahead`} and no bet fits above it. The plan says stop here: that much is locked in.` : st.limits.lossLimit > 0 ? 'The system has no bet it can make without going past the stop.' : 'The system has no bet it can make.') : paired ? `The plan's next bet: ${money(totalOf(sb.pattern) / boxes)} on each box (${sysSpot?.label}), ${money(totalOf(sb.pattern))} in all.`
              : `The plan's next bet: ${money(totalOf(sb.pattern))} on ${sysSpot?.label}.`}
            {sb.abandoned && ' The system called for a bet over the maximum or the money left, so that run is abandoned and it restarts at the base bet.'}
            {sb.up && sb.units > 0 && ` Stepped up: this run started ${money(st.system.stepUpAhead ?? 0)} or more ahead, so it uses ${findProgression(st.system.stepUpId ?? st.system.id).name}.`}
            {raised && sb.units > 0 && ` The stop has risen to ${stopNet === 0 ? 'break-even' : `${money(stopNet ?? 0)} ahead`}.`}
            {st.stage.capped && sb.units > 0 && ` That was ${st.system.chaseLimit} losses in a row, the chase limit, so the run is given up and the plan is back at the base bet.`}
          </p>
        )}

        {hit && <p className="notice" role="status">{LIMIT_TEXT[hit]}. The plan says stop here. Any further spin counts as off plan.</p>}

        <p className="field-label on-felt-label">Chip</p>
        <Chips label="Chip" options={machine.chipsCents} value={st.chipCents} onChange={(v) => { update({ chipCents: v }); setRemoving(false); }} format={chipLabel} />
        <p className="field-label on-felt-label">Bet type</p>
        <Chips label="Bet type" options={DOT_MODES.map((m) => m.id)} value={mode} onChange={setMode} format={(id) => DOT_MODES.find((m) => m.id === id)?.name ?? id} />

        <RouletteLayout wheel={w} pattern={st.bets} mode={mode} selected={selected} results={results} onTap={tap} />
        <p className="small center layout-hint">
          {isSystem ? 'After each spin the system’s next bet is placed for you. Tap to add chips of your own.' : 'Bets stay up after each spin, as on the machine. Tap to add chips.'}
        </p>

        <div className="table-actions three">
          <button type="button" className={`btn ghost${removing ? ' active' : ''}`} aria-pressed={removing} onClick={() => setRemoving(!removing)}>{removing ? 'Removing: tap a bet' : 'Remove a bet'}</button>
          <button type="button" className="btn ghost" disabled={total === 0} onClick={() => update({ bets: {} })}>Clear</button>
          <button type="button" className="btn ghost" disabled={now.more.length + now.less.length === 0} onClick={() => update({ bets: { ...planPattern } })}>Back to plan</button>
        </div>

        <div className={`verdict ${now.onPlan ? 'verdict-neutral' : 'verdict-pass'}`} role="status" aria-label="Bets against the plan">
          <strong>{now.more.length + now.less.length === 0 ? 'The bets match the plan' : 'The bets differ from the plan'}</strong>
          {changes(now).map((c) => <span key={c}>{c}</span>)}
        </div>

        {cannotCover ? <p className="notice">The bankroll can no longer cover {isSystem ? 'the base bet' : 'the pattern'}. Start a new session to keep practising.</p>
          : blocked && <p className="notice">{blocked}.</p>}
        <button type="button" className="btn" disabled={!!blocked} onClick={spin}>{hit ? 'Spin anyway' : 'Spin'}</button>
      </Section>

      <Section title="How you are doing">
        <ul className="plain">
          <li>This session: {s.spins} {s.spins === 1 ? 'spin' : 'spins'}, {s.onPlan} on plan</li>
          <li>Result so far: <strong>{signed(net)}</strong> on {money(s.wagered)} bet</li>
          <li>Average for the bets you made: <strong>{signed(-Math.round(s.cost))}</strong></li>
          {s.extra > 0 && <li>Bet beyond the plan: {money(s.extra)}, costing {money(Math.round(s.extraCost))} on average</li>}
        </ul>
        {l && <p className="luck" data-band={l.band}>{LUCK_TEXT[l.band]}</p>}
        {s.history.length > 0 && (
          <>
            <p className="field-label">Last numbers, newest first</p>
            <p className="pocket-row" aria-label="Last numbers">
              {[...s.history].reverse().slice(0, practice.historyShown).map((p, i) => <span key={i} className={`pocket small pocket-${colourOf(p)}`}>{p}</span>)}
            </p>
          </>
        )}
        <p className="muted small">
          The average is what your bets lose in the long run, worked out exactly: the house edge times the money bet. The result is luck around
          that average. The comparison between them is a rough guide, coarser over a few spins. Past numbers say nothing about the next one.
        </p>
        <button type="button" className="btn ghost" onClick={() => restart()}>New session</button>
      </Section>
      </>)}
      <RouletteFooter />
    </Page>
  );
}
