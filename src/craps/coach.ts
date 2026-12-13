/**
 * The table trainer's rules: which bets can be made right now, what the chosen
 * strategy would have on the layout, how the player's bets differ from it, and
 * what each set of bets costs on average. No screen code here.
 */
import { betMath, type BetId, type Point, type TableRules } from './bets';
import { toNumber } from './frac';
import type { Strategy } from './strategies';
import { bet, oddsAmount, placeSixEightUnit, type BetKind, type Cents, type Resolution, type Table, type TableBet } from './table';

export const cloneTable = (table: Table): Table => ({ point: table.point, bets: table.bets.map((b) => ({ ...b })) });
export const betKey = (b: TableBet): string => `${b.kind}:${b.number ?? ''}`;

const dollars = (cents: Cents): string => `$${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** A plain name for a bet as it sits on the layout. */
export function betName(b: TableBet): string {
  switch (b.kind) {
    case 'pass': return 'Pass line';
    case 'dontPass': return "Don't pass";
    case 'come': return b.number === null ? 'Come' : `Come bet on the ${b.number}`;
    case 'dontCome': return b.number === null ? "Don't come" : `Don't come against the ${b.number}`;
    case 'place': return `Place ${b.number}`;
    case 'buy': return `Buy ${b.number}`;
    case 'big': return `Big ${b.number}`;
    case 'hard': return `Hard ${b.number}`;
    case 'field': return 'Field';
    case 'anySeven': return 'Any seven';
    case 'anyCraps': return 'Any craps';
    case 'yo': return 'Yo (eleven)';
    case 'aceDeuce': return 'Ace-deuce';
    case 'aces': return 'Aces';
    case 'boxcars': return 'Boxcars';
    case 'horn': return 'Horn';
  }
}

/** The bets the trainer offers: the sound ones and a few tempting ones. */
export interface MenuItem { id: string; label: string; kind: BetKind; number: number | null; group: 'Line' | 'Place' | 'One roll and hardways' }
export const MENU: MenuItem[] = [
  { id: 'pass', label: 'Pass line', kind: 'pass', number: null, group: 'Line' },
  { id: 'dontPass', label: "Don't pass", kind: 'dontPass', number: null, group: 'Line' },
  { id: 'come', label: 'Come', kind: 'come', number: null, group: 'Line' },
  { id: 'dontCome', label: "Don't come", kind: 'dontCome', number: null, group: 'Line' },
  ...[4, 5, 6, 8, 9, 10].map((n): MenuItem => ({ id: `place${n}`, label: `Place ${n}`, kind: 'place', number: n, group: 'Place' })),
  { id: 'field', label: 'Field', kind: 'field', number: null, group: 'One roll and hardways' },
  { id: 'hard6', label: 'Hard 6', kind: 'hard', number: 6, group: 'One roll and hardways' },
  { id: 'hard8', label: 'Hard 8', kind: 'hard', number: 8, group: 'One roll and hardways' },
  { id: 'anySeven', label: 'Any seven', kind: 'anySeven', number: null, group: 'One roll and hardways' },
  { id: 'yo', label: 'Yo', kind: 'yo', number: null, group: 'One roll and hardways' },
];

/** The size the trainer uses for a menu bet: the table minimum, or a $6 unit on the 6 and 8. */
export function menuAmount(item: MenuItem, rules: TableRules): Cents {
  if (item.kind === 'place' && (item.number === 6 || item.number === 8)) return placeSixEightUnit(rules.minimumCents);
  return rules.minimumCents;
}

/** Why a menu bet cannot be made right now, or null if it can. */
export function menuBlocked(table: Table, item: MenuItem, rules: TableRules, rack: Cents): string | null {
  const has = table.bets.some((b) => b.kind === item.kind && b.number === item.number);
  if (item.kind === 'pass' || item.kind === 'dontPass') {
    if (table.point !== null) return 'Only before the come-out roll';
    if (has) return 'Already bet';
  } else if (item.kind === 'come' || item.kind === 'dontCome') {
    if (table.point === null) return 'Only once a point is set';
    if (has) return 'Already bet';
  } else if (has) return 'Already bet';
  return rack < menuAmount(item, rules) ? 'Not enough money' : null;
}

/** Full odds available behind a bet right now, or 0 if none can be added. */
export function oddsAvailable(table: Table, b: TableBet, rules: TableRules): Cents {
  if (b.odds > 0) return 0;
  const number = b.kind === 'pass' || b.kind === 'dontPass' ? table.point : b.kind === 'come' || b.kind === 'dontCome' ? b.number : null;
  if (number === null) return 0;
  return oddsAmount(b.kind === 'pass' || b.kind === 'come' ? 'take' : 'lay', b.amount, number as Point, rules);
}

/** Add a menu bet. Returns the new table and the money spent; the table is unchanged if the bet is blocked. */
export function addMenuBet(table: Table, item: MenuItem, rules: TableRules, rack: Cents): { table: Table; spent: Cents } {
  if (menuBlocked(table, item, rules, rack)) return { table, spent: 0 };
  const next = cloneTable(table);
  const amount = menuAmount(item, rules);
  next.bets.push(bet(item.kind, amount, item.number));
  return { table: next, spent: amount };
}

/** Put full odds behind the bet at `index`. */
export function addOdds(table: Table, index: number, rules: TableRules, rack: Cents): { table: Table; spent: Cents } {
  const amount = table.bets[index] ? oddsAvailable(table, table.bets[index], rules) : 0;
  if (amount <= 0 || amount > rack) return { table, spent: 0 };
  const next = cloneTable(table);
  next.bets[index].odds = amount;
  return { table: next, spent: amount };
}

const BET_ID: Partial<Record<BetKind, (b: TableBet) => BetId>> = {
  pass: () => 'pass', dontPass: () => 'dontPass', come: () => 'come', dontCome: () => 'dontCome',
  place: (b) => `place${b.number}` as BetId, buy: (b) => `buy${b.number}` as BetId, big: (b) => `big${b.number}` as BetId, hard: (b) => `hard${b.number}` as BetId,
  field: () => 'field', anySeven: () => 'anySeven', anyCraps: () => 'anyCraps', yo: () => 'yo', aceDeuce: () => 'aceDeuce', aces: () => 'aces',
  boxcars: () => 'boxcars', horn: () => 'horn',
};
const STANDING: BetKind[] = ['place', 'buy', 'big', 'hard'];

/** The exact average cost of having this bet made (line and one-roll bets), per dollar. */
const edgeOf = (b: TableBet, rules: TableRules): number => toNumber(betMath(BET_ID[b.kind]!(b), rules).edge);
/** The exact average cost of a standing bet for one roll it is working, per dollar. */
const edgePerRoll = (b: TableBet, rules: TableRules): number => toNumber(betMath(BET_ID[b.kind]!(b), rules).edgePerRoll);

/**
 * Average cost, in cents, of taking `after` into the next roll, given the table stood at `before`.
 * Line, come and one-roll bets are charged once when made. Place and hardway bets are charged for
 * each roll they are working, since they stay up after a win. Odds cost nothing.
 */
export function rollCost(before: Table, after: Table, rules: TableRules): number {
  const old = new Set(before.bets.map(betKey));
  let cost = 0;
  for (const b of after.bets) {
    if (STANDING.includes(b.kind)) { if (after.point !== null) cost += b.amount * edgePerRoll(b, rules); }
    else if (!old.has(betKey(b))) cost += b.amount * edgeOf(b, rules);
  }
  return cost;
}

/** What a single bet costs on average, in cents: over its whole life for line and one-roll bets, per working roll for standing bets. */
export function betCost(b: TableBet, rules: TableRules): { cents: number; perRoll: boolean } {
  return STANDING.includes(b.kind) ? { cents: b.amount * edgePerRoll(b, rules), perRoll: true } : { cents: b.amount * edgeOf(b, rules), perRoll: false };
}

/** The table as the strategy would have it before this roll, starting from `before`. */
export function planTable(before: Table, strategy: Strategy, rules: TableRules, rack: Cents): Table {
  const target = cloneTable(before);
  strategy.act(target, rack, rules);
  return target;
}

/** What the plan asks for that is not on `table` yet, in words. */
export function planSteps(table: Table, target: Table): string[] {
  const mine = new Map(table.bets.map((b) => [betKey(b), b]));
  const steps: string[] = [];
  for (const t of target.bets) {
    const m = mine.get(betKey(t));
    if (!m) steps.push(`${betName(t)}, ${dollars(t.amount)}${t.odds > 0 ? ` with ${dollars(t.odds)} odds` : ''}`);
    else if (m.odds < t.odds) steps.push(`${dollars(t.odds)} odds on the ${betName(t).toLowerCase()}`);
  }
  return steps;
}

export interface Grade {
  onPlan: boolean;
  /** Bets or odds the plan called for that were not made. */
  missed: string[];
  /** Bets made that the plan does not include, each with its average cost. */
  extra: string[];
  /** Average cost of the player's bets for this roll, in cents. */
  myCost: number;
  /** Average cost of the plan's bets for this roll, in cents. */
  planCost: number;
}

/** Compare the bets the player took into the roll with the plan's. */
export function gradeRoll(before: Table, mine: Table, strategy: Strategy, rules: TableRules, rackBefore: Cents): Grade {
  const target = planTable(before, strategy, rules, rackBefore);
  const wanted = new Map(target.bets.map((b) => [betKey(b), b]));
  const extra: string[] = [];
  for (const b of mine.bets) {
    const t = wanted.get(betKey(b));
    if (!t) {
      const cost = betCost(b, rules);
      extra.push(`${betName(b)}, ${dollars(b.amount)}: costs ${dollars(Math.round(cost.cents))} on average${cost.perRoll ? ' for each roll it works' : ''}`);
    } else if (b.odds > t.odds) extra.push(`${dollars(b.odds)} odds on the ${betName(b).toLowerCase()}: no cost, but more at risk than the plan`);
  }
  const missed = planSteps(mine, target);
  return {
    onPlan: missed.length === 0 && extra.length === 0, missed, extra,
    myCost: rollCost(before, mine, rules), planCost: rollCost(before, target, rules),
  };
}

/** One line for what a roll did to a bet. */
export function resolutionText(r: Resolution): string {
  const name = betName(r.bet);
  if (r.outcome === 'travel') return `${r.bet.kind === 'come' ? 'Come bet' : "Don't come bet"} moves to the ${r.bet.number}`;
  if (r.outcome === 'push') return `${name} pushes, ${dollars(r.returned)} returned`;
  if (r.outcome === 'win') return `${name} wins ${dollars(r.paid)}`;
  return `${name} loses ${dollars(r.lost)}${r.returned > 0 ? `, ${dollars(r.returned)} odds returned` : ''}`;
}

/**
 * Whether a bet may be taken down before the next roll. A pass line bet is locked once the point is
 * set and a come bet once it has moved to a number; everything else may come down.
 */
export function canTakeDown(table: Table, b: TableBet): boolean {
  if (b.kind === 'pass') return table.point === null;
  if (b.kind === 'come') return b.number === null;
  return true;
}

/** Take the bet at `index` off the table with any odds behind it. Returns the money handed back. */
export function takeDown(table: Table, index: number): { table: Table; returned: Cents } {
  const b = table.bets[index];
  if (!b || !canTakeDown(table, b)) return { table, returned: 0 };
  const next = cloneTable(table);
  next.bets.splice(index, 1);
  return { table: next, returned: b.amount + b.odds };
}

/** Take down only the odds behind the bet at `index`. Odds may always be removed. */
export function takeDownOdds(table: Table, index: number): { table: Table; returned: Cents } {
  const b = table.bets[index];
  if (!b || b.odds <= 0) return { table, returned: 0 };
  const next = cloneTable(table);
  next.bets[index].odds = 0;
  return { table: next, returned: b.odds };
}

/** The menu item whose spot on the layout a bet sits in. Come and don't come bets sit in their number's box once they have moved. */
export function areaOf(b: TableBet): string {
  if ((b.kind === 'come' || b.kind === 'dontCome') && b.number !== null) return `place${b.number}`;
  return MENU.find((m) => m.kind === b.kind && m.number === b.number)?.id ?? b.kind;
}

/** What each betting area is, for someone new to the game. Payouts and edges are added from the bet maths where shown. */
export const AREA_HELP: Record<string, string> = {
  pass: 'Bet before the come-out roll. It wins at once on 7 or 11 and loses on 2, 3 or 12. Any other number becomes the point: the bet then wins if the point rolls again before a 7, and loses if the 7 comes first. Once a point is set it cannot be taken down.',
  dontPass: "The opposite of the pass line. On the come-out roll it wins on 2 or 3, loses on 7 or 11, and a 12 is a push (the “bar”). Once a point is set it wins if a 7 rolls before the point.",
  come: 'A pass line bet made after the point is set. The next roll is its own come-out: 7 or 11 wins, 2, 3 or 12 loses, and any other number moves the bet into that number’s box, where it wins if the number repeats before a 7.',
  dontCome: "A don't pass bet made after the point is set. On the next roll it wins on 2 or 3, loses on 7 or 11 and pushes on 12. Any other number moves it behind that number, where it wins if a 7 rolls first.",
  field: 'A one-roll bet. It wins if the next roll is 2, 3, 4, 9, 10, 11 or 12 and loses on 5, 6, 7 or 8. The 2 pays double; the 12 pays double or triple depending on the table.',
  hard6: 'Wins if 3-3 rolls before a 7 and before a 6 made any other way. It does not work on the come-out roll.',
  hard8: 'Wins if 4-4 rolls before a 7 and before an 8 made any other way. It does not work on the come-out roll.',
  anySeven: 'A one-roll bet that the next roll is a 7.',
  yo: 'A one-roll bet that the next roll is an 11.',
  ...Object.fromEntries([4, 5, 6, 8, 9, 10].map((n) => [`place${n}`,
    `A place bet that the ${n} rolls before a 7. It can be made or taken down at any time and stays up after it wins. It does not work on the come-out roll. Come and don't come bets that roll a ${n} also move to this box.`])),
};

/** "Pays 7 to 6 · house edge 1.52%" for a menu bet. */
export function areaFacts(item: MenuItem, rules: TableRules): { pays: string; edge: number } {
  const math = betMath(item.id as BetId, rules);
  return { pays: math.pays, edge: toNumber(math.edge) };
}
