import { describe, expect, it } from 'vitest';
import { allBets, defaultRules, oddsPreset, type TableRules } from '../src/craps/bets';
import { DRILLS, nextQuestion, type Question } from '../src/craps/drills';
import { toNumber } from '../src/craps/frac';
import { seeded } from '../src/craps/simulate';

const rules = (over: Partial<TableRules> = {}): TableRules => ({ ...defaultRules(), ...over });
const many = (drill: Parameters<typeof nextQuestion>[0], r: TableRules, count = 400, seed = 11): Question[] => {
  const random = seeded(seed);
  return Array.from({ length: count }, () => nextQuestion(drill, random, r));
};
const right = (q: Question) => q.choices[q.answer];
const find = (qs: Question[], text: string) => { const q = qs.find((x) => x.prompt.includes(text)); if (!q) throw new Error(text); return q; };

describe('craps drills', () => {
  it('always offer distinct choices with the answer among them', () => {
    for (const r of [rules(), rules({ oddsMultiples: oddsPreset('none'), field12: 3, minimumCents: 500 }), rules({ oddsMultiples: oddsPreset('10x'), minimumCents: 2500 })]) {
      for (const drill of [...DRILLS.map((d) => d.id), 'mixed'] as const) {
        for (const q of many(drill, r, 300)) {
          expect(new Set(q.choices).size).toBe(q.choices.length);
          expect(q.choices.length).toBe(q.drill === 'cheaper' ? 3 : 4);
          expect(q.answer).toBeGreaterThanOrEqual(0);
          expect(q.answer).toBeLessThan(q.choices.length);
          expect(q.explain.length).toBeGreaterThan(10);
          expect(q.topic.length).toBeGreaterThan(3);
        }
      }
    }
  });
  it('repeat for the same seed', () => {
    expect(many('mixed', rules(), 50, 3)).toEqual(many('mixed', rules(), 50, 3));
  });
  it('know the payouts', () => {
    const qs = many('payout', rules(), 3000);
    expect(right(find(qs, '$12 placed on the 6'))).toBe('$14');
    expect(right(find(qs, '$10 placed on the 5'))).toBe('$14');
    expect(right(find(qs, '$25 placed on the 10'))).toBe('$45');
    expect(right(find(qs, 'The point is 4. You have $20 in odds behind the pass line'))).toBe('$40');
    expect(right(find(qs, 'The point is 9. You have $20 in odds behind the pass line'))).toBe('$30');
    expect(right(find(qs, 'The point is 8. You have $25 in odds behind the pass line'))).toBe('$30');
    expect(right(find(qs, 'The point is 10. You have laid $20'))).toBe('$10');
    expect(right(find(qs, 'The point is 6. You have laid $60'))).toBe('$50');
    expect(right(find(qs, '$5 on the hard 8'))).toBe('$45');
    expect(right(find(qs, '$5 on yo'))).toBe('$75');
    expect(right(find(qs, '$10 on the field and a 12 rolls'))).toBe('$20');
    expect(right(find(many('payout', rules({ field12: 3 }), 3000), '$10 on the field and a 12 rolls'))).toBe('$30');
  });
  it('know full odds for the table', () => {
    const qs = many('odds', rules(), 2000);
    expect(right(find(qs, '$10 on the pass line and the point is 4'))).toBe('$30');
    expect(right(find(qs, '$10 on the pass line and the point is 9'))).toBe('$40');
    expect(right(find(qs, '$20 on the pass line and the point is 6'))).toBe('$100');
    expect(right(find(qs, "$10 on don't pass and the point is 4"))).toBe('$60');
    expect(right(find(qs, "$10 on don't pass and the point is 5"))).toBe('$60');
    expect(right(find(qs, "$10 on don't pass and the point is 8"))).toBe('$60');
    // A table with no odds still gets questions, on the default multiples.
    expect(many('odds', rules({ oddsMultiples: oddsPreset('none') }), 20)).toHaveLength(20);
  });
  it('pick the bet with the lowest house edge', () => {
    const edges = new Map(allBets(rules()).map((b) => [b.name, toNumber(b.edge)]));
    for (const q of many('cheaper', rules(), 500)) {
      const lowest = Math.min(...q.choices.map((c) => edges.get(c) as number));
      expect(edges.get(right(q))).toBe(lowest);
    }
  });
});
