import { num, type SlotModule } from './types';

export const buffaloLink: SlotModule = {
  inputs(config) {
    const terminal = num(config.fixed.terminal) ?? 1800;
    return [{ key: 'meter', label: 'Buffalo collected', min: 0, max: terminal, step: 1, coarseStep: 10 }];
  },

  fixedPanel(config) {
    const entry = num(config.fixed.entry);
    const low = num(config.fixed.published_range_low);
    const high = num(config.fixed.published_range_high);
    return [
      `Must hit before ${config.fixed.terminal}; counter resets to ${config.fixed.reset}`,
      entry === null ? 'Entry threshold not sourced' : `Entry: ${entry}+ Buffalo`,
      low !== null && high !== null ? `Published guidance range: ${low}–${high}` : 'Published range not stored',
      'Counter state is bet/denomination-specific; evaluate the state at the wager you intend to play.',
    ];
  },

  evaluate(inputs, config) {
    const entry = num(config.fixed.entry);
    if (entry === null) return { status: 'NO_RULE', reason: 'No sourced entry threshold' };
    const meter = inputs.meter ?? 0;
    if (meter >= entry) {
      return { status: 'QUALIFIES', playUntil: 'Free Feature triggers', thesis: `Buffalo meter ${meter} ≥ ${entry}`, others: [] };
    }
    return { status: 'PASS', reason: `${meter} is below ${entry}` };
  },

  exitEvents: ['Feature hit'],
};
