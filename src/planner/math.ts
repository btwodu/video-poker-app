/**
 * Slot Session Planner maths. Pure functions only; all money is integer cents.
 *
 * The model answers one question: how likely is at least one bonus before the
 * bankroll runs out? It says nothing about the house edge.
 *   P = 1 - exp(-c * B / (d * n))
 *     B = bets funded (bankroll / total bet)
 *     n = bonus interval in spins
 *     d = base-game loss rate (share of each bet lost per spin outside bonuses)
 *     c = volatility factor
 * The constants come from a rough simulation, so show results as whole-number estimates.
 */
import config from '../data/planner.json';

export type Volatility = 'low' | 'medium' | 'high';
export type Cents = number;

export const VOLATILITY_FACTOR = config.volatilityFactor as Record<Volatility, number>;

export interface Model {
  /** Bonus interval in spins. */
  interval: number;
  /** Base-game loss rate. */
  lossRate: number;
  volatility: Volatility;
}

/** total bet = denomination x base credits x multiplier. */
export const totalBet = (denomination: Cents, baseCredits: number, multiplier: number): Cents =>
  denomination * baseCredits * multiplier;

/** Whole bets a bankroll funds. */
export const betsFunded = (bankroll: Cents, bet: Cents): number => (bet > 0 ? Math.floor(bankroll / bet) : 0);

/** Chance of at least one bonus within `bets` funded bets. */
export function bonusChance(bets: number, model: Model): number {
  if (bets <= 0 || model.interval <= 0 || model.lossRate <= 0) return 0;
  return 1 - Math.exp((-VOLATILITY_FACTOR[model.volatility] * bets) / (model.lossRate * model.interval));
}

/** Bets needed for a target chance: ceil(-ln(1 - P) * d * n / c). */
export function betsNeeded(target: number, model: Model): number {
  if (target <= 0) return 0;
  if (target >= 1) return Infinity;
  const exact = (-Math.log(1 - target) * model.lossRate * model.interval) / VOLATILITY_FACTOR[model.volatility];
  return Math.ceil(exact - 1e-9); // guard against a floating-point hair above a whole number
}

export interface Shot {
  /** One shot = average bonus pay x total bet. */
  cost: Cents;
  /** Whole shots the bankroll funds. */
  shots: number;
  /** Bets inside one shot. */
  bets: number;
  /** Chance of a bonus within one shot. */
  chance: number;
}

export function bonusShot(bankroll: Cents, bet: Cents, avgBonusPay: number, model: Model): Shot {
  const cost = Math.round(avgBonusPay * bet);
  const bets = betsFunded(cost, bet);
  return { cost, bets, shots: cost > 0 ? Math.floor(bankroll / cost) : 0, chance: bonusChance(bets, model) };
}

/**
 * Balance to plan from between meter readings: the last balance entered, less
 * the modelled base-game loss for the spins estimated since. An estimate only.
 */
export const estimatedBalance = (lastBalance: Cents, bet: Cents, spinsSince: number, lossRate: number): Cents =>
  Math.max(0, lastBalance - Math.round(lossRate * bet * Math.max(0, spinsSince)));

export type CellStatus = 'thin' | 'meets' | 'near' | 'below';

/** Grid colouring: grey under the minimum bet count, then green at target, amber within the margin. */
export function cellStatus(bets: number, chance: number, target: number): CellStatus {
  if (bets < config.thinBets) return 'thin';
  if (chance >= target) return 'meets';
  return chance >= target - config.nearTargetPoints ? 'near' : 'below';
}

/** "≈ 88%": every percentage from the model is a whole-number estimate. */
export const approxPercent = (p: number): string => `≈ ${Math.round(p * 100)}%`;

/** "$1,234.50" from integer cents. */
export const money = (cents: Cents): string =>
  `${cents < 0 ? '−' : ''}$${(Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "1¢", "$5": a denomination label. */
export const denominationLabel = (cents: Cents): string => (cents < 100 ? `${cents}¢` : `$${cents / 100}`);

/** Compact money for tight spaces: "$45" when whole dollars, "$45.50" otherwise. */
export const moneyShort = (cents: Cents): string =>
  cents % 100 === 0 ? `$${(cents / 100).toLocaleString('en-US')}` : money(cents);
