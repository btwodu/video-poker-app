/** "Confirm the cabinet": answers that identify which machine this is. Stored on the device. */
import { load, save } from '../storage/store';
import type { Identity, IdentifyQuestion, SlotConfig } from './types';

const KEY = 'slot-identity';

export const readIdentity = (): Identity => load<Identity>(KEY, {});
export const writeIdentity = (identity: Identity): void => save(KEY, identity);

/**
 * The answer that currently holds for a question on this game. A question that
 * switches between games is answered by whichever game is open.
 */
export function currentAnswer(config: SlotConfig, question: IdentifyQuestion, identity: Identity): string | undefined {
  const self = question.options.find((o) => o.selects === config.id);
  return self ? self.label : identity[question.key];
}

/** Only the answers relevant to this game, for the log. */
export function identityFor(config: SlotConfig, identity: Identity): Identity {
  const out: Identity = {};
  for (const q of config.identify ?? []) {
    const answer = currentAnswer(config, q, identity);
    if (answer !== undefined) out[q.key] = answer;
  }
  return out;
}

/** Apply the fixed-value overrides of answered questions. Switching games is handled by the screen. */
export function applyIdentity(config: SlotConfig, identity: Identity): SlotConfig {
  const fixed = { ...config.fixed };
  let changed = false;
  for (const q of config.identify ?? []) {
    const chosen = q.options.find((o) => o.label === identity[q.key]);
    if (chosen?.sets) { Object.assign(fixed, chosen.sets); changed = true; }
  }
  return changed ? { ...config, fixed } : config;
}

export function affectsLabel(affects: IdentifyQuestion['affects']): string {
  switch (affects) {
    case 'rule': return 'changes what you enter';
    case 'threshold': return 'changes the entry number';
    case 'validity': return 'changes whether your reading holds at other bets';
    case 'log_only': return 'logged only, changes nothing yet';
  }
}
