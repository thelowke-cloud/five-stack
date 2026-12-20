import { test, expect } from '@playwright/test';
import { shots, clearOverlays, freshStart, toMenu, openFromMenu, away, tap } from './helpers';

test('new save: title, solo stage, form a team, first team match, a week of real time changes nothing, sleep', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('five-stack'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }); });
  await page.reload();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `screenshots/${dir}/00-title.png` });
  await freshStart(page);
  await page.screenshot({ path: `screenshots/${dir}/01-solo-menu.png` });

  // the solo stage: ranked (the first one set up and played, then "same as last time"), drills, tryouts
  let games = 0, watched = false;
  for (let i = 0; i < 200 && games < 80; i++) {   // a flow test: the climb's pace is measured by the bot careers (PACING.md), not here
    await toMenu(page);
    if (await page.locator('[data-testid="m-form"]:not([aria-disabled="true"])').count()) break;
    const offer = await page.locator('[data-testid="m-tryouts"]:not([aria-disabled="true"]) .dot').count();
    if (offer) { await openFromMenu(page, 'm-tryouts'); const go = page.locator('button[data-act="tryout"]'); if (await go.count()) await go.first().click(); continue; }
    if (await page.locator('[data-testid="m-train"] .dot').count()) { await openFromMenu(page, 'm-train'); await page.locator('button[data-act="train"]').nth(i % 2).click(); continue; }
    await openFromMenu(page, 'm-ranked');
    const focus = await page.evaluate(() => (window as any).__fs.app.w.solo.focus as number);
    // round 5: stop at the tired line and sleep, as the rested policy does (tired games teach less and lose more)
    if (focus < 70) { await page.evaluate(async () => { await (window as any).__fs.sleep(1); }); continue; }
    if (!watched) {
      await tap(page, '[data-testid="ranked-setup"]');
      await expect(page.locator('[data-testid="q-play"]')).toBeVisible();
      await page.screenshot({ path: `screenshots/${dir}/02-plan.png`, fullPage: true });
      await page.click('[data-testid="q-play"]');
      await expect(page.locator('#cv')).toBeVisible();
      await page.waitForTimeout(2500);
      await page.screenshot({ path: `screenshots/${dir}/02-ranked-live.png` });
      watched = true;
      await page.click('button[data-act="linstant"]');
    } else {
      // "same as last time" repeats the last mode: after a played game that is Play it, so finish it at once
      await tap(page, '[data-testid="ranked-again"]');
      await page.waitForSelector('.headline, #cv', { timeout: 8000 });
      if (await page.locator('#cv').count()) await page.click('button[data-act="linstant"]');
    }
    await clearOverlays(page);
    await expect(page.locator('.headline')).toBeVisible();
    if (games === 0) { await expect(page.locator('[data-testid="growth"]')).toBeVisible(); await page.screenshot({ path: `screenshots/${dir}/03-ranked-result.png`, fullPage: true }); }
    await tap(page, 'text=Done');
    games++;
  }
  await toMenu(page);
  // round 5: the climb to Platinum takes about 120 games in the bot careers (practice curve, rank-dependent level);
  // this flow test stops at 80 and, if the rank is not there yet, sets it (contacts come from the games played)
  await page.evaluate(() => { const w = (window as any).__fs.app.w; const me = w.players[w.userPlayerId]; if (me.peakRr < 1200) { me.rr = 1200; me.peakRr = 1200; } (window as any).__fs.app.render(); });
  await page.waitForTimeout(200);
  console.log('solo stage at', info.project.name, JSON.stringify(await page.evaluate(() => { const w = (window as any).__fs.app.w; const me = w.players[w.userPlayerId]; return { rr: me.rr, contacts: w.solo.contacts.length, wins: w.solo.wins, played: w.solo.history.length }; }).catch(() => null)), 'games', games);
  await page.screenshot({ path: `screenshots/${dir}/04-solo-ready.png`, fullPage: true });
  await page.click('[data-testid="m-form"]');
  await page.fill('#orgName', 'Test Five');
  await page.fill('#orgTag', 'TFV');
  const contacts = page.locator('[data-act="pickContact"]');
  for (let k = 0; k < 4; k++) await contacts.nth(k).click();
  await page.screenshot({ path: `screenshots/${dir}/05-form-team.png`, fullPage: true });
  await page.click('text=Register in Open');
  await clearOverlays(page);
  await expect(page.locator('[data-testid="m-next"]')).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/06-team-menu.png`, fullPage: true });

  // wait for the first team match and watch it
  let played = false;
  for (let i = 0; i < 40 && !played; i++) {
    await openFromMenu(page, 'm-next');
    const watch = page.locator('button[data-act="watchMatch"]');
    if (await watch.count()) {
      await watch.first().click();
      await expect(page.locator('#cv')).toBeVisible();
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `screenshots/${dir}/07-team-live.png` });
      await page.click('button[data-act="lcall"][data-arg="pace"]');
      await page.waitForTimeout(500);
      await page.click('button[data-act="linstant"]');
      await clearOverlays(page);
      await expect(page.locator('.headline')).toBeVisible();
      await page.screenshot({ path: `screenshots/${dir}/08-team-result.png`, fullPage: true });
      await tap(page, 'text=Done');
      played = true;
      break;
    }
    const before = await page.evaluate(() => (window as any).__fs.app.w.stats.gamesPlayed);
    await away(page, 3);
    const after = await page.evaluate(() => (window as any).__fs.app.w.stats.gamesPlayed);
    if (after > before) {
      // played on standing orders while away: watch the replay instead
      played = true;
      await openFromMenu(page, 'm-next');
      await page.locator('[data-testid="last-match"] button[data-act="watchDetail"]').click();
      await expect(page.locator('#cv')).toBeVisible();
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `screenshots/${dir}/07-team-live.png` });
      await page.click('button[data-act="linstant"]');
      await clearOverlays(page);
      if (!(await page.locator('.headline').count())) await page.locator('[data-testid="last-match"] button:has-text("Result")').click();
      await expect(page.locator('.headline')).toBeVisible();
      await page.screenshot({ path: `screenshots/${dir}/08-team-result.png`, fullPage: true });
      await tap(page, 'text=Done');
    }
  }
  expect(played).toBe(true);

  // the org opens a little later on the track: shown locked with its condition, then open after a few matches
  await toMenu(page);
  if (await page.locator('[data-testid="m-org"][aria-disabled="true"]').count()) {
    await expect(page.locator('[data-testid="m-org"] .mi-status')).toContainText('In about');   // round 5b: short enough for the tile
    for (let k = 0; k < 6 && await page.locator('[data-testid="m-org"][aria-disabled="true"]').count(); k++) { await away(page, 3); await toMenu(page); }
  }
  // every page from the menu
  for (const [i, id] of ['m-squad', 'm-scout', 'm-compete', 'm-org', 'm-tactics', 'm-news'].entries()) {
    await openFromMenu(page, id);
    await page.screenshot({ path: `screenshots/${dir}/1${i}-${id.slice(2)}.png`, fullPage: true });
  }
  await openFromMenu(page, 'm-squad');
  await page.locator('[data-testid="roster-row"] .main').nth(1).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `screenshots/${dir}/16-player.png`, fullPage: true });
  await openFromMenu(page, 'm-scout');
  await page.selectOption('select[data-change="sendScout"]', { index: 1 });
  await away(page, 6);
  await openFromMenu(page, 'm-scout');
  const rep = page.locator('[data-arg^="report|"]');
  if (await rep.count()) { await rep.first().click(); await page.waitForTimeout(250); await page.screenshot({ path: `screenshots/${dir}/17-scout-report.png`, fullPage: true }); }
  await openFromMenu(page, 'm-compete');
  const comp = page.locator('[data-arg^="comp|"]');
  if (await comp.count()) { await comp.first().click(); await page.waitForTimeout(250); await page.screenshot({ path: `screenshots/${dir}/18-competition.png`, fullPage: true }); }

  // round 5: close the app, move the system clock a week on, open it again: nothing has changed; then Sleep moves a day
  await toMenu(page);
  const before = await page.evaluate(() => { const w = (window as any).__fs.app.w; return { week: w.week, day: w.day, now: w.now, feed: w.feedSeq }; });
  await page.evaluate(() => (window as any).__fs.app.flushSave());
  await page.waitForTimeout(300);
  await page.goto('about:blank');
  await page.clock.install({ time: Date.now() + 7 * 24 * 3600_000 });
  await page.goto('/');
  await expect(page.locator('[data-testid="title"]')).toBeVisible();
  await page.click('[data-testid="t-continue"]');
  await expect(page.locator('[data-testid="menu"]')).toBeVisible();
  const after = await page.evaluate(() => { const w = (window as any).__fs.app.w; return { week: w.week, day: w.day, now: w.now, feed: w.feedSeq }; });
  expect(after).toEqual(before);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `screenshots/${dir}/20-menu-day.png`, fullPage: true });
  await clearOverlays(page);
  await page.evaluate(() => { const a = (window as any).__fs.app; a.confirm = null; a.render(); });
  await page.click('[data-testid="sleep"]');
  // a match today: Sleep asks first ("Autopilot, then sleep")
  await page.waitForSelector('[data-testid="overnight"], [data-act="confirmYes"]', { timeout: 5000 });
  if (await page.locator('[data-act="confirmYes"]').count()) await page.click('[data-act="confirmYes"]');
  await expect(page.locator('[data-testid="overnight"]')).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `screenshots/${dir}/21-overnight.png`, fullPage: true });
  const slept = await page.evaluate(() => (window as any).__fs.app.w.day);
  expect(slept).toBeGreaterThan(before.day ?? 0);
  await clearOverlays(page);   // an unlock can come up overnight
  await page.click('[data-testid="overnight-done"]');
  await expect(page.locator('[data-testid="menu"]')).toBeVisible();
  expect(errors).toEqual([]);
});
