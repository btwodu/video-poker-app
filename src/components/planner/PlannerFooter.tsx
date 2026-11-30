/** Shown at the foot of every planner screen and on the home screen. */
export const PLANNER_LINE = 'Bet sizing changes how long a bankroll lasts, not the house edge.';

export function PlannerFooter() {
  return <p className="muted small pad planner-footer">{PLANNER_LINE}</p>;
}
