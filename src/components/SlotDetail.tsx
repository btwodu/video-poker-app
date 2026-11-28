import { useMemo, useState } from 'react';
import type { GoalId } from '../data/types';
import { targetPreference } from '../games/preference';
import { slotModule } from '../slots/registry';
import { isExit, type InputField, type Inputs, type SlotConfig, type Verdict } from '../slots/types';
import { load, save } from '../storage/store';
import { Badge, Page, Section } from './common';

/** Dollar entry: the player types exactly what the cabinet shows. */
function Currency({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '');
  return (
    <div className="currency">
      <span aria-hidden="true">$</span>
      <input
        aria-label={label} inputMode="decimal" placeholder="0.00" value={text}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/[^0-9.]/g, '');
          setText(cleaned);
          const n = Number(cleaned);
          onChange(Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);
        }}
      />
    </div>
  );
}

/** One input, with the control matched to its range: buttons, slider with fine controls, or dollars. */
function SlotInput({ field, value, onChange }: { field: InputField; value: number; onChange: (v: number) => void }) {
  const step = field.step ?? 1;
  const count = Math.round((field.max - field.min) / step) + 1;
  const widget = field.widget ?? (field.choices || count <= 12 ? 'buttons' : 'slider_fine');
  const clamp = (v: number) => Math.min(field.max, Math.max(field.min, v));

  if (widget === 'currency') return <Currency label={field.label} value={value} onChange={onChange} />;
  if (widget === 'buttons') {
    const choices = field.choices ?? Array.from({ length: count }, (_, i) => ({ value: field.min + i * step, label: String(field.min + i * step) }));
    return (
      <div className="chips" role="group" aria-label={field.label}>
        {choices.map((c) => (
          <button type="button" key={c.value} className={c.value === value ? 'chip on' : 'chip'} onClick={() => onChange(c.value)}>{c.label}</button>
        ))}
      </div>
    );
  }
  return (
    <div className="slider-fine">
      <input
        type="range" aria-label={`${field.label} (coarse)`} min={field.min} max={field.max} step={field.coarseStep ?? step}
        value={value} onChange={(e) => onChange(clamp(Number(e.target.value)))}
      />
      <div className="stepper">
        <button type="button" aria-label={`Decrease ${field.label}`} onClick={() => onChange(clamp(value - step))}>−</button>
        <input
          aria-label={field.label} inputMode="numeric" pattern="[0-9]*" value={value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange(clamp(Number(e.target.value.replace(/\D/g, '')) || field.min))}
        />
        <button type="button" aria-label={`Increase ${field.label}`} onClick={() => onChange(clamp(value + step))}>+</button>
      </div>
    </div>
  );
}

export function SlotDetail({ game, goal }: { game: SlotConfig; goal: GoalId }) {
  const module = slotModule(game);
  const fields = useMemo(() => module.inputs(game), [module, game]);
  const blank = (): Inputs => Object.fromEntries(fields.map((f) => [f.key, f.min]));
  const betKey = `slotbet.${game.id}`;

  const [bet, setBetState] = useState<number>(() => load(betKey, game.defaultBet));
  const [inputs, setInputs] = useState<Inputs>(blank);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [afterEvent, setAfterEvent] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const derived = module.derived?.(inputs, game, bet) ?? [];
  const exited = isExit(afterEvent, verdict);

  const setBet = (b: number) => {
    setBetState(b); save(betKey, b); setVerdict(null);
    // State is kept per bet unless the config says otherwise, so a new bet means a new observation.
    if (game.fixed.state_per_bet !== false) { setInputs(blank()); setAfterEvent(false); }
  };
  const setInput = (key: string, value: number) => { setInputs({ ...inputs, [key]: value }); setVerdict(null); };
  const exitEvent = () => { setAfterEvent(true); setVerdict(null); };
  const reset = () => { setInputs(blank()); setVerdict(null); setAfterEvent(false); };

  return (
    <Page title={game.name}>
      <Section title="1 · Fixed">
        <ul className="plain">
          {module.fixedPanel(game, bet).map((line) => <li key={line}>{line}</li>)}
        </ul>
        <Badge pref={targetPreference(game, goal)} />
        <button type="button" className="btn ghost" onClick={() => setShowSources(!showSources)}>
          {showSources ? 'Hide sources' : 'Show sources'}
        </button>
        {showSources && (
          <>
            <ul className="plain small">
              {Object.entries(game.source).map(([key, text]) => <li key={key}><strong>{key}:</strong> {text}</li>)}
            </ul>
            <p className="muted small">{game.origin}</p>
          </>
        )}
      </Section>

      <Section title="2 · Current">
        <div className="state-input">
          <div><span>Bet per spin</span><span className="muted small">The exact total wager shown on the cabinet.</span></div>
          <Currency key={`bet-${game.id}`} label="Bet per spin" value={bet} onChange={(v) => v > 0 && setBet(v)} />
        </div>
        {afterEvent && <p className="notice">Re-enter what the machine shows now, then evaluate again.</p>}
        {fields.map((field) => (
          <div key={field.key} className="slot-field">
            <p className="label">{field.label}</p>
            <SlotInput key={`${field.key}-${afterEvent}`} field={field} value={inputs[field.key]} onChange={(v) => setInput(field.key, v)} />
            {field.help && <p className="muted small">{field.help}</p>}
          </div>
        ))}
        {derived.map((line) => <p key={line} className="muted small">{line}</p>)}
        <button type="button" className="btn" onClick={() => setVerdict(module.evaluate(inputs, game, bet))}>Evaluate</button>

        {verdict?.status === 'QUALIFIES' && (
          <div className="verdict verdict-play">
            <strong>QUALIFIES</strong>
            <span>{verdict.thesis}</span>
            {verdict.others.length > 0 && <span>Also qualifying: {verdict.others.join('; ')}</span>}
            <span>Qualifies under the published rule. Exact edge unknown; not a guarantee of a win.</span>
          </div>
        )}
        {verdict?.status === 'PASS' && !exited && (
          <div className="verdict verdict-pass"><strong>PASS</strong><span>{verdict.reason}</span></div>
        )}
        {verdict?.status === 'NO_RULE' && (
          <div className="verdict verdict-unknown"><strong>NO RULE</strong><span>{verdict.reason}</span></div>
        )}
      </Section>

      {verdict?.status === 'QUALIFIES' && (
        <Section title="3 · Exit">
          <div className="verdict verdict-neutral">
            <strong>PLAY UNTIL {verdict.playUntil.toUpperCase()}</strong>
            <span>When that happens, tap the event below, re-enter the state and evaluate again.</span>
          </div>
          <div className="options">
            {module.exitEvents.map((event) => (
              <button type="button" key={event} className="option" onClick={exitEvent}>{event}</button>
            ))}
          </div>
        </Section>
      )}
      {exited && verdict && verdict.status !== 'QUALIFIES' && (
        <Section title="3 · Exit">
          <div className="verdict verdict-pass">
            <strong>EXIT</strong>
            <span>The thesis is over: {verdict.reason}.</span>
          </div>
          <button type="button" className="btn ghost" onClick={reset}>Start a new observation</button>
        </Section>
      )}
    </Page>
  );
}
