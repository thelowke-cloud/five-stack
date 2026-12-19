import { test, expect } from '@playwright/test';
import { shots, freshStart, openFromMenu, tap, clearOverlays } from './helpers';

test('perception: reaction on the player page, cones and a sound ring, team view, positioning counts', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);
  // the player page shows reaction time
  await openFromMenu(page, 'm-player');
  await expect(page.locator('[data-testid="player-react"]')).toContainText('ms');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `screenshots/${dir}/p4-player-reaction.png`, fullPage: true });
  // open the viewer options on the track, show every cone
  await page.evaluate(async () => { await (window as any).__fs.track(400); });
  await openFromMenu(page, 'm-settings');
  await page.click('[data-testid="set-cones-all"]');
  // play a ranked game live
  await openFromMenu(page, 'm-ranked');
  await tap(page, '[data-testid="ranked-setup"]');
  await page.click('[data-testid="q-play"]');
  await expect(page.locator('#cv')).toBeVisible();
  // find a round with a sound ring that changed something, and go to that moment
  const at = await page.evaluate(async () => {
    const L = await (window as any).__fs.live();
    for (let ri = 0; ri < L.res.maps[0].rounds.length; ri++) {
      const r = L.res.maps[0].rounds[ri];
      if (!r.events) continue;
      const heard = r.events.find((e: any) => e.k === 'heard');
      if (heard) return { ri, t: heard.t + 0.25 };
    }
    return null;
  });
  expect(at).not.toBeNull();
  await page.evaluate(async (a) => { const L = await (window as any).__fs.live(); L.roundIdx = a!.ri; (window as any).__fs.app.render(); }, at);
  await page.waitForTimeout(400);
  await page.evaluate(async (a) => { const L = await (window as any).__fs.live(); L.player.pause(); L.speed = 0; L.player.seekSim(a!.t); }, at);
  await page.waitForTimeout(300);
  await page.locator('.mapbox').screenshot({ path: `screenshots/${dir}/p4-caster-cones-ring.png` });
  // the same moment in team view
  await page.click('[data-testid="view-toggle"]');
  await page.waitForTimeout(300);
  const drawn = await page.evaluate(async () => { const L = await (window as any).__fs.live(); return L.player.renderer.lastTeam; });
  expect(drawn).toBeTruthy();
  await page.locator('.mapbox').screenshot({ path: `screenshots/${dir}/p4-team-view.png` });
  // the result: at most three positioning counts
  await page.click('button[data-act="linstant"]');
  await clearOverlays(page);
  await expect(page.locator('.headline')).toBeVisible();
  const chips = await page.locator('[data-testid="positioning"] .chip').count();
  expect(chips).toBeLessThanOrEqual(3);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `screenshots/${dir}/p4-result-positioning.png`, fullPage: true });
  expect(errors).toEqual([]);
});
