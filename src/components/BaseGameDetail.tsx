import { useEffect, useRef, useState } from 'react';
import type { BaseGame, GoalId, Pays } from '../data/types';
import type { ExactResult } from '../engine/rtp';
import { cardFit, costPer100, formatRtp, knownConfigs, matchPaytable } from '../games/paytable';
import { StrategyCard } from './StrategyCard';
import { BET_CALCULATOR, GOALS } from '../data';
import { ADVICE, actualPreference, targetPreference } from '../games/preference';
import { totalWager } from '../state-engine/evaluate';
import { load, loadActualPays, save, saveActualPays } from '../storage/store';
import { Chips, DENOMINATIONS, formatDenomination, formatMoney, Page, Section, SourceList, Stepper } from './common';

function ExactReturnButton({ game, pays }: { game: BaseGame; pays: Pays }) {
  const [state, setState] = useState<'idle' | 'running' | ExactResult>('idle');
  const worker = useRef<Worker | null>(null);
  // A result only applies to the paytable it was computed for.
  useEffect(() => { worker.current?.terminate(); setState('idle'); }, [pays]);
  useEffect(() => () => worker.current?.terminate(), []);

  const run = () => {
    setState('running');
    const w = new Worker(new URL('../engine/rtp.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<ExactResult>) => { setState(e.data); w.terminate(); };
    w.onerror = () => { setState('idle'); w.terminate(); };
    w.postMessage({ rules: game.rules, pays });
  };

  if (state === 'idle') {
    return <button type="button" className="btn secondary" onClick={run}>Compute exact return (about 10 s)</button>;
  }
  if (state === 'running') return <p className="muted">Solving all 2,598,960 deals…</p>;
  return (
    <p>
      <strong>{formatRtp(state.rtp)}</strong> exact return with optimal strategy · variance {state.variance.toFixed(1)}
      <br /><span className="muted small">Computed on this device by the exact solver for the table as entered.</span>
    </p>
  );
}

export function BaseGameDetail({ game, goal }: { game: BaseGame; goal: GoalId }) {
  const target = game.target;
  const [actual, setActualState] = useState<Pays | null>(() => loadActualPays(game.id));
  const setActual = (pays: Pays | null) => { setActualState(pays); saveActualPays(game.id, pays); };
  const wagerKey = `wager.${game.id}`;
  const [wager, setWagerState] = useState(() => ({ denomination: 0.25, coins: BET_CALCULATOR.maxCoins, hands: 1, ...load(wagerKey, {}) }));
  const setWager = (next: typeof wager) => { setWagerState(next); save(wagerKey, next); };

  // Short coin is whatever the royal row says; the credits chips keep it in step.
  const shortCoin = actual?.royal === game.shortCoin.royal;
  const coins = shortCoin && wager.coins === BET_CALCULATOR.maxCoins ? 1
    : !shortCoin && wager.coins < BET_CALCULATOR.maxCoins ? BET_CALCULATOR.maxCoins : wager.coins;
  const setCoins = (n: number) => {
    setWager({ ...wager, coins: n });
    setActual({ ...(actual ?? target.pays), royal: n < BET_CALCULATOR.maxCoins ? game.shortCoin.royal : target.pays.royal });
  };

  const match = actual ? matchPaytable(game, actual) : null;
  const pref = match ? actualPreference(game, goal, match) : targetPreference(game, goal);
  const goalLabel = GOALS.find((g) => g.id === goal)!.label;
  // The table the numbers below refer to: the machine's if entered and recognized, else the benchmark.
  const cardConfig = match ? match.config : knownConfigs(game)[0];
  const best = knownConfigs(game)[0];
  const bet = totalWager(wager.denomination, coins, wager.hands);
  const perDeal = cardConfig ? bet * (1 - cardConfig.rtp) : 0;

  return (
    <Page title={game.name}>
      <Section title="This machine">
        <p className="muted small">Tap the version on the cabinet, or adjust single rows below.</p>
        <div className="chips">
          {knownConfigs(game).filter((c) => !c.short).map((c) => (
            <button
              type="button" key={c.id}
              className={match?.config?.baseId === c.id ? 'chip on' : 'chip'}
              onClick={() => setActual({ ...c.pays, royal: shortCoin ? game.shortCoin.royal : c.pays.royal })}
            >{c.label}</button>
          ))}
        </div>

        <div className={`advice advice-${pref.level}`}>
          <strong>{ADVICE[pref.level]}</strong>
          <span>{match ? 'At this paytable, for' : `For the ${target.label} table and`} your goal “{goalLabel}”: {pref.reason}.</span>
          {!match && <span>Enter the paytable on the machine to check it.</span>}
          {match?.config && match.config.id !== best.id && (
            <span>
              {costPer100(match.config.rtp)}. The {best.label} table at max coins:{' '}
              {costPer100(best.rtp).replace(', with perfect play', '').toLowerCase()}.
            </span>
          )}
        </div>

        {match?.status === 'match' && (
          <div className="verdict verdict-play">
            <strong>MATCH</strong>
            <span>{match.config.label} {game.name}</span>
            <span>{formatRtp(match.config.rtp)} theoretical return</span>
            <span>{costPer100(match.config.rtp)}</span>
          </div>
        )}
        {match && (match.status === 'below-target' || match.status === 'above-target') && (
          <div className={match.status === 'below-target' ? 'verdict verdict-pass' : 'verdict verdict-play'}>
            <strong>{match.status === 'below-target' ? 'BELOW TARGET' : 'KNOWN TABLE'}</strong>
            <span>{match.config.label} {game.name} · {formatRtp(match.config.rtp)} theoretical return</span>
            {match.diffs.map((d) => <span key={d.key}>{d.label}: {d.actual} instead of {d.target}</span>)}
          </div>
        )}
        {match?.status === 'unknown' && (
          <div className="verdict verdict-unknown">
            <strong>CUSTOM / UNKNOWN TABLE</strong>
            <span>Not in the rulebook, so no return is shown from the list.</span>
            {match.diffs.map((d) => <span key={d.key}>{d.label}: {d.actual} instead of {d.target}</span>)}
            <ExactReturnButton game={game} pays={actual!} />
          </div>
        )}

        {actual && (
          <div className="rows">
            {game.rows.map((row) => (
              <div key={row.key} className={actual[row.key] !== target.pays[row.key] ? 'row differs' : 'row'}>
                <span>{row.label}</span>
                <Stepper
                  label={row.label} value={actual[row.key]} min={0} max={4000}
                  onChange={(v) => setActual({ ...actual, [row.key]: v ?? 0 })}
                />
              </div>
            ))}
            <button type="button" className="btn ghost" onClick={() => setActual(null)}>Clear entered paytable</button>
          </div>
        )}
      </Section>

      <Section title="Bet calculator">
        <p className="label">Denomination</p>
        <Chips label="Denomination" options={DENOMINATIONS} value={wager.denomination} format={formatDenomination} onChange={(d) => setWager({ ...wager, denomination: d })} />
        <p className="label">Credits per hand</p>
        <Chips label="Credits per hand" options={[1, 2, 3, 4, 5]} value={coins} onChange={setCoins} />
        <p className="muted small">
          Below {BET_CALCULATOR.maxCoins} credits the royal pays {game.shortCoin.royal} per credit instead of{' '}
          {target.pays.royal}, which lowers the return by more than a point.
        </p>
        <p className="label">Hands per game</p>
        <Chips label="Hands per game" options={BET_CALCULATOR.hands} value={wager.hands} onChange={(h) => setWager({ ...wager, hands: h })} />
        <div className="verdict verdict-neutral">
          <strong>{formatMoney(bet)} per deal</strong>
          <span>
            {formatDenomination(wager.denomination)} × {coins} credit{coins > 1 ? 's' : ''} × {wager.hands} hand{wager.hands > 1 ? 's' : ''}
          </span>
          {cardConfig ? (
            <>
              <span>
                {perDeal >= 0 ? 'Theoretical cost' : 'Theoretical gain'}: about {formatMoney(perDeal)} per deal,{' '}
                {formatMoney(perDeal * 100)} per 100 deals ({cardConfig.label}, {formatRtp(cardConfig.rtp)}).
              </span>
              <span className="muted small">Long-run average with perfect play. A single session can land far above or below it.</span>
            </>
          ) : (
            <span>Cost per deal is not shown for a paytable that is not in the rulebook.</span>
          )}
        </div>
      </Section>

      <Section title="Strategy">
        {cardConfig && cardFit(cardConfig).usable ? (
          <>
            <p className="lead">{cardConfig.label} {game.name} — hold order</p>
            <StrategyCard game={game} config={cardConfig} />
            <SourceList ids={game.strategy.sources} />
          </>
        ) : cardConfig ? (
          <p>
            No strategy card is shown for the {cardConfig.label} table: the card for the {target.label} table would
            return {formatRtp(cardConfig.cardRtp)} here, {(cardFit(cardConfig).cost * 100).toFixed(2)} of a point below
            perfect play. The trainer below is exact for this table.
          </p>
        ) : (
          <p>
            No strategy card is shown for a paytable that is not in the rulebook. The trainer below is still
            exact: it solves every hand against the table you entered.
          </p>
        )}
        <a className="btn" href={`#/train/${game.id}`}>
          Train {match?.config ? match.config.label : match ? 'this custom table' : target.label}
        </a>
      </Section>

      <Section title="Recommended paytable">
        <p className="lead">{target.label} · <strong>{formatRtp(target.rtp)}</strong> theoretical return</p>
        <table className="paytable">
          <tbody>
            {game.rows.map((row) => (
              <tr key={row.key} className={game.keyRows.includes(row.key) ? 'key' : ''}>
                <td>{row.label}</td>
                <td className="num">{target.pays[row.key]}</td>
                <td className="mark">{game.keyRows.includes(row.key) ? '← check' : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">Pays per coin at max bet.</p>
        <dl className="facts">
          <dt>Volatility</dt><dd>{target.volatility} (variance {target.variance.toFixed(1)}). {target.volatilityNote}</dd>
          <dt>Strategy</dt><dd>Optimal strategy required — the return assumes every hold is correct.</dd>
          <dt>Confidence</dt><dd>High: recomputed exactly by this app and matches the published figure.</dd>
        </dl>
        <SourceList ids={target.sources} />
      </Section>
    </Page>
  );
}
