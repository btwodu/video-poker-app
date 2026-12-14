import { describe, expect, it } from 'vitest';
import { allBets, defaultRules, oddsPreset, type TableRules } from '../src/craps/bets';
import { DRILLS, nextQuestion, type Question } from '../src/craps/drills';
import { toNumber } from '../src/craps/frac';
import { seeded } from '../src/craps/simulate';
import { onTable, rollTable } from '../src/craps/table';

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
  it('know the payouts of the rest of the practice table', () => {
    const qs = many('payout', rules(), 4000);
    expect(right(find(qs, '$12 on the big 6'))).toBe('$12');
    expect(find(qs, '$12 on the big 6').explain).toContain('would have paid 7 to 6: $14');
    expect(right(find(qs, '$20 on the pass line, with no odds'))).toBe('$20');
    expect(right(find(qs, "$10 on don't pass, with no odds"))).toBe('$10');
    // Horn: $1 on each number. An 11 pays 15 and the other three dollars lose.
    expect(right(find(qs, '$4 on the horn, $1 on each of 2, 3, 11 and 12, and an 11 rolls'))).toBe('$12');
    expect(right(find(qs, '$4 on the horn, $1 on each of 2, 3, 11 and 12, and a 12 rolls'))).toBe('$27');
    expect(right(find(qs, '$20 on the horn, $5 on each of 2, 3, 11 and 12, and a 3 rolls'))).toBe('$60');
    // Buy bets: 2 to 1, with the commission either already paid or taken from the win.
    const upfront = find(many('payout', rules({ buyCommission: 'upfront' }), 4000), '$40 buying the 4');
    expect(upfront.prompt).toContain('You paid the 5% commission when you made the bet');
    expect(right(upfront)).toBe('$80');
    const onWin = find(many('payout', rules({ buyCommission: 'onWin' }), 4000), '$40 buying the 4');
    expect(onWin.prompt).toContain('takes the 5% commission out of a win');
    expect(right(onWin)).toBe('$78');
    expect(new Set(qs.map((q) => q.topic))).toEqual(new Set([
      'Place 6 and 8', 'Place 5 and 9', 'Place 4 and 10', 'Odds on 6 and 8', 'Odds on 5 and 9', 'Odds on 4 and 10', 'Laying odds',
      'Field', 'Hardways', 'One-roll propositions', 'Line bets', 'Big 6 and 8', 'Buy bets', 'Horn',
    ]));
  });
  it('work out a whole roll from the table itself', () => {
    const cents = (text: string) => Math.round(Number(text.replace('−', '-').replace(/[$,+]/g, '')) * 100);
    for (const r of [rules(), rules({ minimumCents: 500, oddsMultiples: oddsPreset('none') }), rules({ minimumCents: 2500, field12: 3 })]) {
      const qs = many('roll', r, 600);
      for (const q of qs) {
        const rolled = rollTable(q.table!, q.dice![0], q.dice![1], r);
        const net = rolled.credit + onTable(rolled.table) - onTable(q.table!);
        expect(cents(right(q))).toBe(net);
        // The same figure, counted bet by bet.
        const settled = rolled.resolutions.filter((x) => x.outcome === 'win' || x.outcome === 'lose');
        expect(settled.reduce((t, x) => t + x.paid - x.lost, 0)).toBe(net);
        expect(settled.length).toBeGreaterThan(0);
        expect(q.table!.bets.length).toBeGreaterThanOrEqual(2);
        expect(q.table!.bets.length).toBeLessThanOrEqual(4);
        expect(q.choices.map(cents)).toEqual([...q.choices.map(cents)].sort((a, b) => a - b));
        expect(q.explain).toContain(`Result: ${right(q)}.`);
      }
      expect(new Set(qs.map((q) => q.topic))).toEqual(new Set(['Whole roll: seven out', 'Whole roll: the point is made', 'Whole roll: another number']));
    }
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
