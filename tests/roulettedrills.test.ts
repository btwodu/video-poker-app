import { describe, expect, it } from 'vitest';
import { seeded } from '../src/craps/simulate';
import { analyse, spotsFor, wheel, withPayouts, type Wheel } from '../src/roulette/bets';
import { DRILLS, nextQuestion, TYPE_NAMES, type Question } from '../src/roulette/drills';

const double = wheel('double'), single = wheel('single'), triple = wheel('triple');
const many = (drill: Parameters<typeof nextQuestion>[0], w: Wheel, count = 500, seed = 5): Question[] => {
  const random = seeded(seed);
  return Array.from({ length: count }, () => nextQuestion(drill, random, w));
};
const right = (q: Question) => q.choices[q.answer];
const cents = (text: string) => Math.round(Number(text.replace('−', '-').replace(/[$,+]/g, '')) * 100);
/** The bet named in a payout question, and the amount on it. */
function asked(q: Question, w: Wheel) {
  const m = /^You have \$([\d.,]+) on (.+) and it wins\./.exec(q.prompt);
  if (!m) throw new Error(q.prompt);
  const spot = spotsFor(w).find((s) => s.label === m[2]);
  if (!spot) throw new Error(m[2]);
  return { amount: cents(m[1]), spot };
}

describe('roulette drills', () => {
  it('always offer four distinct choices with the answer among them', () => {
    for (const w of [single, double, triple, withPayouts(double, { high: 2 })]) {
      for (const drill of [...DRILLS.map((d) => d.id), 'mixed'] as const) {
        for (const q of many(drill, w, 300)) {
          expect(q.choices).toHaveLength(4);
          expect(new Set(q.choices).size).toBe(4);
          expect(q.answer).toBeGreaterThanOrEqual(0);
          expect(q.answer).toBeLessThan(4);
          expect(q.explain.length).toBeGreaterThan(20);
          expect(q.topic.length).toBeGreaterThan(5);
          expect(q.choices.map(cents)).toEqual([...q.choices.map(cents)].sort((a, b) => a - b));
        }
      }
    }
  });
  it('repeat for the same seed', () => {
    expect(many('mixed', double, 50, 9)).toEqual(many('mixed', double, 50, 9));
    expect(many('mixed', double, 50, 9)).not.toEqual(many('mixed', double, 50, 10));
  });
  it('pay a winning bet its price, and return the bet on top', () => {
    for (const q of many('payout', double)) { const { amount, spot } = asked(q, double); expect(cents(right(q))).toBe(amount * spot.pays); }
    for (const q of many('total', double)) {
      const { amount, spot } = asked(q, double);
      expect(cents(right(q))).toBe(amount * (spot.pays + 1));
      expect(q.explain).toContain(`pays ${spot.pays + 1} for 1`);
      // The win alone is always offered as a wrong answer when it differs.
      expect(q.choices.map(cents)).toContain(amount * spot.pays);
    }
  });
  it('cover every kind of bet the wheel has', () => {
    const topics = new Set(many('payout', double, 800).map((q) => q.topic));
    for (const type of new Set(spotsFor(double).map((s) => s.type))) expect(topics).toContain(`${TYPE_NAMES[type]}: what it wins`);
    expect(topics).toContain('Top line: what it wins');
    expect(new Set(many('payout', single, 800).map((q) => q.topic))).not.toContain('Top line: what it wins');
  });
  it('use a changed payout when the machine pays differently', () => {
    const w = withPayouts(double, { high: 2 });
    const q = many('payout', w, 2000).find((x) => x.prompt.includes(' on 19–36 '));
    if (!q) throw new Error('no 19–36 question');
    expect(cents(right(q))).toBe(asked(q, w).amount * 2);
  });
  it('work out a whole spin from every bet on it', () => {
    const qs = many('net', double, 600);
    for (const q of qs) {
      const net = analyse(q.bets!, double).byPocket.find((r) => r.pocket === q.pocket)!.net;
      expect(cents(right(q))).toBe(net);
      expect(Object.keys(q.bets!).length).toBeGreaterThanOrEqual(2);
      expect(Object.keys(q.bets!).length).toBeLessThanOrEqual(4);
      expect(q.prompt).toContain(`lands on ${q.pocket}.`);
    }
    const topics = new Set(qs.map((q) => q.topic));
    expect(topics).toContain('Whole spin: wins and losses');
    expect(topics).toContain('Whole spin: every bet loses');
    // Most questions mix a win with a loss.
    expect(qs.filter((q) => q.topic === 'Whole spin: wins and losses').length).toBeGreaterThan(300);
  });
  it('mix all three drills', () => {
    expect(new Set(many('mixed', double, 200).map((q) => q.drill))).toEqual(new Set(['payout', 'total', 'net']));
  });
});
