/**
 * A running slot session: the locked plan plus what has happened at the machine.
 * Everything here is a pure function of the session and the current time, so it
 * can be tested without a clock or a screen. Money is integer cents.
 */
import { betsFunded, betsNeeded, bonusChance, bonusShot, estimatedBalance, totalBet, type Cents } from './math';
import type { LockedPlan } from './plan';

export interface Checklist {
  /** Bonus and jackpots are available at this bet level. null until answered. */
  bonusAvailable: boolean | null;
  /** Anything on the machine that is tied to bet size. */
  betNote: string;
  machineNumber: string;
  casino: string;
  confirmed: boolean;
}

export interface BonusRecord {
  /** Estimated spin count when the bonus hit. */
  atSpins: number;
  /** Estimated spins since the previous bonus (or since the start). */
  spinsSincePrevious: number;
  win: Cents;
  pocketed: Cents;
  /** Total bet in force when it hit, so pays can be compared in multiples of the bet. */
  bet: Cents;
}

export interface Replan {
  at: string;
  atSpins: number;
  from: { denomination: Cents; multiplier: number; bet: Cents };
  to: { denomination: Cents; multiplier: number; bet: Cents };
  note: string;
}

export interface ActiveSession {
  id: string;
  startedAt: string;
  plan: LockedPlan;
  checklist: Checklist;
  /** Spin estimate: time running x pace, banked whenever the timer pauses or the pace changes. */
  timer: { bankedSpins: number; runningSince: number | null; pace: number; adjust: number };
  /** Planning balance (credit meter less pocketed money) as last entered, and the spin count at that moment. */
  balance: { cents: Cents; atSpins: number };
  pocketed: Cents;
  bonuses: BonusRecord[];
  replans: Replan[];
  /** Bonus shots: which shot is being played (0-based) and the planning balance when it began. */
  shot: { index: number; startBalance: Cents };
  /** The decision shown after the most recent bonus, until dismissed. */
  decision: Decision | null;
}

export type Status = 'CONTINUE' | 'LOWER BET OR LEAVE' | 'SESSION OVER' | 'CASH OUT' | 'SHOT BUDGET GONE';

export interface Decision { status: Status; reason: string }

export function startSession(plan: LockedPlan, now: Date, pace: number): ActiveSession {
  return {
    id: String(now.getTime()), startedAt: now.toISOString(), plan,
    checklist: { bonusAvailable: null, betNote: '', machineNumber: '', casino: '', confirmed: false },
    timer: { bankedSpins: 0, runningSince: null, pace, adjust: 0 },
    balance: { cents: plan.bankroll, atSpins: 0 },
    pocketed: 0, bonuses: [], replans: [],
    shot: { index: 0, startBalance: plan.bankroll },
    decision: null,
  };
}

// ---- spin estimate -------------------------------------------------------

const elapsedSpins = (s: ActiveSession, nowMs: number): number =>
  s.timer.runningSince === null ? 0 : (Math.max(0, nowMs - s.timer.runningSince) / 60000) * s.timer.pace;

/** Estimated spins so far: timer x pace, plus the player's manual corrections. Never negative. */
export const spinsAt = (s: ActiveSession, nowMs: number): number =>
  Math.max(0, Math.floor(s.timer.bankedSpins + elapsedSpins(s, nowMs)) + s.timer.adjust);

const bank = (s: ActiveSession, nowMs: number) => s.timer.bankedSpins + elapsedSpins(s, nowMs);

export const startTimer = (s: ActiveSession, nowMs: number): ActiveSession =>
  s.timer.runningSince !== null ? s : { ...s, timer: { ...s.timer, runningSince: nowMs } };

export const pauseTimer = (s: ActiveSession, nowMs: number): ActiveSession =>
  s.timer.runningSince === null ? s : { ...s, timer: { ...s.timer, bankedSpins: bank(s, nowMs), runningSince: null } };

/** Changing pace banks the spins counted so far at the old pace. */
export const setPace = (s: ActiveSession, nowMs: number, pace: number): ActiveSession =>
  ({ ...s, timer: { ...s.timer, bankedSpins: bank(s, nowMs), runningSince: s.timer.runningSince === null ? null : nowMs, pace } });

/** Correct the count by hand. The total cannot go below zero. */
export function adjustSpins(s: ActiveSession, nowMs: number, delta: number): ActiveSession {
  const floor = -Math.floor(bank(s, nowMs));
  return { ...s, timer: { ...s.timer, adjust: Math.max(floor, s.timer.adjust + delta) } };
}

// ---- live view -----------------------------------------------------------

export interface View {
  spins: number;
  /** Planning balance now: last entered, less the modelled loss since. An estimate. */
  balance: Cents;
  betsRemaining: number;
  /** Chance of a bonus from here: within the remaining balance, or within the current shot's remaining budget. */
  chance: number;
  /** Cash in less what the session is worth now (planning balance + pocketed). Positive means ahead. */
  net: Cents;
  spinsSinceBonus: number;
  status: Status;
  reason: string;
  /** Bonus shots only. */
  shot: { number: number; of: number; remaining: Cents; betsRemaining: number } | null;
}

const lastBonusSpins = (s: ActiveSession) => (s.bonuses.length ? s.bonuses[s.bonuses.length - 1].atSpins : 0);

export function view(s: ActiveSession, nowMs: number): View {
  const { plan } = s;
  const spins = spinsAt(s, nowMs);
  const balance = estimatedBalance(s.balance.cents, plan.bet, spins - s.balance.atSpins, plan.model.lossRate);
  const betsRemaining = betsFunded(balance, plan.bet);
  const net = balance + s.pocketed - plan.bankroll;
  const spinsSinceBonus = Math.max(0, spins - lastBonusSpins(s));
  const base = { spins, balance, betsRemaining, net, spinsSinceBonus };

  if (plan.goal === 'shots') {
    const cost = plan.shot.cost;
    const remaining = Math.max(0, Math.min(balance, cost - (s.shot.startBalance - balance)));
    const shotBets = betsFunded(remaining, plan.bet);
    const shot = { number: s.shot.index + 1, of: Math.max(plan.shot.shots, s.shot.index + 1), remaining, betsRemaining: shotBets };
    const chance = bonusChance(shotBets, plan.model);
    if (betsRemaining < 1) return { ...base, chance: 0, shot, status: 'SESSION OVER', reason: 'The bankroll is gone. No reloads.' };
    // Once a bonus has put the session ahead, the plan says to cash out; keep saying so until it no longer holds.
    if (s.bonuses.length > 0 && net > 0) {
      const decision = afterBonusDecision(plan, balance, net);
      return { ...base, chance, shot, status: decision.status, reason: decision.reason };
    }
    if (shotBets < 1) {
      const more = shot.number < plan.shot.shots && balance >= cost;
      return more
        ? { ...base, chance, shot, status: 'SHOT BUDGET GONE', reason: `Shot ${shot.number} is spent. Start shot ${shot.number + 1} or end the session.` }
        : { ...base, chance, shot, status: 'SESSION OVER', reason: 'That was the last funded shot.' };
    }
    return { ...base, chance, shot, status: 'CONTINUE', reason: `Shot ${shot.number} of ${shot.of} has ${shotBets} bets left.` };
  }

  const chance = bonusChance(betsRemaining, plan.model);
  if (betsRemaining < 1) return { ...base, chance: 0, shot: null, status: 'SESSION OVER', reason: 'The bankroll is gone. No reloads.' };
  if (s.bonuses.length === 0) {
    return { ...base, chance, shot: null, status: 'CONTINUE', reason: 'Playing the plan: this bankroll at this bet, until a bonus or until it is gone.' };
  }
  const decision = afterBonusDecision(plan, balance, net);
  return { ...base, chance, shot: null, status: decision.status, reason: decision.reason };
}

/**
 * What to do after a bonus.
 *  - Last until a bonus: continue only if the balance left (after pocketing) still funds the bets the target needs.
 *  - Bonus shots: cash out if the session is ahead, otherwise carry on with the shot.
 */
export function afterBonusDecision(plan: LockedPlan, balance: Cents, net: Cents): Decision {
  if (plan.goal === 'shots') {
    return net > 0
      ? { status: 'CASH OUT', reason: 'The session is ahead. Cash out.' }
      : { status: 'CONTINUE', reason: 'The session is not ahead yet. Carry on with this shot.' };
  }
  const bets = betsFunded(balance, plan.bet);
  const needed = betsNeeded(plan.target, plan.model);
  return bets >= needed
    ? { status: 'CONTINUE', reason: `The balance funds ${bets} bets; the ${Math.round(plan.target * 100)}% target needs ${needed}.` }
    : { status: 'LOWER BET OR LEAVE', reason: `The balance funds ${bets} bets; the ${Math.round(plan.target * 100)}% target needs ${needed}.` };
}

// ---- events --------------------------------------------------------------

/** A bonus hit: record it, pocket the agreed share, and work out the decision card. */
export function recordBonus(s: ActiveSession, nowMs: number, win: Cents): ActiveSession {
  const before = view(s, nowMs);
  const pocketed = Math.round((win * s.plan.pocketPercent) / 100);
  const balance = before.balance + win - pocketed;
  const bonus: BonusRecord = { atSpins: before.spins, spinsSincePrevious: before.spinsSinceBonus, win, pocketed, bet: s.plan.bet };
  const totalPocketed = s.pocketed + pocketed;
  return {
    ...s, bonuses: [...s.bonuses, bonus], pocketed: totalPocketed,
    balance: { cents: balance, atSpins: before.spins },
    decision: afterBonusDecision(s.plan, balance, balance + totalPocketed - s.plan.bankroll),
  };
}

export const dismissDecision = (s: ActiveSession): ActiveSession => ({ ...s, decision: null });

/** The credit meter as read off the machine. Pocketed money is still in the meter, so it is taken off. */
export function updateBalance(s: ActiveSession, nowMs: number, meter: Cents): ActiveSession {
  const planning = Math.max(0, meter - s.pocketed);
  const before = view(s, nowMs);
  // Keep the current shot's spend consistent with the corrected balance.
  const startBalance = s.shot.startBalance + (planning - before.balance);
  return { ...s, balance: { cents: planning, atSpins: before.spins }, shot: { ...s.shot, startBalance } };
}

/** Bonus shots: begin the next shot from the current balance. */
export function nextShot(s: ActiveSession, nowMs: number): ActiveSession {
  return { ...s, shot: { index: s.shot.index + 1, startBalance: view(s, nowMs).balance }, decision: null };
}

/** A raise is only offered when the session is ahead: the app never suggests betting more after losses. */
export const canRaiseBet = (s: ActiveSession, nowMs: number): boolean => view(s, nowMs).net > 0;

/**
 * Change the bet. Deliberate and logged. Raising the bet while behind is refused.
 * Returns the session unchanged if the change is not allowed or is not a change.
 */
export function replan(s: ActiveSession, now: Date, denomination: Cents, multiplier: number, note: string): ActiveSession {
  const { plan } = s;
  const bet = totalBet(denomination, plan.profile.baseCredits, multiplier);
  if (denomination === plan.denomination && multiplier === plan.multiplier) return s;
  if (bet > plan.bet && !canRaiseBet(s, now.getTime())) return s;
  const current = view(s, now.getTime());
  const entry: Replan = {
    at: now.toISOString(), atSpins: current.spins, note: note.trim(),
    from: { denomination: plan.denomination, multiplier: plan.multiplier, bet: plan.bet },
    to: { denomination, multiplier, bet },
  };
  const nextPlan: LockedPlan = {
    ...plan, denomination, multiplier, bet, credits: plan.profile.baseCredits * multiplier,
    shot: bonusShot(current.balance, bet, plan.profile.avgBonusPay, plan.model),
  };
  return {
    ...s, plan: nextPlan, replans: [...s.replans, entry], decision: null,
    // Fix the balance at this moment so the drift from here uses the new bet.
    balance: { cents: current.balance, atSpins: current.spins },
    shot: { index: 0, startBalance: current.balance },
  };
}

// ---- saved record --------------------------------------------------------

/** One finished machine session, as kept in the log. */
export interface SavedSession {
  id: string;
  startedAt: string;
  endedAt: string;
  casino: string;
  machineNumber: string;
  game: string;
  profileId: string;
  goal: LockedPlan['goal'];
  denomination: Cents;
  credits: number;
  multiplier: number;
  totalBet: Cents;
  cashIn: Cents;
  cashOut: Cents;
  net: Cents;
  estimatedSpins: number;
  bonuses: { spinsSincePrevious: number; win: Cents; bet: Cents }[];
  replans: Replan[];
  betNote: string;
  notes: string;
}

export function endSession(s: ActiveSession, now: Date, cashOut: Cents, notes: string): SavedSession {
  const { plan, checklist } = s;
  return {
    id: s.id, startedAt: s.startedAt, endedAt: now.toISOString(),
    casino: checklist.casino.trim(), machineNumber: checklist.machineNumber.trim(),
    game: plan.profile.name, profileId: plan.profile.id, goal: plan.goal,
    denomination: plan.denomination, credits: plan.credits, multiplier: plan.multiplier, totalBet: plan.bet,
    cashIn: plan.bankroll, cashOut, net: cashOut - plan.bankroll,
    estimatedSpins: spinsAt(s, now.getTime()),
    bonuses: s.bonuses.map((b) => ({ spinsSincePrevious: b.spinsSincePrevious, win: b.win, bet: b.bet })),
    replans: s.replans, betNote: checklist.betNote.trim(), notes: notes.trim(),
  };
}
