import { num, type SlotModule } from './types';

/** Cash Falls: the observable is how close the fullest reel is to a full column of coins. */
export const cashFalls: SlotModule = {
  inputs() {
    return [{
      key: 'missing', label: 'Fewest coins missing on any one reel', min: 1, max: 4, step: 1,
      choices: [{ value: 1, label: '1' }, { value: 2, label: '2' }, { value: 3, label: '3' }, { value: 4, label: '4 or more' }],
      help: 'Look at the reel closest to a full column of coins and count its empty positions.',
    }];
  },

  fixedPanel(config) {
    const entry = num(config.fixed.entry_max_missing);
    return [
      entry === null ? 'Entry rule not sourced'
        : `Entry: a reel missing ${entry === 1 ? 'one coin' : `${entry} coins or fewer`} from a full column`,
      `A coin stays for ${config.fixed.coin_lock_spins} spins; a new coin on that reel restarts the count`,
      typeof config.fixed.exceptions === 'string' ? `Published exceptions, for judgement only: ${config.fixed.exceptions}` : 'No exceptions stored',
      config.fixed.state_per_bet === null
        ? 'Not verified whether coins are kept per bet — check on the cabinet.'
        : config.fixed.state_per_bet ? 'Coins are kept per bet.' : 'Coins are shared across bets.',
    ];
  },

  evaluate(inputs, config) {
    const entry = num(config.fixed.entry_max_missing);
    if (entry === null) return { status: 'NO_RULE', reason: 'No sourced entry rule' };
    const missing = inputs.missing ?? 4;
    if (missing <= entry) {
      return {
        status: 'QUALIFIES', playUntil: 'that reel fills or its coins drop off',
        thesis: `A reel is ${missing} coin${missing === 1 ? '' : 's'} short of a cash fall`, others: [],
      };
    }
    return { status: 'PASS', reason: `Closest reel is ${missing === 4 ? '4 or more' : missing} coins short, need ${entry} or fewer` };
  },

  exitEvents: ['Cash fall hit', 'Coins dropped off'],
};
