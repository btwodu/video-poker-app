// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { buildExport, CSV_COLUMNS, EXPORT_FORMAT, importData, sessionsCsv } from '../src/planner/exportData';
import { buildGrid } from '../src/planner/plan';
import { defaultSettings, seedProfiles } from '../src/planner/profiles';
import type { SavedSession } from '../src/planner/session';
import { allGameStats, gameStats, intervalLabel, observedReady, withObserved } from '../src/planner/stats';
import { loadProfiles, loadSessions, loadSettings, saveProfiles, saveSessions, saveSettings } from '../src/planner/storage';
import { loadObservations, saveObservations } from '../src/storage/store';

let counter = 0;
/** A saved session on the example profile at a $1.00 bet. `bonuses` is a list of [spins since previous, win in cents]. */
function session(spins: number, bonuses: [number, number][], over: Partial<SavedSession> = {}): SavedSession {
  counter += 1;
  return {
    id: `s${counter}`, startedAt: `2026-11-${String(counter).padStart(2, '0')}T18:00:00.000Z`, endedAt: `2026-11-${String(counter).padStart(2, '0')}T19:00:00.000Z`,
    casino: 'Hard Rock', machineNumber: '40112', game: 'Example: penny to dime, 100 credits', profileId: 'example-100', goal: 'last',
    denomination: 1, credits: 100, multiplier: 1, totalBet: 100, cashIn: 20000, cashOut: 15000, net: -5000, estimatedSpins: spins,
    bonuses: bonuses.map(([spinsSincePrevious, win]) => ({ spinsSincePrevious, win, bet: 100 })),
    replans: [], betNote: '', notes: '', ...over,
  };
}

describe('per-game stats', () => {
  it('interval = total spins / k, with uncertainty 1 / sqrt(k)', () => {
    const stats = gameStats([session(400, [[150, 3000], [200, 6000]]), session(300, [[250, 4500], [40, 1500]])], 'example-100');
    expect(stats).toMatchObject({ sessions: 2, totalSpins: 700, bonuses: 4, interval: 175, uncertainty: 0.5, net: -10000 });
    expect(intervalLabel(stats)).toBe('every ≈ 175 spins (k = 4, ±50%)');
  });
  it('mean and median bonus pay are in multiples of the bet in force', () => {
    const stats = gameStats([
      session(500, [[100, 3000], [100, 6000], [100, 1000]]),                       // 30x, 60x, 10x at $1.00
      session(200, [[100, 10000]], { totalBet: 200, bonuses: [{ spinsSincePrevious: 100, win: 10000, bet: 200 }] }), // 50x at $2.00
    ], 'example-100');
    expect(stats.meanPay).toBeCloseTo(37.5, 6);
    expect(stats.medianPay).toBe(40); // 10, 30, 50, 60
  });
  it('a game with sessions but no bonus has no interval, and says so', () => {
    const stats = gameStats([session(250, [])], 'example-100');
    expect(stats).toMatchObject({ bonuses: 0, interval: null, uncertainty: null, meanPay: null, medianPay: null });
    expect(intervalLabel(stats)).toBe('no bonuses logged yet');
    expect(observedReady(stats)).toBe(false);
  });
  it('keeps games apart and lists the most played first', () => {
    const all = allGameStats([session(100, []), session(900, [[400, 2000]], { profileId: 'generic-88', game: 'Generic 88 credits' })]);
    expect(all.map((g) => [g.profileId, g.totalSpins])).toEqual([['generic-88', 900], ['example-100', 100]]);
  });
});

describe('observed values on the Plan screen', () => {
  const profile = seedProfiles()[0];
  const bonuses = (n: number): [number, number][] => Array.from({ length: n }, () => [150, 4000]);

  it('are offered only from 10 logged bonuses', () => {
    expect(observedReady(gameStats([session(1350, bonuses(9))], 'example-100'))).toBe(false);
    expect(observedReady(gameStats([session(1500, bonuses(10))], 'example-100'))).toBe(true);
  });
  it('replace the default interval and average bonus pay when switched on', () => {
    const stats = gameStats([session(1500, bonuses(10))], 'example-100');
    const observed = withObserved(profile, stats);
    expect(observed).toMatchObject({ bonusInterval: 150, avgBonusPay: 40, name: profile.name });
    expect(intervalLabel(stats)).toBe('every ≈ 150 spins (k = 10, ±32%)');
    // The same bankroll and bet now show the acceptance-test figures for n = 150.
    const last = buildGrid(observed, defaultSettings(), { goal: 'last', bankroll: 15000, target: 0.87 })[0][0];
    expect(Math.round(last.chance * 100)).toBe(88);
    const shots = buildGrid(observed, defaultSettings(), { goal: 'shots', bankroll: 20000, target: 0.87 })[0][0];
    expect(shots.shot).toMatchObject({ cost: 4000, shots: 5 });
  });
  it('leave the profile alone when there are too few bonuses', () => {
    expect(withObserved(profile, gameStats([session(600, bonuses(4))], 'example-100'))).toBe(profile);
  });
});

describe('export and import', () => {
  beforeEach(() => localStorage.clear());
  const diary = (id: string) => ({ id, time: 't', game: 'Jacks or Better', casino: 'Hard Rock', machine: '', denomination: '', bet: '', paytable: '', state: '', outcome: '', notes: '' });

  it('the JSON export holds sessions, profiles, settings and the diary', () => {
    saveSessions([session(300, [[120, 4500]])]);
    saveSettings({ denominations: [1, 2, 5, 10, 25], lossRate: 0.45 });
    saveObservations([diary('d1')]);
    const bundle = buildExport(new Date('2026-11-30T20:00:00Z'));
    expect(bundle).toMatchObject({ format: EXPORT_FORMAT, version: 1, exported: '2026-11-30T20:00:00.000Z', settings: { lossRate: 0.45 } });
    expect(bundle.sessions).toHaveLength(1);
    expect(bundle.profiles).toHaveLength(5);
    expect(bundle.observations).toHaveLength(1);
  });
  it('round-trips onto an empty device', () => {
    const a = session(300, [[120, 4500]]);
    saveSessions([a]);
    saveProfiles([{ ...seedProfiles()[0], name: 'My game' }]);
    saveSettings({ denominations: [1, 2, 5], lossRate: 0.3 });
    saveObservations([diary('d1')]);
    const file = JSON.stringify(buildExport());
    localStorage.clear();
    expect(importData(file)).toEqual({ ok: true, sessions: 1, profiles: 1, observations: 1 });
    expect(loadSessions()).toEqual([a]);
    expect(loadProfiles().find((p) => p.id === 'example-100')!.name).toBe('My game');
    expect(loadSettings().lossRate).toBe(0.3);
    expect(loadObservations()).toHaveLength(1);
  });
  it('merges by id: the imported copy wins and nothing else is removed', () => {
    const kept = session(100, []);
    const changed = session(200, []);
    saveSessions([kept, changed]);
    const added = session(300, [[50, 2000]]);
    const file = JSON.stringify({ ...buildExport(), sessions: [{ ...changed, notes: 'edited' }, added], profiles: [], observations: [] });
    expect(importData(file).ok).toBe(true);
    const after = loadSessions();
    expect(after.map((s) => s.id)).toEqual([kept.id, changed.id, added.id]);
    expect(after[1].notes).toBe('edited');
  });
  it('rejects anything that is not a sound export, and changes nothing', () => {
    saveSessions([session(100, [])]);
    const before = JSON.stringify(loadSessions());
    for (const bad of ['not json', '{}', JSON.stringify({ format: 'something-else', version: 1 }),
      JSON.stringify({ format: EXPORT_FORMAT, version: 99, sessions: [] }),
      JSON.stringify({ format: EXPORT_FORMAT, version: 1, sessions: [{ id: 'x' }] }),
      JSON.stringify({ format: EXPORT_FORMAT, version: 1, sessions: 'none' })]) {
      const result = importData(bad);
      expect(result.ok, bad).toBe(false);
    }
    expect(JSON.stringify(loadSessions())).toBe(before);
  });
});

describe('CSV export', () => {
  it('has one row per session with money in dollars', () => {
    const csv = sessionsCsv([session(300, [[120, 4500], [90, 2050]], { cashOut: 23010, net: 3010 })]);
    const [header, row, tail] = csv.split('\r\n');
    expect(header).toBe(CSV_COLUMNS.join(','));
    expect(row).toContain('Hard Rock,40112,"Example: penny to dime, 100 credits",Last until a bonus,0.01,100,1,1.00,200.00,230.10,30.10,300,2,120@45.00; 90@20.50,0,,');
    expect(tail).toBe('');
  });
  it('quotes commas, quotes and line breaks', () => {
    const csv = sessionsCsv([session(10, [], { notes: 'said "tight", left\nearly', casino: 'A, B' })]);
    expect(csv).toContain('"A, B"');
    expect(csv).toContain('"said ""tight"", left\nearly"');
  });
  it('an empty log is just the header', () => {
    expect(sessionsCsv([])).toBe(CSV_COLUMNS.join(',') + '\r\n');
  });
});
