/** Persistent-state slot games: one small module per game, numbers in its JSON config. */
import type { GoalPreferences } from '../data/types';

export type Bet = number;
export type Inputs = Record<string, number>;
export type FixedValue = number | string | boolean | null;

export interface SlotConfig {
  id: string;
  kind: 'slot';
  name: string;
  version?: string;
  tileHeadline: string;
  tileNote: string;
  defaultBet: Bet;
  /** Keys in `fixed` that the entry rule depends on; each must have a citation in `source`. */
  ruleKeys: string[];
  /** Terminal, reset and entry values. null means not sourced, so no rule. */
  fixed: Record<string, FixedValue>;
  /** Same keys as `fixed`: one-line provenance. */
  source: Record<string, string>;
  /** Where this config came from and how far it has been checked. */
  origin: string;
  preference: GoalPreferences;
  /** Questions that confirm which cabinet this is. Each one changes something or is logged only. */
  identify?: IdentifyQuestion[];
  /** Strategy parameters the player may override in the app. Physics facts (terminal, reset, cycle) are not listed. */
  tunable?: TunableParam[];
}

/** One tappable identification answer: switch to another game, or set fixed values on this one. */
export interface IdentifyOption {
  label: string;
  /** Switch to this game id. */
  selects?: string;
  /** Override fixed keys on the current config. */
  sets?: Record<string, FixedValue>;
}

export interface IdentifyQuestion {
  key: string;
  question: string;
  options: IdentifyOption[];
  /** Why this is asked; shown next to the question. */
  affects: 'rule' | 'threshold' | 'validity' | 'log_only';
}

/** Question key → chosen option label. */
export type Identity = Record<string, string>;

export interface TunableParam {
  /** A key in `fixed`. */
  key: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  coarseStep?: number;
  choices?: InputChoice[];
  /** true: an Off state sets the key to null, leaving that thesis dormant. */
  nullable?: boolean;
  help?: string;
}

export interface TuningChange { ts: string; key: string; from: FixedValue; to: FixedValue; note: string }

/** One game's overrides: every change bumps the version and is kept in the history. */
export interface GameTuning { version: number; values: Record<string, FixedValue>; history: TuningChange[] }

/** Game id → tuning. */
export type Tuning = Record<string, GameTuning>;

export interface InputChoice { value: number; label: string }

export interface InputField {
  key: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  /** Default: buttons for 12 or fewer values, slider with fine controls otherwise. */
  widget?: 'buttons' | 'slider_fine' | 'currency';
  /** Slider movement; the −/+ buttons and typed value still use `step`. */
  coarseStep?: number;
  /** Non-linear or specially labelled discrete values. */
  choices?: InputChoice[];
  help?: string;
}

export type Verdict =
  | { status: 'QUALIFIES'; playUntil: string; thesis: string; others: string[] }
  | { status: 'PASS'; reason: string }
  | { status: 'NO_RULE'; reason: string };

export interface SlotModule {
  inputs(config: SlotConfig): InputField[];
  fixedPanel(config: SlotConfig, bet: Bet): string[];
  /** Derived facts shown live; never a recommendation by themselves. */
  derived?(inputs: Inputs, config: SlotConfig, bet: Bet): string[];
  evaluate(inputs: Inputs, config: SlotConfig, bet: Bet): Verdict;
  /** Events that end a thesis; after one, the player re-enters the state and evaluates again. */
  exitEvents: string[];
}

export const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** After an exit event, a state that no longer qualifies means the thesis is over. */
export const isExit = (afterEvent: boolean, verdict: Verdict | null): boolean =>
  afterEvent && verdict !== null && verdict.status !== 'QUALIFIES';
