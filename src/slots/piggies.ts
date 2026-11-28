import { num, type Bet, type InputField, type Inputs, type SlotConfig, type SlotModule, type Verdict } from './types';

const money = (v: number) => `$${v.toFixed(2)}`;

function commonInputs(config: SlotConfig): InputField[] {
  const jackpot = (key: string, label: string): InputField =>
    ({ key, label, min: 0, max: 999999.99, step: 0.01, widget: 'currency' });
  return [
    {
      key: 'blue_free_spins', label: 'Blue free spins', step: 1, coarseStep: 10,
      min: num(config.fixed.blue_reset) ?? 9, max: num(config.fixed.blue_max) ?? 100,
      help: 'Enter the number shown on the Blue Pig meter.',
    },
    jackpot('yellow_mini', 'Mini'), jackpot('yellow_minor', 'Minor'),
    jackpot('yellow_maxi', 'Maxi'), jackpot('yellow_major', 'Major'),
  ];
}

function derived(inputs: Inputs, config: SlotConfig, bet: Bet): string[] {
  if (!(bet > 0)) return [];
  const lowPair = (inputs.yellow_mini ?? 0) + (inputs.yellow_minor ?? 0);
  const lines = [`Mini + Minor: ${money(lowPair)} = ${(lowPair / bet).toFixed(1)}× bet`];
  if (num(config.fixed.yellow_low_pair_entry_multiple) === null && num(config.fixed.red_entry) === null) {
    lines.push('Yellow and Red are tracked only: no sourced entry rule for either.');
  }
  return lines;
}

function fixedPanel(config: SlotConfig, bet: Bet, redLine: string): string[] {
  const blueEntry = num(config.fixed.blue_entry);
  const conservative = num(config.fixed.blue_conservative_reference);
  const yellowEntry = num(config.fixed.yellow_low_pair_entry_multiple);
  const redEntry = num(config.fixed.red_entry);
  return [
    blueEntry === null ? 'Blue entry threshold not sourced' : `Blue qualifies at ${blueEntry}+ free spins`,
    conservative === null ? 'No conservative Blue reference stored' : `Some players wait for about ${conservative} (context only)`,
    `State is saved by active bet option; current bet ${money(bet)}`,
    redLine,
    yellowEntry === null ? 'Yellow: tracked only (no sourced rule)' : `Yellow qualifies at ${yellowEntry}× bet (Mini + Minor)`,
    redEntry === null ? 'Red: tracked only (no sourced rule)' : `Red qualifies at ${redEntry}`,
  ];
}

function evaluatePiggies(inputs: Inputs, config: SlotConfig, bet: Bet, redKey: string, redName: string): Verdict {
  const blueEntry = num(config.fixed.blue_entry);
  if (blueEntry === null) return { status: 'NO_RULE', reason: 'Blue entry threshold is not sourced' };

  const theses: { name: string; playUntil: string }[] = [];
  const blue = inputs.blue_free_spins ?? 0;
  if (blue >= blueEntry) theses.push({ name: `Blue ${blue} free spins`, playUntil: 'Blue triggers' });

  // Yellow and Red stay dormant until a cited threshold is entered in the config.
  const yellowEntry = num(config.fixed.yellow_low_pair_entry_multiple);
  if (yellowEntry !== null && bet > 0) {
    const multiple = ((inputs.yellow_mini ?? 0) + (inputs.yellow_minor ?? 0)) / bet;
    if (multiple >= yellowEntry) theses.push({ name: `Yellow Mini + Minor ${multiple.toFixed(1)}× bet`, playUntil: 'Yellow triggers' });
  }
  const redEntry = num(config.fixed.red_entry);
  if (redEntry !== null && (inputs[redKey] ?? 0) >= redEntry) {
    theses.push({ name: `${redName} ${inputs[redKey] ?? 0}`, playUntil: 'Red triggers' });
  }

  if (theses.length > 0) {
    const [primary, ...rest] = theses;
    return { status: 'QUALIFIES', playUntil: primary.playUntil, thesis: primary.name, others: rest.map((t) => t.name) };
  }
  return {
    status: 'PASS',
    reason: `Blue ${blue} is below ${blueEntry}${yellowEntry === null && redEntry === null ? '; Yellow and Red have no sourced rule' : ''}`,
  };
}

const exitEvents = ['Blue triggered', 'Yellow triggered', 'Red triggered'];

export const mealTicket: SlotModule = {
  inputs(config) {
    return [
      ...commonInputs(config),
      {
        key: 'red_removed_count', label: 'Red symbols removed', min: 1, max: 6, step: 1, widget: 'buttons',
        choices: [
          { value: 1, label: '10' }, { value: 2, label: '10 + J' }, { value: 3, label: '+ Q' },
          { value: 4, label: '+ K' }, { value: 5, label: '+ A' }, { value: 6, label: '+ Gold' },
        ],
        help: 'Choose the furthest symbol marked X. Removal order is fixed.',
      },
    ];
  },
  fixedPanel: (config, bet) =>
    fixedPanel(config, bet, 'Red removes 10 → J → Q → K → A → Gold Bars; after Red resolves it resets with 10 removed.'),
  derived,
  evaluate: (inputs, config, bet) => evaluatePiggies(inputs, config, bet, 'red_removed_count', 'Red removed symbols'),
  exitEvents,
};

export const hogWild: SlotModule = {
  inputs(config) {
    return [
      ...commonInputs(config),
      {
        key: 'red_wild_count', label: 'Red wilds', min: 15, max: 100, step: 1, widget: 'buttons',
        choices: [15, 30, 45, 60, 75, 100].map((value) => ({ value, label: String(value) })),
        help: 'The meter adds 15 at a time; from 75 the next increase is 25 to the 100 maximum.',
      },
    ];
  },
  fixedPanel: (config, bet) => fixedPanel(config, bet, 'Red starts/resets at 15 wilds, rises by 15, and can jump 75 → 100.'),
  derived,
  evaluate: (inputs, config, bet) => evaluatePiggies(inputs, config, bet, 'red_wild_count', 'Red wilds'),
  exitEvents,
};
