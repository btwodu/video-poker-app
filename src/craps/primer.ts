/**
 * Figures and table pictures for the "how to play" walk-through. Nothing here is typed in:
 * the chances come from the 36 ways two dice can land and the payouts from the bet maths.
 */
import { betMath, POINTS, trueOdds, WAYS, type Point, type TableRules } from './bets';
import { addOdds } from './coach';
import { frac, type Frac } from './frac';
import { bet, type Cents, type Table } from './table';

const ways = (totals: number[]): number => totals.reduce((n, t) => n + WAYS[t], 0);

export interface RollGroup { totals: number[]; ways: number; chance: Frac }
const group = (totals: number[]): RollGroup => ({ totals, ways: ways(totals), chance: frac(ways(totals), 36) });

/** What the come-out roll does to a pass line bet. */
export const comeOut = (): { win: RollGroup; lose: RollGroup; point: RollGroup } =>
  ({ win: group([7, 11]), lose: group([2, 3, 12]), point: group([...POINTS]) });

export interface PointChance { points: [Point, Point]; ways: number; sevenWays: number; win: Frac; odds: Frac }
/** For each pair of points: the ways to roll it against the ways to roll a 7, and what odds on it pay. */
export const pointChances = (): PointChance[] =>
  ([[4, 10], [5, 9], [6, 8]] as [Point, Point][]).map((points) => {
    const w = WAYS[points[0]];
    return { points, ways: w, sevenWays: WAYS[7], win: frac(w, w + WAYS[7]), odds: trueOdds(points[0]) };
  });

/** Every way two dice can land: row is the first die, column the second, each cell the total. */
export const diceGrid = (): number[][] => [1, 2, 3, 4, 5, 6].map((a) => [1, 2, 3, 4, 5, 6].map((b) => a + b));

/** "6 to 5" for a payout fraction. */
export const toOne = (f: Frac): string => `${f.n} to ${f.d}`;

export interface Picture {
  table: Table;
  /** Areas to light up; null lights the whole layout. */
  lit: string[] | null;
  dice?: [number, number];
}

export interface PrimerFigures {
  minimum: Cents;
  /** Full odds behind a minimum pass line bet on a point of 6, and what they win. */
  odds: Cents;
  oddsWin: Cents;
  passWin: Frac;
  passEdge: Frac;
  pictures: { empty: Picture; pass: Picture; point: Picture; odds: Picture; rest: Picture };
}

/** The example point used in the pictures. */
export const EXAMPLE_POINT: Point = 6;

export function primerFigures(rules: TableRules): PrimerFigures {
  const min = rules.minimumCents;
  const line: Table = { point: null, bets: [bet('pass', min)] };
  const onPoint: Table = { point: EXAMPLE_POINT, bets: [bet('pass', min)] };
  const withOdds = addOdds(onPoint, 0, rules, Number.MAX_SAFE_INTEGER).table;
  const odds = withOdds.bets[0].odds, pay = trueOdds(EXAMPLE_POINT);
  const pass = betMath('pass', rules);
  return {
    minimum: min, odds, oddsWin: Math.floor((odds * pay.n) / pay.d), passWin: pass.win, passEdge: pass.edge,
    pictures: {
      empty: { table: { point: null, bets: [] }, lit: null },
      pass: { table: line, lit: ['pass'] },
      point: { table: onPoint, lit: ['pass', `place${EXAMPLE_POINT}`], dice: [4, 2] },
      odds: { table: withOdds, lit: ['pass'] },
      rest: { table: { point: null, bets: [] }, lit: ['dontPass', 'come', 'dontCome', 'field', 'place4', 'place5', 'place6', 'place8', 'place9', 'place10', 'anySeven'] },
    },
  };
}

export const STEP_TITLES = [
  'The idea', 'The puck', 'The pass line', 'The come-out roll', 'Playing the point', 'Why the 7 matters', 'Odds', 'Everything else', 'Try a round',
] as const;

export type ThrowOutcome = 'win' | 'lose' | 'point' | 'nothing';
export interface Throw {
  total: number;
  outcome: ThrowOutcome;
  /** The point after this throw; null when the next throw is a come-out roll. */
  point: Point | null;
  /** What the throw did to a pass line bet, in words. */
  text: string;
}

const money = (cents: Cents) => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** One throw as it bears on a pass line bet of `amount`, with the point as it stood before the throw. */
export function narrate(point: Point | null, die1: number, die2: number, amount: Cents): Throw {
  const total = die1 + die2, c = comeOut();
  if (point === null) {
    if (c.win.totals.includes(total)) return { total, outcome: 'win', point: null, text: `Come-out roll: ${total}. The pass line wins ${money(amount)}. The puck stays OFF.` };
    if (c.lose.totals.includes(total)) return { total, outcome: 'lose', point: null, text: `Come-out roll: ${total}, craps. The pass line loses ${money(amount)}. The puck stays OFF.` };
    return { total, outcome: 'point', point: total as Point, text: `Come-out roll: ${total}. The point is ${total} and the puck goes ON. The bet stays.` };
  }
  if (total === point) return { total, outcome: 'win', point: null, text: `${total}: the point. The pass line wins ${money(amount)}. The puck goes OFF for a new round.` };
  if (total === 7) return { total, outcome: 'lose', point: null, text: `7: seven out. The pass line loses ${money(amount)}. The puck goes OFF and the dice pass on.` };
  return { total, outcome: 'nothing', point, text: `${total}: not the point (${point}) and not a 7. Nothing happens to the bet. Roll again.` };
}
