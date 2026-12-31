/**
 * Session boundaries: what a failed run of a system costs, and the largest base bet a
 * bankroll funds once a stop and a chase limit are set. These are the player's own rules
 * turned into sizes. They limit what is at risk; they do not change the house edge.
 */
import config from '../data/roulette.json';
import { spotRisk, type Cents, type Spot } from './bets';
import { firstStage, fits, nextStage, PROGRESSIONS, unitsAt, type ProgressionId } from './progressions';

/** The bets of a run of `chase` straight losses, in base bets on each box. */
export function chaseBets(id: ProgressionId, spot: Spot, chase: number, target?: number): number[] {
  const bets: number[] = [];
  let st = firstStage();
  for (let i = 0; i < chase; i++) {
    const units = unitsAt(id, st, spot.pays, target);
    bets.push(units);
    st = nextStage(id, st, false, units, spot.pays, spotRisk(spot));
  }
  return bets;
}

/** What a run costs when every bet in it loses, in base bets. */
export const failedRunUnits = (id: ProgressionId, spot: Spot, chase: number, target?: number): number =>
  chaseBets(id, spot, chase, target).reduce((t, u) => t + u, 0) * spotRisk(spot);

/** The money the stop lets a session lose. */
export const stopBudget = (bankroll: Cents, stopPercent: number): Cents => Math.round((bankroll * stopPercent) / 100);

export interface Sizing {
  /** The run's bets and what losing all of them costs, in base bets. */
  bets: number[]; runUnits: number;
  /** What the stop lets the session lose. */
  budget: Cents;
  /** Failed runs the stop absorbs at the base bet in use. */
  absorbs: number;
  /** The largest base bet that keeps the cushion of failed runs inside the stop. */
  largestBase: Cents;
  /** The machine's largest chip no bigger than that, or null when even its smallest chip is too big. */
  chip: Cents | null;
  /** The base bet in use is no bigger than `largestBase`. */
  fits: boolean;
  /** The largest bet of the run, in base bets: what the chase limit guarantees is never exceeded. */
  biggestUnits: number;
}

/** How a system's runs sit inside the stop. Null when there is no stop or no chase limit to size against. */
export function sizing(id: ProgressionId, spot: Spot, o: {
  bankroll: Cents; stopPercent: number; chase: number; base: Cents; chips: Cents[]; target?: number; cushion?: number;
}): Sizing | null {
  if (!(o.stopPercent > 0) || !(o.chase > 0) || !(o.base > 0)) return null;
  const bets = chaseBets(id, spot, o.chase, o.target), runUnits = bets.reduce((t, u) => t + u, 0) * spotRisk(spot);
  const budget = stopBudget(o.bankroll, o.stopPercent), cushion = o.cushion ?? config.progressions.cushionRuns;
  const largestBase = Math.floor(budget / (runUnits * cushion));
  const fitting = o.chips.filter((c) => c <= largestBase);
  return {
    bets, runUnits, budget, absorbs: Math.floor(budget / (runUnits * o.base)), largestBase,
    chip: fitting.length ? Math.max(...fitting) : null, fits: o.base <= largestBase, biggestUnits: Math.max(...bets),
  };
}

/**
 * The step-up for a session: the second system and how far ahead a run must start to use it,
 * which is what one failed run of it costs. Null when it is off, has no chase limit to size
 * against, or does not fit the bet.
 */
export function stepUpPlan(stepUpId: string, spot: Spot, chase: number, base: Cents, target?: number): { id: ProgressionId; ahead: Cents } | null {
  const p = PROGRESSIONS.find((x) => x.id === stepUpId);
  if (!p || !(chase > 0) || !fits(p.id, spot)) return null;
  return { id: p.id, ahead: failedRunUnits(p.id, spot, chase, target) * base };
}
