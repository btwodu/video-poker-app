/** Paytable matching: resolve what the cabinet shows to a known configuration, or say it is unknown. */
import { CARD_MAX_COST } from '../data';
import type { BaseGame, Pays, PaytableConfig, Strategy } from '../data/types';
import { lineApplies } from '../strategy/card';

/**
 * Every known configuration of a game with full pay rows: the max-coin tables
 * (target first), then the same tables at fewer than max coins.
 */
export function knownConfigs(game: BaseGame): PaytableConfig[] {
  const tables = [
    { ...game.target, diff: {} as Pays, cardRtp: game.strategy.cardRtp },
    ...game.variants,
  ];
  const max: PaytableConfig[] = tables.map((t) => ({
    id: t.id, baseId: t.id, label: t.label, short: false, pays: { ...game.target.pays, ...t.diff },
    rtp: t.rtp, variance: t.variance, cardRtp: t.cardRtp, sources: t.sources,
  }));
  const short: PaytableConfig[] = tables.map((t) => ({
    id: `${t.id}-short`, baseId: t.id, label: `${t.label} · 1–4 coins`, short: true,
    pays: { ...game.target.pays, ...t.diff, royal: game.shortCoin.royal },
    rtp: t.short.rtp, variance: t.short.variance, cardRtp: t.short.cardRtp, sources: ['solver'],
  }));
  return [...max, ...short];
}

/** The card written specifically for a configuration, if there is one. */
export function ownStrategy(game: BaseGame, config: PaytableConfig): Strategy | undefined {
  if (config.baseId === game.target.id) return config.short ? game.shortCoin.strategy : game.strategy;
  const variant = game.variants.find((v) => v.id === config.baseId);
  return config.short ? variant?.shortStrategy : variant?.strategy;
}

/**
 * The strategy card that goes with a configuration: its own if it has one, else
 * the benchmark table's card for the same bet size. Limited to the lines that
 * apply to its paytable.
 */
export function strategyFor(game: BaseGame, config: PaytableConfig): Strategy {
  const strategy = ownStrategy(game, config) ?? (config.short ? game.shortCoin.strategy : undefined) ?? game.strategy;
  return { ...strategy, lines: strategy.lines.filter((line) => lineApplies(line, config.pays)) };
}

export interface RowDiff { key: string; label: string; actual: number; target: number }

export type MatchResult =
  | { status: 'match'; config: PaytableConfig; diffs: [] }
  | { status: 'below-target' | 'above-target'; config: PaytableConfig; diffs: RowDiff[] }
  | { status: 'unknown'; config: null; diffs: RowDiff[] };

const samePays = (game: BaseGame, a: Pays, b: Pays) => game.rows.every((r) => a[r.key] === b[r.key]);

/**
 * Compare an entered paytable with the rulebook. An RTP is only ever returned
 * for an exact match of every row; nothing is interpolated.
 */
export function matchPaytable(game: BaseGame, actual: Pays): MatchResult {
  const diffs: RowDiff[] = game.rows
    .filter((r) => actual[r.key] !== game.target.pays[r.key])
    .map((r) => ({ key: r.key, label: r.label, actual: actual[r.key], target: game.target.pays[r.key] }));
  const config = knownConfigs(game).find((c) => samePays(game, c.pays, actual));
  if (!config) return { status: 'unknown', config: null, diffs };
  if (config.id === game.target.id) return { status: 'match', config, diffs: [] };
  return { status: config.rtp < game.target.rtp ? 'below-target' : 'above-target', config, diffs };
}

export const formatRtp = (rtp: number): string => `${(rtp * 100).toFixed(2)}%`;

/** What following the game's strategy card costs on this paytable, and whether that is small enough to show it. */
export function cardFit(config: PaytableConfig): { cost: number; usable: boolean } {
  const cost = config.rtp - config.cardRtp;
  return { cost, usable: cost <= CARD_MAX_COST };
}

/** Long-run theoretical result per $100 wagered, e.g. "costs about $2.70 per $100 bet". */
export function costPer100(rtp: number): string {
  const delta = (rtp - 1) * 100;
  return delta < 0
    ? `Theoretical cost: about $${(-delta).toFixed(2)} per $100 bet, with perfect play`
    : `Theoretical return: about $${delta.toFixed(2)} gained per $100 bet, with perfect play`;
}
