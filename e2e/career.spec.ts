import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const shots = (p: string) => { mkdirSync(`screenshots/${p}`, { recursive: true }); return p; };

async function clearOverlays(page: Page) {
  for (let i = 0; i < 12; i++) {
    const m = page.locator('.moment');
    if (await m.count()) { await m.first().click(); continue; }
    const c = page.locator('.sheet .choice');
    if (await c.count()) { await c.first().click(); continue; }
    break;
  }
}

test('new save: solo stage, form a team, first team match, 8 hours away', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('five-stack'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }); });
  await page.reload();
  await page.screenshot({ path: `screenshots/${dir}/00-welcome.png` });
  await page.fill('#handle', 'tester');
  await page.click('text=Start in solo queue');
  await expect(page.locator('text=Play ranked')).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/01-solo-home.png` });

  // the solo stage: ranked, drills, tryouts, until a team can be formed
  let games = 0, watched = false;
  for (let i = 0; i < 200 && games < 150; i++) {
    await clearOverlays(page);
    if (await page.locator('.headline').count()) { await page.click('text=Done'); continue; }
    if (await page.locator('[data-view="live"]').count()) { await page.click('button[data-act="linstant"]'); continue; }
    if (await page.locator('button:has-text("Form your team"):not([disabled])').count()) break;
    const go = page.locator('button[data-act="tryout"]');
    if (await go.count()) { await go.first().click(); continue; }
    const drill = page.locator('button[data-act="train"]');
    if (await drill.count()) await drill.nth(i % 2).click();
    const play = page.locator('button[data-act="ranked"]:not([disabled])');
    if (await play.count()) {
      await play.first().click();
      await expect(page.locator('#cv')).toBeVisible();
      if (!watched) { await page.waitForTimeout(2500); await page.screenshot({ path: `screenshots/${dir}/02-ranked-live.png` }); watched = true; }
      await page.click('button[data-act="linstant"]');
      await clearOverlays(page);
      await expect(page.locator('.headline')).toBeVisible();
      if (games === 0) await page.screenshot({ path: `screenshots/${dir}/03-ranked-result.png`, fullPage: true });
      await clearOverlays(page);
      await page.click('text=Done');
      games++;
    } else {
      await page.evaluate(() => (window as any).__fs.away(2));
    }
  }
  await clearOverlays(page);
  if (await page.locator('.headline').count()) await page.click('text=Done');
  await clearOverlays(page);
  await page.screenshot({ path: `screenshots/${dir}/04-solo-ready.png`, fullPage: true });
  await page.click('button:has-text("Form your team")');
  await page.fill('#orgName', 'Test Five');
  await page.fill('#orgTag', 'TFV');
  const contacts = page.locator('[data-act="pickContact"]');
  for (let k = 0; k < 4; k++) await contacts.nth(k).click();
  await page.screenshot({ path: `screenshots/${dir}/05-form-team.png`, fullPage: true });
  await page.click('text=Register in Open');
  await clearOverlays(page);
  await expect(page.locator('[data-testid="next-match"]').or(page.getByText('No fixture yet'))).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/06-team-home.png`, fullPage: true });

  // wait for the first team match and watch it
  let played = false;
  for (let i = 0; i < 40 && !played; i++) {
    await clearOverlays(page);
    const watch = page.locator('button[data-act="watchMatch"]');
    if (await watch.count()) {
      await watch.first().click();
      await expect(page.locator('#cv')).toBeVisible();
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `screenshots/${dir}/07-team-live.png` });
      await page.click('button[data-act="lcall"][data-arg="pace"]');
      await page.waitForTimeout(500);
      await page.click('button[data-act="linstant"]');
      await expect(page.locator('.headline')).toBeVisible();
      await page.screenshot({ path: `screenshots/${dir}/08-team-result.png`, fullPage: true });
      await clearOverlays(page);
      await page.click('text=Done');
      played = true;
      break;
    }
    const before = await page.evaluate(() => (window as any).__fs.app.w.stats.gamesPlayed);
    await page.evaluate(() => (window as any).__fs.away(3));
    const after = await page.evaluate(() => (window as any).__fs.app.w.stats.gamesPlayed);
    if (after > before) {
      // played on standing orders while away: watch the replay instead
      played = true;
      await clearOverlays(page);
      await page.click('.tab:has-text("Home")');
      await clearOverlays(page);
      await page.locator('[data-testid="last-match"] button[data-act="watchDetail"]').click();
      await expect(page.locator('#cv')).toBeVisible();
      await page.waitForTimeout(3000);
      await page.screenshot({ path: `screenshots/${dir}/07-team-live.png` });
      await page.click('button[data-act="linstant"]');
      await clearOverlays(page);
      if (!(await page.locator('.headline').count())) await page.locator('[data-testid="last-match"] button:has-text("Result")').click();
      await expect(page.locator('.headline')).toBeVisible();
      await page.screenshot({ path: `screenshots/${dir}/08-team-result.png`, fullPage: true });
      await page.click('text=Done');
    }
  }
  expect(played).toBe(true);
  await clearOverlays(page);

  // every tab
  for (const [i, tab] of ['Squad', 'Scout', 'Compete', 'Org'].entries()) {
    await page.click(`.tab:has-text("${tab}")`);
    await clearOverlays(page);
    await page.screenshot({ path: `screenshots/${dir}/1${i}-${tab.toLowerCase()}.png`, fullPage: true });
  }
  await page.click('.tab:has-text("Squad")');
  await page.locator('[data-testid="roster-row"] .main').nth(1).click();
  await page.screenshot({ path: `screenshots/${dir}/14-player.png`, fullPage: true });
  await page.click('[data-act="back"]');
  await page.click('.tab:has-text("Scout")');
  await page.selectOption('select[data-change="sendScout"]', { index: 1 });
  await page.evaluate(() => (window as any).__fs.away(6));
  await clearOverlays(page);
  await page.click('.tab:has-text("Scout")');
  const rep = page.locator('[data-arg^="report|"]');
  if (await rep.count()) { await rep.first().click(); await page.screenshot({ path: `screenshots/${dir}/15-scout-report.png`, fullPage: true }); await page.click('[data-act="back"]'); }
  await page.click('.tab:has-text("Compete")');
  const comp = page.locator('[data-arg^="comp|"]');
  if (await comp.count()) { await comp.first().click(); await page.screenshot({ path: `screenshots/${dir}/16-competition.png`, fullPage: true }); await page.click('[data-act="back"]'); }

  // close and reopen after 8 hours away
  await page.click('.tab:has-text("Home")');
  const weekBefore = await page.evaluate(() => (window as any).__fs.app.w.week);
  const feedBefore = await page.evaluate(() => (window as any).__fs.app.w.feed.length);
  // close the app, then open it again eight hours later
  await page.evaluate(() => (window as any).__fs.app.flushSave());
  await page.waitForTimeout(300);
  await page.goto('about:blank');
  await page.addInitScript((ms) => {
    if (location.origin === 'null' || sessionStorage.getItem('fs.shifted')) return;
    localStorage.setItem('fs.clockOffset', String(Number(localStorage.getItem('fs.clockOffset') ?? 0) + ms));
    sessionStorage.setItem('fs.shifted', '1');
  }, 8 * 3600_000);
  await page.goto('/');
  await expect(page.locator('.top h1')).toBeVisible();
  const weekAfter = await page.evaluate(() => (window as any).__fs.app.w.week);
  const feedAfter = await page.evaluate(() => (window as any).__fs.app.w.feed.length);
  expect(weekAfter).toBeGreaterThan(weekBefore);
  expect(feedAfter).toBeGreaterThan(feedBefore);
  await page.screenshot({ path: `screenshots/${dir}/20-after-8h.png`, fullPage: true });
  // the feed says what happened while away
  const moments = page.locator('.moment'); if (await moments.count()) await page.screenshot({ path: `screenshots/${dir}/21-moment.png` });
  const card = page.locator('.sheet .drama'); if (await card.count()) await page.screenshot({ path: `screenshots/${dir}/22-drama-card.png` });
  await clearOverlays(page);
  await expect(page.locator('text=While you were away')).toBeVisible();
  expect(errors).toEqual([]);
});
