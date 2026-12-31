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
    assert.equal(await page.locator('.tile').count(), 23);
    await shot('home');
    assert.match(await page.locator('.version-line').innerText(), /^Version built .+ · [0-9a-f]{7}$/);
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
    assert.match(await page.locator('.locked-bet').innerText(), /\$1\.00 a spin[\s\S]*Bonus shots, \$45\.00 a shot · pocket 25% of any bonus win · no reloads/);
    await page.goto(URL);
    assert.match(await page.locator('.tile', { hasText: 'Session in progress' }).innerText(), /\$1\.00 a spin/);
    step('planner: plan screen, grids, same-bet tags, draft persistence and start session');

    // Slot Session Planner: at the machine
    await page.locator('.tile', { hasText: 'Session in progress' }).click();
    await page.waitForSelector('text=Before the first spin');
    const begin = page.getByRole('button', { name: 'Confirm and begin' });
    assert.equal(await begin.isDisabled(), true);
    const available = page.getByRole('group', { name: 'Bonus and jackpots available at this bet level' });
    await available.getByRole('button', { name: 'No' }).click();
    assert.match(await page.locator('.notice').innerText(), /Re-plan the bet above, or pick another machine/);
    assert.equal(await begin.isDisabled(), true);
    await available.getByRole('button', { name: 'Yes' }).click();
    await page.getByLabel('Machine number').fill('40112');
    await page.getByLabel('Casino').fill('Test Casino');
    await begin.click();
    await page.waitForSelector('.live-status');
    assert.match(await page.locator('.live-status').innerText(), /CONTINUE[\s\S]*Shot 1 of 4 has 45 bets left/);
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Add 10 spins' }).click();
    assert.match(await page.locator('.spin-count').innerText(), /30\s*spins/);
    assert.match(await page.locator('.readout').innerText(), /33[\s\S]*bets left in shot[\s\S]*≈ \$188\.00/i);
    assert.match(await page.locator('.shot-line').innerText(), /Shot 1 of 4 · ≈ \$33\.00 left in this shot/);
    await shot('machine');
    await page.reload();
    await page.waitForSelector('.spin-count');
    assert.match(await page.locator('.spin-count').innerText(), /30\s*spins/); // the running session survives a reload

    await page.getByRole('button', { name: 'Bonus hit' }).click();
    assert.match(await page.locator('main').innerText(), /≈ 30 spins since the start/);
    await page.getByRole('button', { name: '45× · $45.00' }).click();
    assert.match(await page.locator('main').innerText(), /\$11\.25 of this will be pocketed \(25%\)/);
    await shot('machine-bonus');
    await page.getByRole('button', { name: /Record bonus of \$45\.00/ }).click();
    const card = page.locator('.card', { hasText: 'After the bonus' });
    assert.match(await card.innerText(), /CASH OUT[\s\S]*The session is ahead[\s\S]*\$11\.25 pocketed so far/);
    await shot('machine-decision');

    await page.getByRole('button', { name: 'Update balance' }).click();
    await page.getByLabel('Credit meter in dollars').fill('240');
    await page.getByRole('button', { name: 'Save balance' }).click();
    assert.match(await page.locator('.readout').innerText(), /≈ \$228\.75/); // $240.00 on the meter less $11.25 pocketed

    await page.getByRole('button', { name: 'Re-plan the bet' }).click();
    assert.equal(await page.getByRole('button', { name: '1¢, 200 credits, $2.00 a spin' }).isDisabled(), false); // ahead: a raise is allowed
    assert.equal(await page.getByRole('button', { name: '1¢, 100 credits, $1.00 a spin' }).isDisabled(), true);  // the current bet
    await page.getByRole('button', { name: 'Keep the current bet' }).click();

    await page.getByRole('button', { name: 'End session' }).click();
    await page.getByLabel('Cash-out amount in dollars').fill('240');
    await page.getByLabel('Notes').fill('end-to-end check');
    await page.getByRole('button', { name: 'Save session' }).click();
    await page.waitForSelector('text=Export all data');
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('crb.v1.planner.sessions')));
    assert.equal(saved.length, 1);
    assert.deepEqual(
      [saved[0].machineNumber, saved[0].casino, saved[0].totalBet, saved[0].cashIn, saved[0].cashOut, saved[0].net, saved[0].estimatedSpins, saved[0].goal],
      ['40112', 'Test Casino', 100, 20000, 24000, 4000, 30, 'shots']);
    assert.deepEqual(saved[0].bonuses, [{ spinsSincePrevious: 30, win: 4500, bet: 100 }]);
    assert.equal(await page.evaluate(() => localStorage.getItem('crb.v1.planner.active')), 'null');
    step('planner: checklist, spin estimate, bonus, decision card, balance, re-plan and end session');

    // Slot Session Planner: log and learn
    const byGame = page.locator('.card', { hasText: 'By game' });
    assert.match(await byGame.innerText(), /≈ 30[\s\S]*Bonuses \(k\)\s*1[\s\S]*every ≈ 30 spins \(k = 1, ±100%\)[\s\S]*mean 45\.0×, median 45\.0×/i);
    assert.match(await byGame.innerText(), /once 10 bonuses are logged \(1 so far\)/);
    const sessionsCard = page.locator('.card', { hasText: 'Sessions (1)' });
    assert.match(await sessionsCard.innerText(), /\+\$40\.00[\s\S]*in \$200\.00, out \$240\.00[\s\S]*Bonus shots · 1¢ × 100 credits[\s\S]*Test Casino · machine 40112[\s\S]*Notes: end-to-end check/);
    await shot('log');

    const fs = require('fs');
    const [jsonFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export all data (JSON)' }).click()]);
    const bundle = JSON.parse(fs.readFileSync(await jsonFile.path(), 'utf8'));
    assert.equal(bundle.format, 'casino-rule-book.planner');
    assert.equal(bundle.sessions.length, 1);
    assert.equal(bundle.profiles.length, 5);
    assert.ok(Array.isArray(bundle.observations) && bundle.settings.lossRate === 0.4);
    const [csvFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export sessions (CSV)' }).click()]);
    const csv = fs.readFileSync(await csvFile.path(), 'utf8');
    assert.match(csv, /^started,ended,casino,machine,game,goal,/);
    assert.match(csv, /Test Casino,40112,"Example: penny to dime, 100 credits",Bonus shots,0\.01,100,1,1\.00,200\.00,240\.00,40\.00,30,1,30@45\.00,0,,end-to-end check/);

    // Import: a file with ten more bonuses on the same game unlocks the observed values.
    const extra = { ...bundle.sessions[0], id: 'imported-1', startedAt: '2026-11-01T18:00:00.000Z', estimatedSpins: 1620, cashOut: 15000, net: -5000,
      bonuses: Array.from({ length: 10 }, () => ({ spinsSincePrevious: 150, win: 4000, bet: 100 })) };
    const importPath = require('path').join(require('os').tmpdir(), 'rule-book-import-check.json');
    fs.writeFileSync(importPath, JSON.stringify({ ...bundle, sessions: [extra], profiles: [], observations: [] }));
    await page.getByLabel('Import file').setInputFiles(importPath);
    assert.match(await page.locator('[role=status]').innerText(), /Imported 1 session, 0 profiles and 0 diary entries/);
    assert.match(await page.locator('.card', { hasText: 'Sessions (2)' }).innerText(), /Sessions \(2\)/i);
    assert.match(await byGame.innerText(), /every ≈ 150 spins \(k = 11, ±30%\)[\s\S]*switch them on from the Plan screen/);
    fs.writeFileSync(importPath, '{"format":"something-else"}');
    await page.getByLabel('Import file').setInputFiles(importPath);
    await page.waitForSelector('text=Nothing was imported');
    assert.match(await page.locator('[role=status]').innerText(), /Nothing was imported\. That file is not a Rule Book planner export/);

    await page.reload();
    await page.waitForSelector('text=Export all data');
    assert.match(await page.locator('.card', { hasText: 'Sessions (2)' }).innerText(), /Sessions \(2\)/i); // the log survives a reload
    await page.goto(URL + '#/planner');
    await page.waitForSelector('.plan-grid');
    assert.match(await page.locator('.observed').innerText(), /Observed in your log: bonus every ≈ 150 spins \(k = 11, ±30%\), average pay 40\.5× the bet/);
    await page.getByRole('button', { name: /Last until a bonus/ }).click();
    const before = await page.getByRole('button', { name: '1¢, 100 credits, $1.00 a spin' }).innerText();
    assert.match(before, /200 bets[\s\S]*≈ 88%/);   // default: a bonus about every 200 spins
    await page.getByRole('button', { name: 'Use observed' }).click();
    const after = await page.getByRole('button', { name: '1¢, 100 credits, $1.00 a spin' }).innerText();
    assert.match(after, /200 bets[\s\S]*≈ 94%/);    // observed: about every 150 spins
    assert.match(await page.locator('.card', { hasText: '3 · Game' }).innerText(), /Using your observed values\. Assumes a bonus about every 150 spins[\s\S]*40\.5× the bet/);
    await shot('plan-observed');
    await page.getByRole('button', { name: 'Use defaults' }).click();
    step('planner: log, per-game stats, JSON and CSV export, import, observed values');

    // Slot Session Planner: games and settings, help
    await page.getByRole('link', { name: 'Games and settings' }).click();
    await page.waitForSelector('text=Game profiles');
    await page.getByRole('group', { name: 'Denominations offered' }).getByRole('button', { name: '25¢' }).click();
    await page.getByRole('button', { name: 'Edit Example: penny to dime, 100 credits' }).click();
    await page.getByLabel('Profile name').fill('');
    assert.equal(await page.getByRole('button', { name: 'Save profile' }).isDisabled(), true);
    assert.match(await page.locator('.notice').innerText(), /Give the profile a name/);
    await page.getByLabel('Profile name').fill('My Buffalo');
    await page.getByRole('group', { name: 'Allowed denominations' }).getByRole('button', { name: '25¢' }).click();
    await shot('profile-editor');
    await page.getByRole('button', { name: 'Save profile' }).click();
    assert.match(await page.locator('.card', { hasText: 'Game profiles' }).innerText(), /My Buffalo[\s\S]*1¢, 2¢, 5¢, 10¢, 25¢/);
    await page.getByLabel('Base-game loss rate').fill('0.5');
    await page.goto(URL + '#/planner');
    await page.waitForSelector('.plan-grid');
    assert.equal(await page.locator('.plan-cell').count(), 25); // five denominations now
    assert.match(await page.getByRole('button', { name: '1¢, 100 credits, $1.00 a spin' }).innerText(), /≈ 82%/); // loss rate 0.50
    assert.match(await page.locator('.card', { hasText: '3 · Game' }).innerText(), /loss rate of 0\.50/);
    await page.reload();
    await page.waitForSelector('.plan-grid');
    assert.equal(await page.locator('.plan-cell').count(), 25); // profiles and settings survive a reload
    await page.goto(URL + '#/planner-settings');
    await page.getByRole('button', { name: 'Reset to 0.40' }).click();
    await page.goto(URL + '#/planner');
    await page.waitForSelector('.plan-grid');
    assert.match(await page.getByRole('button', { name: '1¢, 100 credits, $1.00 a spin' }).innerText(), /≈ 88%/);
    await page.getByRole('link', { name: 'check the help screen' }).click();
    await page.waitForSelector('.formula');
    const help = await page.locator('main').innerText();
    assert.match(help, /P = 1 − exp\(−c × B ÷ \(d × n\)\)/);
    assert.match(help, /The app has no source for it and no way to\s+check it/);
    assert.match(help, /0\.93 for low, 0\.85 for medium, 0\.8 for high/);
    assert.match(help, /Displays that look nearly ready[\s\S]*the stop rule must not depend on the screen[\s\S]*This is reasoning, not a figure for any particular game/i);
    step('planner: profile editor, denominations, loss rate, help');

    // Craps: bets for the table's rules, then the strategy comparison.
    await page.goto(URL);
    await page.locator('.tile', { hasText: 'Bets and odds' }).click();
    await page.waitForSelector('.bet-row');
    const betRow = (name) => page.locator('.bet-row', { hasText: name }).first().innerText();
    assert.match(await betRow('Pass line'), /1\.41%\s*LOW COST/);
    assert.match(await betRow('Any seven'), /16\.67%\s*AVOID/);
    assert.match(await betRow('Field'), /5\.56%\s*COSTLY/);
    assert.match(await page.locator('.notice').first().innerText(), /0\.37% on the pass line\s+and 0\.27% on don't pass/);
    await page.getByRole('group', { name: 'Field pays on 12' }).getByRole('button', { name: 'Triple' }).click();
    assert.match(await betRow('Field'), /2\.78%\s*FAIR/);
    await page.getByRole('group', { name: 'Field pays on 12' }).getByRole('button', { name: 'Double' }).click();
    await shot('craps-bets');
    step('craps: bets, house edges and grades follow the table rules');

    await page.getByRole('link', { name: 'Strategy and bankroll' }).click();
    await page.waitForSelector('.strategy');
    assert.equal(await page.locator('.strategy').count(), 6);
    assert.match(await page.locator('.advice').innerText(), /LEAST LIKELY TO RUN OUT|Least likely to run out/);
    const strategyText = (id) => page.locator(`.strategy[data-strategy="${id}"]`).innerText();
    // $10 pass line, 100 rolls an hour: 100 x $10 x 7/495 / (557/165) = $4.19 an hour, with or without odds.
    // A little more in practice, because the last bet of a session is finished after time is up.
    assert.match(await strategyText('pass'), /≈ \$4\.(1|2)\d/);
    assert.match(await strategyText('pass-odds'), /≈ \$4\.(1|2)\d/);
    await shot('craps-plan');
    await page.getByLabel('Bankroll').fill('60');
    await page.waitForFunction(() => /thin for this/.test(document.querySelector('.strategy[data-strategy="pass-come-2"]')?.textContent ?? ''));
    await shot('craps-plan-thin');
    await page.getByLabel('Bankroll').fill('300');
    await page.waitForFunction(() => !/thin for this/.test(document.querySelector('.strategy[data-strategy="pass"]')?.textContent ?? 'thin for this'));
    // Taking less odds: same cost, far less chance of running out.
    const bustOf = async (id) => Number((await strategyText(id)).match(/(\d+)%\s*RUN OUT EARLY/i)[1]);
    await page.waitForFunction(() => /41%/.test(document.querySelector('.strategy[data-strategy="pass-odds"]')?.textContent ?? ''));
    const fullBust = await bustOf('pass-odds');
    await page.getByRole('group', { name: 'Odds you take' }).getByRole('button', { name: '1×' }).click();
    await page.waitForFunction(() => {
      const text = document.querySelector('.strategy[data-strategy="pass-odds"]')?.textContent ?? '';
      return /Odds taken: 1×/.test(text) && !/41%/.test(text);
    });
    assert.ok(await bustOf('pass-odds') < fullBust / 2);
    assert.match(await strategyText('pass-odds'), /≈ \$4\.(1|2)\d/);
    assert.match(await page.locator('.advice').innerText(), /1× odds/);
    await shot('craps-plan-less-odds');
    await page.goto(URL + '#/craps-table');
    await page.waitForSelector('.puck');
    assert.match(await page.locator('main').innerText(), /taking 1× odds/);
    await page.goto(URL + '#/craps-plan');
    await page.getByRole('group', { name: 'Odds you take' }).getByRole('button', { name: /^Full/ }).click();
    await page.reload();
    await page.waitForSelector('.strategy');
    assert.equal(await page.getByLabel('Bankroll').inputValue(), '300.00');
    step('craps: strategies compared on cost, swing and the chance of running out');

    // Craps drills: answer one right and one wrong; the score and weak spot survive a reload.
    await page.goto(URL);
    await page.locator('.tile', { hasText: 'Practice drills' }).click();
    await page.getByRole('group', { name: 'Drill' }).getByRole('button', { name: 'Cheapest bet' }).click();
    const drillAnswer = async (right) => {
      await page.waitForSelector('.drill-options .option:not([disabled])');
      const explainNeeded = await page.locator('.drill-options .option').allInnerTexts();
      // Work out the right answer from the bets screen's own figures is not possible here, so try the first option and read the marking.
      await page.locator('.drill-options .option').first().click();
      await page.waitForSelector('.grade-box');
      const wasRight = /✓/.test(await page.locator('.drill-options .option').first().innerText());
      assert.equal(explainNeeded.length, 3);
      assert.match(await page.locator('.drill-explain').innerText(), /House edge: .+%, .+%, .+%/);
      return wasRight === right;
    };
    let sawRight = false, sawWrong = false;
    for (let i = 0; i < 40 && !(sawRight && sawWrong); i++) {
      if (await drillAnswer(true)) sawRight = true; else sawWrong = true;
      if (!(sawRight && sawWrong)) await page.getByRole('button', { name: 'Next question' }).click();
    }
    assert.ok(sawRight && sawWrong);
    await shot('craps-drill');
    const answered = await page.locator('.scores div', { hasText: 'Answered' }).locator('strong').innerText();
    await page.getByRole('group', { name: 'Drill' }).getByRole('button', { name: 'Payouts' }).click();
    assert.match(await page.locator('.drill-prompt').innerText(), /What (does it pay|do the odds pay|are you paid|are you ahead on the roll)\?/);
    assert.equal(await page.locator('.drill-options .option').count(), 4);
    await shot('craps-drill-payout');
    // A whole roll: several bets, one roll, the net result and the bets it left alone.
    await page.getByRole('group', { name: 'Drill' }).getByRole('button', { name: 'A whole roll' }).click();
    assert.match(await page.locator('.drill-prompt').innerText(), /^The point is \d+\. You have \$.+ on the pass line.* and \$.+\. The dice show \d and \d, a total of \d+\. What is the roll's result\?$/);
    assert.equal(await page.locator('.drill-options .option').count(), 4);
    await page.locator('.drill-options .option').first().click();
    const rollExplain = await page.locator('.drill-explain').innerText();
    assert.match(rollExplain, /(wins|loses) \$[\s\S]*Result: (\+|−)?\$[\d,.]+\.$/);
    assert.ok(rollExplain.endsWith(`Result: ${(await page.locator('.drill-options .option.right').innerText()).replace(' ✓', '')}.`));
    await shot('craps-drill-roll');
    await page.getByRole('group', { name: 'Drill' }).getByRole('button', { name: 'Odds amounts' }).click();
    assert.match(await page.locator('.drill-prompt').innerText(), /most you can take in odds|How much do you lay/);
    await page.reload();
    await page.waitForSelector('.drill-prompt');
    assert.equal(await page.locator('.scores div', { hasText: 'Answered' }).locator('strong').innerText(), String(Number(answered) + 1));
    assert.match(await page.locator('.missed').innerText(), /Comparing .+\n?.*missed/);
    step('craps: drills mark answers, explain them and keep the score');

    // Craps table: follow the plan, then go off it, and see each roll checked.
    await page.goto(URL);
    await page.locator('a.tile[href="#/craps-table"]').click();
    await page.waitForSelector('.puck');
    assert.match(await page.locator('.puck').innerText(), /OFF/i);
    await page.getByRole('button', { name: 'What does the plan say?' }).click();
    assert.match(await page.locator('.verdict-neutral').innerText(), /Pass line, \$10/);
    await page.getByRole('button', { name: 'Pass line $10' }).click();
    assert.match(await page.locator('.verdict-neutral').innerText(), /Nothing more\. Roll\./);
    assert.match(await page.locator('.scores').innerText(), /\$290[\s\S]*\$10/);
    await page.getByRole('button', { name: 'Roll the dice' }).click();
    assert.match(await page.locator('.roll-result .verdict').innerText(), /On plan[\s\S]*your bets for that roll: \$0\.14\. The plan's: \$0\.14/);
    // Play on plan until a point is set, then take the odds and add a field bet the plan does not include.
    for (let i = 0; i < 60 && /OFF/i.test(await page.locator('.puck').innerText()); i++) {
      const pass = page.getByRole('button', { name: 'Pass line $10' });
      if (await pass.count()) await pass.click();
      await page.getByRole('button', { name: 'Roll the dice' }).click();
    }
    assert.match(await page.locator('.puck').innerText(), /ON · point is (4|5|6|8|9|10)/i);
    await page.getByRole('button', { name: /^Full odds \$(30|40|50) · pass line$/ }).click();
    // The layout: a tap bets and explains the area; a bet can be taken down again.
    const rackNow = () => page.locator('.scores div', { hasText: 'In the rack' }).locator('strong').innerText();
    const rackBefore = await rackNow();
    await page.getByRole('button', { name: 'Place 5 $10' }).click();
    const panel = page.getByRole('region', { name: 'Selected area' });
    assert.match(await panel.innerText(), /Place 5[\s\S]*rolls before a 7[\s\S]*Pays 7 to 5 · house edge 4\.00% · COSTLY[\s\S]*Place 5 \$10/);
    assert.notEqual(await rackNow(), rackBefore);
    await panel.getByRole('button', { name: 'Take down' }).click();
    assert.equal(await rackNow(), rackBefore);
    await page.getByRole('button', { name: /^Pass line: Pass line \$10 with \$(30|40|50) odds$/ }).click();
    assert.match(await panel.innerText(), /house edge 1\.41% · LOW COST[\s\S]*Remove odds[\s\S]*Stays until it wins or loses/);
    assert.equal(await page.getByRole('button', { name: 'Pass line $10', exact: true }).count(), 0);
    // The fuller layout: buy, big, hardways and the centre bets each explain themselves.
    await page.getByRole('button', { name: 'Big 6 $10', exact: true }).click();
    assert.match(await panel.innerText(), /Big 6[\s\S]*same bet as placing the 6[\s\S]*Pays 1 to 1 · house edge 9\.09% · AVOID/);
    await panel.getByRole('button', { name: 'Take down' }).click();
    await page.getByRole('button', { name: 'Buy 4 $10', exact: true }).click();
    assert.match(await panel.innerText(), /Buy 4[\s\S]*5% commission[\s\S]*house edge 4\.76% · COSTLY/);
    await panel.getByRole('button', { name: 'Take down' }).click();
    await page.getByRole('button', { name: 'Horn $12', exact: true }).click();
    assert.match(await panel.innerText(), /Horn[\s\S]*split four ways between 2, 3, 11 and 12[\s\S]*house edge 12\.50% · AVOID/);
    await panel.getByRole('button', { name: 'Take down' }).click();
    assert.equal(await rackNow(), rackBefore);
    assert.equal(await page.locator('.felt-layout [role=button]').count(), 26);
    await page.getByRole('button', { name: 'Field $10' }).click();
    await shot('craps-table');
    await page.getByRole('button', { name: 'Roll the dice' }).click();
    assert.match(await page.locator('.roll-result .verdict').innerText(), /Off plan[\s\S]*Extra: Field, \$10: costs \$0\.56 on average/);
    await shot('craps-table-graded');
    // Skipping the plan's bet is marked as a miss.
    for (let i = 0; i < 80 && !/OFF/i.test(await page.locator('.puck').innerText()); i++) await page.getByRole('button', { name: 'Roll the dice' }).click();
    await page.getByRole('button', { name: 'Roll the dice' }).click();
    assert.match(await page.locator('.roll-result .verdict').innerText(), /Off plan[\s\S]*Missed: Pass line, \$10/);
    assert.match(await page.locator('.card', { hasText: 'How you are doing' }).innerText(), /All sessions: \d+ rolls, \d+% on plan/);
    await page.reload();
    await page.waitForSelector('.puck');
    assert.doesNotMatch(await page.locator('.card', { hasText: 'How you are doing' }).innerText(), /All sessions: 0 rolls/);
    await page.getByRole('link', { name: 'How this section works ›' }).click();
    await page.waitForSelector('text=What is left out, and why');
    const crapsHelp = await page.locator('main').innerText();
    assert.match(crapsHelp, /Pass line: 7\/495 of the bet, 1\.41%/);
    assert.match(crapsHelp, /Betting systems\.[\s\S]*Dice control\.[\s\S]*Hedges\./);
    assert.match(crapsHelp, /The app assumes fair dice/);
    await shot('craps-help');
    step('craps: practice table checks each roll against the plan and prices the extras; help');

    // Craps betting systems: seven systems on one bet, per decision, with the odds reference beside them.
    await page.evaluate(() => { localStorage.removeItem('crb.v1.craps.systems'); localStorage.removeItem('crb.v1.craps.settings'); });
    await page.goto(URL + '#/');
    await page.locator('a.tile[href="#/craps-systems"]').click();
    await page.waitForSelector('[data-system=odds]');
    const cSystem = (id) => page.locator(`[data-system=${id}]`).innerText();
    const cFigure = (id, label) => page.locator(`[data-system=${id}] .craps-figures div`, { hasText: label }).locator('strong').innerText();
    const num = (text) => Number(text.replace('−', '-').replace(/[^0-9.-]/g, ''));
    const cMain = () => page.locator('main').innerText();
    assert.match(await cMain(), /House edge 1\.41%\. A settled bet loses 50\.7% of the time and takes 3\.4 rolls on average\. Base bet \$10\.00/);
    assert.match(await cMain(), /200 rolls is about 59 decisions of this bet/);
    assert.equal(await page.locator('[data-system]').count(), 8);
    // Flat pass line: 59 decisions at $10 is $590 bet, costing $8.
    assert.match(await cSystem('flat'), /\$8\s*AVERAGE COST[\s\S]*Money bet: \$590 on average/i);
    assert.ok(num(await cFigure('martingale', 'Average cost')) > 1.5 * num(await cFigure('flat', 'Average cost')));
    assert.ok(num(await cFigure('martingale', '1 in 10 worse than')) < num(await cFigure('flat', '1 in 10 worse than')));
    assert.match(await cSystem('martingale'), /times what flat betting does/);
    await page.locator('[data-system=martingale] summary').click();
    assert.match(await page.locator('[data-system=martingale] table').innerText(), /5\s+\$320\s+\$630\s+1\.7%[\s\S]*\$640 · over the maximum/);
    // The reference: a flat pass line with odds costs about what the flat bet costs, with far wider swings.
    assert.match(await cSystem('odds'), /\$10\.00 on the pass line every time, taking full \(3-4-5×\) odds once a point is set/);
    assert.ok(num(await cFigure('odds', 'Average cost')) < num(await cFigure('martingale', 'Average cost')));
    await shot('craps-systems');
    // The 6 is bet in $6 steps and the system raises by less than doubling.
    await page.getByLabel('Bet', { exact: true }).selectOption('place6');
    assert.match(await cMain(), /House edge 1\.52%[\s\S]*Base bet \$12\.00[\s\S]*the 6 and 8 are bet in \$6 steps/);
    assert.match(await page.locator('[data-system=martingale] table').innerText(), /0\s+\$12\s[\s\S]*1\s+\$24\s[\s\S]*2\s+\$48\s[\s\S]*3\s+\$84\s/);
    assert.match(await cSystem('target'), /Target: \$60\./);
    // A regression is offered on the place bets: large to start, the base bet after the first hit. It costs more than flat betting.
    assert.equal(await page.locator('[data-system]').count(), 9);
    assert.match(await cSystem('regression'), /Start each run with a larger bet[\s\S]*Here: \$24, then \$12 after the first hit, until a seven takes it down\./);
    assert.ok(num(await cFigure('regression', 'Average cost')) > num(await cFigure('flat', 'Average cost')));
    assert.match(await cSystem('regression'), /times what flat betting does/);
    assert.equal(await page.locator('[data-system=regression] summary').count(), 0);
    await page.getByRole('group', { name: 'Regression starts at' }).getByRole('button', { name: '$60', exact: true }).click();
    assert.match(await cSystem('regression'), /Here: \$60, then \$12 after the first hit/);
    await shot('craps-systems-regression');
    await page.getByRole('group', { name: 'Regression starts at' }).getByRole('button', { name: '$24', exact: true }).click();
    await page.getByLabel('Bet', { exact: true }).selectOption('pass');
    assert.equal(await page.locator('[data-system]').count(), 8);
    assert.equal(await page.getByRole('group', { name: 'Regression starts at' }).count(), 0);
    await page.getByLabel('Bet', { exact: true }).selectOption('place6');
    // A win goal is counted on every card, the reference included; the choices survive a reload.
    await page.getByLabel('Systems win goal').fill('100');
    assert.match(await cSystem('paroli'), /Reached the win goal: ≈ \d+% of sessions/);
    assert.match(await cSystem('odds'), /Reached the win goal: ≈ \d+% of sessions/);
    await page.reload();
    await page.waitForSelector('[data-system=odds]');
    assert.equal(await page.getByLabel('Bet', { exact: true }).inputValue(), 'place6');
    assert.match(await cSystem('flat'), /Reached the win goal/);
    await page.goto(URL + '#/craps-help');
    assert.match(await cMain(), /Odds are the craps player's alternative\./);
    step('craps: betting systems compared per decision, with the losing run and the odds reference');

    // The craps practice table following a betting system. The dice are random, so the checks hold for any roll.
    await page.evaluate(() => {
      localStorage.setItem('crb.v1.craps.systems', JSON.stringify({ betId: 'pass', maxBetCents: 50000, targetUnits: 5, lossLimit: 0, winGoal: 0 }));
      localStorage.removeItem('crb.v1.craps.tablePlan');
    });
    await page.goto(URL + '#/');
    await page.locator('a.tile[href="#/craps-table"]').click();
    await page.waitForSelector('.puck');
    await page.getByRole('group', { name: 'Plan type' }).getByRole('button', { name: 'A betting system' }).click();
    assert.equal(await page.getByLabel('System to follow').locator('option').count(), 7); // no regression on a line bet
    await page.getByLabel('System to follow').selectOption('martingale');
    const sysBet = page.getByRole('status', { name: "The system's bet" });
    const onFelt = () => page.locator('.scores div', { hasText: 'On the table' }).locator('strong').innerText();
    assert.match(await cMain(), /Here: \$10\.00 base on the pass line, \$500\.00 table maximum/);
    assert.match(await sysBet.innerText(), /The system's bet for this turn: \$10\.00 on the pass line, placed for you\./);
    assert.equal(await onFelt(), '$10');
    // Rolling the system's bet as placed is always on plan, and the next bet is one the Martingale can call for.
    const allowed = new Set([10, 20, 40, 80, 160, 320]);
    let sawWait = false, sawRaise = false;
    for (let i = 0; i < 40; i++) {
      // A long losing run can empty the practice bankroll, which ends the session: nothing more to check then.
      if (!(await page.getByRole('button', { name: 'Roll the dice' }).count())) break;
      await page.getByRole('button', { name: 'Roll the dice' }).click();
      assert.match(await page.locator('.roll-result .verdict').innerText(), /On plan/);
      const text = await sysBet.innerText();
      const m = /this turn: \$(\d+)\.00 on the pass line/.exec(text);
      if (m) { assert.ok(allowed.has(Number(m[1])), text); if (Number(m[1]) > 10) sawRaise = true; }
      else { assert.match(text, /stays there until it wins or loses|no bet it can make/); sawWait = true; }
      if (/no bet it can make/.test(text)) break;
    }
    assert.ok(sawWait, 'the system should wait while a point is on');
    assert.ok(sawRaise, 'a loss should raise the next bet');
    await shot('craps-table-system');
    // Any other bet is off plan. Start clean so the field can be afforded.
    await page.getByRole('button', { name: 'New session' }).click();
    assert.match(await sysBet.innerText(), /this turn: \$10\.00 on the pass line/);
    await page.getByRole('button', { name: 'Field $10', exact: true }).click();
    await page.getByRole('button', { name: 'Roll the dice' }).click();
    assert.match(await page.locator('.roll-result .verdict').innerText(), /Off plan[\s\S]*Extra: Field, \$10/);
    // The choice survives a reload; a place bet waits for a point, then goes up at the $6 step.
    await page.evaluate(() => localStorage.setItem('crb.v1.craps.systems', JSON.stringify({ betId: 'place6', maxBetCents: 50000, targetUnits: 5, lossLimit: 0, winGoal: 0 })));
    await page.reload();
    await page.waitForSelector('.puck');
    assert.equal(await page.getByLabel('System to follow').inputValue(), 'martingale');
    assert.match(await cMain(), /Here: \$12\.00 base on the 6, \$500\.00 table maximum/);
    assert.match(await sysBet.innerText(), /The system's next bet goes on the 6 once a point is set\./);
    assert.equal(await onFelt(), '$0');
    let placeUp = false, placeChanged = false;
    const placeSizes = new Set([12, 24, 48, 84, 156, 288]);
    for (let i = 0; i < 80 && !(placeUp && placeChanged); i++) {
      // A long losing run can empty the practice bankroll, which ends the session: nothing more to check then.
      if (!(await page.getByRole('button', { name: 'Roll the dice' }).count())) break;
      await page.getByRole('button', { name: 'Roll the dice' }).click();
      assert.match(await page.locator('.roll-result .verdict').innerText(), /On plan/);
      const text = await sysBet.innerText();
      const m = /this turn: \$(\d+)\.00 on the 6, placed for you/.exec(text);
      if (m) { assert.ok(placeSizes.has(Number(m[1])), text); placeUp = true; }
      const c = /changed its bet on the 6 from \$(\d+)\.00 to \$(\d+)\.00 for you/.exec(text);
      if (c) { assert.ok(Number(c[1]) > 12 && Number(c[2]) === 12, text); placeChanged = true; }
      if (/no bet it can make/.test(text)) break;
    }
    assert.ok(placeUp, 'the place bet should go up once a point is set');
    await shot('craps-table-place-system');
    // A regression on the 6: $24 once a point is set, cut to $12 after the first hit, back to $24 after a seven.
    assert.equal(await page.getByLabel('System to follow').locator('option').count(), 8);
    await page.getByLabel('System to follow').selectOption('regression');
    assert.match(await cMain(), /Start each run with a larger bet[\s\S]*Here: \$12\.00 base on the 6, \$500\.00 table maximum, starting each run at \$24\.00\./);
    let opened = 0, dropped = 0;
    for (let i = 0; i < 150 && !(opened >= 2 && dropped >= 1); i++) {
      // A long losing run can empty the practice bankroll, which ends the session: nothing more to check then.
      if (!(await page.getByRole('button', { name: 'Roll the dice' }).count())) break;
      await page.getByRole('button', { name: 'Roll the dice' }).click();
      assert.match(await page.locator('.roll-result .verdict').innerText(), /On plan/);
      const text = await sysBet.innerText();
      const m = /this turn: \$(\d+)\.00 on the 6, placed for you/.exec(text);
      if (m) { assert.equal(m[1], '24', text); opened++; }
      const c = /changed its bet on the 6 from \$(\d+)\.00 to \$(\d+)\.00 for you/.exec(text);
      if (c) { assert.deepEqual([c[1], c[2]], ['24', '12'], text); dropped++; }
      if (/no bet it can make/.test(text)) break;
    }
    assert.ok(opened >= 1, 'the regression should open at the larger bet');
    assert.ok(dropped >= 1, 'the first hit should cut the bet to the base');
    await shot('craps-table-regression');
    // On a bet that cannot be made smaller the session falls back to flat betting.
    await page.evaluate(() => localStorage.setItem('crb.v1.craps.systems', JSON.stringify({ betId: 'pass', maxBetCents: 50000, targetUnits: 5, lossLimit: 0, winGoal: 0 })));
    await page.reload();
    await page.waitForSelector('.puck');
    assert.equal(await page.getByLabel('System to follow').inputValue(), 'flat');
    assert.match(await cMain(), /The same bet every (spin|time)[\s\S]*Here: \$10\.00 base on the pass line/);
    await page.getByRole('group', { name: 'Plan type' }).getByRole('button', { name: 'A strategy' }).click();
    assert.equal(await sysBet.count(), 0);
    assert.equal(await onFelt(), '$0');
    step('craps: practice table follows a betting system on a line bet and a place bet, flags other bets');

    // Craps primer: nine steps for someone who has never played, each with a picture.
    await page.goto(URL);
    await page.locator('a.tile[href="#/craps-primer"]').click();
    await page.waitForSelector('.primer-step');
    const primer = () => page.locator('main').innerText();
    const nextStep = () => page.getByRole('button', { name: /^Next: / }).click();
    assert.match(await primer(), /Step 1 of 9[\s\S]*You need only one of them to play: the pass line/i);
    assert.equal(await page.locator('.felt-layout [data-area]').count(), 26);
    assert.ok(await page.getByRole('button', { name: 'Back', exact: true }).isDisabled());
    await nextStep();
    assert.match(await primer(), /Step 2 of 9[\s\S]*the come-out roll[\s\S]*OFF · come-out roll/i);
    await nextStep();
    assert.match(await primer(), /Step 3 of 9[\s\S]*This table's minimum is \$10[\s\S]*\$10 on the pass line, before the come-out roll/i);
    // The centre bets are left out of the picture, and only the pass line is lit.
    assert.equal(await page.locator('.felt-layout [data-area]').count(), 15);
    assert.deepEqual(await page.locator('.felt-area.lit').evaluateAll((els) => els.map((e) => e.getAttribute('data-area'))), ['pass']);
    await nextStep();
    assert.match(await primer(), /7 or 11\s+You win even money\s+8 of 36\s+22\.2%[\s\S]*2, 3 or 12\s+You lose[\s\S]*4 of 36\s+11\.1%[\s\S]*24 of 36\s+66\.7%/i);
    await nextStep();
    assert.match(await primer(), /Step 5 of 9[\s\S]*seven out[\s\S]*ON · point is 6/i);
    assert.deepEqual(await page.locator('.felt-area.lit').evaluateAll((els) => els.map((e) => e.getAttribute('data-area')).sort()), ['pass', 'place6']);
    await shot('craps-primer-point');
    await nextStep();
    assert.equal(await page.locator('.ways-grid [data-total]').count(), 36);
    assert.equal(await page.locator('.ways-grid .ways-seven').count(), 6);
    assert.equal(await page.locator('.ways-grid .ways-point').count(), 5);
    assert.match(await primer(), /4 or 10\s+3\s+6\s+33\.3%[\s\S]*5 or 9\s+4\s+6\s+40\.0%[\s\S]*6 or 8\s+5\s+6\s+45\.5%/i);
    assert.match(await primer(), /a pass line bet wins 49\.3% of the time[\s\S]*costs\s+1\.41% of what you bet[\s\S]*A 7 is never “due”/i);
    await shot('craps-primer-ways');
    await nextStep();
    assert.match(await primer(), /4 or 10\s+2 to 1[\s\S]*5 or 9\s+3 to 2[\s\S]*6 or 8\s+6 to 5/i);
    assert.match(await primer(), /\$50 odds on the 6 wins \$60[\s\S]*real money at risk/i);
    await nextStep();
    assert.match(await primer(), /Step 8 of 9[\s\S]*Don't pass[\s\S]*Cost 1\.36%[\s\S]*any seven costs 16\.67%/i);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    assert.match(await primer(), /Step 7 of 9/i);
    await nextStep();
    await nextStep();
    // The last step throws real rounds. The dice are random, so the checks hold for any throw.
    assert.match(await primer(), /Step 9 of 9[\s\S]*No throw yet/i);
    assert.equal(await page.getByRole('button', { name: /^Next: / }).count(), 0);
    const tally = async (label) => (await page.locator('.primer-scores div', { hasText: label }).locator('strong').innerText());
    let pointOn = null, wonRounds = 0, lostRounds = 0, sawPoint = false, sawNothing = false;
    for (let i = 0; i < 40; i++) {
      await page.getByRole('button', { name: 'Roll the dice' }).click();
      const said = await page.locator('.primer-throws li.newest').innerText();
      const puckText = await page.locator('.puck').innerText();
      if (pointOn === null) {
        const m = /^Come-out roll: (\d+)(, craps)?\. (The pass line wins \$10|The pass line loses \$10|The point is \d+)/.exec(said);
        assert.ok(m, said);
        const t = Number(m[1]);
        if ([7, 11].includes(t)) { assert.match(said, /wins/); wonRounds++; }
        else if ([2, 3, 12].includes(t)) { assert.match(said, /loses/); lostRounds++; }
        else { assert.match(said, new RegExp(`The point is ${t} and the puck goes ON`)); pointOn = t; sawPoint = true; }
      } else {
        const t = Number(/^(\d+):/.exec(said)[1]);
        if (t === pointOn) { assert.match(said, /the point\. The pass line wins \$10/); wonRounds++; pointOn = null; }
        else if (t === 7) { assert.match(said, /seven out\. The pass line loses \$10/); lostRounds++; pointOn = null; }
        else { assert.match(said, new RegExp(`not the point \\(${pointOn}\\) and not a 7`)); sawNothing = true; }
      }
      assert.match(puckText, pointOn === null ? /OFF/ : new RegExp(`POINT IS ${pointOn}`, 'i'));
    }
    assert.ok(sawPoint && sawNothing);
    assert.equal(await tally('Rounds won'), String(wonRounds));
    assert.equal(await tally('Rounds lost'), String(lostRounds));
    const net = (wonRounds - lostRounds) * 10;
    assert.equal(await tally('Result'), `${net < 0 ? '−' : net > 0 ? '+' : ''}$${Math.abs(net)}`);
    assert.ok(await page.locator('.primer-throws li').count() <= 6);
    await shot('craps-primer-try');
    await page.getByRole('link', { name: 'Open the practice table' }).click();
    await page.waitForSelector('.puck');
    await page.goto(URL + '#/craps-help');
    assert.match(await page.locator('main').innerText(), /New to the game\?[\s\S]*How to play walks through one round/i);
    await page.goto(URL + '#/craps-table');
    await page.waitForSelector('.puck');
    assert.match(await page.locator('main').innerText(), /New to the game\? How to play walks through one round first/);
    step('craps: how-to-play walk-through shows each step with its picture and figures, then narrates real throws');

    // Roulette primer: nine steps for someone who has never played, each with a picture of the layout.
    await page.evaluate(() => localStorage.removeItem('crb.v1.roulette.builder'));
    await page.goto(URL);
    await page.locator('a.tile[href="#/roulette-primer"]').click();
    await page.waitForSelector('.primer-step');
    const litSpots = () => page.locator('.roulette-layout .felt-area.lit').evaluateAll((els) => els.map((e) => e.getAttribute('data-spot')));
    assert.match(await primer(), /Step 1 of 9[\s\S]*one of 38 numbered pockets[\s\S]*On a machine: choose a chip size/i);
    assert.equal(await page.locator('.roulette-layout [role=button]').count(), 0);
    await nextStep();
    assert.equal(await page.locator('.pocket-strip [data-pocket]').count(), 38);
    assert.equal(await page.locator('.pocket-strip .pocket-red').count(), 18);
    assert.equal(await page.locator('.pocket-strip .pocket-green').count(), 2);
    assert.match(await primer(), /plus 0 and 00\. Of the 36 numbers, 18 are red and 18 are black[\s\S]*double zero wheel/i);
    await shot('roulette-primer-pockets');
    await nextStep();
    assert.match(await primer(), /1 of 38 pockets, 2\.6% of spins\. It pays 35 to 1, so \$1 wins \$35/i);
    assert.deepEqual(await litSpots(), ['straight:17']);
    await nextStep();
    assert.match(await primer(), /pay 1 to 1: \$5 wins \$5[\s\S]*18 of 38 pockets, 47\.4% of spins[\s\S]*both lose on green/i);
    assert.equal((await litSpots()).length, 24);
    await nextStep();
    assert.match(await primer(), /12 of 38 pockets, 31\.6% of spins, and pay 2 to 1: \$5 wins \$10[\s\S]*printed only on the column boxes/i);
    await nextStep();
    assert.match(await primer(), /Split[\s\S]*2\s+17 to 1\s+5\.3%[\s\S]*Street[\s\S]*3\s+11 to 1\s+7\.9%[\s\S]*Corner[\s\S]*4\s+8 to 1\s+10\.5%[\s\S]*Six line[\s\S]*6\s+5 to 1\s+15\.8%/i);
    assert.equal((await litSpots()).length, 15);
    assert.equal(await page.locator('.roulette-layout .felt-chip').count(), 4);
    await shot('roulette-primer-between');
    await nextStep();
    assert.match(await primer(), /as if the wheel had 36 pockets\. It has 38/i);
    assert.match(await primer(), /Straight up\s+1\s+35 to 1\s+37 to 1[\s\S]*Dozen or column\s+12\s+2 to 1\s+2\.17 to 1[\s\S]*Even-money bets\s+18\s+1 to 1\s+1\.11 to 1/i);
    assert.match(await primer(), /5\.26% of whatever you bet[\s\S]*costs 7\.89%[\s\S]*a number is never “due”/i);
    assert.deepEqual((await litSpots()).sort(), ['straight:0', 'straight:00']);
    await shot('roulette-primer-greens');
    await nextStep();
    assert.match(await primer(), /Step 8 of 9[\s\S]*1 to 1 means[\s\S]*\$5 on 19–36 wins \$5, so \$10 comes back[\s\S]*2 for 1[\s\S]*“pays \$10” on a \$5 bet/i);
    await nextStep();
    // The last step spins for real. The wheel is random, so the checks hold for any pocket.
    assert.match(await primer(), /Step 9 of 9[\s\S]*No spin yet/i);
    assert.equal(await page.getByRole('button', { name: /^Next: / }).count(), 0);
    assert.deepEqual((await litSpots()).sort(), ['red', 'straight:17']);
    const spinTally = async (label) => (await page.locator('.primer-scores div', { hasText: label }).locator('strong').innerText());
    const redPockets = new Set(['1', '3', '5', '7', '9', '12', '14', '16', '18', '19', '21', '23', '25', '27', '30', '32', '34', '36']);
    let total = 0, ahead = 0, behind = 0;
    for (let i = 0; i < 40; i++) {
      await page.getByRole('button', { name: 'Spin the wheel' }).click();
      const said = await page.locator('.primer-throws li.newest').innerText();
      const m = /^(\d+), (red|black|green)\. .* (Up|Down) \$(\d+) on the spin\.$/.exec(said);
      assert.ok(m, said);
      const expected = m[1] === '17' ? 30 : redPockets.has(m[1]) ? 4 : -6;
      assert.equal((m[3] === 'Up' ? 1 : -1) * Number(m[4]), expected, said);
      assert.equal(m[2], redPockets.has(m[1]) ? 'red' : ['0', '00'].includes(m[1]) ? 'green' : 'black', said);
      assert.equal(await page.locator('.spin-result .pocket').innerText(), m[1]);
      assert.ok((await litSpots()).includes(`straight:${m[1]}`));
      assert.equal((await litSpots()).includes('red'), redPockets.has(m[1]));
      total += expected; if (expected > 0) ahead++; else behind++;
    }
    assert.equal(await spinTally('Spins ahead'), String(ahead));
    assert.equal(await spinTally('Spins behind'), String(behind));
    assert.equal(await spinTally('Result'), `${total < 0 ? '−' : total > 0 ? '+' : ''}$${Math.abs(total)}`);
    assert.ok(await page.locator('.primer-throws li').count() <= 6);
    assert.equal(await page.locator('.roulette-layout .felt-chip').count(), 2);
    await shot('roulette-primer-try');
    // A single zero wheel changes the count, the greens and the cost.
    await page.evaluate(() => localStorage.setItem('crb.v1.roulette.builder', JSON.stringify({ wheelId: 'single' })));
    await page.reload();
    await page.waitForSelector('.primer-step');
    assert.match(await primer(), /one of 37 numbered pockets/i);
    for (let i = 0; i < 6; i++) await nextStep();
    assert.match(await primer(), /It has 37[\s\S]*2\.70% of whatever you bet/i);
    assert.doesNotMatch(await primer(), /One bet is worse/i);
    await page.evaluate(() => localStorage.removeItem('crb.v1.roulette.builder'));
    await page.goto(URL + '#/roulette-help');
    assert.match(await page.locator('main').innerText(), /New to the game\?[\s\S]*How to play walks through the pockets/i);
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('text=New to the game?');
    assert.match(await page.locator('main').innerText(), /New to the game\? How to play walks through the bets first/);
    step('roulette: how-to-play walk-through shows each step with its picture and figures, follows the wheel, then narrates real spins');

    // Two machines: each has its own chips and keeps its own system settings. The session boundaries are off here; they are checked below.
    await page.evaluate(() => { for (const k of ['crb.v1.roulette.systems', 'crb.v1.roulette.systems.low']) localStorage.setItem(k, JSON.stringify({ stopPercent: 0, chaseLimit: 0 })); });
    await page.goto(URL + '#/roulette-systems');
    await page.waitForSelector('[data-system=martingale]');
    const machineButton = (name) => page.getByRole('group', { name: 'Machine' }).getByRole('button', { name });
    const groupTexts = (name) => page.getByRole('group', { name }).getByRole('button').allInnerTexts();
    assert.deepEqual(await groupTexts('Machine'), ['$1 to $100 chips', '25¢ to $2 chips']);
    assert.deepEqual(await groupTexts('Base bet'), ['$1', '$5', '$25', '$100']);
    await page.getByLabel('Systems bankroll').fill('345');
    await machineButton('25¢ to $2 chips').click();
    await page.waitForSelector('[data-system=grand]');
    assert.deepEqual(await groupTexts('Base bet'), ['25¢', '50¢', '$1', '$2']);
    assert.equal(await page.getByLabel('Systems bankroll').inputValue(), '20.00');
    // The low-limit machine takes 50 chips of up to 10 credits on a bet, so its maximum follows the base bet and is not typed in.
    const cap = () => page.getByRole('status', { name: 'Maximum bet' }).innerText();
    assert.match(await cap(), /^\$250: 500 credits at 50¢[\s\S]*far too high to stop\s+a chase/);
    assert.equal(await page.locator('input[aria-label="Maximum bet"]').count(), 0);
    // Double plus one at 50¢: five bets cost $28.50, and the cap does not stop the run until the ninth.
    await page.locator('[data-system=grand] summary').click();
    const lowLadder = await page.locator('[data-system=grand] table').innerText();
    assert.match(lowLadder, /0\s+\$0\.50\s+\$0\.50\s[\s\S]*1\s+\$1\.50\s+\$2\s[\s\S]*2\s+\$3\.50\s+\$5\.50\s[\s\S]*3\s+\$7\.50\s+\$13\s[\s\S]*4\s+\$15\.50\s+\$28\.50\s+4\.0%/);
    assert.match(lowLadder, /5\s+\$31\.50\s+\$60\s[\s\S]*7\s+\$127\.50\s+\$251\s[\s\S]*8\s+\$255\.50 · over the maximum/);
    assert.match(await page.locator('[data-system=flat]').innerText(), /Money bet: \$50 on average/); // 100 spins at 50¢
    await shot('roulette-systems-low');
    await page.getByRole('group', { name: 'Base bet' }).getByRole('button', { name: '25¢' }).click();
    assert.match(await cap(), /^\$125: 500 credits at 25¢/);
    assert.match(await page.locator('[data-system=grand] table').innerText(), /4\s+\$7\.75\s+\$14\.25\s[\s\S]*8\s+\$127\.75 · over the maximum/);
    await page.getByRole('group', { name: 'Base bet' }).getByRole('button', { name: '50¢' }).click();
    await page.reload();
    await page.waitForSelector('[data-system=grand]');
    assert.match(await machineButton('25¢ to $2 chips').getAttribute('class'), /\bon\b/);
    assert.match(await cap(), /^\$250: 500 credits at 50¢[\s\S]*far too high to stop\s+a chase/);
    // The primer's example bets and the practice table's system follow the machine.
    await page.goto(URL + '#/roulette-primer');
    await page.waitForSelector('.primer-step');
    await nextStep(); await nextStep();
    assert.match(await primer(), /\$0\.25 straight up on 17/);
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('text=New to the game?');
    assert.match(await machineButton('25¢ to $2 chips').getAttribute('class'), /\bon\b/);
    await page.getByRole('button', { name: 'A betting system' }).click();
    assert.match(await page.locator('main').innerText(), /\$0\.50 base on [^,]+, \$250\.00 maximum/);
    assert.deepEqual(await groupTexts('Chip'), ['25¢', '50¢', '$1', '$2']);
    await shot('roulette-table-low');
    await machineButton('$1 to $100 chips').click();
    assert.match(await page.locator('main').innerText(), /\$5\.00 base on [^,]+, \$500\.00 maximum/);
    assert.deepEqual(await groupTexts('Chip'), ['$1', '$5', '$25', '$100']);
    await page.getByRole('button', { name: 'A pattern of bets' }).click();
    // The bet builder has the same switch, and the first machine's settings were left alone.
    await page.goto(URL + '#/roulette');
    await page.waitForSelector('.roulette-layout');
    assert.deepEqual(await groupTexts('Chip'), ['$1', '$5', '$25', '$100']);
    await machineButton('25¢ to $2 chips').click();
    assert.deepEqual(await groupTexts('Chip'), ['25¢', '50¢', '$1', '$2']);
    await machineButton('$1 to $100 chips').click();
    await page.goto(URL + '#/roulette-systems');
    await page.waitForSelector('[data-system=martingale]');
    assert.equal(await page.getByLabel('Systems bankroll').inputValue(), '345.00');
    assert.equal(await page.locator('input[aria-label="Maximum bet"]').inputValue(), '500.00');
    await page.getByLabel('Systems bankroll').fill('200');
    step('roulette: two machines, each with its own chips and system settings; the low-limit one caps a bet at 500 credits');

    // Session boundaries: a hard stop at half the bankroll and a chase limit of three bets, both on from the start.
    await page.evaluate(() => { for (const k of ['crb.v1.roulette.systems', 'crb.v1.roulette.systems.low', 'crb.v1.roulette.table']) localStorage.removeItem(k); });
    await page.reload();
    await page.waitForSelector('[data-system=martingale]');
    const bMain = () => page.locator('main').innerText();
    const bCard = (id) => page.locator(`[data-system=${id}]`).innerText();
    const sizingText = (id) => page.locator(`[data-sizing=${id}]`).innerText();
    const bChosen = (name) => page.getByRole('group', { name }).locator('button.on').innerText();
    assert.deepEqual(await groupTexts('Starting bankroll'), ['$100', '$200', '$300']);
    assert.deepEqual(await groupTexts('Stop when down'), ['Off', '25% · $50', '50% · $100', '75% · $150']);
    assert.deepEqual(await groupTexts('Chase limit'), ['No limit', '2 bets', '3 bets', '4 bets', '5 bets']);
    assert.equal(await bChosen('Starting bankroll'), '$200');
    assert.equal(await bChosen('Stop when down'), '50% · $100');
    assert.equal(await bChosen('Chase limit'), '3 bets');
    assert.match(await bMain(), /A hard stop: no bet is made that could take the session more than \$100 down\. At the stop, move on or leave\. After 3 losing bets in a row a system gives the run up/);
    assert.equal(await page.getByLabel('Systems loss limit').count(), 0);
    // A $5 base is too big for $200: a failed run of 1, 3, 7 costs $55 and the $100 stop absorbs one.
    assert.match(await sizingText('grand'), /A run of 3 losses costs 11 base bets \(\$55\)\. The \$100 stop absorbs 1 of them at this base bet\. That is too few: the largest chip that keeps 4 inside the stop is \$1\./);
    assert.match(await page.locator('[data-sizing=grand]').getAttribute('class'), /notice/);
    assert.match(await sizingText('martingale'), /costs 7 base bets \(\$35\)\. The \$100 stop absorbs 2 of them/);
    assert.match(await bCard('grand'), /Ended at the stop \(\$100 down\): ≈ \d+% of sessions/);
    assert.equal(await page.locator('[data-sizing=flat]').count(), 0);
    // The ladder stops at the chase limit.
    await page.locator('[data-system=grand] summary').click();
    const capped = await page.locator('[data-system=grand] details').innerText();
    assert.match(capped, /0\s+\$5\s+\$5\s[\s\S]*1\s+\$15\s+\$20\s[\s\S]*2\s+\$35\s+\$55\s+14\.6%/);
    assert.doesNotMatch(capped, /\$75/);
    assert.match(capped, /The chase limit ends the run here: after 3 losses the next bet is the base bet again\./);
    // At a $1 base the same bankroll holds four failed runs, and far fewer sessions reach the stop.
    const stopShare = async (id) => Number(/Ended at the stop[^:]*: (?:≈ |< )(\d+)%/.exec(await bCard(id))[1]);
    const atFive = await stopShare('grand');
    await page.getByRole('group', { name: 'Base bet' }).getByRole('button', { name: '$1', exact: true }).click();
    assert.match(await sizingText('grand'), /costs 11 base bets \(\$11\)\. The \$100 stop absorbs 9 of them at this base bet\. Largest chip that keeps 4 inside the stop: \$1\./);
    assert.doesNotMatch(await page.locator('[data-sizing=grand]').getAttribute('class'), /notice/);
    // With the stop rising behind winning sessions, some that would have reached the fixed stop end earlier at a raised one.
    assert.ok(atFive > 35 && (await stopShare('grand')) < 10, `stop share ${atFive}`);
    // $300 with doubling funds a $5 base; with double plus one it does not.
    await page.getByRole('group', { name: 'Starting bankroll' }).getByRole('button', { name: '$300' }).click();
    assert.equal(await page.getByLabel('Systems bankroll').inputValue(), '300.00');
    assert.equal(await bChosen('Stop when down'), '50% · $150');
    assert.match(await sizingText('martingale'), /Largest chip that keeps 4 inside the stop: \$5\./);
    assert.match(await sizingText('grand'), /Largest chip that keeps 4 inside the stop: \$1\./);
    await shot('roulette-boundaries');
    // Turning the stop off brings the typed limit back; turning the chase limit off restores the full ladder.
    await page.getByRole('group', { name: 'Stop when down' }).getByRole('button', { name: 'Off' }).click();
    assert.equal(await page.getByLabel('Systems loss limit').count(), 1);
    assert.equal(await page.locator('[data-sizing]').count(), 0);
    await page.getByRole('group', { name: 'Chase limit' }).getByRole('button', { name: 'No limit' }).click();
    assert.match(await page.locator('[data-system=grand] details').innerText(), /3\s+\$15\s/);
    await page.getByRole('group', { name: 'Stop when down' }).getByRole('button', { name: /^50%/ }).click();
    await page.getByRole('group', { name: 'Chase limit' }).getByRole('button', { name: '3 bets' }).click();
    await page.getByRole('group', { name: 'Base bet' }).getByRole('button', { name: '$5', exact: true }).click();
    // The low-limit machine: the same rules in its own chips.
    await machineButton('25¢ to $2 chips').click();
    await page.waitForSelector('[data-sizing=grand]');
    assert.equal(await bChosen('Chase limit'), '3 bets');
    assert.match(await sizingText('grand'), /costs 11 base bets \(\$5\.50\)\. The \$10 stop absorbs 1 of them/);
    await page.getByRole('group', { name: 'Starting bankroll' }).getByRole('button', { name: '$100' }).click();
    assert.match(await sizingText('grand'), /The \$50 stop absorbs 9 of them at this base bet\. Largest chip that keeps 4 inside the stop: \$1\./);
    await machineButton('$1 to $100 chips').click();
    // The practice table takes both: the stop becomes its loss limit, and three losses in a row send the plan back to the base bet.
    await page.evaluate(() => { window.__random = window.__random || Math.random; Math.random = () => 3.5 / 38; });
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('text=New to the game?');
    await page.evaluate(() => { Math.random = () => 3.5 / 38; });
    await page.getByRole('button', { name: 'A betting system' }).click();
    await page.getByLabel('System to follow').selectOption('grand');
    assert.match(await bMain(), /\$5\.00 base on Red, \$500\.00 maximum, chase limit 3 bets/i);
    assert.equal(await page.getByLabel('Loss limit').inputValue(), '100.00');
    const bNextBet = async () => /The plan's next bet: \$(\d+)\.00/.exec(await bMain())?.[1];
    const bSeen = [await bNextBet()];
    for (let i = 0; i < 3; i++) { await page.getByRole('button', { name: /^Spin/ }).click(); bSeen.push(await bNextBet()); }
    assert.deepEqual(bSeen, ['5', '15', '35', '5']);
    assert.match(await bMain(), /That was 3 losses in a row, the chase limit, so the run is given up and the plan is back at the base bet\./);
    await shot('roulette-table-chase');
    // $55 down of a $100 stop: $5 and $15 fit, then $35 would go past it, so the run restarts; the plan never goes below the stop.
    for (let i = 0; i < 2; i++) { await page.getByRole('button', { name: /^Spin/ }).click(); bSeen.push(await bNextBet()); }
    assert.deepEqual(bSeen.slice(4), ['15', '5']);
    await page.evaluate(() => { if (window.__random) Math.random = window.__random; });
    await page.getByRole('button', { name: 'A pattern of bets' }).click();
    step('roulette: session boundaries size the base bet from the bankroll, stop the session and end a chase after three bets');

    // The rising stop and the step-up. Fresh settings: the stop rises every quarter of the bankroll, the step-up is off.
    await page.evaluate(() => { for (const k of ['crb.v1.roulette.systems', 'crb.v1.roulette.table']) localStorage.removeItem(k); });
    await page.goto(URL + '#/roulette-systems');
    await page.waitForSelector('[data-system=martingale]');
    assert.deepEqual(await groupTexts('Rising stop'), ['Off', 'Every $10', 'Every $20', 'Every $50', 'Every $100']);
    assert.equal(await bChosen('Rising stop'), 'Every $50');
    assert.match(await bMain(), /reaches another \$50 ahead, the stop moves up to \$50 behind that mark: break-even at \$50 ahead, \$50 ahead at \$100, and so on\. It never moves back down\./);
    assert.match(await bCard('martingale'), /Ended at a raised stop, at break-even or ahead: (≈|<) \d+% of sessions/);
    assert.deepEqual(await groupTexts('Step up to'), ['Off', 'Grand Martingale']);
    assert.equal(await bChosen('Step up to'), 'Off');
    assert.match(await bMain(), /Every run uses the system on its card\./);
    assert.doesNotMatch(await bCard('martingale'), /Stepped up/);
    await page.getByRole('group', { name: 'Step up to' }).getByRole('button', { name: 'Grand Martingale' }).click();
    assert.match(await bMain(), /A run that starts at least \$55 ahead, what one failed run of Grand Martingale costs, is played with Grand Martingale\./);
    assert.match(await bCard('martingale'), /Stepped up to Grand Martingale at least once: (≈|<) \d+% of sessions/);
    assert.match(await bCard('flat'), /Stepped up to Grand Martingale at least once/);
    assert.doesNotMatch(await bCard('grand'), /Stepped up/);
    // The step-up's own cost is not asserted here: with the stop rising, a failed step-up run often ends the session early, so less is bet in all.
    await shot('roulette-stepup');
    // Without a chase limit a failed run has no fixed cost, so there is no step-up; without a stop there is nothing to raise.
    await page.getByRole('group', { name: 'Chase limit' }).getByRole('button', { name: 'No limit' }).click();
    assert.match(await bMain(), /The step-up needs a chase limit/);
    assert.doesNotMatch(await bCard('martingale'), /Stepped up/);
    await page.getByRole('group', { name: 'Chase limit' }).getByRole('button', { name: '3 bets' }).click();
    await page.getByRole('group', { name: 'Stop when down' }).getByRole('button', { name: 'Off' }).click();
    assert.match(await bMain(), /The rising stop needs a stop to rise from/);
    assert.doesNotMatch(await bCard('martingale'), /raised stop/);
    await page.getByRole('group', { name: 'Stop when down' }).getByRole('button', { name: /^50%/ }).click();
    await page.reload();
    await page.waitForSelector('[data-system=martingale]');
    assert.equal(await bChosen('Step up to'), 'Grand Martingale');
    // On the practice table, with the wheel pinned to red: ten $5 wins raise the stop to break-even, the eleventh steps the plan up.
    await page.evaluate(() => { window.__random = window.__random || Math.random; });
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('text=New to the game?');
    await page.evaluate(() => { Math.random = () => 4.5 / 38; });
    await page.getByRole('button', { name: 'A betting system' }).click();
    await page.getByLabel('System to follow').selectOption('martingale');
    assert.match(await bMain(), /chase limit 3 bets, stepping up to Grand Martingale when \$55\.00 ahead, stop rising every \$50\.00 ahead/);
    const planNote = () => page.getByRole('status', { name: "The plan's next bet" }).innerText();
    for (let i = 0; i < 10; i++) { assert.doesNotMatch(await planNote(), /The stop has risen|Stepped up/); await page.getByRole('button', { name: /^Spin/ }).click(); }
    assert.match(await planNote(), /The plan's next bet: \$5\.00 on Red\. The stop has risen to break-even\./);
    assert.doesNotMatch(await planNote(), /Stepped up/);
    await page.getByRole('button', { name: /^Spin/ }).click();
    assert.match(await planNote(), /Stepped up: this run started \$55\.00 or more ahead, so it uses Grand Martingale\./);
    // Now the wheel turns: the stepped-up run is $5, $15, $35, and losing all of it lands exactly on the risen stop.
    await page.evaluate(() => { Math.random = () => 3.5 / 38; });
    const upBets = [];
    for (let i = 0; i < 3; i++) { upBets.push(/next bet: \$(\d+)\.00/.exec(await planNote())[1]); await page.getByRole('button', { name: /^Spin/ }).click(); }
    assert.deepEqual(upBets, ['5', '15', '35']);
    assert.match(await bMain(), /The stop rose behind your winnings and you have reached it\. The plan says stop here\./);
    assert.match(await planNote(), /The stop has risen to break-even and no bet fits above it\. The plan says stop here: that much is locked in\./);
    await shot('roulette-table-locked');
    await page.evaluate(() => { if (window.__random) Math.random = window.__random; localStorage.removeItem('crb.v1.roulette.systems'); localStorage.removeItem('crb.v1.roulette.table'); });
    step('roulette: the stop rises behind a winning session, and a run that starts far enough ahead steps up to the bigger system');

    // The player's own method, written down, with what its ladder costs.
    await page.goto(URL + '#/');
    await page.waitForSelector('.tile');
    await page.locator('.tile', { hasText: 'My method' }).click();
    await page.waitForSelector('table[aria-label="The losing ladder"]');
    const method = () => page.locator('main').innerText();
    assert.match(await method(), /It is a record, not a recommendation\./);
    assert.match(await method(), /Start from a single \$20 at the 25¢ denomination and double it/);
    assert.match(await method(), /Session target: \$400 from \$200\./);
    assert.match(await method(), /the next bet up the ladder: 5, 12, 25, 55, 125 credits\./);
    assert.match(await method(), /bet 5 on the same colour\. If that wins, bet 10\.[\s\S]*The cautious version is 1, then 2\./);
    const rungs = await page.locator('table[aria-label="The losing ladder"] tbody tr').allInnerTexts();
    assert.deepEqual(rungs.map((r) => r.trim().split(/\s+/).join(' ')), ['1 5 0 +5 100.0%', '2 12 5 +7 52.6%', '3 25 17 +8 27.7%', '4 55 42 +13 14.6%', '5 125 97 +28 7.7%']);
    assert.match(await method(), /A failed run costs 222 credits and happens 4\.0% of the time, about 1 run in 25\./);
    assert.match(await method(), /On average a run costs 1\.9 credits/);
    assert.match(await method(), /Stopping at bet 3 caps\s+a failed run at 42 credits, 14\.6% of the time\./);
    assert.match(await method(), /The machine takes up to 500 credits on a bet, so it will not stop this ladder at 125\./);
    assert.match(await method(), /After 20 or more spins without a green, split 0 and 00 with 1 credit, or 2 when the main bet is over 15\./);
    assert.match(await method(), /The split wins 5\.3% of spins and pays 17 to 1 every time\./);
    const denoms = await page.locator('table[aria-label="Denominations"] tbody tr').allInnerTexts();
    assert.deepEqual(denoms.map((r) => r.trim().split(/\s+/).join(' ')), ['25¢ $55.50 $111', '50¢ $111 $222', '$1 $222 $444']);
    assert.match(await method(), /Over 25 runs the chance of no failed run at all is 35\.7%; over 50 runs, 12\.7%\./);
    assert.doesNotMatch(await method(), /\bdue\b|guarantee/i);
    await shot('roulette-method');
    step('roulette: my method is written down with its ladder, what a failed run costs and when a denomination is affordable');

    // Roulette: build the two-dozen pattern and read off the outcome table.
    await page.goto(URL);
    await page.locator('.tile', { hasText: 'Bet builder' }).click();
    await page.waitForSelector('.roulette-layout');
    assert.match(await page.locator('main').innerText(), /House edge on this wheel: 5\.26%/);
    const rTap = (name) => page.getByRole('button', { name, exact: true }).click();
    const chipPick = (label) => page.getByRole('group', { name: 'Chip' }).getByRole('button', { name: label, exact: true }).click();
    const typePick = (label) => page.getByRole('group', { name: 'Bet type' }).getByRole('button', { name: label }).click();
    // The machine's chips are $1, $5, $25 and $100, so $10 is two $5 chips.
    assert.deepEqual(await page.getByRole('group', { name: 'Chip' }).getByRole('button').allInnerTexts(), ['$1', '$5', '$25', '$100']);
    await chipPick('$5');
    await rTap('1st dozen (1–12)');
    await rTap('1st dozen (1–12), $5 bet');
    await rTap('2nd dozen (13–24)');
    await rTap('2nd dozen (13–24), $5 bet');
    await chipPick('$1');
    await typePick('Corners');
    await rTap('Corner 25-26-28-29');
    await rTap('Corner 32-33-35-36');
    await typePick('Splits');
    await rTap('Split 0-00');
    const outcome = () => page.locator('.card', { hasText: 'What the pattern does' }).innerText();
    assert.match(await outcome(), /\$23\.00\s*BET PER SPIN\s*63\.2%\s*SPINS THAT WIN\s*\$1\.21\s*AVERAGE LOSS PER SPIN/i);
    assert.match(await outcome(), /\+\$7\.00[\s\S]*24\s+63\.2%[\s\S]*−\$5\.00\s*0, 00\s*2\s+5\.3%[\s\S]*−\$14\.00[\s\S]*8\s+21\.1%[\s\S]*−\$23\.00\s*27, 30, 31, 34\s*4\s+10\.5%/);
    assert.match(await outcome(), /5 bets covering 34 of 38 pockets/);
    const riskCard = () => page.locator('.card', { hasText: 'Cost and session risk' }).innerText();
    assert.match(await riskCard(), /costs about \$60\.53 an\s+hour/);
    assert.match(await riskCard(), /≈ \d+%\s*RUN OUT EARLY[\s\S]*TYPICAL SWING[\s\S]*≈ \d+%\s*FINISH AHEAD[\s\S]*Over 50 spins with \$200\.00: the full session costs \$60\.53/i);
    await page.getByLabel('Pattern name').fill('Two dozens');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.match(await page.getByRole('region', { name: 'Selected bet' }).innerText(), /Split 0-00[\s\S]*Pays 17 to 1 · wins on 2 of 38 pockets \(5\.3%\) · house edge 5\.26%/);
    await shot('roulette');
    await rTap('19–36');
    assert.match(await outcome(), /\$24\.00\s*BET PER SPIN\s*63\.2%[\s\S]*\$1\.26/i);
    // A machine whose 19–36 box pays 2 to 1: the figures follow, with a warning.
    await page.getByRole('group', { name: 'The 19–36 box pays' }).getByRole('button', { name: '2 to 1' }).click();
    assert.match(await page.locator('.card', { hasText: 'Your wheel' }).innerText(), /would favour the player by 42\.11%[\s\S]*“2 for 1” \(which is 1 to 1\)/);
    assert.match(await outcome(), /\$24\.00\s*BET PER SPIN\s*63\.2%[\s\S]*\$0\.79\s*AVERAGE LOSS PER SPIN[\s\S]*\+\$9\.00/i);
    await page.getByRole('group', { name: 'The 19–36 box pays' }).getByRole('button', { name: '1 to 1 (standard)' }).click();
    assert.match(await outcome(), /\$1\.26\s*AVERAGE LOSS PER SPIN/i);
    await page.getByLabel('Pattern name').fill('With 19-36');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const savedText = (n) => page.locator(`.saved-pattern[data-pattern="${n}"]`).innerText();
    assert.match(await savedText('Two dozens'), /Double zero[\s\S]*\$23\.00\s*PER SPIN\s*63\.2%\s*SPINS WIN\s*\$60\.53\s*COST PER HOUR[\s\S]*Worst spin −\$23\.00, best \+\$7\.00/i);
    assert.match(await savedText('With 19-36'), /\$24\.00\s*PER SPIN[\s\S]*\$63\.16\s*COST PER HOUR/i);
    await shot('roulette-saved');
    await page.getByRole('button', { name: 'Undo' }).click();
    assert.match(await outcome(), /\$23\.00\s*BET PER SPIN/i);
    await typePick('Numbers');
    await rTap('Red');
    await rTap('Black');
    assert.match(await outcome(), /Red and black cancel each other/);
    await page.getByRole('button', { name: 'Remove a bet' }).click();
    await page.getByRole('button', { name: 'Red, $1 bet', exact: true }).click();
    await page.getByRole('button', { name: 'Black, $1 bet', exact: true }).click();
    await page.getByRole('button', { name: 'Removing: tap a bet' }).click();
    assert.doesNotMatch(await outcome(), /cancel each other/);
    // A single-zero wheel has no 0-00 split: that bet is dropped and the cost falls.
    await page.getByRole('group', { name: 'Wheel' }).getByRole('button', { name: /Single zero/ }).click();
    assert.match(await page.locator('main').innerText(), /House edge on this wheel: 2\.70%/);
    assert.match(await outcome(), /\$22\.00\s*BET PER SPIN[\s\S]*4 bets covering 32 of 37 pockets[\s\S]*whole pattern: 2\.70%/i);
    await page.reload();
    await page.waitForSelector('.roulette-layout');
    assert.match(await outcome(), /\$22\.00\s*BET PER SPIN/i);
    // Saved patterns survive the reload and reopen on their own wheel.
    assert.equal(await page.locator('.saved-pattern').count(), 2);
    await page.locator('.saved-pattern[data-pattern="With 19-36"]').getByRole('button', { name: 'Open on the layout' }).click();
    assert.match(await page.locator('main').innerText(), /House edge on this wheel: 5\.26%/);
    assert.match(await outcome(), /\$24\.00\s*BET PER SPIN/i);
    await page.locator('.saved-pattern[data-pattern="Two dozens"]').getByRole('button', { name: 'Delete' }).click();
    assert.equal(await page.locator('.saved-pattern').count(), 1);
    await page.getByRole('link', { name: 'How this section works ›' }).click();
    await page.waitForSelector('text=What to check on a machine');
    const rouletteHelp = await page.locator('main').innerText();
    assert.match(rouletteHelp, /Single zero \(37 pockets\): house edge 1\/37, 2\.70%[\s\S]*Double zero \(38 pockets\): house edge 1\/19, 5\.26%[\s\S]*Triple zero \(39 pockets\): house edge 1\/13, 7\.69%/);
    assert.match(rouletteHelp, /top line \(0, 00, 1, 2, 3\) at 7\.89%/);
    assert.match(rouletteHelp, /“2 for 1” means you get 2 back including your bet/);
    assert.match(rouletteHelp, /Betting systems\.[\s\S]*“Due” numbers/);
    await shot('roulette-help');
    step('roulette: bet builder, outcome table, cost, session risk, saved patterns, wheel change and help');

    // Roulette practice table. The wheel is pinned so every spin lands on 18 (second dozen).
    await page.evaluate(() => {
      localStorage.removeItem('crb.v1.roulette.table');
      localStorage.setItem('crb.v1.roulette.builder', JSON.stringify({
        wheelId: 'double', highPays: 1, chipCents: 100,
        pattern: { 'dozen:1': 1000, 'dozen:2': 1000, 'corner:25-26-28-29': 100, 'corner:32-33-35-36': 100, 'split:0-00': 100 },
      }));
      window.__random = Math.random;
      Math.random = () => 0.5;
    });
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('.roulette-layout');
    const tableText = () => page.locator('main').innerText();
    const against = page.getByRole('status', { name: 'Bets against the plan' });
    const score = (label) => page.locator('.scores div', { hasText: label }).locator('strong').innerText();
    const spinButton = page.getByRole('button', { name: /^Spin/ });
    assert.match(await tableText(), /\$23\.00 a spin on a double zero wheel, costing \$1\.21 a spin/);
    assert.match(await against.innerText(), /The bets match the plan/);
    assert.equal(await score('Bet this spin'), '$23.00');
    await spinButton.click();
    assert.match(await page.getByLabel('Last spin').innerText(), /18\s*\+\$7\.00/);
    assert.match(await page.locator('.roll-result').innerText(), /2nd dozen \(13–24\) won \$20\.00[\s\S]*4 other bets lost \$13\.00[\s\S]*On plan/);
    assert.equal(await score('Bankroll'), '$207.00');
    assert.match(await tableText(), /This session: 1 spin, 1 on plan[\s\S]*Result so far: \+\$7\.00 on \$23\.00 bet[\s\S]*Average for the bets you made: −\$1\.21/);
    // Raising a bet is off plan, and only the extra is counted.
    await page.getByRole('group', { name: 'Chip' }).getByRole('button', { name: '$5', exact: true }).click();
    await page.getByRole('button', { name: '1st dozen (1–12), $10 bet', exact: true }).click();
    assert.match(await against.innerText(), /The bets differ from the plan[\s\S]*Raised: 1st dozen \(1–12\) \$10\.00 to \$15\.00/);
    await spinButton.click();
    assert.match(await page.locator('.roll-result').innerText(), /Off plan[\s\S]*Raised: 1st dozen[\s\S]*Money bet beyond the plan on that spin: \$5\.00/);
    assert.match(await tableText(), /2 spins, 1 on plan[\s\S]*Bet beyond the plan: \$5\.00, costing \$0\.26 on average/);
    await page.getByRole('button', { name: 'Back to plan' }).click();
    assert.match(await against.innerText(), /The bets match the plan/);
    // A spin limit: at ten spins the plan says stop, and going on is off plan.
    await page.getByRole('group', { name: 'Spins planned' }).getByRole('button', { name: '10', exact: true }).click();
    for (let i = 0; i < 8; i++) await spinButton.click();
    assert.match(await tableText(), /10 spins, 9 on plan/);
    assert.match(await tableText(), /You have played the spins you planned\. The plan says stop here/);
    assert.equal(await spinButton.innerText(), 'SPIN ANYWAY');
    await shot('roulette-table');
    await spinButton.click();
    assert.match(await page.locator('.roll-result').innerText(), /Off plan[\s\S]*You have played the spins you planned, and the plan was to stop[\s\S]*beyond the plan on that spin: \$23\.00/);
    assert.equal((await page.getByLabel('Last numbers').innerText()).replace(/\s+/g, ' ').trim(), Array(11).fill('18').join(' '));
    assert.ok(await page.locator('.luck').getAttribute('data-band'));
    // The session survives a reload; a new session starts clean.
    await page.reload();
    await page.waitForSelector('.roulette-layout');
    assert.match(await tableText(), /11 spins, 9 on plan/);
    await page.getByRole('button', { name: 'New session' }).click();
    assert.match(await tableText(), /This session: 0 spins, 0 on plan/);
    assert.equal(await score('Bankroll'), '$200.00');
    await page.evaluate(() => { if (window.__random) Math.random = window.__random; });
    await page.goto(URL + '#/roulette-help');
    assert.match(await tableText(), /The practice table[\s\S]*On plan means the bets matched the plan exactly/);
    step('roulette: practice table spins the pattern, flags raised bets and spins past a limit, tells cost from luck');

    // Betting systems: five progressions on one bet, compared on the same session.
    await page.evaluate(() => localStorage.setItem('crb.v1.roulette.systems', JSON.stringify({ stopPercent: 0, chaseLimit: 0 })));
    await page.goto(URL + '#/roulette-systems');
    await page.waitForSelector('[data-system=martingale]');
    const system = (id) => page.locator(`[data-system=${id}]`).innerText();
    const figure = async (id, label) => (await page.locator(`[data-system=${id}] .craps-figures div`, { hasText: label }).locator('strong').innerText());
    const pct = (text) => Number(text.replace(/[^0-9]/g, ''));
    const cash = (text) => Number(text.replace('−', '-').replace(/[^0-9.-]/g, ''));
    assert.match(await tableText(), /Double zero wheel[\s\S]*This bet wins 47\.4% of spins; house edge 5\.26%/);
    assert.equal(await page.locator('[data-system]').count(), 7);
    // Flat: $5 a spin for 100 spins is $500 bet, costing $26.
    assert.match(await system('flat'), /\$26\s*AVERAGE COST[\s\S]*Money bet: \$500 on average/i);
    assert.ok(pct(await figure('martingale', 'Finish ahead')) > pct(await figure('flat', 'Finish ahead')));
    assert.ok(cash(await figure('martingale', '1 in 10 worse than')) < cash(await figure('flat', '1 in 10 worse than')));
    assert.ok(cash(await figure('martingale', 'Average cost')) > 2 * cash(await figure('flat', 'Average cost')));
    assert.match(await system('martingale'), /times what flat betting does[\s\S]*A run had to be abandoned/);
    assert.doesNotMatch(await system('paroli'), /A run had to be abandoned/);
    // The losing-run ladder is exact: six straight losses on red is $315 down, 2.1%.
    await page.locator('[data-system=martingale] summary').click();
    const ladder = await page.locator('[data-system=martingale] table').innerText();
    assert.match(ladder, /5\s+\$160\s+\$315\s+2\.1%/);
    assert.match(ladder, /\$640 · over the maximum/);
    // Grand Martingale: 1, 3, 7, 15 base bets. Target per run at $25: $5, then $30, $60, $120.
    await page.locator('[data-system=grand] summary').click();
    assert.match(await page.locator('[data-system=grand] table').innerText(), /0\s+\$5\s[\s\S]*1\s+\$15\s[\s\S]*2\s+\$35\s[\s\S]*3\s+\$75\s/);
    assert.match(await system('target'), /Target: \$25\./);
    await page.locator('[data-system=target] summary').click();
    assert.match(await page.locator('[data-system=target] table').innerText(), /0\s+\$5\s[\s\S]*1\s+\$30\s[\s\S]*2\s+\$60\s[\s\S]*3\s+\$120\s/);
    await page.getByRole('group', { name: 'Target per run' }).getByRole('button', { name: '$10', exact: true }).click();
    assert.match(await system('target'), /Target: \$10\./);
    assert.match(await page.locator('[data-system=target] table').innerText(), /1\s+\$15\s[\s\S]*2\s+\$30\s/);
    await shot('roulette-systems');
    // A dozen pays 2 to 1, so the Martingale raises by less than doubling.
    await page.getByLabel('Bet', { exact: true }).selectOption('dozen:1');
    assert.match(await tableText(), /This bet wins 31\.6% of spins/);
    assert.match(await page.locator('[data-system=martingale] table').innerText(), /0\s+\$5\s[\s\S]*1\s+\$5\s[\s\S]*2\s+\$10\s[\s\S]*3\s+\$15\s[\s\S]*4\s+\$20\s[\s\S]*5\s+\$30\s/);
    // Two dozens together: wins 24 of 38, a win brings in one base bet for two staked, so the Martingale triples.
    await page.getByLabel('Bet', { exact: true }).selectOption('dozen:1+dozen:2');
    assert.match(await page.getByLabel('Bet', { exact: true }).locator('option:checked').innerText(), /1st and 2nd dozens · wins 1 for 2 staked/);
    assert.match(await tableText(), /This bet wins 63\.2% of spins; house edge 5\.26%/);
    assert.match(await tableText(), /a win brings in one\s+base bet and a loss costs two\. A base bet of \$5 is \$10 a spin/);
    const tripled = await page.locator('[data-system=martingale] table').innerText();
    assert.match(tripled, /Next bet, both boxes/i);
    assert.match(tripled, /0\s+\$10\s[\s\S]*1\s+\$30\s[\s\S]*2\s+\$90\s[\s\S]*3\s+\$270\s+\$400\s+1\.8%[\s\S]*4\s+\$810\s+\$1,210\s+0\.7%/);
    assert.match(tripled, /\$2,430 · over the maximum/);
    assert.equal(await page.locator('[data-system]').count(), 7);
    assert.match(await system('paroli'), /Not offered on this bet/);
    assert.match(await system('martingale'), /Most staked on one spin, both boxes together/);
    await shot('roulette-systems-pair');
    await page.getByLabel('Bet', { exact: true }).selectOption('dozen:1');
    assert.match(await system('paroli'), /Finish ahead/i);
    // A win goal is counted, and the choices survive a reload.
    await page.getByLabel('Systems win goal').fill('50');
    assert.match(await system('martingale'), /Reached the win goal: ≈ \d+% of sessions/);
    await page.reload();
    await page.waitForSelector('[data-system=martingale]');
    assert.equal(await page.getByLabel('Bet', { exact: true }).inputValue(), 'dozen:1');
    assert.match(await system('flat'), /Reached the win goal/);
    await page.goto(URL + '#/roulette-help');
    assert.match(await tableText(), /Betting systems[\s\S]*No progression changes the house edge/i);
    step('roulette: betting systems compared on finishing ahead, bad sessions, cost and the losing run');

    // The practice table following a betting system. The wheel is pinned to 2, a black number, so red loses every spin.
    await page.evaluate(() => {
      localStorage.setItem('crb.v1.roulette.systems', JSON.stringify({ stopPercent: 0, chaseLimit: 0 }));
      localStorage.setItem('crb.v1.roulette.table', JSON.stringify({ limits: { lossLimit: 0, winGoal: 0, spins: 0 } }));
      window.__random = Math.random;
      Math.random = () => 3.5 / 38;
    });
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('.roulette-layout');
    await page.getByRole('group', { name: 'Plan type' }).getByRole('button', { name: 'A betting system' }).click();
    await page.getByLabel('System to follow').selectOption('martingale');
    const nextBet = page.getByRole('status', { name: "The plan's next bet" });
    assert.match(await tableText(), /\$5\.00 base on Red, \$500\.00 maximum, on a double zero wheel/);
    assert.match(await nextBet.innerText(), /next bet: \$5\.00 on Red\./);
    assert.equal(await score('Bet this spin'), '$5.00');
    for (const [lost, next] of [['5', '10'], ['10', '20'], ['20', '40'], ['40', '80']]) {
      await spinButton.click();
      assert.match(await page.locator('.roll-result').innerText(), new RegExp(`Red lost \\$${lost}\\.00[\\s\\S]*On plan`));
      assert.match(await nextBet.innerText(), new RegExp(`next bet: \\$${next}\\.00 on Red\\.`));
      assert.equal(await score('Bet this spin'), `$${next}.00`);
    }
    // After $155 lost, $160 is called for and $45 is left: the run is abandoned.
    await spinButton.click();
    assert.equal(await score('Bankroll'), '$45.00');
    assert.match(await nextBet.innerText(), /next bet: \$5\.00 on Red\.[\s\S]*that run is abandoned and it restarts at the base bet/);
    assert.match(await tableText(), /5 spins, 5 on plan/);
    // Adding chips to the system's bet is off plan.
    await page.getByRole('group', { name: 'Chip' }).getByRole('button', { name: '$5', exact: true }).click();
    await page.getByRole('button', { name: 'Red, $5 bet', exact: true }).click();
    assert.match(await against.innerText(), /The bets differ from the plan[\s\S]*Raised: Red \$5\.00 to \$10\.00/);
    await shot('roulette-table-system');
    await spinButton.click();
    assert.match(await page.locator('.roll-result').innerText(), /Red lost \$10\.00[\s\S]*Off plan[\s\S]*beyond the plan on that spin: \$5\.00/);
    assert.match(await nextBet.innerText(), /next bet: \$10\.00 on Red\./);
    await page.reload();
    await page.waitForSelector('.roulette-layout');
    assert.match(await tableText(), /6 spins, 5 on plan/);
    assert.match(await nextBet.innerText(), /next bet: \$10\.00 on Red\./);
    // Back to a pattern plan: the bet builder's pattern returns.
    await page.getByRole('group', { name: 'Plan type' }).getByRole('button', { name: 'A pattern of bets' }).click();
    assert.match(await tableText(), /\$23\.00 a spin on a double zero wheel/);
    assert.equal(await page.getByRole('status', { name: "The plan's next bet" }).count(), 0);
    // A system on two dozens at once: both boxes are bet for you. The wheel still lands on 2, which loses both.
    await page.evaluate(() => {
      localStorage.setItem('crb.v1.roulette.systems', JSON.stringify({ betId: 'dozen:2+dozen:3', stopPercent: 0, chaseLimit: 0 }));
      localStorage.setItem('crb.v1.roulette.table', JSON.stringify({ limits: { lossLimit: 0, winGoal: 0, spins: 0 } }));
    });
    await page.reload();
    await page.waitForSelector('.roulette-layout');
    // The reload dropped the pinned wheel, so pin it again.
    await page.evaluate(() => { Math.random = () => 3.5 / 38; });
    await page.getByRole('group', { name: 'Plan type' }).getByRole('button', { name: 'A betting system' }).click();
    assert.equal(await page.getByLabel('System to follow').locator('option').count(), 6);
    await page.getByLabel('System to follow').selectOption('martingale');
    assert.match(await tableText(), /\$5\.00 base on each box \(2nd and 3rd dozens, \$10\.00 a spin\), \$500\.00 maximum a box/);
    assert.match(await tableText(), /a win brings in one base bet and a loss costs two/);
    assert.match(await nextBet.innerText(), /next bet: \$5\.00 on each box \(2nd and 3rd dozens\), \$10\.00 in all\./);
    assert.equal(await score('Bet this spin'), '$10.00');
    for (const [each, all] of [['15', '30'], ['45', '90']]) {
      await spinButton.click();
      assert.match(await page.locator('.roll-result').innerText(), /On plan/);
      assert.match(await nextBet.innerText(), new RegExp(`next bet: \\$${each}\\.00 on each box \\(2nd and 3rd dozens\\), \\$${all}\\.00 in all\\.`));
      assert.equal(await score('Bet this spin'), `$${all}.00`);
    }
    await shot('roulette-table-pair');
    // After $130 lost, $270 is called for and $70 is left: the run is abandoned.
    await spinButton.click();
    assert.equal(await score('Bankroll'), '$70.00');
    assert.match(await nextBet.innerText(), /next bet: \$5\.00 on each box[\s\S]*that run is abandoned and it restarts at the base bet/);
    await page.reload();
    await page.waitForSelector('.roulette-layout');
    step('roulette: practice table follows a betting system on one bet and on two dozens, abandons a run it cannot cover, flags added chips');

    // Roulette payout drills: each drill asks its own kind of question, marks it and explains it.
    await page.evaluate(() => localStorage.removeItem('crb.v1.trainer.roulette-drills'));
    await page.goto(URL + '#/roulette-drills');
    await page.waitForSelector('.drill-prompt');
    const drillPick = (name) => page.getByRole('group', { name: 'Drill' }).getByRole('button', { name, exact: true }).click();
    const prompt = () => page.locator('.drill-prompt').innerText();
    await drillPick('What it wins');
    let asked = /^You have \$([\d.]+) on (.+) and it wins\. What does it win, not counting your bet\?$/.exec(await prompt());
    assert.ok(asked, await prompt());
    assert.equal(await page.locator('.drill-options .option').count(), 4);
    await page.locator('.drill-options .option').first().click();
    assert.match(await page.locator('.grade-box').innerText(), /Correct|Not quite/);
    const paid = /pays (\d+) to 1: \$[\d.]+ × \d+ = \$([\d,.]+)\./.exec(await page.locator('.drill-explain').innerText());
    assert.ok(paid);
    assert.equal(Number(paid[2].replace(/,/g, '')), Number(asked[1]) * Number(paid[1]));
    assert.match(await page.locator('.drill-options .option.right').innerText(), new RegExp(`^\\$${paid[2].replace('.', '\\.')} ✓$`));
    await page.getByRole('button', { name: 'Next question' }).click();
    await drillPick('What comes back');
    assert.match(await prompt(), /How much comes back in total, counting your bet\?$/);
    await page.locator('.drill-options .option').last().click();
    assert.match(await page.locator('.drill-explain').innerText(), /in total\. Written “for 1”, this bet pays \d+ for 1\./);
    await drillPick('A whole spin');
    assert.match(await prompt(), /^You have \$.+ and \$.+\. The ball lands on \d+\. What is the spin's result\?$/);
    await page.locator('.drill-options .option').first().click();
    assert.match(await page.locator('.drill-explain').innerText(), /(won|lost) \$[\s\S]*: (\+|−)?\$[\d,.]+\.$/);
    await shot('roulette-drill');
    assert.equal(await page.locator('.scores div', { hasText: 'Answered' }).locator('strong').innerText(), '3');
    await page.reload();
    await page.waitForSelector('.drill-prompt');
    assert.equal(await page.locator('.scores div', { hasText: 'Answered' }).locator('strong').innerText(), '3');
    assert.match(await tableText(), /Questions use your wheel and its payouts: double zero/);
    step('roulette: payout drills ask, mark and explain; the score survives a reload');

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
    await page.goto(URL + '#/planner');
    await page.waitForSelector('.plan-grid');
    await page.goto(URL + '#/sessions');
    await page.waitForSelector('text=Export all data');
    assert.match(await page.locator('.card', { hasText: 'Sessions (2)' }).innerText(), /Sessions \(2\)/i);
    await page.goto(URL + '#/planner-help');
    await page.waitForSelector('.formula');
    await page.goto(URL + '#/craps');
    await page.waitForSelector('.bet-row');
    await page.goto(URL + '#/craps-plan');
    await page.waitForSelector('.strategy');
    await page.goto(URL + '#/craps-drills');
    await page.waitForSelector('.drill-prompt');
    await page.goto(URL + '#/craps-table');
    await page.waitForSelector('.puck');
    await page.goto(URL + '#/craps-systems');
    await page.waitForSelector('[data-system=odds]');
    await page.goto(URL + '#/craps-help');
    await page.waitForSelector('text=What is left out, and why');
    await page.goto(URL + '#/roulette');
    await page.waitForSelector('.roulette-layout');
    await page.goto(URL + '#/roulette-table');
    await page.waitForSelector('.roulette-layout');
    await page.goto(URL + '#/roulette-systems');
    await page.waitForSelector('[data-system=martingale]');
    await page.goto(URL + '#/roulette-drills');
    await page.waitForSelector('.drill-prompt');
    await page.goto(URL + '#/roulette-help');
    await page.waitForSelector('text=What to check on a machine');
    step('works offline after first load (home, detail, trainer, state check, planner and its log)');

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
