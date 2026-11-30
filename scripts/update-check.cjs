// Checks the update hand-over on the production build:
//   npm run build && npm run test:update
// Loads the app, publishes a newer build underneath it, brings the app "back to
// the foreground", and expects it to fetch the new version and reload itself.
// Needs Playwright with Chromium installed.
const { chromium, devices } = require('playwright');
const { spawn, execSync } = require('child_process');
const assert = require('assert');

const URL = 'http://localhost:4173/';

(async () => {
  const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore', detached: true });
  const browser = await chromium.launch();
  let failed = false;
  try {
    const context = await browser.newContext({ ...devices['iPhone 14'] });
    const page = await context.newPage();
    await page.clock.install();
    for (let i = 0; ; i++) {
      try { await page.goto(URL); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 250)); }
    }
    await page.waitForSelector('.version-line');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 }).catch(() => page.reload());
    await page.waitForSelector('.version-line');
    const before = await page.locator('.version-line').innerText();
    assert.match(before, /^Version built /);
    console.log('ok  running build: ' + before);

    // Leave something in storage to prove an update does not touch saved data.
    await page.evaluate(() => localStorage.setItem('crb.v1.goal', '"return"'));

    // Publish a newer build (a later build time) while the app is open. The stamp
    // is shown to the minute, so wait for the minute to change first.
    const minute = () => new Date().toISOString().slice(0, 16);
    const startedIn = minute();
    while (minute() === startedIn) await new Promise((r) => setTimeout(r, 1000));
    execSync('npx vite build', { stdio: 'ignore' });
    console.log('ok  newer build published');

    // Coming straight back does nothing: checks are limited to one a minute.
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal(await page.locator('.version-line').innerText(), before);
    console.log('ok  no check within a minute of the last one');

    // A minute later, returning to the foreground finds the new version and the app reloads itself.
    await page.clock.fastForward(61000);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction((old) => {
      const line = document.querySelector('.version-line');
      return line && line.textContent !== old;
    }, before, { timeout: 60000 });
    const after = await page.locator('.version-line').innerText();
    assert.notEqual(after, before);
    console.log('ok  updated and reloaded on its own: ' + after);

    assert.equal(await page.evaluate(() => localStorage.getItem('crb.v1.goal')), '"return"');
    console.log('ok  saved data untouched by the update');
  } catch (e) {
    failed = true;
    console.error('FAILED', e);
  } finally {
    await browser.close();
    try { process.kill(-server.pid); } catch {}
  }
  process.exit(failed ? 1 : 0);
})();
