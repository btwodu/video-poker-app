import { describe, expect, it } from 'vitest';
import { SLOT_GAMES, findGame } from '../src/data';
import { targetPreference } from '../src/games/preference';
import { slotModule } from '../src/slots/registry';
import { applyIdentity, currentAnswer, identityFor } from '../src/slots/identity';
import { applyTuning, isTuned, setParam, tuningFor } from '../src/slots/tuning';
import { isExit, type Inputs, type SlotConfig, type Tuning } from '../src/slots/types';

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
        expect(g.source[key], `${g.id}.${key}`).toMatch(/Wizard of Odds: ".*Checked on the live page 2026-11-28/);
      }
    }
  });
  it('slots rise under the state goal and pass under the others', () => {
    for (const g of SLOT_GAMES) {
      // One step lower where the source itself hedges: Cash Falls ("no promises") and Piggies (divided player opinion).
      const hedged = ['cash-falls', 'piggies-meal-ticket', 'piggies-hog-wild'].includes(g.id);
      expect(targetPreference(g, 'state').level).toBe(hedged ? 'good' : 'preferred');
      expect(targetPreference(g, 'preserve').level).toBe('pass');
    }
  });
});

describe('Tune rules', () => {
  const run = (id: string, tuning: Tuning, inputs: Inputs, bet = 3) => {
    const config = applyTuning(game(id), tuning);
    return slotModule(config).evaluate(inputs, config, bet);
  };

  it('Buffalo: an override changes the verdict, is labelled, and can be reset', () => {
    const buffalo = game('buffalo-link');
    let t: Tuning = setParam({}, buffalo, 'entry', 1450, 'bank C test');
    expect(run('buffalo-link', t, { meter: 1400 }).status).toBe('PASS');
    expect(applyTuning(buffalo, t).source.entry).toMatch(/^Your override \(v1, .*\): bank C test$/);
    expect(isTuned(t, 'buffalo-link')).toBe(true);
    t = setParam(t, buffalo, 'entry', undefined, '');
    expect(run('buffalo-link', t, { meter: 1400 }).status).toBe('QUALIFIES');
    expect(isTuned(t, 'buffalo-link')).toBe(false);
    expect(applyTuning(buffalo, t).source.entry).toMatch(/Wizard of Odds/);
    expect(tuningFor(t, 'buffalo-link')).toMatchObject({ version: 2 });
    expect(tuningFor(t, 'buffalo-link').history.map((h) => [h.from, h.to, h.note])).toEqual([[1375, 1450, 'bank C test'], [1450, 1375, '']]);
  });

  it('a change that leaves the value as it was is not recorded', () => {
    const buffalo = game('buffalo-link');
    expect(setParam({}, buffalo, 'entry', 1375, 'no-op')).toEqual({});
    const t = setParam({}, buffalo, 'entry', 1450, '');
    expect(setParam(t, buffalo, 'entry', 1450, 'again')).toBe(t);
  });

  it('Hog Wild: dormant Yellow and Red theses can be switched on and off', () => {
    const hog = game('piggies-hog-wild');
    const state = { blue_free_spins: 17, yellow_mini: 120, yellow_minor: 200, red_wild_count: 15 };
    expect(run('piggies-hog-wild', {}, state).status).toBe('PASS');

    let t = setParam({}, hog, 'yellow_low_pair_entry_multiple', 100, '');
    expect(run('piggies-hog-wild', t, state)).toMatchObject({ status: 'QUALIFIES', playUntil: 'Yellow triggers' });
    const both = run('piggies-hog-wild', t, { ...state, blue_free_spins: 18 });
    expect(both).toMatchObject({ status: 'QUALIFIES', playUntil: 'Blue triggers' });
    expect(both.status === 'QUALIFIES' && both.others).toHaveLength(1);

    t = setParam(t, hog, 'yellow_low_pair_entry_multiple', null, '');
    t = setParam(t, hog, 'red_entry', 60, '');
    expect(run('piggies-hog-wild', t, { ...state, red_wild_count: 60 })).toMatchObject({ status: 'QUALIFIES', playUntil: 'Red triggers' });
    t = setParam(t, hog, 'red_entry', null, '');
    expect(run('piggies-hog-wild', t, { ...state, red_wild_count: 60 }).status).toBe('PASS');
    expect(tuningFor(t, 'piggies-hog-wild').version).toBe(4);
  });

  it('tuning one game leaves the others on their sourced rules', () => {
    const t = setParam({}, game('buffalo-link'), 'entry', 1000, '');
    expect(applyTuning(game('scarab'), t)).toBe(game('scarab'));
  });

  it('only strategy parameters are tunable, never the physics of the game', () => {
    for (const g of SLOT_GAMES) {
      const keys = (g.tunable ?? []).map((p) => p.key);
      expect(keys.length, g.id).toBeGreaterThan(0);
      for (const fixed of ['terminal', 'reset', 'cycle_length', 'blue_reset', 'blue_max', 'red_max']) expect(keys).not.toContain(fixed);
    }
  });
});

describe('Confirm the cabinet', () => {
  const scarabGame = game('scarab');
  it('Scarab: the bet-scope answer sets a fixed value; unanswered leaves it unknown', () => {
    expect(applyIdentity(scarabGame, {})).toBe(scarabGame);
    expect(scarabGame.fixed.state_per_bet).toBeNull();
    expect(applyIdentity(scarabGame, { scarab_state_scope: 'Yes' }).fixed.state_per_bet).toBe(true);
    expect(applyIdentity(scarabGame, { scarab_state_scope: 'No' }).fixed.state_per_bet).toBe(false);
    const lines = (answer: string) => slotModule(scarabGame).fixedPanel(applyIdentity(scarabGame, { scarab_state_scope: answer }), 0.75).join(' ');
    expect(lines('No')).toContain('shared across bets');
    expect(lines('Yes')).toContain('kept per bet');
  });
  it('an answer never changes the entry rule itself', () => {
    const answered = applyIdentity(scarabGame, { scarab_state_scope: 'No' });
    for (const key of scarabGame.ruleKeys) expect(answered.fixed[key]).toBe(scarabGame.fixed[key]);
  });
  it('Piggies: the version question switches between the two games and is answered by the open one', () => {
    const meal = game('piggies-meal-ticket'), hog = game('piggies-hog-wild');
    const question = meal.identify![0];
    expect(question.options.map((o) => o.selects)).toEqual(['piggies-meal-ticket', 'piggies-hog-wild']);
    for (const o of question.options) expect(findGame(o.selects!), o.selects).toBeDefined();
    // A stale stored answer does not win over the game that is actually open.
    expect(currentAnswer(hog, hog.identify![0], { piggies_version: 'Meal Ticket' })).toBe('Hog Wild');
    expect(identityFor(meal, {})).toEqual({ piggies_version: 'Meal Ticket' });
  });
  it('only the answers that belong to a game are logged with it', () => {
    expect(identityFor(scarabGame, { scarab_state_scope: 'Yes', piggies_version: 'Hog Wild' })).toEqual({ scarab_state_scope: 'Yes' });
    expect(identityFor(game('buffalo-link'), { scarab_state_scope: 'Yes' })).toEqual({});
  });
  it('tuning is applied after the cabinet answers', () => {
    const t = setParam({}, scarabGame, 'late_min_gold', 2, '');
    const config = applyTuning(applyIdentity(scarabGame, { scarab_state_scope: 'No' }), t);
    expect(config.fixed).toMatchObject({ state_per_bet: false, late_min_gold: 2 });
  });
});

describe('Buffalo Ascension', () => {
  it('qualifies at 3,136 ways and passes at 3,135', () => {
    expect(evaluate('buffalo-ascension', { ways: 3136 })).toMatchObject({ status: 'QUALIFIES', playUntil: 'the ways count drops below 3,136' });
    expect(evaluate('buffalo-ascension', { ways: 3135 }).status).toBe('PASS');
  });
  it('a Super Stampede answer lowers the play point to 2,688', () => {
    const config = applyIdentity(game('buffalo-ascension'), { ascension_super_stampede: 'Yes' });
    expect(slotModule(config).evaluate({ ways: 2688 }, config, 1).status).toBe('QUALIFIES');
    expect(evaluate('buffalo-ascension', { ways: 2688 }).status).toBe('PASS');
    const back = applyIdentity(game('buffalo-ascension'), { ascension_super_stampede: 'No' });
    expect(back.fixed.entry_ways).toBe(3136);
  });
  it('after a reel reset, a lower count ends the thesis', () => {
    expect(isExit(true, evaluate('buffalo-ascension', { ways: 1792 }))).toBe(true);
  });
});

describe('Cash Falls', () => {
  it('qualifies only when a reel is one coin short', () => {
    expect(evaluate('cash-falls', { missing: 1 })).toMatchObject({ status: 'QUALIFIES', playUntil: 'that reel fills or its coins drop off' });
    expect(evaluate('cash-falls', { missing: 2 }).status).toBe('PASS');
    expect(evaluate('cash-falls', { missing: 4 }).status).toBe('PASS');
  });
  it('uses one-tap buttons for the small range', () => {
    expect(slotModule(game('cash-falls')).inputs(game('cash-falls'))[0].choices).toHaveLength(4);
  });
});

describe('titles added from research were checked on the live page', () => {
  it('quotes the rule, dates the check, and says the exit event is the app\'s own', () => {
    for (const id of ['buffalo-ascension', 'cash-falls']) {
      const g = game(id);
      expect(g.source[g.ruleKeys[0]]).toMatch(/Wizard of Odds: ".*Checked on the live page 2026-11-28/);
      expect(g.source[g.ruleKeys[0]]).not.toMatch(/Search extract/);
      expect(g.origin).toMatch(/gives no stopping rule/);
    }
  });
  it('Buffalo Ascension: the ways range follows from the published reel heights', () => {
    const g = game('buffalo-ascension');
    expect(g.fixed.ways_min).toBe(4 * 4 * 4 * 4 * 4);
    expect(g.fixed.ways_max).toBe(4 * 7 * 7 * 7 * 4);
    expect(g.fixed.entry_ways).toBe(4 * 7 * 7 * 4 * 4); // e.g. two reels at 7 and one at 4
    expect(g.fixed.state_per_bet).toBe(true);
  });
  it('Cash Falls shows the published exceptions as context, not as a rule', () => {
    const g = game('cash-falls');
    expect(slotModule(g).fixedPanel(g, 1).join(' ')).toMatch(/Published exceptions, for judgement only/);
    expect(evaluate('cash-falls', { missing: 2 }).status).toBe('PASS');
  });
});
