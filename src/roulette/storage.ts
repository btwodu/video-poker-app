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
}

export const defaultBuilder = (): BuilderState => ({
  wheelId: DEFAULT_WHEEL, pattern: {}, chipCents: config.builder.defaultChipCents, spinsPerHour: config.builder.defaultSpinsPerHour,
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
