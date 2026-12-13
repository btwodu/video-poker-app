import { describe, expect, it } from 'vitest';
import { defaultRules, oddsPreset, type TableRules } from '../src/craps/bets';
import { bankrollNeed, playSession, seeded, simulate } from '../src/craps/simulate';
import { findStrategy, STRATEGIES } from '../src/craps/strategies';
import { defaultSettings, oddsTakenChoices, oddsTakenLabel, playRulesFrom, rulesFrom, takesFullOdds } from '../src/craps/storage';
import { bet, emptyTable, oddsAmount, onTable, payout, placeSixEightUnit, rollTable, settle, type Table } from '../src/craps/table';

const rules = (over: Partial<TableRules> = {}): TableRules => ({ ...defaultRules(), ...over });
const R = rules();
const table = (point: Table['point'], ...bets: Table['bets']): Table => ({ point, bets });
const strategy = (id: string) => { const s = findStrategy(id); if (!s) throw new Error(id); return s; };

describe('the table: line bets', () => {
  it('pays the pass line on a come-out 7 or 11 and takes it on 2, 3 or 12', () => {
    for (const [a, b] of [[3, 4], [5, 6]]) expect(settle(table(null, bet('pass', 1000)), a, b, R)).toBe(2000);
    for (const [a, b] of [[1, 1], [1, 2], [6, 6]]) expect(settle(table(null, bet('pass', 1000)), a, b, R)).toBe(0);
  });
  it('sets the point and leaves the pass line up', () => {
    const t = table(null, bet('pass', 1000));
    expect(settle(t, 2, 2, R)).toBe(0);
    expect(t.point).toBe(4);
    expect(t.bets).toHaveLength(1);
  });
  it('pays the point even money and the odds at true odds', () => {
    expect(settle(table(4, bet('pass', 1000, null, 3000)), 1, 3, R)).toBe(1000 + 1000 + 3000 + 6000);
    expect(settle(table(5, bet('pass', 1000, null, 4000)), 2, 3, R)).toBe(1000 + 1000 + 4000 + 6000);
    expect(settle(table(6, bet('pass', 1000, null, 5000)), 3, 3, R)).toBe(1000 + 1000 + 5000 + 6000);
  });
  it('takes the line and the odds on a seven-out and clears the point', () => {
    const t = table(8, bet('pass', 1000, null, 5000));
    expect(settle(t, 3, 4, R)).toBe(0);
    expect(t.point).toBeNull();
    expect(t.bets).toHaveLength(0);
  });
  it("pays don't pass on 2 and 3, bars the 12 and loses to 7 and 11", () => {
    expect(settle(table(null, bet('dontPass', 1000)), 1, 1, R)).toBe(2000);
    expect(settle(table(null, bet('dontPass', 1000)), 1, 2, R)).toBe(2000);
    const barred = table(null, bet('dontPass', 1000));
    expect(settle(barred, 6, 6, R)).toBe(0);
    expect(barred.bets).toHaveLength(1);
    expect(settle(table(null, bet('dontPass', 1000)), 5, 6, R)).toBe(0);
  });
  it("pays don't pass and laid odds on a seven-out", () => {
    // $60 laid against the 4 wins $30.
    expect(settle(table(4, bet('dontPass', 1000, null, 6000)), 3, 4, R)).toBe(1000 + 1000 + 6000 + 3000);
    expect(settle(table(4, bet('dontPass', 1000, null, 6000)), 2, 2, R)).toBe(0);
  });
});

describe('the table: come bets', () => {
  it('moves a come bet to its number', () => {
    const { table: next, resolutions } = rollTable(table(6, bet('come', 1000)), 4, 5, R);
    expect(next.bets[0].number).toBe(9);
    expect(resolutions[0].outcome).toBe('travel');
  });
  it('wins on 7 or 11 in the come box even as the line loses', () => {
    const t = table(6, bet('pass', 1000), bet('come', 1000));
    expect(settle(t, 3, 4, R)).toBe(2000);
    expect(t.bets).toHaveLength(0);
  });
  it('pays a come bet with odds when its number repeats', () => {
    expect(settle(table(6, bet('come', 1000, 9, 4000)), 4, 5, R)).toBe(1000 + 1000 + 4000 + 6000);
  });
  it('keeps come odds off on the come-out roll', () => {
    // Come-out 7: the flat bet loses, the odds come back.
    expect(settle(table(null, bet('come', 1000, 9, 4000)), 3, 4, R)).toBe(4000);
    // Come-out 9: the flat bet wins, the odds come back unpaid.
    expect(settle(table(null, bet('come', 1000, 9, 4000)), 4, 5, R)).toBe(1000 + 1000 + 4000);
  });
  it("returns a don't come bet on the barred 12", () => {
    expect(settle(table(6, bet('dontCome', 1000)), 6, 6, R)).toBe(1000);
  });
});

describe('the table: place, buy, field and propositions', () => {
  it('pays place bets and leaves them up', () => {
    const t = table(4, bet('place', 1200, 6), bet('place', 1000, 5), bet('place', 1000, 10));
    expect(settle(t, 3, 3, R)).toBe(1400);
    expect(settle(t, 2, 3, R)).toBe(1400);
    expect(settle(t, 4, 6, R)).toBe(1800);
    expect(t.bets).toHaveLength(3);
    expect(settle(t, 3, 4, R)).toBe(0);
    expect(t.bets).toHaveLength(0);
  });
  it('leaves place bets off on the come-out roll', () => {
    const t = table(null, bet('place', 1200, 6));
    expect(settle(t, 3, 4, R)).toBe(0);
    expect(t.bets).toHaveLength(1);
  });
  it('rounds payouts down to whole dollars', () => {
    expect(payout(500, 7, 6)).toBe(500);
    expect(payout(1000, 7, 6)).toBe(1100);
  });
  it('pays a buy bet at true odds, less commission when charged on the win', () => {
    expect(settle(table(6, bet('buy', 2000, 4)), 2, 2, R)).toBe(4000);
    expect(settle(table(6, bet('buy', 2000, 4)), 2, 2, rules({ buyCommission: 'onWin' }))).toBe(3900);
  });
  it('pays the field', () => {
    expect(settle(table(null, bet('field', 1000)), 1, 1, R)).toBe(3000);
    expect(settle(table(null, bet('field', 1000)), 6, 6, R)).toBe(3000);
    expect(settle(table(null, bet('field', 1000)), 6, 6, rules({ field12: 3 }))).toBe(4000);
    expect(settle(table(null, bet('field', 1000)), 4, 5, R)).toBe(2000);
    expect(settle(table(null, bet('field', 1000)), 3, 4, R)).toBe(0);
  });
  it('pays hardways only the hard way', () => {
    expect(settle(table(4, bet('hard', 500, 6)), 3, 3, R)).toBe(4500);
    expect(settle(table(4, bet('hard', 500, 6)), 2, 4, R)).toBe(0);
    expect(settle(table(4, bet('hard', 500, 6)), 3, 4, R)).toBe(0);
  });
  it('pays one-roll propositions', () => {
    expect(settle(table(null, bet('anySeven', 500)), 3, 4, R)).toBe(2500);
    expect(settle(table(null, bet('anyCraps', 500)), 1, 2, R)).toBe(4000);
    expect(settle(table(null, bet('yo', 500)), 5, 6, R)).toBe(8000);
    expect(settle(table(null, bet('aces', 500)), 1, 1, R)).toBe(15500);
    expect(settle(table(null, bet('horn', 400)), 5, 6, R)).toBe(1600);
    expect(settle(table(null, bet('horn', 400)), 3, 4, R)).toBe(0);
  });
});

describe('bet sizes', () => {
  it('takes odds that pay exactly', () => {
    expect(oddsAmount('take', 1000, 4, R)).toBe(3000);
    expect(oddsAmount('take', 1000, 5, R)).toBe(4000);
    expect(oddsAmount('take', 1000, 6, R)).toBe(5000);
    expect(oddsAmount('take', 500, 5, rules({ oddsMultiples: oddsPreset('1x') }))).toBe(600);
    expect(oddsAmount('take', 500, 6, rules({ oddsMultiples: oddsPreset('none') }))).toBe(0);
  });
  it('lays enough to win the multiple', () => {
    expect(oddsAmount('lay', 1000, 4, R)).toBe(6000);
    expect(oddsAmount('lay', 1000, 5, R)).toBe(6000);
    expect(oddsAmount('lay', 1000, 6, R)).toBe(6000);
  });
  it('places the 6 and 8 in $6 units', () => {
    expect(placeSixEightUnit(500)).toBe(600);
    expect(placeSixEightUnit(1000)).toBe(1200);
    expect(placeSixEightUnit(2500)).toBe(3000);
  });
});

describe('strategies', () => {
  it('put the expected bets on the table', () => {
    const t = emptyTable();
    const s = strategy('pass-come-1');
    expect(s.act(t, 100000, R)).toBe(1000);
    settle(t, 2, 2, R);
    expect(s.act(t, 100000, R)).toBe(3000 + 1000); // odds on the 4, and a come bet
    settle(t, 4, 5, R);
    expect(s.act(t, 100000, R)).toBe(4000); // odds on the come 9; one come bet is the limit
    expect(onTable(t)).toBe(1000 + 3000 + 1000 + 4000);
    expect(s.act(t, 100000, R)).toBe(0);
  });
  it('place 6 and 8 waits for a point', () => {
    const t = emptyTable();
    const s = strategy('place-6-8');
    expect(s.act(t, 100000, R)).toBe(0);
    settle(t, 2, 3, R);
    expect(s.act(t, 100000, R)).toBe(2400);
  });
  it('never spend more than is available, and stop when the next bet cannot be made', () => {
    for (const s of STRATEGIES) {
      const random = seeded(7);
      const r = playSession(s, R, { bankroll: 3000, rolls: 2000, winGoal: 0 }, random);
      expect(r.net).toBeGreaterThanOrEqual(-3000);
      expect(r.needed).toBeLessThanOrEqual(3000);
    }
    expect(strategy('pass').act(emptyTable(), 500, R)).toBe(-1);
  });
});

describe('session simulation', () => {
  it('repeats exactly for the same seed', () => {
    const plan = { bankroll: 30000, rolls: 200, winGoal: 0 };
    expect(simulate(strategy('pass-odds'), R, plan, 300, 5)).toEqual(simulate(strategy('pass-odds'), R, plan, 300, 5));
  });
  it('loses the house edge on the pass line: 7/495 of the money bet', () => {
    const s = simulate(strategy('pass'), R, { bankroll: 10_000_000, rolls: 200, winGoal: 0 }, 20000);
    const expected = (-7 / 495) * (s.wageredPer100Rolls * s.rolls) / 100;
    expect(s.bustChance).toBe(0);
    // One session swings about $77; the mean of 20,000 is good to about $0.55.
    expect(Math.abs(s.mean - expected)).toBeLessThan(250);
    expect(s.mean).toBeLessThan(0);
    // The exact cost: $10 x 7/495 per decision, one decision every 557/165 rolls.
    expect(Math.abs(s.cost - 200 * 1000 * (7 / 495) / (557 / 165))).toBeLessThan(15);
    expect(Math.abs(s.mean + s.cost)).toBeLessThan(250);
  });
  it('tracks the exact cost of every strategy alongside the results', () => {
    for (const st of STRATEGIES) {
      const s = simulate(st, R, { bankroll: 10_000_000, rolls: 200, winGoal: 0 }, 20000);
      expect(s.cost).toBeGreaterThan(0);
      // Within about four standard errors of the simulated average.
      expect(Math.abs(s.mean + s.cost)).toBeLessThan(4 * (s.p90 - s.p10) / 2.56 / Math.sqrt(20000) + 50);
    }
    const pass = simulate(strategy('pass'), R, { bankroll: 10_000_000, rolls: 200, winGoal: 0 }, 2000);
    const odds = simulate(strategy('pass-odds'), R, { bankroll: 10_000_000, rolls: 200, winGoal: 0 }, 2000);
    expect(Math.abs(pass.cost - odds.cost)).toBeLessThan(15);
  });
  it('odds add swing but not cost', () => {
    const plan = { bankroll: 10_000_000, rolls: 200, winGoal: 0 };
    const flat = simulate(strategy('pass'), R, plan, 20000);
    const odds = simulate(strategy('pass-odds'), R, plan, 20000);
    expect(odds.p90 - odds.p10).toBeGreaterThan(3 * (flat.p90 - flat.p10));
    // The odds session swings about $390, so 20,000 sessions pin the mean to about $2.80.
    expect(Math.abs(odds.mean - flat.mean)).toBeLessThan(1200);
    expect(odds.atRisk).toBeGreaterThan(flat.atRisk);
  });
  it('a small bankroll busts more often, and a win goal ends some sessions early', () => {
    const small = simulate(strategy('pass-odds'), R, { bankroll: 10000, rolls: 240, winGoal: 0 }, 3000);
    const large = simulate(strategy('pass-odds'), R, { bankroll: 100000, rolls: 240, winGoal: 0 }, 3000);
    expect(small.bustChance).toBeGreaterThan(large.bustChance);
    expect(small.bustChance).toBeGreaterThan(0.2);
    const goal = simulate(strategy('pass-odds'), R, { bankroll: 100000, rolls: 240, winGoal: 10000 }, 3000);
    expect(goal.goalChance).toBeGreaterThan(0.3);
    expect(goal.rolls).toBeLessThan(large.rolls);
  });
  it('sizes a bankroll that lasts', () => {
    const need = bankrollNeed(strategy('pass-odds'), R, 240, 3000);
    expect(need.lasts95).toBeGreaterThan(need.lasts90);
    expect(need.lasts90).toBeGreaterThan(need.lasts50);
    // Bringing the 90% figure should bust in roughly 10% of sessions.
    const check = simulate(strategy('pass-odds'), R, { bankroll: need.lasts90, rolls: 240, winGoal: 0 }, 3000, 99);
    expect(check.bustChance).toBeGreaterThan(0.04);
    expect(check.bustChance).toBeLessThan(0.2);
  });
});

describe('odds the player chooses to take', () => {
  it('offers every smaller preset, then full', () => {
    expect(oddsTakenChoices('345')).toEqual(['none', '1x', '2x', 'full']);
    expect(oddsTakenChoices('5x')).toEqual(['none', '1x', '2x', '345', 'full']);
    expect(oddsTakenChoices('none')).toEqual(['full']);
  });
  it('limits the odds played, never above the table', () => {
    const s = defaultSettings();
    expect(playRulesFrom(s)).toEqual(rulesFrom(s));
    expect(takesFullOdds(s)).toBe(true);
    expect(oddsTakenLabel(s)).toBe('Full (3-4-5×)');
    const less = { ...s, oddsTakenId: '1x' };
    expect(playRulesFrom(less).oddsMultiples).toEqual(oddsPreset('1x'));
    expect(oddsTakenLabel(less)).toBe('1×');
    // A choice the table does not allow falls back to the table's odds.
    const stale = { ...s, oddsId: '1x', oddsTakenId: '2x' };
    expect(playRulesFrom(stale).oddsMultiples).toEqual(oddsPreset('1x'));
    expect(takesFullOdds(stale)).toBe(true);
  });
  it('less odds: same cost, smaller chance of running out', () => {
    const s = defaultSettings();
    const plan = { bankroll: 30000, rolls: 200, winGoal: 0 };
    const full = simulate(strategy('pass-odds'), playRulesFrom(s), plan, 3000);
    const one = simulate(strategy('pass-odds'), playRulesFrom({ ...s, oddsTakenId: '1x' }), plan, 3000);
    expect(one.bustChance).toBeLessThan(full.bustChance / 2);
    expect(Math.abs(one.costPer100Rolls - full.costPer100Rolls)).toBeLessThan(15);
  });
});
