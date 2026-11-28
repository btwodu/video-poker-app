import { num, type SlotModule } from './types';

/** Buffalo Ascension: the observable is the ways-to-win count shown on the bet buttons. */
export const ascension: SlotModule = {
  inputs(config) {
    return [{
      key: 'ways', label: 'Ways to win shown', step: 1, coarseStep: 16,
      min: num(config.fixed.ways_min) ?? 1024, max: num(config.fixed.ways_max) ?? 5488,
      help: 'Read the ways count for the bet you intend to play from its bet button, and type it exactly.',
    }];
  },

  fixedPanel(config) {
    const entry = num(config.fixed.entry_ways);
    const stampede = num(config.fixed.super_stampede_entry_ways);
    return [
      entry === null ? 'Entry threshold not sourced' : `Entry: ${entry.toLocaleString('en-US')} ways to win or more`,
      stampede === null ? 'No Super Stampede exception stored'
        : `With a Super Stampede at the top of reel 2 or 4 the play point is lower (${stampede.toLocaleString('en-US')}, thinly supported)`,
      'Reels 2–4 grow from 4 to 7 positions; a reel that is hit at 7 pays its award and resets to 4, which lowers the ways count.',
      config.fixed.state_per_bet === null
        ? 'Not verified whether the ways count is kept per bet — check on the cabinet.'
        : config.fixed.state_per_bet ? 'The ways count is kept per bet.' : 'The ways count is shared across bets.',
    ];
  },

  evaluate(inputs, config) {
    const entry = num(config.fixed.entry_ways);
    if (entry === null) return { status: 'NO_RULE', reason: 'No sourced entry threshold' };
    const ways = inputs.ways ?? 0;
    if (ways >= entry) {
      return { status: 'QUALIFIES', playUntil: `the ways count drops below ${entry.toLocaleString('en-US')}`, thesis: `${ways} ways ≥ ${entry}`, others: [] };
    }
    return { status: 'PASS', reason: `${ways} ways is below ${entry}` };
  },

  exitEvents: ['A reel reset'],
};
