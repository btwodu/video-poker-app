import { describe, expect, it } from 'vitest';
import { fracText, percent, toNumber } from '../src/craps/frac';
import { DOT_MODES, modeOf, spotPoint, spotRect, VIEW } from '../src/roulette/layout';
import { sessionRisk } from '../src/roulette/session';
import { addSaved, cleanPattern, playWheel } from '../src/roulette/storage';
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

describe('session risk', () => {
  const dozens: Pattern = { 'dozen:1': 1000, 'dozen:2': 1000 };
  it('repeats for the same inputs and needs a pattern', () => {
    expect(sessionRisk(dozens, double, 20000, 50, 500)).toEqual(sessionRisk(dozens, double, 20000, 50, 500));
    expect(sessionRisk({}, double, 20000, 50, 500)).toBeNull();
  });
  it('gives the exact cost of the full session', () => {
    expect(sessionRisk(dozens, double, 20000, 50, 200)?.fullCost).toBeCloseTo(50 * 2000 / 19, 6);
  });
  it('never busts with a bankroll that covers every spin, and always does with one too small to bet', () => {
    expect(sessionRisk(dozens, double, 2000 * 50, 50, 500)?.bustChance).toBe(0);
    const none = sessionRisk(dozens, double, 1500, 50, 500)!;
    expect(none.bustChance).toBe(1);
    expect(none.spins).toBe(0);
    expect(none.median).toBe(0);
  });
  it('a smaller bankroll runs out more often, and the average result matches the cost', () => {
    const small = sessionRisk(dozens, double, 10000, 100, 4000)!;
    const large = sessionRisk(dozens, double, 40000, 100, 4000)!;
    expect(small.bustChance).toBeGreaterThan(large.bustChance + 0.1);
    expect(small.p10).toBeGreaterThanOrEqual(-10000);
    // A long-shot pattern swings far more than an even-money one at the same total.
    const straight = sessionRisk({ 'straight:17': 2000 }, double, 1_000_000, 100, 4000)!;
    const red = sessionRisk({ red: 2000 }, double, 1_000_000, 100, 4000)!;
    expect(straight.p90 - straight.p10).toBeGreaterThan(3 * (red.p90 - red.p10));
    expect(Math.abs(red.median + red.fullCost)).toBeLessThan(3000);
  });
});

describe('saved patterns', () => {
  it('adds newest first, replaces the same name and caps the list', () => {
    let list = addSaved([], ' Two dozens ', 'double', { 'dozen:1': 1000, nonsense: 5 }, 'a');
    expect(list).toEqual([{ id: 'a', name: 'Two dozens', wheelId: 'double', pattern: { 'dozen:1': 1000 } }]);
    list = addSaved(list, 'Other', 'single', { red: 500 }, 'b');
    list = addSaved(list, 'two DOZENS', 'double', { 'dozen:2': 1000 }, 'c');
    expect(list.map((p) => p.id)).toEqual(['c', 'b']);
    for (let i = 0; i < 20; i++) list = addSaved(list, `P${i}`, 'double', { red: 100 }, `x${i}`);
    expect(list).toHaveLength(12);
    expect(addSaved([], '   ', 'double', { red: 100 }, 'z')[0].name).toBe('Pattern');
  });
});

describe('a machine that pays 19-36 differently', () => {
  it('changes only that bet', () => {
    const odd = playWheel('double', 2);
    expect(playWheel('double', 1)).toBe(double);
    expect(findSpot(odd, 'high')?.pays).toBe(2);
    expect(findSpot(odd, 'low')?.pays).toBe(1);
    expect(findSpot(double, 'high')?.pays).toBe(1);
    // 18 pockets at 2 to 1: the player would be ahead by 16/38 of the bet.
    expect(fracText(spotMath(findSpot(odd, 'high')!, odd).edge)).toBe('-8/19');
    expect(fracText(spotMath(findSpot(odd, 'red')!, odd).edge)).toBe('1/19');
  });
  it('feeds through to a pattern', () => {
    const odd = playWheel('double', 2);
    const pattern: Pattern = { 'dozen:1': 1000, 'dozen:2': 1000, 'corner:25-26-28-29': 100, 'corner:32-33-35-36': 100, 'split:0-00': 100, high: 100 };
    const a = analyse(pattern, odd);
    expect(a.groups.map((g) => [g.net, g.pockets.length])).toEqual([[900, 6], [600, 18], [-600, 2], [-1200, 8], [-2100, 4]]);
    // $1 more on the 18 high numbers: the average cost falls from 2400/19 to 2400/19 - 1800/38.
    expect(toNumber(a.ev)).toBeCloseTo(-2400 / 19 + 1800 / 38, 9);
    expect(addSaved([], 'x', 'double', pattern, 'a', 2)[0].highPays).toBe(2);
    expect(addSaved([], 'x', 'double', pattern, 'a')[0].highPays).toBeUndefined();
  });
});
