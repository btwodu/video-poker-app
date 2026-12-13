/**
 * The roulette practice table: spin a wheel, settle the bets on the felt, and
 * check each spin against a plan made of a bet pattern and the player's limits.
 *
 * No roulette bet on a wheel is cheaper than another (bar the five-number bet),
 * so there is no "better play" to grade. What is graded is discipline: the same
 * bets every spin, and stopping at the limits. Alongside it runs the exact
 * average cost of the bets made, so luck can be told apart from cost.
 */
import { toNumber } from '../craps/frac';
import config from '../data/roulette.json';
import { analyse, findSpot, type Cents, type Pattern, type Wheel } from './bets';

/** A limit of 0 means "not set". */
export interface Limits {
  /** Stop when the session is this far behind. */
  lossLimit: Cents;
  /** Stop when the session is this far ahead. */
  winGoal: Cents;
  /** Stop after this many spins. */
  spins: number;
}
export interface Plan { pattern: Pattern; limits: Limits }

export interface Practice {
  /** Money the session started with. */
  bankroll: Cents;
  /** Money now, counting the bets on the felt as still yours until the spin. */
  rack: Cents;
  spins: number;
  onPlan: number;
  /** Total staked over all spins. */
  wagered: Cents;
  /** Exact average cost of every bet made so far, in cents (not rounded). */
  cost: number;
  /** Sum of each spin's variance, for judging how unusual the result is. */
  variance: number;
  /** Money staked beyond the plan: raised or added bets, and whole spins past a limit. */
  extra: Cents;
  /** Exact average cost of that extra money. */
  extraCost: number;
  /** The most recent pockets that came up, oldest first. */
  history: string[];
}

export const startPractice = (bankroll: Cents): Practice => ({
  bankroll, rack: bankroll, spins: 0, onPlan: 0, wagered: 0, cost: 0, variance: 0, extra: 0, extraCost: 0, history: [],
});

export const sessionNet = (p: Practice): Cents => p.rack - p.bankroll;
export const totalOf = (bets: Pattern): Cents => Object.values(bets).reduce((t, a) => t + (a > 0 ? a : 0), 0);

export type LimitHit = 'loss' | 'win' | 'spins';
/** The limit the session has already reached, if any. */
export function limitReached(p: Practice, limits: Limits): LimitHit | null {
  const net = sessionNet(p);
  if (limits.lossLimit > 0 && net <= -limits.lossLimit) return 'loss';
  if (limits.winGoal > 0 && net >= limits.winGoal) return 'win';
  if (limits.spins > 0 && p.spins >= limits.spins) return 'spins';
  return null;
}
export const LIMIT_TEXT: Record<LimitHit, string> = {
  loss: 'You have reached your loss limit',
  win: 'You have reached your win goal',
  spins: 'You have played the spins you planned',
};

export interface Change { id: string; label: string; planned: Cents; bet: Cents }
export interface Grade {
  onPlan: boolean;
  /** The limit already reached before this spin, if any. */
  limit: LimitHit | null;
  /** Bets larger than the plan, or not in it. */
  more: Change[];
  /** Bets smaller than the plan, or left off. */
  less: Change[];
  /** Money staked beyond the plan on this spin. */
  extra: Cents;
}

/** Check the bets about to be spun against the plan. */
export function gradeSpin(bets: Pattern, plan: Plan, p: Practice, w: Wheel): Grade {
  const limit = limitReached(p, plan.limits);
  const more: Change[] = [], less: Change[] = [];
  for (const id of new Set([...Object.keys(bets), ...Object.keys(plan.pattern)])) {
    const bet = bets[id] > 0 ? bets[id] : 0, planned = plan.pattern[id] > 0 ? plan.pattern[id] : 0;
    if (bet === planned) continue;
    (bet > planned ? more : less).push({ id, label: findSpot(w, id)?.label ?? id, planned, bet });
  }
  // Past a limit the plan was to stop, so the whole spin is extra.
  const extra = limit ? totalOf(bets) : more.reduce((t, c) => t + c.bet - c.planned, 0);
  return { onPlan: !limit && more.length === 0 && less.length === 0, limit, more, less, extra };
}

export interface Line { id: string; label: string; amount: Cents; net: Cents }
export interface Settled { pocket: string; net: Cents; lines: Line[] }

/** What each bet does when the ball lands in `pocket`. Bets stay up; only winnings and losses move. */
export function settleSpin(bets: Pattern, w: Wheel, pocket: string): Settled {
  const lines: Line[] = [];
  for (const [id, amount] of Object.entries(bets)) {
    const s = findSpot(w, id);
    if (!s || !(amount > 0)) continue;
    lines.push({ id, label: s.label, amount, net: s.pockets.includes(pocket) ? amount * s.pays : -amount });
  }
  return { pocket, net: lines.reduce((t, l) => t + l.net, 0), lines };
}

/** Every pocket is equally likely. */
export const spinPocket = (w: Wheel, random: () => number): string => w.pockets[Math.floor(random() * w.pockets.length)];

/** Why the bets cannot be spun, or null if they can. */
export function spinBlocked(bets: Pattern, p: Practice): string | null {
  const total = totalOf(bets);
  if (total <= 0) return 'Place a bet first';
  return total > p.rack ? 'Not enough money for these bets' : null;
}

export interface Played { state: Practice; settled: Settled; grade: Grade }

/** Play one spin that lands in `pocket`. Pure: returns the new session. */
export function playSpin(p: Practice, bets: Pattern, plan: Plan, w: Wheel, pocket: string): Played {
  if (spinBlocked(bets, p)) throw new Error(spinBlocked(bets, p) as string);
  const grade = gradeSpin(bets, plan, p, w);
  const settled = settleSpin(bets, w, pocket);
  const a = analyse(bets, w);
  const cost = -toNumber(a.ev);
  // The extra money's cost: for a spin past a limit, all of it; otherwise the raised part of each bet.
  const raised: Pattern = {};
  for (const c of grade.more) raised[c.id] = c.bet - c.planned;
  const extraCost = grade.limit ? cost : -toNumber(analyse(raised, w).ev);
  return {
    grade, settled,
    state: {
      ...p, rack: p.rack + settled.net, spins: p.spins + 1, onPlan: p.onPlan + (grade.onPlan ? 1 : 0),
      wagered: p.wagered + a.total, cost: p.cost + cost, variance: p.variance + a.sd ** 2,
      extra: p.extra + grade.extra, extraCost: p.extraCost + extraCost, history: [...p.history, pocket].slice(-config.practice.historyKept),
    },
  };
}

export type LuckBand = 'well below' | 'below' | 'ordinary' | 'above' | 'well above';
export interface Luck {
  /** What these bets lose on average, as a result: minus the cost. */
  expected: number;
  actual: Cents;
  /** How many typical swings the result is from the average. */
  swings: number;
  band: LuckBand;
}

/**
 * Where the session's result sits against the average for the bets actually made.
 * Within one typical swing is ordinary (roughly two sessions in three); beyond two
 * is unusual (roughly one in twenty). It is a rough guide, coarser when a few long
 * shots carry most of the swing, and it says nothing about the next spin.
 */
export function luck(p: Practice): Luck | null {
  if (p.spins === 0 || p.variance <= 0) return null;
  const actual = sessionNet(p), expected = -p.cost;
  const swings = (actual - expected) / Math.sqrt(p.variance);
  const size = Math.abs(swings);
  const band: LuckBand = size < 1 ? 'ordinary' : swings > 0 ? (size < 2 ? 'above' : 'well above') : (size < 2 ? 'below' : 'well below');
  return { expected, actual, swings, band };
}
