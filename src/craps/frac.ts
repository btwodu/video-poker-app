/** Exact fractions, so house edges come out as 7/495 rather than 0.014141414... */
export interface Frac { n: number; d: number }

const gcd = (a: number, b: number): number => (b === 0 ? Math.abs(a) : gcd(b, a % b));

/** A fraction in lowest terms with a positive denominator. */
export function frac(n: number, d = 1): Frac {
  if (d === 0) throw new Error('Fraction with zero denominator');
  if (!Number.isInteger(n) || !Number.isInteger(d)) throw new Error(`Fraction parts must be whole numbers: ${n}/${d}`);
  const g = gcd(n, d) || 1;
  const sign = d < 0 ? -1 : 1;
  return { n: (sign * n) / g, d: (sign * d) / g };
}

export const ZERO = frac(0);
export const ONE = frac(1);

export const add = (a: Frac, b: Frac): Frac => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac): Frac => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac): Frac => frac(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac): Frac => frac(a.n * b.d, a.d * b.n);
export const neg = (a: Frac): Frac => frac(-a.n, a.d);
export const sum = (list: Frac[]): Frac => list.reduce(add, ZERO);
export const equal = (a: Frac, b: Frac): boolean => a.n === b.n && a.d === b.d;
export const toNumber = (a: Frac): number => a.n / a.d;

/** "7/495" or "3" for whole numbers. */
export const fracText = (a: Frac): string => (a.d === 1 ? String(a.n) : `${a.n}/${a.d}`);

/** "1.41%": a fraction as a percentage to the given number of decimals. */
export const percent = (a: Frac, decimals = 2): string => `${(toNumber(a) * 100).toFixed(decimals)}%`;
