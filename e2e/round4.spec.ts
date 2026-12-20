import { test, expect } from '@playwright/test';
import { shots, freshStart, openFromMenu, tap, devTeam } from './helpers';

test('playbook: build an active set, a play drawn on the map, its name in the viewer', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);
  await devTeam(page);
  // a fifth slot from the track, and one more play in the book to add
  await page.evaluate(async () => {
    const fs = (window as any).__fs; await fs.track(60);
    const w = fs.app.w; const o = w.orgs[w.userOrgId];
    o.book.owned.push('kiln.atk.split-A'); o.book.fam['kiln.atk.split-A'] = 0.3;
  });
  await openFromMenu(page, 'm-playbook');
  await tap(page, '[data-act="pbMap"][data-arg="kiln"]');
  const before = await page.locator('[data-testid="pb-active"] .play-row').count();
  await tap(page, '[data-testid="play-kiln.atk.split-A"] [data-act="pbAdd"]');
  await expect(page.locator('[data-testid="pb-active"] .play-row')).toHaveCount(before + 1);
  await page.screenshot({ path: `screenshots/${dir}/r4-playbook.png`, fullPage: true });
  // the play's detail, then the play itself in the viewer
  await tap(page, '[data-testid="play-kiln.atk.split-A"] [data-act="pbInfo"]');
  await expect(page.locator('[data-testid="play-detail"]')).toContainText('Beaten by');
  await page.screenshot({ path: `screenshots/${dir}/r4-play-detail.png` });
  await tap(page, '[data-testid="play-watch"]');
  await expect(page.locator('#cv')).toBeVisible();
  await expect(page.locator('[data-testid="round-play"]')).toContainText('A split');
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `screenshots/${dir}/r4-play-on-map.png` });
  expect(errors).toEqual([]);
});
