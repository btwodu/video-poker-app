/**
 * Ways to play built only from low-edge bets. Each strategy is a rule for what
 * to put on the layout before the next roll; the same rule drives the session
 * simulation and (later) the table trainer. Betting systems that change bet
 * size after wins or losses are deliberately not here: they do not change the
 * house edge.
 */
import type { TableRules } from './bets';
import { bet, oddsAmount, placeSixEightUnit, type Cents, type Table, type TableBet } from './table';

export interface Strategy {
  id: string;
  name: string;
  /** One line on what it is. */
  summary: string;
  /** How to play it, in order. */
  steps: string[];
  /** What it is good and bad at. */
  notes: string;
  /**
   * Put this strategy's bets on the table before the next roll, spending no more
   * than `available`. Returns the money spent, or -1 when the strategy needs a
   * new line bet it cannot afford and has nothing else working (the session is over).
   */
  act(table: Table, available: Cents, rules: TableRules): Cents;
}

const find = (table: Table, kind: TableBet['kind']) => table.bets.find((b) => b.kind === kind);

/** Shared pieces. Each returns the money it spent (0 if it did nothing or could not afford it). */
function lineBet(table: Table, kind: 'pass' | 'dontPass', available: Cents, rules: TableRules): Cents {
  if (table.point !== null || find(table, kind)) return 0;
  if (available < rules.minimumCents) return -1;
  table.bets.push(bet(kind, rules.minimumCents));
  return rules.minimumCents;
}

function lineOdds(table: Table, kind: 'pass' | 'dontPass', available: Cents, rules: TableRules): Cents {
  const line = find(table, kind);
  if (!line || table.point === null || line.odds > 0) return 0;
  const want = oddsAmount(kind === 'pass' ? 'take' : 'lay', line.amount, table.point, rules);
  if (want <= 0 || want > available) return 0;
  line.odds = want;
  return want;
}

function comeBets(table: Table, count: number, available: Cents, rules: TableRules): Cents {
  if (table.point === null) return 0;
  let spent = 0;
  // Odds behind come bets that have travelled to a number.
  for (const b of table.bets) {
    if (b.kind !== 'come' || b.number === null || b.odds > 0) continue;
    const want = oddsAmount('take', b.amount, b.number as 4 | 5 | 6 | 8 | 9 | 10, rules);
    if (want > 0 && want <= available - spent) { b.odds = want; spent += want; }
  }
  const come = table.bets.filter((b) => b.kind === 'come');
  const waiting = come.some((b) => b.number === null);
  if (!waiting && come.length < count && available - spent >= rules.minimumCents) {
    table.bets.push(bet('come', rules.minimumCents));
    spent += rules.minimumCents;
  }
  return spent;
}

function placeSixEight(table: Table, available: Cents, rules: TableRules, skipPoint: boolean): Cents {
  if (table.point === null) return 0;
  const unit = placeSixEightUnit(rules.minimumCents);
  let spent = 0;
  for (const number of [6, 8]) {
    if (skipPoint && table.point === number) continue;
    if (table.bets.some((b) => b.kind === 'place' && b.number === number)) continue;
    if (available - spent < unit) continue;
    table.bets.push(bet('place', unit, number));
    spent += unit;
  }
  return spent;
}

/** Run the pieces in order; stop the session if a needed line bet cannot be afforded and nothing is working. */
function play(table: Table, available: Cents, parts: ((left: Cents) => Cents)[]): Cents {
  let spent = 0;
  for (const part of parts) {
    const used = part(available - spent);
    if (used < 0) return table.bets.length === 0 ? -1 : spent;
    spent += used;
  }
  return spent;
}

export const STRATEGIES: Strategy[] = [
  {
    id: 'pass',
    name: 'Pass line only',
    summary: 'One bet at the table minimum, nothing else.',
    steps: ['Bet the minimum on the pass line before the come-out roll.', 'Leave it until it wins or loses, then bet again.'],
    notes: 'The least money on the table and the smallest swings. The cost per hour is the same as any pass line strategy at this minimum.',
    act: (table, available, rules) => play(table, available, [(left) => lineBet(table, 'pass', left, rules)]),
  },
  {
    id: 'pass-odds',
    name: 'Pass line with full odds',
    summary: 'Pass line at the minimum, with the most odds the table allows once a point is set.',
    steps: ['Bet the minimum on the pass line.', 'When a point is set, put the full odds behind it.', 'Repeat after each decision.'],
    notes: 'The odds have no house edge, so the cost per hour does not rise, but much more money is in play and the swings are larger. It needs a bigger bankroll than the flat bet alone.',
    act: (table, available, rules) => play(table, available, [
      (left) => lineBet(table, 'pass', left, rules), (left) => lineOdds(table, 'pass', left, rules),
    ]),
  },
  {
    id: 'pass-come-1',
    name: 'Pass and one come bet, with odds',
    summary: 'Two numbers working: the pass line and one come bet, each with full odds.',
    steps: ['Bet the minimum on the pass line and take full odds on the point.', 'Then make one come bet at the minimum and take full odds when it moves to a number.', 'Replace whichever bet is settled.'],
    notes: 'About twice the flat betting of the pass line alone, so about twice the cost per hour, with wider swings.',
    act: (table, available, rules) => play(table, available, [
      (left) => lineBet(table, 'pass', left, rules), (left) => lineOdds(table, 'pass', left, rules), (left) => comeBets(table, 1, left, rules),
    ]),
  },
  {
    id: 'pass-come-2',
    name: 'Pass and two come bets, with odds',
    summary: 'Three numbers working, each with full odds.',
    steps: ['Bet the minimum on the pass line and take full odds on the point.', 'Make come bets one at a time until two are on numbers, each with full odds.', 'Replace whichever bet is settled.'],
    notes: 'The most action of the plain strategies: the highest cost per hour and the largest swings here. A seven-out takes every bet at once.',
    act: (table, available, rules) => play(table, available, [
      (left) => lineBet(table, 'pass', left, rules), (left) => lineOdds(table, 'pass', left, rules), (left) => comeBets(table, 2, left, rules),
    ]),
  },
  {
    id: 'dont-pass-odds',
    name: "Don't pass, laying full odds",
    summary: 'Bet against the shooter and lay odds once a point is set.',
    steps: ["Bet the minimum on don't pass before the come-out roll.", 'When a point is set, lay enough odds to win the table\'s multiple of your flat bet.', 'Repeat after each decision.'],
    notes: 'A slightly lower house edge than the pass line. You win when the table loses, and laying odds means risking more than you stand to win on each point.',
    act: (table, available, rules) => play(table, available, [
      (left) => lineBet(table, 'dontPass', left, rules), (left) => lineOdds(table, 'dontPass', left, rules),
    ]),
  },
  {
    id: 'place-6-8',
    name: 'Place 6 and 8',
    summary: 'Place the 6 and the 8 in $6 units once a point is set. No line bet.',
    steps: ['Wait for a point to be set.', 'Place the 6 and the 8 for the smallest multiple of $6 that meets the minimum.', 'Collect when either rolls; both lose on a seven. Put them back up after the next point.'],
    notes: 'Simple, and both numbers roll often. The edge is a little higher than the pass line and both bets lose together on a seven.',
    act: (table, available, rules) => {
      const spent = placeSixEight(table, available, rules, false);
      // Nothing up and cannot afford a single unit: the session is over.
      return spent === 0 && table.bets.length === 0 && table.point !== null && available < placeSixEightUnit(rules.minimumCents) ? -1 : spent;
    },
  },
];

export const findStrategy = (id: string): Strategy | undefined => STRATEGIES.find((s) => s.id === id);
