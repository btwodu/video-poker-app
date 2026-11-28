import { describe, expect, it } from 'vitest';
import { BASE_GAMES, FEATURE_GAMES, GAMES, GOALS, SOURCES, findGame } from '../src/data';
import type { BaseGame, FeatureGame } from '../src/data/types';
import { cardFit, costPer100, formatRtp, knownConfigs, matchPaytable, ownStrategy, strategyFor } from '../src/games/paytable';
import { ADVICE, actualPreference, targetPreference } from '../src/games/preference';
import { evaluateState, exitText, totalWager } from '../src/state-engine/evaluate';

const jacks = findGame('jacks-or-better') as BaseGame;
const doubleBonus = findGame('double-bonus') as BaseGame;
const deuces = findGame('deuces-wild') as BaseGame;
const streak = findGame('ultimate-x-bonus-streak') as FeatureGame;

describe('paytable matching', () => {
  it('exact match resolves to the target config', () => {
    const m = matchPaytable(jacks, { ...jacks.target.pays });
    expect(m.status).toBe('match');
    expect(m.config?.id).toBe('jacks-96');
    expect(formatRtp(m.config!.rtp)).toBe('99.54%');
  });
  it('known lesser table is below target with the differing rows listed', () => {
    const m = matchPaytable(jacks, { ...jacks.target.pays, fullHouse: 8, flush: 5 });
    expect(m.status).toBe('below-target');
    expect(m.config?.id).toBe('jacks-85');
    expect(m.diffs.map((d) => [d.key, d.actual, d.target])).toEqual([['fullHouse', 8, 9], ['flush', 5, 6]]);
  });
  it('unrecognized table is unknown and gets no RTP', () => {
    const m = matchPaytable(jacks, { ...jacks.target.pays, straight: 5 });
    expect(m.status).toBe('unknown');
    expect(m.config).toBeNull();
  });
  it('a change to a non-key row still prevents a match', () => {
    expect(matchPaytable(deuces, { ...deuces.target.pays, royal: 500 }).status).toBe('unknown');
  });
  it('every known config of every game resolves to itself', () => {
    for (const game of BASE_GAMES) for (const c of knownConfigs(game)) {
      expect(matchPaytable(game, c.pays).config?.id).toBe(c.id);
    }
  });
});

describe('strategy card availability by paytable', () => {
  const config = (game: BaseGame, id: string) => knownConfigs(game).find((c) => c.id === id)!;
  it('the Jacks card is shown for every known Jacks table', () => {
    for (const c of knownConfigs(jacks)) expect(cardFit(c).usable, c.id).toBe(true);
  });
  it('the lesser Double Bonus and Deuces tables have their own cards, at max and short coin', () => {
    for (const game of [doubleBonus, deuces]) {
      for (const c of knownConfigs(game)) {
        expect(ownStrategy(game, c), c.id).toBeDefined();
        expect(cardFit(c).usable, c.id).toBe(true);
      }
    }
    expect(strategyFor(deuces, config(deuces, 'deuces-nsud')).title).toContain('Not So Ugly Ducks');
  });
  it('every known paytable of every game has a usable strategy card, at max and short coin', () => {
    for (const game of BASE_GAMES) for (const c of knownConfigs(game)) {
      expect(cardFit(c).usable, c.id).toBe(true);
    }
  });
  it('a table without its own card uses the benchmark card for the same bet size', () => {
    const lesser = config(jacks, 'jacks-85');
    expect(ownStrategy(jacks, lesser)).toBeUndefined();
    expect(strategyFor(jacks, lesser).title).toBe(jacks.strategy.title);
    expect(strategyFor(jacks, config(jacks, 'jacks-85-short')).title).toBe(jacks.shortCoin.strategy!.title);
  });
  it('8/5 Jacks with the royal at 250 resolves to the short-coin table', () => {
    const m = matchPaytable(jacks, { ...jacks.target.pays, fullHouse: 8, flush: 5, royal: 250 });
    expect(m.config?.id).toBe('jacks-85-short');
    expect(m.status).toBe('below-target');
    expect(formatRtp(m.config!.rtp)).toBe('96.06%');
    expect(costPer100(m.config!.rtp)).toContain('$3.94 per $100');
    expect(actualPreference(jacks, 'preserve', m).level).toBe('pass');
  });
  it('Jacks has a short-coin card that fits every short-coin Jacks table', () => {
    for (const c of knownConfigs(jacks).filter((k) => k.short)) {
      expect(cardFit(c).usable, c.id).toBe(true);
      expect(strategyFor(jacks, c).title).toContain('1–4 coins');
    }
  });
  it('every game has a short-coin card that fits its benchmark table at 1-4 coins', () => {
    for (const game of BASE_GAMES) {
      const short = config(game, `${game.target.id}-short`);
      expect(game.shortCoin.strategy, game.id).toBeDefined();
      expect(cardFit(short).usable, short.id).toBe(true);
      expect(strategyFor(game, short).title).toContain('1–4 coins');
    }
  });
  it('a line tied to the flush payout is dropped on flush-5 tables', () => {
    const lines = (id: string) => strategyFor(jacks, config(jacks, id)).lines.map((l) => l.rule);
    expect(lines('jacks-96-short')).toContain('flush:3:h>=2');
    expect(lines('jacks-85-short')).not.toContain('flush:3:h>=2');
  });
  it('states long-run cost per $100', () => {
    expect(costPer100(config(jacks, 'jacks-85').rtp)).toContain('$2.70 per $100');
    expect(costPer100(doubleBonus.target.rtp)).toContain('$0.17 gained');
  });
});

describe('game preference by goal', () => {
  it('bankroll goal prefers 9/6 Jacks over 10/7 Double Bonus despite the lower RTP', () => {
    expect(jacks.target.rtp).toBeLessThan(doubleBonus.target.rtp);
    expect(targetPreference(jacks, 'preserve').level).toBe('preferred');
    expect(targetPreference(doubleBonus, 'preserve').level).toBe('good');
  });
  it('return goal prefers Double Bonus and Deuces', () => {
    expect(targetPreference(doubleBonus, 'return').level).toBe('preferred');
    expect(targetPreference(deuces, 'return').level).toBe('preferred');
    expect(targetPreference(jacks, 'return').level).toBe('good');
  });
  it('state goal raises Bonus Streak and passes on base games', () => {
    expect(targetPreference(streak, 'state').level).toBe('preferred');
    expect(targetPreference(jacks, 'state').level).toBe('pass');
  });
  it('rewards goal prefers Ten Play', () => {
    expect(targetPreference(findGame('ten-play')!, 'rewards').level).toBe('preferred');
  });
  it('a weak actual paytable is a PASS, an unknown one is UNKNOWN', () => {
    const weak = matchPaytable(jacks, { ...jacks.target.pays, fullHouse: 8, flush: 5 });
    expect(actualPreference(jacks, 'preserve', weak).level).toBe('pass');
    const unknown = matchPaytable(jacks, { ...jacks.target.pays, straight: 5 });
    expect(actualPreference(jacks, 'preserve', unknown).level).toBe('unknown');
  });
  it('says in plain words when a paytable is no longer recommended', () => {
    const at = (pays: Record<string, number>) => ADVICE[actualPreference(jacks, 'preserve', matchPaytable(jacks, pays)).level];
    expect(at({ ...jacks.target.pays })).toBe('RECOMMENDED');
    expect(at({ ...jacks.target.pays, fullHouse: 8, flush: 5 })).toBe('NOT RECOMMENDED');
    expect(at({ ...jacks.target.pays, fullHouse: 8, flush: 5, royal: 250 })).toBe('NOT RECOMMENDED');
    expect(at({ ...jacks.target.pays, royal: 250 })).toBe('NOT RECOMMENDED'); // 9/6 at one credit: 98.37%
    expect(at({ ...jacks.target.pays, straight: 5 })).toBe('CANNOT RECOMMEND');
  });
  it('a lesser table never grades above the target table', () => {
    const nsud = matchPaytable(deuces, knownConfigs(deuces)[1].pays);
    expect(actualPreference(deuces, 'return', nsud).level).toBe('good');
    expect(actualPreference(deuces, 'preserve', nsud).level).toBe('good');
  });
  it('every game has a reasoned preference for every goal', () => {
    for (const game of GAMES) for (const goal of GOALS) {
      expect(game.preference[goal.id].reason.length).toBeGreaterThan(5);
    }
  });
});

describe('Bonus Streak threshold logic', () => {
  const cfg = (id: string) => streak.state!.configs.find((c) => c.id === id)!;
  const ddb = cfg('ddb-85-10play');

  it('qualifies on the next-hand total alone', () => {
    const d = evaluateState(ddb, { next1: 21 });
    expect(d.verdict).toBe('play');
    if (d.verdict === 'play') expect(d.deals).toBe(1);
  });
  it('one below every threshold is a pass', () => {
    expect(evaluateState(ddb, { next1: 20, next2: 33, next3: 42 }).verdict).toBe('pass');
  });
  it('project seed example (24 / 37 / 45) qualifies on all three', () => {
    const d = evaluateState(ddb, { next1: 24, next2: 37, next3: 45 });
    expect(d.verdict === 'play' && d.satisfied.length).toBe(3);
  });
  it('qualifying only on the three-hand total means playing three deals', () => {
    const d = evaluateState(ddb, { next1: 10, next2: 20, next3: 43 });
    expect(d.verdict === 'play' && d.deals).toBe(3);
    expect(exitText(3)).toContain('3 deals');
  });
  it('does not pass until every total has been entered', () => {
    expect(evaluateState(ddb, { next1: 12 }).verdict).toBe('incomplete');
  });
  it('thresholds are configuration-specific', () => {
    const state = { next1: 21, next2: 33, next3: 43 };
    expect(evaluateState(ddb, state).verdict).toBe('play');
    expect(evaluateState(cfg('ddb-65-5play'), { next1: 10, next2: 17, next3: 25 }).verdict).toBe('pass');
    expect(evaluateState(cfg('dw-10play'), { next1: 20, next2: 33, next3: 43 }).verdict).toBe('play'); // next2 >= 32
    expect(evaluateState(ddb, { next1: 20, next2: 33, next3: 42 }).verdict).toBe('pass');
  });
  it('an unlisted configuration has no rule, whatever the state', () => {
    expect(evaluateState(null, { next1: 99, next2: 99, next3: 99 }).verdict).toBe('no-rule');
  });
  it('3-play Double Double Bonus 6/5 uses the published 7 / 10 thresholds', () => {
    const three = cfg('ddb-65-3play');
    expect(evaluateState(three, { next1: 7 }).verdict).toBe('play');
    expect(evaluateState(three, { next1: 6, next2: 10 })).toMatchObject({ verdict: 'play', deals: 2 });
    expect(evaluateState(three, { next1: 6, next2: 9 }).verdict).toBe('pass');
  });
  it('the 10-play Deuces thresholds are labelled with the pay table the source assumed', () => {
    expect(cfg('dw-10play').label).toContain('25/16/13/4/3/2/2');
    expect(cfg('dw-5play').label).toContain('25/15/10/4/3/2/2');
  });
});

describe('plain Ultimate X', () => {
  const ux = findGame('ultimate-x') as FeatureGame;
  const play = (hands: number) => ux.state!.configs.find((c) => c.hands === hands)!;
  it('qualifies as soon as any line shows a multiplier above 1', () => {
    expect(evaluateState(play(10), { next1: 10 }).verdict).toBe('pass'); // ten lines at 1x: nothing left behind
    expect(evaluateState(play(10), { next1: 11 })).toMatchObject({ verdict: 'play', deals: 1 });
    expect(evaluateState(play(3), { next1: 4 }).verdict).toBe('play');
    expect(evaluateState(play(5), { next1: 5 }).verdict).toBe('pass');
  });
  it('tells the player to bet five coins, not the ten-coin feature bet, and leave', () => {
    for (const c of ux.state!.configs) {
      expect(c.exit).toMatch(/one deal at five coins per line/);
      expect(c.exit).toMatch(/then leave/);
    }
  });
  it('rises under the state goal now that the rule is published', () => {
    expect(targetPreference(ux, 'state').level).toBe('preferred');
  });
  it('an unlisted hand count still has no rule', () => {
    expect(evaluateState(null, { next1: 40 }).verdict).toBe('no-rule');
  });
});

describe('wager exposure', () => {
  it('quarter Ten Play at max coins is $12.50 a deal', () => expect(totalWager(0.25, 5, 10)).toBe(12.5));
  it('quarter 50-play at one credit is also $12.50 a deal', () => expect(totalWager(0.25, 1, 50)).toBe(12.5));
  it('Bonus Streak costs 10 credits a hand', () => expect(totalWager(0.25, streak.wager.coinsPerHand, 10)).toBe(25));
});

describe('source discipline', () => {
  const check = (ids: string[], where: string) => {
    expect(ids.length, `${where} has no source`).toBeGreaterThan(0);
    for (const id of ids) expect(SOURCES[id], `${where}: unknown source ${id}`).toBeDefined();
  };
  it('every paytable config and strategy cites a known source', () => {
    for (const game of BASE_GAMES) {
      for (const c of knownConfigs(game)) check(c.sources, c.id);
      check(game.strategy.sources, `${game.id} strategy`);
    }
  });
  it('every state threshold config cites a known source', () => {
    for (const game of FEATURE_GAMES) for (const c of game.state?.configs ?? []) check(c.sources, c.id);
  });
  it('every published source was read on the live page, with a date', () => {
    for (const [id, source] of Object.entries(SOURCES)) {
      if (id === 'solver') continue;
      expect(source.strength, id).toBe('published');
      expect(source.lastVerified, id).toBe('2026-11-28');
      expect(source.url, id).toMatch(/^https:\/\/wizardofodds\.com\//);
    }
  });
  it('feature facts only cite known sources', () => {
    for (const game of FEATURE_GAMES) for (const f of game.facts) for (const id of f.sources) expect(SOURCES[id]).toBeDefined();
  });
});
