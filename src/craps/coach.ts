/**
 * The table trainer's rules: which bets can be made right now, what the chosen
 * strategy would have on the layout, how the player's bets differ from it, and
 * what each set of bets costs on average. No screen code here.
 */
import config from '../data/craps.json';
import { betMath, type BetId, type Point, type TableRules } from './bets';
import { toNumber } from './frac';
import type { Strategy } from './strategies';
import { firstStage, nextStage, unitsAt, type ProgressionId, type Stage } from '../roulette/progressions';
import { bet, buyCommission, oddsAmount, placeSixEightUnit, type BetKind, type Cents, type Resolution, type Table, type TableBet } from './table';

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

/** The bets the trainer offers: the sound ones and the tempting ones, as on a full layout. */
export interface MenuItem { id: string; label: string; kind: BetKind; number: number | null; group: 'Line' | 'Place' | 'One roll and hardways' }
export const MENU: MenuItem[] = [
  { id: 'pass', label: 'Pass line', kind: 'pass', number: null, group: 'Line' },
  { id: 'dontPass', label: "Don't pass", kind: 'dontPass', number: null, group: 'Line' },
  { id: 'come', label: 'Come', kind: 'come', number: null, group: 'Line' },
  { id: 'dontCome', label: "Don't come", kind: 'dontCome', number: null, group: 'Line' },
  ...[4, 5, 6, 8, 9, 10].map((n): MenuItem => ({ id: `place${n}`, label: `Place ${n}`, kind: 'place', number: n, group: 'Place' })),
  { id: 'field', label: 'Field', kind: 'field', number: null, group: 'One roll and hardways' },
  ...[4, 6, 8, 10].map((n): MenuItem => ({ id: `hard${n}`, label: `Hard ${n}`, kind: 'hard', number: n, group: 'One roll and hardways' })),
  { id: 'anySeven', label: 'Any seven', kind: 'anySeven', number: null, group: 'One roll and hardways' },
  { id: 'anyCraps', label: 'Any craps', kind: 'anyCraps', number: null, group: 'One roll and hardways' },
  { id: 'aces', label: 'Aces', kind: 'aces', number: null, group: 'One roll and hardways' },
  { id: 'aceDeuce', label: 'Ace-deuce', kind: 'aceDeuce', number: null, group: 'One roll and hardways' },
  { id: 'yo', label: 'Yo', kind: 'yo', number: null, group: 'One roll and hardways' },
  { id: 'boxcars', label: 'Boxcars', kind: 'boxcars', number: null, group: 'One roll and hardways' },
  { id: 'horn', label: 'Horn', kind: 'horn', number: null, group: 'One roll and hardways' },
  { id: 'big6', label: 'Big 6', kind: 'big', number: 6, group: 'Place' },
  { id: 'big8', label: 'Big 8', kind: 'big', number: 8, group: 'Place' },
  { id: 'buy4', label: 'Buy 4', kind: 'buy', number: 4, group: 'Place' },
  { id: 'buy10', label: 'Buy 10', kind: 'buy', number: 10, group: 'Place' },
];

/** The size the trainer uses for a menu bet: the table minimum, a $6 unit on the 6 and 8, or a multiple of $4 on the horn. */
export function menuAmount(item: MenuItem, rules: TableRules): Cents {
  if (item.kind === 'place' && (item.number === 6 || item.number === 8)) return placeSixEightUnit(rules.minimumCents);
  if (item.kind === 'horn') return Math.ceil(rules.minimumCents / 400) * 400;
  return rules.minimumCents;
}

/** What a menu bet takes from the rack: the bet, plus the commission on a buy bet where it is charged up front. */
export const menuCost = (item: MenuItem, rules: TableRules): Cents =>
  menuAmount(item, rules) + (item.kind === 'buy' ? buyCommission(menuAmount(item, rules), rules) : 0);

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
  return rack < menuCost(item, rules) ? 'Not enough money' : null;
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
  return { table: next, spent: menuCost(item, rules) };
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
export function takeDown(table: Table, index: number, rules?: TableRules): { table: Table; returned: Cents } {
  const b = table.bets[index];
  if (!b || !canTakeDown(table, b)) return { table, returned: 0 };
  const next = cloneTable(table);
  next.bets.splice(index, 1);
  // A buy bet's up-front commission is handed back with the bet.
  const commission = b.kind === 'buy' && rules ? buyCommission(b.amount, rules) : 0;
  return { table: next, returned: b.amount + b.odds + commission };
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
  ...Object.fromEntries([4, 6, 8, 10].map((n) => [`hard${n}`,
    `Wins if ${n / 2}-${n / 2} rolls before a 7 and before ${n === 8 ? 'an' : 'a'} ${n} made any other way. It stays up after it wins and does not work on the come-out roll.`])),
  anyCraps: 'A one-roll bet that the next roll is 2, 3 or 12.',
  aces: 'A one-roll bet that the next roll is 2 (1-1), one of the two hardest totals to roll.',
  aceDeuce: 'A one-roll bet that the next roll is 3.',
  boxcars: 'A one-roll bet that the next roll is 12 (6-6).',
  horn: 'A one-roll bet split four ways between 2, 3, 11 and 12. One quarter wins at that number’s price and the other three quarters lose; any other roll loses it all.',
  big6: 'Wins even money if a 6 rolls before a 7. It is the same bet as placing the 6, which pays 7 to 6, so it is simply a worse price.',
  big8: 'Wins even money if an 8 rolls before a 7. It is the same bet as placing the 8, which pays 7 to 6, so it is simply a worse price.',
  buy4: 'Like placing the 4, but paid at the true odds of 2 to 1 in return for a 5% commission. Whether the commission is charged when you bet or only when you win is a table rule, and it changes the cost a great deal.',
  buy10: 'Like placing the 10, but paid at the true odds of 2 to 1 in return for a 5% commission. Whether the commission is charged when you bet or only when you win is a table rule, and it changes the cost a great deal.',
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

/**
 * A betting system as the practice table's plan: one bet, resized after each win or loss.
 * A line or field bet leaves the table when it settles and is placed again; a place bet
 * stays up after a win, so the system changes its size.
 */
export type SystemKind = 'pass' | 'dontPass' | 'field' | 'place6' | 'place8';
export const SYSTEM_KINDS: SystemKind[] = ['pass', 'dontPass', 'field', 'place6', 'place8'];
export interface TableSystem {
  id: ProgressionId;
  kind: SystemKind;
  /** The base bet: the table minimum, or the next $6 step on a place bet so it is paid in full. */
  base: Cents;
  /** Largest single bet the table takes. */
  maxBet: Cents;
  /** What a "target per run" win should leave you ahead, in base bets. */
  targetUnits: number;
  /** The size a regression opens with, in base bets. */
  startUnits?: number;
}

const placeNumber = (kind: SystemKind): 6 | 8 | null => (kind === 'place6' ? 6 : kind === 'place8' ? 8 : null);
/** The system's base bet at a table with this minimum. */
export const systemBase = (kind: SystemKind, minimum: Cents): Cents => (placeNumber(kind) === null ? minimum : placeSixEightUnit(minimum));
/** What the system's bet pays "to 1" on its ordinary win; the sizes are worked out from this. */
function systemPays(kind: SystemKind): number {
  const n = placeNumber(kind);
  if (n === null) return 1;
  const [num, den] = config.payouts.place[String(n) as '6' | '8'];
  return num / den;
}
const systemBetOn = (table: Table, kind: SystemKind): TableBet | undefined => {
  const n = placeNumber(kind);
  return table.bets.find((b) => (n === null ? b.kind === kind && b.number === null : b.kind === 'place' && b.number === n));
};

export interface SystemPlacement {
  table: Table;
  /** Money moved from the rack to the table; negative when a place bet is made smaller. */
  spent: Cents;
  /** The stage the bet was made from: a fresh start if the run was abandoned. */
  stage: Stage;
  /** The size the system's bet was set to now, or 0 when it was left alone. */
  amount: Cents;
  /** What the bet was before it was resized, or 0 when a new bet was placed. Only a place bet is resized: it stays up after a win. */
  was: Cents;
  /** The run was abandoned because the next bet was over the maximum or the money left. */
  abandoned: boolean;
  /** Why no bet was placed: one is already up, the bet cannot be made on this roll, or the money has run out. */
  waiting: 'up' | 'point' | 'broke' | null;
}

/**
 * Put the system's next bet on the table if it is due. A place bet stays up after it wins,
 * so there the bet is resized to what the system calls for next.
 */
export function placeSystemBet(table: Table, sys: TableSystem, stage: Stage, rack: Cents): SystemPlacement {
  const none = (waiting: SystemPlacement['waiting'], at = stage, abandoned = false): SystemPlacement => ({ table, spent: 0, stage: at, amount: 0, was: 0, abandoned, waiting });
  const number = placeNumber(sys.kind), up = systemBetOn(table, sys.kind);
  if (up && number === null) return none('up');
  // A line bet goes down on the come-out roll; a place bet does not work then, so it waits for a point.
  if (!up && (number === null ? sys.kind !== 'field' && table.point !== null : table.point === null)) return none('point');
  const have = rack + (up?.amount ?? 0);
  let units = unitsAt(sys.id, stage, systemPays(sys.kind), sys.targetUnits, sys.startUnits ?? config.systems.defaultStart), at = stage, abandoned = false;
  if (units * sys.base > sys.maxBet || units * sys.base > have) {
    abandoned = units > 1;
    at = firstStage(); units = 1;
    if (sys.base > have || sys.base > sys.maxBet) return none('broke', at, abandoned);
  }
  const amount = units * sys.base;
  if (up && up.amount === amount) return none('up', at, abandoned);
  const next = cloneTable(table);
  if (up) next.bets[table.bets.indexOf(up)].amount = amount;
  else next.bets.push(number === null ? bet(sys.kind as BetKind, amount) : bet('place', amount, number));
  return { table: next, spent: amount - (up?.amount ?? 0), stage: at, amount, was: up?.amount ?? 0, abandoned, waiting: null };
}

/** Where the system stands after a roll: it moves when its own bet wins or loses, and stays put otherwise. */
export function advanceSystem(sys: TableSystem, stage: Stage, resolutions: Resolution[]): Stage {
  const number = placeNumber(sys.kind);
  const r = resolutions.find((x) => (number === null ? x.bet.kind === sys.kind : x.bet.kind === 'place' && x.bet.number === number) && (x.outcome === 'win' || x.outcome === 'lose'));
  return r ? nextStage(sys.id, stage, r.outcome === 'win', Math.max(1, Math.round(r.bet.amount / sys.base)), systemPays(sys.kind)) : stage;
}

/** The system's bet for this turn as a plan the roll can be graded against. `amount` is 0 when the bet is left as it is. */
export function systemStrategy(sys: TableSystem, amount: Cents): Strategy {
  return {
    id: `system-${sys.id}`, name: 'Betting system', summary: '', steps: [], notes: '',
    act(table) {
      if (amount <= 0) return 0;
      const number = placeNumber(sys.kind), up = systemBetOn(table, sys.kind);
      if (up) {
        if (number === null) return 0;
        const spent = amount - up.amount;
        up.amount = amount;
        return spent;
      }
      if (number === null ? sys.kind !== 'field' && table.point !== null : table.point === null) return 0;
      table.bets.push(number === null ? bet(sys.kind as BetKind, amount) : bet('place', amount, number));
      return amount;
    },
  };
}
