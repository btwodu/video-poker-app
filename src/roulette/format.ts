/** Money as the roulette screens show it. Amounts are integer cents. */

/** "$5" for whole dollars, "$7.50" otherwise. The sign is left to the caller. */
export function cash(cents: number): string {
  const c = Math.round(Math.abs(cents));
  return `$${(c / 100).toLocaleString('en-US', c % 100 === 0 ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A chip's face: "25¢" under a dollar, "$5" from a dollar up. */
export const chipLabel = (cents: number): string => (cents < 100 ? `${cents}¢` : cash(cents));
