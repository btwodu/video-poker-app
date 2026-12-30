// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import config from '../src/data/roulette.json';
import { findSpot, wheel } from '../src/roulette/bets';
import { chaseBets, failedRunUnits, sizing, stopBudget } from '../src/roulette/boundaries';
import { advance, firstStage, playProgression, summarise, unitsAt, type ProgressionId, type SessionPlan, type Stage } from '../src/roulette/progressions';
import { systemAdvance, systemBet, type SystemPlan } from '../src/roulette/practice';
import { loadSystems, machineById, saveSystems, stopCents } from '../src/roulette/storage';
import { seeded } from '../src/craps/simulate';

const W = wheel('double');
const red = findSpot(W, 'red')!, dozen = findSpot(W, 'dozen:2')!, pair = findSpot(W, 'dozen:1+dozen:2')!;
const low = machineById('low'), standard = machineById('standard');
const PLAN: SessionPlan = { base: 100, maxBet: 50000, bankroll: 10000, spins: 100, lossLimit: 0, winGoal: 0, targetUnits: 5 };

describe('the chase limit', () => {
  /** The bets a system makes through a run of straight losses. */
  const losing = (id: ProgressionId, chase: number, n: number) => {
    let st: Stage = firstStage();
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const u = unitsAt(id, st, 1, 5);
      out.push(u);
      st = advance(id, st, false, u, 1, 1, chase);
    }
    return out;
  };
  it('gives a run up after that many losing bets in a row', () => {
    expect(losing('grand', 3, 8)).toEqual([1, 3, 7, 1, 3, 7, 1, 3]);
    expect(losing('martingale', 3, 7)).toEqual([1, 2, 4, 1, 2, 4, 1]);
    expect(losing('martingale', 2, 5)).toEqual([1, 2, 1, 2, 1]);
    expect(losing('fibonacci', 4, 6)).toEqual([1, 1, 2, 3, 1, 1]);
    expect(losing('dalembert', 3, 5)).toEqual([1, 2, 3, 1, 2]);
    expect(losing('flat', 3, 4)).toEqual([1, 1, 1, 1]);
  });
  it('does nothing when it is off', () => {
    expect(losing('grand', 0, 6)).toEqual([1, 3, 7, 15, 31, 63]);
    expect(losing('martingale', 0, 6)).toEqual([1, 2, 4, 8, 16, 32]);
  });
  it('counts only losses in a row: a win starts the count again', () => {
    let st: Stage = firstStage();
    st = advance('dalembert', st, false, 1, 1, 1, 3);
    st = advance('dalembert', st, false, 2, 1, 1, 3);
    expect(st).toMatchObject({ level: 2, streak: 2 });
    st = advance('dalembert', st, true, 3, 1, 1, 3);
    expect(st).toMatchObject({ level: 1, streak: 0 });
    st = advance('dalembert', st, false, 2, 1, 1, 3);
    st = advance('dalembert', st, false, 3, 1, 1, 3);
    expect(st.capped).toBeUndefined();
    st = advance('dalembert', st, false, 4, 1, 1, 3);
    expect(st).toEqual({ ...firstStage(), streak: 0, capped: true });
    // The flag marks only the reset itself.
    expect(advance('dalembert', st, false, 1, 1, 1, 3).capped).toBeUndefined();
  });
  it('caps the largest bet of every simulated session', () => {
    for (const chase of [2, 3, 4, 5]) {
      const s = summarise('grand', red, W, { ...PLAN, bankroll: 1000000, chaseLimit: chase }, 400)!;
      expect(s.biggest).toBe([0, 0, 300, 700, 1500, 3100][chase]);
      expect(s.brokeChance).toBe(0);
    }
    expect(summarise('grand', red, W, { ...PLAN, bankroll: 1000000 }, 400)!.biggest).toBeGreaterThan(3100);
  });
  it('makes the bad sessions smaller and costs less', () => {
    const free = summarise('grand', red, W, { ...PLAN, bankroll: 30000 })!, three = summarise('grand', red, W, { ...PLAN, bankroll: 30000, chaseLimit: 3 })!;
    expect(three.p10).toBeGreaterThan(free.p10);
    expect(three.cost).toBeLessThan(free.cost);
    expect(three.cost).toBeCloseTo((three.wagered * 2) / 38, 6);
  });
});

describe('a hard stop', () => {
  it('never lets a session finish more than the stop down', () => {
    for (const id of ['flat', 'martingale', 'grand', 'target', 'fibonacci', 'dalembert', 'paroli'] as ProgressionId[]) {
      for (const spot of [red, dozen, pair]) {
        const s = summarise(id, spot, W, { ...PLAN, base: 500, lossLimit: 5000, hardStop: true, chaseLimit: 3 }, 600);
        if (!s) continue;
        expect(s.worst, `${id} on ${spot.id}`).toBeGreaterThanOrEqual(-5000);
      }
    }
  });
  it('without it a loss limit can be overshot by the last bet', () => {
    const soft = summarise('martingale', red, W, { ...PLAN, base: 500, lossLimit: 5000 }, 600)!;
    expect(soft.worst).toBeLessThan(-5000);
  });
  it('ends the session when not even the base bet fits above the stop', () => {
    // Every spin loses: $5 flat from $100 with a $50 stop is ten bets.
    const r = playProgression('flat', red, W, { ...PLAN, base: 500, lossLimit: 5000, hardStop: true }, () => 0);
    expect(r).toMatchObject({ net: -5000, spins: 10, stopped: true, ranOut: false });
    // A run of 1, 3, 7 at $5 costs $55, more than the $50 stop: the third bet does not fit, so the run restarts at the base bet.
    const g = playProgression('grand', red, W, { ...PLAN, base: 500, lossLimit: 5000, hardStop: true, chaseLimit: 3 }, () => 0);
    expect(g.net).toBe(-5000);
    expect(g).toMatchObject({ stopped: true, broke: true, biggest: 1500 });
  });
  it('is counted in the summary', () => {
    const s = summarise('grand', red, W, { ...PLAN, base: 500, lossLimit: 5000, hardStop: true, chaseLimit: 3 })!;
    expect(s.stopChance).toBeGreaterThan(0.7);
    expect(summarise('flat', red, W, PLAN, 300)!.stopChance).toBe(0);
    const play = (seed: number) => playProgression('grand', red, W, { ...PLAN, lossLimit: 5000, hardStop: true, chaseLimit: 3 }, seeded(seed));
    for (let seed = 1; seed < 60; seed++) { const r = play(seed); expect(r.stopped).toBe(r.net <= -5000 || (r.spins < 100 && r.net > -5000 && r.net <= -5000 + 700)); }
  });
  it('matches the sketch: $1 base holds up on these bankrolls and $5 does not', () => {
    const stop = (bankroll: number, base: number, chase: number) =>
      summarise('grand', red, W, { ...PLAN, base, bankroll, lossLimit: bankroll / 2, hardStop: true, chaseLimit: chase })!.stopChance;
    expect(stop(10000, 100, 3)).toBeGreaterThan(0.15); expect(stop(10000, 100, 3)).toBeLessThan(0.27);
    expect(stop(10000, 100, 5)).toBeGreaterThan(0.45);
    expect(stop(10000, 500, 3)).toBeGreaterThan(0.75);
    expect(stop(20000, 100, 3)).toBeLessThan(0.03);
    expect(stop(30000, 500, 3)).toBeGreaterThan(0.4);
  });
});

describe('sizing the base bet from the bankroll', () => {
  it('knows what a failed run costs', () => {
    expect(chaseBets('grand', red, 3)).toEqual([1, 3, 7]);
    expect(failedRunUnits('grand', red, 3)).toBe(11);
    expect(failedRunUnits('martingale', red, 3)).toBe(7);
    expect(failedRunUnits('grand', red, 5)).toBe(57);
    expect(failedRunUnits('martingale', red, 6)).toBe(63);
    expect(failedRunUnits('flat', red, 3)).toBe(3);
    // A dozen pays 2 to 1, so its Martingale raises more slowly; two dozens stake both boxes.
    expect(chaseBets('martingale', dozen, 4)).toEqual([1, 1, 2, 3]);
    expect(failedRunUnits('martingale', pair, 3)).toBe(chaseBets('martingale', pair, 3).reduce((t, u) => t + u, 0) * 2);
  });
  it('takes the stop as a share of the bankroll', () => {
    expect([10000, 20000, 30000].map((b) => stopBudget(b, 50))).toEqual([5000, 10000, 15000]);
    expect(stopBudget(10000, 25)).toBe(2500);
    expect(stopBudget(10000, 0)).toBe(0);
  });
  const size = (id: ProgressionId, bankroll: number, chips: number[], base = chips[0], chase = 3) =>
    sizing(id, red, { bankroll, stopPercent: 50, chase, base, chips })!;
  it('gives the largest base that keeps four failed runs inside the stop', () => {
    expect(config.progressions.cushionRuns).toBe(4);
    // Double plus one: the bankroll divided by 88.
    expect([10000, 20000, 30000].map((b) => size('grand', b, low.chipsCents).largestBase)).toEqual([113, 227, 340]);
    expect([10000, 20000, 30000].map((b) => size('grand', b, low.chipsCents).chip)).toEqual([100, 200, 200]);
    expect([10000, 20000, 30000].map((b) => size('grand', b, standard.chipsCents).chip)).toEqual([100, 100, 100]);
    // Doubling: the bankroll divided by 56, so $5 fits at $300.
    expect([10000, 20000, 30000].map((b) => size('martingale', b, low.chipsCents).largestBase)).toEqual([178, 357, 535]);
    expect([10000, 20000, 30000].map((b) => size('martingale', b, low.chipsCents).chip)).toEqual([100, 200, 200]);
    expect([10000, 20000, 30000].map((b) => size('martingale', b, standard.chipsCents).chip)).toEqual([100, 100, 500]);
  });
  it('says how many failed runs the stop absorbs at the base bet in use', () => {
    expect(size('grand', 10000, standard.chipsCents, 100)).toMatchObject({ runUnits: 11, budget: 5000, absorbs: 4, fits: true, biggestUnits: 7 });
    expect(size('grand', 10000, standard.chipsCents, 500)).toMatchObject({ absorbs: 0, fits: false, chip: 100 });
    expect(size('grand', 30000, standard.chipsCents, 500)).toMatchObject({ absorbs: 2, fits: false });
    expect(size('martingale', 30000, standard.chipsCents, 500)).toMatchObject({ absorbs: 4, fits: true, chip: 500 });
  });
  it('has no chip to offer when even the smallest is too big', () => {
    expect(size('grand', 5000, standard.chipsCents, 100)).toMatchObject({ largestBase: 56, chip: null, fits: false });
    expect(size('grand', 5000, low.chipsCents, 25)).toMatchObject({ chip: 50, fits: true });
  });
  it('has nothing to say without a stop and a chase limit', () => {
    const o = { bankroll: 10000, base: 100, chips: standard.chipsCents };
    expect(sizing('grand', red, { ...o, stopPercent: 0, chase: 3 })).toBeNull();
    expect(sizing('grand', red, { ...o, stopPercent: 50, chase: 0 })).toBeNull();
  });
  it('keeps every offered chase limit under the low-limit machine\'s 50 chips for the doubling systems', () => {
    for (const chase of config.progressions.chaseChoices.filter((c) => c > 0)) {
      for (const id of ['martingale', 'grand', 'fibonacci', 'dalembert'] as ProgressionId[]) {
        expect(Math.max(...chaseBets(id, red, chase)), `${id} at ${chase}`).toBeLessThanOrEqual(low.maxChips!);
      }
    }
  });
});

describe('the practice table inside the boundaries', () => {
  const sys: SystemPlan = { id: 'grand', betId: 'red', base: 100, maxBet: 50000, targetUnits: 5, chaseLimit: 3 };
  it('goes back to the base bet after the chase limit and says so', () => {
    let stage: Stage = firstStage();
    const bets: number[] = [];
    for (let i = 0; i < 5; i++) {
      const b = systemBet(sys, stage, W, 100000);
      bets.push(b.pattern.red);
      stage = systemAdvance(sys, b, W, '2'); // black: red loses
      if (i === 2) expect(stage.capped).toBe(true);
    }
    expect(bets).toEqual([100, 300, 700, 100, 300]);
    expect(systemAdvance({ ...sys, chaseLimit: 0 }, systemBet(sys, { level: 2, lost: 4, stake: 1, streak: 2 }, W, 100000), W, '2')).toMatchObject({ level: 3, streak: 3 });
  });
  it('never calls for a bet that would go past the stop', () => {
    // $60 in the rack and a floor of $50: $10 can be bet. The third bet of $7 fits; after it only $3 is free.
    expect(systemBet(sys, { level: 2, lost: 4, stake: 1 }, W, 6000, 5000).pattern).toEqual({ red: 700 });
    expect(systemBet(sys, { level: 2, lost: 4, stake: 1 }, W, 5600, 5000)).toMatchObject({ pattern: { red: 100 }, abandoned: true });
    expect(systemBet(sys, firstStage(), W, 5050, 5000)).toMatchObject({ pattern: {}, units: 0 });
    expect(systemBet(sys, firstStage(), W, 5050).pattern).toEqual({ red: 100 });
  });
});

describe('the boundaries as saved settings', () => {
  beforeEach(() => localStorage.clear());
  it('start at a 50% stop and a chase limit of 3, on both machines', () => {
    for (const m of [standard, low]) expect(loadSystems(m)).toMatchObject({ stopPercent: 50, chaseLimit: 3 });
    expect(stopCents(loadSystems(standard))).toBe(10000);
    expect(stopCents(loadSystems(low))).toBe(1000);
  });
  it('can be turned off, and fall back to the typed loss limit', () => {
    saveSystems({ ...loadSystems(standard), stopPercent: 0, chaseLimit: 0, lossLimit: 4200 }, standard);
    expect(loadSystems(standard)).toMatchObject({ stopPercent: 0, chaseLimit: 0 });
    expect(stopCents(loadSystems(standard))).toBe(4200);
    expect(loadSystems(low)).toMatchObject({ stopPercent: 50, chaseLimit: 3 });
  });
  it('replace a value that is not one of the choices', () => {
    saveSystems({ ...loadSystems(standard), stopPercent: 40, chaseLimit: 9 }, standard);
    expect(loadSystems(standard)).toMatchObject({ stopPercent: 50, chaseLimit: 3 });
  });
});
