/** Getting planner data off the device and back: one JSON file for everything, and a CSV of sessions. */
import { loadObservations, saveObservations, type Observation } from '../storage/store';
import type { PlanDraft } from './plan';
import type { GameProfile, PlannerSettings } from './profiles';
import type { SavedSession } from './session';
import { loadDraft, loadProfiles, loadSessions, loadSettings, saveDraft, saveProfiles, saveSessions, saveSettings } from './storage';

export const EXPORT_FORMAT = 'casino-rule-book.planner';
export const EXPORT_VERSION = 1;

export interface ExportBundle {
  format: typeof EXPORT_FORMAT;
  version: number;
  exported: string;
  settings: PlannerSettings;
  profiles: GameProfile[];
  draft: PlanDraft;
  sessions: SavedSession[];
  /** The free-text diary, kept with the export so it has a way off the device. */
  observations: Observation[];
}

export const buildExport = (now = new Date()): ExportBundle => ({
  format: EXPORT_FORMAT, version: EXPORT_VERSION, exported: now.toISOString(),
  settings: loadSettings(), profiles: loadProfiles(), draft: loadDraft(), sessions: loadSessions(),
  observations: loadObservations(),
});

export type ImportResult = { ok: true; sessions: number; profiles: number; observations: number } | { ok: false; error: string };

const byId = <T extends { id: string }>(current: T[], incoming: T[]): T[] => {
  const merged = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) merged.set(item.id, item);
  return [...merged.values()];
};

/**
 * Bring an exported file back in. Sessions, profiles and diary entries are
 * merged by id (the imported copy wins); settings are replaced. Nothing is
 * changed unless the whole file passes the checks.
 */
export function importData(text: string): ImportResult {
  let data: Partial<ExportBundle>;
  try {
    data = JSON.parse(text) as Partial<ExportBundle>;
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!data || data.format !== EXPORT_FORMAT) return { ok: false, error: 'That file is not a Rule Book planner export.' };
  if (typeof data.version !== 'number' || data.version > EXPORT_VERSION) return { ok: false, error: 'That export was made by a newer version of the app.' };
  const sessions = data.sessions ?? [], profiles = data.profiles ?? [], observations = data.observations ?? [];
  if (![sessions, profiles, observations].every(Array.isArray)) return { ok: false, error: 'That export is damaged: its lists are missing.' };
  const sound = sessions.every((s) => typeof s?.id === 'string' && Number.isInteger(s.cashIn) && Number.isInteger(s.cashOut) && Array.isArray(s.bonuses))
    && profiles.every((p) => typeof p?.id === 'string' && typeof p.name === 'string' && Array.isArray(p.denominations));
  if (!sound) return { ok: false, error: 'That export is damaged: a session or profile is incomplete.' };

  if (data.settings && Array.isArray(data.settings.denominations) && typeof data.settings.lossRate === 'number') saveSettings(data.settings);
  if (profiles.length) saveProfiles(byId(loadProfiles(), profiles));
  if (data.draft) saveDraft(data.draft);
  saveSessions(byId(loadSessions(), sessions).sort((a, b) => a.startedAt.localeCompare(b.startedAt)));
  saveObservations(byId(loadObservations(), observations));
  return { ok: true, sessions: sessions.length, profiles: profiles.length, observations: observations.length };
}

const dollars = (cents: number) => (cents / 100).toFixed(2);
const csvCell = (value: string | number): string => {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const CSV_COLUMNS = [
  'started', 'ended', 'casino', 'machine', 'game', 'goal', 'denomination', 'credits', 'multiplier', 'total_bet',
  'cash_in', 'cash_out', 'net', 'estimated_spins', 'bonus_count', 'bonuses', 'bet_changes', 'bet_note', 'notes',
];

/** One row per session. Money is in dollars; bonuses are listed as "spins@win" separated by semicolons. */
export function sessionsCsv(sessions: SavedSession[]): string {
  const rows = sessions.map((s) => [
    s.startedAt, s.endedAt, s.casino, s.machineNumber, s.game, s.goal === 'last' ? 'Last until a bonus' : 'Bonus shots',
    dollars(s.denomination), s.credits, s.multiplier, dollars(s.totalBet), dollars(s.cashIn), dollars(s.cashOut), dollars(s.net),
    s.estimatedSpins, s.bonuses.length, s.bonuses.map((b) => `${b.spinsSincePrevious}@${dollars(b.win)}`).join('; '),
    s.replans.length, s.betNote, s.notes,
  ]);
  return [CSV_COLUMNS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Share sheet on a phone, download elsewhere. */
export async function shareOrDownload(name: string, text: string, type: string): Promise<void> {
  const file = new File([text], name, { type });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: name });
    return;
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
