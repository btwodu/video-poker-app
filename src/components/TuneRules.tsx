import { useState } from 'react';
import { setParam, tuningFor } from '../slots/tuning';
import type { FixedValue, SlotConfig, TunableParam, Tuning } from '../slots/types';
import { Page, Section } from './common';
import { SlotInput } from './SlotInput';

const show = (v: FixedValue | undefined): string => (v === null || v === undefined ? 'Off' : String(v));

/** One parameter: adjust a draft with the usual control, then apply it as a single versioned change. */
function Param({ param: p, value, overridden, sourced, onChange }: {
  param: TunableParam; value: FixedValue; overridden: boolean; sourced: SlotConfig; onChange: (to: FixedValue | undefined) => void;
}) {
  const [draft, setDraft] = useState<number>(typeof value === 'number' ? value : p.min);
  return (
    <Section title={p.label}>
      <p className="lead">Now: {show(value)}{overridden ? ' — your override' : ''}</p>
      <p className="muted small">Sourced: {show(sourced.fixed[p.key])}. {sourced.source[p.key] ?? ''}</p>
      {value === null && p.nullable && <p className="notice">Off. Pick a value and apply it to turn this condition on.</p>}
      <SlotInput
        field={{ key: p.key, label: p.label, min: p.min, max: p.max, step: p.step, coarseStep: p.coarseStep, choices: p.choices }}
        value={draft} onChange={setDraft}
      />
      {p.help && <p className="muted small">{p.help}</p>}
      <button type="button" className="btn" disabled={draft === value} onClick={() => onChange(draft)}>Set to {draft}</button>
      {p.nullable && value !== null && (
        <button type="button" className="btn ghost" onClick={() => onChange(null)}>Turn off</button>
      )}
      {overridden && (
        <button type="button" className="btn ghost" onClick={() => onChange(undefined)}>Reset to sourced</button>
      )}
    </Section>
  );
}

/** Change a slot game's strategy parameters in the app. Every change is versioned and kept in a history. */
export function TuneRules({ sourced, tuning, onTuning, onBack }: {
  sourced: SlotConfig; tuning: Tuning; onTuning: (t: Tuning) => void; onBack: () => void;
}) {
  const game = tuningFor(tuning, sourced.id);
  const params = sourced.tunable ?? [];
  const [note, setNote] = useState('');
  const effective = (p: TunableParam): FixedValue => (p.key in game.values ? game.values[p.key] : (sourced.fixed[p.key] ?? null));
  const change = (p: TunableParam, to: FixedValue | undefined) => onTuning(setParam(tuning, sourced, p.key, to, note));

  return (
    <Page title="Tune rules">
      <Section title={sourced.name}>
        <p>
          Rules version {game.version}. A value you set here is your own number, not a published one; the game screen
          labels it “Your override”. Each change is saved when you set it.
        </p>
        <label className="field">
          <span>Why (optional, attached to your next change)</span>
          <input aria-label="Note" value={note} placeholder="e.g. testing 1450 on the Bank C cabinet" onChange={(e) => setNote(e.target.value)} />
        </label>
        <button type="button" className="btn" onClick={onBack}>Back to {sourced.name}</button>
      </Section>

      {params.map((p) => (
        <Param
          key={`${p.key}-${game.version}`} param={p} value={effective(p)} overridden={p.key in game.values}
          sourced={sourced} onChange={(to) => change(p, to)}
        />
      ))}

      {game.history.length > 0 && (
        <Section title="Change history">
          <ul className="plain small">
            {[...game.history].reverse().map((h, i) => (
              <li key={`${h.ts}-${i}`}>
                {new Date(h.ts).toLocaleString()} · {h.key}: {show(h.from)} to {show(h.to)}{h.note ? ` · ${h.note}` : ''}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </Page>
  );
}
