/**
 * A craps table as a small state machine: the point, the bets on the layout,
 * and what one roll does to them. Money is integer cents.
 *
 * Conventions (the usual ones; a real table may let you call bets on or off):
 *  - Place, buy, big and hardway bets do not work on the come-out roll.
 *  - Odds on come bets do not work on the come-out roll; they are handed back
 *    if the flat bet is settled by that roll. Lay odds on don't come always work.
 *  - Winnings are paid in whole dollars, rounded down, as tables do.
 *  - A winning place, buy, big or hardway bet stays up; line, come and one-roll
 *    bets come down when they are settled.
 */
import config from '../data/craps.json';
import { POINTS, trueOdds, type Point, type TableRules } from './bets';
import type { Frac } from './frac';

export type Cents = number;

export type BetKind =
  | 'pass' | 'dontPass' | 'come' | 'dontCome'
  | 'place' | 'buy' | 'big' | 'hard'
  | 'field' | 'anySeven' | 'anyCraps' | 'yo' | 'aceDeuce' | 'aces' | 'boxcars' | 'horn';

export interface TableBet {
  kind: BetKind;
  amount: Cents;
  /** Odds behind a line or come bet (taken on the do side, laid on the don't side). */
  odds: Cents;
  /** The number a come or don't come bet has travelled to, or the number of a place, buy, big or hardway bet. */
  number: number | null;
}

export interface Table { point: Point | null; bets: TableBet[] }

export const emptyTable = (): Table => ({ point: null, bets: [] });
export const bet = (kind: BetKind, amount: Cents, number: number | null = null, odds: Cents = 0): TableBet => ({ kind, amount, odds, number });

export type Outcome = 'win' | 'lose' | 'push' | 'travel';
export interface Resolution {
  bet: TableBet;
  outcome: Outcome;
  /** Winnings paid. */
  paid: Cents;
  /** Stake (and any idle odds) handed back to the player. */
  returned: Cents;
  /** Stake lost. */
  lost: Cents;
}

const isPoint = (n: number): n is Point => (POINTS as readonly number[]).includes(n);
const PAY = config.payouts;
const pair = (key: string, table: Record<string, number[]>): [number, number] => table[key] as [number, number];

/** Winnings on `amount` at `n` to `d`, in whole dollars rounded down. */
export const payout = (amount: Cents, n: number, d: number): Cents => Math.floor((amount * n) / d / 100) * 100;
const payFrac = (amount: Cents, f: Frac): Cents => payout(amount, f.n, f.d);

/** Money on the layout that still belongs to the player if nothing more happens. */
export const onTable = (table: Table): Cents => table.bets.reduce((sum, b) => sum + b.amount + b.odds, 0);

/** Commission charged when a buy bet is made (zero when the table only charges it on a win). */
export const buyCommission = (amount: Cents, rules: TableRules): Cents =>
  rules.buyCommission === 'upfront' ? Math.floor((amount * PAY.buyCommission[0]) / PAY.buyCommission[1]) : 0;

const ONE_ROLL: Partial<Record<BetKind, (total: number, rules: TableRules) => [number, number] | null>> = {
  field: (t, rules) => (PAY.field.evenMoney.includes(t) ? [1, 1] : t === 2 ? (PAY.field.two as [number, number]) : t === 12 ? [rules.field12, 1] : null),
  anySeven: (t) => (t === 7 ? (PAY.anySeven as [number, number]) : null),
  anyCraps: (t) => (t === 2 || t === 3 || t === 12 ? (PAY.anyCraps as [number, number]) : null),
  yo: (t) => (t === 11 ? (PAY.yo as [number, number]) : null),
  aceDeuce: (t) => (t === 3 ? (PAY.aceDeuce as [number, number]) : null),
  aces: (t) => (t === 2 ? (PAY.aces as [number, number]) : null),
  boxcars: (t) => (t === 12 ? (PAY.boxcars as [number, number]) : null),
};
const HORN_PAYS: Record<number, number[]> = { 2: PAY.aces, 3: PAY.aceDeuce, 11: PAY.yo, 12: PAY.boxcars };

/**
 * Settle one roll in place. Returns the money handed to the player (winnings
 * plus returned stakes). Pass `log` to collect what happened to each bet.
 */
export function settle(table: Table, die1: number, die2: number, rules: TableRules, log?: Resolution[]): Cents {
  const total = die1 + die2;
  const hard = die1 === die2;
  const comeOut = table.point === null;
  const bar = config.rules.barNumber;
  let credit = 0;
  const kept: TableBet[] = [];

  const done = (b: TableBet, outcome: Outcome, paid: Cents, returned: Cents, lost: Cents, keep: boolean) => {
    credit += paid + returned;
    if (keep) kept.push(b);
    if (log && (outcome !== 'push' || !keep || paid || returned)) log.push({ bet: { ...b }, outcome, paid, returned, lost });
  };
  const stay = (b: TableBet) => kept.push(b);

  for (const b of table.bets) {
    switch (b.kind) {
      case 'pass': {
        if (comeOut) {
          if (total === 7 || total === 11) done(b, 'win', b.amount, b.amount, 0, false);
          else if (total === 2 || total === 3 || total === 12) done(b, 'lose', 0, 0, b.amount, false);
          else stay(b);
        } else if (total === table.point) {
          done(b, 'win', b.amount + payFrac(b.odds, trueOdds(table.point)), b.amount + b.odds, 0, false);
        } else if (total === 7) done(b, 'lose', 0, 0, b.amount + b.odds, false);
        else stay(b);
        break;
      }
      case 'dontPass': {
        if (comeOut) {
          if (total === 2 || total === 3 || total === 12) {
            if (total === bar) stay(b); // barred: a push, the bet stays for the next come-out
            else done(b, 'win', b.amount, b.amount, 0, false);
          } else if (total === 7 || total === 11) done(b, 'lose', 0, 0, b.amount, false);
          else stay(b);
        } else if (total === 7) {
          const odds = trueOdds(table.point as Point);
          done(b, 'win', b.amount + payout(b.odds, odds.d, odds.n), b.amount + b.odds, 0, false);
        } else if (total === table.point) done(b, 'lose', 0, 0, b.amount + b.odds, false);
        else stay(b);
        break;
      }
      case 'come': {
        if (b.number === null) {
          if (total === 7 || total === 11) done(b, 'win', b.amount, b.amount, 0, false);
          else if (total === 2 || total === 3 || total === 12) done(b, 'lose', 0, 0, b.amount, false);
          else { b.number = total; if (log) log.push({ bet: { ...b }, outcome: 'travel', paid: 0, returned: 0, lost: 0 }); stay(b); }
        } else if (total === b.number) {
          // On the come-out the odds are off: the flat bet wins, the odds come back unpaid.
          const oddsPay = comeOut ? 0 : payFrac(b.odds, trueOdds(b.number as Point));
          done(b, 'win', b.amount + oddsPay, b.amount + b.odds, 0, false);
        } else if (total === 7) {
          if (comeOut) done(b, 'lose', 0, b.odds, b.amount, false);
          else done(b, 'lose', 0, 0, b.amount + b.odds, false);
        } else stay(b);
        break;
      }
      case 'dontCome': {
        if (b.number === null) {
          if (total === 2 || total === 3 || total === 12) {
            if (total === bar) done(b, 'push', 0, b.amount, 0, false);
            else done(b, 'win', b.amount, b.amount, 0, false);
          } else if (total === 7 || total === 11) done(b, 'lose', 0, 0, b.amount, false);
          else { b.number = total; if (log) log.push({ bet: { ...b }, outcome: 'travel', paid: 0, returned: 0, lost: 0 }); stay(b); }
        } else if (total === 7) {
          const odds = trueOdds(b.number as Point);
          done(b, 'win', b.amount + payout(b.odds, odds.d, odds.n), b.amount + b.odds, 0, false);
        } else if (total === b.number) done(b, 'lose', 0, 0, b.amount + b.odds, false);
        else stay(b);
        break;
      }
      case 'place': case 'buy': case 'big': {
        if (comeOut) { stay(b); break; }
        if (total === b.number) {
          let win: Cents;
          if (b.kind === 'place') { const [n, d] = pair(String(b.number), PAY.place); win = payout(b.amount, n, d); }
          else if (b.kind === 'big') win = payout(b.amount, PAY.big[0], PAY.big[1]);
          else {
            const odds = trueOdds(b.number as Point);
            const commission = rules.buyCommission === 'onWin' ? Math.floor((b.amount * PAY.buyCommission[0]) / PAY.buyCommission[1]) : 0;
            win = payFrac(b.amount, odds) - commission;
          }
          done(b, 'win', win, 0, 0, true);
        } else if (total === 7) done(b, 'lose', 0, 0, b.amount, false);
        else stay(b);
        break;
      }
      case 'hard': {
        if (comeOut) { stay(b); break; }
        if (total === b.number && hard) { const [n, d] = pair(String(b.number), PAY.hardways); done(b, 'win', payout(b.amount, n, d), 0, 0, true); }
        else if (total === 7 || total === b.number) done(b, 'lose', 0, 0, b.amount, false);
        else stay(b);
        break;
      }
      case 'horn': {
        const part = HORN_PAYS[total];
        // A quarter of the bet wins at its own price; the other three quarters lose.
        if (part) done(b, 'win', payout(b.amount / 4, part[0], part[1]) , b.amount / 4, (b.amount * 3) / 4, false);
        else done(b, 'lose', 0, 0, b.amount, false);
        break;
      }
      default: {
        const pays = ONE_ROLL[b.kind]?.(total, rules);
        if (pays) done(b, 'win', payout(b.amount, pays[0], pays[1]), b.amount, 0, false);
        else done(b, 'lose', 0, 0, b.amount, false);
      }
    }
  }

  table.bets = kept;
  if (comeOut) { if (isPoint(total)) table.point = total; }
  else if (total === table.point || total === 7) table.point = null;
  return credit;
}

/** One roll, without changing the table passed in: the new table, what happened to each bet, and the money handed back. */
export function rollTable(table: Table, die1: number, die2: number, rules: TableRules): { table: Table; resolutions: Resolution[]; credit: Cents } {
  const next: Table = { point: table.point, bets: table.bets.map((b) => ({ ...b })) };
  const resolutions: Resolution[] = [];
  const credit = settle(next, die1, die2, rules, resolutions);
  return { table: next, resolutions, credit };
}

/**
 * The largest sensible odds bet behind a flat bet on a point, in cents.
 * Taking odds: multiple x flat, nudged up so it pays exactly (even dollars on 5 and 9,
 * multiples of $5 on 6 and 8), which most tables allow.
 * Laying odds: enough to win multiple x flat, with the win nudged the same way.
 */
export function oddsAmount(side: 'take' | 'lay', flat: Cents, point: Point, rules: TableRules): Cents {
  const multiple = rules.oddsMultiples[point];
  if (multiple <= 0) return 0;
  const step = point === 5 || point === 9 ? 200 : point === 6 || point === 8 ? 500 : 100;
  const target = Math.ceil((flat * multiple) / step) * step;
  if (side === 'take') return target;
  const odds = trueOdds(point); // lay odds.n for every odds.d you want to win
  return (target * odds.n) / odds.d;
}

/** The smallest place bet on 6 or 8 that is at least the table minimum and pays exactly: a multiple of $6. */
export const placeSixEightUnit = (minimum: Cents): Cents => Math.ceil(minimum / 600) * 600;
