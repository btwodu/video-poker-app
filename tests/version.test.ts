// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILD, checkForUpdatesOnResume, dueForCheck, UPDATE_CHECK_INTERVAL_MS, versionLabel } from '../src/version';

describe('version line', () => {
  it('shows the build date and the commit', () => {
    expect(versionLabel({ time: '2026-11-30T06:35:00.000Z', commit: 'a59c10f' }, 'en-GB')).toMatch(/^Version built 30 Nov 2026, \d\d:\d\d · a59c10f$/);
  });
  it('leaves the commit out when it is not known', () => {
    expect(versionLabel({ time: '2026-11-30T06:35:00.000Z', commit: '' }, 'en-GB')).toMatch(/^Version built 30 Nov 2026, \d\d:\d\d$/);
  });
  it('does not print "Invalid Date"', () => {
    expect(versionLabel({ time: 'nonsense', commit: 'abc1234' })).toBe('Version built unknown date · abc1234');
  });
  it('the running build is stamped with a real time', () => {
    expect(Number.isNaN(new Date(BUILD.time).getTime())).toBe(false);
  });
});

describe('checking for a new version when the app returns to the foreground', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  const setup = () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
    const update = vi.fn().mockResolvedValue(undefined);
    let state: DocumentVisibilityState = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    checkForUpdatesOnResume({ update } as unknown as ServiceWorkerRegistration);
    const show = (next: DocumentVisibilityState) => { state = next; document.dispatchEvent(new Event('visibilitychange')); };
    return { update, show, online };
  };

  it('asks for an update when the app becomes visible again', () => {
    const { update, show } = setup();
    show('hidden');
    vi.advanceTimersByTime(5 * 60_000);
    show('visible');
    expect(update).toHaveBeenCalledTimes(1);
  });
  it('does not ask when the app is only being hidden', () => {
    const { update, show } = setup();
    vi.advanceTimersByTime(5 * 60_000);
    show('hidden');
    expect(update).not.toHaveBeenCalled();
  });
  it('does not ask more than once a minute', () => {
    const { update, show } = setup();
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    show('visible');
    vi.advanceTimersByTime(10_000);
    show('hidden'); show('visible');
    expect(update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS);
    show('hidden'); show('visible');
    expect(update).toHaveBeenCalledTimes(2);
  });
  it('does not ask while offline', () => {
    const { update, show, online } = setup();
    online.mockReturnValue(false);
    vi.advanceTimersByTime(5 * 60_000);
    show('visible');
    expect(update).not.toHaveBeenCalled();
  });
  it('the interval rule itself', () => {
    expect(dueForCheck(0, UPDATE_CHECK_INTERVAL_MS - 1)).toBe(false);
    expect(dueForCheck(0, UPDATE_CHECK_INTERVAL_MS)).toBe(true);
  });
});
