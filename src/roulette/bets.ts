/**
 * Exact roulette maths. A wheel is a list of equally likely pockets; a bet is a
 * set of pockets and a payout. Everything else (house edge, the result of a
 * whole pattern of bets on every pocket, its average cost) is counted from
 * those, using the payouts in src/data/roulette.json. Money is integer cents.
 */
import config from '../data/roulette.json';
import { frac, type Frac } from '../craps/frac';

export type Cents = number;
export type WheelId = 'single' | 'double' | 'triple';
export interface Wheel {
  id: WheelId; label: string; short: string; greens: string[]; pockets: string[];
  /** Payouts that differ from the standard ones on this machine, by bet id ("to 1"). */
  overrides?: Record<string, number>;
}

const NUMBERS = Array.from({ length: 36 }, (_, i) => i + 1);

export const WHEELS: Wheel[] = config.wheels.map((w) => ({
  id: w.id as WheelId, label: w.label, short: w.short, greens: w.greens, pockets: [...w.greens, ...NUMBERS.map(String)],
}));
export const DEFAULT_WHEEL = config.defaultWheel as WheelId;
export function wheel(id: string): Wheel {
  const found = WHEELS.find((w) => w.id === id);
  if (!found) throw new Error(`Unknown wheel "${id}"`);
  return found;
}

const REDS = new Set(config.reds);
export const colourOf = (pocket: string): 'red' | 'black' | 'green' => {
  const n = Number(pocket);
  return pocket.startsWith('0') ? 'green' : REDS.has(n) ? 'red' : 'black';
};
/** Row (1-12) and column (1-3) of a number on the layout: 1-2-3 is row 1, and 1, 4, 7 ... is column 1. */
export const rowOf = (n: number): number => Math.ceil(n / 3);
export const columnOf = (n: number): number => ((n - 1) % 3) + 1;

export type BetType = keyof typeof config.payouts;
export interface Spot {
  /** Stable id, e.g. "straight:17", "split:17-20", "dozen:1", "red". */
  id: string;
  type: BetType;
  label: string;
  /** The pockets this bet wins on. */
  pockets: string[];
  /** Winnings per unit bet, "to 1". For a combined bet: the result when it wins, per unit on each box. */
  pays: number;
  /** A combined bet only: the boxes it is made of. The same amount goes on each, so a loss costs one unit per box. */
  parts?: string[];
}

/** Units lost when the bet loses, per unit bet: 1 for a single bet, the number of boxes for a combined one. */
export const spotRisk = (s: Spot): number => s.parts?.length ?? 1;

const PAYS = config.payouts as Record<BetType, number>;
const spot = (type: BetType, id: string, label: string, pockets: (string | number)[]): Spot =>
  ({ id, type, label, pockets: pockets.map(String), pays: PAYS[type] });
const inside = (type: BetType, pockets: (string | number)[], name: string): Spot =>
  spot(type, `${type}:${pockets.join('-')}`, `${name} ${pockets.join('-')}`, pockets);

/** Every bet the app knows for a wheel. */
export function spotsFor(w: Wheel): Spot[] {
  const spots: Spot[] = [];
  for (const p of w.pockets) spots.push(spot('straight', `straight:${p}`, `Straight ${p}`, [p]));
  for (const n of NUMBERS) {
    if (columnOf(n) < 3) spots.push(inside('split', [n, n + 1], 'Split'));
    if (n + 3 <= 36) spots.push(inside('split', [n, n + 3], 'Split'));
  }
  for (let row = 1; row <= 12; row++) {
    const first = row * 3 - 2;
    spots.push(inside('street', [first, first + 1, first + 2], 'Street'));
    if (row < 12) spots.push(inside('sixLine', [first, first + 1, first + 2, first + 3, first + 4, first + 5], 'Six line'));
  }
  for (const n of NUMBERS) if (columnOf(n) < 3 && n + 4 <= 36) spots.push(inside('corner', [n, n + 1, n + 3, n + 4], 'Corner'));
  const green = (config.greenBets as unknown as Record<string, Record<string, string[][]>>)[w.id];
  for (const pockets of green.split) spots.push(inside('split', pockets, 'Split'));
  for (const pockets of green.trio) spots.push(inside('trio', pockets, 'Trio'));
  for (const pockets of green.firstFour) spots.push(inside('firstFour', pockets, 'First four'));
  for (const pockets of green.basket) spots.push(inside('basket', pockets, 'Top line'));
  for (let i = 1; i <= 3; i++) {
    spots.push(spot('dozen', `dozen:${i}`, `${['1st', '2nd', '3rd'][i - 1]} dozen (${i * 12 - 11}–${i * 12})`, NUMBERS.filter((n) => Math.ceil(n / 12) === i)));
    spots.push(spot('column', `column:${i}`, `Column ${i}`, NUMBERS.filter((n) => columnOf(n) === i)));
  }
  spots.push(spot('evenMoney', 'low', '1–18', NUMBERS.filter((n) => n <= 18)));
  spots.push(spot('evenMoney', 'high', '19–36', NUMBERS.filter((n) => n >= 19)));
  spots.push(spot('evenMoney', 'even', 'Even', NUMBERS.filter((n) => n % 2 === 0)));
  spots.push(spot('evenMoney', 'odd', 'Odd', NUMBERS.filter((n) => n % 2 === 1)));
  spots.push(spot('evenMoney', 'red', 'Red', NUMBERS.filter((n) => REDS.has(n))));
  spots.push(spot('evenMoney', 'black', 'Black', NUMBERS.filter((n) => !REDS.has(n))));
  const overrides = w.overrides;
  return overrides ? spots.map((s) => (overrides[s.id] !== undefined ? { ...s, pays: overrides[s.id] } : s)) : spots;
}

/** The same wheel with some payouts replaced, for a machine that pays differently. */
export const withPayouts = (w: Wheel, overrides: Record<string, number>): Wheel => ({ ...w, overrides });

const cache = new Map<string, Map<string, Spot>>();
/** Look up a bet by id on a wheel, or undefined if that wheel does not have it. */
export function findSpot(w: Wheel, id: string): Spot | undefined {
  const key = w.overrides ? `${w.id}:${JSON.stringify(w.overrides)}` : w.id;
  let byId = cache.get(key);
  if (!byId) { byId = new Map(spotsFor(w).map((s) => [s.id, s])); cache.set(key, byId); }
  const found = byId.get(id);
  if (found || !id.includes('+')) return found;
  const made = combine(id.split('+').map((part) => byId.get(part)));
  if (made) byId.set(id, made);
  return made;
}

const ORDINAL = ['1st', '2nd', '3rd'];
/**
 * Two dozens, or two columns, bet together with the same amount on each: an id such as "dozen:1+dozen:2".
 * At most one box can win, so a win is that box's payout less the stake lost on the other.
 */
function combine(parts: (Spot | undefined)[]): Spot | undefined {
  const [a, b] = parts as Spot[];
  if (parts.length !== 2 || !a || !b || a.id >= b.id || a.type !== b.type || a.pays !== b.pays) return undefined;
  if (a.type !== 'dozen' && a.type !== 'column') return undefined;
  const n = (s: Spot) => Number(s.id.split(':')[1]);
  const label = a.type === 'dozen' ? `${ORDINAL[n(a) - 1]} and ${ORDINAL[n(b) - 1]} dozens` : `Columns ${n(a)} and ${n(b)}`;
  return { id: `${a.id}+${b.id}`, type: a.type, label, pockets: [...a.pockets, ...b.pockets], pays: a.pays - 1, parts: [a.id, b.id] };
}

/** Chance of winning and house edge of one bet, as exact fractions. */
export function spotMath(s: Spot, w: Wheel): { win: Frac; edge: Frac } {
  const total = w.pockets.length, ways = s.pockets.length, risk = spotRisk(s);
  // Per unit bet: win `pays` on `ways` pockets, lose the stake on the rest. The edge is the average loss as a share of the stake.
  return { win: frac(ways, total), edge: frac(risk * (total - ways) - s.pays * ways, total * risk) };
}

/** A pattern of bets: money on each spot, keyed by spot id. */
export type Pattern = Record<string, Cents>;

export interface Group {
  /** Result of the spin for the whole pattern, in cents. */
  net: Cents;
  pockets: string[];
  chance: Frac;
}

export interface Analysis {
  /** Total put on the table for one spin. */
  total: Cents;
  /** The result on each pocket, in wheel order. */
  byPocket: { pocket: string; net: Cents }[];
  /** Pockets grouped by result, best first. */
  groups: Group[];
  /** Chance the spin ends ahead, level and behind. */
  win: Frac;
  level: Frac;
  lose: Frac;
  /** Average result of a spin in cents, exact (negative: the cost). */
  ev: Frac;
  /** House edge on the whole pattern: average loss as a share of the total bet. */
  edge: Frac;
  /** Standard deviation of one spin's result, in cents. */
  sd: number;
  best: Cents;
  worst: Cents;
  /** Pockets on which at least one bet wins. */
  covered: number;
  /** Spot ids in the pattern that this wheel does not have (ignored in the figures). */
  unknown: string[];
}

/** What a pattern of bets does on every pocket of the wheel. */
export function analyse(pattern: Pattern, w: Wheel): Analysis {
  const bets: { s: Spot; amount: Cents }[] = [];
  const unknown: string[] = [];
  for (const [id, amount] of Object.entries(pattern)) {
    if (!(amount > 0)) continue;
    const s = findSpot(w, id);
    if (s) bets.push({ s, amount }); else unknown.push(id);
  }
  const total = bets.reduce((t, b) => t + b.amount, 0);
  const n = w.pockets.length;
  let covered = 0;
  const byPocket = w.pockets.map((pocket) => {
    let net = 0, any = false;
    for (const b of bets) {
      if (b.s.pockets.includes(pocket)) { net += b.amount * b.s.pays; any = true; } else net -= b.amount;
    }
    if (any) covered++;
    return { pocket, net };
  });
  const byNet = new Map<number, string[]>();
  for (const r of byPocket) byNet.set(r.net, [...(byNet.get(r.net) ?? []), r.pocket]);
  const groups = [...byNet.entries()].sort((a, b) => b[0] - a[0]).map(([net, pockets]) => ({ net, pockets, chance: frac(pockets.length, n) }));
  const count = (test: (net: number) => boolean) => frac(byPocket.filter((r) => test(r.net)).length, n);
  const sum = byPocket.reduce((t, r) => t + r.net, 0);
  const mean = sum / n;
  const variance = byPocket.reduce((t, r) => t + (r.net - mean) ** 2, 0) / n;
  const nets = byPocket.map((r) => r.net);
  return {
    total, byPocket, groups, win: count((x) => x > 0), level: count((x) => x === 0), lose: count((x) => x < 0),
    ev: frac(sum, n), edge: total > 0 ? frac(-sum, n * total) : frac(0), sd: Math.sqrt(variance),
    best: Math.max(...nets), worst: Math.min(...nets), covered, unknown,
  };
}

/** Plain remarks on bets in a pattern that work against each other or duplicate each other. */
export function remarks(pattern: Pattern, w: Wheel): string[] {
  const on = (id: string) => (pattern[id] ?? 0) > 0;
  const out: string[] = [];
  const greens = w.greens.length === 1 ? 'the green pocket' : 'a green pocket';
  for (const [a, b, names] of [['red', 'black', 'Red and black'], ['odd', 'even', 'Odd and even'], ['low', 'high', '1–18 and 19–36']] as const) {
    if (on(a) && on(b)) out.push(`${names} cancel each other: the smaller bet is returned by the larger on every number, and both lose on ${greens}.`);
  }
  for (const [kind, name] of [['dozen', 'dozens'], ['column', 'columns']] as const) {
    if ([1, 2, 3].every((i) => on(`${kind}:${i}`))) out.push(`All three ${name} are bet: one always wins and two always lose, except on ${greens}, where all three lose.`);
  }
  if (on('basket:0-00-1-2-3')) out.push('The top line (0, 00, 1, 2, 3) is the one bet on this wheel with a higher house edge than the rest.');
  const a = analyse(pattern, w);
  if (a.total > 0 && a.covered === w.pockets.length) out.push('Every pocket is covered by some bet. That does not remove the house edge: the wins are smaller than the losses they replace.');
  return out;
}
