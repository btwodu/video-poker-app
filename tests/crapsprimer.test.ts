import { describe, expect, it } from 'vitest';
import { betMath, defaultRules } from '../src/craps/bets';
import { toNumber } from '../src/craps/frac';
import { comeOut, diceGrid, narrate, pointChances, primerFigures, STEP_TITLES, toOne } from '../src/craps/primer';
import { POINTS } from '../src/craps/bets';
import { bet, rollTable } from '../src/craps/table';

const R = defaultRules();

describe('the how-to-play figures', () => {
  it('splits the come-out roll into win, lose and point, covering all 36 ways', () => {
    const c = comeOut();
    expect([c.win.ways, c.lose.ways, c.point.ways]).toEqual([8, 4, 24]);
    expect(c.win.ways + c.lose.ways + c.point.ways).toBe(36);
    expect(toNumber(c.point.chance)).toBeCloseTo(2 / 3, 12);
  });
  it('lays out the 36 ways two dice land, six of them a 7', () => {
    const cells = diceGrid().flat();
    expect(cells).toHaveLength(36);
    expect(cells.filter((t) => t === 7)).toHaveLength(6);
    expect(cells.filter((t) => t === 6)).toHaveLength(5);
    expect(cells.filter((t) => t === 2)).toHaveLength(1);
  });
  it('gives each point its chance against the 7 and odds that pay exactly that', () => {
    const p = pointChances();
    expect(p.map((x) => [x.points, x.ways, toOne(x.odds)])).toEqual([[[4, 10], 3, '2 to 1'], [[5, 9], 4, '3 to 2'], [[6, 8], 5, '6 to 5']]);
    expect(p.map((x) => toNumber(x.win))).toEqual([3 / 9, 4 / 10, 5 / 11]);
    // Odds pay the true chance, so they carry no edge: win chance × payout equals lose chance.
    for (const x of p) expect(toNumber(x.win) * toNumber(x.odds)).toBeCloseTo(1 - toNumber(x.win), 12);
  });
  it('agrees with the bet maths on the pass line: the come-out and the points add up to its win chance', () => {
    const c = comeOut(), f = primerFigures(R);
    const viaPoints = pointChances().reduce((sum, x) => sum + 2 * (x.ways / 36) * toNumber(x.win), 0);
    expect(toNumber(c.win.chance) + viaPoints).toBeCloseTo(toNumber(f.passWin), 12);
    expect(f.passEdge).toEqual(betMath('pass', R).edge);
    expect(toNumber(f.passEdge)).toBeCloseTo(7 / 495, 12);
  });
  it('draws the pictures from the table rules', () => {
    const f = primerFigures(R);
    expect(f.pictures.pass.table.bets[0]).toMatchObject({ kind: 'pass', amount: R.minimumCents });
    expect(f.pictures.point.table.point).toBe(6);
    expect(f.pictures.point.dice![0] + f.pictures.point.dice![1]).toBe(6);
    expect(f.pictures.odds.table.bets[0].odds).toBe(f.odds);
    expect(f.odds).toBeGreaterThan(0);
    // Odds on the 6 pay 6 to 5.
    expect(f.oddsWin).toBe((f.odds * 6) / 5);
    expect(primerFigures({ ...R, minimumCents: 2500 }).minimum).toBe(2500);
  });
  it('has nine steps, ending with a round to try', () => {
    expect(STEP_TITLES).toHaveLength(9);
    expect(STEP_TITLES[8]).toBe('Try a round');
  });
});

describe('the narrated throws', () => {
  it('agree with the table engine on every throw, from the come-out roll and from every point', () => {
    for (const point of [null, ...POINTS]) {
      for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) {
        const said = narrate(point, a, b, 1000);
        const real = rollTable({ point, bets: [bet('pass', 1000)] }, a, b, R);
        const settled = real.resolutions.find((r) => r.outcome === 'win' || r.outcome === 'lose');
        const expected = settled ? settled.outcome : real.table.point !== point ? 'point' : 'nothing';
        expect([point, a, b, said.outcome]).toEqual([point, a, b, expected]);
        expect(said.point).toBe(real.table.point);
        expect(said.total).toBe(a + b);
      }
    }
  });
  it('say what happened in words', () => {
    expect(narrate(null, 3, 4, 1000).text).toBe('Come-out roll: 7. The pass line wins $10. The puck stays OFF.');
    expect(narrate(null, 1, 1, 1000).text).toMatch(/2, craps\. The pass line loses \$10/);
    expect(narrate(null, 4, 2, 1500).text).toBe('Come-out roll: 6. The point is 6 and the puck goes ON. The bet stays.');
    expect(narrate(6, 5, 1, 1500).text).toMatch(/^6: the point\. The pass line wins \$15/);
    expect(narrate(6, 3, 4, 1500).text).toMatch(/^7: seven out\. The pass line loses \$15/);
    expect(narrate(6, 5, 6, 1500).text).toBe('11: not the point (6) and not a 7. Nothing happens to the bet. Roll again.');
  });
});
