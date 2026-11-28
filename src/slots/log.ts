/**
 * Evaluation log for the slot games: one entry per Evaluate and per exit-event
 * tap, stamped with the rules in effect, so outcomes can be compared across
 * rule versions. Stored on the device only.
 */
import { load, loadObservations, save } from '../storage/store';
import { readTuning, tuningFor } from './tuning';
import { readIdentity } from './identity';
import type { Bet, FixedValue, Identity, Inputs, SlotConfig, Tuning, Verdict } from './types';

export interface LogEntry {
  ts: string;
  game: string;
  bet: Bet;
  inputs: Inputs;
  /** Answers to the cabinet questions that applied to this game. */
  identity: Identity;
  verdict: Verdict['status'];
  thesis?: string;
  /** Exit event tapped, if this entry records a tap. */
  event?: string;
  /** True when the evaluation happened after an exit event (a re-observation). */
  afterEvent: boolean;
  /** The strategy parameters in effect for this entry. */
  rules: { version: number; values: Record<string, FixedValue> };
}

const KEY = 'slot-log';

export const readLog = (): LogEntry[] => load<LogEntry[]>(KEY, []);
export const appendLog = (entry: LogEntry): void => save(KEY, [...readLog(), entry]);
export const clearLog = (): void => save(KEY, []);

/** Every tunable parameter's effective value for a game, with the rules version. */
export function rulesSnapshot(sourced: SlotConfig, tuning: Tuning): LogEntry['rules'] {
  const game = tuningFor(tuning, sourced.id);
  const values: Record<string, FixedValue> = {};
  for (const p of sourced.tunable ?? []) values[p.key] = p.key in game.values ? game.values[p.key] : (sourced.fixed[p.key] ?? null);
  return { version: game.version, values };
}

/** Everything worth taking off the device: evaluations, rule overrides with history, cabinet answers, and the diary. */
export const buildExport = (now = new Date()) => ({
  exported: now.toISOString(),
  log: readLog(),
  tuning: readTuning(),
  identity: readIdentity(),
  observations: loadObservations(),
});

/** Share sheet on iPhone; download elsewhere. */
export async function exportBundle(): Promise<void> {
  const bundle = buildExport();
  const name = `rule-book-log-${bundle.exported.slice(0, 10)}.json`;
  const file = new File([JSON.stringify(bundle, null, 2)], name, { type: 'application/json' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: name });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
