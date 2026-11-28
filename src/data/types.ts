import type { GameRules } from '../engine/evaluate';
import type { SlotConfig } from '../slots/types';

export type GoalId = 'preserve' | 'return' | 'state' | 'rewards' | 'practice';
export type Level = 'preferred' | 'good' | 'situational' | 'pass' | 'unknown';
export type Pays = Record<string, number>;

export interface Preference { level: Level; reason: string }
export type GoalPreferences = Record<GoalId, Preference>;

export interface Source {
  title: string;
  citation: string;
  url: string | null;
  /** computed = reproduced by this app; published = read on the live page; published-extract = seen only in a search extract. */
  strength: 'computed' | 'published' | 'published-extract';
  lastVerified: string;
  notes: string;
}

export interface PaytableConfig {
  id: string;
  label: string;
  pays: Pays;
  rtp: number;
  variance: number;
  /** Exact return of playing the game's strategy card line by line on this paytable. */
  cardRtp: number;
  /** True for play at fewer than max coins, where the royal pays its lower per-coin amount. */
  short: boolean;
  /** Id of the same paytable at max coins. */
  baseId: string;
  sources: string[];
}

export interface StrategyLine {
  group?: string;
  text: string;
  /** Machine-readable form of the line (see src/strategy/card.ts); the tests play every deal with it. */
  rule: string;
  /** In wild games, the number of deuces dealt that this line applies to. */
  deuces?: number;
  /** The line only applies when the paytable pays at least this much on the named rows. */
  minPay?: Pays;
  /** A hand where this line is the first that fits and is the correct play; verified in tests. */
  example: { hand: string; hold: string };
}

export interface Strategy { title: string; note: string; sources: string[]; lines: StrategyLine[] }
export interface ShortCoinNumbers { rtp: number; variance: number; cardRtp: number }

export interface BaseGame {
  id: string;
  kind: 'base';
  name: string;
  rules: GameRules;
  rows: { key: string; label: string }[];
  keyRows: string[];
  target: { id: string; label: string; pays: Pays; rtp: number; variance: number; short: ShortCoinNumbers; sources: string[]; volatility: string; volatilityNote: string };
  variants: {
    id: string; label: string; diff: Pays; rtp: number; variance: number; cardRtp: number;
    short: ShortCoinNumbers; sources: string[];
    /** This paytable's own cards, where the benchmark cards do not fit it. */
    strategy?: Strategy;
    shortStrategy?: Strategy;
  }[];
  /** Play at fewer than max coins: the royal's per-coin pay, and a strategy card for it where one exists. */
  shortCoin: { royal: number; strategy?: Strategy };
  tileNote: string;
  preference: GoalPreferences;
  /** Max-coin strategy card; `cardRtp` is its exact return on the benchmark table over every possible deal. */
  strategy: Strategy & { cardRtp: number };
}

export interface StateRule { input: string; gte: number; deals: number }
export interface StateConfig {
  id: string; label: string; hands: number; rules: StateRule[]; sources: string[];
  /** Exit instruction for this configuration, when it differs from the default for the game. */
  exit?: string;
}

export interface FeatureGame {
  id: string;
  kind: 'feature';
  name: string;
  tileHeadline: string;
  tileNote: string;
  summary: string;
  facts: { label: string; value: string; sources: string[] }[];
  wager: {
    coinsPerHand: number;
    coinsNote: string;
    handOptions: number[];
    defaultHands: number;
    /** Multi-hand play of an ordinary base game: send the player to that game's bet calculator. */
    useBaseCalculator?: boolean;
  };
  preference: GoalPreferences;
  state?: {
    fixedPrompt: string;
    inputs: { key: string; label: string; help: string }[];
    configs: StateConfig[];
    noRuleText: string;
  };
}

export type Game = BaseGame | FeatureGame | SlotConfig;
