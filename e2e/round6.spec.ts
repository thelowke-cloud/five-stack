import { test, expect } from '@playwright/test';
import { freshStart, devTeam, clearOverlays, shots, tap } from './helpers';

// Round 6: the backer's offer, the business page, a deal with a clause, the shut window, the age limit.
test('an org backs the team, the business page works, and a player signs with a clause', async ({ page }, info) => {
  test.setTimeout(240_000);
  const dir = shots(info.project.name);
  await freshStart(page);
  await devTeam(page);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
  const go = async (kind: string, arg?: string) => { await page.evaluate(([k, a]) => { const app = (window as any).__fs.app; app.goMenu(); app.push(k, a || undefined); }, [kind, arg ?? ''] as const); await page.waitForTimeout(400); };
  const shot = (n: string) => page.screenshot({ path: `screenshots/${dir}/r6-${n}.png`, fullPage: true });

  // independent, then an offer comes in once the team has results
  await go('business');
  await expect(page.locator('[data-testid="backer-none"]')).toBeVisible();
  await page.evaluate(async () => {
    const app = (window as any).__fs.app, w = app.w, o = w.orgs[w.userOrgId];
    o.tier = 'advanced'; o.money = 30000; o.fans = 6000;
    w.players[o.roster[1]].traits = ['streamer'];
    for (let i = 0; i < 40 && !w.cards.some((c: any) => c.key === 'backerOffer'); i++) await (window as any).__fs.sleep(7);
    w.cards = w.cards.filter((c: any) => c.key === 'backerOffer');
    w.moments.forEach((m: any) => { m.seen = true; });
    app.goMenu();
  });
  await expect(page.locator('.sheet .choice')).toHaveCount(2);
  await page.waitForTimeout(400);
  await shot('offer');
  const before = await page.evaluate(() => { const w = (window as any).__fs.app.w; return w.orgs[w.userOrgId].money; });
  await page.locator('.sheet .choice').first().click();
  await expect.poll(() => page.evaluate(() => { const w = (window as any).__fs.app.w; return w.orgs[w.userOrgId].money; })).toBeGreaterThan(before);

  await go('business');
  await expect(page.locator('[data-testid="backer-goal"]')).toContainText('Reach');
  await tap(page, '[data-testid="prizeShare-40"]');
  await expect(page.locator('[data-testid="split"]')).toContainText('lifts morale');
  await tap(page, '[data-testid="contentLevel-1"]');
  await expect(page.locator('[data-testid="content"]')).toContainText('fatigue a week');
  await expect(page.locator('[data-testid="streams"]')).toBeVisible();
  await tap(page, '[data-testid="drop-medium"]');
  await expect(page.locator('[data-testid="drop"]')).toContainText('sold');
  await page.waitForTimeout(2800);
  await shot('business');

  // a free agent with an agent: a clause changes the wage, and signing works
  const pid = await page.evaluate(() => {
    const w = (window as any).__fs.app.w;
    const p = Object.values(w.players).filter((x: any) => !x.contract && !x.retired && !x.isUser && x.traits.includes('mercenary')).sort((a: any, b: any) => a.stats.aim - b.stats.aim)[0] as any;
    return p.id;
  });
  await go('deal', pid);
  await expect(page.locator('[data-testid="deal-agent"]')).toBeVisible();
  const line0 = await page.locator('[data-testid="clause-line"]').textContent();
  await tap(page, '[data-testid="clause-winBonus"]');
  await expect(page.locator('[data-testid="clause-line"]')).not.toHaveText(line0!);
  await shot('deal');
  await tap(page, '[data-testid="deal-sign"]');
  await expect.poll(() => page.evaluate((id) => (window as any).__fs.app.w.players[id].contract?.clause, pid)).toBe('winBonus');

  // a player of another org while the window is shut: the button says why
  const other = await page.evaluate(() => {
    const app = (window as any).__fs.app, w = app.w; w.week = Math.floor(w.week / 56) * 56 + 60;
    const o = Object.values(w.orgs).find((x: any) => !x.isUser && x.tier === 'open') as any;
    w.players[o.roster[0]].birthWeek = w.week - 17 * 56;
    return o.roster[0];
  });
  await page.evaluate(() => { const w = (window as any).__fs.app.w; w.week += 6; });
  await go('deal', other);
  await expect(page.locator('[data-testid="deal-why"]')).toContainText('window shut');
  await go('player', other);
  await expect(page.locator('[data-testid="age-limit"]')).toContainText('days');
  await go('org');
  await expect(page.locator('[data-testid="open-business"]')).toBeVisible();
  await clearOverlays(page);
  expect(errors).toEqual([]);
});
