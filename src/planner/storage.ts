/** Planner data on the device (localStorage via the shared store). Nothing leaves the phone. */
import { load, save } from '../storage/store';
import { defaultSettings, seedProfiles, type GameProfile, type PlannerSettings } from './profiles';

const KEYS = { settings: 'planner.settings', profiles: 'planner.profiles' };

export const loadSettings = (): PlannerSettings => ({ ...defaultSettings(), ...load<Partial<PlannerSettings>>(KEYS.settings, {}) });
export const saveSettings = (settings: PlannerSettings): void => save(KEYS.settings, settings);

/** Saved profiles, or the seeds on first use. */
export function loadProfiles(): GameProfile[] {
  const saved = load<GameProfile[] | null>(KEYS.profiles, null);
  return saved && saved.length > 0 ? saved : seedProfiles();
}
export const saveProfiles = (profiles: GameProfile[]): void => save(KEYS.profiles, profiles);
