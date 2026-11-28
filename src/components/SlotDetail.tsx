import { useMemo, useState } from 'react';
import { applyTuning, isTuned, readTuning, tuningFor, writeTuning } from '../slots/tuning';
import { Currency, SlotInput } from './SlotInput';
import { TuneRules } from './TuneRules';
import type { GoalId } from '../data/types';
import { targetPreference } from '../games/preference';
import { affectsLabel, applyIdentity, currentAnswer, identityFor, readIdentity, writeIdentity } from '../slots/identity';
import { appendLog, rulesSnapshot } from '../slots/log';
import { slotModule } from '../slots/registry';
import {
  isExit, type Identity, type IdentifyOption, type IdentifyQuestion, type Inputs, type SlotConfig, type Tuning, type Verdict,
} from '../slots/types';
import { load, save } from '../storage/store';
import { Badge, Page, Section } from './common';

export function SlotDetail({ game: sourced, goal }: { game: SlotConfig; goal: GoalId }) {
  const [tuning, setTuningState] = useState<Tuning>(readTuning);
  const [tuneOpen, setTuneOpen] = useState(false);
  const [identity, setIdentityState] = useState<Identity>(readIdentity);
  // Precedence: sourced config, then cabinet answers, then the player's overrides.
  const game = useMemo(() => applyTuning(applyIdentity(sourced, identity), tuning), [sourced, identity, tuning]);
  const tuned = isTuned(tuning, sourced.id);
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
  const answer = (question: IdentifyQuestion, option: IdentifyOption) => {
    const next = { ...identity, [question.key]: option.label };
    setIdentityState(next); writeIdentity(next); setVerdict(null);
    if (option.selects && option.selects !== sourced.id) window.location.hash = `#/game/${option.selects}`;
  };
  const log = (v: Verdict | null, event?: string) => appendLog({
    ts: new Date().toISOString(), game: sourced.id, bet, inputs: { ...inputs }, identity: identityFor(sourced, identity),
    verdict: v?.status ?? 'PASS', thesis: v?.status === 'QUALIFIES' ? v.thesis : undefined,
    event, afterEvent, rules: rulesSnapshot(sourced, tuning),
  });
  const evaluate = () => { const v = module.evaluate(inputs, game, bet); setVerdict(v); log(v); };
  const exitEvent = (event: string) => { log(verdict, event); setAfterEvent(true); setVerdict(null); };
  const reset = () => { setInputs(blank()); setVerdict(null); setAfterEvent(false); };
  // New rules mean a fresh evaluation, not the tail of an earlier thesis.
  const setTuning = (next: Tuning) => { setTuningState(next); writeTuning(next); setVerdict(null); setAfterEvent(false); };

  if (tuneOpen) {
    return <TuneRules sourced={sourced} tuning={tuning} onTuning={setTuning} onBack={() => setTuneOpen(false)} />;
  }

  return (
    <Page title={game.name}>
      {(sourced.identify?.length ?? 0) > 0 && (
        <Section title="Confirm the cabinet">
          {sourced.identify!.map((q) => (
            <div key={q.key} className="slot-field">
              <p className="label">{q.question} <span className="small">({affectsLabel(q.affects)})</span></p>
              <div className="chips" role="radiogroup" aria-label={q.question}>
                {q.options.map((o) => {
                  const on = currentAnswer(sourced, q, identity) === o.label;
                  return (
                    <button type="button" key={o.label} role="radio" aria-checked={on} className={on ? 'chip on' : 'chip'} onClick={() => answer(q, o)}>
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </Section>
      )}

      <Section title="1 · Fixed">
        <ul className="plain">
          {module.fixedPanel(game, bet).map((line) => <li key={line}>{line}</li>)}
        </ul>
        {tuned && (
          <p className="notice">
            Your own rules are in effect (version {tuningFor(tuning, sourced.id).version}). Overridden values are your
            numbers, not published ones.
          </p>
        )}
        <Badge pref={targetPreference(game, goal)} />
        {(sourced.tunable?.length ?? 0) > 0 && (
          <button type="button" className="btn secondary" onClick={() => setTuneOpen(true)}>Tune rules</button>
        )}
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
        <button type="button" className="btn" onClick={evaluate}>Evaluate</button>

        {verdict?.status === 'QUALIFIES' && (
          <div className="verdict verdict-play">
            <strong>QUALIFIES</strong>
            <span>{verdict.thesis}</span>
            {verdict.others.length > 0 && <span>Also qualifying: {verdict.others.join('; ')}</span>}
            <span>
              {tuned
                ? 'Qualifies under your own rules, which include values that are not published. Exact edge unknown; not a guarantee of a win.'
                : 'Qualifies under the published rule. Exact edge unknown; not a guarantee of a win.'}
            </span>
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
              <button type="button" key={event} className="option" onClick={() => exitEvent(event)}>{event}</button>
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
