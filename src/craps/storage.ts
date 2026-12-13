/** The craps table and session settings the player last used, kept on the device. */
import config from '../data/craps.json';
import { load, save } from '../storage/store';
import { oddsPreset, type TableRules } from './bets';

export interface CrapsSettings {
  oddsId: string;
  field12: number;
  buyCommission: TableRules['buyCommission'];
  minimumCents: number;
  bankrollCents: number;
  hours: number;
  rollsPerHour: number;
  winGoalCents: number;
}

export const CRAPS = config;

export function defaultSettings(): CrapsSettings {
  const d = config.rules.defaults, s = config.session.defaults;
  return {
    oddsId: d.odds, field12: d.field12, buyCommission: d.buyCommission as TableRules['buyCommission'], minimumCents: d.minimumCents,
    bankrollCents: s.bankrollCents, hours: s.hours, rollsPerHour: s.rollsPerHour, winGoalCents: s.winGoalCents,
  };
}

export function loadCrapsSettings(): CrapsSettings {
  const merged = { ...defaultSettings(), ...load<Partial<CrapsSettings>>('craps.settings', {}) };
  // A saved preset that no longer exists falls back to the default.
  if (!config.rules.oddsPresets.some((p) => p.id === merged.oddsId)) merged.oddsId = config.rules.defaults.odds;
  return merged;
}

export const saveCrapsSettings = (settings: CrapsSettings) => save('craps.settings', settings);

export const rulesFrom = (s: CrapsSettings): TableRules => ({
  oddsMultiples: oddsPreset(s.oddsId), field12: s.field12, buyCommission: s.buyCommission, minimumCents: s.minimumCents,
});

export const oddsLabel = (id: string): string => config.rules.oddsPresets.find((p) => p.id === id)?.label ?? id;
