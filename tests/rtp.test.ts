import { describe, expect, it } from 'vitest';
import { exactReturn, forEachHand, TOTAL_HANDS } from '../src/engine/rtp';
import { compileCard } from '../src/strategy/card';
import { BASE_GAMES } from '../src/data';
import { cardFit, knownConfigs, strategyFor } from '../src/games/paytable';

// Recomputes every return and variance in the data files from scratch
// (2,598,960 deals x 32 holds each). Slow by design: about 3 s per paytable.
describe('RTP / config mapping is reproduced by the exact solver', () => {
  for (const game of BASE_GAMES) {
    for (const config of knownConfigs(game)) {
      it(`${game.name} ${config.label}`, () => {
        const result = exactReturn(game.rules, config.pays);
        expect(result.rtp).toBeCloseTo(config.rtp, 5);
        expect(result.variance).toBeCloseTo(config.variance, 2);
      });
    }
  }
});

describe('benchmark returns match the published figures', () => {
  const published: Record<string, number> = {
    'jacks-96': 99.54, 'bonus-85': 99.17, 'double-bonus-1075': 100.17,
    'deuces-full-pay': 100.76, 'triple-bonus-1075': 99.94,
  };
  for (const game of BASE_GAMES) {
    it(game.name, () => expect(+(game.target.rtp * 100).toFixed(2)).toBe(published[game.target.id]));
    it(`${game.name}: short-coin play always returns less`, () => {
      for (const c of knownConfigs(game).filter((k) => k.short)) {
        expect(c.rtp).toBeLessThan(knownConfigs(game).find((k) => k.id === c.baseId)!.rtp);
      }
    });
  }
});

// Plays all 2,598,960 deals by each strategy card, on every known paytable, and compares with perfect play.
describe('strategy cards, played line by line over every deal', () => {
  for (const game of BASE_GAMES) {
    for (const config of knownConfigs(game)) {
      it(`${game.name} ${config.label}: measured card return matches the data`, () => {
        const card = compileCard(game.rules, strategyFor(game, config).lines, config.pays);
        let total = 0;
        forEachHand(game.rules, config.pays, (hand, evs) => { total += evs[card.play(hand).mask]; });
        const cardRtp = total / TOTAL_HANDS;
        expect(cardRtp).toBeCloseTo(config.cardRtp, 5);
        expect(config.rtp - cardRtp).toBeGreaterThanOrEqual(0);
        // The benchmark table's card must always be good enough to show.
        if (config.id === game.target.id) expect(cardFit(config).usable).toBe(true);
      });
    }
  }
});
