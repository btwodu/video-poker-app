/**
 * Betting progressions on one roulette bet: rules for changing the size of the
 * bet after a win or a loss. None of them changes the house edge. What changes
 * is the shape of a session: how often it ends ahead, and how bad the bad ones
 * are. The edge is exact; the session figures are estimates from seeded
 * simulated sessions, so the same inputs always give the same figures.
 */
import config from '../data/roulette.json';
import { seeded } from '../craps/simulate';
import { toNumber } from '../craps/frac';
import { spotMath, spotRisk, type Cents, type Spot, type Wheel } from './bets';

export type ProgressionId = 'flat' | 'martingale' | 'grand' | 'target' | 'dalembert' | 'fibonacci' | 'paroli' | 'regression';
export interface Progression { id: ProgressionId; name: string; raises: 'never' | 'after a loss' | 'after a win' | 'at the start'; summary: string }

const PAROLI_WINS = config.progressions.paroliWins;
export const PROGRESSIONS: Progression[] = [
  { id: 'flat', name: 'Flat bet', raises: 'never', summary: 'The same bet every spin.' },
  { id: 'martingale', name: 'Martingale', raises: 'after a loss', summary: 'After a loss, bet enough that one win recovers every loss in the run plus one base bet; on an even-money bet that is doubling. After a win, back to the base bet.' },
  { id: 'grand', name: 'Grand Martingale', raises: 'after a loss', summary: 'Like the Martingale, but each loss adds one more base bet to what a win must bring in; on an even-money bet that is doubling plus one base bet (1, 3, 7, 15…). After a win, back to the base bet.' },
  { id: 'target', name: 'Target per run', raises: 'after a loss', summary: 'Start at the base bet. After a loss, bet enough that one win recovers the run and leaves you the target ahead. After a win, back to the base bet.' },
  { id: 'fibonacci', name: 'Fibonacci', raises: 'after a loss', summary: 'Bets follow 1, 1, 2, 3, 5, 8, 13… base bets. One step up after a loss, two steps back after a win.' },
  { id: 'dalembert', name: "D'Alembert", raises: 'after a loss', summary: 'One base bet more after a loss, one less after a win, never below the base bet.' },
  { id: 'paroli', name: 'Paroli', raises: 'after a win', summary: `After a win, leave the winnings on the bet. After ${PAROLI_WINS} wins in a row, or any loss, back to the base bet.` },
];
/**
 * A regression starts large and drops to the base bet after the first win. It needs a bet that stays up
 * and can be made smaller, so it is offered on craps place bets and is not in the list above.
 */
export const REGRESSION: Progression = {
  id: 'regression', name: 'Regression', raises: 'at the start',
  summary: 'Start each run with a larger bet. After the first win, drop to the base bet and stay there. After a loss, back to the larger bet.',
};
export const findProgression = (id: string): Progression => {
  const p = [...PROGRESSIONS, REGRESSION].find((x) => x.id === id);
  if (!p) throw new Error(`Unknown progression: ${id}`);
  return p;
};

/** Where a progression stands, counted in base bets. */
export interface Stage {
  level: number; lost: number; stake: number;
  /** Losing bets in a row so far, counted for the chase limit. */
  streak?: number;
  /** The last loss reached the chase limit, so the run was ended and this is a fresh start. */
  capped?: boolean;
  /** This run is being played with the step-up system. */
  up?: boolean;
}
/** A stage from which a new run starts: the base bet, with no losses behind it. */
export const isFresh = (st: Stage): boolean => st.level === 0 && st.lost === 0 && st.stake === 1 && (st.streak ?? 0) === 0;

/**
 * The result a session may not go below, or null when nothing limits it. The fixed stop is
 * `lossLimit` down. With a rising stop, each time the best result so far reaches another
 * `lockStep` ahead, the stop moves up to one step behind that mark: break-even first, then
 * one step ahead, and so on. It never moves back down.
 */
export function stopLevel(lossLimit: Cents, lockStep: Cents, peak: Cents): Cents | null {
  const fixed = lossLimit > 0 ? -lossLimit : null;
  const raised = lockStep > 0 && peak >= lockStep ? (Math.floor(peak / lockStep) - 1) * lockStep : null;
  if (raised === null) return fixed;
  return fixed === null ? raised : Math.max(fixed, raised);
}
export const firstStage = (): Stage => ({ level: 0, lost: 0, stake: 1 });

const FIB: number[] = [1, 1];
const fib = (i: number): number => { while (FIB.length <= i) FIB.push(FIB[FIB.length - 1] + FIB[FIB.length - 2]); return FIB[i]; };

/** Whole base bets needed to bring in `x` of them; tolerant of rounding when the payout is a fraction such as 7 to 6. */
const need = (x: number): number => Math.max(1, Math.ceil(x - 1e-9));

/**
 * The bet the progression calls for now, in base bets. `pays` is the bet's payout "to 1";
 * `target` is what a "target per run" win should leave you ahead, in base bets.
 */
export function unitsAt(id: ProgressionId, st: Stage, pays: number, target = config.progressions.defaultTarget, start = 1): number {
  switch (id) {
    // `start` is the size a regression opens with, in base bets.
    case 'regression': return st.level === 0 ? Math.max(1, start) : 1;
    case 'flat': return 1;
    case 'martingale': return need((st.lost + 1) / pays);
    case 'grand': return need((st.lost + st.level + 1) / pays);
    case 'target': return st.level === 0 ? 1 : need((st.lost + target) / pays);
    case 'fibonacci': return fib(st.level);
    case 'dalembert': return 1 + st.level;
    case 'paroli': return st.stake;
  }
}

/**
 * The stage after a spin on which `units` base bets were staked. `risk` is what a loss costs per unit:
 * 1 for a single bet, 2 for the same amount on each of two boxes.
 */
export function nextStage(id: ProgressionId, st: Stage, won: boolean, units: number, pays: number, risk = 1): Stage {
  switch (id) {
    case 'flat': return st;
    case 'regression': return won ? { ...firstStage(), level: 1 } : firstStage();
    case 'martingale': case 'grand': case 'target': return won ? firstStage() : { ...st, level: st.level + 1, lost: st.lost + units * risk };
    case 'fibonacci': return { ...st, level: won ? Math.max(0, st.level - 2) : st.level + 1 };
    case 'dalembert': return { ...st, level: won ? Math.max(0, st.level - 1) : st.level + 1 };
    case 'paroli': return won && st.level + 1 < PAROLI_WINS ? { ...st, level: st.level + 1, stake: Math.floor(units * (1 + pays / risk) + 1e-9) } : firstStage();
  }
}

/**
 * The stage after a spin, with a chase limit applied: after `chase` losing bets in a row the run
 * is given up and the next bet is the base bet again. 0 means no limit.
 */
export function advance(id: ProgressionId, st: Stage, won: boolean, units: number, pays: number, risk = 1, chase = 0): Stage {
  const streak = won ? 0 : (st.streak ?? 0) + 1;
  if (chase > 0 && streak >= chase) return { ...firstStage(), streak: 0, capped: true };
  const next = nextStage(id, st, won, units, pays, risk);
  return { level: next.level, lost: next.lost, stake: next.stake, streak };
}

export interface Rung {
  /** Losses in a row before this bet. */
  losses: number;
  bet: Cents;
  /** Money down if this bet loses too. */
  lostIfLoses: Cents;
  /** Exact chance of losing this bet and every one before it, starting from a fresh base bet. */
  chance: number;
  /** The bet is larger than the table or machine allows. */
  overMax: boolean;
}

/**
 * What a run of straight losses does: the bet the progression calls for after each
 * loss, the money down, and the exact chance of a losing run that long.
 */
export function losingRun(id: ProgressionId, spot: Spot, w: Wheel, base: Cents, maxBet: Cents, steps = config.progressions.ladderSteps, target?: number): Rung[] {
  const lose = 1 - toNumber(spotMath(spot, w).win), risk = spotRisk(spot);
  const rungs: Rung[] = [];
  let st = firstStage(), down = 0;
  for (let i = 0; i < steps; i++) {
    // `bet` is everything staked on the spin; the maximum applies to each box.
    const units = unitsAt(id, st, spot.pays, target), bet = units * base * risk, over = units * base > maxBet;
    down += bet;
    rungs.push({ losses: i, bet, lostIfLoses: down, chance: lose ** (i + 1), overMax: over });
    if (over) break;
    st = nextStage(id, st, false, units, spot.pays, risk);
  }
  return rungs;
}

export interface SessionPlan {
  base: Cents;
  /** Largest single bet the table or machine takes. */
  maxBet: Cents;
  bankroll: Cents;
  spins: number;
  /** 0 means not set. */
  lossLimit: Cents;
  winGoal: Cents;
  /** What a "target per run" win should leave you ahead, in base bets. */
  targetUnits?: number;
  /** Most losing bets in a row before the system goes back to the base bet. 0 or absent means no limit. */
  chaseLimit?: number;
  /** Treat the loss limit as a floor: no bet is made that could take the session below it. */
  hardStop?: boolean;
  /** The step by which the stop rises behind a winning session. 0 or absent means it stays put. */
  lockStep?: Cents;
  /** A second system for runs that start while the session is at least `ahead` up. */
  stepUp?: { id: ProgressionId; ahead: Cents };
}

export interface SessionResult {
  net: Cents; spins: number; wagered: Cents; biggest: Cents; broke: boolean; ranOut: boolean;
  /** The session ended at the loss limit. */
  stopped: boolean;
  /** The session ended at a stop that had risen: at break-even or ahead. */
  locked: boolean;
  /** At least one run was played with the step-up system. */
  steppedUp: boolean;
}

/**
 * Play one session. When the progression calls for a bet above the maximum or above
 * the money left, the run is abandoned and betting restarts at the base bet (`broke`).
 * The session ends at a limit, at the planned spins, or when even the base bet cannot be covered (`ranOut`).
 */
export function playProgression(id: ProgressionId, spot: Spot, w: Wheel, plan: SessionPlan, random: () => number): SessionResult {
  let money = plan.bankroll, st = firstStage(), spins = 0, wagered = 0, biggest = 0, broke = false, ranOut = false, stopped = false;
  let peak = 0, locked = false, steppedUp = false, active = id;
  const risk = spotRisk(spot), lockStep = plan.lockStep ?? 0;
  while (spins < plan.spins) {
    const net = money - plan.bankroll;
    if (net > peak) peak = net;
    // The stop: fixed, or risen behind the best result so far.
    const level = stopLevel(plan.lossLimit, lockStep, peak), raised = level !== null && level > -plan.lossLimit;
    if (level !== null && net <= level) { if (raised) locked = true; else stopped = true; break; }
    if (plan.winGoal > 0 && net >= plan.winGoal) break;
    // With a hard stop (a risen stop always is one), only the money above the stop can be bet.
    const hard = level !== null && (plan.hardStop || raised);
    const free = hard ? net - (level as number) : money;
    // Each run is played with one system: the step-up while the session is far enough ahead when the run starts.
    if (isFresh(st)) { active = plan.stepUp && net >= plan.stepUp.ahead ? plan.stepUp.id : id; if (active !== id) steppedUp = true; }
    let units = unitsAt(active, st, spot.pays, plan.targetUnits);
    if (units * plan.base > plan.maxBet || units * plan.base * risk > Math.min(free, money)) {
      if (units > 1) broke = true;
      st = firstStage(); units = 1;
      if (plan.base * risk > Math.min(free, money) || plan.base > plan.maxBet) {
        if (hard && plan.base <= plan.maxBet && plan.base * risk <= money) { if (raised) locked = true; else stopped = true; } else ranOut = true;
        break;
      }
    }
    // `bet` goes on each box; `staked` is everything on the spin.
    const bet = units * plan.base, staked = bet * risk;
    const won = spot.pockets.includes(w.pockets[Math.floor(random() * w.pockets.length)]);
    money += won ? bet * spot.pays : -staked;
    wagered += staked; spins++;
    if (staked > biggest) biggest = staked;
    st = advance(active, st, won, units, spot.pays, risk, plan.chaseLimit);
    // A win ends the run for the systems that return to the base bet; any fresh stage picks its system again.
  }
  return { net: money - plan.bankroll, spins, wagered, biggest, broke, ranOut, stopped, locked, steppedUp };
}

export interface ProgressionSummary {
  id: ProgressionId;
  sessions: number;
  /** Share of sessions that ended ahead. */
  aheadChance: number;
  /** Share that reached the win goal, when one is set. */
  goalChance: number;
  /** Share in which a run was abandoned because the next bet was over the maximum or the money left. */
  brokeChance: number;
  /** Share that could not cover even the base bet before the end. */
  ranOutChance: number;
  /** Share that ended at the loss limit. */
  stopChance: number;
  /** Share that ended at a stop that had risen: at break-even or ahead. */
  lockedChance: number;
  /** Share in which at least one run used the step-up system. */
  steppedChance: number;
  /** Results that 10%, 50% and 90% of sessions fell below. */
  p10: Cents; median: Cents; p90: Cents;
  /** The worst and best simulated sessions. */
  worst: Cents; best: Cents;
  /** Average money bet in a session, and the house edge on it: the session's average cost. */
  wagered: number; cost: number;
  /** Average result of the simulated sessions; close to minus the cost, differing only by chance. */
  mean: number;
  spins: number;
  /** The largest single bet in a typical session, and in the session with the largest. */
  typicalBiggest: Cents; biggest: Cents;
}

export function summarise(id: ProgressionId, spot: Spot, w: Wheel, plan: SessionPlan, sessions = config.progressions.sessions, seed = 20261213): ProgressionSummary | null {
  if (plan.base <= 0 || plan.spins <= 0 || plan.bankroll < plan.base * spotRisk(spot) || plan.maxBet < plan.base || !fits(id, spot)) return null;
  const random = seeded(seed);
  const nets: number[] = [], bigs: number[] = [];
  let ahead = 0, goal = 0, broke = 0, ranOut = 0, stopped = 0, locked = 0, stepped = 0, wagered = 0, spins = 0, total = 0;
  for (let i = 0; i < sessions; i++) {
    const r = playProgression(id, spot, w, plan, random);
    nets.push(r.net); bigs.push(r.biggest);
    total += r.net; wagered += r.wagered; spins += r.spins;
    if (r.net > 0) ahead++;
    if (plan.winGoal > 0 && r.net >= plan.winGoal) goal++;
    if (r.broke) broke++;
    if (r.ranOut) ranOut++;
    if (r.stopped) stopped++;
    if (r.locked) locked++;
    if (r.steppedUp) stepped++;
  }
  nets.sort((a, b) => a - b); bigs.sort((a, b) => a - b);
  const at = (list: number[], p: number) => list[Math.min(list.length - 1, Math.floor(p * list.length))];
  const edge = toNumber(spotMath(spot, w).edge);
  return {
    id, sessions, aheadChance: ahead / sessions, goalChance: goal / sessions, brokeChance: broke / sessions, ranOutChance: ranOut / sessions, stopChance: stopped / sessions, lockedChance: locked / sessions, steppedChance: stepped / sessions,
    p10: at(nets, 0.1), median: at(nets, 0.5), p90: at(nets, 0.9), worst: nets[0], best: nets[nets.length - 1],
    wagered: wagered / sessions, cost: (edge * wagered) / sessions, mean: total / sessions, spins: spins / sessions,
    typicalBiggest: at(bigs, 0.5), biggest: bigs[bigs.length - 1],
  };
}

/**
 * Whether a progression can be played on a bet. Paroli leaves the winnings on the bet; when a win is
 * smaller than the stake, as with two dozens, that is less than a whole base bet more and it never raises.
 */
export const fits = (id: ProgressionId, spot: Spot): boolean => id !== 'regression' && (id !== 'paroli' || spot.pays >= spotRisk(spot));

/** Every progression that fits the bet, on the same plan, each from the same seed. */
export const compareProgressions = (spot: Spot, w: Wheel, plan: SessionPlan, sessions?: number, seed?: number): ProgressionSummary[] =>
  PROGRESSIONS.map((p) => summarise(p.id, spot, w, plan, sessions, seed)).filter((s): s is ProgressionSummary => s !== null);
