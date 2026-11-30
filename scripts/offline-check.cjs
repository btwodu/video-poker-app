// End-to-end check against the production build, at iPhone size:
//   npm run build && npm run test:offline
// Starts `vite preview`, walks the main flows, then cuts the network and reloads.
// Needs Playwright with Chromium installed. Pass a directory as argv[2] to save screenshots.
const { chromium, devices } = require('playwright');
const { spawn } = require('child_process');
const assert = require('assert');
const path = require('path');

const URL = 'http://localhost:4173/';
const shots = process.argv[2];

(async () => {
  const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore', detached: true });
  const browser = await chromium.launch();
  let failed = false;
  try {
    const context = await browser.newContext({ ...devices['iPhone 14'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const shot = async (name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
    const step = (name) => console.log('ok  ' + name);

    for (let i = 0; ; i++) {
      try { await page.goto(URL); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 250)); }
    }
    await page.waitForSelector('.tile');
    assert.equal(await page.locator('.tile').count(), 10);
    await shot('home');
    step('home shows 9 game tiles and the planner');

    const badgeOf = (name) => page.locator('.tile', { hasText: name }).first().locator('.badge-label').innerText();
    assert.match(await badgeOf('Jacks or Better'), /PREFERRED/);
    await page.selectOption('.goal select', 'return');
    assert.match(await badgeOf('Jacks or Better'), /GOOD/);
    assert.match(await badgeOf('Double Bonus'), /PREFERRED/);
    await page.selectOption('.goal select', 'state');
    assert.match(await badgeOf('Bonus Streak'), /PREFERRED/);
    await shot('home-state-goal');
    await page.selectOption('.goal select', 'preserve');
    step('goal selector changes preference badges');

    await page.locator('.tile', { hasText: 'Jacks or Better' }).click();
    await page.waitForSelector('.paytable');
    await page.getByRole('button', { name: '9/6', exact: true }).click();
    assert.match(await page.locator('.verdict-play').innerText(), /MATCH[\s\S]*99\.54%/);
    assert.match(await page.locator('.advice').innerText(), /RECOMMENDED/);
    await page.getByRole('button', { name: '8/5', exact: true }).click();
    assert.match(await page.locator('.verdict-pass').innerText(), /BELOW TARGET[\s\S]*97\.30%[\s\S]*Full House: 8 instead of 9/);
    assert.ok(await page.locator('.strategy li').count() > 20, 'strategy card shown for a known lesser table');
    assert.match(await page.locator('.advice').innerText(), /\$2\.70 per \$100/);
    await shot('jacks-below-target');
    assert.match(await page.locator('.advice').innerText(), /NOT RECOMMENDED/);
    const credits = page.getByRole('group', { name: 'Credits per hand' });
    await credits.getByRole('button', { name: '1', exact: true }).click();
    await page.getByRole('group', { name: 'Hands per game' }).getByRole('button', { name: '50', exact: true }).click();
    assert.match(await page.locator('.card', { hasText: 'Bet calculator' }).innerText(), /\$12\.50 per deal[\s\S]*\$0\.49 per deal[\s\S]*\$49\.21 per 100 deals/);
    assert.match(await page.locator('.verdict-pass').innerText(), /96\.06%[\s\S]*Royal Flush: 250 instead of 800/);
    assert.match(await page.locator('.advice').innerText(), /NOT RECOMMENDED[\s\S]*\$3\.94 per \$100[\s\S]*\$0\.46 per \$100/);
    await page.goto(URL);
    assert.match(await page.locator('.tile', { hasText: 'Jacks or Better' }).innerText(), /Your machine: 8\/5 · 1–4 coins[\s\S]*96\.06%[\s\S]*NOT RECOMMENDED at this paytable/);
    await shot('home-with-machine');
    await page.locator('.tile', { hasText: 'Jacks or Better' }).click();
    await page.waitForSelector('.strategy li');
    assert.ok(await page.locator('.strategy li').count() > 20, 'short-coin strategy card shown');
    await shot('jacks-short-coin');
    await page.getByRole('group', { name: 'Credits per hand' }).getByRole('button', { name: '5', exact: true }).click();
    await page.getByRole('button', { name: 'Increase Straight', exact: true }).click();
    const unknown = await page.locator('.verdict-unknown').innerText();
    assert.match(await page.locator('.advice').innerText(), /CANNOT RECOMMEND/);
    assert.match(unknown, /UNKNOWN TABLE/);
    assert.doesNotMatch(unknown, /\d\d\.\d\d%/);
    step('paytable entry: match, below target, unknown without an RTP');

    await page.getByRole('button', { name: /Compute exact return/ }).click();
    await page.waitForSelector('text=exact return with optimal strategy', { timeout: 120000 });
    await shot('jacks-custom-exact');
    step('exact return for a custom table runs in a worker');

    await page.getByRole('button', { name: '9/6', exact: true }).click();
    assert.equal(await page.locator('.strategy li').count(), 24);
    await shot('jacks-detail');
    await page.getByRole('link', { name: /Train 9\/6/ }).click();
    await page.waitForSelector('.playing-card:not(.blank)');
    await page.locator('.quick-card summary').click();
    assert.ok(await page.locator('.quick-card .strategy li').count() > 20, 'quick-reference card in trainer');
    await page.locator('.quick-card summary').click();
    await page.locator('.playing-card').first().click();
    await shot('trainer-question');
    await page.locator('.btn', { hasText: /Hold|Discard/ }).click();
    await page.waitForSelector('.verdict');
    assert.match(await page.locator('.verdict').innerText(), /CORRECT|INCORRECT/);
    await shot('trainer-result');
    await page.reload();
    await page.waitForSelector('.scores');
    assert.equal(await page.locator('.scores strong').first().innerText(), '1');
    step('trainer grades a hand and the score survives a reload');

    await page.goto(URL + '#/game/ultimate-x-bonus-streak');
    await page.getByRole('button', { name: /10-play · Double Double Bonus 8\/5/ }).click();
    const fields = page.locator('.state-input input');
    await fields.nth(0).fill('20');
    await fields.nth(1).fill('34');
    assert.match(await page.locator('.verdict-play').first().innerText(), /QUALIFIES/);
    assert.match(await page.locator('.card', { hasText: '3 · Exit' }).innerText(), /STOP AFTER 2 DEALS/);
    await shot('bonus-streak-play');
    await page.getByRole('button', { name: 'Other / not listed' }).click();
    assert.match(await page.locator('.verdict').first().innerText(), /NO RULE FOR THIS CONFIGURATION/);
    await page.goto(URL + '#/game/ultimate-x');
    await page.getByRole('button', { name: '10-play · any game' }).click();
    await page.locator('.state-input input').fill('10');
    assert.match(await page.locator('.verdict').first().innerText(), /DOES NOT QUALIFY/);
    await page.locator('.state-input input').fill('30');
    assert.match(await page.locator('.verdict-play').first().innerText(), /QUALIFIES/);
    assert.match(await page.locator('.card', { hasText: '3 · Exit' }).innerText(), /STOP AFTER 1 DEAL[\s\S]*five coins per line[\s\S]*then leave/);
    await shot('ultimate-x-play');
    await page.getByRole('button', { name: 'Other / not listed' }).click();
    assert.match(await page.locator('.verdict').first().innerText(), /NO RULE/);
    await shot('ultimate-x');
    step('persistent state: Bonus Streak and Ultimate X qualify with exit, NO RULE when unlisted');

    // Slot Session Planner: plan screen
    await page.goto(URL);
    assert.match(await page.locator('main').innerText(), /Bet sizing changes how long a bankroll lasts, not the house edge\./);
    await page.getByRole('link', { name: /Plan a session/ }).click();
    await page.waitForSelector('.plan-grid');
    assert.equal(await page.locator('.plan-cell').count(), 20);
    const picked = page.locator('.plan-cell.on');
    assert.match(await picked.innerText(), /\$1\.00[\s\S]*200 bets[\s\S]*≈ 88%/); // $200, 87% target: largest bet that meets it
    assert.match(await page.locator('.plan-cell', { hasText: '$2.00' }).first().innerText(), /same bet/i);
    await shot('plan-last');
    await page.getByRole('group', { name: 'Bankroll presets' }).getByRole('button', { name: '$500' }).click();
    assert.match(await page.locator('.plan-cell.on').innerText(), /\$2\.00[\s\S]*250 bets/);
    await page.getByRole('button', { name: /Bonus shots/ }).click();
    assert.equal(await page.locator('.plan-cell.on').count(), 0);
    await page.getByRole('group', { name: 'Bankroll presets' }).getByRole('button', { name: '$200' }).click();
    await page.getByRole('button', { name: '1¢, 100 credits, $1.00 a spin' }).click();
    assert.match(await page.locator('.plan-cell.on').innerText(), /\$45 shot[\s\S]*× 4/);
    await shot('plan-shots');
    await page.getByLabel('Pocket percentage').fill('25');
    await page.reload();
    await page.waitForSelector('.plan-grid');
    assert.match(await page.locator('.plan-cell.on').innerText(), /\$45 shot/); // the draft survives a reload
    await page.getByRole('button', { name: 'Start session' }).click();
    await page.waitForSelector('text=Locked bet');
    assert.match(await page.locator('.verdict').innerText(), /\$1\.00 a spin[\s\S]*Bonus shots: \$45\.00 a shot, 4 shots[\s\S]*Pocket 25%/);
    await page.goto(URL);
    assert.match(await page.locator('.tile', { hasText: 'Session in progress' }).innerText(), /\$1\.00 a spin/);
    step('planner: plan screen, grids, same-bet tags, draft persistence and start session');

    await page.goto(URL + '#/game/ten-play');
    await shot('ten-play-links');
    await page.getByRole('button', { name: /Bonus Poker/ }).click();
    await page.waitForSelector('.advice');
    const calc = page.locator('.card', { hasText: 'Bet calculator' });
    assert.match(await calc.innerText(), /\$12\.50 per deal/); // 25¢ × 5 credits × 10 hands, preset from Ten Play
    await shot('ten-play');
    step('Ten Play sends the player to the base game calculator');

    await page.goto(URL);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 }).catch(() => page.reload());
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector('.tile');
    await page.locator('.tile', { hasText: 'Deuces Wild' }).click();
    await page.getByRole('link', { name: /^Train/ }).click();
    await page.waitForSelector('.playing-card:not(.blank)');
    await page.goto(URL + '#/game/ultimate-x-bonus-streak');
    await page.waitForSelector('.option');
    step('works offline after first load (home, detail, trainer, state check)');

    assert.deepEqual(errors, []);
    step('no page errors');
  } catch (e) {
    failed = true;
    console.error('FAILED', e);
  } finally {
    await browser.close();
    try { process.kill(-server.pid); } catch {}
  }
  process.exit(failed ? 1 : 0);
})();
