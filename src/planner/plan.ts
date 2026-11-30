/** The pre-arrival plan: the bet grid for a profile and bankroll, and the plan that gets locked for a session. */
import {
  betsFunded, betsNeeded, bonusChance, bonusShot, cellStatus, totalBet,
  type Cents, type CellStatus, type Model, type Shot,
} from './math';
import type { GameProfile, PlannerSettings } from './profiles';

export type Goal = 'last' | 'shots';

/** What the player is choosing on the Plan screen; saved as they go. */
export interface PlanDraft {
  goal: Goal;
  bankroll: Cents;
  profileId: string;
  /** Target chance of a bonus, for the "last until a bonus" goal. */
  target: number;
  /** The chosen bet, or null until a cell is selected. */
  selected: { denomination: Cents; multiplier: number } | null;
  /** Share of any bonus win to set aside, 0 to 100. */
  pocketPercent: number;
  /** Use the interval and average bonus pay observed in the log, where enough bonuses are logged. */
  useObserved: boolean;
}

export interface Cell {
  denomination: Cents;
  multiplier: number;
  credits: number;
  bet: Cents;
  /** Whole bets the bankroll funds. */
  bets: number;
  /** Chance of at least one bonus before the bankroll runs out. */
  chance: number;
  shot: Shot;
  status: CellStatus;
  /** Another cell in the grid has the same total bet. */
  sameBet: boolean;
}

export const modelFor = (profile: GameProfile, settings: PlannerSettings): Model =>
  ({ interval: profile.bonusInterval, lossRate: settings.lossRate, volatility: profile.volatility });

/** Denominations as rows, credit levels as columns. */
export function buildGrid(profile: GameProfile, settings: PlannerSettings, draft: Pick<PlanDraft, 'goal' | 'bankroll' | 'target'>): Cell[][] {
  const model = modelFor(profile, settings);
  const rows = profile.denominations.map((denomination) => profile.multipliers.map((multiplier): Cell => {
    const bet = totalBet(denomination, profile.baseCredits, multiplier);
    const bets = betsFunded(draft.bankroll, bet);
    const chance = bonusChance(bets, model);
    const shot = bonusShot(draft.bankroll, bet, profile.avgBonusPay, model);
    // Bonus shots has no target: a cell is only greyed when the bankroll does not fund one whole shot.
    const status: CellStatus = draft.goal === 'last' ? cellStatus(bets, chance, draft.target) : shot.shots < 1 ? 'thin' : 'below';
    return { denomination, multiplier, credits: profile.baseCredits * multiplier, bet, bets, chance, shot, status, sameBet: false };
  }));
  const counts = new Map<Cents, number>();
  for (const cell of rows.flat()) counts.set(cell.bet, (counts.get(cell.bet) ?? 0) + 1);
  for (const cell of rows.flat()) cell.sameBet = (counts.get(cell.bet) ?? 0) > 1;
  return rows;
}

/**
 * Starting choice for "last until a bonus": the largest bet that meets the target.
 * Among equal bets the higher denomination is taken. Nothing is preselected for
 * bonus shots, or when no bet meets the target.
 */
export function preselect(grid: Cell[][], goal: Goal): Cell | null {
  if (goal !== 'last') return null;
  let best: Cell | null = null;
  for (const cell of grid.flat()) {
    if (cell.status !== 'meets') continue;
    if (!best || cell.bet > best.bet || (cell.bet === best.bet && cell.denomination > best.denomination)) best = cell;
  }
  return best;
}

export const findCell = (grid: Cell[][], selected: PlanDraft['selected']): Cell | null =>
  (selected && grid.flat().find((c) => c.denomination === selected.denomination && c.multiplier === selected.multiplier)) || null;

/** The plan as locked when a session starts: a snapshot, so later profile edits do not change a running session. */
export interface LockedPlan {
  goal: Goal;
  bankroll: Cents;
  target: number;
  pocketPercent: number;
  profile: GameProfile;
  model: Model;
  denomination: Cents;
  multiplier: number;
  credits: number;
  bet: Cents;
  /** Bets needed for the target chance. */
  betsForTarget: number;
  shot: Shot;
}

export function lockPlan(draft: PlanDraft, profile: GameProfile, settings: PlannerSettings, cell: Cell): LockedPlan {
  const model = modelFor(profile, settings);
  return {
    goal: draft.goal, bankroll: draft.bankroll, target: draft.target, pocketPercent: draft.pocketPercent,
    profile, model, denomination: cell.denomination, multiplier: cell.multiplier, credits: cell.credits, bet: cell.bet,
    betsForTarget: betsNeeded(draft.target, model), shot: cell.shot,
  };
}
