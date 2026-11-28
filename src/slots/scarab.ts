import { num, type SlotModule } from './types';

export const scarab: SlotModule = {
  inputs(config) {
    const cycle = num(config.fixed.cycle_length) ?? 10;
    const rows = num(config.fixed.rows) ?? 3;
    return [
      { key: 'spin', label: 'Game shown (last completed)', min: 1, max: cycle, step: 1, help: `If the cabinet shows Game ${cycle} of ${cycle}, the next paid spin starts a new cycle.` },
      { key: 'gold_r1', label: 'Gold on reel 1', min: 0, max: rows, step: 1 },
      { key: 'gold_r2', label: 'Gold on reel 2', min: 0, max: rows, step: 1 },
      { key: 'gold_r3', label: 'Gold on reel 3', min: 0, max: rows, step: 1 },
    ];
  },

  fixedPanel(config) {
    const early = num(config.fixed.early_max_spin);
    const earlyGold = num(config.fixed.early_min_gold);
    const lateGold = num(config.fixed.late_min_gold);
    return [
      `${config.fixed.cycle_length}-spin cycle; gold positions turn wild on the last spin`,
      early === null || earlyGold === null || lateGold === null
        ? 'Entry thresholds not sourced'
        : `Through spin ${early}: ${earlyGold}+ gold on reels 1–3. After: ${lateGold}+`,
      config.fixed.state_per_bet === null
        ? 'Not verified whether gold positions change with the bet — check on the cabinet.'
        : config.fixed.state_per_bet ? 'Gold positions are kept per bet.' : 'Gold positions are shared across bets.',
    ];
  },

  evaluate(inputs, config) {
    const early = num(config.fixed.early_max_spin);
    const earlyGold = num(config.fixed.early_min_gold);
    const lateGold = num(config.fixed.late_min_gold);
    if (early === null || earlyGold === null || lateGold === null) {
      return { status: 'NO_RULE', reason: 'Scarab thresholds are not sourced' };
    }
    const spin = inputs.spin ?? 1;
    const cycle = num(config.fixed.cycle_length) ?? 10;
    if (spin >= cycle) {
      return { status: 'PASS', reason: `Game ${cycle} of ${cycle} is complete; the next spin starts a fresh cycle` };
    }
    const gold = (inputs.gold_r1 ?? 0) + (inputs.gold_r2 ?? 0) + (inputs.gold_r3 ?? 0);
    const need = spin <= early ? earlyGold : lateGold;
    if (gold >= need) {
      return { status: 'QUALIFIES', playUntil: `spin ${cycle} resolves`, thesis: `${gold} gold on reels 1–3 at spin ${spin}`, others: [] };
    }
    return { status: 'PASS', reason: `${gold} gold on reels 1–3, need ${need} at spin ${spin}` };
  },

  exitEvents: ['Cycle complete'],
};
