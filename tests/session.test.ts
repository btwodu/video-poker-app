// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { buildGrid, findCell, lockPlan, type Goal, type LockedPlan } from '../src/planner/plan';
import { defaultSettings, seedProfiles } from '../src/planner/profiles';
import {
  adjustSpins, afterBonusDecision, canRaiseBet, endSession, nextShot, pauseTimer, recordBonus, replan,
  setPace, spinsAt, startSession, startTimer, updateBalance, view, type ActiveSession,
} from '../src/planner/session';
import { loadActive, loadSessions, saveActive, saveSessions } from '../src/planner/storage';

const settings = defaultSettings();
const T0 = Date.parse('2026-11-30T18:00:00.000Z');
const minutes = (n: number) => T0 + n * 60000;

/** A locked plan on the example profile (bonus about every 200 spins) at 1c x 100 = $1.00. */
function plan(goal: Goal, bankroll: number, over: { pocketPercent?: number; target?: number; interval?: number } = {}): LockedPlan {
  const profile = { ...seedProfiles()[0], bonusInterval: over.interval ?? 200 };
  const draft = { goal, bankroll, profileId: profile.id, target: over.target ?? 0.87, selected: { denomination: 1, multiplier: 1 }, pocketPercent: over.pocketPercent ?? 0, useObserved: false };
  return lockPlan(draft, profile, settings, findCell(buildGrid(profile, settings, draft), draft.selected)!);
}
const begin = (p: LockedPlan): ActiveSession => startSession(p, new Date(T0), 8);
/** Add spins by hand, as the + buttons do. */
const spin = (s: ActiveSession, n: number, at = T0) => adjustSpins(s, at, n);

describe('spin estimate', () => {
  const s = begin(plan('last', 20000));

  it('is timer x pace', () => {
    const running = startTimer(s, T0);
    expect(spinsAt(running, minutes(10))).toBe(80); // 10 minutes at 8 a minute
    expect(spinsAt(s, minutes(10))).toBe(0);        // not started
  });
  it('pausing stops the count', () => {
    const paused = pauseTimer(startTimer(s, T0), minutes(5));
    expect(spinsAt(paused, minutes(60))).toBe(40);
    expect(spinsAt(startTimer(paused, minutes(60)), minutes(65))).toBe(80);
  });
  it('changing pace keeps the spins already counted', () => {
    const faster = setPace(startTimer(s, T0), minutes(5), 12); // 40 spins banked, then 12 a minute
    expect(spinsAt(faster, minutes(10))).toBe(100);
  });
  it('+ and - correct the count, never below zero', () => {
    expect(spinsAt(spin(spin(s, 10), 1), T0)).toBe(11);
    expect(spinsAt(spin(spin(s, 10), -25), T0)).toBe(0);
    expect(spinsAt(spin(spin(spin(s, 10), -25), 1), T0)).toBe(1);
  });
});

describe('live readout: last until a bonus', () => {
  it('starts on CONTINUE with the planned bets and chance', () => {
    const v = view(begin(plan('last', 20000)), T0);
    expect(v).toMatchObject({ spins: 0, balance: 20000, betsRemaining: 200, status: 'CONTINUE', shot: null });
    expect(Math.round(v.chance * 100)).toBe(88);
  });
  it('the balance drifts down by d x bet per estimated spin', () => {
    const v = view(spin(begin(plan('last', 20000)), 100), T0);
    expect(v.balance).toBe(16000); // 100 spins x $1.00 x 0.40
    expect(v.betsRemaining).toBe(160);
    expect(v.net).toBe(-4000);
    expect(v.spinsSinceBonus).toBe(100);
  });
  it('SESSION OVER when the bankroll no longer funds a bet', () => {
    const v = view(spin(begin(plan('last', 2000)), 60), T0);
    expect(v).toMatchObject({ balance: 0, betsRemaining: 0, status: 'SESSION OVER' });
  });
  it('updating the balance replaces the estimate and restarts the drift from there', () => {
    let s = spin(begin(plan('last', 20000)), 100);
    s = updateBalance(s, T0, 12350);
    expect(view(s, T0).balance).toBe(12350);
    expect(view(spin(s, 10), T0).balance).toBe(11950);
  });
});

describe('bonus hit and the decision card: last until a bonus', () => {
  it('records estimated spins since the previous bonus, in sequence', () => {
    let s = spin(begin(plan('last', 20000)), 120);
    s = recordBonus(s, T0, 3000);
    s = recordBonus(spin(s, 45), T0, 6000);
    expect(s.bonuses.map((b) => [b.atSpins, b.spinsSincePrevious, b.win, b.bet])).toEqual([[120, 120, 3000, 100], [165, 45, 6000, 100]]);
  });
  it('CONTINUE when the balance still funds the bets the target needs', () => {
    const s = recordBonus(spin(begin(plan('last', 20000)), 50), T0, 5000); // 180 + 50 = $230, target needs 193 bets
    expect(view(s, T0).balance).toBe(23000);
    expect(s.decision).toMatchObject({ status: 'CONTINUE' });
    expect(view(s, T0).status).toBe('CONTINUE');
  });
  it('LOWER BET OR LEAVE when it does not', () => {
    const s = recordBonus(spin(begin(plan('last', 20000)), 200), T0, 3000); // 120 + 30 = $150: 150 bets < 193
    expect(s.decision).toMatchObject({ status: 'LOWER BET OR LEAVE' });
    expect(view(s, T0).status).toBe('LOWER BET OR LEAVE');
  });
  it('the pocketed share is set aside before deciding', () => {
    const s = recordBonus(spin(begin(plan('last', 20000, { pocketPercent: 50 })), 50), T0, 5000);
    expect(s.pocketed).toBe(2500);
    expect(view(s, T0).balance).toBe(20500);  // 180 + 50 - 25
    expect(view(s, T0).net).toBe(3000);       // pocketed money still counts towards the result
    expect(s.decision!.status).toBe('CONTINUE');
    const thin = recordBonus(spin(begin(plan('last', 20000, { pocketPercent: 100 })), 50), T0, 5000);
    expect(thin.decision!.status).toBe('LOWER BET OR LEAVE'); // everything pocketed: $180 funds 180 bets
  });
  it('the credit meter still holds pocketed money, so an update takes it off', () => {
    let s = recordBonus(begin(plan('last', 20000, { pocketPercent: 50 })), T0, 5000); // pocketed $25
    s = updateBalance(s, T0, 22000);
    expect(view(s, T0).balance).toBe(19500);
  });
});

describe('bonus shots', () => {
  const shots = () => begin(plan('shots', 20000, { interval: 150 })); // $45 a shot, 4 shots

  it('shows the shot number, its remaining budget and the chance within it', () => {
    const v = view(shots(), T0);
    expect(v.shot).toEqual({ number: 1, of: 4, remaining: 4500, betsRemaining: 45 });
    expect(Math.round(v.chance * 100)).toBe(47);
    expect(v.status).toBe('CONTINUE');
  });
  it('the shot budget runs down with play', () => {
    const v = view(spin(shots(), 50), T0); // $20 modelled loss
    expect(v.shot).toMatchObject({ remaining: 2500, betsRemaining: 25 });
  });
  it('when a shot is spent, offers the next shot', () => {
    let s = spin(shots(), 113); // $45.20 gone
    expect(view(s, T0).status).toBe('SHOT BUDGET GONE');
    s = nextShot(s, T0);
    expect(view(s, T0).shot).toMatchObject({ number: 2, of: 4, remaining: 4500 });
    expect(view(s, T0).status).toBe('CONTINUE');
  });
  it('SESSION OVER after the last funded shot', () => {
    let s = shots();
    for (let i = 0; i < 3; i++) s = nextShot(spin(s, 113), T0);
    expect(view(s, T0).shot!.number).toBe(4);
    expect(view(spin(s, 113), T0).status).toBe('SESSION OVER');
  });
  it('after a bonus: CASH OUT if ahead, otherwise carry on with the shot', () => {
    const ahead = recordBonus(spin(shots(), 30), T0, 4500);
    expect(view(ahead, T0).net).toBe(3300);
    expect(ahead.decision).toMatchObject({ status: 'CASH OUT' });
    expect(view(ahead, T0).status).toBe('CASH OUT');          // the live status agrees with the card
    expect(view(spin(ahead, 100), T0).status).toBe('CONTINUE'); // and stops saying so once the lead is played away
    const behind = recordBonus(spin(shots(), 100), T0, 1000);
    expect(view(behind, T0).net).toBe(-3000);
    expect(behind.decision).toMatchObject({ status: 'CONTINUE' });
  });
  it('the decision rule itself', () => {
    const p = plan('shots', 20000);
    expect(afterBonusDecision(p, 25000, 5000).status).toBe('CASH OUT');
    expect(afterBonusDecision(p, 15000, -5000).status).toBe('CONTINUE');
    expect(afterBonusDecision(p, 20000, 0).status).toBe('CONTINUE'); // level is not ahead
  });
});

describe('re-plan', () => {
  it('choosing the bet already in force changes and logs nothing', () => {
    const s = spin(begin(plan('last', 20000)), 100);
    expect(replan(s, new Date(T0), 1, 1, 'no change')).toBe(s);
  });
  it('never raises the bet while the session is behind', () => {
    const behind = spin(begin(plan('last', 20000)), 100);
    expect(canRaiseBet(behind, T0)).toBe(false);
    expect(replan(behind, new Date(T0), 1, 2, 'chase')).toBe(behind);
  });
  it('allows a raise only when ahead, and a lower bet at any time', () => {
    const ahead = recordBonus(begin(plan('last', 20000)), T0, 10000);
    expect(canRaiseBet(ahead, T0)).toBe(true);
    const raised = replan(ahead, new Date(T0), 1, 2, 'ahead');
    expect(raised.plan).toMatchObject({ bet: 200, credits: 200, multiplier: 2 });
    expect(raised.replans[0]).toMatchObject({ atSpins: 0, note: 'ahead', from: { bet: 100 }, to: { bet: 200 } });

    const start = begin(plan('last', 20000));
    const big = { ...start, plan: { ...start.plan, multiplier: 5, credits: 500, bet: 500 } };
    const lowered = replan(spin(big, 40), new Date(T0), 1, 1, 'slow down');
    expect(lowered.plan.bet).toBe(100);
    expect(view(lowered, T0).balance).toBe(12000);            // $80 modelled loss at the old $5.00 bet
    expect(view(spin(lowered, 10), T0).balance).toBe(11600);  // then $0.40 a spin at the new bet
  });
});

describe('ending a session', () => {
  beforeEach(() => localStorage.clear());

  it('saves every field the log needs', () => {
    let s = begin(plan('last', 20000, { pocketPercent: 20 }));
    s = { ...s, checklist: { bonusAvailable: true, betNote: 'Grand needs max bet', machineNumber: '40112', casino: ' Hard Rock ', confirmed: true } };
    s = recordBonus(spin(s, 130), T0, 4500);
    s = spin(s, 20);
    const saved = endSession(s, new Date(minutes(45)), 17550, ' tight machine ');
    expect(saved).toMatchObject({
      casino: 'Hard Rock', machineNumber: '40112', game: 'Example: penny to dime, 100 credits', goal: 'last',
      denomination: 1, credits: 100, multiplier: 1, totalBet: 100, cashIn: 20000, cashOut: 17550, net: -2450,
      estimatedSpins: 150, betNote: 'Grand needs max bet', notes: 'tight machine',
      bonuses: [{ spinsSincePrevious: 130, win: 4500, bet: 100 }],
    });
    expect(saved.endedAt).toBe(new Date(minutes(45)).toISOString());
  });
  it('the running session and the saved sessions survive a reload', () => {
    const s = spin(begin(plan('shots', 20000)), 12);
    saveActive(s);
    expect(loadActive()).toEqual(s);
    saveSessions([endSession(s, new Date(T0), 19000, '')]);
    saveActive(null);
    expect(loadActive()).toBeNull();
    expect(loadSessions()).toHaveLength(1);
    expect(loadSessions()[0].net).toBe(-1000);
  });
});
