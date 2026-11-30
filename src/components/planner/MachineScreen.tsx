import { useState } from 'react';
import { approxPercent, denominationLabel, money } from '../../planner/math';
import { loadActive, saveActive } from '../../planner/storage';
import { Page, Section } from '../common';
import { PlannerFooter } from './PlannerFooter';

/** At the machine. Phase 2 shows the locked plan only; the session tools arrive in Phase 3. */
export function MachineScreen() {
  const [active, setActive] = useState(loadActive);
  if (!active) {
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
  const { plan } = active;
  return (
    <Page title="At the machine">
      <Section title="Locked bet">
        <div className="verdict verdict-neutral">
          <strong>{money(plan.bet)} a spin</strong>
          <span>{denominationLabel(plan.denomination)} × {plan.credits} credits · {plan.profile.name}</span>
          <span>
            {plan.goal === 'last'
              ? `Last until a bonus: target ${Math.round(plan.target * 100)}%, needs ${plan.betsForTarget} bets. Bankroll ${money(plan.bankroll)}.`
              : `Bonus shots: ${money(plan.shot.cost)} a shot, ${plan.shot.shots} shots, ${approxPercent(plan.shot.chance)} per shot. Bankroll ${money(plan.bankroll)}.`}
          </span>
          <span>{plan.pocketPercent ? `Pocket ${plan.pocketPercent}% of any bonus win.` : 'No pocket rule.'} Stop when the bankroll is gone. No reloads.</span>
        </div>
        <p className="muted small">The checklist, spin timer, bonus and balance buttons and the live status are built in the next phase.</p>
        <button type="button" className="btn ghost" onClick={() => { saveActive(null); setActive(null); }}>Discard this session</button>
      </Section>
      <PlannerFooter />
    </Page>
  );
}
