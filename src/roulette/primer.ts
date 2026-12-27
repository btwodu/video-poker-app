/**
 * Figures and layout pictures for the roulette "how to play" walk-through. Nothing is typed in:
 * the chances come from the wheel's pockets and the payouts from the bets themselves.
 */
import { frac, type Frac } from '../craps/frac';
import { colourOf, findSpot, spotMath, type Cents, type Pattern, type Spot, type Wheel } from './bets';

export interface BetRow {
  id: string;
  name: string;
  /** How the bet is made on the layout. */
  how: string;
  spot: Spot;
  covers: number;
  pays: number;
  win: Frac;
  edge: Frac;
  /** What the bet would have to pay, "to 1", to cost nothing: the pockets it loses on for each it wins on. */
  fair: Frac;
}

/** One example of each kind of bet, placed apart on the layout so the pictures do not overlap. */
const EXAMPLES: [string, string, string][] = [
  ['straight:17', 'Straight up', 'on one number'],
  ['split:2-3', 'Split', 'on the line between two numbers'],
  ['street:7-8-9', 'Street', 'on the outer edge of a row of three'],
  ['corner:13-14-16-17', 'Corner', 'where four numbers meet'],
  ['sixLine:25-26-27-28-29-30', 'Six line', 'on the outer edge between two rows'],
  ['dozen:2', 'Dozen', 'on a “12” box'],
  ['column:3', 'Column', 'on a “2 to 1” box'],
  ['red', 'Red, black, odd, even, 1–18, 19–36', 'on its box'],
];

export function betRows(w: Wheel): BetRow[] {
  return EXAMPLES.map(([id, name, how]) => {
    const spot = findSpot(w, id);
    if (!spot) throw new Error(`The ${w.id} wheel has no bet ${id}`);
    const m = spotMath(spot, w), covers = spot.pockets.length;
    return { id, name, how, spot, covers, pays: spot.pays, win: m.win, edge: m.edge, fair: frac(w.pockets.length - covers, covers) };
  });
}

/** "37 to 1", or "1.11 to 1" when it is not a whole number. */
export const toOne = (f: Frac): string => `${f.d === 1 ? f.n : (f.n / f.d).toFixed(2)} to 1`;

export interface Colours { red: number; black: number; green: number }
export const colourCounts = (w: Wheel): Colours =>
  w.pockets.reduce((c, p) => ({ ...c, [colourOf(p)]: c[colourOf(p)] + 1 }), { red: 0, black: 0, green: 0 });

export interface Picture {
  pattern: Pattern;
  /** Boxes to light up, by bet id; null lights the whole layout. */
  lit: string[] | null;
}

const straights = (pockets: string[]) => pockets.map((p) => `straight:${p}`);

export interface PrimerFigures {
  pockets: number;
  colours: Colours;
  rows: BetRow[];
  /** The cost of an ordinary bet on this wheel, taken from red. */
  edge: Frac;
  /** A bet on this wheel that costs more than the rest, if it has one. */
  worse: { name: string; edge: Frac } | null;
  /** The chip sizes used in the pictures. */
  inside: Cents; outside: Cents;
  pictures: { empty: Picture; straight: Picture; evenMoney: Picture; dozens: Picture; between: Picture; greens: Picture; high: Picture };
}

export function primerFigures(w: Wheel, inside: Cents, outside: Cents): PrimerFigures {
  const rows = betRows(w);
  const row = (id: string) => rows.find((r) => r.id === id) as BetRow;
  const red = row('red'), dozen = row('dozen:2'), column = row('column:3');
  const between = ['split:2-3', 'street:7-8-9', 'corner:13-14-16-17', 'sixLine:25-26-27-28-29-30'].map(row);
  const high = findSpot(w, 'high') as Spot;
  const basket = findSpot(w, 'basket:0-00-1-2-3');
  const basketEdge = basket ? spotMath(basket, w).edge : null;
  return {
    pockets: w.pockets.length, colours: colourCounts(w), rows, edge: red.edge,
    worse: basket && basketEdge && basketEdge.n * red.edge.d > red.edge.n * basketEdge.d ? { name: 'the top line (0, 00, 1, 2 and 3 together)', edge: basketEdge } : null,
    inside, outside,
    pictures: {
      empty: { pattern: {}, lit: null },
      straight: { pattern: { 'straight:17': inside }, lit: ['straight:17'] },
      evenMoney: { pattern: { red: outside }, lit: ['red', 'black', 'even', 'odd', 'low', 'high', ...straights(red.spot.pockets)] },
      dozens: { pattern: { 'dozen:2': outside, 'column:3': outside }, lit: ['dozen:1', 'dozen:2', 'dozen:3', 'column:1', 'column:2', 'column:3', ...straights(dozen.spot.pockets), ...straights(column.spot.pockets)] },
      between: { pattern: Object.fromEntries(between.map((r) => [r.id, inside])), lit: between.flatMap((r) => straights(r.spot.pockets)) },
      greens: { pattern: {}, lit: straights(w.greens) },
      high: { pattern: { high: outside }, lit: ['high', ...straights(high.pockets)] },
    },
  };
}

export const STEP_TITLES = [
  'The idea', 'The pockets', 'One number', 'Red, black and the other even-money bets', 'Dozens and columns', 'Bets between numbers',
  'Why the green pockets matter', 'What a payout means',
] as const;
