import { BASE_GAMES, FEATURE_GAMES, GOALS } from '../data';
import type { Game, GoalId, Level } from '../data/types';
import { formatRtp, matchPaytable } from '../games/paytable';
import { ADVICE, actualPreference, targetPreference } from '../games/preference';
import { loadActualPays } from '../storage/store';
import { money } from '../planner/math';
import { loadActive } from '../planner/storage';
import { versionLabel } from '../version';
import { PLANNER_LINE } from './planner/PlannerFooter';
import { CRAPS_LINE } from './craps/CrapsHelp';
import { ROULETTE_LINE } from './roulette/RouletteHelp';
import { Badge } from './common';

const RANK: Level[] = ['preferred', 'good', 'situational', 'unknown', 'pass'];

/** A base game's standing: for the paytable entered on the machine if there is one, else the benchmark. */
function standing(game: Game, goal: GoalId) {
  const actual = game.kind === 'base' ? loadActualPays(game.id) : null;
  if (game.kind !== 'base' || !actual) return { pref: targetPreference(game, goal), match: null };
  const match = matchPaytable(game, actual);
  return { pref: actualPreference(game, goal, match), match };
}

function Tile({ game, goal }: { game: Game; goal: GoalId }) {
  const { pref, match } = standing(game, goal);
  const detail = game.kind !== 'base' ? `${game.tileHeadline} · ${game.tileNote}`
    : match ? `Your machine: ${match.config ? match.config.label : 'table not in rulebook'}`
    : `${game.target.label} · ${game.target.volatility}`;
  const rtp = game.kind !== 'base' ? null : match ? (match.config ? formatRtp(match.config.rtp) : '?') : formatRtp(game.target.rtp);
  return (
    <a className={`tile tile-${pref.level}`} href={`#/game/${game.id}`}>
      <span className="tile-main">
        <span className="tile-name">{game.name}</span>
        <span className="tile-line">{detail}</span>
      </span>
      <span className="tile-side">
        {rtp && <span className="tile-rtp">{rtp}</span>}
        <Badge pref={pref} showReason={false} />
      </span>
      <span className="tile-reason">
        {match && <strong className={`advice-text advice-${pref.level}`}>{ADVICE[pref.level]} at this paytable. </strong>}
        {pref.reason}
      </span>
    </a>
  );
}

export function Home({ goal, setGoal }: { goal: GoalId; setGoal: (g: GoalId) => void }) {
  const active = loadActive();
  const byPreference = (games: Game[]) =>
    [...games].sort((a, b) => RANK.indexOf(standing(a, goal).pref.level) - RANK.indexOf(standing(b, goal).pref.level));
  const stateGames = FEATURE_GAMES.filter((g) => g.state);
  const videoPoker = [...BASE_GAMES, ...FEATURE_GAMES.filter((g) => !g.state)];

  return (
    <div className="page">
      <header className="home-header">
        <span className="eyebrow">Casino</span>
        <h1>Rule Book</h1>
        <label className="goal">
          <span>Goal</span>
          <select value={goal} onChange={(e) => setGoal(e.target.value as GoalId)}>
            {GOALS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
          </select>
        </label>
      </header>
      <main>
        <h2 className="section-title">Video Poker</h2>
        <div className="tiles">{byPreference(videoPoker).map((g) => <Tile key={g.id} game={g} goal={goal} />)}</div>

        <h2 className="section-title">Persistent State</h2>
        <div className="tiles">{byPreference(stateGames).map((g) => <Tile key={g.id} game={g} goal={goal} />)}</div>
        <h2 className="section-title">Slot Session Planner</h2>
        <div className="tiles">
          {active && (
            <a className="tile tile-preferred planner-tile" href="#/session">
              <span className="tile-main">
                <span className="tile-name">Session in progress</span>
                <span className="tile-line">{money(active.plan.bet)} a spin · {active.plan.profile.name}</span>
              </span>
            </a>
          )}
          <a className="tile planner-tile" href="#/planner">
            <span className="tile-main">
              <span className="tile-name">Plan a session</span>
              <span className="tile-line">Bankroll, bet size and exit rules before you arrive</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/sessions">
            <span className="tile-main">
              <span className="tile-name">Log and learn</span>
              <span className="tile-line">Past sessions, what each game has shown, export</span>
            </span>
          </a>
        </div>
        <p className="muted small pad">{PLANNER_LINE}</p>

        <h2 className="section-title">Craps</h2>
        <div className="tiles">
          <a className="tile planner-tile" href="#/craps-primer">
            <span className="tile-main">
              <span className="tile-name">How to play</span>
              <span className="tile-line">New to craps: one round, step by step, on the table layout</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/craps">
            <span className="tile-main">
              <span className="tile-name">Bets and odds</span>
              <span className="tile-line">What every bet pays and costs, for your table's rules</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/craps-plan">
            <span className="tile-main">
              <span className="tile-name">Strategy and bankroll</span>
              <span className="tile-line">Cost per hour, swings and the chance of running out</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/craps-drills">
            <span className="tile-main">
              <span className="tile-name">Practice drills</span>
              <span className="tile-line">Payouts, odds amounts and which bet costs least</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/craps-table">
            <span className="tile-main">
              <span className="tile-name">Practice table</span>
              <span className="tile-line">Bet to a plan while the dice roll; every roll is checked</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/craps-systems">
            <span className="tile-main">
              <span className="tile-name">Betting systems</span>
              <span className="tile-line">Martingale and others against flat bets and against odds</span>
            </span>
          </a>
        </div>

        <p className="muted small pad">{CRAPS_LINE} <a href="#/craps-help">Craps help ›</a></p>

        <h2 className="section-title">Roulette</h2>
        <div className="tiles">
          <a className="tile planner-tile" href="#/roulette-primer">
            <span className="tile-main">
              <span className="tile-name">How to play</span>
              <span className="tile-line">New to roulette: the pockets, the bets and what they pay, on the layout</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/roulette-method">
            <span className="tile-main">
              <span className="tile-name">My method</span>
              <span className="tile-line">Your own rules for the low-limit machine, written down: staging, the ladder and what a failed run costs</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/roulette">
            <span className="tile-main">
              <span className="tile-name">Bet builder</span>
              <span className="tile-line">Tap a pattern onto the layout; see what every number does</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/roulette-table">
            <span className="tile-main">
              <span className="tile-name">Practice table</span>
              <span className="tile-line">Spin your pattern; keep to your limits; tell cost from luck</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/roulette-drills">
            <span className="tile-main">
              <span className="tile-name">Payout drills</span>
              <span className="tile-line">What a win pays, what comes back, what a whole spin leaves</span>
            </span>
          </a>
          <a className="tile planner-tile" href="#/roulette-systems">
            <span className="tile-main">
              <span className="tile-name">Betting systems</span>
              <span className="tile-line">Martingale and others against flat bets: the wins, the losses, the cost</span>
            </span>
          </a>
        </div>
        <p className="muted small pad">{ROULETTE_LINE} <a href="#/roulette-help">Roulette help ›</a></p>

        <nav className="footer-nav">
          <a href="#/log">Observation log</a>
          <a href="#/sources">Sources</a>
        </nav>
        <p className="muted small pad">
          Badges grade the benchmark paytable for your goal, or the paytable you entered for that game. They are not a prediction and never a guarantee of
          profit; returns assume optimal strategy over the long run.
        </p>
        <p className="muted small pad version-line">{versionLabel()}</p>
      </main>
    </div>
  );
}
