import { describe, expect, it } from 'vitest';
import { defaultRules, oddsPreset, type TableRules } from '../src/craps/bets';
import {
  addMenuBet, addOdds, AREA_HELP, menuCost, areaFacts, areaOf, betCost, canTakeDown, takeDown, takeDownOdds, betName, gradeRoll, MENU, menuAmount, menuBlocked, oddsAvailable, planSteps, planTable, resolutionText, rollCost,
  advanceSystem, placeSystemBet, systemBase, systemStrategy, type TableSystem,
} from '../src/craps/coach';
import { firstStage, type ProgressionId } from '../src/roulette/progressions';
import { findStrategy, STRATEGIES } from '../src/craps/strategies';
import { bet, emptyTable, onTable, rollTable, type Table } from '../src/craps/table';

const R: TableRules = defaultRules();
const item = (id: string) => { const m = MENU.find((x) => x.id === id); if (!m) throw new Error(id); return m; };
const strategy = (id: string) => { const s = findStrategy(id); if (!s) throw new Error(id); return s; };
const table = (point: Table['point'], ...bets: Table['bets']): Table => ({ point, bets });

describe('the bet menu', () => {
  it('sizes bets to the table', () => {
    expect(menuAmount(item('pass'), R)).toBe(1000);
    expect(menuAmount(item('place6'), R)).toBe(1200);
    expect(menuAmount(item('place5'), R)).toBe(1000);
  });
  it('allows line bets only on the come-out and come bets only with a point', () => {
    expect(menuBlocked(emptyTable(), item('pass'), R, 10000)).toBeNull();
    expect(menuBlocked(emptyTable(), item('come'), R, 10000)).toMatch(/point is set/);
    expect(menuBlocked(table(6), item('pass'), R, 10000)).toMatch(/come-out/);
    expect(menuBlocked(table(6), item('come'), R, 10000)).toBeNull();
    expect(menuBlocked(table(6, bet('place', 1200, 6)), item('place6'), R, 10000)).toMatch(/Already/);
    expect(menuBlocked(emptyTable(), item('pass'), R, 500)).toMatch(/Not enough/);
  });
  it('adds bets and odds without changing the table passed in', () => {
    const start = emptyTable();
    const one = addMenuBet(start, item('pass'), R, 10000);
    expect(one.spent).toBe(1000);
    expect(start.bets).toHaveLength(0);
    const pointOn = rollTable(one.table, 2, 2, R).table;
    expect(oddsAvailable(pointOn, pointOn.bets[0], R)).toBe(3000);
    const two = addOdds(pointOn, 0, R, 9000);
    expect(two.spent).toBe(3000);
    expect(onTable(two.table)).toBe(4000);
    expect(oddsAvailable(two.table, two.table.bets[0], R)).toBe(0);
    expect(addOdds(pointOn, 0, R, 2000).spent).toBe(0);
    expect(oddsAvailable(table(null, bet('pass', 1000)), bet('pass', 1000), R)).toBe(0);
    expect(oddsAvailable(table(4, bet('dontPass', 1000)), bet('dontPass', 1000), R)).toBe(6000);
    expect(oddsAvailable(table(4, bet('pass', 1000)), bet('pass', 1000), { ...R, oddsMultiples: oddsPreset('none') })).toBe(0);
  });
});

describe('the plan', () => {
  it('says what to add, and nothing once it is on the table', () => {
    const s = strategy('pass-odds');
    const start = emptyTable();
    expect(planSteps(start, planTable(start, s, R, 30000))).toEqual(['Pass line, $10']);
    const pointOn = table(5, bet('pass', 1000));
    expect(planSteps(pointOn, planTable(pointOn, s, R, 30000))).toEqual(['$40 odds on the pass line']);
    const done = table(5, bet('pass', 1000, null, 4000));
    expect(planSteps(done, planTable(done, s, R, 30000))).toEqual([]);
  });
  it('every strategy is on plan when its own bets are made', () => {
    for (const s of STRATEGIES) {
      let t = emptyTable();
      const dice = [[2, 2], [4, 5], [3, 3], [1, 2], [3, 4], [5, 6], [2, 3], [2, 3], [6, 6], [4, 4], [3, 4]];
      for (const [a, b] of dice) {
        const mine = planTable(t, s, R, 100000);
        const grade = gradeRoll(t, mine, s, R, 100000);
        expect(grade.onPlan).toBe(true);
        expect(grade.myCost).toBeCloseTo(grade.planCost, 9);
        t = rollTable(mine, a, b, R).table;
      }
    }
  });
});

describe('grading a roll', () => {
  it('prices an extra bet and flags it', () => {
    const before = emptyTable();
    const mine = table(null, bet('pass', 1000), bet('field', 1000));
    const grade = gradeRoll(before, mine, strategy('pass'), R, 30000);
    expect(grade.onPlan).toBe(false);
    expect(grade.extra).toEqual(['Field, $10: costs $0.56 on average']);
    expect(grade.missed).toEqual([]);
    expect(grade.planCost).toBeCloseTo(1000 * 7 / 495, 9);
    expect(grade.myCost).toBeCloseTo(1000 * 7 / 495 + 1000 / 18, 9);
  });
  it('flags a missed bet and missed odds', () => {
    expect(gradeRoll(emptyTable(), emptyTable(), strategy('pass'), R, 30000).missed).toEqual(['Pass line, $10']);
    const pointOn = table(6, bet('pass', 1000));
    const grade = gradeRoll(pointOn, pointOn, strategy('pass-odds'), R, 30000);
    expect(grade.missed).toEqual(['$50 odds on the pass line']);
    // Odds cost nothing, so skipping them does not change the average cost.
    expect(grade.myCost).toBe(grade.planCost);
  });
  it('notes odds beyond the plan as extra risk, not extra cost', () => {
    const before = table(6, bet('pass', 1000));
    const mine = table(6, bet('pass', 1000, null, 5000));
    const grade = gradeRoll(before, mine, strategy('pass'), R, 30000);
    expect(grade.onPlan).toBe(false);
    expect(grade.extra[0]).toMatch(/\$50 odds on the pass line: no cost/);
    expect(grade.myCost).toBe(grade.planCost);
  });
  it('charges standing bets for each roll they work, and nothing on the come-out', () => {
    const six = bet('place', 1200, 6);
    expect(betCost(six, R)).toEqual({ cents: 1200 / 216, perRoll: true });
    expect(rollCost(table(4), table(4, six), R)).toBeCloseTo(1200 / 216, 9);
    expect(rollCost(table(4, six), table(4, six), R)).toBeCloseTo(1200 / 216, 9);
    expect(rollCost(table(null, six), table(null, six), R)).toBe(0);
    // A line bet already on the table is not charged again.
    expect(rollCost(table(4, bet('pass', 1000)), table(4, bet('pass', 1000)), R)).toBe(0);
  });
});

describe('wording', () => {
  it('names bets and results', () => {
    expect(betName(bet('come', 1000, 9))).toBe('Come bet on the 9');
    const win = rollTable(table(6, bet('place', 1200, 6)), 3, 3, R).resolutions[0];
    expect(resolutionText(win)).toBe('Place 6 wins $14');
    const travel = rollTable(table(6, bet('come', 1000)), 4, 5, R).resolutions[0];
    expect(resolutionText(travel)).toBe('Come bet moves to the 9');
    const lose = rollTable(table(null, bet('come', 1000, 9, 4000)), 3, 4, R).resolutions[0];
    expect(resolutionText(lose)).toBe('Come bet on the 9 loses $10, $40 odds returned');
  });
});

describe('the layout', () => {
  it('puts each bet in its area, and travelled come bets in their number box', () => {
    expect(areaOf(bet('pass', 1000))).toBe('pass');
    expect(areaOf(bet('come', 1000))).toBe('come');
    expect(areaOf(bet('come', 1000, 9))).toBe('place9');
    expect(areaOf(bet('dontCome', 1000, 4))).toBe('place4');
    expect(areaOf(bet('place', 1200, 6))).toBe('place6');
    expect(areaOf(bet('hard', 1000, 8))).toBe('hard8');
  });
  it('describes every area and gives its price', () => {
    for (const m of MENU) {
      expect(AREA_HELP[m.id].length).toBeGreaterThan(20);
      expect(areaFacts(m, R).edge).toBeGreaterThan(0);
    }
    expect(areaFacts(item('place6'), R)).toEqual({ pays: '7 to 6', edge: 1 / 66 });
  });
  it('locks pass and come bets once they have a number, and lets the rest come down', () => {
    expect(canTakeDown(table(null), bet('pass', 1000))).toBe(true);
    expect(canTakeDown(table(6), bet('pass', 1000))).toBe(false);
    expect(canTakeDown(table(6), bet('come', 1000))).toBe(true);
    expect(canTakeDown(table(6), bet('come', 1000, 9))).toBe(false);
    expect(canTakeDown(table(6), bet('place', 1200, 8))).toBe(true);
    expect(canTakeDown(table(6), bet('dontPass', 1000))).toBe(true);
  });
  it('hands the money back', () => {
    const t = table(6, bet('pass', 1000, null, 5000), bet('place', 1200, 8));
    expect(takeDown(t, 0)).toEqual({ table: t, returned: 0 });
    const odds = takeDownOdds(t, 0);
    expect(odds.returned).toBe(5000);
    expect(odds.table.bets[0].odds).toBe(0);
    const place = takeDown(t, 1);
    expect(place.returned).toBe(1200);
    expect(place.table.bets).toHaveLength(1);
    expect(t.bets).toHaveLength(2);
    expect(t.bets[0].odds).toBe(5000);
  });
});

describe('the fuller layout', () => {
  it('offers every bet the bets screen lists', () => {
    expect(MENU).toHaveLength(26);
    expect(new Set(MENU.map((m) => m.id)).size).toBe(26);
  });
  it('sizes the horn in fours and charges a buy bet its commission', () => {
    expect(menuAmount(item('horn'), R)).toBe(1200);
    expect(menuAmount(item('horn'), { ...R, minimumCents: 500 })).toBe(800);
    expect(menuCost(item('buy4'), R)).toBe(1050);
    expect(menuCost(item('buy4'), { ...R, buyCommission: 'onWin' })).toBe(1000);
    const made = addMenuBet(table(6), item('buy4'), R, 10000);
    expect(made.spent).toBe(1050);
    expect(takeDown(made.table, 0, R).returned).toBe(1050);
    expect(menuBlocked(table(6), item('buy4'), R, 1040)).toMatch(/Not enough/);
  });
  it('plays the new bets through the table', () => {
    // Horn $12: $3 on each of 2, 3, 11, 12. An 11 pays 15 to 1 on $3 and returns that $3.
    expect(rollTable(addMenuBet(emptyTable(), item('horn'), R, 10000).table, 5, 6, R).credit).toBe(4500 + 300);
    expect(rollTable(addMenuBet(emptyTable(), item('anyCraps'), R, 10000).table, 1, 2, R).credit).toBe(7000 + 1000);
    expect(rollTable(addMenuBet(table(6), item('hard4'), R, 10000).table, 2, 2, R).credit).toBe(7000);
    expect(rollTable(addMenuBet(table(6), item('big8'), R, 10000).table, 3, 5, R).credit).toBe(1000);
    expect(rollTable(addMenuBet(table(6), item('buy10'), R, 10000).table, 5, 5, R).credit).toBe(2000);
    expect(areaOf(bet('buy', 1000, 4))).toBe('buy4');
    expect(areaOf(bet('big', 1000, 6))).toBe('big6');
  });
  it('prices the big 6 worse than the place 6', () => {
    expect(areaFacts(item('big6'), R).edge).toBeCloseTo(1 / 11, 12);
    expect(areaFacts(item('big6'), R).edge).toBeGreaterThan(5 * areaFacts(item('place6'), R).edge);
  });
});

describe('a betting system as the plan', () => {
  const sys = (id: ProgressionId, kind: TableSystem['kind'] = 'pass', over: Partial<TableSystem> = {}): TableSystem => ({ id, kind, base: 1000, maxBet: 50000, targetUnits: 5, ...over });
  /** Follow the system exactly through the given rolls; returns each bet placed and how each roll was graded. */
  function follow(system: TableSystem, rolls: [number, number][], bankroll = 50000) {
    let stage = firstStage(), rack = bankroll, t = emptyTable();
    const placed: number[] = [], flags: boolean[] = [], graded: boolean[] = [];
    for (const [a, b] of rolls) {
      const p = placeSystemBet(t, system, stage, rack);
      placed.push(p.amount); flags.push(p.abandoned);
      const grade = gradeRoll(t, p.table, systemStrategy(system, p.amount), R, rack);
      graded.push(grade.onPlan);
      const rolled = rollTable(p.table, a, b, R);
      rack = rack - p.spent + rolled.credit;
      stage = advanceSystem(system, p.stage, rolled.resolutions);
      t = rolled.table;
    }
    return { placed, flags, graded, rack, next: placeSystemBet(t, system, stage, rack) };
  }
  const CRAPS: [number, number] = [1, 1], NATURAL: [number, number] = [3, 4];

  it('doubles a pass line martingale after each loss and resets after a win', () => {
    const r = follow(sys('martingale'), [CRAPS, CRAPS, CRAPS, NATURAL, CRAPS]);
    expect(r.placed).toEqual([1000, 2000, 4000, 8000, 1000]);
    expect(r.graded.every(Boolean)).toBe(true);
    expect(r.rack).toBe(50000 - 1000 - 2000 - 4000 + 8000 - 1000);
    expect(r.next.amount).toBe(2000);
  });
  it('waits while its pass line bet rides on a point, and moves only when the bet settles', () => {
    // Come-out 6 sets the point; 5 and 9 settle nothing; 7 loses the bet.
    const r = follow(sys('martingale'), [[2, 4], [2, 3], [4, 5], [3, 4]]);
    expect(r.placed).toEqual([1000, 0, 0, 0]);
    expect(r.graded.every(Boolean)).toBe(true);
    expect(r.next.amount).toBe(2000);
    const waiting = placeSystemBet({ point: 6, bets: [bet('pass', 1000)] }, sys('martingale'), firstStage(), 50000);
    expect(waiting).toMatchObject({ amount: 0, spent: 0, waiting: 'up' });
    expect(placeSystemBet(table(6), sys('martingale'), firstStage(), 50000).waiting).toBe('point');
  });
  it('bets the field every roll', () => {
    // 7 loses the field; 4 wins it.
    const r = follow(sys('martingale', 'field'), [[3, 4], [3, 4], [1, 3], [3, 4]]);
    expect(r.placed).toEqual([1000, 2000, 4000, 1000]);
    expect(placeSystemBet(table(6), sys('flat', 'field'), firstStage(), 50000).amount).toBe(1000);
  });
  it("leaves a don't pass bet and the system alone on a barred 12", () => {
    const r = follow(sys('martingale', 'dontPass'), [[6, 6], [3, 4]]);
    // The 12 is a push and the bet stays; the 7 on the next come-out loses it.
    expect(r.placed).toEqual([1000, 0]);
    expect(r.next.amount).toBe(2000);
  });
  it('abandons a run over the table maximum or the money left', () => {
    const capped = follow(sys('martingale', 'pass', { maxBet: 4000 }), [CRAPS, CRAPS, CRAPS, CRAPS]);
    expect(capped.placed).toEqual([1000, 2000, 4000, 1000]);
    expect(capped.flags).toEqual([false, false, false, true]);
    const short = follow(sys('martingale'), [CRAPS, CRAPS, CRAPS, CRAPS], 10000);
    // $70 is gone after three losses; $80 is called for and $30 is left.
    expect(short.placed).toEqual([1000, 2000, 4000, 1000]);
    expect(short.flags[3]).toBe(true);
  });
  it('has no bet when the base bet cannot be covered', () => {
    expect(placeSystemBet(emptyTable(), sys('flat'), firstStage(), 900)).toMatchObject({ amount: 0, waiting: 'broke' });
  });
  it('follows the other systems', () => {
    expect(follow(sys('grand'), [CRAPS, CRAPS, CRAPS]).placed).toEqual([1000, 3000, 7000]);
    expect(follow(sys('target'), [CRAPS, CRAPS, CRAPS]).placed).toEqual([1000, 6000, 12000]);
    expect(follow(sys('paroli'), [NATURAL, NATURAL, NATURAL, NATURAL]).placed).toEqual([1000, 2000, 4000, 1000]);
    expect(follow(sys('fibonacci'), [CRAPS, CRAPS, CRAPS, CRAPS]).placed).toEqual([1000, 1000, 2000, 3000]);
  });
  it('marks an added bet as extra and a removed system bet as missed, and prices the system bet', () => {
    const system = sys('martingale');
    const p = placeSystemBet(emptyTable(), system, firstStage(), 50000);
    const plan = systemStrategy(system, p.amount);
    const withField = addMenuBet(p.table, item('field'), R, 49000).table;
    const extra = gradeRoll(emptyTable(), withField, plan, R, 50000);
    expect(extra.onPlan).toBe(false);
    expect(extra.extra[0]).toMatch(/^Field, \$10/);
    // The plan's cost is the house edge on the pass line bet: 1.41% of $10.
    expect(extra.planCost).toBeCloseTo((1000 * 7) / 495, 6);
    expect(extra.myCost).toBeGreaterThan(extra.planCost);
    const removed = gradeRoll(emptyTable(), emptyTable(), plan, R, 50000);
    expect(removed.onPlan).toBe(false);
    expect(removed.missed[0]).toMatch(/^Pass line, \$10/);
  });

  describe('on a place bet', () => {
    const place = (id: ProgressionId, over: Partial<TableSystem> = {}) => sys(id, 'place6', { base: 1200, ...over });
    const FIVE: [number, number] = [2, 3], SIX: [number, number] = [3, 3], SEVEN: [number, number] = [3, 4];
    it('bases the bet on the next $6 step so 7 to 6 is paid in full', () => {
      expect(systemBase('place6', 1000)).toBe(1200);
      expect(systemBase('place8', 1500)).toBe(1800);
      expect(systemBase('pass', 1000)).toBe(1000);
    });
    it('follows a regression: large after a seven, cut to the base bet after the first hit', () => {
      const system = place('regression', { startUnits: 2 });
      const r = follow(system, [FIVE, SIX, SIX, SEVEN, FIVE, SIX, [1, 2], SEVEN]);
      // No bet on the come-out; $24 once a point is set; $12 after the hit; left alone until the seven.
      expect(r.placed).toEqual([0, 2400, 1200, 0, 0, 2400, 1200, 0]);
      expect(r.graded.every(Boolean)).toBe(true);
      expect(r.flags.some(Boolean)).toBe(false);
      // First round: $28 and $14 won, $12 lost. Second: $28 won, $12 lost.
      expect(r.rack).toBe(50000 + 2800 + 1400 - 1200 + 2800 - 1200);
      expect(r.next).toMatchObject({ amount: 0, waiting: 'point' });
      // Cutting the bet returns money to the rack.
      const up = placeSystemBet({ point: 5, bets: [bet('place', 2400, 6)] }, system, { level: 1, lost: 0, stake: 1 }, 0);
      expect(up).toMatchObject({ amount: 1200, was: 2400, spent: -1200, waiting: null });
    });
    it('opens a regression at the larger size it is set to, within the maximum and the money', () => {
      expect(placeSystemBet(table(5), place('regression', { startUnits: 5 }), firstStage(), 50000).amount).toBe(6000);
      expect(placeSystemBet(table(5), place('regression'), firstStage(), 50000).amount).toBe(2400);
      expect(placeSystemBet(table(5), place('regression', { startUnits: 5, maxBet: 3000 }), firstStage(), 50000)).toMatchObject({ amount: 1200, abandoned: true });
      expect(placeSystemBet(table(5), place('regression', { startUnits: 3 }), firstStage(), 2000)).toMatchObject({ amount: 1200, abandoned: true });
    });
    it('waits for a point, raises after each seven and takes the bet back down after a win', () => {
      // At 7 to 6 a martingale needs $24 to recover $12 and $48 to recover $36: 2 and 4 base bets.
      const r = follow(place('martingale'), [FIVE, SEVEN, FIVE, SEVEN, FIVE, SIX, [1, 2], SIX]);
      expect(r.placed).toEqual([0, 1200, 0, 2400, 0, 4800, 1200, 0]);
      expect(r.graded.every(Boolean)).toBe(true);
      // Lost $12 and $24; $48 won $56; $36 came back when the bet was cut to $12, which then won $14.
      expect(r.rack).toBe(50000 - 1200 - 2400 - 4800 + 5600 + 3600 + 1400);
      expect(r.next).toMatchObject({ amount: 0, waiting: 'up' });
      expect(placeSystemBet(emptyTable(), place('martingale'), firstStage(), 50000).waiting).toBe('point');
    });
    it('resizes the bet that stayed up instead of adding a second one', () => {
      const up = table(5, bet('place', 4800, 6));
      const p = placeSystemBet(up, place('martingale'), firstStage(), 1000);
      expect(p).toMatchObject({ amount: 1200, was: 4800, spent: -3600, waiting: null });
      expect(p.table.bets).toEqual([bet('place', 1200, 6)]);
      expect(up.bets[0].amount).toBe(4800);
      const grade = gradeRoll(up, p.table, systemStrategy(place('martingale'), p.amount), R, 1000);
      expect(grade.onPlan).toBe(true);
      expect(grade.planCost).toBeCloseTo(grade.myCost, 9);
    });
    it('presses a paroli after each win and goes back to the base bet after the third', () => {
      const r = follow(place('paroli'), [FIVE, SIX, SIX, SIX, [1, 2]]);
      expect(r.placed).toEqual([0, 1200, 2400, 4800, 1200]);
    });
    it('is left alone by a seven on the come-out roll, when place bets do not work', () => {
      const up = table(null, bet('place', 1200, 8));
      const system = sys('martingale', 'place8', { base: 1200 });
      const rolled = rollTable(up, 3, 4, R);
      expect(rolled.table.bets).toEqual([bet('place', 1200, 8)]);
      expect(advanceSystem(system, firstStage(), rolled.resolutions)).toEqual(firstStage());
      expect(placeSystemBet(rolled.table, system, firstStage(), 50000).waiting).toBe('up');
    });
    it('abandons a run over the table maximum', () => {
      const r = follow(place('martingale', { maxBet: 3000 }), [FIVE, SEVEN, FIVE, SEVEN, FIVE, SEVEN]);
      expect(r.placed).toEqual([0, 1200, 0, 2400, 0, 1200]);
      expect(r.flags[5]).toBe(true);
    });
  });
});
