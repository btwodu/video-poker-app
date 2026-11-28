/**
 * Player overrides of a slot game's strategy parameters ("Tune rules").
 * An override is the player's own number, not a sourced one: it replaces the
 * citation with "Your override (vN, date): note" wherever the value is shown.
 */
import { load, save } from '../storage/store';
import type { FixedValue, GameTuning, SlotConfig, Tuning } from './types';

const KEY = 'slot-tuning';

export const readTuning = (): Tuning => load<Tuning>(KEY, {});
export const writeTuning = (tuning: Tuning): void => save(KEY, tuning);

export const tuningFor = (tuning: Tuning, gameId: string): GameTuning =>
  tuning[gameId] ?? { version: 0, values: {}, history: [] };

/** True when at least one parameter of this game is overridden. */
export const isTuned = (tuning: Tuning, gameId: string): boolean =>
  Object.keys(tuningFor(tuning, gameId).values).length > 0;

/** The config with the player's overrides applied, and their provenance rewritten to say so. */
export function applyTuning(config: SlotConfig, tuning: Tuning): SlotConfig {
  const game = tuning[config.id];
  if (!game || Object.keys(game.values).length === 0) return config;
  const source = { ...config.source };
  for (const key of Object.keys(game.values)) {
    const last = [...game.history].reverse().find((h) => h.key === key);
    const when = last ? new Date(last.ts).toLocaleDateString() : '';
    source[key] = `Your override (v${game.version}${when ? `, ${when}` : ''})${last?.note ? `: ${last.note}` : ''}`;
  }
  return { ...config, fixed: { ...config.fixed, ...game.values }, source };
}

/**
 * Record one change. `to === undefined` removes the override (back to the sourced value).
 * A change that leaves the effective value as it was is ignored.
 */
export function setParam(tuning: Tuning, config: SlotConfig, key: string, to: FixedValue | undefined, note: string): Tuning {
  const game = tuningFor(tuning, config.id);
  const from = key in game.values ? game.values[key] : (config.fixed[key] ?? null);
  const values = { ...game.values };
  if (to === undefined) delete values[key];
  else values[key] = to;
  const resolved = to === undefined ? (config.fixed[key] ?? null) : to;
  if (resolved === from) return tuning;
  const change = { ts: new Date().toISOString(), key, from, to: resolved, note: note.trim() };
  return { ...tuning, [config.id]: { version: game.version + 1, values, history: [...game.history, change] } };
}
