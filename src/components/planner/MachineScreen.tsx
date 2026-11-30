import { useEffect, useState } from 'react';
import { approxPercent, denominationLabel, money, type Cents } from '../../planner/math';
import { buildGrid, type Cell } from '../../planner/plan';
import { PLANNER } from '../../planner/profiles';
import {
  adjustSpins, canRaiseBet, dismissDecision, endSession, nextShot, pauseTimer, recordBonus, replan,
  setPace, startTimer, updateBalance, view, type ActiveSession, type Status,
} from '../../planner/session';
import { loadActive, loadSessions, saveActive, saveSessions } from '../../planner/storage';
import { Page, Section } from '../common';
import { MoneyInput } from './MoneyInput';
import { PlannerFooter } from './PlannerFooter';

const STATUS_CLASS: Record<Status, string> = {
  CONTINUE: 'verdict-play',
  'LOWER BET OR LEAVE': 'verdict-pass',
  'SESSION OVER': 'verdict-pass',
  'CASH OUT': 'verdict-play',
  'SHOT BUDGET GONE': 'verdict-neutral',
};

type Mode = 'main' | 'bonus' | 'balance' | 'end' | 'replan';

/** Re-render once a second while the timer runs, so the spin estimate and readout stay live. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return running ? now : Date.now();
}

export function MachineScreen() {
  const [session, setSessionState] = useState<ActiveSession | null>(loadActive);
  const [mode, setMode] = useState<Mode>('main');
  const now = useNow(session?.timer.runningSince != null);
  const setSession = (next: ActiveSession | null) => { setSessionState(next); saveActive(next); };

  if (!session) {
    return (
      <Page title="At the machine">
        <Section title="No session running">
          <p>Plan a session first; the bet and exit rules are locked when it starts.</p>
          <a className="btn" href="#/planner">Plan a session</a>
        </Section>
        <PlannerFooter />
      </Page>
    );
  }

  const { plan, checklist } = session;
  const v = view(session, now);
  const discard = () => { if (window.confirm('Discard this session without saving it?')) setSession(null); };

  const banner = (
    <Section title="Locked bet">
      <div className="verdict verdict-neutral locked-bet">
        <strong>{money(plan.bet)} a spin</strong>
        <span>{denominationLabel(plan.denomination)} × {plan.credits} credits · {plan.profile.name}</span>
        <span>
          {plan.goal === 'last' ? `Last until a bonus, target ${Math.round(plan.target * 100)}%` : `Bonus shots, ${money(plan.shot.cost)} a shot`}
          {plan.pocketPercent ? ` · pocket ${plan.pocketPercent}% of any bonus win` : ''} · no reloads
        </span>
      </div>
      {mode === 'main' && <button type="button" className="btn ghost" onClick={() => setMode('replan')}>Re-plan the bet</button>}
      {session.replans.length > 0 && <p className="muted small">Bet changed {session.replans.length} time{session.replans.length > 1 ? 's' : ''} this session (logged).</p>}
    </Section>
  );

  if (mode === 'replan') {
    return (
      <Page title="Re-plan">
        {banner}
        <ReplanPanel session={session} now={now} onCancel={() => setMode('main')}
          onApply={(cell, note) => { setSession(replan(session, new Date(), cell.denomination, cell.multiplier, note)); setMode('main'); }} />
        <PlannerFooter />
      </Page>
    );
  }

  if (!checklist.confirmed) {
    const set = (change: Partial<typeof checklist>) => setSession({ ...session, checklist: { ...checklist, ...change } });
    return (
      <Page title="At the machine">
        {banner}
        <Section title="Before the first spin">
          <p className="label">Bonus and jackpots available at this bet level?</p>
          <div className="chips" role="group" aria-label="Bonus and jackpots available at this bet level">
            <button type="button" className={checklist.bonusAvailable === true ? 'chip on' : 'chip'} onClick={() => set({ bonusAvailable: true })}>Yes</button>
            <button type="button" className={checklist.bonusAvailable === false ? 'chip on' : 'chip'} onClick={() => set({ bonusAvailable: false })}>No</button>
          </div>
          {checklist.bonusAvailable === false && (
            <p className="notice">The plan assumes the bonus can be won at this bet. Re-plan the bet above, or pick another machine.</p>
          )}
          <label className="field">
            <span>Anything tied to bet size (optional)</span>
            <input aria-label="Anything tied to bet size" value={checklist.betNote} placeholder="e.g. Grand needs max bet" onChange={(e) => set({ betNote: e.target.value })} />
          </label>
          <label className="field">
            <span>Machine number</span>
            <input aria-label="Machine number" inputMode="numeric" pattern="[0-9]*" value={checklist.machineNumber} onChange={(e) => set({ machineNumber: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label className="field">
            <span>Casino (optional)</span>
            <input aria-label="Casino" value={checklist.casino} onChange={(e) => set({ casino: e.target.value })} />
          </label>
          <button type="button" className="btn" disabled={checklist.bonusAvailable !== true} onClick={() => set({ confirmed: true })}>Confirm and begin</button>
          <button type="button" className="btn ghost" onClick={discard}>Discard this session</button>
        </Section>
        <PlannerFooter />
      </Page>
    );
  }

  if (mode === 'bonus') {
    return (
      <Page title="Bonus hit">
        <BonusPanel session={session} spinsSince={v.spinsSinceBonus} onCancel={() => setMode('main')}
          onSave={(win) => { setSession(recordBonus(session, Date.now(), win)); setMode('main'); }} />
        <PlannerFooter />
      </Page>
    );
  }
  if (mode === 'balance') {
    return (
      <Page title="Update balance">
        <AmountPanel
          title="Credit meter now" label="Credit meter in dollars" confirm="Save balance" initial={v.balance + session.pocketed}
          note={session.pocketed ? `Enter what the machine shows. ${money(session.pocketed)} of it is pocketed and is not counted as bankroll.` : 'Enter what the machine shows, in dollars.'}
          onCancel={() => setMode('main')} onSave={(cents) => { setSession(updateBalance(session, Date.now(), cents)); setMode('main'); }} />
        <PlannerFooter />
      </Page>
    );
  }
  if (mode === 'end') {
    return (
      <Page title="End session">
        <AmountPanel
          title="Cash out" label="Cash-out amount in dollars" confirm="Save session" initial={v.balance + session.pocketed} withNotes
          note="Enter the ticket or cash amount you are leaving with."
          onCancel={() => setMode('main')}
          onSave={(cents, notes) => {
            saveSessions([...loadSessions(), endSession(session, new Date(), cents, notes)]);
            setSession(null);
            window.location.hash = '#/sessions';
          }} />
        <PlannerFooter />
      </Page>
    );
  }

  const running = session.timer.runningSince !== null;
  const over = v.status === 'SESSION OVER';
  return (
    <Page title="At the machine">
      {banner}

      {session.decision && (
        <Section title="After the bonus">
          <div className={`verdict ${STATUS_CLASS[session.decision.status]}`}>
            <strong>{session.decision.status}</strong>
            <span>{session.decision.reason}</span>
            {session.pocketed > 0 && <span>{money(session.pocketed)} pocketed so far.</span>}
          </div>
          <button type="button" className="btn ghost" onClick={() => setSession(dismissDecision(session))}>Got it</button>
        </Section>
      )}

      <Section title="Now">
        <div className={`verdict ${STATUS_CLASS[v.status]} live-status`}>
          <strong>{v.status}</strong>
          <span>{v.reason}</span>
        </div>
        <div className="scores readout">
          <div><strong>{v.shot ? v.shot.betsRemaining : v.betsRemaining}</strong><span>{v.shot ? 'bets left in shot' : 'bets remaining'}</span></div>
          <div><strong>{approxPercent(v.chance)}</strong><span>{v.shot ? 'bonus this shot' : 'bonus from here'}</span></div>
          <div><strong>≈ {money(v.balance)}</strong><span>balance</span></div>
        </div>
        {v.shot && <p className="lead shot-line">Shot {v.shot.number} of {v.shot.of} · ≈ {money(v.shot.remaining)} left in this shot</p>}
        <p className="muted small">
          The balance is the last figure you entered, less a modelled loss per estimated spin. Update it from the credit meter to correct it.
        </p>
        {v.status === 'SHOT BUDGET GONE' && (
          <button type="button" className="btn" onClick={() => setSession(nextShot(session, Date.now()))}>Start shot {v.shot!.number + 1}</button>
        )}
      </Section>

      <Section title="Spin estimate">
        <p className="bankroll-value spin-count">{v.spins}<small> spins</small></p>
        <p className="muted small center">≈ {v.spinsSinceBonus} since {session.bonuses.length ? 'the last bonus' : 'the start'}</p>
        <button type="button" className="btn" disabled={over}
          onClick={() => setSession(running ? pauseTimer(session, Date.now()) : startTimer(session, Date.now()))}>
          {running ? 'Pause timer' : 'Start timer'}
        </button>
        <p className="label">Pace, spins per minute</p>
        <div className="chips" role="group" aria-label="Pace">
          {PLANNER.paces.map((p) => (
            <button type="button" key={p} className={p === session.timer.pace ? 'chip on' : 'chip'} onClick={() => setSession(setPace(session, Date.now(), p))}>{p}</button>
          ))}
        </div>
        <p className="label">Correct the count</p>
        <div className="chips" role="group" aria-label="Correct the count">
          {[-10, -1, 1, 10].map((d) => (
            <button type="button" key={d} className="chip" aria-label={`${d > 0 ? 'Add' : 'Subtract'} ${Math.abs(d)} spins`} onClick={() => setSession(adjustSpins(session, Date.now(), d))}>
              {d > 0 ? `+${d}` : `−${Math.abs(d)}`}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Record">
        <button type="button" className="btn" onClick={() => setMode('bonus')}>Bonus hit</button>
        <button type="button" className="btn secondary" onClick={() => setMode('balance')}>Update balance</button>
        <button type="button" className="btn secondary" onClick={() => setMode('end')}>End session</button>
        {session.bonuses.length > 0 && (
          <ul className="plain small">
            {session.bonuses.map((b, i) => (
              <li key={i}>Bonus {i + 1}: ≈ {b.spinsSincePrevious} spins, won {money(b.win)} ({(b.win / b.bet).toFixed(1)}× bet){b.pocketed ? `, pocketed ${money(b.pocketed)}` : ''}</li>
            ))}
          </ul>
        )}
        <button type="button" className="btn ghost" onClick={discard}>Discard this session</button>
      </Section>
      <PlannerFooter />
    </Page>
  );
}

function BonusPanel({ session, spinsSince, onSave, onCancel }: { session: ActiveSession; spinsSince: number; onSave: (win: Cents) => void; onCancel: () => void }) {
  const [win, setWin] = useState<Cents | null>(null);
  const bet = session.plan.bet;
  return (
    <Section title="How much did the bonus pay?">
      <p>≈ {spinsSince} spins since {session.bonuses.length ? 'the last bonus' : 'the start'}.</p>
      <p className="label">Quick pick, in multiples of the {money(bet)} bet</p>
      <div className="chips" role="group" aria-label="Bonus win in multiples of the bet">
        {PLANNER.bonusQuickMultiples.map((m) => (
          <button type="button" key={m} className={win === m * bet ? 'chip on' : 'chip'} onClick={() => setWin(m * bet)}>{m}× · {money(m * bet)}</button>
        ))}
      </div>
      <p className="label">Or type the exact win</p>
      <MoneyInput key={win ?? 'empty'} label="Bonus win in dollars" initial={win ?? undefined} onChange={(c) => { if (c !== null) setWin(c); }} />
      {win !== null && session.plan.pocketPercent > 0 && (
        <p className="muted small">{money(Math.round((win * session.plan.pocketPercent) / 100))} of this will be pocketed ({session.plan.pocketPercent}%).</p>
      )}
      <button type="button" className="btn" disabled={win === null} onClick={() => win !== null && onSave(win)}>Record bonus{win !== null ? ` of ${money(win)}` : ''}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
    </Section>
  );
}

function AmountPanel({ title, label, note, confirm, initial, withNotes = false, onSave, onCancel }: {
  title: string; label: string; note: string; confirm: string; initial: Cents; withNotes?: boolean;
  onSave: (cents: Cents, notes: string) => void; onCancel: () => void;
}) {
  const [amount, setAmount] = useState<Cents | null>(initial);
  const [notes, setNotes] = useState('');
  return (
    <Section title={title}>
      <p className="muted small">{note} The figure shown is the app's estimate; replace it with the real one.</p>
      <MoneyInput label={label} initial={initial} onChange={setAmount} />
      {withNotes && (
        <label className="field">
          <span>Notes (optional)</span>
          <input aria-label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      )}
      <button type="button" className="btn" disabled={amount === null} onClick={() => amount !== null && onSave(amount, notes)}>{confirm}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
    </Section>
  );
}

function ReplanPanel({ session, now, onApply, onCancel }: { session: ActiveSession; now: number; onApply: (cell: Cell, note: string) => void; onCancel: () => void }) {
  const { plan } = session;
  const v = view(session, now);
  const raise = canRaiseBet(session, now);
  const grid = buildGrid(plan.profile, { denominations: [], lossRate: plan.model.lossRate }, { goal: plan.goal, bankroll: v.balance, target: plan.target });
  const [picked, setPicked] = useState<Cell | null>(null);
  const [note, setNote] = useState('');
  const isCurrent = (c: Cell) => c.denomination === plan.denomination && c.multiplier === plan.multiplier;
  return (
    <Section title="Choose a different bet">
      <p>
        Worked out on the ≈ {money(v.balance)} left. This change is logged with the session.
        {raise ? '' : ' The session is behind, so bets higher than the current one are not offered.'}
      </p>
      <div className="plan-grid-wrap">
        <table className="plan-grid">
          <thead><tr><th />{plan.profile.multipliers.map((m) => <th key={m}>{plan.profile.baseCredits * m}<small> cr</small></th>)}</tr></thead>
          <tbody>
            {grid.map((row) => (
              <tr key={row[0].denomination}>
                <th>{denominationLabel(row[0].denomination)}</th>
                {row.map((c) => {
                  const blocked = isCurrent(c) || (c.bet > plan.bet && !raise);
                  return (
                    <td key={c.multiplier}>
                      <button
                        type="button" disabled={blocked} aria-pressed={picked === c}
                        aria-label={`${denominationLabel(c.denomination)}, ${c.credits} credits, ${money(c.bet)} a spin`}
                        className={`plan-cell plan-${blocked ? 'thin' : c.status}${picked === c ? ' on' : ''}`}
                        onClick={() => setPicked(c)}
                      >
                        <strong>{money(c.bet)}</strong>
                        <span>{isCurrent(c) ? 'current' : `${c.bets} bets`}</span>
                        <span>{approxPercent(plan.goal === 'last' ? c.chance : c.shot.chance)}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <label className="field">
        <span>Why (optional, logged)</span>
        <input aria-label="Reason for re-plan" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button type="button" className="btn" disabled={!picked} onClick={() => picked && onApply(picked, note)}>
        {picked ? `Change the bet to ${money(picked.bet)}` : 'Pick a bet'}
      </button>
      <button type="button" className="btn ghost" onClick={onCancel}>Keep the current bet</button>
    </Section>
  );
}
