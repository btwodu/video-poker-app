/** Planner data on the device (localStorage via the shared store). Nothing leaves the phone. */
import { load, save } from '../storage/store';
import type { PlanDraft } from './plan';
import type { ActiveSession, SavedSession } from './session';
import { defaultSettings, PLANNER, seedProfiles, type GameProfile, type PlannerSettings } from './profiles';

const KEYS = {
  settings: 'planner.settings', profiles: 'planner.profiles', draft: 'planner.draft',
  active: 'planner.active', sessions: 'planner.sessions',
};

export const loadSettings = (): PlannerSettings => ({ ...defaultSettings(), ...load<Partial<PlannerSettings>>(KEYS.settings, {}) });
export const saveSettings = (settings: PlannerSettings): void => save(KEYS.settings, settings);

/** Saved profiles, or the seeds on first use. */
export function loadProfiles(): GameProfile[] {
  const saved = load<GameProfile[] | null>(KEYS.profiles, null);
  return saved && saved.length > 0 ? saved : seedProfiles();
}
export const saveProfiles = (profiles: GameProfile[]): void => save(KEYS.profiles, profiles);

const blankDraft = (): PlanDraft => ({
  goal: 'last', bankroll: PLANNER.bankroll.presetsCents[1], profileId: seedProfiles()[0].id,
  target: PLANNER.targets[2], selected: null, pocketPercent: 0, useObserved: false,
});

/** The plan being prepared; kept so the Plan screen reopens where it was left. */
export const loadDraft = (): PlanDraft => ({ ...blankDraft(), ...load<Partial<PlanDraft>>(KEYS.draft, {}) });
export const saveDraft = (draft: PlanDraft): void => save(KEYS.draft, draft);

/** The session in progress, if any. Its plan is locked when the session starts. */
export const loadActive = (): ActiveSession | null => load<ActiveSession | null>(KEYS.active, null);
export const saveActive = (session: ActiveSession | null): void => save(KEYS.active, session);

/** Finished sessions, oldest first. */
export const loadSessions = (): SavedSession[] => load<SavedSession[]>(KEYS.sessions, []);
export const saveSessions = (sessions: SavedSession[]): void => save(KEYS.sessions, sessions);
