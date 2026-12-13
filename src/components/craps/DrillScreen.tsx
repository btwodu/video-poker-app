import { useMemo, useState } from 'react';
import { DRILLS, nextQuestion, type DrillId, type Question } from '../../craps/drills';
import { seeded } from '../../craps/simulate';
import { loadCrapsSettings, oddsLabel, rulesFrom } from '../../craps/storage';
import { emptyStats, loadStats, saveStats, type TrainerStats } from '../../storage/store';
import { money } from '../../planner/math';
import { Page, Section } from '../common';
import { CrapsFooter } from './CrapsHelp';

type Mode = DrillId | 'mixed';
const STATS_ID = 'craps-drills';
const MODES: { id: Mode; name: string }[] = [{ id: 'mixed', name: 'Mixed' }, ...DRILLS];

export function DrillScreen() {
  const settings = useMemo(loadCrapsSettings, []);
  const rules = useMemo(() => rulesFrom(settings), [settings]);
  const random = useMemo(() => seeded(Date.now()), []);
  const [mode, setMode] = useState<Mode>('mixed');
  const [question, setQuestion] = useState<Question>(() => nextQuestion('mixed', random, rules));
  const [chosen, setChosen] = useState<number | null>(null);
  const [stats, setStats] = useState<TrainerStats>(() => loadStats(STATS_ID));

  const deal = (next: Mode = mode) => { setQuestion(nextQuestion(next, random, rules)); setChosen(null); };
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
    <Page title="Craps drills">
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
          Questions use your table: {money(settings.minimumCents)} minimum, {oddsLabel(settings.oddsId)} odds,{' '}
          field pays {settings.field12 === 3 ? 'triple' : 'double'} on 12. Change these on the <a href="#/craps">bets screen</a>.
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
      <CrapsFooter />
    </Page>
  );
}
