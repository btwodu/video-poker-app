/**
 * Betting systems on one craps bet: rules for changing the size of the bet after
 * it wins or loses. A system moves once per decision of the bet, not once per
 * roll, so a session of so many rolls is turned into decisions using the exact
 * average number of rolls the bet takes to settle.
 *
 * None of the systems changes the house edge. The edge and the losing-run chances
 * are exact; the session figures are estimates from seeded simulated sessions.
 * The sizing rules themselves are shared with the roulette section.
 */
import config from '../data/craps.json';
import { betMath, type BetId, type BetMath, type TableRules } from './bets';
import { toNumber } from './frac';
import { seeded, simulate, type Summary } from './simulate';
import { findStrategy } from './strategies';
import { placeSixEightUnit, type Cents } from './table';
import {
  firstStage, nextStage, PROGRESSIONS, REGRESSION, unitsAt,
  type Progression, type ProgressionId, type ProgressionSummary, type Rung,
} from '../roulette/progressions';

export { PROGRESSIONS, findProgression } from '../roulette/progressions';
export type { ProgressionId, ProgressionSummary, Rung } from '../roulette/progressions';

/** The systems offered at craps: the shared ones, then the regression. */
export const CRAPS_SYSTEMS: Progression[] = [...PROGRESSIONS, REGRESSION];
export const DEFAULT_START: number = config.systems.defaultStart;
/**
 * Whether a system can be played on a bet. A regression makes its bet smaller while it is up,
 * which only a place bet allows: a line bet cannot be reduced and a field bet lasts one roll.
 */
export const offered = (id: ProgressionId, bet: string): boolean => id !== 'regression' || config.systems.regressionBets.includes(bet);
export const systemsFor = (bet: string): Progression[] => CRAPS_SYSTEMS.filter((p) => offered(p.id, bet));

export const SYSTEM_BETS = config.systems.bets as BetId[];

/** One bet as a system sees it: how often it wins, loses or pushes, and what it pays. */
export interface Proposition {
  id: BetId;
  name: string;
  math: BetMath;
  /** Each way the bet can settle: its chance and the result per dollar bet. */
  outcomes: { p: number; net: number }[];
  /** The smallest winning payout "to 1"; a system sizes its bets on this. */
  pays: number;
  /** Chance a settled bet loses, leaving pushes aside. */
  loseWhenDecided: number;
  /** Average rolls until the bet settles. */
  rollsPerDecision: number;
  edge: number;
  /** The base bet: the table minimum, or the next $6 step on the 6 and 8 so the bet is paid in full. */
  base: Cents;
}

export function proposition(id: BetId, rules: TableRules): Proposition {
  const math = betMath(id, rules);
  const outcomes = math.outcomes.map((o) => ({ p: toNumber(o.p), net: toNumber(o.net) }));
  const win = toNumber(math.win), lose = toNumber(math.lose);
  return {
    id, name: math.name, math, outcomes,
    pays: Math.min(...outcomes.filter((o) => o.net > 0).map((o) => o.net)),
    loseWhenDecided: lose / (win + lose), rollsPerDecision: toNumber(math.rolls), edge: toNumber(math.edge),
    base: id === 'place6' || id === 'place8' ? placeSixEightUnit(rules.minimumCents) : rules.minimumCents,
  };
}

/**
 * What a run of straight losses does: the bet the system calls for after each loss,
 * the money down, and the exact chance of a losing run that long (pushes aside).
 */
export function losingRun(id: ProgressionId, prop: Proposition, maxBet: Cents, target: number, steps = config.systems.ladderSteps): Rung[] {
  const rungs: Rung[] = [];
  let st = firstStage(), down = 0;
  for (let i = 0; i < steps; i++) {
    const units = unitsAt(id, st, prop.pays, target), bet = units * prop.base;
    down += bet;
    rungs.push({ losses: i, bet, lostIfLoses: down, chance: prop.loseWhenDecided ** (i + 1), overMax: bet > maxBet });
    if (bet > maxBet) break;
    st = nextStage(id, st, false, units, prop.pays);
  }
  return rungs;
}

export interface SystemPlan {
  /** Largest single bet the table takes. */
  maxBet: Cents;
  bankroll: Cents;
  /** Rolls the session is planned to last. */
  rolls: number;
  /** 0 means not set. */
  lossLimit: Cents;
  winGoal: Cents;
  /** What a "target per run" win should leave you ahead, in base bets. */
  targetUnits: number;
  /** The size a regression opens with, in base bets. */
  startUnits?: number;
}

/** Decisions of the bet that fit in the planned rolls. */
export const decisionsIn = (prop: Proposition, rolls: number): number => Math.max(1, Math.round(rolls / prop.rollsPerDecision));

export interface SystemResult { net: Cents; decisions: number; wagered: Cents; biggest: Cents; broke: boolean; ranOut: boolean }

/**
 * Play one session. As in the roulette comparison, a bet over the maximum or over the
 * money left ends the run and the system restarts at the base bet. A push leaves the
 * bet and the system where they were.
 */
export function playSystem(id: ProgressionId, prop: Proposition, plan: SystemPlan, random: () => number): SystemResult {
  const limit = decisionsIn(prop, plan.rolls), start = plan.startUnits ?? DEFAULT_START;
  let money = plan.bankroll, st = firstStage(), decisions = 0, wagered = 0, biggest = 0, broke = false, ranOut = false;
  while (decisions < limit) {
    const net = money - plan.bankroll;
    if ((plan.lossLimit > 0 && net <= -plan.lossLimit) || (plan.winGoal > 0 && net >= plan.winGoal)) break;
    let units = unitsAt(id, st, prop.pays, plan.targetUnits, start);
    if (units * prop.base > plan.maxBet || units * prop.base > money) {
      if (units > 1) broke = true;
      st = firstStage(); units = 1;
      if (prop.base > money || prop.base > plan.maxBet) { ranOut = true; break; }
    }
    const bet = units * prop.base;
    let draw = random(), result = prop.outcomes[prop.outcomes.length - 1].net;
    for (const o of prop.outcomes) { if (draw < o.p) { result = o.net; break; } draw -= o.p; }
    money += Math.round(bet * result);
    wagered += bet; decisions++;
    if (bet > biggest) biggest = bet;
    if (result !== 0) st = nextStage(id, st, result > 0, units, prop.pays);
  }
  return { net: money - plan.bankroll, decisions, wagered, biggest, broke, ranOut };
}

/** The same figures the roulette comparison reports; `spins` here counts decisions of the bet. */
export function summarise(id: ProgressionId, prop: Proposition, plan: SystemPlan, sessions = config.systems.sessions, seed = 20261214): ProgressionSummary | null {
  if (plan.rolls <= 0 || plan.bankroll < prop.base || plan.maxBet < prop.base || !offered(id, prop.id)) return null;
  const random = seeded(seed);
  const nets: number[] = [], bigs: number[] = [];
  let ahead = 0, goal = 0, broke = 0, ranOut = 0, wagered = 0, decisions = 0, total = 0;
  for (let i = 0; i < sessions; i++) {
    const r = playSystem(id, prop, plan, random);
    nets.push(r.net); bigs.push(r.biggest);
    total += r.net; wagered += r.wagered; decisions += r.decisions;
    if (r.net > 0) ahead++;
    if (plan.winGoal > 0 && r.net >= plan.winGoal) goal++;
    if (r.broke) broke++;
    if (r.ranOut) ranOut++;
  }
  nets.sort((a, b) => a - b); bigs.sort((a, b) => a - b);
  const at = (list: number[], p: number) => list[Math.min(list.length - 1, Math.floor(p * list.length))];
  return {
    id, sessions, aheadChance: ahead / sessions, goalChance: goal / sessions, brokeChance: broke / sessions, ranOutChance: ranOut / sessions, stopChance: 0, lockedChance: 0, steppedChance: 0,
    p10: at(nets, 0.1), median: at(nets, 0.5), p90: at(nets, 0.9), worst: nets[0], best: nets[nets.length - 1],
    wagered: wagered / sessions, cost: (prop.edge * wagered) / sessions, mean: total / sessions, spins: decisions / sessions,
    typicalBiggest: at(bigs, 0.5), biggest: bigs[bigs.length - 1],
  };
}

export const compareSystems = (prop: Proposition, plan: SystemPlan, sessions?: number, seed?: number): ProgressionSummary[] =>
  CRAPS_SYSTEMS.map((p) => summarise(p.id, prop, plan, sessions, seed)).filter((s): s is ProgressionSummary => s !== null);

/**
 * The comparison a craps player should see beside any system: a flat pass line bet with
 * odds, the one bet on the table with no house edge. It comes from the strategy
 * simulation, which rolls the dice; it has a win goal but no loss limit.
 */
export function oddsReference(rules: TableRules, plan: SystemPlan, sessions = config.systems.sessions): Summary {
  const strategy = findStrategy('pass-odds');
  if (!strategy) throw new Error('The pass line with odds strategy is missing');
  return simulate(strategy, rules, { bankroll: plan.bankroll, rolls: plan.rolls, winGoal: plan.winGoal }, sessions);
}
