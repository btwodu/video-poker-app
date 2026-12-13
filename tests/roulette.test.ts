import { describe, expect, it } from 'vitest';
import { fracText, percent, toNumber } from '../src/craps/frac';
import { DOT_MODES, modeOf, spotPoint, spotRect, VIEW } from '../src/roulette/layout';
import { cleanPattern } from '../src/roulette/storage';
import { analyse, colourOf, columnOf, DEFAULT_WHEEL, findSpot, remarks, rowOf, spotMath, spotsFor, wheel, WHEELS, type Pattern } from '../src/roulette/bets';

const single = wheel('single'), double = wheel('double'), triple = wheel('triple');
const count = (w: typeof double, type: string) => spotsFor(w).filter((s) => s.type === type).length;
const edge = (w: typeof double, id: string) => { const s = findSpot(w, id); if (!s) throw new Error(id); return fracText(spotMath(s, w).edge); };

describe('wheels', () => {
  it('have 37, 38 and 39 pockets', () => {
    expect(WHEELS.map((w) => w.pockets.length)).toEqual([37, 38, 39]);
    expect(DEFAULT_WHEEL).toBe('double');
    expect(() => wheel('quad')).toThrow();
  });
  it('colour and place the numbers as on the felt', () => {
    expect(['0', '00', '1', '2', '17', '18', '36'].map(colourOf)).toEqual(['green', 'green', 'red', 'black', 'black', 'red', 'red']);
    expect(double.pockets.filter((p) => colourOf(p) === 'red')).toHaveLength(18);
    expect(double.pockets.filter((p) => colourOf(p) === 'black')).toHaveLength(18);
    expect([rowOf(1), rowOf(3), rowOf(4), rowOf(36)]).toEqual([1, 1, 2, 12]);
    expect([columnOf(1), columnOf(2), columnOf(3), columnOf(34)]).toEqual([1, 2, 3, 1]);
  });
});

describe('bets', () => {
  it('lists every bet on the layout', () => {
    // Splits: 24 side by side and 33 one above the other, plus those touching a green pocket.
    expect([count(single, 'straight'), count(double, 'straight'), count(triple, 'straight')]).toEqual([37, 38, 39]);
    expect([count(single, 'split'), count(double, 'split'), count(triple, 'split')]).toEqual([60, 62, 57]);
    expect(count(double, 'street')).toBe(12);
    expect(count(double, 'corner')).toBe(22);
    expect(count(double, 'sixLine')).toBe(11);
    expect([count(single, 'trio'), count(double, 'trio')]).toEqual([2, 3]);
    expect([count(single, 'firstFour'), count(double, 'firstFour')]).toEqual([1, 0]);
    expect([count(single, 'basket'), count(double, 'basket')]).toEqual([0, 1]);
    expect(count(double, 'dozen') + count(double, 'column') + count(double, 'evenMoney')).toBe(12);
    const ids = spotsFor(double).map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('covers the right pockets', () => {
    expect(findSpot(double, 'corner:25-26-28-29')?.pockets).toEqual(['25', '26', '28', '29']);
    expect(findSpot(double, 'corner:33-34-36-37')).toBeUndefined();
    expect(findSpot(double, 'split:3-4')).toBeUndefined();
    expect(findSpot(double, 'split:0-00')?.pays).toBe(17);
    expect(findSpot(single, 'split:0-00')).toBeUndefined();
    expect(findSpot(double, 'column:3')?.pockets).toEqual(['3', '6', '9', '12', '15', '18', '21', '24', '27', '30', '33', '36']);
    expect(findSpot(double, 'dozen:2')?.pockets[0]).toBe('13');
    expect(findSpot(double, 'high')?.pockets).toHaveLength(18);
  });
  it('has one house edge per wheel: 1/37, 1/19 and 1/13', () => {
    for (const s of spotsFor(single)) expect(fracText(spotMath(s, single).edge)).toBe('1/37');
    for (const s of spotsFor(double)) expect(fracText(spotMath(s, double).edge)).toBe(s.type === 'basket' ? '3/38' : '1/19');
    for (const s of spotsFor(triple)) expect(fracText(spotMath(s, triple).edge)).toBe('1/13');
    expect(percent(spotMath(findSpot(double, 'red')!, double).edge)).toBe('5.26%');
    expect(percent(spotMath(findSpot(double, 'basket:0-00-1-2-3')!, double).edge)).toBe('7.89%');
    expect(edge(double, 'straight:17')).toBe('1/19');
    expect(fracText(spotMath(findSpot(double, 'dozen:1')!, double).win)).toBe('6/19');
  });
});

describe('a pattern of bets', () => {
  // Two dozens at $10, two corners in the third dozen and the green split at $1.
  const first: Pattern = { 'dozen:1': 1000, 'dozen:2': 1000, 'corner:25-26-28-29': 100, 'corner:32-33-35-36': 100, 'split:0-00': 100 };

  it('gives the result on every pocket', () => {
    const a = analyse(first, double);
    expect(a.total).toBe(2300);
    expect(a.groups.map((g) => [g.net, g.pockets.length])).toEqual([[700, 24], [-500, 2], [-1400, 8], [-2300, 4]]);
    expect(a.groups[3].pockets).toEqual(['27', '30', '31', '34']);
    expect(fracText(a.win)).toBe('12/19');
    expect(fracText(a.lose)).toBe('7/19');
    expect(fracText(a.ev)).toBe('-2300/19');
    expect(fracText(a.edge)).toBe('1/19');
    expect(a.best).toBe(700);
    expect(a.worst).toBe(-2300);
    expect(a.covered).toBe(34);
    expect(a.byPocket).toHaveLength(38);
    expect(a.unknown).toEqual([]);
  });
  it('adding 19-36 at even money raises the cost and adds no winning pockets', () => {
    const a = analyse({ ...first, high: 100 }, double);
    expect(a.total).toBe(2400);
    expect(a.groups.map((g) => [g.net, g.pockets.length])).toEqual([[800, 6], [600, 18], [-600, 2], [-1300, 8], [-2200, 4]]);
    expect(fracText(a.win)).toBe('12/19');
    expect(toNumber(a.ev)).toBeCloseTo(-2400 / 19, 9);
    expect(fracText(a.edge)).toBe('1/19');
  });
  it('costs the house edge times the total, however it is arranged', () => {
    const patterns: Pattern[] = [
      { 'straight:17': 500 }, { red: 2500, 'column:2': 1000, 'street:4-5-6': 300 },
      { 'sixLine:1-2-3-4-5-6': 600, 'split:0-00': 200, odd: 1500, 'dozen:3': 700 },
    ];
    for (const p of patterns) {
      const a = analyse(p, double);
      expect(toNumber(a.ev)).toBeCloseTo(-a.total / 19, 9);
      // On the triple-zero wheel the green split is not offered, so compare the bets it does have.
      const t = analyse(p, triple);
      expect(toNumber(t.ev)).toBeCloseTo(-t.total / 13, 9);
    }
    // The same money on a single-zero wheel costs about half as much.
    expect(fracText(analyse({ red: 2500, 'column:2': 1000 }, single).edge)).toBe('1/37');
  });
  it('handles an empty pattern and bets the wheel does not have', () => {
    const empty = analyse({}, double);
    expect(empty.total).toBe(0);
    expect(fracText(empty.edge)).toBe('0');
    expect(empty.groups).toHaveLength(1);
    const moved = analyse({ 'split:0-00': 100, red: 500 }, single);
    expect(moved.unknown).toEqual(['split:0-00']);
    expect(moved.total).toBe(500);
  });
  it('measures the swing of one spin', () => {
    // $10 on red: wins $10 on 18 pockets, loses $10 on 20.
    const a = analyse({ red: 1000 }, double);
    expect(a.sd).toBeCloseTo(1000 * Math.sqrt(1 - (1 / 19) ** 2), 6);
    expect(analyse({ 'straight:17': 1000 }, double).sd).toBeGreaterThan(5 * a.sd);
  });
});

describe('remarks', () => {
  it('point out bets that cancel or duplicate', () => {
    expect(remarks({ red: 500, black: 500 }, double)[0]).toMatch(/Red and black cancel each other/);
    expect(remarks({ 'dozen:1': 500, 'dozen:2': 500, 'dozen:3': 500 }, double)).toHaveLength(1);
    expect(remarks({ 'dozen:1': 500, 'dozen:2': 500, 'dozen:3': 500, 'split:0-00': 100 }, double).join(' ')).toMatch(/All three dozens[\s\S]*Every pocket is covered/);
    expect(remarks({ 'basket:0-00-1-2-3': 500 }, double)[0]).toMatch(/higher house edge/);
    expect(remarks({ 'dozen:1': 1000, 'dozen:2': 1000 }, double)).toEqual([]);
    expect(remarks({ low: 500, high: 500 }, single)[0]).toMatch(/both lose on the green pocket/);
  });
});

describe('the drawn layout', () => {
  it('gives every bet exactly one place, inside the drawing, with no two in the same spot', () => {
    for (const w of [single, double, triple]) {
      const seen = new Map<string, string>();
      for (const s of spotsFor(w)) {
        const r = spotRect(s, w), p = spotPoint(s, w);
        expect(Boolean(r) !== Boolean(p)).toBe(true);
        const centre = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : p!;
        expect(centre.x).toBeGreaterThan(0);
        expect(centre.x).toBeLessThan(VIEW.w);
        expect(centre.y).toBeGreaterThan(0);
        expect(centre.y).toBeLessThan(VIEW.h);
        // Dots only share the screen with dots of the same kind, so only those must not collide.
        const key = `${r ? 'box' : modeOf(s)}:${centre.x},${centre.y}`;
        expect(seen.get(key)).toBeUndefined();
        seen.set(key, s.id);
      }
    }
  });
  it('keeps dots of one kind far enough apart to tap', () => {
    for (const mode of DOT_MODES.map((m) => m.id).filter((m) => m !== 'number')) {
      const points = spotsFor(double).filter((s) => modeOf(s) === mode).map((s) => spotPoint(s, double)!);
      for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
        expect(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y)).toBeGreaterThanOrEqual(20);
      }
    }
  });
  it('drops bets a wheel does not have', () => {
    expect(cleanPattern({ 'split:0-00': 100, red: 500, nonsense: 100, 'dozen:1': 0 }, 'single')).toEqual({ red: 500 });
    expect(cleanPattern({ 'split:0-00': 100, red: 500 }, 'double')).toEqual({ 'split:0-00': 100, red: 500 });
  });
});
