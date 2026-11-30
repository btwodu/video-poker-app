import { useRef, useState } from 'react';
import { buildExport, importData, sessionsCsv, shareOrDownload } from '../../planner/exportData';
import { denominationLabel, money } from '../../planner/math';
import { PLANNER } from '../../planner/profiles';
import type { SavedSession } from '../../planner/session';
import { allGameStats, intervalLabel, observedReady } from '../../planner/stats';
import { loadSessions, saveSessions } from '../../planner/storage';
import { Page, Section } from '../common';
import { PlannerFooter } from './PlannerFooter';

const pay = (multiple: number | null) => (multiple === null ? '–' : `${multiple.toFixed(1)}×`);
const today = () => new Date().toISOString().slice(0, 10);

function SessionCard({ session, onDelete }: { session: SavedSession; onDelete: () => void }) {
  return (
    <div className="observation">
      <div className="observation-head">
        <strong>{session.game}</strong>
        <span className="muted small">{new Date(session.startedAt).toLocaleString()}</span>
      </div>
      <p className={session.net >= 0 ? 'session-net ahead' : 'session-net behind'}>
        {session.net >= 0 ? '+' : ''}{money(session.net)} <span className="muted small">in {money(session.cashIn)}, out {money(session.cashOut)}</span>
      </p>
      <p className="small">
        {session.goal === 'last' ? 'Last until a bonus' : 'Bonus shots'} · {denominationLabel(session.denomination)} × {session.credits} credits
        (×{session.multiplier}) = {money(session.totalBet)} a spin · ≈ {session.estimatedSpins} spins
      </p>
      {(session.casino || session.machineNumber) && (
        <p className="small muted">{[session.casino, session.machineNumber && `machine ${session.machineNumber}`].filter(Boolean).join(' · ')}</p>
      )}
      {session.bonuses.length === 0 ? <p className="small muted">No bonus.</p> : (
        <ul className="plain small">
          {session.bonuses.map((b, i) => (
            <li key={i}>Bonus {i + 1}: after ≈ {b.spinsSincePrevious} spins, won {money(b.win)} ({pay(b.win / b.bet)} the bet)</li>
          ))}
        </ul>
      )}
      {session.replans.length > 0 && <p className="small muted">Bet changed {session.replans.length} time{session.replans.length > 1 ? 's' : ''}.</p>}
      {session.betNote && <p className="small muted">Bet note: {session.betNote}</p>}
      {session.notes && <p className="small muted">Notes: {session.notes}</p>}
      <button type="button" className="btn ghost" onClick={onDelete}>Delete</button>
    </div>
  );
}

export function LogScreen() {
  const [sessions, setSessions] = useState(loadSessions);
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const stats = allGameStats(sessions);

  const remove = (id: string) => {
    if (!window.confirm('Delete this session from the log? Export first if you want to keep it.')) return;
    const next = sessions.filter((s) => s.id !== id);
    setSessions(next); saveSessions(next);
  };
  const share = (name: string, text: string, type: string) => { shareOrDownload(name, text, type).catch(() => { /* share sheet dismissed */ }); };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    const result = importData(await file.text());
    setMessage(result.ok
      ? `Imported ${result.sessions} session${result.sessions === 1 ? '' : 's'}, ${result.profiles} profile${result.profiles === 1 ? '' : 's'} and ${result.observations} diary entr${result.observations === 1 ? 'y' : 'ies'}.`
      : `Nothing was imported. ${result.error}`);
    if (result.ok) setSessions(loadSessions());
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <Page title="Log and learn">
      <Section title="By game">
        {stats.length === 0 && <p className="muted">No sessions logged yet. End a session to add one.</p>}
        {stats.map((g) => (
          <div className="observation" key={g.profileId}>
            <div className="observation-head">
              <strong>{g.game}</strong>
              <span className="muted small">{g.sessions} session{g.sessions === 1 ? '' : 's'}</span>
            </div>
            <dl className="facts stats">
              <div><dt>Spins logged</dt><dd>≈ {g.totalSpins.toLocaleString('en-US')}</dd></div>
              <div><dt>Bonuses (k)</dt><dd>{g.bonuses}</dd></div>
              <div><dt>Observed bonus</dt><dd>{intervalLabel(g)}</dd></div>
              <div><dt>Bonus pay</dt><dd>mean {pay(g.meanPay)}, median {pay(g.medianPay)} the bet</dd></div>
              <div><dt>Result</dt><dd>{g.net >= 0 ? '+' : ''}{money(g.net)}</dd></div>
            </dl>
            <p className="small muted">
              {observedReady(g)
                ? 'Enough bonuses to use these in place of the defaults: switch them on from the Plan screen.'
                : `The Plan screen offers these in place of the defaults once ${PLANNER.observedMinBonuses} bonuses are logged (${g.bonuses} so far).`}
            </p>
          </div>
        ))}
        <p className="small muted">
          Spin counts come from the timer and pace buttons, so they are estimates. The ± figure reflects only the number of
          bonuses seen; the real uncertainty is larger.
        </p>
      </Section>

      <Section title="Export and import">
        <button type="button" className="btn" onClick={() => share(`rule-book-planner-${today()}.json`, JSON.stringify(buildExport(), null, 2), 'application/json')}>Export all data (JSON)</button>
        <button type="button" className="btn secondary" disabled={sessions.length === 0} onClick={() => share(`rule-book-sessions-${today()}.csv`, sessionsCsv(sessions), 'text/csv')}>Export sessions (CSV)</button>
        <button type="button" className="btn secondary" onClick={() => fileInput.current?.click()}>Import from a JSON export</button>
        <input ref={fileInput} type="file" accept="application/json,.json" aria-label="Import file" hidden onChange={(e) => { void onFile(e.target.files?.[0]); }} />
        {message && <p className="notice" role="status">{message}</p>}
        <p className="small muted">
          The JSON file holds sessions, game profiles, settings and the diary. Importing merges by item: anything in the file
          replaces the copy on this device with the same id, and nothing else is removed. Data lives only on this device, so
          an export is your only backup.
        </p>
      </Section>

      <Section title={`Sessions (${sessions.length})`}>
        {sessions.length === 0 && <p className="muted">Nothing logged yet.</p>}
        {[...sessions].reverse().map((s) => <SessionCard key={s.id} session={s} onDelete={() => remove(s.id)} />)}
        <a className="btn ghost" href="#/log">Open the free-text diary</a>
      </Section>
      <PlannerFooter />
    </Page>
  );
}
