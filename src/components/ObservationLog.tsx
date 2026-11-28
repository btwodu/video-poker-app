import { useState } from 'react';
import { GAMES } from '../data';
import { loadObservations, saveObservations, type Observation } from '../storage/store';
import { clearLog, exportBundle, readLog } from '../slots/log';
import { Page, Section } from './common';

const FIELDS: { key: keyof Observation; label: string; placeholder: string }[] = [
  { key: 'casino', label: 'Casino', placeholder: '' },
  { key: 'machine', label: 'Machine / location', placeholder: 'Bank by the bar, seat 3' },
  { key: 'denomination', label: 'Denomination', placeholder: '25¢' },
  { key: 'bet', label: 'Bet per deal', placeholder: '$12.50' },
  { key: 'paytable', label: 'Paytable', placeholder: '9/6' },
  { key: 'state', label: 'Persistent state seen', placeholder: 'Next 24 / two 37 / three 45' },
  { key: 'outcome', label: 'Outcome', placeholder: '+$40 after 3 deals' },
  { key: 'notes', label: 'Notes', placeholder: '' },
];

const blank = () => ({
  game: GAMES[0].name, casino: '', machine: '', denomination: '', bet: '', paytable: '', state: '', outcome: '', notes: '',
});

/** Automatic record of slot evaluations and exit events, newest first, with export. */
function SlotLog() {
  const [entries, setEntries] = useState(readLog);
  const name = (id: string) => GAMES.find((g) => g.id === id)?.name ?? id;
  const clear = () => {
    if (window.confirm(`Delete all ${entries.length} slot log entries? Export first if you want them.`)) { clearLog(); setEntries([]); }
  };
  return (
    <Section title={`Slot evaluations (${entries.length})`}>
      <p className="muted small">
        Added automatically each time you evaluate a slot or tap an exit event, with the rules version in effect.
        Stored only on this device.
      </p>
      <button type="button" className="btn" onClick={() => { exportBundle().catch(() => { /* share sheet dismissed */ }); }}>
        Export JSON
      </button>
      <p className="muted small">The export holds this log, your rule overrides with their history, your cabinet answers, and the diary below.</p>
      {entries.length > 0 && <button type="button" className="btn ghost" onClick={clear}>Clear slot log</button>}
      {[...entries].reverse().map((e, i) => (
        <div className="observation" key={`${e.ts}-${i}`}>
          <div className="observation-head">
            <strong>{name(e.game)}</strong>
            <span className="muted small">{new Date(e.ts).toLocaleString()}</span>
          </div>
          <p className="small">
            {e.event ? `Tapped: ${e.event}` : e.verdict.replace('_', ' ')}
            {e.thesis && !e.event ? ` (${e.thesis})` : ''}{e.afterEvent && !e.event ? ' after event' : ''}
          </p>
          <p className="small muted">
            Bet ${e.bet.toFixed(2)} · {Object.entries(e.inputs).map(([k, v]) => `${k} ${v}`).join(', ')}
          </p>
          <p className="small muted">
            rules v{e.rules.version}{Object.values(e.identity ?? {}).length > 0 ? ` · ${Object.values(e.identity).join(', ')}` : ''}
          </p>
        </div>
      ))}
    </Section>
  );
}

export function ObservationLog() {
  const [list, setList] = useState<Observation[]>(loadObservations);
  const [draft, setDraft] = useState(blank);
  const update = (next: Observation[]) => { setList(next); saveObservations(next); };

  const add = () => {
    update([{ ...draft, id: String(Date.now()), time: new Date().toISOString() }, ...list]);
    setDraft({ ...blank(), casino: draft.casino, game: draft.game });
  };

  return (
    <Page title="Log">
      <SlotLog />
      <Section title="Record what you saw">
        <p className="muted small">
          Stored only on this device. Observations are a diary — they never change the app's rules or recommendations.
        </p>
        <label className="field">
          <span>Game</span>
          <select value={draft.game} onChange={(e) => setDraft({ ...draft, game: e.target.value })}>
            {GAMES.map((g) => <option key={g.id}>{g.name}</option>)}
            <option>Other</option>
          </select>
        </label>
        {FIELDS.map((f) => (
          <label className="field" key={f.key}>
            <span>{f.label}</span>
            <input value={draft[f.key as keyof typeof draft]} placeholder={f.placeholder} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
          </label>
        ))}
        <button type="button" className="btn" onClick={add}>Save observation</button>
      </Section>

      <Section title={`Saved (${list.length})`}>
        {list.length === 0 && <p className="muted">Nothing recorded yet.</p>}
        {list.map((o) => (
          <div className="observation" key={o.id}>
            <div className="observation-head">
              <strong>{o.game}</strong>
              <span className="muted small">{new Date(o.time).toLocaleString()}</span>
            </div>
            {FIELDS.filter((f) => o[f.key]).map((f) => (
              <p key={f.key} className="small"><span className="muted">{f.label}:</span> {o[f.key]}</p>
            ))}
            <button type="button" className="btn ghost" onClick={() => update(list.filter((x) => x.id !== o.id))}>Delete</button>
          </div>
        ))}
      </Section>
    </Page>
  );
}
