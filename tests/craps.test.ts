import { describe, expect, it } from 'vitest';
import {
  allBets, betMath, BET_IDS, defaultRules, lineWithOdds, oddsMath, oddsPreset, POINTS, rollProb, trueOdds, WAYS,
  type BetId, type TableRules,
} from '../src/craps/bets';
import { add, div, equal, frac, fracText, mul, percent, sub, sum, toNumber } from '../src/craps/frac';

const rules = (over: Partial<TableRules> = {}): TableRules => ({ ...defaultRules(), ...over });
const edgeOf = (id: BetId, r?: TableRules) => fracText(betMath(id, r).edge);

describe('exact fractions', () => {
  it('reduces to lowest terms with a positive denominator', () => {
    expect(frac(14, 990)).toEqual({ n: 7, d: 495 });
    expect(frac(3, -6)).toEqual({ n: -1, d: 2 });
    expect(frac(0, 5)).toEqual({ n: 0, d: 1 });
  });
  it('adds, subtracts, multiplies and divides exactly', () => {
    expect(fracText(add(frac(1, 3), frac(1, 6)))).toBe('1/2');
    expect(fracText(sub(frac(1, 3), frac(1, 2)))).toBe('-1/6');
    expect(fracText(mul(frac(5, 11), frac(7, 6)))).toBe('35/66');
    expect(fracText(div(frac(1, 20), frac(21, 20)))).toBe('1/21');
    expect(equal(sum([frac(1, 4), frac(1, 4), frac(1, 2)]), frac(1))).toBe(true);
  });
  it('formats', () => {
    expect(percent(frac(7, 495))).toBe('1.41%');
    expect(percent(frac(7, 495), 3)).toBe('1.414%');
    expect(fracText(frac(6, 2))).toBe('3');
  });
  it('refuses nonsense', () => {
    expect(() => frac(1, 0)).toThrow();
    expect(() => frac(0.5, 2)).toThrow();
  });
});

describe('the dice', () => {
  it('have 36 combinations', () => {
    expect(Object.values(WAYS).reduce((a, b) => a + b, 0)).toBe(36);
    expect(fracText(rollProb(7))).toBe('1/6');
    expect(fracText(rollProb(2))).toBe('1/36');
    expect(fracText(rollProb(13))).toBe('0');
  });
  it('true odds against each point', () => {
    expect(POINTS.map((p) => fracText(trueOdds(p)))).toEqual(['2', '3/2', '6/5', '6/5', '3/2', '2']);
  });
});

describe('house edges, as exact fractions', () => {
  it('line bets', () => {
    expect(edgeOf('pass')).toBe('7/495');       // 1.414%
    expect(edgeOf('come')).toBe('7/495');
    expect(edgeOf('dontPass')).toBe('3/220');   // 1.364%
    expect(edgeOf('dontCome')).toBe('3/220');
  });
  it('place bets', () => {
    expect(edgeOf('place6')).toBe('1/66');      // 1.515%
    expect(edgeOf('place8')).toBe('1/66');
    expect(edgeOf('place5')).toBe('1/25');      // 4.000%
    expect(edgeOf('place9')).toBe('1/25');
    expect(edgeOf('place4')).toBe('1/15');      // 6.667%
    expect(edgeOf('place10')).toBe('1/15');
  });
  it('buy bets depend on when the commission is charged', () => {
    expect(edgeOf('buy4', rules({ buyCommission: 'upfront' }))).toBe('1/21'); // 4.762%
    expect(edgeOf('buy10', rules({ buyCommission: 'onWin' }))).toBe('1/60');  // 1.667%
    expect(fracText(betMath('buy4', rules({ buyCommission: 'upfront' })).outlay)).toBe('21/20');
    expect(fracText(betMath('buy4', rules({ buyCommission: 'onWin' })).outlay)).toBe('1');
  });
  it('the field depends on what the 12 pays', () => {
    expect(edgeOf('field', rules({ field12: 2 }))).toBe('1/18'); // 5.556%
    expect(edgeOf('field', rules({ field12: 3 }))).toBe('1/36'); // 2.778%
  });
  it('big 6 and 8, and the hardways', () => {
    expect(edgeOf('big6')).toBe('1/11');   // 9.091%
    expect(edgeOf('big8')).toBe('1/11');
    expect(edgeOf('hard6')).toBe('1/11');
    expect(edgeOf('hard8')).toBe('1/11');
    expect(edgeOf('hard4')).toBe('1/9');   // 11.111%
    expect(edgeOf('hard10')).toBe('1/9');
  });
  it('one-roll propositions', () => {
    expect(edgeOf('anySeven')).toBe('1/6');  // 16.667%
    expect(edgeOf('anyCraps')).toBe('1/9');  // 11.111%
    expect(edgeOf('yo')).toBe('1/9');
    expect(edgeOf('aceDeuce')).toBe('1/9');
    expect(edgeOf('aces')).toBe('5/36');     // 13.889%
    expect(edgeOf('boxcars')).toBe('5/36');
    expect(edgeOf('horn')).toBe('1/8');      // 12.500%
  });
  it('as percentages', () => {
    const shown = (id: BetId) => percent(betMath(id).edge);
    expect([shown('pass'), shown('dontPass'), shown('place6'), shown('field'), shown('anySeven')])
      .toEqual(['1.41%', '1.36%', '1.52%', '5.56%', '16.67%']);
  });
});

describe('every bet is internally consistent', () => {
  for (const bet of allBets()) {
    it(bet.name, () => {
      expect(equal(sum(bet.outcomes.map((o) => o.p)), frac(1))).toBe(true);
      expect(equal(add(add(bet.win, bet.lose), bet.push), frac(1))).toBe(true);
      expect(equal(bet.ev, sum(bet.outcomes.map((o) => mul(o.p, o.net))))).toBe(true);
      expect(bet.edge.n).toBeGreaterThan(0);               // every one of these favours the house
      expect(toNumber(bet.rolls)).toBeGreaterThanOrEqual(1);
      expect(equal(bet.edgePerRoll, div(bet.edge, bet.rolls))).toBe(true);
      expect(bet.variance).toBeGreaterThan(0);
    });
  }
  it('covers every bet id once', () => {
    expect(new Set(BET_IDS).size).toBe(BET_IDS.length);
    expect(allBets()).toHaveLength(26);
  });
});

describe('win chances and how long bets take', () => {
  it('pass line wins 244 in 495 and takes 557/165 rolls on average', () => {
    const pass = betMath('pass');
    expect(fracText(pass.win)).toBe('244/495');
    expect(fracText(pass.lose)).toBe('251/495');
    expect(fracText(pass.push)).toBe('0');
    expect(fracText(pass.rolls)).toBe('557/165'); // about 3.38
  });
  it("don't pass pushes when the barred 12 rolls on the come-out", () => {
    const dont = betMath('dontPass');
    expect(fracText(dont.push)).toBe('1/36');
    expect(fracText(dont.win)).toBe('949/1980');
    expect(fracText(dont.lose)).toBe('244/495');
    expect(fracText(dont.rolls)).toBe('557/165');
  });
  it('place and hardway bets wait for their number or a seven', () => {
    expect(fracText(betMath('place6').win)).toBe('5/11');
    expect(fracText(betMath('place6').rolls)).toBe('36/11');
    expect(fracText(betMath('place4').rolls)).toBe('4');
    expect(fracText(betMath('hard6').win)).toBe('1/11');
    expect(fracText(betMath('hard4').win)).toBe('1/9');
  });
  it('one-roll bets resolve in one roll', () => {
    for (const id of ['field', 'anySeven', 'anyCraps', 'yo', 'aces', 'boxcars', 'horn'] as BetId[]) {
      expect(fracText(betMath(id).rolls)).toBe('1');
    }
    expect(fracText(betMath('field').win)).toBe('4/9');
  });
  it('cost per roll ranks bets differently from cost per bet', () => {
    const perRoll = (id: BetId) => toNumber(betMath(id).edgePerRoll);
    expect(perRoll('pass')).toBeCloseTo(0.00419, 5);    // 1.41% spread over about 3.4 rolls
    expect(perRoll('place6')).toBeCloseTo(0.00463, 5);  // 1.52% over about 3.3 rolls
    expect(perRoll('field')).toBeCloseTo(0.05556, 5);   // the whole 5.56% every roll
    expect(perRoll('field')).toBeGreaterThan(perRoll('place4'));
  });
  it('the horn pays 27 for 4 on 2 or 12 and 12 for 4 on 3 or 11', () => {
    const horn = betMath('horn');
    const net = (label: number) => horn.outcomes.find((o) => toNumber(o.net) === label)!;
    expect(fracText(net(27 / 4).p)).toBe('1/18');
    expect(fracText(net(3).p)).toBe('1/9');
    expect(fracText(net(-1).p)).toBe('5/6');
  });
});

describe('odds bets', () => {
  it('have no house edge, either way', () => {
    for (const point of POINTS) {
      expect(fracText(oddsMath(point, 'take').edge)).toBe('0');
      expect(fracText(oddsMath(point, 'lay').edge)).toBe('0');
    }
  });
  it('pay true odds when taken and the inverse when laid', () => {
    expect(oddsMath(4, 'take').pays).toBe('2 to 1');
    expect(oddsMath(5, 'take').pays).toBe('3 to 2');
    expect(oddsMath(6, 'take').pays).toBe('6 to 5');
    expect(oddsMath(10, 'lay').pays).toBe('1 to 2');
    expect(oddsMath(9, 'lay').pays).toBe('2 to 3');
    expect(oddsMath(8, 'lay').pays).toBe('5 to 6');
  });
  it('add swing but no cost: variance grows while the expected result stays at zero', () => {
    expect(oddsMath(4, 'take').variance).toBeCloseTo(2, 10); // win 2 a third of the time, lose 1 otherwise
    expect(fracText(oddsMath(4, 'take').ev)).toBe('0');
  });
});

describe('a line bet with full odds', () => {
  const at = (side: 'pass' | 'dontPass', preset: string) => lineWithOdds(side, rules({ oddsMultiples: oddsPreset(preset) }));

  it('costs the same in money whatever the odds', () => {
    for (const preset of ['none', '1x', '2x', '345', '5x', '10x']) {
      expect(fracText(at('pass', preset).cost)).toBe('7/495');
      expect(fracText(at('dontPass', preset).cost)).toBe('3/220');
    }
  });
  it('pass line: the edge as a share of all money in action falls as odds rise', () => {
    const shown = (preset: string) => percent(at('pass', preset).edge, 3);
    expect([shown('none'), shown('1x'), shown('2x'), shown('345'), shown('5x'), shown('10x')])
      .toEqual(['1.414%', '0.848%', '0.606%', '0.374%', '0.326%', '0.184%']);
    expect(fracText(at('pass', '345').action)).toBe('34/9'); // 1 flat + 2.78 average odds
  });
  it("don't pass, laying enough to win the multiple", () => {
    const shown = (preset: string) => percent(at('dontPass', preset).edge, 3);
    expect([shown('none'), shown('1x'), shown('2x'), shown('345'), shown('5x'), shown('10x')])
      .toEqual(['1.364%', '0.682%', '0.455%', '0.273%', '0.227%', '0.124%']);
    expect(fracText(at('dontPass', '345').action)).toBe('5'); // a 6x lay on every point, two thirds of the time
  });
  it('the default table is 3-4-5x odds, double field, $10 minimum', () => {
    expect(defaultRules()).toEqual({
      oddsMultiples: { 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3 }, field12: 2, buyCommission: 'upfront', minimumCents: 1000,
    });
    expect(() => oddsPreset('nope')).toThrow();
  });
});
