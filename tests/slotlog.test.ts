// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { findGame } from '../src/data';
import { appendLog, buildExport, clearLog, readLog, rulesSnapshot, type LogEntry } from '../src/slots/log';
import { writeIdentity } from '../src/slots/identity';
import { readTuning, setParam, writeTuning } from '../src/slots/tuning';
import type { SlotConfig } from '../src/slots/types';
import { saveObservations } from '../src/storage/store';

const buffalo = findGame('buffalo-link') as SlotConfig;
const hog = findGame('piggies-hog-wild') as SlotConfig;
const entry = (over: Partial<LogEntry> = {}): LogEntry => ({
  ts: '2026-11-28T20:00:00.000Z', game: 'buffalo-link', bet: 1, inputs: { meter: 1400 }, identity: {},
  verdict: 'QUALIFIES', thesis: 'Buffalo meter 1400 ≥ 1375', afterEvent: false,
  rules: rulesSnapshot(buffalo, readTuning()), ...over,
});

describe('slot evaluation log', () => {
  beforeEach(() => localStorage.clear());

  it('appends entries in order and survives a reload', () => {
    appendLog(entry());
    appendLog(entry({ event: 'Feature hit' }));
    expect(readLog().map((e) => e.event)).toEqual([undefined, 'Feature hit']);
  });

  it('stamps each entry with the rules in effect at the time', () => {
    appendLog(entry());
    writeTuning(setParam(readTuning(), buffalo, 'entry', 1450, 'bank C test'));
    appendLog(entry({ verdict: 'PASS', thesis: undefined }));
    expect(readLog().map((e) => e.rules)).toEqual([
      { version: 0, values: { entry: 1375 } },
      { version: 1, values: { entry: 1450 } },
    ]);
  });

  it('snapshots every tunable parameter, including ones that are off', () => {
    expect(rulesSnapshot(hog, {})).toEqual({
      version: 0, values: { blue_entry: 18, yellow_low_pair_entry_multiple: null, red_entry: null },
    });
  });

  it('clears', () => {
    appendLog(entry());
    clearLog();
    expect(readLog()).toEqual([]);
  });

  it('exports the log, the rule overrides with history, and the diary', () => {
    appendLog(entry());
    writeTuning(setParam(readTuning(), buffalo, 'entry', 1450, 'bank C test'));
    saveObservations([{ id: '1', time: 't', game: 'Buffalo Link', casino: 'Hard Rock', machine: '', denomination: '', bet: '', paytable: '', state: '', outcome: '', notes: '' }]);
    const bundle = buildExport(new Date('2026-11-28T21:00:00Z'));
    expect(bundle.exported).toBe('2026-11-28T21:00:00.000Z');
    expect(bundle.log).toHaveLength(1);
    expect(bundle.tuning['buffalo-link'].history[0]).toMatchObject({ key: 'entry', from: 1375, to: 1450, note: 'bank C test' });
    expect(bundle.observations[0].casino).toBe('Hard Rock');
    expect(bundle.identity).toEqual({});
    writeIdentity({ scarab_state_scope: 'No' });
    expect(buildExport().identity).toEqual({ scarab_state_scope: 'No' });
  });
});
