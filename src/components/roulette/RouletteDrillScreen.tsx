import { useMemo, useState } from 'react';
import { seeded } from '../../craps/simulate';
import { DRILLS, nextQuestion, type DrillId, type Question } from '../../roulette/drills';
import { loadBuilder, playWheel } from '../../roulette/storage';
import { emptyStats, loadStats, saveStats, type TrainerStats } from '../../storage/store';
import { Page, Section } from '../common';
import { RouletteFooter } from './RouletteHelp';

type Mode = DrillId | 'mixed';
const STATS_ID = 'roulette-drills';
const MODES: { id: Mode; name: string }[] = [{ id: 'mixed', name: 'Mixed' }, ...DRILLS];

/** Multiple-choice practice on what roulette bets pay, one question at a time. */
export function RouletteDrillScreen() {
  const builder = useMemo(loadBuilder, []);
  const w = useMemo(() => playWheel(builder.wheelId, builder.highPays), [builder]);
  const random = useMemo(() => seeded(Date.now()), []);
  const [mode, setMode] = useState<Mode>('mixed');
  const [question, setQuestion] = useState<Question>(() => nextQuestion('mixed', random, w));
  const [chosen, setChosen] = useState<number | null>(null);
  const [stats, setStats] = useState<TrainerStats>(() => loadStats(STATS_ID));

  const deal = (next: Mode = mode) => { setQuestion(nextQuestion(next, random, w)); setChosen(null); };
  const switchMode = (next: Mode) => { setMode(next); deal(next); };
  const answer = (index: number) => {
    if (chosen !== null) return;
    setChosen(index);
    const correct = index === question.answer;
    const streak = correct ? stats.streak + 1 : 0;
    const next: TrainerStats = {
      ...stats, attempted: stats.attempted + 1, correct: stats.correct + (correct ? 1 : 0), streak, bestStreak: Math.max(stats.bestStreak, streak),
      seen: { ...stats.seen, [question.topic]: (stats.seen[question.topic] ?? 0) + 1 },
      missed: correct ? stats.missed : { ...stats.missed, [question.topic]: (stats.missed[question.topic] ?? 0) + 1 },
    };
    setStats(next); saveStats(STATS_ID, next);
  };
  const reset = () => { const fresh = emptyStats(); setStats(fresh); saveStats(STATS_ID, fresh); };

  const correct = chosen !== null && chosen === question.answer;
  const weak = Object.entries(stats.missed).sort((a, b) => b[1] - a[1]);
  const about = DRILLS.find((d) => d.id === mode)?.about ?? 'Questions from all three drills.';

  return (
    <Page title="Roulette drills">
      <Section title="Practice" felt>
        <div className="scores">
          <div><strong>{stats.attempted ? `${Math.round((stats.correct / stats.attempted) * 100)}%` : '–'}</strong><span>Correct</span></div>
          <div><strong>{stats.attempted}</strong><span>Answered</span></div>
          <div><strong>{stats.streak}</strong><span>Streak</span></div>
          <div><strong>{stats.bestStreak}</strong><span>Best</span></div>
        </div>
        <div className="chips" role="group" aria-label="Drill">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} className={mode === m.id ? 'chip on' : 'chip'} onClick={() => switchMode(m.id)}>{m.name}</button>
          ))}
        </div>
        <p className="drill-prompt">{question.prompt}</p>
        <div className="options drill-options">
          {question.choices.map((choice, i) => {
            const state = chosen === null ? '' : i === question.answer ? ' right' : i === chosen ? ' wrong' : '';
            return (
              <button key={choice} type="button" className={`option${state}`} disabled={chosen !== null} onClick={() => answer(i)}>
                {choice}{state === ' right' ? ' ✓' : state === ' wrong' ? ' ✗' : ''}
              </button>
            );
          })}
        </div>
        {chosen !== null && (
          <div className="grade-box">
            <div className={correct ? 'verdict verdict-play' : 'verdict verdict-pass'} role="status"><strong>{correct ? 'Correct' : 'Not quite'}</strong></div>
            <p className="drill-explain">{question.explain}</p>
            <button type="button" className="btn" onClick={() => deal()}>Next question</button>
          </div>
        )}
      </Section>

      <Section title="About this drill">
        <p>{about}</p>
        <p className="muted small">
          Questions use your wheel and its payouts: {w.label.toLowerCase()}{builder.highPays !== 1 ? `, with the 19–36 box set to pay ${builder.highPays} to 1` : ''}.
          Change them in the <a href="#/roulette">bet builder</a>. Knowing a payout tells you what a win returns; it does not change how often the bet wins.
        </p>
      </Section>

      <Section title="Weak spots">
        {weak.length === 0 ? <p className="muted">No mistakes recorded yet.</p> : (
          <ul className="missed">
            {weak.map(([topic, misses]) => <li key={topic}><span>{topic}</span><span>{misses} of {stats.seen[topic] ?? misses} missed</span></li>)}
          </ul>
        )}
        <button type="button" className="btn ghost" onClick={reset}>Reset drill score</button>
      </Section>
      <RouletteFooter />
    </Page>
  );
}
