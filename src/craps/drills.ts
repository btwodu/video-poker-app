/**
 * Practice questions for the craps trainer. Every answer is worked out from the
 * payouts in src/data/craps.json and the exact bet maths; nothing is typed in.
 * Questions are multiple choice, built from a random source passed in so tests
 * can repeat them.
 */
import config from '../data/craps.json';
import { allBets, POINTS, trueOdds, type BetMath, type Point, type TableRules } from './bets';
import { percent, toNumber } from './frac';
import { betName, resolutionText } from './coach';
import { bet, oddsAmount, onTable, payout, placeSixEightUnit, rollTable, type Cents, type Table, type TableBet } from './table';

export type DrillId = 'payout' | 'roll' | 'odds' | 'cheaper';
export const DRILLS: { id: DrillId; name: string; about: string }[] = [
  { id: 'payout', name: 'Payouts', about: 'What a winning bet pays, for every bet on the practice table, so you can check the dealer and size bets that pay in full.' },
  { id: 'roll', name: 'A whole roll', about: 'Several bets on the table and one roll of the dice: what the roll leaves you up or down, and which bets it did not touch.' },
  { id: 'odds', name: 'Odds amounts', about: 'How much to put behind the line for full odds on each point.' },
  { id: 'cheaper', name: 'Cheapest bet', about: 'Which of three bets costs the least per dollar.' },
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
  /** For a whole-roll question: the table before the roll, and the dice. */
  table?: Table;
  dice?: [number, number];
}

type Random = () => number;
const pick = <T,>(random: Random, list: readonly T[]): T => list[Math.floor(random() * list.length)];
function shuffle<T>(random: Random, list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const dollars = (cents: Cents): string => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const PAY = config.payouts;
const ratioOf = (table: unknown, key: number): [number, number] => (table as Record<string, number[]>)[String(key)] as [number, number];

/** Money answers: the right amount plus three wrong ones a player might plausibly give. */
function moneyChoices(random: Random, right: Cents, wrong: Cents[]): { choices: string[]; answer: number } {
  const others = [...new Set(wrong.filter((w) => w > 0 && w !== right))];
  // Top up with nearby amounts if the plausible mistakes were too few.
  for (let step = 1; others.length < 3; step++) {
    for (const w of [right + step * 500, right - step * 500]) if (w > 0 && w !== right && !others.includes(w)) others.push(w);
  }
  const chosen = shuffle(random, [right, ...shuffle(random, others).slice(0, 3)]).sort((a, b) => a - b);
  return { choices: chosen.map(dollars), answer: chosen.indexOf(right) };
}

const NEAR_RATIOS: [number, number][] = [[1, 1], [7, 6], [6, 5], [7, 5], [3, 2], [9, 5], [2, 1], [1, 2], [2, 3], [5, 6]];
const LONG_RATIOS: [number, number][] = [[4, 1], [5, 1], [7, 1], [8, 1], [9, 1], [10, 1], [15, 1], [16, 1], [30, 1], [31, 1]];
const wrongPays = (amount: Cents, ratios: [number, number][]): Cents[] => ratios.map(([n, d]) => payout(amount, n, d));

function payoutQuestion(random: Random, rules: TableRules): Question {
  const kind = pick(random, ['place', 'place', 'take', 'take', 'lay', 'field', 'hard', 'prop', 'line', 'big', 'buy', 'horn'] as const);
  let topic: string, prompt: string, right: Cents, explain: string, pool = NEAR_RATIOS, amount: Cents;

  if (kind === 'place') {
    const n = pick(random, POINTS);
    const [a, b] = ratioOf(PAY.place, n);
    amount = (n === 6 || n === 8 ? 600 : 500) * pick(random, [1, 2, 3, 5]);
    right = payout(amount, a, b);
    topic = n === 6 || n === 8 ? 'Place 6 and 8' : n === 5 || n === 9 ? 'Place 5 and 9' : 'Place 4 and 10';
    prompt = `You have ${dollars(amount)} placed on the ${n} and it rolls. What does it pay?`;
    explain = `Place ${n} pays ${a} to ${b}: ${dollars(amount)} ÷ ${b} × ${a} = ${dollars(right)}.`;
  } else if (kind === 'take') {
    const n = pick(random, POINTS);
    const odds = trueOdds(n);
    amount = (n === 5 || n === 9 ? 1000 : n === 6 || n === 8 ? 500 : 500) * pick(random, [1, 2, 4, 5]);
    right = payout(amount, odds.n, odds.d);
    topic = n === 6 || n === 8 ? 'Odds on 6 and 8' : n === 5 || n === 9 ? 'Odds on 5 and 9' : 'Odds on 4 and 10';
    prompt = `The point is ${n}. You have ${dollars(amount)} in odds behind the pass line and the point is made. What do the odds pay?`;
    explain = `Odds on the ${n} pay ${odds.n} to ${odds.d}: ${dollars(amount)} ÷ ${odds.d} × ${odds.n} = ${dollars(right)}.`;
  } else if (kind === 'lay') {
    const n = pick(random, POINTS);
    const odds = trueOdds(n);
    amount = odds.n * 100 * pick(random, [2, 5, 10]);
    right = payout(amount, odds.d, odds.n);
    topic = 'Laying odds';
    prompt = `The point is ${n}. You have laid ${dollars(amount)} in odds behind don't pass and a seven rolls. What do the odds pay?`;
    explain = `Laid odds against the ${n} pay ${odds.d} to ${odds.n}: ${dollars(amount)} ÷ ${odds.n} × ${odds.d} = ${dollars(right)}.`;
  } else if (kind === 'field') {
    const total = pick(random, [2, 12, 12, 4, 11]);
    const multiple = total === 2 ? PAY.field.two[0] : total === 12 ? rules.field12 : 1;
    amount = 500 * pick(random, [1, 2, 3, 5]);
    right = amount * multiple;
    topic = 'Field';
    pool = [[1, 1], [2, 1], [3, 1], [3, 2]];
    prompt = `You have ${dollars(amount)} on the field and a ${total} rolls. What does it pay?`;
    explain = total === 12
      ? `On your table the field pays ${multiple === 3 ? 'triple' : 'double'} on 12: ${dollars(right)}.`
      : total === 2 ? `The field pays double on 2: ${dollars(right)}.` : `The field pays even money on 3, 4, 9, 10 and 11: ${dollars(right)}.`;
  } else if (kind === 'line') {
    const which = pick(random, ['pass', 'come', 'dontPass'] as const);
    const n = pick(random, POINTS);
    amount = rules.minimumCents * pick(random, [1, 2, 3, 5]);
    right = amount;
    topic = 'Line bets';
    prompt = which === 'pass' ? `You have ${dollars(amount)} on the pass line, with no odds, and the point of ${n} is made. What does it pay?`
      : which === 'come' ? `Your ${dollars(amount)} come bet is on the ${n}, with no odds, and the ${n} rolls. What does it pay?`
        : `You have ${dollars(amount)} on don't pass, with no odds, the point is ${n} and a seven rolls. What does it pay?`;
    explain = `Pass, come, don't pass and don't come all pay even money on the flat bet, whatever the number: ${dollars(right)}. Only the odds are paid by the number.`;
  } else if (kind === 'big') {
    const n = pick(random, [6, 8]);
    amount = 600 * pick(random, [1, 2, 5]);
    right = payout(amount, PAY.big[0], PAY.big[1]);
    const [a, b] = ratioOf(PAY.place, n);
    topic = 'Big 6 and 8';
    prompt = `You have ${dollars(amount)} on the big ${n} and ${n === 8 ? 'an' : 'a'} ${n} rolls. What does it pay?`;
    explain = `Big ${n} pays even money: ${dollars(right)}. The same ${dollars(amount)} placed on the ${n} would have paid ${a} to ${b}: ${dollars(payout(amount, a, b))}.`;
  } else if (kind === 'buy') {
    const n = pick(random, [4, 10] as const);
    amount = 2000 * pick(random, [1, 2, 5]);
    const odds = trueOdds(n), full = payout(amount, odds.n, odds.d);
    const fee = Math.floor((amount * PAY.buyCommission[0]) / PAY.buyCommission[1]);
    const onWin = rules.buyCommission === 'onWin';
    right = onWin ? full - fee : full;
    topic = 'Buy bets';
    pool = [[9, 5], [3, 2], [1, 1], [2, 1], [19, 10], [39, 20]];
    prompt = `You have ${dollars(amount)} buying the ${n} and it rolls. ${onWin ? 'Your table takes the 5% commission out of a win.' : 'You paid the 5% commission when you made the bet.'} What are you paid?`;
    explain = onWin
      ? `A buy bet pays the true odds of ${odds.n} to ${odds.d}: ${dollars(full)}, less 5% of the ${dollars(amount)} bet (${dollars(fee)}): ${dollars(right)}.`
      : `A buy bet pays the true odds of ${odds.n} to ${odds.d}: ${dollars(full)}. The ${dollars(fee)} commission was paid when the bet went up.`;
  } else if (kind === 'horn') {
    const total = pick(random, [2, 3, 11, 12]);
    amount = 400 * pick(random, [1, 2, 3, 5]);
    const quarter = amount / 4;
    const pays = total === 2 ? PAY.aces : total === 3 ? PAY.aceDeuce : total === 11 ? PAY.yo : PAY.boxcars;
    const win = payout(quarter, pays[0], pays[1]);
    right = win - 3 * quarter;
    topic = 'Horn';
    pool = LONG_RATIOS;
    prompt = `You have ${dollars(amount)} on the horn, ${dollars(quarter)} on each of 2, 3, 11 and 12, and ${total === 11 ? 'an' : 'a'} ${total} rolls. What are you ahead on the roll?`;
    explain = `The ${dollars(quarter)} on ${total} pays ${pays[0]} to ${pays[1]}: ${dollars(win)}. The other three parts lose ${dollars(3 * quarter)}. Ahead ${dollars(right)}.`;
  } else if (kind === 'hard') {
    const n = pick(random, [4, 6, 8, 10]);
    const [a, b] = ratioOf(PAY.hardways, n);
    amount = 100 * pick(random, [1, 2, 5]);
    right = payout(amount, a, b);
    topic = 'Hardways';
    pool = LONG_RATIOS;
    prompt = `You have ${dollars(amount)} on the hard ${n} and ${n / 2}-${n / 2} rolls. What does it pay?`;
    explain = `Hard ${n} pays ${a} to ${b}: ${dollars(right)}.`;
  } else {
    const prop = pick(random, [
      { name: 'any seven', roll: 'a 7', pays: PAY.anySeven }, { name: 'any craps', roll: 'a 3', pays: PAY.anyCraps },
      { name: 'yo (eleven)', roll: 'an 11', pays: PAY.yo }, { name: 'aces (two)', roll: 'a 2', pays: PAY.aces },
      { name: 'boxcars (twelve)', roll: 'a 12', pays: PAY.boxcars }, { name: 'ace-deuce (three)', roll: 'a 3', pays: PAY.aceDeuce },
    ]);
    amount = 100 * pick(random, [1, 2, 5]);
    right = payout(amount, prop.pays[0], prop.pays[1]);
    topic = 'One-roll propositions';
    pool = LONG_RATIOS;
    prompt = `You have ${dollars(amount)} on ${prop.name} and ${prop.roll} rolls. What does it pay?`;
    explain = `${prop.name[0].toUpperCase()}${prop.name.slice(1)} pays ${prop.pays[0]} to ${prop.pays[1]}: ${dollars(right)}.`;
  }
  const slips = kind === 'horn' ? [payout(amount / 4, 15, 1), payout(amount / 4, 30, 1), ...wrongPays(amount, pool)] : wrongPays(amount, pool);
  return { drill: 'payout', topic, prompt, explain, ...moneyChoices(random, right, slips) };
}

const signed = (cents: Cents): string => (cents === 0 ? '$0' : `${cents > 0 ? '+' : '−'}${dollars(Math.abs(cents))}`);
const describe = (b: TableBet): string => {
  const where = b.kind === 'pass' ? 'the pass line' : b.kind === 'field' ? 'the field' : b.kind === 'come' ? `a come bet on the ${b.number}` : betName(b).toLowerCase();
  return `${dollars(b.amount)} on ${where}${b.odds > 0 ? ` with ${dollars(b.odds)} odds` : ''}`;
};

/** Several bets, a point and one roll: what the roll does to the player's money. */
function rollQuestion(random: Random, rules: TableRules): Question {
  const min = rules.minimumCents;
  for (;;) {
    const point = pick(random, POINTS) as Point;
    const table: Table = { point, bets: [bet('pass', min, null, random() < 0.7 ? oddsAmount('take', min, point, rules) : 0)] };
    const others = POINTS.filter((n) => n !== point);
    const extras: TableBet[] = [
      ...[5, 6, 8, 9].filter((n) => n !== point).map((n) => bet('place', n === 6 || n === 8 ? placeSixEightUnit(min) : min, n)),
      bet('field', min), bet('hard', 100 * pick(random, [1, 5]), pick(random, [6, 8])),
      bet('come', min, pick(random, others)), bet('anySeven', 100 * pick(random, [1, 5])),
    ];
    for (const extra of shuffle(random, extras)) {
      if (table.bets.length >= 2 + Math.floor(random() * 3)) break;
      // A come bet and a place bet do not share a number here, to keep the question readable.
      if (!table.bets.some((b) => b.number !== null && b.number === extra.number && b.kind !== 'hard' && extra.kind !== 'hard')) table.bets.push(extra);
    }
    const dice: [number, number] = [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)];
    const total = dice[0] + dice[1];
    const rolled = rollTable(table, dice[0], dice[1], rules);
    const settled = rolled.resolutions.filter((r) => r.outcome === 'win' || r.outcome === 'lose');
    if (settled.length === 0) continue;
    // Money in hand plus money still on the table, against the money on the table before.
    const net = rolled.credit + onTable(rolled.table) - onTable(table);
    const paid = settled.reduce((t, r) => t + r.paid, 0), lost = settled.reduce((t, r) => t + r.lost, 0);
    const untouched = table.bets.length - settled.length;
    // Usual slips: counting only the wins, treating every bet as lost, or counting a returned stake as winnings.
    const slips = [paid, -onTable(table), paid + settled.reduce((t, r) => t + r.returned, 0) - lost, -lost];
    const ok = (c: Cents) => c !== net;
    const wrong = [...new Set(slips.filter(ok))];
    const step = Math.min(...table.bets.map((b) => b.amount));
    for (let n = 1; wrong.length < 3; n++) for (const c of [net + n * step, net - n * step]) if (ok(c) && !wrong.includes(c)) wrong.push(c);
    const chosen = [net, wrong[0], ...shuffle(random, wrong.slice(1)).slice(0, 2)].sort((a, b) => a - b);
    const list = table.bets.map(describe);
    return {
      drill: 'roll', topic: total === 7 ? 'Whole roll: seven out' : total === point ? 'Whole roll: the point is made' : 'Whole roll: another number',
      prompt: `The point is ${point}. You have ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}. The dice show ${dice[0]} and ${dice[1]}, a total of ${total}. What is the roll's result?`,
      choices: chosen.map(signed), answer: chosen.indexOf(net),
      explain: `${settled.map(resolutionText).join('; ')}.${untouched > 0 ? ` ${untouched === 1 ? 'The other bet is' : `The other ${untouched} bets are`} not settled by this roll.` : ''} Result: ${signed(net)}.`,
      table, dice,
    };
  }
}

function oddsQuestion(random: Random, rules: TableRules): Question {
  // With no odds allowed there is nothing to practise, so fall back to the default table.
  const allowed = POINTS.some((p) => rules.oddsMultiples[p] > 0);
  const multiples = allowed ? rules.oddsMultiples : (config.rules.oddsPresets.find((p) => p.id === config.rules.defaults.odds)!.multiples as unknown as TableRules['oddsMultiples']);
  const table: TableRules = { ...rules, oddsMultiples: multiples };
  const side = pick(random, ['take', 'take', 'lay'] as const);
  for (;;) {
    const point = pick(random, POINTS) as Point;
    const flat = rules.minimumCents * pick(random, [1, 1, 2, 3]);
    const multiple = multiples[point];
    const target = flat * multiple;
    const right = oddsAmount(side, flat, point, table);
    // Skip sizes that need rounding to pay in full; tables differ on how they allow that.
    if (oddsAmount('take', flat, point, table) !== target) continue;
    const odds = trueOdds(point);
    const wrong = [1, 2, 3, 4, 5, 6, 10].map((m) => flat * m).concat(side === 'lay' ? [target, (target * odds.d) / odds.n] : [(target * odds.n) / odds.d]);
    if (side === 'take') {
      return {
        drill: 'odds', topic: 'Taking full odds',
        prompt: `You have ${dollars(flat)} on the pass line and the point is ${point}. The table allows ${multiple}× odds on this point. What is the most you can take in odds?`,
        explain: `${multiple} × ${dollars(flat)} = ${dollars(right)}. If the ${point} is made it pays ${odds.n} to ${odds.d}: ${dollars(payout(right, odds.n, odds.d))}.`,
        ...moneyChoices(random, right, wrong),
      };
    }
    return {
      drill: 'odds', topic: 'Laying full odds',
      prompt: `You have ${dollars(flat)} on don't pass and the point is ${point}. The table lets you lay enough to win ${multiple}× your bet. How much do you lay?`,
      explain: `To win ${multiple} × ${dollars(flat)} = ${dollars(target)} against the ${point} you lay ${odds.n} to win ${odds.d}: ${dollars(right)}.`,
      ...moneyChoices(random, right, wrong),
    };
  }
}

const groupTopic: Record<BetMath['group'], string> = {
  line: 'Comparing line bets', odds: 'Comparing line bets', place: 'Comparing place bets', field: 'Comparing the field',
  hardway: 'Comparing hardways', proposition: 'Comparing propositions',
};

function cheaperQuestion(random: Random, rules: TableRules): Question {
  const bets = allBets(rules);
  for (;;) {
    const three = shuffle(random, bets).slice(0, 3);
    const edges = three.map((b) => toNumber(b.edge));
    if (new Set(edges.map((e) => e.toFixed(6))).size < 3) continue;
    const answer = edges.indexOf(Math.min(...edges));
    const ranked = [...three].sort((a, b) => toNumber(a.edge) - toNumber(b.edge));
    return {
      drill: 'cheaper', topic: groupTopic[three[answer].group],
      prompt: 'Which of these bets costs the least per dollar bet?',
      choices: three.map((b) => b.name), answer,
      explain: `House edge: ${ranked.map((b) => `${b.name} ${percent(b.edge)}`).join(', ')}.`,
    };
  }
}

const MAKERS: Record<DrillId, (random: Random, rules: TableRules) => Question> = { payout: payoutQuestion, roll: rollQuestion, odds: oddsQuestion, cheaper: cheaperQuestion };

/** The next question for a drill, or for a random drill when `drill` is 'mixed'. */
export function nextQuestion(drill: DrillId | 'mixed', random: Random, rules: TableRules): Question {
  return MAKERS[drill === 'mixed' ? pick(random, DRILLS).id : drill](random, rules);
}
