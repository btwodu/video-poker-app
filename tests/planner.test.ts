// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  approxPercent, betsFunded, betsNeeded, bonusChance, bonusShot, cellStatus, denominationLabel,
  estimatedBalance, money, moneyShort, totalBet, type Model,
} from '../src/planner/math';
import { clampLossRate, defaultSettings, makeProfile, PLANNER, seedProfiles, validateProfile } from '../src/planner/profiles';
import { buildGrid, findCell, lockPlan, preselect, type PlanDraft } from '../src/planner/plan';
import { startSession } from '../src/planner/session';
import { loadActive, loadDraft, loadProfiles, loadSettings, saveActive, saveDraft, saveProfiles, saveSettings } from '../src/planner/storage';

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
    expect([4500, 4550, 135000].map(moneyShort)).toEqual(['$45', '$45.50', '$1,350']);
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

describe('plan grid', () => {
  const example = seedProfiles()[0];
  const settings = defaultSettings();
  const last = { goal: 'last' as const, bankroll: 20000, target: 0.87 };
  const cell = (grid: ReturnType<typeof buildGrid>, d: number, m: number) => grid.flat().find((c) => c.denomination === d && c.multiplier === m)!;

  it('has denominations as rows and credit levels as columns', () => {
    const grid = buildGrid(example, settings, last);
    expect(grid.map((row) => row[0].denomination)).toEqual([1, 2, 5, 10]);
    expect(grid[0].map((c) => c.credits)).toEqual([100, 200, 300, 400, 500]);
  });
  it('each cell shows total bet, bets funded and the chance of a bonus', () => {
    const c = cell(buildGrid(example, settings, last), 1, 1); // 1c x 100 = $1.00, $200 bankroll, n = 200
    expect(c).toMatchObject({ bet: 100, bets: 200, status: 'meets' });
    expect(approxPercent(c.chance)).toBe('≈ 88%');
  });
  it('colours: green at target, amber within 10 points, grey under 20 bets', () => {
    const grid = buildGrid(example, settings, { ...last, bankroll: 30000 });
    expect(cell(grid, 1, 1).status).toBe('meets');  // $1.00: 300 bets
    expect(cell(grid, 1, 2).status).toBe('near');   // $2.00: 150 bets, about 80%
    expect(cell(grid, 1, 3).status).toBe('below');  // $3.00: 100 bets, about 65%
    expect(cell(grid, 10, 5).status).toBe('thin');  // $50.00: 6 bets
  });
  it('preselects the largest bet that meets the target, taking the higher denomination on a tie', () => {
    const grid = buildGrid(example, settings, { ...last, bankroll: 40000 }); // $2.00 funds 200 bets
    const pick = preselect(grid, 'last')!;
    expect(pick.bet).toBe(200);
    expect(pick.denomination).toBe(2); // 2c x 100, not 1c x 200
    expect(preselect(buildGrid(example, settings, { ...last, bankroll: 2000 }), 'last')).toBeNull();
  });
  it('tags cells that share a total bet', () => {
    const grid = buildGrid(example, settings, last);
    expect(cell(grid, 1, 2).sameBet).toBe(true);   // 1c x 200 = $2.00
    expect(cell(grid, 2, 1).sameBet).toBe(true);   // 2c x 100 = $2.00
    expect(cell(grid, 1, 1).sameBet).toBe(false);  // $1.00 appears once
    expect(cell(grid, 10, 5).sameBet).toBe(false); // $50.00 appears once
  });
  it('bonus shots: cost per shot, whole shots and chance per shot; nothing preselected', () => {
    const grid = buildGrid({ ...example, bonusInterval: 150 }, settings, { goal: 'shots', bankroll: 20000, target: 0.87 });
    const c = cell(grid, 1, 1);
    expect(c.shot).toMatchObject({ cost: 4500, shots: 4 });
    expect(approxPercent(c.shot.chance)).toBe('≈ 47%');
    expect(cell(grid, 10, 1).status).toBe('thin'); // $10.00 bet: a $450 shot is more than the bankroll
    expect(preselect(grid, 'shots')).toBeNull();
  });
});

describe('plan draft and locked plan', () => {
  beforeEach(() => localStorage.clear());
  const settings = defaultSettings();

  it('the draft survives a reload', () => {
    const draft: PlanDraft = { goal: 'shots', bankroll: 30000, profileId: 'generic-88', target: 0.75, selected: { denomination: 2, multiplier: 3 }, pocketPercent: 25, useObserved: false };
    saveDraft(draft);
    expect(loadDraft()).toEqual(draft);
  });
  it('starting a session locks a snapshot of the plan', () => {
    const profile = seedProfiles()[3]; // generic 88 credits
    const draft: PlanDraft = { goal: 'last', bankroll: 20000, profileId: profile.id, target: 0.87, selected: { denomination: 1, multiplier: 1 }, pocketPercent: 20, useObserved: false };
    const grid = buildGrid(profile, settings, draft);
    const plan = lockPlan(draft, profile, settings, findCell(grid, draft.selected)!);
    expect(plan).toMatchObject({ bet: 88, credits: 88, denomination: 1, betsForTarget: 193, pocketPercent: 20, bankroll: 20000 });
    saveActive(startSession(plan, new Date('2026-11-30T00:00:00.000Z'), 8));
    profile.bonusInterval = 999; // later edits to the profile do not reach a running session
    expect(loadActive()!.plan.model.interval).toBe(200);
    saveActive(null);
    expect(loadActive()).toBeNull();
  });
});

describe('editing profiles and settings', () => {
  const sound = seedProfiles()[0];

  it('a sound profile passes; each missing piece is named', () => {
    expect(validateProfile(sound)).toBeNull();
    expect(validateProfile({ ...sound, name: '  ' })).toMatch(/name/);
    expect(validateProfile({ ...sound, denominations: [] })).toMatch(/denomination/);
    expect(validateProfile({ ...sound, multipliers: [] })).toMatch(/multiplier/);
    expect(validateProfile({ ...sound, baseCredits: 0 })).toMatch(/Base credits/);
    expect(validateProfile({ ...sound, bonusInterval: 0 })).toMatch(/interval/);
    expect(validateProfile({ ...sound, avgBonusPay: 0 })).toMatch(/average bonus pay/);
  });
  it('a new profile starts from the defaults', () => {
    const fresh = makeProfile({ id: 'custom-1', name: 'New game', baseCredits: 88 });
    expect(fresh).toMatchObject({ bonusInterval: 200, volatility: 'medium', avgBonusPay: 45, multipliers: [1, 2, 3, 4, 5], notes: '' });
    expect(validateProfile(fresh)).toBeNull();
  });
  it('25c and 50c can be added to the denomination list', () => {
    expect(PLANNER.denominationChoices).toEqual(expect.arrayContaining([25, 50]));
    expect(defaultSettings().denominations).not.toContain(25);
    const grid = buildGrid({ ...sound, denominations: [1, 25] }, defaultSettings(), { goal: 'last', bankroll: 200000, target: 0.87 });
    expect(grid[1][0]).toMatchObject({ denomination: 25, bet: 2500, bets: 80 }); // 25c x 100 = $25.00
  });
  it('the loss rate changes the chance, within its allowed range', () => {
    const at = (lossRate: number) => buildGrid(sound, { denominations: [], lossRate }, { goal: 'last', bankroll: 20000, target: 0.87 })[0][0].chance;
    expect(Math.round(at(0.4) * 100)).toBe(88);
    expect(Math.round(at(0.5) * 100)).toBe(82);
    expect(at(0.25)).toBeGreaterThan(at(0.55));
  });
});
