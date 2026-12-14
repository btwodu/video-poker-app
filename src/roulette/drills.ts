/**
 * Practice questions for roulette payouts. Every answer is worked out from the
 * payouts in src/data/roulette.json and the bets the wheel has; nothing is typed
 * in. Questions are multiple choice, built from a random source passed in so
 * tests can repeat them.
 */
import config from '../data/roulette.json';
import { spotsFor, type BetType, type Cents, type Pattern, type Spot, type Wheel } from './bets';
import { settleSpin } from './practice';

export type DrillId = 'payout' | 'total' | 'net';
export const DRILLS: { id: DrillId; name: string; about: string }[] = [
  { id: 'payout', name: 'What it wins', about: 'What a winning bet pays on top of your stake, for every kind of bet on the layout.' },
  { id: 'total', name: 'What comes back', about: 'The win plus your returned bet. A payout written “for 1” counts the bet in this way, so “2 for 1” is the same as 1 to 1.' },
  { id: 'net', name: 'A whole spin', about: 'Several bets, one number: what the spin leaves you up or down once the losing bets are taken.' },
];

export interface Question {
  drill: DrillId;
  /** What the question practises, for the weak-spot list. */
  topic: string;
  prompt: string;
  choices: string[];
  /** Index of the right choice. */
  answer: number;
  explain: string;
  /** For a whole-spin question: the bets and the number that came up. */
  bets?: Pattern;
  pocket?: string;
}

type Random = () => number;
const pick = <T,>(random: Random, list: readonly T[]): T => list[Math.floor(random() * list.length)];
function shuffle<T>(random: Random, list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const dollars = (cents: Cents): string => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const signed = (cents: Cents): string => (cents === 0 ? '$0' : `${cents > 0 ? '+' : '−'}${dollars(Math.abs(cents))}`);

export const TYPE_NAMES: Record<BetType, string> = {
  straight: 'Straight up', split: 'Split', street: 'Street', trio: 'Trio', corner: 'Corner', firstFour: 'First four',
  basket: 'Top line', sixLine: 'Six line', dozen: 'Dozen', column: 'Column', evenMoney: 'Even money',
};
const AMOUNTS: Cents[] = config.drills.amountsCents;
const PAYS = [...new Set(Object.values(config.payouts))].sort((a, b) => a - b);

/** One spot of a randomly chosen kind, so rare kinds come up as often as common ones. */
function anySpot(random: Random, w: Wheel, types?: BetType[]): Spot {
  const spots = spotsFor(w);
  const kinds = (types ?? [...new Set(spots.map((s) => s.type))]).filter((t) => spots.some((s) => s.type === t));
  const type = pick(random, kinds);
  return pick(random, spots.filter((s) => s.type === type));
}

/**
 * The right amount plus three wrong ones, in order. The first wrong amount given is the
 * slip the drill most wants to catch, so it is always offered. `format` turns cents into the text shown.
 */
function choicesFor(random: Random, right: Cents, wrong: Cents[], step: Cents, format: (c: Cents) => string, allowNegative = false) {
  const ok = (c: Cents) => c !== right && (allowNegative || c > 0);
  const others = [...new Set(wrong.filter(ok))];
  for (let n = 1; others.length < 3; n++) for (const c of [right + n * step, right - n * step]) if (ok(c) && !others.includes(c)) others.push(c);
  const chosen = [right, others[0], ...shuffle(random, others.slice(1)).slice(0, 2)].sort((a, b) => a - b);
  return { choices: chosen.map(format), answer: chosen.indexOf(right) };
}

/** Payouts a player might confuse with the right one: the nearest few on the layout. */
const nearPays = (pays: number): number[] => [...PAYS].sort((a, b) => Math.abs(a - pays) - Math.abs(b - pays)).filter((p) => p !== pays).slice(0, 4);

function payoutQuestion(random: Random, w: Wheel, total: boolean): Question {
  const s = anySpot(random, w), amount = pick(random, AMOUNTS);
  const win = amount * s.pays, back = win + amount;
  const sum = `${s.label} pays ${s.pays} to 1: ${dollars(amount)} × ${s.pays} = ${dollars(win)}.`;
  if (!total) {
    return {
      drill: 'payout', topic: `${TYPE_NAMES[s.type]}: what it wins`,
      prompt: `You have ${dollars(amount)} on ${s.label} and it wins. What does it win, not counting your bet?`,
      ...choicesFor(random, win, [back, ...nearPays(s.pays).map((p) => amount * p)], amount, dollars),
      explain: `${sum} Your ${dollars(amount)} bet stays yours as well, so ${dollars(back)} comes back in all.`,
    };
  }
  return {
    drill: 'total', topic: `${TYPE_NAMES[s.type]}: what comes back`,
    prompt: `You have ${dollars(amount)} on ${s.label} and it wins. How much comes back in total, counting your bet?`,
    ...choicesFor(random, back, [win, back + amount, ...nearPays(s.pays).map((p) => amount * (p + 1))], amount, dollars),
    explain: `${sum} Add your ${dollars(amount)} bet: ${dollars(back)} in total. Written “for 1”, this bet pays ${s.pays + 1} for 1.`,
  };
}

const OUTSIDE: BetType[] = ['dozen', 'column', 'evenMoney'];
const INSIDE: BetType[] = ['straight', 'split', 'street', 'corner', 'sixLine'];

function netQuestion(random: Random, w: Wheel): Question {
  // One or two outside bets and one or two inside bets, like a real pattern.
  const spots: Spot[] = [];
  const add = (types: BetType[]) => { for (let tries = 0; tries < 20; tries++) { const s = anySpot(random, w, types); if (!spots.some((x) => x.id === s.id)) { spots.push(s); return; } } };
  add(OUTSIDE); if (random() < 0.5) add(OUTSIDE);
  add(INSIDE); if (spots.length < 3 || random() < 0.3) add(INSIDE);
  const bets: Pattern = {};
  for (const s of spots) bets[s.id] = pick(random, OUTSIDE.includes(s.type) ? AMOUNTS.filter((a) => a >= 500) : AMOUNTS.filter((a) => a <= 500));
  // Usually a number at least one bet covers, so the question is about mixing wins and losses.
  const covered = [...new Set(spots.flatMap((s) => s.pockets))];
  const pocket = random() < 0.8 ? pick(random, covered) : pick(random, w.pockets);
  const settled = settleSpin(bets, w, pocket);
  const won = settled.lines.filter((l) => l.net > 0), lost = settled.lines.filter((l) => l.net < 0);
  const wins = won.reduce((t, l) => t + l.net, 0), losses = -lost.reduce((t, l) => t + l.net, 0);
  const staked = settled.lines.reduce((t, l) => t + l.amount, 0);
  const list = spots.map((s) => `${dollars(bets[s.id])} on ${s.label}`);
  const parts = settled.lines.map((l) => `${l.label} ${l.net > 0 ? `won ${dollars(l.net)}` : `lost ${dollars(-l.net)}`}`);
  return {
    drill: 'net', topic: won.length === 0 ? 'Whole spin: every bet loses' : lost.length === 0 ? 'Whole spin: every bet wins' : 'Whole spin: wins and losses',
    prompt: `You have ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}. The ball lands on ${pocket}. What is the spin's result?`,
    // Usual slips: counting only the wins, counting the returned stakes as winnings, or taking every bet as lost.
    ...choicesFor(random, settled.net, [wins, wins + won.reduce((t, l) => t + l.amount, 0) - losses, -staked, wins - staked], Math.min(...Object.values(bets)), signed, true),
    explain: `${parts.join('; ')}. ${won.length ? `${dollars(wins)} won` : 'Nothing won'}${lost.length ? `, ${dollars(losses)} lost` : ''}: ${signed(settled.net)}.`,
    bets, pocket,
  };
}

export function nextQuestion(drill: DrillId | 'mixed', random: Random, w: Wheel): Question {
  const id = drill === 'mixed' ? pick(random, DRILLS).id : drill;
  return id === 'net' ? netQuestion(random, w) : payoutQuestion(random, w, id === 'total');
}
