import { describe, expect, it } from 'vitest';
import { betMath, defaultRules } from '../src/craps/bets';
import { toNumber } from '../src/craps/frac';
import { comeOut, diceGrid, pointChances, primerFigures, STEP_TITLES, toOne } from '../src/craps/primer';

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
  it('has eight steps', () => {
    expect(STEP_TITLES).toHaveLength(8);
  });
});
