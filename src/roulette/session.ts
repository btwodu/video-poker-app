/**
 * Session risk for a pattern of roulette bets: play the same pattern every spin
 * from a starting bankroll, many times over, with a seeded random source so the
 * same inputs always give the same figures. The cost is exact; the swing and the
 * chance of running out are estimates from the simulated sessions.
 */
import { seeded } from '../craps/simulate';
import { toNumber } from '../craps/frac';
import { analyse, type Cents, type Pattern, type Wheel } from './bets';

export interface SessionRisk {
  sessions: number;
  /** Share of sessions that could no longer cover the full pattern before the planned spins were done. */
  bustChance: number;
  /** Share of sessions that finished ahead. */
  aheadChance: number;
  /** Results that 10%, 50% and 90% of sessions fell below, in cents. */
  p10: Cents;
  median: Cents;
  p90: Cents;
  /** Average spins actually played. */
  spins: number;
  /** Exact average cost of the planned spins if every one is played, in cents. */
  fullCost: number;
}

export function sessionRisk(pattern: Pattern, w: Wheel, bankroll: Cents, spins: number, sessions: number, seed = 20261213): SessionRisk | null {
  const a = analyse(pattern, w);
  if (a.total <= 0 || spins <= 0) return null;
  const nets = a.byPocket.map((r) => r.net);
  const random = seeded(seed);
  const results: number[] = [];
  let bust = 0, ahead = 0, played = 0;
  for (let s = 0; s < sessions; s++) {
    let money = bankroll, done = 0;
    while (done < spins && money >= a.total) { money += nets[Math.floor(random() * nets.length)]; done++; }
    if (done < spins) bust++;
    if (money > bankroll) ahead++;
    played += done;
    results.push(money - bankroll);
  }
  results.sort((x, y) => x - y);
  const at = (p: number) => results[Math.min(results.length - 1, Math.floor(p * results.length))];
  return {
    sessions, bustChance: bust / sessions, aheadChance: ahead / sessions, p10: at(0.1), median: at(0.5), p90: at(0.9),
    spins: played / sessions, fullCost: -toNumber(a.ev) * spins,
  };
}
