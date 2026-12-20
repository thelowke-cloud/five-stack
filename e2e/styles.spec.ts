import { test, expect } from '@playwright/test';
import { shots, freshStart, devTeam, openFromMenu, tap, clearOverlays } from './helpers';

// Round 5b: your own plan in team matches uses the same play-style cards, the job limited to your role.
test('team matches: the same play-style cards, the job your role gives you', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);
  await devTeam(page);
  await page.evaluate(async () => { const fs = (window as any).__fs; await fs.track(400); });
  await clearOverlays(page);
  await openFromMenu(page, 'm-next');
  await tap(page, '[data-testid="team-plan-open"]');
  await expect(page.locator('[data-testid="team-role"]')).toBeVisible();
  await expect(page.locator('.style-card').first()).toBeVisible();
  await page.click('[data-testid="style-safe"]');
  await expect(page.locator('[data-testid="style-safe"]')).toHaveClass(/on/);
  const chosen = await page.evaluate(() => (window as any).__fs.app.w.solo.teamStyle);
  expect(chosen).toBe('safe');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `screenshots/${dir}/r5b-team-plan.png` });
  expect(errors).toEqual([]);
});
