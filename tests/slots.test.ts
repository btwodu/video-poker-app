import { describe, expect, it } from 'vitest';
import { SLOT_GAMES, findGame } from '../src/data';
import { targetPreference } from '../src/games/preference';
import { slotModule } from '../src/slots/registry';
import { isExit, type Inputs, type SlotConfig } from '../src/slots/types';

const game = (id: string) => findGame(id) as SlotConfig;
const evaluate = (id: string, inputs: Inputs, bet = 1, patch: Record<string, number | null> = {}) => {
  const config = { ...game(id), fixed: { ...game(id).fixed, ...patch } };
  return slotModule(config).evaluate(inputs, config, bet);
};

describe('Buffalo Link', () => {
  it('qualifies at 1,375 and passes at 1,374', () => {
    const at = evaluate('buffalo-link', { meter: 1375 });
    expect(at).toMatchObject({ status: 'QUALIFIES', playUntil: 'Free Feature triggers' });
    expect(evaluate('buffalo-link', { meter: 1374 }).status).toBe('PASS');
  });
  it('returns NO RULE when the entry threshold is not sourced', () => {
    expect(evaluate('buffalo-link', { meter: 1799 }, 1, { entry: null }).status).toBe('NO_RULE');
  });
  it('uses a coarse slider with fine steps for the large counter', () => {
    const [meter] = slotModule(game('buffalo-link')).inputs(game('buffalo-link'));
    expect(meter).toMatchObject({ min: 0, max: 1800, step: 1, coarseStep: 10 });
  });
});

describe('Scarab', () => {
  const gold = (spin: number, r1: number, r2: number, r3: number) =>
    evaluate('scarab', { spin, gold_r1: r1, gold_r2: r2, gold_r3: r3 }, 0.75);
  it('needs 2 gold through game 4', () => {
    expect(gold(4, 1, 1, 0)).toMatchObject({ status: 'QUALIFIES', playUntil: 'spin 10 resolves' });
  });
  it('needs 3 gold from game 5', () => {
    expect(gold(5, 1, 1, 0).status).toBe('PASS');
    expect(gold(9, 1, 1, 1).status).toBe('QUALIFIES');
  });
  it('passes on game 10 because the next spin starts a fresh cycle', () => {
    expect(gold(10, 3, 3, 3).status).toBe('PASS');
  });
});

describe('Rich Little Piggies', () => {
  for (const id of ['piggies-meal-ticket', 'piggies-hog-wild']) {
    it(`${id}: Blue 18 qualifies, Blue 17 passes`, () => {
      expect(evaluate(id, { blue_free_spins: 18 }, 3)).toMatchObject({ status: 'QUALIFIES', playUntil: 'Blue triggers' });
      expect(evaluate(id, { blue_free_spins: 17 }, 3).status).toBe('PASS');
    });
    it(`${id}: large jackpots alone do not qualify — Yellow has no sourced rule`, () => {
      expect(evaluate(id, { blue_free_spins: 17, yellow_mini: 500, yellow_minor: 900 }, 3).status).toBe('PASS');
    });
    it(`${id}: shows Mini + Minor as a multiple of the bet, as context only`, () => {
      const lines = slotModule(game(id)).derived!({ yellow_mini: 120, yellow_minor: 180 }, game(id), 3);
      expect(lines[0]).toBe('Mini + Minor: $300.00 = 100.0× bet');
      expect(lines[1]).toContain('tracked only');
    });
  }
  it('supports several theses at once when a cited threshold is added', () => {
    const v = evaluate('piggies-hog-wild', { blue_free_spins: 18, yellow_mini: 120, yellow_minor: 200, red_wild_count: 60 }, 3,
      { yellow_low_pair_entry_multiple: 100, red_entry: 60 });
    expect(v.status === 'QUALIFIES' && v.others).toHaveLength(2);
  });
  it('the two versions have different Red controls', () => {
    const red = (id: string) => slotModule(game(id)).inputs(game(id)).at(-1)!;
    expect(red('piggies-meal-ticket').choices!.map((c) => c.label)).toEqual(['10', '10 + J', '+ Q', '+ K', '+ A', '+ Gold']);
    expect(red('piggies-hog-wild').choices!.map((c) => c.value)).toEqual([15, 30, 45, 60, 75, 100]);
  });
});

describe('exit logic', () => {
  it('after an exit event, a state that no longer qualifies ends the thesis', () => {
    const after = evaluate('piggies-meal-ticket', { blue_free_spins: 9 }, 3);
    expect(isExit(true, after)).toBe(true);
    expect(isExit(false, after)).toBe(false);
    expect(isExit(true, evaluate('piggies-meal-ticket', { blue_free_spins: 20 }, 3))).toBe(false);
    expect(isExit(true, null)).toBe(false);
  });
  it('every game names the event that ends its thesis', () => {
    for (const g of SLOT_GAMES) expect(slotModule(g).exitEvents.length).toBeGreaterThan(0);
  });
});

describe('slot source discipline', () => {
  it('every value an entry rule depends on is sourced and cited', () => {
    for (const g of SLOT_GAMES) {
      expect(g.ruleKeys.length, g.id).toBeGreaterThan(0);
      for (const key of g.ruleKeys) {
        expect(g.fixed[key], `${g.id}.${key}`).not.toBeNull();
        expect(g.source[key], `${g.id}.${key}`).toMatch(/Wizard of Odds/);
      }
    }
  });
  it('slots rise under the state goal and pass under the others', () => {
    for (const g of SLOT_GAMES) {
      expect(targetPreference(g, 'state').level).toBe('preferred');
      expect(targetPreference(g, 'preserve').level).toBe('pass');
    }
  });
});
