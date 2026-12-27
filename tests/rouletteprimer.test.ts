import { describe, expect, it } from 'vitest';
import { toNumber } from '../src/craps/frac';
import { findSpot, wheel } from '../src/roulette/bets';
import { betRows, colourCounts, narrateSpin, primerFigures, STEP_TITLES, toOne, trialPattern } from '../src/roulette/primer';
import { analyse } from '../src/roulette/bets';

const W = wheel('double'), S = wheel('single');

describe('the roulette how-to-play figures', () => {
  it('counts 18 red, 18 black and the greens', () => {
    expect(colourCounts(W)).toEqual({ red: 18, black: 18, green: 2 });
    expect(colourCounts(S)).toEqual({ red: 18, black: 18, green: 1 });
    expect(primerFigures(W, 100, 500).pockets).toBe(38);
    expect(primerFigures(S, 100, 500).pockets).toBe(37);
  });
  it('lists one of each kind of bet with what it covers and pays', () => {
    expect(betRows(W).map((r) => [r.name.split(',')[0], r.covers, r.pays])).toEqual([
      ['Straight up', 1, 35], ['Split', 2, 17], ['Street', 3, 11], ['Corner', 4, 8], ['Six line', 6, 5], ['Dozen', 12, 2], ['Column', 12, 2], ['Red', 18, 1],
    ]);
  });
  it('shows every bet paying as if there were 36 pockets, short of what would be fair', () => {
    for (const r of betRows(W)) {
      // The payout is exactly what would be fair on a wheel of 36 pockets.
      expect(r.pays).toBe((36 - r.covers) / r.covers);
      expect(toNumber(r.fair)).toBeGreaterThan(r.pays);
      // At the fair payout the bet would cost nothing.
      expect(toNumber(r.win) * toNumber(r.fair)).toBeCloseTo(1 - toNumber(r.win), 12);
      expect(toNumber(r.edge)).toBeCloseTo(2 / 38, 12);
    }
    expect(betRows(W).map((r) => toOne(r.fair))).toEqual(['37 to 1', '18 to 1', '11.67 to 1', '8.50 to 1', '5.33 to 1', '2.17 to 1', '2.17 to 1', '1.11 to 1']);
    for (const r of betRows(S)) expect(toNumber(r.edge)).toBeCloseTo(1 / 37, 12);
  });
  it('names the one costlier bet on a double zero wheel, and none on a single zero wheel', () => {
    const f = primerFigures(W, 100, 500);
    expect(toNumber(f.edge)).toBeCloseTo(2 / 38, 12);
    expect(toNumber(f.worse!.edge)).toBeCloseTo(3 / 38, 12);
    expect(primerFigures(S, 100, 500).worse).toBeNull();
  });
  it('draws pictures from real bets on the wheel', () => {
    for (const w of [W, S]) {
      const f = primerFigures(w, 100, 500);
      for (const p of Object.values(f.pictures)) {
        for (const id of [...Object.keys(p.pattern), ...(p.lit ?? [])]) expect(findSpot(w, id), id).toBeDefined();
      }
      expect(f.pictures.straight.pattern).toEqual({ 'straight:17': 100 });
      expect(f.pictures.evenMoney.lit).toHaveLength(6 + 18);
      expect(Object.keys(f.pictures.between.pattern)).toHaveLength(4);
      // Split 2, street 3, corner 4 and six line 6 numbers, none shared.
      expect(new Set(f.pictures.between.lit).size).toBe(15);
      expect(f.pictures.greens.lit).toHaveLength(w.greens.length);
    }
  });
  it('has nine steps, ending with spins to try', () => {
    expect(STEP_TITLES).toHaveLength(9);
    expect(STEP_TITLES[8]).toBe('Try a spin');
  });
});

describe('the narrated spins', () => {
  it('agree with the bet builder on every pocket of each wheel', () => {
    for (const w of [W, S]) {
      const byPocket = new Map(analyse(trialPattern(100, 500), w).byPocket.map((r) => [r.pocket, r.net]));
      for (const pocket of w.pockets) {
        const said = narrateSpin(w, pocket, 100, 500);
        expect([pocket, said.net]).toEqual([pocket, byPocket.get(pocket)]);
        expect(said.lit[0]).toBe(`straight:${pocket}`);
        expect(said.text).toMatch(said.net > 0 ? /Up \$/ : /Down \$/);
      }
    }
  });
  it('have three results: the number, red, or neither', () => {
    const nets = new Set(W.pockets.map((p) => narrateSpin(W, p, 100, 500).net));
    // 17 is black: $35 won less $5 on red. A red number: $5 won less $1. Anything else: both lost.
    expect([...nets].sort((a, b) => a - b)).toEqual([-600, 400, 3000]);
  });
  it('say what happened in words', () => {
    expect(narrateSpin(W, '17', 100, 500).text).toBe('17, black. The number wins $35; the $5 on red loses. Up $30 on the spin.');
    expect(narrateSpin(W, '3', 100, 500).text).toBe('3, red. Red wins $5; the $1 on 17 loses. Up $4 on the spin.');
    expect(narrateSpin(W, '2', 100, 500).text).toBe('2, black. Both bets lose. Down $6 on the spin.');
    expect(narrateSpin(W, '00', 100, 500).text).toBe('00, green. Both bets lose: red does not win on green. Down $6 on the spin.');
    expect(narrateSpin(W, '3', 100, 500).lit).toEqual(['straight:3', 'red']);
    expect(narrateSpin(W, '17', 100, 500).lit).toEqual(['straight:17', 'straight:17']);
  });
});
