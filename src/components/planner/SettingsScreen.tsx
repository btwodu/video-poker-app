import { useState } from 'react';
import { denominationLabel, type Cents, type Volatility } from '../../planner/math';
import { clampLossRate, makeProfile, PLANNER, seedProfiles, validateProfile, type GameProfile } from '../../planner/profiles';
import { loadProfiles, loadSettings, saveProfiles, saveSettings } from '../../planner/storage';
import { Page, Section } from '../common';
import { PlannerFooter } from './PlannerFooter';

const toggle = <T,>(list: T[], item: T): T[] => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
const sorted = (list: number[]) => [...list].sort((a, b) => a - b);

function ProfileEditor({ profile, denominations, canDelete, onSave, onCancel, onDelete }: {
  profile: GameProfile; denominations: Cents[]; canDelete: boolean;
  onSave: (p: GameProfile) => void; onCancel: () => void; onDelete: () => void;
}) {
  const [p, setP] = useState<GameProfile>(profile);
  const set = (change: Partial<GameProfile>) => setP({ ...p, ...change });
  const error = validateProfile(p);
  const { intervalRange, avgPayRange } = PLANNER;
  // Offer the settings list plus anything this profile already uses.
  const offered = sorted([...new Set([...denominations, ...profile.denominations])]);

  return (
    <Section title="Edit game profile">
      <label className="field">
        <span>Name</span>
        <input aria-label="Profile name" value={p.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <p className="label">Allowed denominations</p>
      <div className="chips" role="group" aria-label="Allowed denominations">
        {offered.map((d) => (
          <button type="button" key={d} aria-pressed={p.denominations.includes(d)} className={p.denominations.includes(d) ? 'chip on' : 'chip'}
            onClick={() => set({ denominations: sorted(toggle(p.denominations, d)) })}>{denominationLabel(d)}</button>
        ))}
      </div>
      <p className="label">Base credits</p>
      <div className="chips" role="group" aria-label="Base credits">
        {PLANNER.baseCreditSets.map((b) => (
          <button type="button" key={b} className={p.baseCredits === b ? 'chip on' : 'chip'} onClick={() => set({ baseCredits: b })}>{b}</button>
        ))}
      </div>
      <p className="label">Multipliers</p>
      <div className="chips" role="group" aria-label="Multipliers">
        {PLANNER.multiplierChoices.map((m) => (
          <button type="button" key={m} aria-pressed={p.multipliers.includes(m)} className={p.multipliers.includes(m) ? 'chip on' : 'chip'}
            onClick={() => set({ multipliers: sorted(toggle(p.multipliers, m)) })}>×{m}</button>
        ))}
      </div>
      <p className="label">Bonus about every {p.bonusInterval} spins</p>
      <input type="range" className="wide-range" aria-label="Bonus interval in spins" min={intervalRange.min} max={intervalRange.max} step={intervalRange.step}
        value={p.bonusInterval} onChange={(e) => set({ bonusInterval: Number(e.target.value) })} />
      <p className="label">Volatility</p>
      <div className="chips" role="group" aria-label="Volatility">
        {(['low', 'medium', 'high'] as Volatility[]).map((v) => (
          <button type="button" key={v} className={p.volatility === v ? 'chip on' : 'chip'} onClick={() => set({ volatility: v })}>{v}</button>
        ))}
      </div>
      <p className="label">Average bonus pays {p.avgBonusPay}× the bet</p>
      <input type="range" className="wide-range" aria-label="Average bonus pay in multiples of the bet" min={avgPayRange.min} max={avgPayRange.max} step={avgPayRange.step}
        value={p.avgBonusPay} onChange={(e) => set({ avgBonusPay: Number(e.target.value) })} />
      <label className="field">
        <span>Notes</span>
        <input aria-label="Profile notes" value={p.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      {error && <p className="notice">{error}</p>}
      <button type="button" className="btn" disabled={!!error} onClick={() => onSave({ ...p, name: p.name.trim() })}>Save profile</button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      {canDelete && <button type="button" className="btn ghost" onClick={onDelete}>Delete this profile</button>}
    </Section>
  );
}

export function SettingsScreen() {
  const [settings, setSettingsState] = useState(loadSettings);
  const [profiles, setProfilesState] = useState(loadProfiles);
  const [editing, setEditing] = useState<GameProfile | null>(null);
  const setSettings = (next: typeof settings) => { setSettingsState(next); saveSettings(next); };
  const setProfiles = (next: GameProfile[]) => { setProfilesState(next); saveProfiles(next); };
  const { lossRate } = PLANNER;

  if (editing) {
    const exists = profiles.some((p) => p.id === editing.id);
    return (
      <Page title="Games and settings" back="#/planner">
        <ProfileEditor
          key={editing.id} profile={editing} denominations={settings.denominations} canDelete={exists && profiles.length > 1}
          onCancel={() => setEditing(null)}
          onSave={(p) => { setProfiles(exists ? profiles.map((x) => (x.id === p.id ? p : x)) : [...profiles, p]); setEditing(null); }}
          onDelete={() => { if (window.confirm(`Delete "${editing.name}"? Logged sessions for it are kept.`)) { setProfiles(profiles.filter((x) => x.id !== editing.id)); setEditing(null); } }}
        />
        <PlannerFooter />
      </Page>
    );
  }

  return (
    <Page title="Games and settings" back="#/planner">
      <Section title="Game profiles">
        <div className="options">
          {profiles.map((p) => (
            <button type="button" key={p.id} className="option" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
              <strong>{p.name}</strong>
              <span className="muted small"> · {p.denominations.map(denominationLabel).join(', ')} · {p.baseCredits} credits × {p.multipliers.join(', ')} · every {p.bonusInterval} spins, {p.volatility}, {p.avgBonusPay}×</span>
            </button>
          ))}
        </div>
        <button type="button" className="btn secondary"
          onClick={() => setEditing(makeProfile({ id: `custom-${Date.now()}`, name: 'New game', baseCredits: PLANNER.baseCreditSets[PLANNER.baseCreditSets.length - 1], denominations: [...settings.denominations] }))}>
          Add a game profile
        </button>
        <button type="button" className="btn ghost"
          onClick={() => { if (window.confirm('Put the five starting profiles back as they were? Profiles you added are kept.')) { const seeds = seedProfiles(); setProfiles([...seeds, ...profiles.filter((p) => !seeds.some((s) => s.id === p.id))]); } }}>
          Restore the starting profiles
        </button>
        <p className="muted small">Editing a profile does not change a session that is already running.</p>
      </Section>

      <Section title="Denominations">
        <p className="muted small">The denominations offered when you edit a game profile.</p>
        <div className="chips" role="group" aria-label="Denominations offered">
          {PLANNER.denominationChoices.map((d) => {
            const on = settings.denominations.includes(d);
            return (
              <button type="button" key={d} aria-pressed={on} className={on ? 'chip on' : 'chip'}
                disabled={on && settings.denominations.length === 1}
                onClick={() => setSettings({ ...settings, denominations: sorted(toggle(settings.denominations, d)) })}>{denominationLabel(d)}</button>
            );
          })}
        </div>
      </Section>

      <Section title="Base-game loss rate">
        <p className="lead">{settings.lossRate.toFixed(2)} of each bet per spin</p>
        <input type="range" className="wide-range" aria-label="Base-game loss rate" min={lossRate.min} max={lossRate.max} step={lossRate.step}
          value={settings.lossRate} onChange={(e) => setSettings({ ...settings, lossRate: clampLossRate(Number(e.target.value)) })} />
        <p className="muted small">
          How fast the bankroll drains between bonuses, as a share of each bet. A higher figure means fewer spins per
          dollar and a lower chance of reaching a bonus. Default {lossRate.default.toFixed(2)}; it applies to new plans, not a
          session already running.
        </p>
        {settings.lossRate !== lossRate.default && (
          <button type="button" className="btn ghost" onClick={() => setSettings({ ...settings, lossRate: lossRate.default })}>Reset to {lossRate.default.toFixed(2)}</button>
        )}
      </Section>
      <PlannerFooter />
    </Page>
  );
}
