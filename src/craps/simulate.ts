/**
 * Session simulation: play a strategy for a set number of rolls, many times
 * over, and report what happened. The random numbers come from a seeded
 * generator, so the same inputs always give the same figures. These are
 * estimates from a finite number of sessions; show them with "≈".
 */
import { betMath, type BetId, type TableRules } from './bets';
import { toNumber } from './frac';
import type { Strategy } from './strategies';
import { emptyTable, onTable, settle, type Cents, type Table, type TableBet } from './table';

/** A small, fast seeded generator (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The exact expected loss per dollar of each bet the strategies make. Line and
 * come bets are charged once when made (they always play to a decision); place
 * bets are charged for each roll they are working, because they can be taken down.
 */
export interface CostRates { perBet: Partial<Record<TableBet['kind'], number>>; placePerRoll: Record<number, number> }

export function costRates(rules: TableRules): CostRates {
  const perBet: CostRates['perBet'] = {};
  for (const kind of ['pass', 'dontPass', 'come', 'dontCome'] as const) perBet[kind] = -toNumber(betMath(kind, rules).ev);
  const placePerRoll: Record<number, number> = {};
  for (const n of [4, 5, 6, 8, 9, 10]) placePerRoll[n] = toNumber(betMath(`place${n}` as BetId, rules).edgePerRoll);
  return { perBet, placePerRoll };
}

export interface SessionPlan {
  /** Money brought to the table. */
  bankroll: Cents;
  /** Rolls the session is planned to last. */
  rolls: number;
  /** Stop making new bets once ahead by this much; 0 for no win goal. */
  winGoal: Cents;
}

export interface SessionResult {
  /** Final money less the bankroll. */
  net: Cents;
  /** Rolls actually played before stopping. */
  rolls: number;
  /** Ran out of money for the next bet before the planned end. */
  bust: boolean;
  /** Stopped because the win goal was reached. */
  hitGoal: boolean;
  /** The most that was ever needed from the bankroll (rack at its lowest), for sizing a bankroll. */
  needed: Cents;
  /** Total of all new money put on the layout. */
  wagered: Cents;
  /** Sum over rolls of the money on the layout, for the average at risk. */
  exposure: number;
  /** Exact expected loss of the bets this session made, in cents. Far steadier than the result itself. */
  expectedCost: number;
}

/**
 * Take down everything a player may remove: place, buy, big and hardway bets,
 * all odds, and don't-side flat bets. Pass and come flat bets must stay.
 */
function takeDown(table: Table): Cents {
  let back = 0;
  const kept = [];
  for (const b of table.bets) {
    back += b.odds; b.odds = 0;
    if (b.kind === 'pass' || b.kind === 'come') kept.push(b);
    else back += b.amount;
  }
  table.bets = kept;
  return back;
}

/** Play one session. `unlimited` ignores the bankroll, to measure how much a session would have needed. */
export function playSession(
  strategy: Strategy, rules: TableRules, plan: SessionPlan, random: () => number, unlimited = false, rates: CostRates = costRates(rules),
): SessionResult {
  const table = emptyTable();
  const start = unlimited ? Number.MAX_SAFE_INTEGER / 4 : plan.bankroll;
  let rack = start, low = start, wagered = 0, exposure = 0, rolls = 0, expectedCost = 0;
  let stopped = false, bust = false, hitGoal = false;

  // Keep rolling until the planned rolls are done, then until the bets that cannot be removed are settled.
  for (let guard = 0; guard < plan.rolls + 2000; guard++) {
    if (!stopped) {
      if (rolls >= plan.rolls) stopped = true;
      else if (plan.winGoal > 0 && rack + onTable(table) - start >= plan.winGoal) { stopped = true; hitGoal = true; }
      else {
        const before = table.bets.length;
        const spent = strategy.act(table, rack, rules);
        for (let i = before; i < table.bets.length; i++) expectedCost += table.bets[i].amount * (rates.perBet[table.bets[i].kind] ?? 0);
        if (spent < 0) { stopped = true; bust = true; }
        else { rack -= spent; wagered += spent; if (rack < low) low = rack; }
      }
      if (stopped) rack += takeDown(table);
    }
    if (stopped && table.bets.length === 0) break;
    const die1 = 1 + Math.floor(random() * 6), die2 = 1 + Math.floor(random() * 6);
    if (!stopped) { rolls++; exposure += onTable(table); }
    if (table.point !== null) {
      for (const b of table.bets) if (b.kind === 'place') expectedCost += b.amount * rates.placePerRoll[b.number as number];
    } else if (die1 + die2 === 12) {
      // A don't pass bet that pushes on the barred 12 stays up: in effect a new bet.
      for (const b of table.bets) if (b.kind === 'dontPass') expectedCost += b.amount * (rates.perBet.dontPass ?? 0);
    }
    rack += settle(table, die1, die2, rules);
  }
  return { net: rack - start, rolls, bust, hitGoal, needed: start - low, wagered, exposure, expectedCost };
}

export interface Summary {
  sessions: number;
  /** Average result of a session. Negative is the cost. */
  mean: Cents;
  /** Average exact expected loss of the bets made in a session: the cost, without the luck. */
  cost: Cents;
  /** That cost per 100 rolls actually played. */
  costPer100Rolls: number;
  /** Results that 10%, 50% and 90% of sessions fell below. */
  p10: Cents;
  median: Cents;
  p90: Cents;
  /** Share of sessions that ran out of money before the planned end. */
  bustChance: number;
  /** Share that reached the win goal (0 when there is none). */
  goalChance: number;
  /** Share that finished ahead. */
  aheadChance: number;
  /** Average rolls played. */
  rolls: number;
  /** Average money on the layout per roll. */
  atRisk: Cents;
  /** Average new money bet per 100 rolls. */
  wageredPer100Rolls: Cents;
}

const percentile = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];

/** Simulate many sessions of one strategy with the player's bankroll and win goal. */
export function simulate(strategy: Strategy, rules: TableRules, plan: SessionPlan, sessions: number, seed = 20261213): Summary {
  const random = seeded(seed);
  const nets: number[] = [];
  const rates = costRates(rules);
  let total = 0, rolls = 0, bust = 0, goal = 0, ahead = 0, exposure = 0, wagered = 0, cost = 0;
  for (let i = 0; i < sessions; i++) {
    const r = playSession(strategy, rules, plan, random, false, rates);
    nets.push(r.net); total += r.net; cost += r.expectedCost; rolls += r.rolls; exposure += r.exposure; wagered += r.wagered;
    if (r.bust) bust++;
    if (r.hitGoal) goal++;
    if (r.net > 0) ahead++;
  }
  nets.sort((a, b) => a - b);
  return {
    sessions, mean: Math.round(total / sessions), cost: Math.round(cost / sessions), costPer100Rolls: rolls ? (cost / rolls) * 100 : 0,
    p10: percentile(nets, 0.1), median: percentile(nets, 0.5), p90: percentile(nets, 0.9),
    bustChance: bust / sessions, goalChance: goal / sessions, aheadChance: ahead / sessions,
    rolls: rolls / sessions, atRisk: rolls ? Math.round(exposure / rolls) : 0,
    wageredPer100Rolls: rolls ? Math.round((wagered / rolls) * 100) : 0,
  };
}

export interface BankrollNeed {
  sessions: number;
  /** Bankroll that would have lasted the whole session this share of the time. */
  lasts50: Cents;
  lasts75: Cents;
  lasts90: Cents;
  lasts95: Cents;
}

/**
 * How much bankroll a full session of this strategy needs, found by playing
 * with unlimited money and recording the most each session ever drew down.
 */
export function bankrollNeed(strategy: Strategy, rules: TableRules, rolls: number, sessions: number, seed = 20261213): BankrollNeed {
  const random = seeded(seed);
  const rates = costRates(rules);
  const needs: number[] = [];
  for (let i = 0; i < sessions; i++) needs.push(playSession(strategy, rules, { bankroll: 0, rolls, winGoal: 0 }, random, true, rates).needed);
  needs.sort((a, b) => a - b);
  return { sessions, lasts50: percentile(needs, 0.5), lasts75: percentile(needs, 0.75), lasts90: percentile(needs, 0.9), lasts95: percentile(needs, 0.95) };
}
