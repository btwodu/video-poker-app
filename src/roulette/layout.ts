/**
 * Where everything sits on the drawn roulette layout, in the drawing's own
 * units (358 wide). The felt is turned to fit a phone held upright: numbers run
 * top to bottom in rows of three, with the dozens and even-money bets down the
 * left side and the columns along the bottom. No screen code here.
 */
import { columnOf, rowOf, type Spot, type Wheel } from './bets';

export interface Rect { x: number; y: number; w: number; h: number }
export const VIEW = { w: 358, h: 568 };
const EVEN_X = 4, DOZEN_X = 56, GRID_X = 108, COL_W = 82, GREEN_Y = 4, GRID_Y = 44, ROW_H = 40, STRIP_W = 52;
const EVEN_ORDER = ['low', 'even', 'red', 'black', 'odd', 'high'];

/** Inside bets other than straights are tapped as dots, shown one kind at a time so they are big enough to hit. */
export type DotMode = 'split' | 'corner' | 'line';
export const DOT_MODES: { id: DotMode | 'number'; name: string; about: string }[] = [
  { id: 'number', name: 'Numbers', about: 'Tap a number for a straight bet (35 to 1). The outside bets around the edge can be tapped in any mode.' },
  { id: 'split', name: 'Splits', about: 'Two numbers that touch. Tap the dot on the line between them (17 to 1).' },
  { id: 'corner', name: 'Corners', about: 'Four numbers that meet at a point. Tap the dot where they meet (8 to 1).' },
  { id: 'line', name: 'Streets', about: 'A street is a row of three (11 to 1); a six line is two rows (5 to 1). Tap the dots down the left edge of the numbers. Bets that include a green pocket are on the top edge.' },
];
export const modeOf = (s: Spot): DotMode | null =>
  s.type === 'split' ? 'split' : s.type === 'corner' ? 'corner' : ['street', 'sixLine', 'trio', 'firstFour', 'basket'].includes(s.type) ? 'line' : null;

const numberRect = (n: number): Rect => ({ x: GRID_X + (columnOf(n) - 1) * COL_W, y: GRID_Y + (rowOf(n) - 1) * ROW_H, w: COL_W, h: ROW_H });

/** The box for a straight or outside bet, or null for a bet that is tapped as a dot. */
export function spotRect(s: Spot, w: Wheel): Rect | null {
  if (s.type === 'straight') {
    const green = w.greens.indexOf(s.pockets[0]);
    if (green < 0) return numberRect(Number(s.pockets[0]));
    const width = (3 * COL_W) / w.greens.length;
    return { x: GRID_X + green * width, y: GREEN_Y, w: width, h: GRID_Y - GREEN_Y };
  }
  if (s.type === 'dozen') return { x: DOZEN_X, y: GRID_Y + (Number(s.id.split(':')[1]) - 1) * 4 * ROW_H, w: STRIP_W, h: 4 * ROW_H };
  if (s.type === 'column') return { x: GRID_X + (Number(s.id.split(':')[1]) - 1) * COL_W, y: GRID_Y + 12 * ROW_H, w: COL_W, h: ROW_H };
  if (s.type === 'evenMoney') return { x: EVEN_X, y: GRID_Y + EVEN_ORDER.indexOf(s.id) * 2 * ROW_H, w: STRIP_W, h: 2 * ROW_H };
  return null;
}

/** The centre of the dot for an inside bet that sits on a line or a corner. */
export function spotPoint(s: Spot, w: Wheel): { x: number; y: number } | null {
  if (modeOf(s) === null) return null;
  const numbers = s.pockets.filter((p) => !w.greens.includes(p)).map(Number);
  const hasGreen = numbers.length < s.pockets.length;
  const first = numbers.length ? numberRect(Math.min(...numbers)) : null;
  if (hasGreen) {
    if (!first) return { x: GRID_X + 1.5 * COL_W, y: (GREEN_Y + GRID_Y) / 2 }; // 0-00: on the line between the two greens
    if (s.type === 'basket' || s.type === 'firstFour') return { x: GRID_X, y: GRID_Y };
    if (s.type === 'trio') {
      // 0-1-2 and 00-2-3 sit where two numbers meet the top edge; 0-00-2 sits above the 2.
      const greens = s.pockets.length - numbers.length;
      return { x: greens === 2 ? GRID_X + 1.5 * COL_W : first.x + COL_W, y: GRID_Y };
    }
    // A split between a green and a number sits on the top edge above that number. On a double-zero
    // wheel the 2 touches both greens, so its two splits sit either side of its centre.
    const shift = w.greens.length === 2 && numbers[0] === 2 ? (s.pockets.includes('0') ? -20 : 20) : 0;
    return { x: first.x + COL_W / 2 + shift, y: GRID_Y };
  }
  if (!first) return null;
  if (s.type === 'split') return numbers[1] === numbers[0] + 1 ? { x: first.x + COL_W, y: first.y + ROW_H / 2 } : { x: first.x + COL_W / 2, y: first.y + ROW_H };
  if (s.type === 'corner') return { x: first.x + COL_W, y: first.y + ROW_H };
  if (s.type === 'street') return { x: GRID_X, y: first.y + ROW_H / 2 };
  return { x: GRID_X - 14, y: first.y + ROW_H }; // six line: on the line between its two rows
}
