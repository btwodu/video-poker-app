# Casino Rule Book

iPhone-first, offline PWA that answers four questions at a casino machine:

1. Is this the version I want? (paytable check)
2. Does the current state justify playing? (persistent-state check)
3. How do I play it correctly? (strategy card and trainer)
4. What tells me to stop? (explicit exit event)

It does not predict outcomes. Returns are long-run theoretical figures that assume optimal strategy.

## What is in the build

| Area | Games | Status |
|---|---|---|
| Video poker, full support | Jacks or Better, Bonus Poker, Double Bonus, Deuces Wild, Triple Bonus | Paytable check, strategy card, exact trainer |
| Reference | Super Times Pay, Ten Play | Facts with sources; Ten Play links to each base game's bet calculator |
| Slot Session Planner | any slot | Bankroll and bet sizing, session tracking and a log; no edge claimed |
| Craps | bets, strategy comparison, drills, practice table | Exact house edges from the dice; session risk by simulation; no edge claimed |
| Roulette | bet builder for single, double and triple zero wheels | Exact result of any pattern on every pocket; session risk by simulation; no edge claimed |
| Persistent state | Ultimate X Bonus Streak | Published entry thresholds for six configurations, exit rule |
| Persistent state | Ultimate X | Published rule: any abandoned multiplier is worth one hand at five coins per line |

## Slot Session Planner

A separate section for planning and running slot sessions. It claims no edge: bet sizing changes how
long a bankroll lasts, not the house edge.

| Screen | Route | What it does |
|---|---|---|
| Plan | `#/planner` | Goal, bankroll, game profile, bet grid against a target chance or as bonus shots, exit rules |
| At the machine | `#/session` | Checklist, locked bet, spin estimate, bonus and balance entry, live status, decision card |
| Log and learn | `#/sessions` | Saved sessions, per-game stats, JSON export and import, CSV export |
| Games and settings | `#/planner-settings` | Game profiles, the denomination list, the base-game loss rate |
| Help | `#/planner-help` | What the model is and is not |

- **Maths** is in `src/planner/math.ts` as pure functions, with all money in integer cents:
  `P = 1 - exp(-c * B / (d * n))` and `B = ceil(-ln(1 - P) * d * n / c)`. The constants are from a rough
  simulation, so every percentage is shown as a whole number with "≈".
- **Defaults** (denominations, base credit sets, volatility factors, loss rate range, targets, seed
  profiles) are in `src/data/planner.json`.
- **Session logic** is in `src/planner/session.ts`: every action is a pure function of the session and
  the current time, so it is tested without a clock.
- **Out of scope by design:** must-hit-by or persistent-state logic, expected value or edge estimates,
  bet progressions, cloud sync.

## Craps

House edges are exact fractions worked out from the 36 dice combinations and the payouts in
`src/data/craps.json`; none is typed in. The section claims no edge and leaves out betting systems,
dice control and hedges (the help screen says why).

| Screen | Route | What it does |
|---|---|---|
| Bets and odds | `#/craps` | Table rules (minimum, odds, field 12, buy commission); every bet's payout, house edge, grade and cost |
| Strategy and bankroll | `#/craps-plan` | Six low-edge strategies compared on cost per hour, typical swing and the chance of running out |
| Practice drills | `#/craps-drills` | Multiple choice: payouts for every bet on the practice table, the net result of a whole roll, full odds amounts, cheapest of three bets; score and weak spots saved |
| How to play | `#/craps-primer` | A nine-step walk-through of one round for someone who has never played: the puck, the pass line, the come-out roll, the point, the 36 ways two dice land, odds, then rounds to throw with each roll explained |
| Betting systems | `#/craps-systems` | Flat betting and six progressions on one bet (pass, don't pass, place 6 or 8, field), per decision; finish ahead, bad sessions, cost, losing-run ladder; a flat pass line with odds for comparison. A regression (large to start, the base bet after the first hit) is offered on the place bets |
| Practice table | `#/craps-table` | Bet to a chosen strategy, or follow a betting system on the pass line, don't pass, the field or a place bet on the 6 or 8, while the dice roll; each roll checked against the plan and priced |
| Help | `#/craps-help` | What the figures are, what is an estimate, what is left out |

```
src/craps/
  frac.ts        exact fractions
  bets.ts        every bet as outcomes -> edge, win chance, rolls to resolve, variance
  table.ts       table state machine: the point, the bets, what one roll does
  strategies.ts  the six strategies as rules for what to bet before each roll
  simulate.ts    seeded session simulation; exact cost tracked alongside results
  worker.ts      runs the simulation off the main thread
  drills.ts      drill question generators
  coach.ts       practice-table menu, plan comparison and cost of each roll
  storage.ts     saved table and session settings
```

- **Exact:** house edges, payouts, odds amounts, cost per hour, the average cost shown on the practice table.
- **Estimated:** typical swing, chance of running out, bankroll that lasts. These come from simulated
  sessions (count in `craps.json`) with a fixed seed, so the same inputs give the same figures.
- **The app's own choices** (in `craps.json`, not sourced): grade cut-offs, the "thin bankroll"
  threshold, and the table pace choices. Table pace is the player's estimate.

## Roulette

A bet builder: tap any pattern of bets onto a drawn layout and see what it does. House edges are
counted from the pockets and the payouts in `src/data/roulette.json`; none is typed in. The section
claims no edge and leaves out betting systems and "due number" tracking (the help screen says why).

| Screen | Route | What it does |
|---|---|---|
| Practice table | `#/roulette-table` | Spin a pattern against a plan: the bets, a loss limit, a win goal and a spin count; each spin marked on or off plan; exact average cost beside the actual result |
| My method | `#/roulette-method` | The player's own rules for the low-limit machine, kept in `roulette.json`: staging from a small stake, the losing ladder, the win bets and the greens, with what a failed run costs and the profit each denomination needs. A record, not a recommendation |
| Betting systems | `#/roulette-systems` | Flat, Martingale, Grand Martingale, target per run, Fibonacci, D'Alembert and Paroli on one bet, or on two dozens or two columns together: chance of finishing ahead, typical and worst sessions, average cost, and the exact losing-run ladder. Two machines ($1 to $100 chips, 25¢ to $2 chips) each keep their own settings; the low-limit one caps a bet at 500 credits (50 chips of up to 10 credits). Session boundaries: a hard stop at a share of the bankroll, a chase limit, and the largest base bet the bankroll funds inside them, a stop that rises behind a winning session, and a step-up to a bigger system for runs that start far enough ahead |
| Payout drills | `#/roulette-drills` | Multiple choice: what a bet wins, what comes back counting the bet, and the net result of a whole spin; score and weak spots kept |
| How to play | `#/roulette-primer` | A nine-step walk-through for someone who has never played, written for a machine: the pockets, each kind of bet on the layout, why the green pockets set the cost, "to 1" against "for 1", then spins to try with each result explained |
| Bet builder | `#/roulette` | Wheel choice, tappable layout, result on every number, outcome table, cost per spin and hour, session risk, saved patterns |
| Help | `#/roulette-help` | What the wheel costs, what to check on a machine ("to 1" against "for 1"), what is an estimate, what is left out |

```
src/roulette/
  bets.ts     wheels, every layout bet as a set of pockets, exact analysis of a pattern
  layout.ts   where each bet sits on the drawn layout
  session.ts  seeded session simulation for a pattern and bankroll
  storage.ts  builder state and saved patterns
```

- **Exact:** house edges, the result on each pocket, share of spins that win, cost per spin and per hour.
- **Estimated:** run out early, typical swing, finish ahead (simulated sessions with a fixed seed).
- **The app's own choices** (in `roulette.json`, not sourced): chip sizes, spins-per-hour choices, the
  "thin bankroll" threshold. Spins per hour is the player's estimate.
- **Assumed:** standard payouts, every pocket equally likely, even-money bets lose in full on green.

## Development

```bash
npm install
npm run dev          # local dev server
npm test             # unit tests (about eight minutes: every return and card is recomputed over all deals)
npm run build        # type-check and production build into dist/
npm run preview      # serve dist/ on http://localhost:4173
npm run test:offline # end-to-end + offline check against the build (needs Playwright with Chromium)
npm run test:update  # update hand-over: publishes a newer build under the open app and expects it to reload
```

`npm run test:offline` drives the built app at iPhone size: tiles, goal badges, paytable entry, the
trainer, the Bonus Streak check, then cuts the network and reloads.

## Deployment

`dist/` is a static site with relative paths, so it works from a domain root or a subfolder. Upload it to
any HTTPS static host (GitHub Pages, Netlify, Cloudflare Pages). HTTPS is required for the service worker.

This repo deploys itself to GitHub Pages: `.github/workflows/deploy.yml` runs the tests, builds and
publishes on every push to `main`. One-time setup: Settings > Pages > Source: "GitHub Actions". The app
is then served at `https://<owner>.github.io/<repo>/`.

**Updates.** The app checks for a new version on every fresh load and whenever it returns to the
foreground (at most once a minute, and only when online). A new version installs in the background and
the app reloads itself once; saved data is not touched. The home screen footer shows the build date and
commit ("Version built ... · abc1234"), which should match the latest deploy.

To install on iPhone: open the URL in Safari, Share, Add to Home Screen. Open it once while online; after
that everything works with no connection. New versions install themselves the next time the app is opened
online.

## How it is organised

```
src/
  data/                 all numbers live here, never in components
    video-poker/*.json  one file per game: paytables, returns, strategy card, preferences, state rules
    sources.json        every citation, with strength and date checked
    preference-rules.json  goals and how lesser paytables are graded
  engine/               cards, hand evaluators, exact hold solver, full-cycle return calculator
  games/                paytable matching and goal preferences
  trainer/              question engine and scoring
  state-engine/         persistent-state decision and exit text
  storage/              localStorage wrapper (goal, entered paytables, trainer scores, observations)
  components/           screens
tests/                  Vitest suites
scripts/                offline check and icon generation
```

### Where the numbers come from

- **Returns and variances** are computed by `src/engine/rtp.ts` (all 2,598,960 deals, all 32 holds) and
  the tests recompute every one of them on each run. They agree with the published figures.
- **Trainer answers** come from `src/engine/solver.ts`, which enumerates every draw for all 32 holds of
  the dealt hand against the exact paytable. There is no hand-written strategy table to get wrong.
- **Strategy cards** are executable. Every line has a machine-readable `rule`; the tests play all
  2,598,960 deals by the card ("first line that fits") and require the result to be within 0.02% of
  perfect play. The measured return is stored as `strategy.cardRtp` and shown in the app. Each line also
  carries an example hand that must be decided by that line and agree with the solver.
- **Bonus Streak thresholds, the Ultimate X vulturing rule, Super Times Pay figures and game rules** are
  published figures from Wizard of Odds. They were read on the live pages on 2026-11-28; `sources.json`
  marks them `published` with the date.

Rule: no citation, no recommendation. Unknown paytables get no return from the list, and unlisted
state configurations get NO RULE.

## Adding a video poker config

**A new paytable for an existing game:** add an entry to `variants` in the game's JSON with an `id`,
`label`, `diff` (only the rows that differ from the target) and `sources`, then run
`npx tsx scripts/measure-configs.ts <game-id>`. It computes and stores the exact return, variance and
strategy-card return, at max coins and at short coin, and `npm test` re-verifies them.

**Short-coin play:** every paytable is also known at fewer than max coins, where the royal pays
`shortCoin.royal` per coin. Entering that royal value (or tapping "1–4" coins) resolves to the
short-coin table. Each game carries its own short-coin card in `shortCoin.strategy`; audit one with
`npx tsx scripts/card-audit.ts <game-id> short`.

**Cards for lesser paytables:** a variant can carry its own `strategy` and `shortStrategy` when the
benchmark cards do not fit it (the lesser Double Bonus, Triple Bonus and Deuces Wild tables do). Audit one with
`npx tsx scripts/card-audit.ts <game-id> config=<variant-id> [short]`. A variant without its own card
falls back to the benchmark card, which is shown only if it stays within the cost limit on that table. A card line may set `minPay` (for example `{ "flush": 6 }`) to apply only on tables that pay at
least that much.

**A new game that uses existing hand ranks** (for example another Jacks-style bonus game): copy
`bonus-poker.json`, edit `rows`, `target`, `preference` and `strategy`, and add the import to
`src/data/index.ts`. Row keys must be ones the evaluator knows (see `JACKS_ROWS` and `DEUCES_ROWS` in
`src/engine/evaluate.ts`). Set `rules.minHighPair` to `"K"` for a kings-or-better game.

**A game with new hand ranks** (kickers, a different wild card): add the hand codes and row mapping in
`src/engine/evaluate.ts` first, with evaluator tests.

## Adding a trainer strategy

Nothing to add for the trainer: it works for any paytable the evaluator understands, including a custom
table typed in on the floor.

To add or change a strategy card, edit `strategy.lines` in the game's JSON. Each line needs `text` (for
people) and `rule` (for the tests; the syntax is documented at the top of `src/strategy/card.ts`). Then:

```bash
npx tsx scripts/card-audit.ts <game-id>           # cost vs perfect play, and the costliest disagreements
npx tsx scripts/card-audit.ts <game-id> --write   # store cardRtp and fill in missing examples
```

The audit lists, by cost, every kind of hand where the card and the solver disagree, with an example.
Reorder or split lines until the cost is under 0.02%; `npm test` enforces that limit.

## Adding a persistent-state game

For another Ultimate X style configuration, add an entry under `state.configs` in the game's JSON:

```json
{
  "id": "ddb-85-10play",
  "label": "10-play · Double Double Bonus 8/5",
  "hands": 10,
  "rules": [{ "input": "next1", "gte": 21, "deals": 1 }],
  "sources": ["woo-bonus-streak-vulturing"]
}
```

`input` names one of the game's `state.inputs`; the configuration qualifies when any rule is met, and
`deals` is how many deals consume the state that qualified. Add the citation to `sources.json`. The tests
fail if a configuration has no source.

The persistent-state slot games that were once here (Buffalo Link, Scarab and others) were removed when
the Slot Session Planner replaced them; they remain in the git history.

## Local data

Goal, entered paytables, trainer scores, craps table settings and practice scores, the roulette builder and saved patterns, the diary, and the planner's profiles, settings, plan draft,
running session and saved sessions are stored in `localStorage` on the device under keys starting
`crb.v1.`. The Log and learn screen exports everything the planner holds, plus the diary, as one JSON
file, imports such a file back (merging by id), and exports sessions as CSV. Nothing is sent anywhere. Observations never change the rules.
