import { test, expect } from '@playwright/test';
import { shots, freshStart, openFromMenu, tap, devTeam, clearOverlays } from './helpers';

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

test('a stage event: lineup with fatigue, a starter rested, the sixth player on one map, an interactive veto, the stage viewer, the bracket path', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);
  await devTeam(page);
  // a sixth player, and some tired legs
  await page.evaluate(async () => {
    const fs = (window as any).__fs; const w = fs.app.w; const o = w.orgs[w.userOrgId];
    const fa = Object.values(w.players).filter((p: any) => !p.contract && !p.retired && !p.isUser).sort((a: any, b: any) => b.rr - a.rr)[20] as any;
    fa.contract = { orgId: o.id, wage: 500, untilWeek: w.week + 30, buyout: 3000 }; fa.joinedWeek = w.week - 4; o.roster.push(fa.id);
    for (const id of o.roster.slice(0, 5)) w.players[id].fatigue = 35;
    w.players[o.roster[1]].fatigue = 72; w.players[o.roster[1]].wrist = 45;
    await fs.devStage();
  });
  await openFromMenu(page, 'm-next');
  // lineup: rest the tired starter, a specialist on one map
  await tap(page, '[data-testid="lineup-open"]');
  await expect(page.locator('[data-testid="lineup"]')).toBeVisible();
  const tired = await page.evaluate(() => { const w = (window as any).__fs.app.w; return w.orgs[w.userOrgId].roster[1]; });
  await tap(page, `[data-testid="lu-rest-${tired}"]`);
  await page.selectOption('[data-testid="lu-sub-kiln"]', { index: 1 });
  await page.screenshot({ path: `screenshots/${dir}/r4-lineup.png`, fullPage: true });
  await tap(page, '[data-testid="lu-save"]');
  // the veto, one tap at a time
  await tap(page, '[data-testid="veto-open"]');
  await expect(page.locator('[data-testid="veto"]')).toBeVisible();
  await page.locator('[data-act="vetoTap"]:not([disabled])').first().click(); await page.waitForTimeout(150);
  await page.screenshot({ path: `screenshots/${dir}/r4-veto.png`, fullPage: true });
  await page.locator('[data-act="vetoTap"]:not([disabled])').first().click(); await page.waitForTimeout(150);
  await tap(page, '[data-testid="veto-lock"]');
  // the match on stage
  await page.evaluate(async () => { await (window as any).__fs.away(1); });
  // (a "leave the app?" sheet can come up from the back path while pages settle: answer it Stay)
  await page.waitForTimeout(400);
  await page.evaluate(() => { const a = (window as any).__fs.app; a.confirm = null; a.goMenu(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const a = (window as any).__fs.app; a.confirm = null; a.render(); });
  await page.click('[data-testid="m-next"]');
  await page.waitForTimeout(300);
  await tap(page, 'button[data-act="watchMatch"]');
  await expect(page.locator('[data-testid="stage-bar"]')).toBeVisible();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `screenshots/${dir}/r4-stage.png` });
  await page.click('button[data-act="linstant"]');
  await page.waitForTimeout(500);
  // the bracket: your path, your next opponent one tap away
  await page.evaluate(async () => { const fs = (window as any).__fs; await fs.away(2); });
  const cid = await page.evaluate(() => { const w = (window as any).__fs.app.w; return (Object.values(w.comps).find((c: any) => c.name === 'Harbour Invitational' && c.lan) as any).id; });
  await page.evaluate((id) => { (window as any).__fs.app.push('comp', id); }, cid);
  await page.waitForTimeout(900);
  await clearOverlays(page);
  await expect(page.locator('[data-testid="bracket-path"]').first()).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `screenshots/${dir}/r4-bracket.png`, fullPage: true });
  expect(errors).toEqual([]);
});
