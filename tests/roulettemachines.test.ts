// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import config from '../src/data/roulette.json';
import { analyse, findSpot, wheel } from '../src/roulette/bets';
import { losingRun, compareProgressions } from '../src/roulette/progressions';
import { settleSpin } from '../src/roulette/practice';
import { cash, chipLabel } from '../src/roulette/format';
import { narrateSpin } from '../src/roulette/primer';
import {
  DEFAULT_MACHINE, loadBuilder, loadMachine, loadSystems, loadTable, machineById, MACHINES, maxCredits, saveBuilder, saveMachine, saveSystems, saveTable, withCap,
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
    expect(standard).toMatchObject({ defaultChipCents: 100, defaultBaseCents: 500, defaultMaxBetCents: 50000 });
    expect(standard.defaultBankrollCents).toBe(config.builder.defaultBankrollCents);
    expect(standard.maxChips).toBeUndefined();
  });
  it('cap the low-limit machine at 50 chips of up to 10 credits: 500 credits of the denomination in play', () => {
    expect(low.maxChips).toBe(50);
    expect(low.maxChipCredits).toBe(10);
    expect(maxCredits(low)).toBe(500);
    expect(maxCredits(standard)).toBeNull();
    expect(low.defaultMaxBetCents).toBe(500 * low.defaultBaseCents);
    const s = loadSystems(low);
    expect(low.chipsCents.map((c) => withCap({ ...s, baseCents: c }, low).maxBetCents)).toEqual([12500, 25000, 50000, 100000]);
    expect(withCap({ ...s, baseCents: 2500, maxBetCents: 777 }, standard).maxBetCents).toBe(777);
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
    expect(loadSystems()).toMatchObject({ baseCents: 50, maxBetCents: 25000, bankrollCents: 2000 });
  });
  it('do not carry from one machine to the other', () => {
    saveSystems({ ...loadSystems(), baseCents: 2500, maxBetCents: 100000, bankrollCents: 80000, betId: 'black', spins: 200 });
    saveMachine('low');
    expect(loadSystems()).toMatchObject({ baseCents: 50, maxBetCents: 25000, bankrollCents: 2000, betId: 'red', spins: 100 });
    // A maximum saved for this machine is ignored: its cap is 500 credits at the base bet.
    saveSystems({ ...loadSystems(), baseCents: 25, maxBetCents: 2000, bankrollCents: 1900, betId: 'odd' });
    expect(loadSystems()).toMatchObject({ baseCents: 25, maxBetCents: 12500, bankrollCents: 1900, betId: 'odd' });
    saveMachine('standard');
    expect(loadSystems()).toMatchObject({ baseCents: 2500, maxBetCents: 100000, bankrollCents: 80000, betId: 'black', spins: 200 });
  });
  it('keep what was entered before there was a choice of machine', () => {
    // The key and shape the app wrote before this change.
    localStorage.setItem('crb.v1.roulette.systems', JSON.stringify({ betId: 'dozen:2', baseCents: 2500, maxBetCents: 30000, bankrollCents: 45000, spins: 50, targetUnits: 3, lossLimit: 10000, winGoal: 5000 }));
    expect(loadMachine().id).toBe('standard');
    expect(loadSystems()).toEqual({ betId: 'dozen:2', baseCents: 2500, maxBetCents: 30000, bankrollCents: 45000, spins: 50, targetUnits: 3, lossLimit: 10000, winGoal: 5000, stopPercent: 50, chaseLimit: 3, stepUpId: '', lockPercent: 25 });
    expect(loadSystems(low)).toMatchObject({ betId: 'red', baseCents: 50, maxBetCents: 25000 });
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
    expect(loadTable(low).system).toMatchObject({ base: 50, maxBet: 25000 });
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
  it('the 500-credit cap is too high to stop a chase: eight bets of double plus one fit under it, and nine of plain doubling', () => {
    for (const chip of low.chipsCents) {
      const cap = maxCredits(low)! * chip;
      const grand = losingRun('grand', red, W, chip, cap, 12);
      expect(grand.map((r) => r.bet / chip)).toEqual([1, 3, 7, 15, 31, 63, 127, 255, 511]);
      expect(grand.map((r) => r.overMax)).toEqual([false, false, false, false, false, false, false, false, true]);
      expect(grand[4].lostIfLoses).toBe(57 * chip);
      expect(grand[7].lostIfLoses).toBe(502 * chip);
      const doubling = losingRun('martingale', red, W, chip, cap, 12);
      expect(doubling.map((r) => r.bet / chip)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256, 512]);
      expect(doubling.at(-1)!.overMax).toBe(true);
      expect(doubling[8].lostIfLoses).toBe(511 * chip);
    }
  });
});

describe('money on the roulette screens', () => {
  const red = findSpot(W, 'red')!;
  it('shows cents only when there are some', () => {
    expect([0, 25, 50, 100, 150, 775, 2850, 123400, 123456].map(cash)).toEqual(['$0', '$0.25', '$0.50', '$1', '$1.50', '$7.75', '$28.50', '$1,234', '$1,234.56']);
    expect(cash(-350)).toBe('$3.50');
    expect(cash(1234.4)).toBe('$12.34');
  });
  it('labels chips under a dollar in cents', () => {
    expect([25, 50, 100, 200, 500, 2500, 10000].map(chipLabel)).toEqual(['25¢', '50¢', '$1', '$2', '$5', '$25', '$100']);
  });
  it('narrates a spin in small chips', () => {
    expect(narrateSpin(W, '17', 25, 50).text).toBe('17, black. The number wins $8.75; the $0.50 on red loses. Up $8.25 on the spin.');
    expect(narrateSpin(W, '3', 25, 50).text).toBe('3, red. Red wins $0.50; the $0.25 on 17 loses. Up $0.25 on the spin.');
    expect(narrateSpin(W, '0', 25, 50).text).toBe('0, green. Both bets lose: red does not win on green. Down $0.75 on the spin.');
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
    const rows = compareProgressions(red, W, { base: 25, maxBet: 1250, bankroll: 2000, spins: 50, lossLimit: 0, winGoal: 0, targetUnits: 5 }, 300, 7);
    expect(rows.length).toBe(7);
    for (const r of rows) {
      expect(Number.isInteger(r.median), r.id).toBe(true);
      expect(Number.isInteger(r.biggest), r.id).toBe(true);
      expect(Number.isInteger(r.worst), r.id).toBe(true);
      expect(r.worst).toBeGreaterThanOrEqual(-2000);
    }
  });
});
