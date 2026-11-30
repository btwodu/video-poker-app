// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  approxPercent, betsFunded, betsNeeded, bonusChance, bonusShot, cellStatus, denominationLabel,
  estimatedBalance, money, totalBet, type Model,
} from '../src/planner/math';
import { clampLossRate, defaultSettings, seedProfiles } from '../src/planner/profiles';
import { loadProfiles, loadSettings, saveProfiles, saveSettings } from '../src/planner/storage';

const model = (interval: number, over: Partial<Model> = {}): Model => ({ interval, lossRate: 0.4, volatility: 'medium', ...over });

describe('bet model (acceptance)', () => {
  it('total bet = denomination x base credits x multiplier, in cents', () => {
    expect(totalBet(1, 88, 1)).toBe(88);        // 1c x 88 x 1 = $0.88
    expect(totalBet(10, 100, 5)).toBe(5000);    // 10c x 100 x 5 = $50.00
    expect(totalBet(500, 100, 5)).toBe(250000); // $5 x 100 x 5 = $2,500.00
    expect(money(totalBet(500, 100, 5))).toBe('$2,500.00');
  });
  it('money is always integer cents', () => {
    for (const d of [1, 2, 5, 10, 100, 200, 500]) for (const b of [50, 75, 88, 100]) for (const m of [1, 2, 3, 4, 5]) {
      expect(Number.isInteger(totalBet(d, b, m))).toBe(true);
    }
  });
});

describe('chance of a bonus (acceptance)', () => {
  it('$150 at $1.00, n = 150, medium: about 88%', () => {
    const bets = betsFunded(15000, 100);
    expect(bets).toBe(150);
    expect(bonusChance(bets, model(150))).toBeCloseTo(0.8806, 3);
    expect(approxPercent(bonusChance(bets, model(150)))).toBe('≈ 88%');
  });
  it('target 87%, n = 200, medium: 193 bets, $169.84 at an $0.88 bet', () => {
    const bets = betsNeeded(0.87, model(200));
    expect(bets).toBe(193);
    expect(money(bets * totalBet(1, 88, 1))).toBe('$169.84');
  });
  it('bets needed and chance are consistent with each other', () => {
    for (const target of [0.65, 0.75, 0.87, 0.95]) for (const volatility of ['low', 'medium', 'high'] as const) {
      const m = model(200, { volatility });
      const bets = betsNeeded(target, m);
      expect(bonusChance(bets, m)).toBeGreaterThanOrEqual(target);
      expect(bonusChance(bets - 1, m)).toBeLessThan(target);
    }
  });
  it('more volatile games and higher loss rates lower the chance', () => {
    expect(bonusChance(150, model(150, { volatility: 'low' }))).toBeGreaterThan(bonusChance(150, model(150, { volatility: 'high' })));
    expect(bonusChance(150, model(150, { lossRate: 0.25 }))).toBeGreaterThan(bonusChance(150, model(150, { lossRate: 0.55 })));
  });
  it('degenerate inputs give 0, not NaN', () => {
    expect(bonusChance(0, model(200))).toBe(0);
    expect(betsFunded(10000, 0)).toBe(0);
    expect(betsNeeded(0, model(200))).toBe(0);
  });
});

describe('bonus shots (acceptance)', () => {
  it('$200 at $1.00, 45x, n = 150, medium: $45.00 a shot, 4 shots, about 47% each', () => {
    const shot = bonusShot(20000, 100, 45, model(150));
    expect(money(shot.cost)).toBe('$45.00');
    expect(shot.shots).toBe(4);
    expect(shot.bets).toBe(45);
    expect(approxPercent(shot.chance)).toBe('≈ 47%');
  });
  it('a fractional average pay still gives a whole-cent shot cost', () => {
    const shot = bonusShot(20000, 88, 43.7, model(200));
    expect(Number.isInteger(shot.cost)).toBe(true);
    expect(shot.bets).toBe(43);
  });
});

describe('grid colouring and estimates', () => {
  it('grey under 20 bets, green at target, amber within 10 points', () => {
    expect(cellStatus(19, 0.99, 0.87)).toBe('thin');
    expect(cellStatus(193, 0.871, 0.87)).toBe('meets');
    expect(cellStatus(150, 0.78, 0.87)).toBe('near');
    expect(cellStatus(100, 0.6, 0.87)).toBe('below');
  });
  it('estimated balance drifts down by d x bet per spin and never below zero', () => {
    expect(estimatedBalance(15000, 100, 50, 0.4)).toBe(13000);
    expect(estimatedBalance(15000, 100, 0, 0.4)).toBe(15000);
    expect(estimatedBalance(1000, 100, 500, 0.4)).toBe(0);
  });
  it('labels', () => {
    expect([1, 10, 100, 500].map(denominationLabel)).toEqual(['1¢', '10¢', '$1', '$5']);
    expect(money(-2550)).toBe('−$25.50');
  });
});

describe('profiles and settings', () => {
  beforeEach(() => localStorage.clear());

  it('seeds the example profile and one generic profile per base credit set', () => {
    const [example, ...generic] = seedProfiles();
    expect(example).toMatchObject({ denominations: [1, 2, 5, 10], baseCredits: 100, multipliers: [1, 2, 3, 4, 5], bonusInterval: 200, volatility: 'medium', avgBonusPay: 45 });
    const bets = example.denominations.flatMap((d) => example.multipliers.map((m) => totalBet(d, example.baseCredits, m)));
    expect([Math.min(...bets), Math.max(...bets)]).toEqual([100, 5000]); // $1.00 to $50.00
    expect(generic.map((p) => p.baseCredits)).toEqual([50, 75, 88, 100]);
  });
  it('default denominations and loss rate', () => {
    expect(defaultSettings()).toEqual({ denominations: [1, 2, 5, 10, 100, 200, 500], lossRate: 0.4 });
    expect([0.1, 0.4, 0.9].map(clampLossRate)).toEqual([0.25, 0.4, 0.55]);
  });
  it('profiles and settings survive a reload', () => {
    expect(loadProfiles()).toHaveLength(5);
    const edited = [{ ...seedProfiles()[0], name: 'My game', bonusInterval: 150 }];
    saveProfiles(edited);
    saveSettings({ denominations: [1, 2, 5, 10, 25, 50, 100, 200, 500], lossRate: 0.45 });
    expect(loadProfiles()).toEqual(edited);
    expect(loadSettings()).toEqual({ denominations: [1, 2, 5, 10, 25, 50, 100, 200, 500], lossRate: 0.45 });
  });
});
