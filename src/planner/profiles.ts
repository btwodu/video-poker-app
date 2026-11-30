/** Game profiles and planner settings: the seeds live in src/data/planner.json. */
import config from '../data/planner.json';
import type { Cents, Volatility } from './math';

export interface GameProfile {
  id: string;
  name: string;
  /** Allowed denominations in cents. */
  denominations: Cents[];
  baseCredits: number;
  multipliers: number[];
  /** Estimated spins between bonuses. */
  bonusInterval: number;
  volatility: Volatility;
  /** Average bonus pay in multiples of the bet. */
  avgBonusPay: number;
  notes: string;
}

export interface PlannerSettings {
  /** Denominations offered when editing a profile, in cents. */
  denominations: Cents[];
  /** Base-game loss rate d. */
  lossRate: number;
}

export const PLANNER = config;

export const defaultSettings = (): PlannerSettings =>
  ({ denominations: [...config.denominations], lossRate: config.lossRate.default });

/** A profile with every unspecified field filled from the defaults. */
export function makeProfile(partial: Partial<GameProfile> & { id: string; name: string; baseCredits: number }): GameProfile {
  return {
    denominations: [...config.denominations],
    multipliers: [...config.defaultMultipliers],
    bonusInterval: config.defaults.bonusInterval,
    volatility: config.defaults.volatility as Volatility,
    avgBonusPay: config.defaults.avgBonusPay,
    notes: '',
    ...partial,
  };
}

/** The example profile and one generic profile per base credit set. */
export const seedProfiles = (): GameProfile[] =>
  (config.profiles as (Partial<GameProfile> & { id: string; name: string; baseCredits: number })[]).map(makeProfile);

/** Keep the loss rate inside its editable range. */
export const clampLossRate = (d: number): number =>
  Math.min(config.lossRate.max, Math.max(config.lossRate.min, Math.round(d * 100) / 100));

/** Why a profile cannot be saved, or null when it is sound. */
export function validateProfile(p: GameProfile): string | null {
  if (!p.name.trim()) return 'Give the profile a name.';
  if (p.denominations.length === 0) return 'Pick at least one denomination.';
  if (p.multipliers.length === 0) return 'Pick at least one multiplier.';
  if (!Number.isInteger(p.baseCredits) || p.baseCredits < 1) return 'Base credits must be a whole number of 1 or more.';
  if (!(p.bonusInterval >= 1)) return 'The bonus interval must be at least 1 spin.';
  if (!(p.avgBonusPay > 0)) return 'The average bonus pay must be more than 0.';
  return null;
}
