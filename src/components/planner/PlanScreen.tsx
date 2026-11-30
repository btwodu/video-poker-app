import { useMemo, useState } from 'react';
import { approxPercent, betsNeeded, denominationLabel, money, moneyShort } from '../../planner/math';
import { buildGrid, findCell, lockPlan, modelFor, preselect, type Cell, type PlanDraft } from '../../planner/plan';
import { PLANNER } from '../../planner/profiles';
import { startSession } from '../../planner/session';
import { gameStats, intervalLabel, observedReady, withObserved } from '../../planner/stats';
import { loadActive, loadDraft, loadProfiles, loadSessions, loadSettings, saveActive, saveDraft } from '../../planner/storage';
import { Page, Section } from '../common';
import { PlannerFooter } from './PlannerFooter';

const dollars = (cents: number) => `$${(cents / 100).toLocaleString('en-US')}`;

function CellButton({ cell, goal, selected, onSelect }: { cell: Cell; goal: PlanDraft['goal']; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button" aria-pressed={selected} onClick={onSelect}
      aria-label={`${denominationLabel(cell.denomination)}, ${cell.credits} credits, ${money(cell.bet)} a spin`}
      className={`plan-cell plan-${cell.status}${selected ? ' on' : ''}`}
    >
      <strong>{money(cell.bet)}</strong>
      {goal === 'last' ? (
        <><span>{cell.bets} bets</span><span>{approxPercent(cell.chance)}</span></>
      ) : (
        <><span>{moneyShort(cell.shot.cost)} shot</span><span>× {cell.shot.shots}</span><span>{approxPercent(cell.shot.chance)}</span></>
      )}
      {cell.sameBet && <em>same bet</em>}
    </button>
  );
}

export function PlanScreen() {
  const profiles = useMemo(loadProfiles, []);
  const settings = useMemo(loadSettings, []);
  const [draft, setDraftState] = useState<PlanDraft>(() => {
    // First visit: start on the largest bet that meets the target.
    const saved = loadDraft();
    if (saved.selected) return saved;
    const savedProfile = profiles.find((p) => p.id === saved.profileId) ?? profiles[0];
    const pick = preselect(buildGrid(savedProfile, settings, saved), saved.goal);
    return pick ? { ...saved, selected: { denomination: pick.denomination, multiplier: pick.multiplier } } : saved;
  });
  const active = useMemo(loadActive, []);
  const sessions = useMemo(loadSessions, []);
  // The profile as planned with: its own defaults, or the values observed in the log when switched on.
  const resolve = (d: PlanDraft) => {
    const base = profiles.find((p) => p.id === d.profileId) ?? profiles[0];
    const stats = gameStats(sessions, base.id);
    return { stats, profile: d.useObserved ? withObserved(base, stats) : base };
  };
  const { profile, stats } = resolve(draft);
  const grid = useMemo(() => buildGrid(profile, settings, draft), [profile, settings, draft]);
  const model = modelFor(profile, settings);

  // Changing anything that reshapes the grid re-picks the starting bet; tapping a cell overrides it.
  const update = (change: Partial<PlanDraft>) => {
    const next = { ...draft, ...change };
    if (!('selected' in change)) {
      const pick = preselect(buildGrid(resolve(next).profile, settings, next), next.goal);
      next.selected = pick ? { denomination: pick.denomination, multiplier: pick.multiplier } : null;
    }
    setDraftState(next); saveDraft(next);
  };
  const cell = findCell(grid, draft.selected);
  const needed = betsNeeded(draft.target, model);
  const anySameBet = grid.flat().some((c) => c.sameBet);
  const { bankroll } = PLANNER;

  const start = () => {
    if (!cell) return;
    saveActive(startSession(lockPlan(draft, profile, settings, cell), new Date(), PLANNER.defaultPace));
    window.location.hash = '#/session';
  };

  return (
    <Page title="Plan a session">
      {active && (
        <Section title="Session in progress">
          <p>A session is already running at {money(active.plan.bet)} a spin on {active.plan.profile.name}.</p>
          <a className="btn" href="#/session">Go to the session</a>
        </Section>
      )}

      <Section title="1 · Goal">
        <div className="goal-buttons">
          <button type="button" className={draft.goal === 'last' ? 'big-choice on' : 'big-choice'} aria-pressed={draft.goal === 'last'} onClick={() => update({ goal: 'last' })}>
            <strong>Last until a bonus</strong><span>One bankroll, sized to reach a bonus</span>
          </button>
          <button type="button" className={draft.goal === 'shots' ? 'big-choice on' : 'big-choice'} aria-pressed={draft.goal === 'shots'} onClick={() => update({ goal: 'shots' })}>
            <strong>Bonus shots</strong><span>Split the bankroll into separate tries</span>
          </button>
        </div>
      </Section>

      <Section title="2 · Session bankroll">
        <p className="lead bankroll-value">{dollars(draft.bankroll)}</p>
        <input
          type="range" aria-label="Session bankroll" className="wide-range"
          min={bankroll.minCents} max={bankroll.maxCents} step={bankroll.stepCents}
          value={draft.bankroll} onChange={(e) => update({ bankroll: Number(e.target.value) })}
        />
        <div className="chips" role="group" aria-label="Bankroll presets">
          {bankroll.presetsCents.map((cents) => (
            <button type="button" key={cents} className={cents === draft.bankroll ? 'chip on' : 'chip'} onClick={() => update({ bankroll: cents })}>{dollars(cents)}</button>
          ))}
        </div>
      </Section>

      <Section title="3 · Game">
        <select aria-label="Game profile" value={profile.id} onChange={(e) => update({ profileId: e.target.value })}>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {stats.bonuses > 0 && (
          <div className="observed">
            <p className="label">Observed in your log: bonus {intervalLabel(stats)}, average pay {stats.meanPay === null ? '–' : `${stats.meanPay.toFixed(1)}×`} the bet</p>
            {observedReady(stats) ? (
              <div className="chips" role="group" aria-label="Values to plan with">
                <button type="button" className={draft.useObserved ? 'chip' : 'chip on'} onClick={() => update({ useObserved: false })}>Use defaults</button>
                <button type="button" className={draft.useObserved ? 'chip on' : 'chip'} onClick={() => update({ useObserved: true })}>Use observed</button>
              </div>
            ) : (
              <p className="muted small">Offered in place of the defaults once {PLANNER.observedMinBonuses} bonuses are logged for this game.</p>
            )}
          </div>
        )}
        <p className="muted small">
          {draft.useObserved && observedReady(stats) ? 'Using your observed values. ' : ''}Assumes a bonus about every {profile.bonusInterval} spins, {profile.volatility} volatility, an average bonus of{' '}
          {profile.avgBonusPay}× the bet, and a base-game loss rate of {settings.lossRate.toFixed(2)}. These are rough
          defaults, not measurements of this machine.
        </p>
      </Section>

      <Section title={draft.goal === 'last' ? '4 · Bet for your target' : '4 · Bet for your shots'}>
        {draft.goal === 'last' ? (
          <>
            <p className="label">Target chance of a bonus before the bankroll is gone</p>
            <div className="chips" role="group" aria-label="Target chance">
              {PLANNER.targets.map((t) => (
                <button type="button" key={t} className={t === draft.target ? 'chip on' : 'chip'} onClick={() => update({ target: t })}>{Math.round(t * 100)}%</button>
              ))}
            </div>
            <p className="muted small">
              {Math.round(draft.target * 100)}% needs about {needed} bets. Green meets the target, amber is within 10 points,
              grey funds fewer than {PLANNER.thinBets} bets.
            </p>
          </>
        ) : (
          <p className="muted small">
            One shot is {profile.avgBonusPay}× the bet. Each cell shows the bet, the cost of one shot, how many whole
            shots the bankroll funds (× 4 means four), and the chance of a bonus within one shot. Grey cannot fund a
            single shot.
          </p>
        )}
        <div className="plan-grid-wrap">
          <table className="plan-grid">
            <thead>
              <tr><th />{profile.multipliers.map((m) => <th key={m}>{profile.baseCredits * m}<small> cr</small></th>)}</tr>
            </thead>
            <tbody>
              {grid.map((row) => (
                <tr key={row[0].denomination}>
                  <th>{denominationLabel(row[0].denomination)}</th>
                  {row.map((c) => (
                    <td key={c.multiplier}>
                      <CellButton
                        cell={c} goal={draft.goal} selected={cell === c}
                        onSelect={() => update({ selected: { denomination: c.denomination, multiplier: c.multiplier } })}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {anySameBet && (
          <p className="muted small">
            “Same bet” cells cost the same per spin. Higher denomination often pays back more; <a href="#/planner-help">check the help screen</a>.
          </p>
        )}

        {cell ? (
          <div className="verdict verdict-neutral">
            <strong>{money(cell.bet)} a spin</strong>
            <span>{denominationLabel(cell.denomination)} × {cell.credits} credits</span>
            {draft.goal === 'last' ? (
              <span>
                Funds {cell.bets} bets: {approxPercent(cell.chance)} chance of a bonus before {dollars(draft.bankroll)} is gone
                {cell.bets >= needed ? '.' : ` (target needs ${needed}).`}
              </span>
            ) : (
              <span>
                {money(cell.shot.cost)} a shot, {cell.shot.shots} whole shot{cell.shot.shots === 1 ? '' : 's'}, {approxPercent(cell.shot.chance)} chance
                of a bonus per shot.
              </span>
            )}
          </div>
        ) : (
          <div className="verdict verdict-neutral">
            <strong>Pick a bet</strong>
            <span>{draft.goal === 'last' ? 'No bet meets the target with this bankroll. Tap a cell, lower the target or raise the bankroll.' : 'Tap a cell to choose the bet for your shots.'}</span>
          </div>
        )}
      </Section>

      <Section title="5 · Exit rules">
        <p className="label">Pocket a share of any bonus win: {draft.pocketPercent === 0 ? 'off' : `${draft.pocketPercent}%`}</p>
        <input
          type="range" aria-label="Pocket percentage" className="wide-range" min={0} max={100} step={5}
          value={draft.pocketPercent} onChange={(e) => update({ pocketPercent: Number(e.target.value), selected: draft.selected })}
        />
        <ul className="plain">
          <li>Stop when the bankroll is gone. No reloads.</li>
          <li>These rules and the bet are locked once the session starts.</li>
        </ul>
        <button type="button" className="btn" disabled={!cell || !!active} onClick={start}>Start session</button>
        {active && <p className="muted small">End the session in progress before starting another.</p>}
      </Section>

      <nav className="footer-nav">
        <a href="#/planner-settings">Games and settings</a>
        <a href="#/planner-help">Help</a>
      </nav>
      <PlannerFooter />
    </Page>
  );
}
