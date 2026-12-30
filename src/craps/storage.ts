/** The craps table and session settings the player last used, kept on the device. */
import config from '../data/craps.json';
import { load, save } from '../storage/store';
import { oddsPreset, type BetId, type TableRules } from './bets';

export interface CrapsSettings {
  oddsId: string;
  field12: number;
  buyCommission: TableRules['buyCommission'];
  minimumCents: number;
  /** How much odds the player chooses to take: 'full' for all the table allows, or a smaller preset. */
  oddsTakenId: string;
  bankrollCents: number;
  hours: number;
  rollsPerHour: number;
  winGoalCents: number;
}

export const CRAPS = config;

export function defaultSettings(): CrapsSettings {
  const d = config.rules.defaults, s = config.session.defaults;
  return {
    oddsId: d.odds, field12: d.field12, buyCommission: d.buyCommission as TableRules['buyCommission'], minimumCents: d.minimumCents, oddsTakenId: 'full',
    bankrollCents: s.bankrollCents, hours: s.hours, rollsPerHour: s.rollsPerHour, winGoalCents: s.winGoalCents,
  };
}

export function loadCrapsSettings(): CrapsSettings {
  const merged = { ...defaultSettings(), ...load<Partial<CrapsSettings>>('craps.settings', {}) };
  // A saved preset that no longer exists falls back to the default.
  if (!config.rules.oddsPresets.some((p) => p.id === merged.oddsId)) merged.oddsId = config.rules.defaults.odds;
  if (!oddsTakenChoices(merged.oddsId).includes(merged.oddsTakenId)) merged.oddsTakenId = 'full';
  return merged;
}

export const saveCrapsSettings = (settings: CrapsSettings) => save('craps.settings', settings);

export const rulesFrom = (s: CrapsSettings): TableRules => ({
  oddsMultiples: oddsPreset(s.oddsId), field12: s.field12, buyCommission: s.buyCommission, minimumCents: s.minimumCents,
});

const POINT_KEYS = ['4', '5', '6', '8', '9', '10'] as const;
const multiplesOf = (id: string) => config.rules.oddsPresets.find((p) => p.id === id)?.multiples as Record<string, number> | undefined;

/** The odds a player may choose to take at a table: every smaller preset, then 'full'. */
export function oddsTakenChoices(tableOddsId: string): string[] {
  const table = multiplesOf(tableOddsId);
  if (!table) return ['full'];
  const smaller = config.rules.oddsPresets.filter((p) => {
    const m = p.multiples as Record<string, number>;
    return p.id !== tableOddsId && POINT_KEYS.every((k) => m[k] <= table[k]) && POINT_KEYS.some((k) => m[k] < table[k]);
  });
  return [...smaller.map((p) => p.id), 'full'];
}

/** The rules as the player plays them: the table's, with odds limited to what the player chose to take. */
export function playRulesFrom(s: CrapsSettings): TableRules {
  const rules = rulesFrom(s);
  if (s.oddsTakenId === 'full' || !oddsTakenChoices(s.oddsId).includes(s.oddsTakenId)) return rules;
  return { ...rules, oddsMultiples: oddsPreset(s.oddsTakenId) };
}

/** 'Full (3-4-5×)' or the smaller preset's label. */
export const oddsTakenLabel = (s: Pick<CrapsSettings, 'oddsId' | 'oddsTakenId'>): string =>
  s.oddsTakenId === 'full' || !oddsTakenChoices(s.oddsId).includes(s.oddsTakenId) ? `Full (${oddsLabel(s.oddsId)})` : oddsLabel(s.oddsTakenId);
export const takesFullOdds = (s: Pick<CrapsSettings, 'oddsId' | 'oddsTakenId'>): boolean => oddsTakenLabel(s).startsWith('Full');

export const oddsLabel = (id: string): string => config.rules.oddsPresets.find((p) => p.id === id)?.label ?? id;

/** The betting systems comparison: the bet, the table maximum and the optional limits. */
export interface CrapsSystemsState { betId: BetId; maxBetCents: number; targetUnits: number; /** What a regression opens with, in base bets. */ startUnits: number; lossLimit: number; winGoal: number }

export function loadCrapsSystems(): CrapsSystemsState {
  const c = config.systems;
  const base: CrapsSystemsState = { betId: c.defaultBet as BetId, maxBetCents: c.defaultMaxBetCents, targetUnits: c.defaultTarget, startUnits: c.defaultStart, lossLimit: 0, winGoal: 0 };
  const merged = { ...base, ...load<Partial<CrapsSystemsState>>('craps.systems', {}) };
  if (!c.bets.includes(merged.betId)) merged.betId = base.betId;
  if (!c.targetChoices.includes(merged.targetUnits)) merged.targetUnits = base.targetUnits;
  if (!c.startChoices.includes(merged.startUnits)) merged.startUnits = base.startUnits;
  for (const key of ['maxBetCents', 'lossLimit', 'winGoal'] as const) if (!(Number.isFinite(merged[key]) && merged[key] >= 0)) merged[key] = base[key];
  return merged;
}
export const saveCrapsSystems = (state: CrapsSystemsState) => save('craps.systems', state);
