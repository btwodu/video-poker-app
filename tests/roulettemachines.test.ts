// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import config from '../src/data/roulette.json';
import { analyse, findSpot, wheel } from '../src/roulette/bets';
import { losingRun, compareProgressions } from '../src/roulette/progressions';
import { settleSpin } from '../src/roulette/practice';
import {
  DEFAULT_MACHINE, loadBuilder, loadMachine, loadSystems, loadTable, machineById, MACHINES, saveBuilder, saveMachine, saveSystems, saveTable,
} from '../src/roulette/storage';

const W = wheel('double');
const standard = machineById('standard'), low = machineById('low');

describe('the machines', () => {
  it('are the $1 to $100 machine and the 25¢ to $2 machine', () => {
    expect(MACHINES.map((m) => m.id)).toEqual(['standard', 'low']);
    expect(standard.chipsCents).toEqual([100, 500, 2500, 10000]);
    expect(low.chipsCents).toEqual([25, 50, 100, 200]);
    expect(DEFAULT_MACHINE).toBe('standard');
  });
  it('each start from a chip, a base bet and a maximum of their own', () => {
    for (const m of MACHINES) {
      expect(m.chipsCents).toContain(m.defaultChipCents);
      expect(m.chipsCents).toContain(m.defaultBaseCents);
      expect(m.defaultMaxBetCents).toBeGreaterThan(m.defaultBaseCents);
      expect(m.defaultBankrollCents).toBeGreaterThan(m.defaultBaseCents);
      expect([...m.chipsCents].sort((a, b) => a - b)).toEqual(m.chipsCents);
    }
  });
  it('leave the first machine as it was before there was a choice', () => {
    expect(standard.chipsCents).toEqual(config.builder.chipsCents);
    expect(standard.defaultChipCents).toBe(config.builder.defaultChipCents);
    expect(standard.defaultBaseCents).toBe(config.progressions.defaultBaseCents);
    expect(standard.defaultMaxBetCents).toBe(config.progressions.defaultMaxBetCents);
    expect(standard.defaultBankrollCents).toBe(config.builder.defaultBankrollCents);
  });
  it('fall back to the default for an id that is not a machine', () => {
    for (const bad of ['', 'nope', null, 7, undefined]) expect(machineById(bad).id).toBe('standard');
  });
});

describe('the machine in use', () => {
  beforeEach(() => localStorage.clear());
  it('is the first machine until another is chosen, and is remembered', () => {
    expect(loadMachine().id).toBe('standard');
    saveMachine('low');
    expect(loadMachine().id).toBe('low');
    saveMachine('nope');
    expect(loadMachine().id).toBe('standard');
  });
  it('survives a damaged saved value', () => {
    localStorage.setItem('crb.v1.roulette.machine', '{not json');
    expect(loadMachine().id).toBe('standard');
    localStorage.setItem('crb.v1.roulette.machine', '42');
    expect(loadMachine().id).toBe('standard');
  });
});

describe('system settings, kept for each machine', () => {
  beforeEach(() => localStorage.clear());
  it('start from the machine in use', () => {
    expect(loadSystems()).toMatchObject({ baseCents: 500, maxBetCents: 50000, bankrollCents: 20000 });
    saveMachine('low');
    expect(loadSystems()).toMatchObject({ baseCents: 50, maxBetCents: 5000, bankrollCents: 2000 });
  });
  it('do not carry from one machine to the other', () => {
    saveSystems({ ...loadSystems(), baseCents: 2500, maxBetCents: 100000, bankrollCents: 80000, betId: 'black', spins: 200 });
    saveMachine('low');
    expect(loadSystems()).toMatchObject({ baseCents: 50, maxBetCents: 5000, bankrollCents: 2000, betId: 'red', spins: 100 });
    saveSystems({ ...loadSystems(), baseCents: 25, maxBetCents: 2000, bankrollCents: 1900, betId: 'odd' });
    expect(loadSystems()).toMatchObject({ baseCents: 25, maxBetCents: 2000, bankrollCents: 1900, betId: 'odd' });
    saveMachine('standard');
    expect(loadSystems()).toMatchObject({ baseCents: 2500, maxBetCents: 100000, bankrollCents: 80000, betId: 'black', spins: 200 });
  });
  it('keep what was entered before there was a choice of machine', () => {
    // The key and shape the app wrote before this change.
    localStorage.setItem('crb.v1.roulette.systems', JSON.stringify({ betId: 'dozen:2', baseCents: 2500, maxBetCents: 30000, bankrollCents: 45000, spins: 50, targetUnits: 3, lossLimit: 10000, winGoal: 5000 }));
    expect(loadMachine().id).toBe('standard');
    expect(loadSystems()).toEqual({ betId: 'dozen:2', baseCents: 2500, maxBetCents: 30000, bankrollCents: 45000, spins: 50, targetUnits: 3, lossLimit: 10000, winGoal: 5000 });
    expect(loadSystems(low)).toMatchObject({ betId: 'red', baseCents: 50, maxBetCents: 5000 });
  });
  it('replace a base bet the machine has no chip for', () => {
    saveSystems({ ...loadSystems(low), baseCents: 500 }, low);
    expect(loadSystems(low).baseCents).toBe(50);
    saveSystems({ ...loadSystems(standard), baseCents: 25 }, standard);
    expect(loadSystems(standard).baseCents).toBe(500);
  });
  it('can be read and written for a machine that is not the one in use', () => {
    saveSystems({ ...loadSystems(low), bankrollCents: 1234 }, low);
    expect(loadMachine().id).toBe('standard');
    expect(loadSystems().bankrollCents).toBe(20000);
    expect(loadSystems(low).bankrollCents).toBe(1234);
  });
});

describe('the bet builder and practice table on each machine', () => {
  beforeEach(() => localStorage.clear());
  it('use a chip the machine has', () => {
    expect(loadBuilder().chipCents).toBe(100);
    expect(loadTable().chipCents).toBe(100);
    saveBuilder({ ...loadBuilder(), chipCents: 2500 });
    saveTable({ ...loadTable(), chipCents: 10000 });
    expect(loadBuilder().chipCents).toBe(2500);
    expect(loadTable().chipCents).toBe(10000);
    saveMachine('low');
    expect(loadBuilder().chipCents).toBe(25);
    expect(loadTable().chipCents).toBe(25);
    saveBuilder({ ...loadBuilder(), chipCents: 200 });
    expect(loadBuilder().chipCents).toBe(200);
    saveMachine('standard');
    expect(loadBuilder().chipCents).toBe(100);
  });
  it('keep one pattern and one wheel across machines', () => {
    saveBuilder({ ...loadBuilder(), wheelId: 'single', pattern: { red: 500, 'straight:17': 100 } });
    saveMachine('low');
    expect(loadBuilder()).toMatchObject({ wheelId: 'single', pattern: { red: 500, 'straight:17': 100 } });
  });
  it('start a new practice table from the machine\'s base bet and maximum', () => {
    expect(loadTable(low).system).toMatchObject({ base: 50, maxBet: 5000 });
    expect(loadTable(standard).system).toMatchObject({ base: 500, maxBet: 50000 });
  });
});

describe('small chips in the sums', () => {
  const red = findSpot(W, 'red')!;
  it('double plus one at 50¢ is 50¢, $1.50, $3.50, $7.50, $15.50, and five steps take $28.50', () => {
    const run = losingRun('grand', red, W, 50, low.defaultMaxBetCents, 5);
    expect(run.map((r) => r.bet)).toEqual([50, 150, 350, 750, 1550]);
    expect(run.map((r) => r.lostIfLoses)).toEqual([50, 200, 550, 1300, 2850]);
    expect(run.every((r) => !r.overMax)).toBe(true);
    expect(run[4].chance).toBeCloseTo((20 / 38) ** 5, 12);
  });
  it('the same ladder at each chip value needs what the table of bankrolls said', () => {
    const need = (base: number, steps: number) => losingRun('grand', red, W, base, 1e9, steps).at(-1)!.lostIfLoses;
    expect([25, 50, 100, 200, 500].map((b) => need(b, 4))).toEqual([650, 1300, 2600, 5200, 13000]);
    expect([25, 50, 100, 200, 500].map((b) => need(b, 5))).toEqual([1425, 2850, 5700, 11400, 28500]);
  });
  it('the placeholder maximum stops the 50¢ ladder at the seventh bet', () => {
    const run = losingRun('grand', red, W, 50, low.defaultMaxBetCents, 12);
    expect(run.map((r) => r.bet)).toEqual([50, 150, 350, 750, 1550, 3150, 6350]);
    expect(run.at(-1)!.overMax).toBe(true);
  });
  it('every bet settles in whole cents at every chip value', () => {
    for (const chip of low.chipsCents) {
      for (const id of ['straight:17', 'split:2-3', 'street:7-8-9', 'corner:13-14-16-17', 'sixLine:25-26-27-28-29-30', 'dozen:2', 'column:3', 'red', 'dozen:1+dozen:2']) {
        const spot = findSpot(W, id)!;
        expect(spot, id).toBeTruthy();
        const amount = chip * (spot.parts?.length ?? 1);
        for (const row of analyse({ [id]: amount }, W).byPocket) expect(Number.isInteger(row.net), `${id} at ${chip}`).toBe(true);
      }
      expect(settleSpin({ red: chip, 'straight:17': chip }, W, '17').net).toBe(34 * chip);
    }
  });
  it('the systems comparison runs at a 25¢ base and never stakes a fraction of a cent', () => {
    const rows = compareProgressions(red, W, { base: 25, maxBet: 5000, bankroll: 2000, spins: 50, lossLimit: 0, winGoal: 0, targetUnits: 5 }, 300, 7);
    expect(rows.length).toBe(7);
    for (const r of rows) {
      expect(Number.isInteger(r.median), r.id).toBe(true);
      expect(Number.isInteger(r.biggest), r.id).toBe(true);
      expect(Number.isInteger(r.worst), r.id).toBe(true);
      expect(r.worst).toBeGreaterThanOrEqual(-2000);
    }
  });
});
