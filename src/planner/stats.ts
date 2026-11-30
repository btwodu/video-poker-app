/**
 * What the logged sessions say about a game. Spin counts are estimates (timer x
 * pace), so everything here is an estimate too; the uncertainty shown reflects
 * only the number of bonuses seen, not the error in the spin counts.
 */
import config from '../data/planner.json';
import type { GameProfile } from './profiles';
import type { SavedSession } from './session';

export interface GameStats {
  profileId: string;
  game: string;
  sessions: number;
  totalSpins: number;
  /** Bonuses logged (k). */
  bonuses: number;
  /** Observed spins per bonus = total spins / k, or null with no bonuses. */
  interval: number | null;
  /** Relative uncertainty of the interval: plus or minus 1 / sqrt(k). */
  uncertainty: number | null;
  /** Bonus pay in multiples of the bet in force when it hit. */
  meanPay: number | null;
  medianPay: number | null;
  /** Total result across the sessions, in cents. */
  net: number;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function gameStats(sessions: SavedSession[], profileId: string): GameStats {
  const mine = sessions.filter((s) => s.profileId === profileId);
  const pays = mine.flatMap((s) => s.bonuses.filter((b) => b.bet > 0).map((b) => b.win / b.bet));
  const totalSpins = mine.reduce((sum, s) => sum + s.estimatedSpins, 0);
  const k = mine.reduce((sum, s) => sum + s.bonuses.length, 0);
  return {
    profileId, game: mine.length ? mine[mine.length - 1].game : '',
    sessions: mine.length, totalSpins, bonuses: k,
    interval: k > 0 ? totalSpins / k : null,
    uncertainty: k > 0 ? 1 / Math.sqrt(k) : null,
    meanPay: pays.length ? pays.reduce((a, b) => a + b, 0) / pays.length : null,
    medianPay: pays.length ? median(pays) : null,
    net: mine.reduce((sum, s) => sum + s.net, 0),
  };
}

/** Stats for every game that has at least one logged session, most played first. */
export function allGameStats(sessions: SavedSession[]): GameStats[] {
  const ids = [...new Set(sessions.map((s) => s.profileId))];
  return ids.map((id) => gameStats(sessions, id)).sort((a, b) => b.totalSpins - a.totalSpins);
}

/** Enough bonuses logged to offer the observed values on the Plan screen. */
export const observedReady = (stats: GameStats): boolean =>
  stats.bonuses >= config.observedMinBonuses && stats.interval !== null && stats.interval >= 1 && stats.meanPay !== null;

/** The profile with its interval and average bonus pay replaced by the observed values. */
export function withObserved(profile: GameProfile, stats: GameStats): GameProfile {
  if (!observedReady(stats)) return profile;
  return { ...profile, bonusInterval: Math.round(stats.interval as number), avgBonusPay: Math.round((stats.meanPay as number) * 10) / 10 };
}

/** "every ≈ 173 spins (k = 12, ±29%)": the interval is never shown without k and its uncertainty. */
export function intervalLabel(stats: GameStats): string {
  if (stats.interval === null || stats.uncertainty === null) return 'no bonuses logged yet';
  return `every ≈ ${Math.round(stats.interval)} spins (k = ${stats.bonuses}, ±${Math.round(stats.uncertainty * 100)}%)`;
}
