/**
 * Recomputes the stored numbers for every known paytable of every base game and
 * writes them back to the JSON files: exact return, variance, and the return of
 * playing the strategy card line by line. Covers max-coin play and short-coin
 * play (royal at its 1-4 coin pay).
 *
 *   npx tsx scripts/measure-configs.ts [game-id ...]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { exactReturn, forEachHand, TOTAL_HANDS } from '../src/engine/rtp';
import { compileCard } from '../src/strategy/card';

const dir = new URL('../src/data/video-poker/', import.meta.url);
const only = process.argv.slice(2);
const round = (v: number, digits: number) => Number(v.toFixed(digits));

for (const name of readdirSync(dir)) {
  const file = new URL(name, dir);
  const game = JSON.parse(readFileSync(file, 'utf8'));
  if (game.kind !== 'base' || (only.length && !only.includes(game.id))) continue;

  const measure = (pays: Record<string, number>, lines: { rule: string }[]) => {
    const exact = exactReturn(game.rules, pays);
    const card = compileCard(game.rules, lines, pays);
    let total = 0;
    forEachHand(game.rules, pays, (hand, evs) => { total += evs[card.play(hand).mask]; });
    return { rtp: round(exact.rtp, 6), variance: round(exact.variance, 4), cardRtp: round(total / TOTAL_HANDS, 6) };
  };
  const shortLines = game.shortCoin.strategy?.lines ?? game.strategy.lines;

  for (const config of [game.target, ...game.variants]) {
    const pays = { ...game.target.pays, ...(config.diff ?? {}) };
    const max = measure(pays, (config.strategy ?? game.strategy).lines);
    config.rtp = max.rtp; config.variance = max.variance;
    if (config === game.target) game.strategy.cardRtp = max.cardRtp; else config.cardRtp = max.cardRtp;
    config.short = measure({ ...pays, royal: game.shortCoin.royal }, (config.shortStrategy ?? { lines: shortLines }).lines);
    console.log(`${config.id}: ${(max.rtp * 100).toFixed(4)}% (card ${(max.cardRtp * 100).toFixed(4)}%)  short coin ${(config.short.rtp * 100).toFixed(4)}% (card ${(config.short.cardRtp * 100).toFixed(4)}%)`);
  }
  writeFileSync(file, JSON.stringify(game, null, 2) + '\n');
}
