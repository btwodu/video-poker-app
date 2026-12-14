import { describe, expect, it } from 'vitest';
import { seeded } from '../src/craps/simulate';
import { findSpot, spotMath, spotRisk, wheel, type Spot } from '../src/roulette/bets';
import { toNumber } from '../src/craps/frac';
import {
  compareProgressions, findProgression, firstStage, fits, losingRun, nextStage, playProgression, PROGRESSIONS, summarise, unitsAt,
  type ProgressionId, type SessionPlan,
} from '../src/roulette/progressions';

const W = wheel('double');
const spot = (id: string) => findSpot(W, id) as Spot;
const RED = spot('red'), DOZEN = spot('dozen:1');
const PLAN: SessionPlan = { base: 500, maxBet: 50000, bankroll: 50000, spins: 100, lossLimit: 0, winGoal: 0 };

/** The bets a progression makes over a given run of wins (true) and losses (false), in base bets. */
function bets(id: ProgressionId, results: boolean[], pays = 1, target?: number): number[] {
  const out: number[] = [];
  let st = firstStage();
  for (const won of results) { const u = unitsAt(id, st, pays, target); out.push(u); st = nextStage(id, st, won, u, pays); }
  return out;
}
const L = false, Wn = true;

describe('the progressions', () => {
  it('are flat betting and six standard ways of raising', () => {
    expect(PROGRESSIONS.map((p) => p.id)).toEqual(['flat', 'martingale', 'grand', 'target', 'fibonacci', 'dalembert', 'paroli']);
    expect(() => findProgression('labouchere')).toThrow();
  });
  it('flat never changes', () => {
    expect(bets('flat', [L, L, Wn, L, Wn, Wn])).toEqual([1, 1, 1, 1, 1, 1]);
  });
  it('martingale doubles on an even-money bet and resets on a win', () => {
    expect(bets('martingale', [L, L, L, L, Wn, L, Wn, Wn])).toEqual([1, 2, 4, 8, 16, 1, 2, 1]);
  });
  it('martingale on a 2 to 1 bet raises only enough to recover', () => {
    const run = bets('martingale', [L, L, L, L, L, L, L], 2);
    expect(run).toEqual([1, 1, 2, 3, 4, 6, 9]);
    // A win at any point nets at least one base bet over the whole run.
    let lost = 0;
    for (const u of run) { expect(2 * u - lost).toBeGreaterThanOrEqual(1); lost += u; }
  });
  it('grand martingale doubles and adds a base bet, so a later win is worth more', () => {
    const run = bets('grand', [L, L, L, L, Wn, L]);
    expect(run).toEqual([1, 3, 7, 15, 31, 1]);
    // A win on the nth bet of a run nets n base bets.
    let lost = 0;
    run.slice(0, 5).forEach((u, i) => { expect(u - lost).toBe(i + 1); lost += u; });
    expect(bets('grand', [L, L, L, L], 2)).toEqual([1, 2, 3, 5]);
  });
  it('target per run starts at the base bet, then bets to finish the run the target ahead', () => {
    const run = bets('target', [L, L, L, Wn, L], 1, 5);
    expect(run).toEqual([1, 6, 12, 24, 1]);
    let lost = 0;
    run.slice(1, 4).forEach((u, i) => { lost += run[i]; expect(u - lost).toBe(5); });
    // On a 2 to 1 bet the raise is smaller, and a win still clears the target.
    const dozen = bets('target', [L, L, L, L], 2, 5);
    expect(dozen).toEqual([1, 3, 5, 7]);
    expect(2 * 7 - (1 + 3 + 5)).toBeGreaterThanOrEqual(5);
    // A target of one base bet is the plain Martingale.
    expect(bets('target', [L, L, L, L], 1, 1)).toEqual(bets('martingale', [L, L, L, L]));
  });
  it('fibonacci steps up one on a loss and back two on a win', () => {
    expect(bets('fibonacci', [L, L, L, L, L, Wn, Wn, Wn, L])).toEqual([1, 1, 2, 3, 5, 8, 3, 1, 1]);
  });
  it("d'Alembert moves one base bet at a time and never goes below one", () => {
    expect(bets('dalembert', [L, L, L, Wn, Wn, Wn, Wn, L])).toEqual([1, 2, 3, 4, 3, 2, 1, 1]);
  });
  it('paroli lets winnings ride for three wins, then resets', () => {
    expect(bets('paroli', [Wn, Wn, Wn, Wn, L, Wn, L, L])).toEqual([1, 2, 4, 1, 2, 1, 2, 1]);
    expect(bets('paroli', [Wn, Wn, Wn], 2)).toEqual([1, 3, 9]);
  });
});

describe('a losing run', () => {
  it('prices six straight losses on red with a $5 martingale', () => {
    const run = losingRun('martingale', RED, W, 500, 50000);
    expect(run.slice(0, 6).map((r) => r.bet)).toEqual([500, 1000, 2000, 4000, 8000, 16000]);
    expect(run[5].lostIfLoses).toBe(31500);
    expect(run[5].chance).toBeCloseTo((20 / 38) ** 6, 12);
    expect(run[5].chance).toBeCloseTo(0.02125, 4);
  });
  it('stops at the first bet over the maximum', () => {
    const run = losingRun('martingale', RED, W, 500, 50000);
    const last = run[run.length - 1];
    expect(last.bet).toBe(64000);
    expect(last.overMax).toBe(true);
    expect(run.filter((r) => r.overMax)).toHaveLength(1);
  });
  it('is far more likely on a dozen than on red', () => {
    const dozen = losingRun('martingale', DOZEN, W, 500, 50000);
    expect(dozen[5].chance).toBeCloseTo((26 / 38) ** 6, 12);
    expect(dozen[5].chance).toBeGreaterThan(4 * losingRun('martingale', RED, W, 500, 50000)[5].chance);
    expect(dozen.slice(0, 7).map((r) => r.bet / 500)).toEqual([1, 1, 2, 3, 4, 6, 9]);
  });
  it('costs a flat bettor one base bet a spin', () => {
    expect(losingRun('flat', RED, W, 500, 50000, 4).map((r) => r.lostIfLoses)).toEqual([500, 1000, 1500, 2000]);
  });
});

describe('one session', () => {
  const always = (pocketIndex: number) => () => (pocketIndex + 0.5) / 38;
  // Pocket order is 0, 00, 1, 2, 3…; 1 is red and 2 is black.
  it('wins a base bet every spin when red keeps coming, whatever the progression', () => {
    expect(playProgression('martingale', RED, W, { ...PLAN, spins: 10 }, always(2))).toMatchObject({ net: 5000, spins: 10, wagered: 5000, biggest: 500, broke: false });
    expect(playProgression('flat', RED, W, { ...PLAN, spins: 10 }, always(2)).net).toBe(5000);
  });
  it('abandons a martingale run it can no longer cover and restarts at the base bet', () => {
    const r = playProgression('martingale', RED, W, { ...PLAN, bankroll: 20000, spins: 7 }, always(3));
    // 5 + 10 + 20 + 40 + 80 = $155 lost; $160 is needed and $45 is left, so back to $5, then $10.
    expect(r).toMatchObject({ net: -17000, spins: 7, biggest: 8000, broke: true, ranOut: false });
  });
  it('abandons a run at the maximum bet', () => {
    const r = playProgression('martingale', RED, W, { ...PLAN, maxBet: 2000, spins: 4 }, always(3));
    expect(r).toMatchObject({ net: -4000, biggest: 2000, broke: true });
  });
  it('ends when the base bet cannot be covered', () => {
    const r = playProgression('flat', RED, W, { ...PLAN, bankroll: 1200, spins: 10 }, always(3));
    expect(r).toMatchObject({ net: -1000, spins: 2, ranOut: true, broke: false });
  });
  it('stops at a loss limit or a win goal', () => {
    expect(playProgression('flat', RED, W, { ...PLAN, lossLimit: 1500 }, always(3))).toMatchObject({ net: -1500, spins: 3, ranOut: false });
    expect(playProgression('flat', RED, W, { ...PLAN, winGoal: 2000 }, always(2))).toMatchObject({ net: 2000, spins: 4 });
  });
});

describe('comparing progressions over many sessions', () => {
  const all = compareProgressions(RED, W, PLAN);
  const by = (id: ProgressionId) => all.find((s) => s.id === id)!;
  it('gives the same figures every time', () => {
    expect(summarise('martingale', RED, W, PLAN)).toEqual(by('martingale'));
  });
  it('costs the house edge on the money bet, whatever the progression', () => {
    for (const s of all) {
      expect(s.cost).toBeCloseTo(s.wagered / 19, 6);
      // The simulated average result sits near minus the cost; the gap is chance.
      const spread = Math.max(s.p90 - s.p10, 1000);
      expect(Math.abs(s.mean + s.cost)).toBeLessThan(spread * 0.08);
    }
    expect(by('flat').wagered).toBeCloseTo(50000, 0);
    expect(by('flat').cost).toBeCloseTo(50000 / 19, 0);
  });
  it('shows the martingale trade: ahead more often, far worse when it fails, and more money bet', () => {
    expect(by('martingale').aheadChance).toBeGreaterThan(by('flat').aheadChance + 0.1);
    expect(by('martingale').worst).toBeLessThan(2 * by('flat').worst);
    expect(by('martingale').wagered).toBeGreaterThan(2 * by('flat').wagered);
    expect(by('martingale').cost).toBeGreaterThan(2 * by('flat').cost);
    expect(by('martingale').brokeChance).toBeGreaterThan(0.2);
    expect(by('flat').brokeChance).toBe(0);
  });
  it('keeps paroli bets small in a typical session and its losses near flat betting', () => {
    expect(by('paroli').typicalBiggest).toBeLessThanOrEqual(2000);
    expect(by('paroli').biggest).toBe(2000);
    expect(by('paroli').p10).toBeGreaterThan(by('martingale').p10);
  });
  it('makes the steeper systems reach the maximum sooner and bet more', () => {
    expect(losingRun('grand', RED, W, 500, 50000).length).toBeLessThan(losingRun('martingale', RED, W, 500, 50000).length);
    expect(losingRun('target', RED, W, 500, 50000, 12, 10).length).toBeLessThan(losingRun('target', RED, W, 500, 50000, 12, 2).length);
    expect(by('grand').wagered).toBeGreaterThan(by('martingale').wagered);
    const two = summarise('target', RED, W, { ...PLAN, targetUnits: 2 })!, ten = summarise('target', RED, W, { ...PLAN, targetUnits: 10 })!;
    expect(ten.wagered).toBeGreaterThan(two.wagered);
    expect(ten.brokeChance).toBeGreaterThan(two.brokeChance);
  });
  it('orders the results sensibly', () => {
    for (const s of all) {
      expect(s.worst).toBeLessThanOrEqual(s.p10);
      expect(s.p10).toBeLessThanOrEqual(s.median);
      expect(s.median).toBeLessThanOrEqual(s.p90);
      expect(s.p90).toBeLessThanOrEqual(s.best);
      expect(s.worst).toBeGreaterThanOrEqual(-PLAN.bankroll);
    }
  });
  it('counts sessions that reach a win goal, and stops them there', () => {
    const s = summarise('martingale', RED, W, { ...PLAN, winGoal: 10000 })!;
    expect(s.goalChance).toBeGreaterThan(0.3);
    expect(s.goalChance).toBeLessThan(0.9);
    expect(s.best).toBeLessThan(10000 + 50000);
    expect(s.spins).toBeLessThan(100);
  });
  it('has nothing to report for a plan that cannot make one bet', () => {
    expect(summarise('flat', RED, W, { ...PLAN, bankroll: 400 })).toBeNull();
    expect(summarise('flat', RED, W, { ...PLAN, maxBet: 100 })).toBeNull();
    expect(summarise('flat', RED, W, { ...PLAN, spins: 0 })).toBeNull();
  });
  it('draws red about 18 spins in 38', () => {
    const random = seeded(3);
    let reds = 0;
    for (let i = 0; i < 38000; i++) if (RED.pockets.includes(W.pockets[Math.floor(random() * 38)])) reds++;
    expect(reds / 38000).toBeCloseTo(18 / 38, 2);
  });
});

describe('two dozens or two columns bet together', () => {
  const PAIR = spot('dozen:1+dozen:2');
  it('is one bet that wins a base bet on 24 pockets and loses two on the rest', () => {
    expect(PAIR).toMatchObject({ label: '1st and 2nd dozens', pays: 1, parts: ['dozen:1', 'dozen:2'] });
    expect(PAIR.pockets).toHaveLength(24);
    expect(spotRisk(PAIR)).toBe(2);
    expect(spotRisk(RED)).toBe(1);
    expect(spot('column:1+column:3').label).toBe('Columns 1 and 3');
    expect(findSpot(wheel('single'), 'dozen:2+dozen:3')?.pockets).toHaveLength(24);
  });
  it('is only made from two different dozens or two different columns, named in order', () => {
    for (const id of ['dozen:2+dozen:1', 'dozen:1+dozen:1', 'dozen:1+column:1', 'red+black', 'dozen:1+dozen:2+dozen:3', 'dozen:1+nowhere']) {
      expect(findSpot(W, id)).toBeUndefined();
    }
  });
  it('wins 24 spins in 38 at the same house edge as any other bet', () => {
    const m = spotMath(PAIR, W);
    expect(toNumber(m.win)).toBeCloseTo(24 / 38, 12);
    // Per $1 on each box: win $1 on 24 pockets, lose $2 on 14, for $2 staked.
    expect(toNumber(m.edge)).toBeCloseTo((14 * 2 - 24) / (38 * 2), 12);
    expect(toNumber(m.edge)).toBeCloseTo(toNumber(spotMath(RED, W).edge), 12);
  });
  it('triples a martingale, because a win brings in half of what was staked', () => {
    const run = (id: ProgressionId, n: number) => {
      const out: number[] = [];
      let st = firstStage();
      for (let i = 0; i < n; i++) { const u = unitsAt(id, st, PAIR.pays, 5); out.push(u); st = nextStage(id, st, false, u, PAIR.pays, 2); }
      return out;
    };
    expect(run('martingale', 5)).toEqual([1, 3, 9, 27, 81]);
    expect(run('grand', 4)).toEqual([1, 4, 13, 40]);
    expect(run('target', 4)).toEqual([1, 7, 21, 63]);
  });
  it('lays out the losing run with the whole stake and the chance of 14 losing pockets each spin', () => {
    const rungs = losingRun('martingale', PAIR, W, 500, 50000);
    expect(rungs.map((r) => r.bet)).toEqual([1000, 3000, 9000, 27000, 81000, 243000]);
    expect(rungs[3].lostIfLoses).toBe(40000);
    expect(rungs[4].lostIfLoses).toBe(121000);
    expect(rungs[3].chance).toBeCloseTo((14 / 38) ** 4, 12);
    // $405 on each box is allowed at a $500 maximum; $1,215 is not.
    expect(rungs.map((r) => r.overMax)).toEqual([false, false, false, false, false, true]);
  });
  it('pays one base bet on a win and costs two on a loss', () => {
    const one: SessionPlan = { ...PLAN, spins: 1 };
    const landing = (pocket: string) => () => (W.pockets.indexOf(pocket) + 0.5) / W.pockets.length;
    expect(playProgression('flat', PAIR, W, one, landing('5'))).toMatchObject({ net: 500, wagered: 1000, biggest: 1000 });
    expect(playProgression('flat', PAIR, W, one, landing('30'))).toMatchObject({ net: -1000, wagered: 1000 });
    expect(playProgression('flat', PAIR, W, one, landing('0')).net).toBe(-1000);
  });
  it('leaves paroli out: a win is less than a whole base bet more to leave on each box', () => {
    expect(fits('paroli', PAIR)).toBe(false);
    expect(fits('paroli', RED)).toBe(true);
    expect(fits('paroli', DOZEN)).toBe(true);
    expect(fits('martingale', PAIR)).toBe(true);
    expect(compareProgressions(PAIR, W, PLAN, 200).map((s) => s.id)).toEqual(['flat', 'martingale', 'grand', 'target', 'fibonacci', 'dalembert']);
    expect(summarise('paroli', PAIR, W, PLAN, 200)).toBeNull();
  });
  it('costs the house edge on everything staked, and cannot start without money for both boxes', () => {
    for (const s of compareProgressions(PAIR, W, PLAN, 500)) expect(s.cost).toBeCloseTo(s.wagered / 19, 6);
    const flat = summarise('flat', PAIR, W, PLAN, 2000)!;
    // 100 spins at $10 a spin.
    expect(flat.wagered).toBe(100000);
    expect(Math.abs(flat.mean + flat.cost)).toBeLessThan(1500);
    expect(summarise('flat', PAIR, W, { ...PLAN, bankroll: 900 })).toBeNull();
  });
});
