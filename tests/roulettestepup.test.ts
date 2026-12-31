// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import config from '../src/data/roulette.json';
import { findSpot, wheel } from '../src/roulette/bets';
import { stepUpPlan } from '../src/roulette/boundaries';
import { firstStage, isFresh, playProgression, stopLevel, summarise, type SessionPlan, type Stage } from '../src/roulette/progressions';
import { limitReached, playSpin, startPractice, stopOf, stopRaised, systemAdvance, systemBet, type Limits, type Practice, type SystemPlan } from '../src/roulette/practice';
import { loadSystems, lockCents, machineById, saveSystems } from '../src/roulette/storage';

const W = wheel('double');
const red = findSpot(W, 'red')!, pair = findSpot(W, 'dozen:1+dozen:2')!;
const PLAN: SessionPlan = { base: 100, maxBet: 50000, bankroll: 20000, spins: 100, lossLimit: 10000, winGoal: 0, targetUnits: 5, hardStop: true, chaseLimit: 3 };
/** A wheel that follows a script: 'W' lands on red (3), 'L' on black (2); then it repeats the last letter. */
const script = (s: string) => { let i = 0; return () => { const c = s[Math.min(i++, s.length - 1)]; return ((c === 'W' ? 4 : 3) + 0.5) / 38; }; };

describe('the rising stop', () => {
  it('stays at the fixed stop until the session is a full step ahead', () => {
    expect(stopLevel(10000, 5000, 0)).toBe(-10000);
    expect(stopLevel(10000, 5000, 4900)).toBe(-10000);
    expect(stopLevel(10000, 0, 99999)).toBe(-10000);
    expect(stopLevel(0, 0, 5000)).toBeNull();
  });
  it('moves to one step behind each mark the best result reaches: break-even, then a step ahead', () => {
    expect([5000, 7400, 9999, 10000, 14999, 15000, 26000].map((peak) => stopLevel(10000, 5000, peak))).toEqual([0, 0, 0, 5000, 5000, 10000, 20000]);
    // With no fixed stop it still locks once ahead.
    expect(stopLevel(0, 5000, 4000)).toBeNull();
    expect(stopLevel(0, 5000, 12000)).toBe(5000);
    // A small step can start below break-even only if the fixed stop is lower still.
    expect(stopLevel(2000, 5000, 5000)).toBe(0);
  });
  it('ends a session that falls back to it, at break-even or ahead', () => {
    // Flat $50 bets on $200 with a $50 step: one win reaches +$50, the stop moves to break-even, one loss lands on it.
    const r = playProgression('flat', red, W, { ...PLAN, base: 5000, lockStep: 5000, chaseLimit: 0 }, script('WL'));
    expect(r).toMatchObject({ net: 0, spins: 2, locked: true, stopped: false });
    // Two wins reach +$100: the stop is at +$50, and the next loss ends it there.
    const two = playProgression('flat', red, W, { ...PLAN, base: 5000, lockStep: 5000, chaseLimit: 0 }, script('WWL'));
    expect(two).toMatchObject({ net: 5000, spins: 3, locked: true });
    // Without the rising stop the same spins play on down to the fixed stop.
    const none = playProgression('flat', red, W, { ...PLAN, base: 5000, chaseLimit: 0 }, script('WWL'));
    expect(none).toMatchObject({ net: -10000, locked: false, stopped: true });
  });
  it('never lets a bet take the session below the risen stop', () => {
    // +$50 after fifty $1 wins; the stop is break-even. Losing from there, a martingale may bet only what is above it.
    const r = playProgression('martingale', red, W, { ...PLAN, lockStep: 5000, chaseLimit: 0, spins: 500 }, script('W'.repeat(50) + 'L'));
    expect(r.locked).toBe(true);
    expect(r.net).toBeGreaterThanOrEqual(0);
    for (const id of ['flat', 'martingale', 'grand', 'dalembert'] as const) {
      const s = summarise(id, red, W, { ...PLAN, lockStep: 5000 }, 800)!;
      expect(s.worst).toBeGreaterThanOrEqual(-10000);
      expect(s.lockedChance + s.stopChance).toBeLessThanOrEqual(1);
    }
  });
  it('trades the best sessions for fewer given back', () => {
    const plain = summarise('martingale', red, W, { ...PLAN, base: 500, spins: 200 })!, locked = summarise('martingale', red, W, { ...PLAN, base: 500, spins: 200, lockStep: 5000 })!;
    expect(plain.lockedChance).toBe(0);
    expect(locked.lockedChance).toBeGreaterThan(0.2);
    expect(locked.stopChance).toBeLessThan(plain.stopChance);
    expect(locked.p90).toBeLessThanOrEqual(plain.p90);
    expect(locked.wagered).toBeLessThan(plain.wagered);
    expect(locked.cost).toBeCloseTo((locked.wagered * 2) / 38, 6);
  });
});

describe('stepping up when ahead', () => {
  it('needs a chase limit and a system that fits the bet; the mark is one failed run of it', () => {
    expect(stepUpPlan('grand', red, 3, 100)).toEqual({ id: 'grand', ahead: 1100 });
    expect(stepUpPlan('grand', red, 5, 500)).toEqual({ id: 'grand', ahead: 28500 });
    expect(stepUpPlan('grand', red, 0, 100)).toBeNull();
    expect(stepUpPlan('', red, 3, 100)).toBeNull();
    expect(stepUpPlan('nope', red, 3, 100)).toBeNull();
    expect(stepUpPlan('paroli', pair, 3, 100)).toBeNull();
    expect(stepUpPlan('regression', red, 3, 100)).toBeNull();
  });
  it('knows a fresh stage', () => {
    expect(isFresh(firstStage())).toBe(true);
    expect(isFresh({ ...firstStage(), streak: 0, capped: true })).toBe(true);
    expect(isFresh({ level: 1, lost: 1, stake: 1 })).toBe(false);
    expect(isFresh({ level: 0, lost: 0, stake: 1, streak: 1 })).toBe(false);
  });
  const up = { id: 'grand' as const, ahead: 1100 };
  it('plays the core system until a run starts far enough ahead', () => {
    // Ten $1 wins: +$10, still under $11, so the losing run that follows is 1, 2, 4.
    const core = playProgression('martingale', red, W, { ...PLAN, stepUp: up, spins: 13 }, script('WWWWWWWWWWLLL'));
    expect(core).toMatchObject({ steppedUp: false, biggest: 400, net: 1000 - 700 });
    // Eleven wins: +$11, so the next run is 1, 3, 7.
    const stepped = playProgression('martingale', red, W, { ...PLAN, stepUp: up, spins: 14 }, script('WWWWWWWWWWWLLL'));
    expect(stepped).toMatchObject({ steppedUp: true, biggest: 700, net: 1100 - 1100 });
  });
  it('drops back to the core once a failed step-up run has taken the winnings', () => {
    // After the failed 1, 3, 7 the session is at break-even, so the next losing run is 1, 2, 4 again.
    const r = playProgression('martingale', red, W, { ...PLAN, stepUp: up, spins: 17 }, script('WWWWWWWWWWWLLLLLL'));
    expect(r.net).toBe(-700);
    expect(r.biggest).toBe(700);
  });
  it('keeps one system for the whole run, even when the run takes the session back under the mark', () => {
    // +$11, then lose $1 and $3: under the mark mid-run, but the third bet is still $7.
    const r = playProgression('martingale', red, W, { ...PLAN, stepUp: up, spins: 14 }, script('WWWWWWWWWWWLLW'));
    expect(r.net).toBe(1100 - 100 - 300 + 700);
  });
  it('is counted in the summary and costs more than the core alone', () => {
    const core = summarise('martingale', red, W, PLAN)!, both = summarise('martingale', red, W, { ...PLAN, stepUp: up })!;
    expect(core.steppedChance).toBe(0);
    expect(both.steppedChance).toBeGreaterThan(0.1);
    expect(both.steppedChance).toBeLessThan(0.9);
    expect(both.wagered).toBeGreaterThan(core.wagered);
    expect(both.cost).toBeCloseTo((both.wagered * 2) / 38, 6);
    expect(both.biggest).toBe(700);
  });
});

describe('the practice table with a step-up and a rising stop', () => {
  const sys: SystemPlan = { id: 'martingale', betId: 'red', base: 100, maxBet: 50000, targetUnits: 5, chaseLimit: 3, stepUpId: 'grand', stepUpAhead: 1100 };
  /** The bets through a run of straight losses that starts with the session `net` ahead. */
  const run = (net: number, n = 3) => {
    let stage: Stage = firstStage(), now = net;
    const bets: number[] = [], ups: boolean[] = [];
    for (let i = 0; i < n; i++) {
      const b = systemBet(sys, stage, W, 100000, 0, now);
      bets.push(b.pattern.red); ups.push(b.up);
      now -= b.pattern.red;
      stage = systemAdvance(sys, b, W, '2');
    }
    return { bets, ups };
  };
  it('uses the step-up for a run that starts at the mark, and the core below it', () => {
    expect(run(1000)).toEqual({ bets: [100, 200, 400], ups: [false, false, false] });
    expect(run(1100)).toEqual({ bets: [100, 300, 700], ups: [true, true, true] });
    // After the chase limit the next run is judged afresh: now at break-even, so the core again.
    expect(run(1100, 5).bets).toEqual([100, 300, 700, 100, 200]);
    expect(systemBet({ ...sys, stepUpId: undefined }, firstStage(), W, 100000, 0, 99999).up).toBe(false);
  });
  const limits: Limits = { lossLimit: 10000, winGoal: 0, spins: 0, lockStep: 5000 };
  const after = (pockets: string[], bet = 5000): Practice => {
    let p = startPractice(20000);
    for (const pocket of pockets) p = playSpin(p, { red: bet }, { pattern: { red: bet }, limits }, W, pocket).state;
    return p;
  };
  it('remembers the best result and raises the stop behind it', () => {
    const p = after(['3', '3', '2']);
    expect(p).toMatchObject({ rack: 25000, peak: 10000 });
    expect(stopOf(p, limits)).toBe(5000);
    expect(stopRaised(p, limits)).toBe(true);
    expect(limitReached(p, limits)).toBe('lock');
    expect(limitReached(after(['3', '3']), limits)).toBeNull();
    expect(stopRaised(after(['2']), limits)).toBe(false);
    expect(limitReached(after(['2', '2']), limits)).toBe('loss');
    // A session saved before the rising stop has no best result recorded: the stop is the fixed one.
    const old = { ...after(['3', '3', '2']), peak: undefined };
    expect(stopOf(old, limits)).toBe(-10000);
  });
  it('will not call for a bet that goes below the risen stop', () => {
    // $60 ahead with the stop at break-even ($200 in the rack is the floor): $60 can be bet.
    expect(systemBet({ ...sys, base: 5000 }, firstStage(), W, 26000, 20000, 6000).pattern).toEqual({ red: 5000 });
    expect(systemBet({ ...sys, base: 5000 }, firstStage(), W, 24000, 20000, 4000)).toMatchObject({ pattern: {}, units: 0 });
  });
});

describe('the step-up and rising stop as saved settings', () => {
  beforeEach(() => localStorage.clear());
  const standard = machineById('standard');
  it('start with the step-up off and the stop rising every quarter of the bankroll', () => {
    expect(loadSystems(standard)).toMatchObject({ stepUpId: '', lockPercent: 25 });
    expect(lockCents(loadSystems(standard))).toBe(5000);
    expect(lockCents({ ...loadSystems(standard), bankrollCents: 30000 })).toBe(7500);
  });
  it('offer a step small enough for a small base bet', () => {
    expect(config.progressions.lockChoices).toEqual([0, 5, 10, 25, 50]);
    expect(lockCents({ ...loadSystems(standard), lockPercent: 5 })).toBe(1000);
    // $1 doubling on $200: a $50 step is almost never reached, a $10 step often is.
    const W2 = wheel('double'), spot = findSpot(W2, 'red')!;
    const at = (lockStep: number) => summarise('martingale', spot, W2, { ...PLAN, lockStep })!.lockedChance;
    expect(at(5000)).toBeLessThan(0.02);
    expect(at(1000)).toBeGreaterThan(0.2);
  });
  it('have no rising stop without a stop to rise from', () => {
    expect(lockCents({ ...loadSystems(standard), stopPercent: 0 })).toBe(0);
    expect(lockCents({ ...loadSystems(standard), lockPercent: 0 })).toBe(0);
  });
  it('are kept, and a value that is not a choice is replaced', () => {
    saveSystems({ ...loadSystems(standard), stepUpId: 'grand', lockPercent: 50 }, standard);
    expect(loadSystems(standard)).toMatchObject({ stepUpId: 'grand', lockPercent: 50 });
    saveSystems({ ...loadSystems(standard), stepUpId: 'martingale', lockPercent: 33 }, standard);
    expect(loadSystems(standard)).toMatchObject({ stepUpId: '', lockPercent: 25 });
  });
});
