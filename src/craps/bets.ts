/**
 * Exact maths for every craps bet the app knows, worked out from the 36 dice
 * combinations and the payouts in src/data/craps.json. Nothing here is a
 * looked-up percentage.
 *
 * Each bet is reduced to a list of outcomes (probability and net result per
 * unit bet) plus the expected number of rolls it takes to resolve. Expected
 * value, house edge, cost per roll and variance all follow from those.
 */
import config from '../data/craps.json';
import { add, div, frac, mul, neg, ONE, sub, sum, toNumber, ZERO, type Frac } from './frac';

export const POINTS = [4, 5, 6, 8, 9, 10] as const;
export type Point = (typeof POINTS)[number];

/** Ways to roll each total with two dice. */
export const WAYS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
const TOTALS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** Probability of a total on one roll. */
export const rollProb = (total: number): Frac => frac(WAYS[total] ?? 0, 36);

export type OddsMultiples = Record<Point, number>;

/** The rules that vary from table to table. */
export interface TableRules {
  /** Largest odds bet allowed, as a multiple of the flat bet, by point. */
  oddsMultiples: OddsMultiples;
  /** What the field pays on a 12: 2 (double) or 3 (triple). */
  field12: number;
  /** Buy-bet commission: charged when the bet is made, or only when it wins. */
  buyCommission: 'upfront' | 'onWin';
  /** Table minimum in cents. */
  minimumCents: number;
}

type Ratio = [number, number];
const ratio = ([n, d]: Ratio | number[]): Frac => frac(n, d);
const PAY = config.payouts;
const placePay = (n: Point): Frac => ratio((PAY.place as Record<string, number[]>)[String(n)]);
const hardPay = (n: number): Frac => ratio((PAY.hardways as Record<string, number[]>)[String(n)]);

export function defaultRules(): TableRules {
  const d = config.rules.defaults;
  return {
    oddsMultiples: oddsPreset(d.odds), field12: d.field12,
    buyCommission: d.buyCommission as TableRules['buyCommission'], minimumCents: d.minimumCents,
  };
}

export function oddsPreset(id: string): OddsMultiples {
  const preset = config.rules.oddsPresets.find((p) => p.id === id);
  if (!preset) throw new Error(`Unknown odds preset "${id}"`);
  const m = preset.multiples as Record<string, number>;
  return { 4: m['4'], 5: m['5'], 6: m['6'], 8: m['8'], 9: m['9'], 10: m['10'] };
}

export type BetGroup = 'line' | 'odds' | 'place' | 'field' | 'hardway' | 'proposition';

export type BetId =
  | 'pass' | 'dontPass' | 'come' | 'dontCome'
  | 'place4' | 'place5' | 'place6' | 'place8' | 'place9' | 'place10'
  | 'buy4' | 'buy10' | 'big6' | 'big8' | 'field'
  | 'hard4' | 'hard6' | 'hard8' | 'hard10'
  | 'anySeven' | 'anyCraps' | 'yo' | 'aceDeuce' | 'aces' | 'boxcars' | 'horn';

export const BET_IDS: BetId[] = [
  'pass', 'dontPass', 'come', 'dontCome',
  'place6', 'place8', 'place5', 'place9', 'place4', 'place10', 'buy4', 'buy10',
  'field', 'big6', 'big8', 'hard6', 'hard8', 'hard4', 'hard10',
  'anySeven', 'anyCraps', 'yo', 'aceDeuce', 'aces', 'boxcars', 'horn',
];

export interface Outcome { label: string; p: Frac; /** Net result per unit bet: +pay on a win, -1 on a loss, 0 on a push. */ net: Frac }

export interface BetMath {
  id: string;
  name: string;
  group: BetGroup;
  /** "7 to 6", or a short description where one ratio does not cover it. */
  pays: string;
  outcomes: Outcome[];
  /** Money put up per unit bet, including any commission paid up front. */
  outlay: Frac;
  /** Expected result per unit bet (negative: the player's cost). */
  ev: Frac;
  /** House edge: expected loss as a share of the money put up. */
  edge: Frac;
  win: Frac;
  lose: Frac;
  push: Frac;
  /** Expected number of rolls until the bet is resolved. */
  rolls: Frac;
  /** Expected loss per roll while the bet is up, as a share of the money put up. */
  edgePerRoll: Frac;
  /** Variance of the result per unit bet. */
  variance: number;
}

const ratioText = (f: Frac): string => `${f.n} to ${f.d}`;

function build(
  id: string, name: string, group: BetGroup, pays: string, outcomes: Outcome[], rolls: Frac, outlay: Frac = ONE,
): BetMath {
  const total = sum(outcomes.map((o) => o.p));
  if (total.n !== total.d) throw new Error(`${id}: outcome probabilities sum to ${total.n}/${total.d}, not 1`);
  const ev = sum(outcomes.map((o) => mul(o.p, o.net)));
  const edge = div(neg(ev), outlay);
  const pick = (test: (net: Frac) => boolean) => sum(outcomes.filter((o) => test(o.net)).map((o) => o.p));
  const second = outcomes.reduce((acc, o) => acc + toNumber(o.p) * toNumber(o.net) ** 2, 0);
  return {
    id, name, group, pays, outcomes, outlay, ev, edge,
    win: pick((n) => n.n > 0), lose: pick((n) => n.n < 0), push: pick((n) => n.n === 0),
    rolls, edgePerRoll: div(edge, rolls), variance: second - toNumber(ev) ** 2,
  };
}

/** A bet that stays up until one of two sets of rolls appears: wins on `winWays`, loses on `loseWays`. */
function untilBet(id: string, name: string, group: BetGroup, pay: Frac, winWays: number, loseWays: number, extra?: { commission?: Frac; onWin?: boolean; pays?: string }): BetMath {
  const decided = winWays + loseWays;
  const commission = extra?.commission ?? ZERO;
  const upfront = extra?.onWin ? ZERO : commission;
  const onWin = extra?.onWin ? commission : ZERO;
  return build(id, name, group, extra?.pays ?? ratioText(pay), [
    { label: 'wins', p: frac(winWays, decided), net: sub(sub(pay, onWin), upfront) },
    { label: 'loses', p: frac(loseWays, decided), net: sub(neg(ONE), upfront) },
  ], frac(36, decided), add(ONE, upfront));
}

/** A bet settled by the very next roll. `net` gives the result for each total, per unit bet. */
function oneRoll(id: string, name: string, group: BetGroup, pays: string, net: (total: number) => Frac): BetMath {
  const byNet = new Map<string, Outcome>();
  for (const total of TOTALS) {
    const result = net(total);
    const key = `${result.n}/${result.d}`;
    const existing = byNet.get(key);
    const p = rollProb(total);
    if (existing) existing.p = add(existing.p, p);
    else byNet.set(key, { label: result.n > 0 ? `pays ${result.n}${result.d === 1 ? '' : `/${result.d}`}` : result.n === 0 ? 'push' : 'loses', p, net: result });
  }
  return build(id, name, group, pays, [...byNet.values()], ONE);
}

/** Pass line and come: win on 7 or 11 first, lose on 2, 3 or 12, otherwise make the point before a 7. */
function lineBet(id: string, name: string, right: boolean): BetMath {
  const bar = config.rules.barNumber;
  let win = ZERO, lose = ZERO, push = ZERO;
  let rolls = ONE; // the come-out roll
  for (const total of TOTALS) {
    const p = rollProb(total);
    if (total === 7 || total === 11) { if (right) win = add(win, p); else lose = add(lose, p); continue; }
    if (total === 2 || total === 3 || total === 12) {
      if (right) lose = add(lose, p);
      else if (total === bar) push = add(push, p);
      else win = add(win, p);
      continue;
    }
    const made = frac(WAYS[total], WAYS[total] + 6);       // point before seven
    const sevenOut = sub(ONE, made);
    win = add(win, mul(p, right ? made : sevenOut));
    lose = add(lose, mul(p, right ? sevenOut : made));
    rolls = add(rolls, mul(p, frac(36, WAYS[total] + 6))); // rolls to settle the point
  }
  const outcomes: Outcome[] = [{ label: 'wins', p: win, net: ONE }, { label: 'loses', p: lose, net: neg(ONE) }];
  if (push.n > 0) outcomes.push({ label: `push (${bar} is barred)`, p: push, net: ZERO });
  return build(id, name, 'line', '1 to 1', outcomes, rolls);
}

/** Exact maths for one bet under the given table rules. */
export function betMath(id: BetId, rules: TableRules = defaultRules()): BetMath {
  switch (id) {
    case 'pass': return lineBet(id, 'Pass line', true);
    case 'come': return lineBet(id, 'Come', true);
    case 'dontPass': return lineBet(id, "Don't pass", false);
    case 'dontCome': return lineBet(id, "Don't come", false);
    case 'place4': case 'place5': case 'place6': case 'place8': case 'place9': case 'place10': {
      const n = Number(id.slice(5)) as Point;
      return untilBet(id, `Place ${n}`, 'place', placePay(n), WAYS[n], 6);
    }
    case 'buy4': case 'buy10': {
      const n = Number(id.slice(3)) as Point;
      const onWin = rules.buyCommission === 'onWin';
      return untilBet(id, `Buy ${n}`, 'place', frac(6, WAYS[n]), WAYS[n], 6, {
        commission: ratio(PAY.buyCommission), onWin, pays: `2 to 1 less 5% commission${onWin ? ' on a win' : ''}`,
      });
    }
    case 'big6': case 'big8': return untilBet(id, `Big ${id.slice(3)}`, 'place', ratio(PAY.big), 5, 6);
    case 'hard4': case 'hard6': case 'hard8': case 'hard10': {
      const n = Number(id.slice(4));
      // One hard way to win; loses to a seven or to the number rolled the easy way.
      return untilBet(id, `Hard ${n}`, 'hardway', hardPay(n), 1, 6 + (WAYS[n] - 1));
    }
    case 'field': {
      const even = PAY.field.evenMoney;
      const twelve = frac(rules.field12);
      return oneRoll(id, 'Field', 'field', `1 to 1; 2 pays ${ratioText(ratio(PAY.field.two))}, 12 pays ${rules.field12} to 1`, (t) =>
        even.includes(t) ? ONE : t === 2 ? ratio(PAY.field.two) : t === 12 ? twelve : neg(ONE));
    }
    case 'anySeven': return oneRoll(id, 'Any seven', 'proposition', ratioText(ratio(PAY.anySeven)), (t) => (t === 7 ? ratio(PAY.anySeven) : neg(ONE)));
    case 'anyCraps': return oneRoll(id, 'Any craps', 'proposition', ratioText(ratio(PAY.anyCraps)), (t) => (t === 2 || t === 3 || t === 12 ? ratio(PAY.anyCraps) : neg(ONE)));
    case 'yo': return oneRoll(id, 'Yo (eleven)', 'proposition', ratioText(ratio(PAY.yo)), (t) => (t === 11 ? ratio(PAY.yo) : neg(ONE)));
    case 'aceDeuce': return oneRoll(id, 'Ace-deuce (three)', 'proposition', ratioText(ratio(PAY.aceDeuce)), (t) => (t === 3 ? ratio(PAY.aceDeuce) : neg(ONE)));
    case 'aces': return oneRoll(id, 'Aces (two)', 'proposition', ratioText(ratio(PAY.aces)), (t) => (t === 2 ? ratio(PAY.aces) : neg(ONE)));
    case 'boxcars': return oneRoll(id, 'Boxcars (twelve)', 'proposition', ratioText(ratio(PAY.boxcars)), (t) => (t === 12 ? ratio(PAY.boxcars) : neg(ONE)));
    case 'horn': {
      // Four equal bets on 2, 3, 11 and 12: one wins, the other three lose. Results are per unit of the whole horn bet.
      const part = (pay: Frac) => div(sub(pay, frac(3)), frac(4));
      const pays: Record<number, Frac> = { 2: ratio(PAY.aces), 3: ratio(PAY.aceDeuce), 11: ratio(PAY.yo), 12: ratio(PAY.boxcars) };
      return oneRoll(id, 'Horn', 'proposition', 'split four ways on 2, 3, 11, 12', (t) => (pays[t] ? part(pays[t]) : neg(ONE)));
    }
  }
}

export const allBets = (rules: TableRules = defaultRules()): BetMath[] => BET_IDS.map((id) => betMath(id, rules));

/** True odds against a point being made before a seven: 2 to 1 on 4 and 10, 3 to 2 on 5 and 9, 6 to 5 on 6 and 8. */
export const trueOdds = (point: Point): Frac => frac(6, WAYS[point]);

/**
 * The odds bet behind a line bet. `take` backs the point (pays true odds);
 * `lay` backs the seven (pays the inverse). Both have no house edge.
 */
export function oddsMath(point: Point, side: 'take' | 'lay'): BetMath {
  const taking = side === 'take';
  const pay = taking ? trueOdds(point) : div(ONE, trueOdds(point));
  return untilBet(`${side}Odds${point}`, `${taking ? 'Odds' : 'Lay odds'} on ${point}`, 'odds', pay, taking ? WAYS[point] : 6, taking ? 6 : WAYS[point]);
}

export interface LineWithOdds {
  /** Average total money in action per line bet made, in flat-bet units. */
  action: Frac;
  /** Expected loss per line bet made, in flat-bet units. Odds add nothing to it. */
  cost: Frac;
  /** Expected loss as a share of all the money in action. */
  edge: Frac;
}

/**
 * A line bet with full odds. On the pass side the odds bet is `multiple x flat`.
 * On the don't side the lay is sized to win `multiple x flat`, the usual table rule.
 * The expected loss in money is the same as the flat bet alone; only the share falls.
 */
export function lineWithOdds(side: 'pass' | 'dontPass', rules: TableRules = defaultRules()): LineWithOdds {
  const line = betMath(side);
  let odds = ZERO;
  for (const point of POINTS) {
    const multiple = frac(rules.oddsMultiples[point]);
    const stake = side === 'pass' ? multiple : mul(multiple, trueOdds(point)); // lay enough to win the multiple
    odds = add(odds, mul(rollProb(point), stake));
  }
  const action = add(ONE, odds);
  const cost = neg(line.ev);
  return { action, cost, edge: div(cost, action) };
}
