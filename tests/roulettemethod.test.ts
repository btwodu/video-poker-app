import { describe, expect, it } from 'vitest';
import config from '../src/data/roulette.json';
import { findSpot, wheel } from '../src/roulette/bets';
import { ladder, METHOD, methodFigures } from '../src/roulette/method';
import { firstStage, playProgression, type SessionPlan } from '../src/roulette/progressions';
import { machineById, maxCredits } from '../src/roulette/storage';

const W = wheel('double');

describe("the player's own method", () => {
  it('is recorded as described: the ladder, the win bets, the greens and the staging', () => {
    expect(METHOD.ladderCredits).toEqual([5, 12, 25, 55, 125]);
    expect(METHOD.winCredits).toEqual([5, 10]);
    expect(METHOD.cautiousWinCredits).toEqual([1, 2]);
    expect(METHOD.lateResetCredits).toBe(10);
    expect(METHOD.greens).toEqual({ afterSpins: 20, credits: 1, bigCredits: 2, bigOverCredits: 15 });
    expect(METHOD).toMatchObject({ stakeCents: 2000, startDenominationCents: 25, sessionBankrollCents: 20000, targetMultiple: 2, ownChaseLimit: 3, runsToAbsorb: 2 });
    expect(config.method.comment).toMatch(/record, not a recommendation/);
  });
  it('works out each bet of the losing ladder', () => {
    const { rows } = ladder(W);
    expect(rows.map((r) => r.lostBefore)).toEqual([0, 5, 17, 42, 97]);
    expect(rows.map((r) => r.netIfWins)).toEqual([5, 7, 8, 13, 28]);
    expect(rows.map((r) => Number((r.reach * 100).toFixed(1)))).toEqual([100, 52.6, 27.7, 14.6, 7.7]);
  });
  it('a failed run costs 222 credits about once in 25 runs, and the average run costs the house edge on what it bets', () => {
    const f = methodFigures(W);
    expect(f.full.failCredits).toBe(222);
    expect(f.full.failChance).toBeCloseTo((20 / 38) ** 5, 12);
    expect(Math.round(1 / f.full.failChance)).toBe(25);
    const lose = 20 / 38, average = 5 + 12 * lose + 25 * lose ** 2 + 55 * lose ** 3 + 125 * lose ** 4;
    expect(f.full.costCredits).toBeCloseTo((average * 2) / 38, 9);
    expect(f.full.costCredits.toFixed(1)).toBe('1.9');
    // The expected result of a run, worked out bet by bet, is minus that cost.
    const expected = f.full.rows.reduce((sum, r) => sum + r.reach * (18 / 38) * r.netIfWins, 0) - f.full.failChance * f.full.failCredits;
    expect(expected).toBeCloseTo(-f.full.costCredits, 9);
  });
  it('stopped at the three-bet limit, a failed run is 42 credits', () => {
    const { short } = methodFigures(W);
    expect(short.rows.map((r) => r.credits)).toEqual([5, 12, 25]);
    expect(short.failCredits).toBe(42);
    expect(short.failChance).toBeCloseTo((20 / 38) ** 3, 12);
  });
  it('prices a failed run at each denomination, and the profit that absorbs two', () => {
    expect(methodFigures(W).denominations).toEqual([
      { cents: 25, failedRun: 5550, toAbsorb: 11100 },
      { cents: 50, failedRun: 11100, toAbsorb: 22200 },
      { cents: 100, failedRun: 22200, toAbsorb: 44400 },
    ]);
  });
  it('gives the chance of a session with no failed run', () => {
    const f = methodFigures(W);
    expect(f.cleanChance(0)).toBe(1);
    expect((f.cleanChance(25) * 100).toFixed(0)).toBe('36');
    expect((f.cleanChance(50) * 100).toFixed(0)).toBe('13');
  });
  it('fits under the low-limit machine, which therefore does not stop it', () => {
    expect(Math.max(...METHOD.ladderCredits)).toBeLessThan(maxCredits(machineById('low'))!);
    expect(findSpot(W, 'split:0-00')).toBeTruthy();
  });
  it('costs what the simulator charges any even-money betting: the edge on the money bet', () => {
    // Flat betting through the app's own engine, as a cross-check that the cost rule above is the engine's.
    const red = findSpot(W, 'red')!;
    const plan: SessionPlan = { base: 100, maxBet: 50000, bankroll: 1e9, spins: 1, lossLimit: 0, winGoal: 0, targetUnits: 5 };
    let net = 0; const n = 4000; let seed = 7;
    const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let i = 0; i < n; i++) net += playProgression('flat', red, W, plan, rng).net;
    expect(net / n / 100).toBeGreaterThan(-0.12);
    expect(net / n / 100).toBeLessThan(0.02);
    expect(firstStage().level).toBe(0);
  });
});
