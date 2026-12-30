import { describe, expect, it } from 'vitest';
import { defaultRules, oddsPreset, type TableRules } from '../src/craps/bets';
import {
  compareSystems, CRAPS_SYSTEMS, decisionsIn, DEFAULT_START, findProgression, losingRun, oddsReference, offered, playSystem, proposition, summarise, SYSTEM_BETS, systemsFor,
  type ProgressionId, type SystemPlan,
} from '../src/craps/systems';
import { findSpot, wheel } from '../src/roulette/bets';
import { firstStage, fits, nextStage, PROGRESSIONS, unitsAt } from '../src/roulette/progressions';
import crapsConfig from '../src/data/craps.json';

const R: TableRules = defaultRules();
const PLAN: SystemPlan = { maxBet: 50000, bankroll: 50000, rolls: 200, lossLimit: 0, winGoal: 0, targetUnits: 5 };
const pass = proposition('pass', R), dont = proposition('dontPass', R), six = proposition('place6', R), field = proposition('field', R);
const bets = (id: ProgressionId, prop = pass, n = 6, target = 5) => losingRun(id, prop, 10_000_000, target, n).map((r) => r.bet / prop.base);

describe('craps bets as a system sees them', () => {
  it('offers the five bets', () => {
    expect(SYSTEM_BETS).toEqual(['pass', 'dontPass', 'place6', 'place8', 'field']);
  });
  it('knows the pass line exactly', () => {
    expect(pass.pays).toBe(1);
    expect(pass.loseWhenDecided).toBeCloseTo(251 / 495, 12);
    expect(pass.rollsPerDecision).toBeCloseTo(557 / 165, 12);
    expect(pass.edge).toBeCloseTo(7 / 495, 12);
    expect(pass.base).toBe(1000);
  });
  it("leaves the don't pass push out of a losing run", () => {
    expect(dont.outcomes.some((o) => o.net === 0)).toBe(true);
    // 949 ways to win, 976 to lose and 55 to push, out of 1980.
    expect(dont.loseWhenDecided).toBeCloseTo(976 / 1925, 12);
  });
  it('sizes the 6 and 8 in $6 steps and pays them 7 to 6', () => {
    expect(six.base).toBe(1200);
    expect(proposition('place8', { ...R, minimumCents: 500 }).base).toBe(600);
    expect(six.pays).toBeCloseTo(7 / 6, 12);
    expect(six.loseWhenDecided).toBeCloseTo(6 / 11, 12);
    expect(six.rollsPerDecision).toBeCloseTo(36 / 11, 12);
  });
  it('sizes the field on its even-money wins', () => {
    expect(field.pays).toBe(1);
    expect(field.loseWhenDecided).toBeCloseTo(20 / 36, 12);
    expect(field.rollsPerDecision).toBe(1);
  });
  it('turns rolls into decisions', () => {
    expect(decisionsIn(pass, 200)).toBe(59);
    expect(decisionsIn(field, 200)).toBe(200);
    expect(decisionsIn(pass, 1)).toBe(1);
  });
});

describe('a losing run at craps', () => {
  it('doubles a pass line martingale', () => {
    const run = losingRun('martingale', pass, 50000, 5);
    expect(run.slice(0, 6).map((r) => r.bet)).toEqual([1000, 2000, 4000, 8000, 16000, 32000]);
    expect(run[5].lostIfLoses).toBe(63000);
    expect(run[5].chance).toBeCloseTo((251 / 495) ** 6, 12);
    expect(run[run.length - 1]).toMatchObject({ bet: 64000, overMax: true });
  });
  it('raises less than double on the 6, where a win pays 7 to 6, and still recovers', () => {
    const run = bets('martingale', six, 7);
    expect(run).toEqual([1, 2, 4, 7, 13, 24, 45]);
    let lost = 0;
    for (const u of run) { expect((u * 7) / 6 - lost).toBeGreaterThanOrEqual(1 - 1e-9); lost += u; }
  });
  it('follows the other systems', () => {
    expect(bets('grand')).toEqual([1, 3, 7, 15, 31, 63]);
    expect(bets('target')).toEqual([1, 6, 12, 24, 48, 96]);
    expect(bets('fibonacci')).toEqual([1, 1, 2, 3, 5, 8]);
    expect(bets('dalembert')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(bets('flat')).toEqual([1, 1, 1, 1, 1, 1]);
  });
});

describe('one craps session', () => {
  const always = (x: number) => () => x;
  it('wins a base bet per decision when the pass line keeps winning', () => {
    // The first outcome listed for the pass line is the win.
    expect(pass.outcomes[0].net).toBe(1);
    expect(playSystem('martingale', pass, PLAN, always(0))).toMatchObject({ net: 59 * 1000, decisions: 59, biggest: 1000, broke: false });
  });
  it('abandons a run it cannot cover', () => {
    const r = playSystem('martingale', pass, { ...PLAN, bankroll: 40000, rolls: 24 }, always(0.999));
    // 10 + 20 + 40 + 80 + 160 = $310 lost; $320 is called for and $90 is left.
    expect(r.decisions).toBe(7);
    expect(r).toMatchObject({ net: -34000, biggest: 16000, broke: true, ranOut: false });
  });
  it('pays the 6 in full and lets a paroli press to a whole number of base bets', () => {
    expect(six.outcomes[0].net).toBeCloseTo(7 / 6, 12);
    const r = playSystem('paroli', six, { ...PLAN, rolls: 10 }, always(0));
    // $12 wins $14; press to $24 (two base bets), wins $28; press to $48, wins $56.
    expect(r).toMatchObject({ decisions: 3, net: 1400 + 2800 + 5600, biggest: 4800 });
  });
  it('does not move the system on a push', () => {
    const push = dont.outcomes.findIndex((o) => o.net === 0);
    const before = dont.outcomes.slice(0, push).reduce((t, o) => t + o.p, 0);
    const r = playSystem('martingale', dont, { ...PLAN, rolls: 34 }, always(before + 1e-6));
    expect(r.net).toBe(0);
    expect(r.biggest).toBe(1000);
  });
  it('stops at a loss limit or a win goal', () => {
    expect(playSystem('flat', pass, { ...PLAN, lossLimit: 3000 }, always(0.999))).toMatchObject({ net: -3000, decisions: 3 });
    expect(playSystem('flat', pass, { ...PLAN, winGoal: 4000 }, always(0))).toMatchObject({ net: 4000, decisions: 4 });
  });
});

describe('comparing systems at craps', () => {
  const all = compareSystems(pass, PLAN);
  const by = (id: ProgressionId) => all.find((s) => s.id === id)!;
  it('gives the same figures every time, for all seven systems', () => {
    expect(all.map((s) => s.id)).toEqual(['flat', 'martingale', 'grand', 'target', 'fibonacci', 'dalembert', 'paroli']);
    expect(summarise('martingale', pass, PLAN)).toEqual(by('martingale'));
  });
  it('costs the house edge on the money bet, whatever the system and the bet', () => {
    for (const prop of [pass, dont, six, field]) {
      for (const s of compareSystems(prop, PLAN, 3000)) {
        expect(s.cost).toBeCloseTo(s.wagered * prop.edge, 6);
        const spread = Math.max(s.p90 - s.p10, 2000);
        expect(Math.abs(s.mean + s.cost)).toBeLessThan(spread * 0.1);
        expect(s.worst).toBeGreaterThanOrEqual(-PLAN.bankroll);
      }
    }
    // Flat pass line: 59 decisions at $10, and 1.41% of that.
    expect(by('flat').wagered).toBeCloseTo(59000, 0);
    expect(by('flat').cost).toBeCloseTo((59000 * 7) / 495, 0);
  });
  it('shows the same trade as at roulette', () => {
    // The pass line is close to a coin flip, so flat betting already finishes ahead often and the gain is smaller than at roulette.
    expect(by('martingale').aheadChance).toBeGreaterThan(by('flat').aheadChance + 0.03);
    expect(by('martingale').p10).toBeLessThan(2 * by('flat').p10);
    expect(by('martingale').cost).toBeGreaterThan(2 * by('flat').cost);
    expect(by('paroli').brokeChance).toBe(0);
    expect(by('paroli').biggest).toBe(4000);
  });
  it('has nothing to report when one bet cannot be made', () => {
    expect(summarise('flat', pass, { ...PLAN, bankroll: 900 })).toBeNull();
    expect(summarise('flat', pass, { ...PLAN, maxBet: 500 })).toBeNull();
    expect(summarise('flat', pass, { ...PLAN, rolls: 0 })).toBeNull();
  });
});

describe('the odds reference', () => {
  it('is a flat pass line with odds, costing what the flat bets alone cost', () => {
    const ref = oddsReference(R, PLAN, 2000);
    const flat = summarise('flat', pass, PLAN, 2000)!;
    // Odds carry no edge, so the cost stays near the flat pass line's while the swing grows.
    expect(ref.cost).toBeGreaterThan(flat.cost * 0.8);
    expect(ref.cost).toBeLessThan(flat.cost * 1.2);
    expect(ref.p90 - ref.p10).toBeGreaterThan(2 * (flat.p90 - flat.p10));
  });
  it('shrinks to the flat bet when no odds are taken', () => {
    const none = oddsReference({ ...R, oddsMultiples: oddsPreset('none') }, PLAN, 2000);
    const flat = summarise('flat', pass, PLAN, 2000)!;
    expect(none.p90 - none.p10).toBeLessThan(1.3 * (flat.p90 - flat.p10));
  });
});

describe('a regression', () => {
  const eight = proposition('place8', R);
  const plan = (startUnits: number, over: Partial<SystemPlan> = {}): SystemPlan => ({ ...PLAN, startUnits, ...over });
  it('opens large, drops to the base bet after the first win and goes back up after a loss', () => {
    const pays = six.pays;
    let st = firstStage();
    const sizes: number[] = [];
    for (const won of [true, true, true, false, false, true, false]) {
      const units = unitsAt('regression', st, pays, 5, 3);
      sizes.push(units);
      st = nextStage('regression', st, won, units, pays);
    }
    expect(sizes).toEqual([3, 1, 1, 1, 3, 3, 1]);
    expect(unitsAt('regression', st, pays, 5, 3)).toBe(3);
    // The target a "target per run" system uses has no bearing on it, and a start below one base bet is one base bet.
    expect(unitsAt('regression', firstStage(), pays, 10, 2)).toBe(2);
    expect(unitsAt('regression', firstStage(), pays, 5, 0)).toBe(1);
    expect(unitsAt('regression', firstStage(), pays)).toBe(1);
  });
  it('is offered on the place bets only, and not at roulette', () => {
    expect(SYSTEM_BETS.filter((b) => offered('regression', b))).toEqual(['place6', 'place8']);
    expect(crapsConfig.systems.regressionBets.every((b) => SYSTEM_BETS.includes(b as never))).toBe(true);
    expect(systemsFor('place6').map((p) => p.id)).toEqual([...PROGRESSIONS.map((p) => p.id), 'regression']);
    expect(systemsFor('pass').map((p) => p.id)).toEqual(PROGRESSIONS.map((p) => p.id));
    expect(CRAPS_SYSTEMS).toHaveLength(8);
    for (const p of PROGRESSIONS) for (const b of SYSTEM_BETS) expect(offered(p.id, b)).toBe(true);
    expect(PROGRESSIONS.some((p) => p.id === 'regression')).toBe(false);
    const W = wheel('double');
    expect(fits('regression', findSpot(W, 'red')!)).toBe(false);
    expect(findProgression('regression')).toMatchObject({ name: 'Regression', raises: 'at the start' });
  });
  it('joins the comparison on a place bet and is left out on the others', () => {
    expect(compareSystems(six, PLAN, 300).map((s) => s.id)).toEqual(['flat', 'martingale', 'grand', 'target', 'fibonacci', 'dalembert', 'paroli', 'regression']);
    expect(compareSystems(eight, PLAN, 300).at(-1)!.id).toBe('regression');
    for (const prop of [pass, dont, field]) {
      expect(compareSystems(prop, PLAN, 300).some((s) => s.id === 'regression')).toBe(false);
      expect(summarise('regression', prop, PLAN, 300)).toBeNull();
    }
  });
  it('starting at one base bet is flat betting', () => {
    const flat = summarise('flat', six, plan(1), 1500)!, same = summarise('regression', six, plan(1), 1500)!;
    expect({ ...same, id: 'flat' }).toEqual(flat);
  });
  it('uses the default start when none is given', () => {
    expect(DEFAULT_START).toBe(2);
    expect(crapsConfig.systems.startChoices).toContain(DEFAULT_START);
    expect(summarise('regression', six, PLAN, 1500)).toEqual(summarise('regression', six, plan(DEFAULT_START), 1500));
  });
  it('puts the larger bet out after every loss, so it costs more than flat betting', () => {
    const flat = summarise('flat', six, plan(2))!;
    for (const start of crapsConfig.systems.startChoices) {
      const r = summarise('regression', six, plan(start))!;
      // A settled place 6 loses 6 times in 11, and each loss is followed by the larger bet.
      const average = six.base * (1 + ((start - 1) * 6) / 11);
      expect(r.wagered / r.spins).toBeGreaterThan(average * 0.97);
      expect(r.wagered / r.spins).toBeLessThan(average * 1.03);
      expect(r.cost).toBeCloseTo(r.wagered * six.edge, 6);
      // About 1 + (start − 1) × 6/11 times flat, a little less when the money runs too low for the larger bet.
      expect(r.cost).toBeGreaterThan(flat.cost * (1 + (start - 1) * 0.4));
      expect(r.biggest).toBe(start * six.base);
      expect(r.typicalBiggest).toBe(start * six.base);
      // Some sessions run too low to cover the larger bet: few at twice the base bet, many more at five times.
      if (start === 2) expect(r.brokeChance).toBeLessThan(0.1);
      if (start === 5) expect(r.brokeChance).toBeGreaterThan(0.15);
      expect(r.p10).toBeLessThan(flat.p10);
    }
  });
  it('falls back to the base bet when the larger one is over the maximum or the money left', () => {
    const capped = summarise('regression', six, plan(5, { maxBet: 3000 }), 500)!;
    expect(capped.biggest).toBe(1200);
    expect(capped.brokeChance).toBe(1);
    const thin = summarise('regression', six, plan(5, { bankroll: 6000 }), 2000)!;
    expect(thin.worst).toBeGreaterThanOrEqual(-6000);
    expect(thin.brokeChance).toBeGreaterThan(0.5);
  });
  it('never raises, so it has no losing-run ladder beyond the start', () => {
    expect(losingRun('regression', six, 10_000_000, 5, 4).map((r) => r.bet / six.base)).toEqual([1, 1, 1, 1]);
    expect(playSystem('regression', six, plan(3), () => 0.999999).biggest).toBeGreaterThan(0);
  });
});
