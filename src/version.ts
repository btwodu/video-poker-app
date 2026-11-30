/** Which build is running, and keeping it current. */

declare const __BUILD_TIME__: string;
declare const __BUILD_COMMIT__: string;

export const BUILD = { time: __BUILD_TIME__, commit: __BUILD_COMMIT__ };

/** "Version built 30 Nov 2026, 06:35 · a59c10f", in the reader's own time zone. */
export function versionLabel(build: { time: string; commit: string } = BUILD, locale?: string): string {
  const date = new Date(build.time);
  const when = Number.isNaN(date.getTime())
    ? 'unknown date'
    : date.toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  return `Version built ${when}${build.commit ? ` · ${build.commit}` : ''}`;
}

/** Do not ask the server more often than this when the app keeps coming to the foreground. */
export const UPDATE_CHECK_INTERVAL_MS = 60_000;

/** True when enough time has passed since the last check to make another. */
export const dueForCheck = (lastCheckMs: number, nowMs: number): boolean => nowMs - lastCheckMs >= UPDATE_CHECK_INTERVAL_MS;

/**
 * Look for a new version each time the app returns to the foreground. An
 * installed app on a phone is usually resumed rather than reloaded, so without
 * this it could sit on an old version for days. When a new version is found the
 * service worker installs it and the app reloads itself once.
 */
export function checkForUpdatesOnResume(registration: ServiceWorkerRegistration): void {
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine || !dueForCheck(last, Date.now())) return;
    last = Date.now();
    registration.update().catch(() => { /* offline or server unreachable: try again next time */ });
  });
}
