/** The roulette bet builder's working state, kept on the device. */
import config from '../data/roulette.json';
import { load, save } from '../storage/store';
import { DEFAULT_WHEEL, findSpot, wheel, WHEELS, type Pattern, type WheelId } from './bets';

export const ROULETTE = config;

export interface BuilderState {
  wheelId: WheelId;
  pattern: Pattern;
  chipCents: number;
  spinsPerHour: number;
  hours: number;
  bankrollCents: number;
}

export const defaultBuilder = (): BuilderState => ({
  wheelId: DEFAULT_WHEEL, pattern: {}, chipCents: config.builder.defaultChipCents, spinsPerHour: config.builder.defaultSpinsPerHour,
  hours: config.builder.defaultHours, bankrollCents: config.builder.defaultBankrollCents,
});

/** Keep only bets the wheel has, with whole positive amounts. */
export function cleanPattern(pattern: Pattern, wheelId: WheelId): Pattern {
  const w = wheel(wheelId);
  const out: Pattern = {};
  for (const [id, amount] of Object.entries(pattern)) if (Number.isFinite(amount) && amount > 0 && findSpot(w, id)) out[id] = Math.round(amount);
  return out;
}

export function loadBuilder(): BuilderState {
  const merged = { ...defaultBuilder(), ...load<Partial<BuilderState>>('roulette.builder', {}) };
  if (!WHEELS.some((w) => w.id === merged.wheelId)) merged.wheelId = DEFAULT_WHEEL;
  merged.pattern = cleanPattern(merged.pattern ?? {}, merged.wheelId);
  return merged;
}

export const saveBuilder = (state: BuilderState) => save('roulette.builder', state);

/** A pattern the player named and kept, with the wheel it was built for. */
export interface SavedPattern { id: string; name: string; wheelId: WheelId; pattern: Pattern }

export function loadSaved(): SavedPattern[] {
  const list = load<SavedPattern[]>('roulette.saved', []);
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p.name === 'string' && WHEELS.some((w) => w.id === p.wheelId))
    .map((p) => ({ ...p, pattern: cleanPattern(p.pattern ?? {}, p.wheelId) }));
}
export const saveSaved = (list: SavedPattern[]) => save('roulette.saved', list);

/** Add a pattern under a name, replacing one of the same name; the newest comes first and the list is capped. */
export function addSaved(list: SavedPattern[], name: string, wheelId: WheelId, pattern: Pattern, id: string): SavedPattern[] {
  const clean = name.trim().slice(0, 40) || 'Pattern';
  const entry: SavedPattern = { id, name: clean, wheelId, pattern: cleanPattern(pattern, wheelId) };
  return [entry, ...list.filter((p) => p.name.toLowerCase() !== clean.toLowerCase())].slice(0, config.builder.maxSaved);
}
