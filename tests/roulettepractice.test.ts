import { describe, expect, it } from 'vitest';
import { seeded } from '../src/craps/simulate';
import { toNumber } from '../src/craps/frac';
import { analyse, wheel, type Pattern } from '../src/roulette/bets';
import { firstStage, type ProgressionId } from '../src/roulette/progressions';
import {
  gradeSpin, limitReached, luck, playSpin, sessionNet, settleSpin, spinBlocked, spinPocket, startPractice, systemAdvance, systemBet, totalOf, type Plan, type SystemPlan,
} from '../src/roulette/practice';

const W = wheel('double');
// Two dozens at $10, two corners and the greens split at $1: $23 a spin.
const PATTERN: Pattern = { 'dozen:1': 1000, 'dozen:2': 1000, 'corner:25-26-28-29': 100, 'corner:32-33-35-36': 100, 'split:0-00': 100 };
const NONE = { lossLimit: 0, winGoal: 0, spins: 0 };
const plan = (limits = NONE): Plan => ({ pattern: PATTERN, limits });
const play = (pockets: string[], bets = PATTERN, p = plan(), bankroll = 20000) =>
  pockets.reduce((s, pocket) => playSpin(s, bets, p, W, pocket).state, startPractice(bankroll));

describe('the pattern used in these tests', () => {
  it('is made of bets the wheel has', () => {
    expect(analyse(PATTERN, W).unknown).toEqual([]);
    expect(totalOf(PATTERN)).toBe(2300);
  });
});

describe('settling a spin', () => {
  it('pays winners at their price and takes the losers', () => {
    const s = settleSpin(PATTERN, W, '5');
    expect(s.net).toBe(2000 - 1000 - 300);
    expect(s.lines.find((l) => l.id === 'dozen:1')?.net).toBe(2000);
    expect(s.lines.find((l) => l.id === 'dozen:2')?.net).toBe(-1000);
    expect(settleSpin(PATTERN, W, '00').net).toBe(1700 - 2200);
    expect(settleSpin(PATTERN, W, '36').net).toBe(-2300 + 100 + 800);
    expect(settleSpin(PATTERN, W, '31').net).toBe(-2300);
  });
  it('agrees with the exact analysis on every pocket', () => {
    for (const r of analyse(PATTERN, W).byPocket) expect(settleSpin(PATTERN, W, r.pocket).net).toBe(r.net);
  });
});

describe('a session', () => {
  it('moves the money and counts the spins', () => {
    const s = play(['5', '31', '00']);
    expect(sessionNet(s)).toBe(700 - 2300 - 500);
    expect(s.spins).toBe(3);
    expect(s.onPlan).toBe(3);
    expect(s.wagered).toBe(6900);
    expect(s.history).toEqual(['5', '31', '00']);
    expect(s.extra).toBe(0);
  });
  it('tracks the exact average cost: 5.26% of the money staked', () => {
    const s = play(['5', '31', '00']);
    expect(s.cost).toBeCloseTo(6900 / 19, 9);
    expect(s.cost).toBeCloseTo(-3 * toNumber(analyse(PATTERN, W).ev), 9);
  });
  it('will not spin with no bet or more than the rack holds', () => {
    expect(spinBlocked({}, startPractice(20000))).toMatch(/Place a bet/);
    expect(spinBlocked(PATTERN, startPractice(2200))).toMatch(/Not enough/);
    expect(spinBlocked(PATTERN, startPractice(2300))).toBeNull();
    expect(() => playSpin(startPractice(2200), PATTERN, plan(), W, '5')).toThrow();
  });
  it('spins every pocket equally often, near enough', () => {
    const random = seeded(7), counts = new Map<string, number>();
    for (let i = 0; i < 38000; i++) { const p = spinPocket(W, random); counts.set(p, (counts.get(p) ?? 0) + 1); }
    expect(counts.size).toBe(38);
    for (const n of counts.values()) { expect(n).toBeGreaterThan(850); expect(n).toBeLessThan(1150); }
  });
});

describe('limits', () => {
  it('are reached at the loss limit, the win goal and the planned spins', () => {
    expect(limitReached(play(['31', '31']), { ...NONE, lossLimit: 4600 })).toBe('loss');
    expect(limitReached(play(['31']), { ...NONE, lossLimit: 4600 })).toBeNull();
    expect(limitReached(play(['5', '5']), { ...NONE, winGoal: 1400 })).toBe('win');
    expect(limitReached(play(['5', '5']), { ...NONE, spins: 2 })).toBe('spins');
    expect(limitReached(play(['31', '31']), NONE)).toBeNull();
  });
  it('make every later spin off plan, with all its money extra', () => {
    const p = plan({ ...NONE, spins: 2 });
    const s = play(['5', '5', '5'], PATTERN, p);
    expect(s.onPlan).toBe(2);
    expect(s.extra).toBe(2300);
    expect(s.extraCost).toBeCloseTo(2300 / 19, 9);
    expect(gradeSpin(PATTERN, p, s, W)).toMatchObject({ onPlan: false, limit: 'spins', extra: 2300 });
  });
});

describe('grading the bets', () => {
  const fresh = startPractice(20000);
  it('passes the pattern as planned', () => {
    expect(gradeSpin(PATTERN, plan(), fresh, W)).toMatchObject({ onPlan: true, limit: null, more: [], less: [], extra: 0 });
  });
  it('flags a raised bet and an added bet, and prices only the extra', () => {
    const g = gradeSpin({ ...PATTERN, 'dozen:1': 2000, 'straight:17': 500 }, plan(), fresh, W);
    expect(g.onPlan).toBe(false);
    expect(g.more.map((c) => [c.id, c.planned, c.bet])).toEqual([['dozen:1', 1000, 2000], ['straight:17', 0, 500]]);
    expect(g.more[1].label).toMatch(/17/);
    expect(g.extra).toBe(1500);
    const s = playSpin(fresh, { ...PATTERN, 'dozen:1': 2000, 'straight:17': 500 }, plan(), W, '31').state;
    expect(s.extra).toBe(1500);
    expect(s.extraCost).toBeCloseTo(1500 / 19, 9);
  });
  it('flags a smaller or missing bet without calling it extra money', () => {
    const { 'split:0-00': _greens, ...rest } = PATTERN;
    const g = gradeSpin({ ...rest, 'dozen:2': 500 }, plan(), fresh, W);
    expect(g.onPlan).toBe(false);
    expect(g.less.map((c) => c.id).sort()).toEqual(['dozen:2', 'split:0-00']);
    expect(g.extra).toBe(0);
  });
});

describe('cost against luck', () => {
  it('has nothing to say before the first spin', () => {
    expect(luck(startPractice(20000))).toBeNull();
  });
  it('compares the result with the average for the bets made', () => {
    const l = luck(play(['5', '5', '5', '5']));
    expect(l?.actual).toBe(2800);
    expect(l?.expected).toBeCloseTo(-4 * 2300 / 19, 9);
    expect(l?.band).toBe('above');
    expect(luck(play(['31', '31', '31', '31']))?.band).toBe('well below');
    expect(luck(play(['5', '31', '5', '5', '36']))?.band).toBe('ordinary');
  });
  it('calls about two long sessions in three ordinary and few of them unusual', () => {
    const random = seeded(11);
    let ordinary = 0, unusual = 0;
    for (let i = 0; i < 2000; i++) {
      let s = startPractice(10_000_000);
      for (let n = 0; n < 60; n++) s = playSpin(s, PATTERN, plan(), W, spinPocket(W, random)).state;
      const band = luck(s)?.band;
      if (band === 'ordinary') ordinary++;
      if (band === 'well above' || band === 'well below') unusual++;
    }
    expect(ordinary / 2000).toBeGreaterThan(0.62);
    expect(ordinary / 2000).toBeLessThan(0.74);
    expect(unusual / 2000).toBeLessThan(0.08);
  });
});

describe('a betting system as the plan', () => {
  const sys = (id: ProgressionId, over: Partial<SystemPlan> = {}): SystemPlan => ({ id, betId: 'red', base: 500, maxBet: 50000, targetUnits: 5, ...over });
  /** Follow the system exactly over the given pockets; returns each bet made and the money left. */
  function follow(plan: SystemPlan, pockets: string[], bankroll = 20000) {
    let state = startPractice(bankroll), stage = firstStage();
    const made: number[] = [], flags: boolean[] = [];
    for (const pocket of pockets) {
      const sb = systemBet(plan, stage, W, state.rack);
      made.push(totalOf(sb.pattern)); flags.push(sb.abandoned);
      const played = playSpin(state, sb.pattern, { pattern: sb.pattern, limits: NONE }, W, pocket);
      expect(played.grade.onPlan).toBe(true);
      state = played.state;
      stage = systemAdvance(plan, sb, W, pocket);
    }
    return { made, flags, state, next: systemBet(plan, stage, W, state.rack) };
  }
  // 2 is black, 1 is red.
  it('doubles a martingale after each loss and returns to the base bet after a win', () => {
    const r = follow(sys('martingale'), ['2', '2', '2', '1', '2']);
    expect(r.made).toEqual([500, 1000, 2000, 4000, 500]);
    expect(sessionNet(r.state)).toBe(-500 - 1000 - 2000 + 4000 - 500);
    expect(totalOf(r.next.pattern)).toBe(1000);
  });
  it('abandons a run the bankroll cannot cover and restarts at the base bet', () => {
    const r = follow(sys('martingale'), ['2', '2', '2', '2', '2', '2']);
    // $155 is gone after five losses; $160 is called for and $45 is left.
    expect(r.made).toEqual([500, 1000, 2000, 4000, 8000, 500]);
    expect(r.flags).toEqual([false, false, false, false, false, true]);
    expect(totalOf(r.next.pattern)).toBe(1000);
  });
  it('abandons a run at the maximum bet', () => {
    const r = follow(sys('martingale', { maxBet: 2000 }), ['2', '2', '2', '2']);
    expect(r.made).toEqual([500, 1000, 2000, 500]);
    expect(r.flags[3]).toBe(true);
  });
  it('follows the other systems by their own rules', () => {
    expect(follow(sys('grand'), ['2', '2', '2']).made).toEqual([500, 1500, 3500]);
    expect(follow(sys('target'), ['2', '2', '2']).made).toEqual([500, 3000, 6000]);
    expect(follow(sys('paroli'), ['1', '1', '1', '1']).made).toEqual([500, 1000, 2000, 500]);
    expect(follow(sys('martingale', { betId: 'dozen:1' }), ['20', '20', '20', '20']).made).toEqual([500, 500, 1000, 1500]);
  });
  describe('on two dozens at once', () => {
    const pair = (id: ProgressionId, over: Partial<SystemPlan> = {}) => sys(id, { betId: 'dozen:1+dozen:2', ...over });
    // 30 is in the third dozen, so it loses both boxes; 5 wins the first and loses the second.
    it('puts the same amount on each box and triples a martingale after a loss', () => {
      expect(systemBet(pair('martingale'), firstStage(), W, 100000).pattern).toEqual({ 'dozen:1': 500, 'dozen:2': 500 });
      const r = follow(pair('martingale'), ['30', '30', '30', '5', '30'], 100000);
      expect(r.made).toEqual([1000, 3000, 9000, 27000, 1000]);
      // $130 lost in the run; $135 on each box wins $270 on one and loses $135 on the other: $5 ahead, then a $10 loss.
      expect(sessionNet(r.state)).toBe(-13000 + 13500 - 1000);
      expect(r.next.pattern).toEqual({ 'dozen:1': 1500, 'dozen:2': 1500 });
    });
    it('holds each box to the maximum bet, and needs the money for both boxes', () => {
      const capped = follow(pair('martingale', { maxBet: 2000 }), ['30', '30', '30'], 100000);
      // $45 on each box is over a $20 maximum.
      expect(capped.made).toEqual([1000, 3000, 1000]);
      expect(capped.flags).toEqual([false, false, true]);
      // $5 a box is $10 a spin: $9 does not cover it.
      expect(systemBet(pair('flat'), firstStage(), W, 900).pattern).toEqual({});
      // $40 is gone after two losses; $90 is called for and $60 is left.
      const short = follow(pair('martingale'), ['30', '30', '30'], 10000);
      expect(short.made).toEqual([1000, 3000, 1000]);
      expect(short.flags[2]).toBe(true);
    });
    it('follows the other systems, sized on a win of one base bet for two staked', () => {
      expect(follow(pair('grand'), ['30', '30', '30'], 100000).made).toEqual([1000, 4000, 13000]);
      expect(follow(pair('target'), ['30', '30', '30'], 100000).made).toEqual([1000, 7000, 21000]);
      expect(follow(pair('fibonacci'), ['30', '30', '30', '30'], 100000).made).toEqual([1000, 1000, 2000, 3000]);
      expect(follow(sys('dalembert', { betId: 'column:1+column:3' }), ['2', '2', '1'], 100000).made).toEqual([1000, 2000, 3000]);
    });
  });
  it('has no bet when even the base bet cannot be covered', () => {
    const sb = systemBet(sys('flat'), firstStage(), W, 400);
    expect(sb.pattern).toEqual({});
    expect(sb.units).toBe(0);
    expect(systemBet(sys('flat', { betId: 'nowhere' }), firstStage(), W, 20000).pattern).toEqual({});
  });
  it('marks chips added on top of the system bet as off plan, and moves on by its own bet', () => {
    const plan = sys('martingale');
    const sb = systemBet(plan, firstStage(), W, 20000);
    const played = playSpin(startPractice(20000), { red: 2500 }, { pattern: sb.pattern, limits: NONE }, W, '2');
    expect(played.grade).toMatchObject({ onPlan: false, extra: 2000 });
    const next = systemBet(plan, systemAdvance(plan, sb, W, '2'), W, played.state.rack);
    expect(next.pattern).toEqual({ red: 1000 });
  });
});
