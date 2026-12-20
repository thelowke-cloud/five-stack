import { test, expect } from '@playwright/test';
import { shots, freshStart, devTeam, openFromMenu, away, tap, toMenu } from './helpers';

test('world rankings, stats hub, awards, records, replays, head to head', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);
  await page.screenshot({ path: `screenshots/${dir}/r3-menu-solo.png`, fullPage: true });
  await devTeam(page);
  await away(page, 30);
  await page.evaluate(() => { const a = (window as any).__fs.app; for (const m of a.w.moments) m.seen = true; a.render(); });
  await toMenu(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screenshots/${dir}/r3-menu-team.png`, fullPage: true });
  await openFromMenu(page, 'm-compete');
  await tap(page, '[data-testid="h-rankings"]');
  await expect(page.locator('[data-testid="rankings"] .rank-row').first()).toBeVisible();
  expect(await page.locator('[data-testid="rankings"] .mv.up, [data-testid="rankings"] .mv.down').count()).toBeGreaterThan(0);
  await expect(page.locator('.rank-row.you')).toHaveCount(1);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screenshots/${dir}/r3-rankings.png`, fullPage: true });
  await page.click('[data-testid="rank-players"]');
  await expect(page.locator('[data-testid="player-rankings"] .rank-row').first()).toBeVisible();
  await expect(page.locator('[data-testid="player-rankings"] .rank-row.you').first()).toBeVisible();
  await openFromMenu(page, 'm-compete');
  await tap(page, '[data-testid="h-stats"]');
  await expect(page.locator('[data-testid="stats-maps"]')).toBeVisible();
  await expect(page.locator('[data-testid="heatmap"] svg.heat')).toBeVisible();
  await expect(page.locator('[data-testid="radar"] svg.radar')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screenshots/${dir}/r3-stats-hub.png`, fullPage: true });
  await openFromMenu(page, 'm-compete');
  await tap(page, '[data-testid="h-records"]');
  await expect(page.locator('[data-testid="records"] .kv').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screenshots/${dir}/r3-records.png`, fullPage: true });
  // pin a key round from the last result, then play it from the archive
  await openFromMenu(page, 'm-next');
  const res = page.locator('[data-testid="last-match"] button:has-text("Result")');
  if (await res.count()) {
    await res.click();
    // round 5: key rounds sit in a collapsed panel on the result screen
    const kr = page.locator('[data-testid="key-rounds"] summary');
    if (await kr.count()) { await kr.click(); await page.waitForTimeout(150); }
    const pin = page.locator('button[data-act="pin"]:not([disabled])');
    if (await pin.count()) {
      await pin.first().click();
      await openFromMenu(page, 'm-compete');
      await tap(page, '[data-testid="h-replays"]');
      await expect(page.locator('[data-testid="replays"] .li')).toHaveCount(1);
      await page.locator('[data-testid="replays"] button:has-text("Play")').click();
      await expect(page.locator('#cv')).toBeVisible();
    }
  }
  // a season ends: awards
  await away(page, 7 * 24);
  // a week away queues many moments (trophies, unlocks): see them all at once
  await page.evaluate(() => { const a = (window as any).__fs.app; for (const m of a.w.moments) m.seen = true; a.w.cards = []; a.render(); });
  await openFromMenu(page, 'm-compete');
  await tap(page, '[data-testid="h-awards"]');
  await expect(page.locator('[data-testid="awards"]').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `screenshots/${dir}/r3-awards.png`, fullPage: true });
  expect(errors).toEqual([]);
});
