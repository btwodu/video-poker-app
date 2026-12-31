/**
 * The player's own method, as they described it: the figures behind its losing ladder.
 * Amounts are credits at the denomination in play. This is a record so the method can be
 * repeated and seen for what it is; none of it changes the house edge.
 */
import config from '../data/roulette.json';
import { toNumber } from '../craps/frac';
import { findSpot, spotMath, type Cents, type Wheel } from './bets';

export const METHOD = config.method;

export interface LadderRow {
  /** 1 for the first bet of a run. */
  step: number;
  credits: number;
  /** Credits lost in the run before this bet. */
  lostBefore: number;
  /** What the run is ahead if this bet wins. */
  netIfWins: number;
  /** Chance a run gets as far as this bet. */
  reach: number;
}

export interface Run { rows: LadderRow[]; failCredits: number; failChance: number; costCredits: number }

/** A run of straight losses on an even-money bet, for the given bets. */
export function ladder(w: Wheel, credits: number[] = METHOD.ladderCredits): Run {
  const math = spotMath(findSpot(w, 'red')!, w);
  const lose = 1 - toNumber(math.win), edge = toNumber(math.edge);
  let lost = 0, average = 0;
  const rows = credits.map((c, i) => {
    const row: LadderRow = { step: i + 1, credits: c, lostBefore: lost, netIfWins: c - lost, reach: lose ** i };
    average += c * row.reach;
    lost += c;
    return row;
  });
  // The cost of a run is the house edge on the credits it puts through the wheel on average.
  return { rows, failCredits: lost, failChance: lose ** credits.length, costCredits: average * edge };
}

export interface DenominationRow { cents: Cents; failedRun: Cents; toAbsorb: Cents }

export interface MethodFigures {
  full: Run;
  /** The same ladder stopped at the player's own chase limit. */
  short: Run;
  /** What a failed run costs at each denomination, and the profit that absorbs the planned number of them. */
  denominations: DenominationRow[];
  /** Chance that a session of so many runs has no failed run at all. */
  cleanChance: (runs: number) => number;
}

export function methodFigures(w: Wheel): MethodFigures {
  const full = ladder(w), short = ladder(w, METHOD.ladderCredits.slice(0, METHOD.ownChaseLimit));
  return {
    full, short,
    denominations: METHOD.denominationsCents.map((cents) => ({ cents, failedRun: full.failCredits * cents, toAbsorb: full.failCredits * cents * METHOD.runsToAbsorb })),
    cleanChance: (runs) => (1 - full.failChance) ** runs,
  };
}
