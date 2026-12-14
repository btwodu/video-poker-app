/** The roulette bet builder's working state, kept on the device. */
import config from '../data/roulette.json';
import { load, save } from '../storage/store';
import { startPractice, type Limits, type Practice, type SystemPlan } from './practice';
import { firstStage, PROGRESSIONS, type Stage } from './progressions';
import { DEFAULT_WHEEL, findSpot, wheel, WHEELS, withPayouts, type Pattern, type Wheel, type WheelId } from './bets';

export const ROULETTE = config;

export interface BuilderState {
  wheelId: WheelId;
  pattern: Pattern;
  chipCents: number;
  spinsPerHour: number;
  hours: number;
  bankrollCents: number;
  /** What the 19–36 box pays on this machine, "to 1". The standard payout is 1. */
  highPays: number;
}

export const defaultBuilder = (): BuilderState => ({
  wheelId: DEFAULT_WHEEL, pattern: {}, chipCents: config.builder.defaultChipCents, spinsPerHour: config.builder.defaultSpinsPerHour,
  hours: config.builder.defaultHours, bankrollCents: config.builder.defaultBankrollCents, highPays: 1,
});

/** The wheel as this machine pays it: standard, unless the 19–36 box was set to pay something else. */
export const playWheel = (wheelId: WheelId, highPays = 1): Wheel => (highPays === 1 ? wheel(wheelId) : withPayouts(wheel(wheelId), { high: highPays }));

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
  if (!config.builder.highPaysChoices.includes(merged.highPays)) merged.highPays = 1;
  // A chip saved before the chip set changed falls back to the default.
  if (!config.builder.chipsCents.includes(merged.chipCents)) merged.chipCents = config.builder.defaultChipCents;
  merged.pattern = cleanPattern(merged.pattern ?? {}, merged.wheelId);
  return merged;
}

export const saveBuilder = (state: BuilderState) => save('roulette.builder', state);

/** A pattern the player named and kept, with the wheel it was built for. */
export interface SavedPattern { id: string; name: string; wheelId: WheelId; pattern: Pattern; highPays?: number }

export function loadSaved(): SavedPattern[] {
  const list = load<SavedPattern[]>('roulette.saved', []);
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && typeof p.name === 'string' && WHEELS.some((w) => w.id === p.wheelId))
    .map((p) => ({ ...p, pattern: cleanPattern(p.pattern ?? {}, p.wheelId) }));
}
export const saveSaved = (list: SavedPattern[]) => save('roulette.saved', list);

/** Add a pattern under a name, replacing one of the same name; the newest comes first and the list is capped. */
export function addSaved(list: SavedPattern[], name: string, wheelId: WheelId, pattern: Pattern, id: string, highPays = 1): SavedPattern[] {
  const clean = name.trim().slice(0, 40) || 'Pattern';
  const entry: SavedPattern = { id, name: clean, wheelId, pattern: cleanPattern(pattern, wheelId) };
  if (highPays !== 1) entry.highPays = highPays;
  return [entry, ...list.filter((p) => p.name.toLowerCase() !== clean.toLowerCase())].slice(0, config.builder.maxSaved);
}

/** The practice table: the plan being followed, the bets on the felt and the session so far. */
export interface TableState {
  /** What the session follows: a fixed pattern of bets, or one bet sized by a betting system. */
  mode: 'pattern' | 'system';
  /** The system and its bet, copied when the session began. */
  system: SystemPlan;
  /** Where the system stands. */
  stage: Stage;
  /** 'builder' or a saved pattern's id. */
  source: string;
  name: string;
  wheelId: WheelId;
  highPays: number;
  /** The plan's pattern, copied when the session began. */
  pattern: Pattern;
  limits: Limits;
  bankrollCents: number;
  chipCents: number;
  bets: Pattern;
  session: Practice;
}

export function loadTable(): TableState {
  const p = config.practice;
  const g = config.progressions;
  const base: TableState = {
    mode: 'pattern', stage: firstStage(),
    system: { id: 'martingale', betId: g.defaultBet, base: g.defaultBaseCents, maxBet: g.defaultMaxBetCents, targetUnits: g.defaultTarget },
    source: 'builder', name: 'Bet builder pattern', wheelId: DEFAULT_WHEEL, highPays: 1, pattern: {},
    limits: { lossLimit: p.defaultLossLimitCents, winGoal: p.defaultWinGoalCents, spins: p.defaultSpins },
    bankrollCents: config.builder.defaultBankrollCents, chipCents: config.builder.defaultChipCents, bets: {},
    session: startPractice(config.builder.defaultBankrollCents),
  };
  const merged = { ...base, ...load<Partial<TableState>>('roulette.table', {}) };
  if (!WHEELS.some((w) => w.id === merged.wheelId)) merged.wheelId = DEFAULT_WHEEL;
  if (!config.builder.highPaysChoices.includes(merged.highPays)) merged.highPays = 1;
  if (!config.builder.chipsCents.includes(merged.chipCents)) merged.chipCents = config.builder.defaultChipCents;
  merged.limits = { ...base.limits, ...merged.limits };
  if (merged.mode !== 'system') merged.mode = 'pattern';
  merged.system = { ...base.system, ...merged.system };
  if (!PROGRESSIONS.some((x) => x.id === merged.system.id)) merged.system.id = base.system.id;
  const stage = merged.stage;
  if (!stage || ![stage.level, stage.lost, stage.stake].every((n) => Number.isFinite(n) && n >= 0)) merged.stage = firstStage();
  if (!p.spinChoices.includes(merged.limits.spins)) merged.limits.spins = p.defaultSpins;
  merged.pattern = cleanPattern(merged.pattern ?? {}, merged.wheelId);
  merged.bets = cleanPattern(merged.bets ?? {}, merged.wheelId);
  const s = merged.session;
  if (!s || !Number.isFinite(s.rack) || !Number.isFinite(s.cost) || !Array.isArray(s.history)) merged.session = startPractice(merged.bankrollCents);
  else merged.session = { ...startPractice(s.bankroll), ...s };
  return merged;
}
export const saveTable = (state: TableState) => save('roulette.table', state);

/** The betting systems comparison: one bet, its sizing and the session it is played over. */
export interface SystemsState {
  betId: string; baseCents: number; maxBetCents: number; bankrollCents: number; spins: number;
  /** What a "target per run" win should leave you ahead, in base bets. */
  targetUnits: number;
  /** 0 means not set. */
  lossLimit: number; winGoal: number;
}

export function loadSystems(): SystemsState {
  const p = config.progressions;
  const base: SystemsState = {
    betId: p.defaultBet, baseCents: p.defaultBaseCents, maxBetCents: p.defaultMaxBetCents, bankrollCents: config.builder.defaultBankrollCents,
    spins: p.defaultSpins, lossLimit: 0, winGoal: 0, targetUnits: p.defaultTarget,
  };
  const merged = { ...base, ...load<Partial<SystemsState>>('roulette.systems', {}) };
  if (!p.betChoices.includes(merged.betId)) merged.betId = p.defaultBet;
  if (!config.builder.chipsCents.includes(merged.baseCents)) merged.baseCents = p.defaultBaseCents;
  if (!p.spinChoices.includes(merged.spins)) merged.spins = p.defaultSpins;
  if (!p.targetChoices.includes(merged.targetUnits)) merged.targetUnits = p.defaultTarget;
  for (const key of ['maxBetCents', 'bankrollCents', 'lossLimit', 'winGoal'] as const) if (!(Number.isFinite(merged[key]) && merged[key] >= 0)) merged[key] = base[key];
  return merged;
}
export const saveSystems = (state: SystemsState) => save('roulette.systems', state);
