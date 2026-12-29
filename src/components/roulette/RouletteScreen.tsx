import { useMemo, useState } from 'react';
import { percent, toNumber } from '../../craps/frac';
import { analyse, findSpot, remarks, spotMath, wheel, WHEELS, type Spot, type WheelId } from '../../roulette/bets';
import { DOT_MODES, type DotMode } from '../../roulette/layout';
import { sessionRisk } from '../../roulette/session';
import { addSaved, cleanPattern, loadBuilder, loadMachine, loadSaved, playWheel, ROULETTE, saveBuilder, saveSaved, type BuilderState, type Machine, type SavedPattern } from '../../roulette/storage';
import { chipLabel } from '../../roulette/format';
import { MachineSwitch } from './MachineSwitch';
import { money } from '../../planner/math';
import { Chips, Page, Section } from '../common';
import { MoneyInput } from '../planner/MoneyInput';
import { RouletteFooter } from './RouletteHelp';
import { RouletteLayout } from './RouletteLayout';

const signed = (cents: number) => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${money(Math.abs(cents))}`;
const chance = (p: number) => `${(p * 100).toFixed(1)}%`;
const approx = (p: number) => (p > 0 && p < 0.005 ? '< 1%' : `≈ ${Math.round(p * 100)}%`);
const whole = (cents: number) => `${cents < 0 ? '−' : '+'}$${Math.round(Math.abs(cents) / 100).toLocaleString('en-US')}`;
const pocketList = (pockets: string[]) => (pockets.length > 14 ? `${pockets.slice(0, 12).join(', ')} and ${pockets.length - 12} more` : pockets.join(', '));

export function RouletteScreen() {
  const [machine, setMachine] = useState<Machine>(loadMachine);
  const [state, setState] = useState<BuilderState>(() => loadBuilder());
  const [mode, setMode] = useState<DotMode | 'number'>('number');
  const [removing, setRemoving] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [history, setHistory] = useState<BuilderState['pattern'][]>([]);
  const [saved, setSaved] = useState<SavedPattern[]>(loadSaved);
  const [name, setName] = useState('');
  const update = (change: Partial<BuilderState>) => { const next = { ...state, ...change }; setState(next); saveBuilder(next); };
  const w = useMemo(() => playWheel(state.wheelId, state.highPays), [state.wheelId, state.highPays]);
  const highStandard = state.highPays === 1;
  const { builder } = ROULETTE;

  const setPattern = (pattern: BuilderState['pattern']) => { setHistory([...history.slice(-30), state.pattern]); update({ pattern }); };
  const tap = (s: Spot) => {
    setSelected(s.id);
    const now = state.pattern[s.id] ?? 0;
    if (removing) {
      if (now > 0) { const next = { ...state.pattern }; delete next[s.id]; setPattern(next); }
    } else setPattern({ ...state.pattern, [s.id]: now + state.chipCents });
  };
  const undo = () => { if (history.length) { update({ pattern: history[history.length - 1] }); setHistory(history.slice(0, -1)); } };
  const changeWheel = (id: WheelId) => {
    const kept = cleanPattern(state.pattern, id);
    setHistory([]); setSelected(null);
    update({ wheelId: id, pattern: kept });
  };

  const a = useMemo(() => analyse(state.pattern, w), [state.pattern, w]);
  const results = useMemo(() => (a.total > 0 ? new Map(a.byPocket.map((r) => [r.pocket, r.net])) : null), [a]);
  const notes = useMemo(() => remarks(state.pattern, w), [state.pattern, w]);
  const picked = selected ? findSpot(w, selected) : undefined;
  const pickedMath = picked ? spotMath(picked, w) : null;
  const perSpin = -toNumber(a.ev);
  const highEdge = spotMath(findSpot(w, 'high') as Spot, w).edge;
  /** A cost in cents as text; a negative cost is a gain, which only non-standard payouts can produce. */
  const cost = (cents: number) => (cents >= 0 ? money(Math.round(cents)) : `+${money(Math.round(-cents))}`);
  const edgeText = percent(spotMath(findSpot(w, 'red') as Spot, w).edge);
  const betCount = Object.keys(state.pattern).length;
  const spins = state.hours * state.spinsPerHour;
  const risk = useMemo(() => sessionRisk(state.pattern, w, state.bankrollCents, spins, builder.sessions), [state.pattern, w, state.bankrollCents, spins, builder.sessions]);
  // Saved patterns are compared under the same bankroll and session length, each on its own wheel.
  const compared = useMemo(() => saved.map((p) => {
    const pw = playWheel(p.wheelId, p.highPays ?? 1);
    return { p, pw, a: analyse(p.pattern, pw), risk: sessionRisk(p.pattern, pw, state.bankrollCents, spins, builder.sessions) };
  }), [saved, state.bankrollCents, spins, builder.sessions]);
  const keep = () => {
    const next = addSaved(saved, name || `Pattern ${saved.length + 1}`, state.wheelId, state.pattern, `p${Date.now()}`, state.highPays);
    setSaved(next); saveSaved(next); setName('');
  };
  const removeSaved = (id: string) => { const next = saved.filter((p) => p.id !== id); setSaved(next); saveSaved(next); };
  const openSaved = (p: SavedPattern) => { setHistory([]); setSelected(null); update({ wheelId: p.wheelId, pattern: { ...p.pattern }, highPays: p.highPays ?? 1 }); window.scrollTo(0, 0); };

  return (
    <Page title="Roulette bets">
      <Section title="Your wheel">
        <p className="muted small">Count the green pockets on the machine or table. That decides the house edge more than any pattern of bets.</p>
        <Chips label="Wheel" options={WHEELS.map((x) => x.id)} value={state.wheelId} onChange={changeWheel} format={(id) => `${wheel(id).label} (${wheel(id).short})`} />
        <p className="small">House edge on this wheel: <strong>{edgeText}</strong> of everything you bet.</p>
        <p className="field-label">The 19–36 box pays</p>
        <Chips
          label="The 19–36 box pays" options={builder.highPaysChoices} value={state.highPays} onChange={(v) => update({ highPays: v })}
          format={(v) => (v === 1 ? '1 to 1 (standard)' : `${v} to 1`)}
        />
        {!highStandard && (
          <p className="notice">
            At {state.highPays} to 1 the 19–36 box would favour the player by {percent({ n: -highEdge.n, d: highEdge.d })}. No casino offers that on
            purpose, so the label most likely reads “{state.highPays} for 1” (which is {state.highPays - 1} to 1) or belongs to another box. Check with
            a $1 bet before relying on any figure below.
          </p>
        )}
      </Section>

      <Section title="Build a pattern" felt>
        <MachineSwitch onFelt value={machine} onChange={(m) => { setMachine(m); update({ chipCents: m.defaultChipCents }); setRemoving(false); }} />
        <p className="field-label on-felt-label">Chip</p>
        <Chips label="Chip" options={machine.chipsCents} value={state.chipCents} onChange={(v) => { update({ chipCents: v }); setRemoving(false); }} format={chipLabel} />
        <p className="field-label on-felt-label">Bet type</p>
        <Chips label="Bet type" options={DOT_MODES.map((m) => m.id)} value={mode} onChange={setMode} format={(id) => DOT_MODES.find((m) => m.id === id)?.name ?? id} />
        <p className="small center layout-hint">{DOT_MODES.find((m) => m.id === mode)?.about}</p>

        <RouletteLayout wheel={w} pattern={state.pattern} mode={mode} selected={selected} results={results} onTap={tap} />
        {results && <p className="small center layout-hint">The small figure in each number is what the whole pattern wins or loses, in dollars, if that number comes up.</p>}

        <div className="table-actions three">
          <button type="button" className={`btn ghost${removing ? ' active' : ''}`} aria-pressed={removing} onClick={() => setRemoving(!removing)}>{removing ? 'Removing: tap a bet' : 'Remove a bet'}</button>
          <button type="button" className="btn ghost" disabled={history.length === 0} onClick={undo}>Undo</button>
          <button type="button" className="btn ghost" disabled={betCount === 0} onClick={() => setPattern({})}>Clear all</button>
        </div>

        {picked && pickedMath && (
          <div className="area-panel" role="region" aria-label="Selected bet">
            <h3>{picked.label}</h3>
            <p className="area-facts">
              Pays {picked.pays} to 1 · wins on {picked.pockets.length} of {w.pockets.length} pockets ({percent(pickedMath.win, 1)}) · house edge {percent(pickedMath.edge)}
            </p>
            <p className="small">{state.pattern[picked.id] ? `${money(state.pattern[picked.id])} on it.` : 'Nothing on it.'}</p>
          </div>
        )}
      </Section>

      {a.total === 0 ? (
        <Section title="What the pattern does">
          <p className="muted">Tap the layout to place bets. The result on every pocket, the chance of a winning spin and the average cost appear here.</p>
        </Section>
      ) : (
        <>
          <Section title="What the pattern does">
            <div className="craps-figures roulette-figures">
              <div><strong>{money(a.total)}</strong><span>Bet per spin</span></div>
              <div><strong>{chance(toNumber(a.win))}</strong><span>Spins that win</span></div>
              <div><strong>{cost(perSpin)}</strong><span>{perSpin >= 0 ? 'Average loss per spin' : 'Average gain per spin'}</span></div>
            </div>
            <table className="paytable outcome-table">
              <thead><tr><th>Result</th><th>Pockets</th><th>Chance</th></tr></thead>
              <tbody>
                {a.groups.map((g) => (
                  <tr key={g.net}>
                    <td className={g.net > 0 ? 'pos' : g.net < 0 ? 'neg' : ''}><strong>{signed(g.net)}</strong><small>{pocketList(g.pockets)}</small></td>
                    <td className="num">{g.pockets.length}</td>
                    <td className="num">{chance(toNumber(g.chance))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="plain small">
              <li>{betCount} {betCount === 1 ? 'bet' : 'bets'} covering {a.covered} of {w.pockets.length} pockets</li>
              <li>Best spin {signed(a.best)}, worst spin {signed(a.worst)}</li>
              <li>House edge on the whole pattern: {percent(a.edge)}</li>
              {toNumber(a.level) > 0 && <li>Spins that break even: {chance(toNumber(a.level))}</li>}
            </ul>
            {notes.map((n) => <p key={n} className="notice">{n}</p>)}
          </Section>

          <Section title="Cost and session risk">
            <p className="field-label">Bankroll for the session</p>
            <MoneyInput label="Roulette bankroll" initial={state.bankrollCents} onChange={(c) => update({ bankrollCents: c ?? 0 })} />
            <p className="field-label">Spins per hour</p>
            <Chips label="Spins per hour" options={builder.spinsPerHourChoices} value={state.spinsPerHour} onChange={(v) => update({ spinsPerHour: v })} />
            <p className="field-label">Hours</p>
            <Chips label="Hours" options={builder.hoursChoices} value={state.hours} onChange={(v) => update({ hours: v })} format={(v) => `${v} h`} />
            <p>
              At {state.spinsPerHour} spins an hour this pattern {perSpin >= 0 ? 'costs' : 'gains'} about <strong>{money(Math.round(Math.abs(perSpin) * state.spinsPerHour))}</strong> an
              hour on average, with {money(a.total * state.spinsPerHour)} bet.
            </p>
            {risk && (
              <>
                <div className="craps-figures">
                  <div className={risk.bustChance >= builder.thinBustChance ? 'figure-warn' : ''}><strong>{approx(risk.bustChance)}</strong><span>Run out early</span></div>
                  <div><strong>{whole(risk.p10)} to {whole(risk.p90)}</strong><span>Typical swing</span></div>
                  <div><strong>{approx(risk.aheadChance)}</strong><span>Finish ahead</span></div>
                </div>
                <p className="small">
                  Over {spins} spins with {money(state.bankrollCents)}: the full session {risk.fullCost >= 0 ? 'costs' : 'gains'} {money(Math.round(Math.abs(risk.fullCost)))} on average. "Run out early"
                  means the bankroll could no longer cover the whole pattern before the last spin.
                </p>
              </>
            )}
            <p className="muted small">
              Pace is your own estimate; a machine can spin much faster than a table. The cost is exact. The three figures above come
              from {builder.sessions.toLocaleString('en-US')} simulated sessions and are estimates. Typical swing is the range 8 sessions in 10 end inside.
            </p>
          </Section>
        </>
      )}

      <Section title="Saved patterns">
        {a.total > 0 && (
          <div className="save-row">
            <input aria-label="Pattern name" placeholder="Name this pattern" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <button type="button" className="btn secondary" onClick={keep}>Save</button>
          </div>
        )}
        {compared.length === 0 ? <p className="muted">Save a pattern to compare it with others under the same bankroll and session length.</p> : (
          <>
            <p className="muted small">Each compared over {spins} spins with {money(state.bankrollCents)}. Saving under an existing name replaces it.</p>
            {compared.map(({ p, pw, a: pa, risk: pr }) => (
              <div key={p.id} className="saved-pattern" data-pattern={p.name}>
                <h3>{p.name} <small>{pw.label}{p.highPays && p.highPays !== 1 ? ` · 19–36 pays ${p.highPays} to 1` : ''}</small></h3>
                <div className="craps-figures four">
                  <div><strong>{money(pa.total)}</strong><span>Per spin</span></div>
                  <div><strong>{chance(toNumber(pa.win))}</strong><span>Spins win</span></div>
                  <div><strong>{cost(-toNumber(pa.ev) * state.spinsPerHour)}</strong><span>{toNumber(pa.ev) <= 0 ? 'Cost per hour' : 'Gain per hour'}</span></div>
                  <div className={pr && pr.bustChance >= builder.thinBustChance ? 'figure-warn' : ''}><strong>{pr ? approx(pr.bustChance) : '–'}</strong><span>Run out</span></div>
                </div>
                <p className="small">Worst spin {signed(pa.worst)}, best {signed(pa.best)}{pr ? `. Typical session ${whole(pr.p10)} to ${whole(pr.p90)}` : ''}.</p>
                <div className="table-actions">
                  <button type="button" className="btn secondary" onClick={() => openSaved(p)}>Open on the layout</button>
                  <button type="button" className="btn secondary" onClick={() => removeSaved(p.id)}>Delete</button>
                </div>
              </div>
            ))}
          </>
        )}
      </Section>

      <RouletteFooter />
    </Page>
  );
}
