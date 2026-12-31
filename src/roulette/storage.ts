/** The roulette bet builder's working state, kept on the device. */
import config from '../data/roulette.json';
import { load, save } from '../storage/store';
import { startPractice, type Limits, type Practice, type SystemPlan } from './practice';
import { firstStage, PROGRESSIONS, type Stage } from './progressions';
import { DEFAULT_WHEEL, findSpot, wheel, WHEELS, withPayouts, type Pattern, type Wheel, type WheelId } from './bets';

export const ROULETTE = config;

/** A machine the player uses: its chips and the defaults its system settings start from. */
export interface Machine {
  id: string; name: string; short: string;
  chipsCents: number[]; defaultChipCents: number;
  defaultBaseCents: number; defaultMaxBetCents: number; defaultBankrollCents: number;
  /** The machine caps a bet at this many chips, each worth up to `maxChipCredits` credits of the denomination in play, so the maximum follows the base bet. */
  maxChips?: number;
  maxChipCredits?: number;
}
/** The most credits the machine takes on one bet, or null when its maximum is a typed amount. */
export const maxCredits = (m: Machine): number | null => (m.maxChips ? m.maxChips * (m.maxChipCredits ?? 1) : null);
export const MACHINES: Machine[] = config.machines.list;
export const DEFAULT_MACHINE: string = config.machines.default;
/** The machine with this id, or the default machine when there is none. */
export const machineById = (id: unknown): Machine => MACHINES.find((m) => m.id === id) ?? MACHINES.find((m) => m.id === DEFAULT_MACHINE)!;
/** The machine in use. One choice, shared by the bet builder, the systems screen and the practice table. */
export const loadMachine = (): Machine => machineById(load<unknown>('roulette.machine', DEFAULT_MACHINE));
export const saveMachine = (id: string) => save('roulette.machine', machineById(id).id);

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
  wheelId: DEFAULT_WHEEL, pattern: {}, chipCents: machineById(DEFAULT_MACHINE).defaultChipCents, spinsPerHour: config.builder.defaultSpinsPerHour,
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

export function loadBuilder(machine: Machine = loadMachine()): BuilderState {
  const merged = { ...defaultBuilder(), ...load<Partial<BuilderState>>('roulette.builder', {}) };
  if (!WHEELS.some((w) => w.id === merged.wheelId)) merged.wheelId = DEFAULT_WHEEL;
  if (!config.builder.highPaysChoices.includes(merged.highPays)) merged.highPays = 1;
  // A chip this machine does not have (the machine or its chip set changed) falls back to its default.
  if (!machine.chipsCents.includes(merged.chipCents)) merged.chipCents = machine.defaultChipCents;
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

export function loadTable(machine: Machine = loadMachine()): TableState {
  const p = config.practice;
  const g = config.progressions;
  const base: TableState = {
    mode: 'pattern', stage: firstStage(),
    system: { id: 'martingale', betId: g.defaultBet, base: machine.defaultBaseCents, maxBet: machine.defaultMaxBetCents, targetUnits: g.defaultTarget },
    source: 'builder', name: 'Bet builder pattern', wheelId: DEFAULT_WHEEL, highPays: 1, pattern: {},
    limits: { lossLimit: p.defaultLossLimitCents, winGoal: p.defaultWinGoalCents, spins: p.defaultSpins },
    bankrollCents: config.builder.defaultBankrollCents, chipCents: machine.defaultChipCents, bets: {},
    session: startPractice(config.builder.defaultBankrollCents),
  };
  const merged = { ...base, ...load<Partial<TableState>>('roulette.table', {}) };
  if (!WHEELS.some((w) => w.id === merged.wheelId)) merged.wheelId = DEFAULT_WHEEL;
  if (!config.builder.highPaysChoices.includes(merged.highPays)) merged.highPays = 1;
  if (!machine.chipsCents.includes(merged.chipCents)) merged.chipCents = machine.defaultChipCents;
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
  /** The hard stop as a share of the bankroll, in percent. 0 means off, and the typed loss limit is used instead. */
  stopPercent: number;
  /** Most losing bets in a row before a system goes back to the base bet. 0 means no limit. */
  chaseLimit: number;
  /** The system to step up to while the session is ahead by one failed run of it. Empty means off. */
  stepUpId: string;
  /** The step by which the stop rises behind a winning session, as a share of the bankroll in percent. 0 means off. */
  lockPercent: number;
}

/** The rising stop's step in money. It needs a stop to rise from. */
export const lockCents = (s: SystemsState): number => (s.stopPercent > 0 && s.lockPercent > 0 ? Math.round((s.bankrollCents * s.lockPercent) / 100) : 0);

/** The loss the session stops at: the stop's share of the bankroll, or the typed limit when the stop is off. */
export const stopCents = (s: SystemsState): number => (s.stopPercent > 0 ? Math.round((s.bankrollCents * s.stopPercent) / 100) : s.lossLimit);

/**
 * Where a machine's system settings are kept. The default machine keeps the key used
 * before there was a choice of machine, so settings entered then are still there.
 */
const systemsKey = (machine: Machine) => (machine.id === DEFAULT_MACHINE ? 'roulette.systems' : `roulette.systems.${machine.id}`);

/** Each machine has its own settings: a base bet in its chips, its maximum bet, a bankroll to suit. */
/** The settings with the machine's own cap applied, where it has one. */
export const withCap = (state: SystemsState, machine: Machine): SystemsState =>
  (maxCredits(machine) !== null ? { ...state, maxBetCents: (maxCredits(machine) as number) * state.baseCents } : state);

export function loadSystems(machine: Machine = loadMachine()): SystemsState {
  const p = config.progressions;
  const base: SystemsState = {
    betId: p.defaultBet, baseCents: machine.defaultBaseCents, maxBetCents: machine.defaultMaxBetCents, bankrollCents: machine.defaultBankrollCents,
    spins: p.defaultSpins, lossLimit: 0, winGoal: 0, targetUnits: p.defaultTarget, stopPercent: p.defaultStop, chaseLimit: p.defaultChase,
    stepUpId: p.defaultStepUp, lockPercent: p.defaultLock,
  };
  const merged = { ...base, ...load<Partial<SystemsState>>(systemsKey(machine), {}) };
  if (!p.betChoices.includes(merged.betId)) merged.betId = p.defaultBet;
  if (!machine.chipsCents.includes(merged.baseCents)) merged.baseCents = machine.defaultBaseCents;
  if (!p.spinChoices.includes(merged.spins)) merged.spins = p.defaultSpins;
  if (!p.targetChoices.includes(merged.targetUnits)) merged.targetUnits = p.defaultTarget;
  if (!p.stopChoices.includes(merged.stopPercent)) merged.stopPercent = p.defaultStop;
  if (!p.chaseChoices.includes(merged.chaseLimit)) merged.chaseLimit = p.defaultChase;
  if (!p.stepUpChoices.includes(merged.stepUpId)) merged.stepUpId = p.defaultStepUp;
  if (!p.lockChoices.includes(merged.lockPercent)) merged.lockPercent = p.defaultLock;
  for (const key of ['maxBetCents', 'bankrollCents', 'lossLimit', 'winGoal'] as const) if (!(Number.isFinite(merged[key]) && merged[key] >= 0)) merged[key] = base[key];
  return withCap(merged, machine);
}
export const saveSystems = (state: SystemsState, machine: Machine = loadMachine()) => save(systemsKey(machine), state);
