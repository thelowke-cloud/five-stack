import { test, expect } from '@playwright/test';
import { shots, clearOverlays, freshStart, openFromMenu, tap } from './helpers';

test('ranked: one choice (play styles), Play it, half-time plan, clutch card, growth and review, reaction drill', async ({ page }, info) => {
  const dir = shots(info.project.name);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await freshStart(page);

  // round 5b: one choice before a game. A new player sees two play-style cards, one suggested and selected, no Details
  const fits = async () => page.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, cards: Math.round(document.querySelector('.style-grid')!.getBoundingClientRect().bottom), bar: Math.round(document.querySelector('.go-bar')!.getBoundingClientRect().top) }));
  await openFromMenu(page, 'm-ranked');
  await tap(page, '[data-testid="ranked-setup"]');
  await expect(page.locator('[data-testid="lobby-line"]')).toContainText('lobby');
  await expect(page.locator('.style-card')).toHaveCount(2);
  await expect(page.locator('[data-testid="suggested"]')).toHaveCount(1);
  await expect(page.locator('.style-card.on [data-testid="suggested"]')).toHaveCount(1);   // preselected the first time
  await expect(page.locator('.style-card.on [data-testid="card-agent"]')).toContainText('Agent:');
  await expect(page.locator('[data-testid="plan-details"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="go-bar"]')).toBeInViewport();
  let m = await fits();
  console.log('plan page (new) at', info.project.name, JSON.stringify(m));
  if (info.project.name === 'phone-360') expect(m.sh <= m.ih + 1 && m.cards <= m.bar + 1).toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `screenshots/${dir}/r5b-plan-new.png` });
  // pick Carry and play one on Autopilot: one tap from the page to the result
  await page.click('[data-testid="style-carry"]');
  await page.click('[data-testid="q-auto"]');
  await expect(page.locator('.headline')).toBeVisible();
  await expect(page.locator('[data-testid="plan-line"]')).toContainText('Carry:');
  await tap(page, '[data-testid="result-done"]');
  // a returning player: the last style is preselected, the suggestion only marked; one tap starts the game
  await openFromMenu(page, 'm-ranked');
  await tap(page, '[data-testid="ranked-setup"]');
  await expect(page.locator('[data-testid="style-carry"]')).toHaveClass(/on/);
  await page.click('[data-testid="q-auto"]');
  await expect(page.locator('.headline')).toBeVisible();
  await tap(page, '[data-testid="result-done"]');

  // later: Safe and Lurk from the track, and Details once all four styles have been played
  await page.evaluate(async () => { const fs = (window as any).__fs; await fs.track(400); fs.app.w.solo.stylesSeen = ['carry', 'team', 'safe', 'lurk']; await fs.track(1); });
  await openFromMenu(page, 'm-ranked');
  await tap(page, '[data-testid="ranked-setup"]');
  await expect(page.locator('.style-card')).toHaveCount(4);
  await expect(page.locator('[data-testid="plan-details"]')).toBeVisible();
  m = await fits();
  console.log('plan page (later) at', info.project.name, JSON.stringify(m));
  if (info.project.name === 'phone-360') expect(m.sh <= m.ih + 1 && m.cards <= m.bar + 1).toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `screenshots/${dir}/r5b-plan-later.png` });
  // Details: the individual options; changing one makes a Custom card, which can be saved with a name
  await page.click('[data-testid="plan-details"]');
  await page.click('[data-testid="opt-risk"]');
  await page.click('[data-testid="plan-risk-safe"]');
  await expect(page.locator('[data-testid="details-sheet"]')).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/r5b-plan-details.png` });
  await page.fill('#customName', 'Quiet carry');
  await page.click('[data-testid="save-custom"]');
  await expect(page.locator('[data-testid="style-custom"]')).toContainText('Quiet carry');
  await expect(page.locator('[data-testid="style-custom"]')).toHaveClass(/on/);
  await page.click('[data-testid="style-team"]');
  await page.click('[data-testid="q-play"]');
  await expect(page.locator('#cv')).toBeVisible();

  // half-time plan change: the sheet, then gone, the plan applies from round 13
  await page.click('[data-testid="call-plan"]');
  await expect(page.locator('[data-testid="half-plan"]')).toBeVisible();
  await page.click('[data-testid="half-plan"] [data-testid="plan-half.risk-safe"]');
  await expect(page.locator('[data-testid="half-plan"] [data-testid="plan-half.risk-safe"]')).toHaveClass(/on/);
  await page.screenshot({ path: `screenshots/${dir}/r3-halftime-plan.png` });
  await page.click('[data-act="lplanApply"]');
  await expect(page.locator('[data-testid="half-plan"]')).toHaveCount(0);
  const planNow = await page.evaluate(async () => (await (window as any).__fs.live())?.plan?.risk);
  expect(planNow).toBe('safe');

  // a clutch card: jump to a round where your player ends up alone against two or more
  const found = await page.evaluate(async () => {
    const L = await (window as any).__fs.live();
    const idx = L.res.maps[0].rounds.findIndex((r: any) => r.clutchT !== undefined && r.events);
    if (idx < 0) return false;
    L.roundIdx = idx; (window as any).__fs.app.render();
    await new Promise((r) => setTimeout(r, 300));
    const L2 = await (window as any).__fs.live();
    L2.player.seekSim(L2.res.maps[0].rounds[idx].clutchT - 0.3); L2.player.play(1);
    return true;
  });
  if (found) {
    await expect(page.locator('[data-testid="clutch"]')).toBeVisible({ timeout: 8000 });
    await page.screenshot({ path: `screenshots/${dir}/r3-clutch.png` });
    await page.click('[data-testid="clutch-fight"]');
    await expect(page.locator('[data-testid="clutch"]')).toHaveCount(0, { timeout: 8000 });
  }

  // finish: the result shows what the plan did and the bars it moved, each with a reason
  await page.click('button[data-act="linstant"]');
  await clearOverlays(page);
  // round 5: the result is compact; the plan's lines and the smaller gains are behind "More"
  await expect(page.locator('[data-testid="growth"] .growth-row').first()).toBeVisible();
  await page.click('[data-testid="growth-more"] summary');
  await expect(page.locator('[data-testid="plan-result"]')).toBeVisible();
  expect(await page.locator('[data-testid="growth"] .gr-why').count()).toBeGreaterThan(2);
  await expect(page.locator('[data-testid="next-unlock"]')).toBeVisible();
  await expect(page.locator('[data-testid="result-done"]')).toBeInViewport();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `screenshots/${dir}/r3-result-growth.png`, fullPage: true });

  // the review: one pick, a gain, then the round replays
  await tap(page, '[data-testid="review-open"]');
  await expect(page.locator('button[data-act="reviewPick"]').first()).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/r3-review.png`, fullPage: true });
  await page.locator('button[data-act="reviewPick"]').first().click();
  await expect(page.locator('#cv')).toBeVisible();
  await page.click('button[data-act="linstant"]');

  // the reaction drill: five taps on lime
  await openFromMenu(page, 'm-train');
  await tap(page, 'button[data-act="open"][data-arg="reaction"]');
  for (let i = 0; i < 5; i++) {
    await page.click('[data-testid="rx-pad"]');
    await expect(page.locator('.rx-pad.go')).toBeVisible({ timeout: 5000 });
    await page.click('[data-testid="rx-pad"]');
  }
  await expect(page.locator('button[data-act="rxAgain"]')).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/r3-reaction.png`, fullPage: true });

  // drills are instant
  await openFromMenu(page, 'm-train');
  await page.click('[data-testid="drill-aim"]');
  await expect(page.locator('#toast')).toContainText('Aim');
  await page.screenshot({ path: `screenshots/${dir}/r3-train.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('the unlock track: reveals with a button that goes there, and the menu grows', async ({ page }, info) => {
  const dir = shots(info.project.name);
  await freshStart(page);
  // the first menu after its entry animation: the open buttons are bright, the locked ones dim with a condition
  await page.waitForTimeout(1200);
  const looks = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.menu-item')].map((e) => [e.getAttribute('data-testid'), +getComputedStyle(e).opacity])));
  for (const id of ['m-ranked', 'm-train', 'm-player']) expect(looks[id], id).toBe(1);
  expect(looks['m-pugs']).toBeLessThan(0.7);
  // Pick-up games and Tryouts start locked, with their condition on the menu
  await expect(page.locator('[data-testid="m-pugs"]')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-testid="m-pugs"] .mi-status')).toContainText('In about');   // round 5b: short enough for the tile
  await expect(page.locator('[data-testid="unlock-strip"] .us-item')).toHaveCount(1);   // round 5: one line on the menu
  await page.screenshot({ path: `screenshots/${dir}/r3-menu-new.png`, fullPage: true });
  // a few Autopilot games: the Safe play style opens with a reveal
  await openFromMenu(page, 'm-ranked');
  let safe = false;
  for (let i = 0; i < 5 && !safe; i++) {
    await tap(page, '[data-testid="ranked-again"]');
    await expect(page.locator('.headline')).toBeVisible();
    // moments come one at a time over the result (placements, other unlocks): step through them to the Safe reveal
    for (let k = 0; k < 6; k++) {
      await page.waitForTimeout(400);
      if (await page.locator('.moment:has-text("Safe") [data-testid="unlock-go"]').count()) { safe = true; break; }
      const mo = page.locator('.moment'); if (!(await mo.count())) break;
      await mo.first().click().catch(() => {});
    }
    if (safe) break;
    await tap(page, '[data-testid="result-done"]');
  }
  await expect(page.locator('.moment:has-text("Safe") [data-testid="unlock-go"]')).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/r3-unlock-reveal.png` });
  await page.click('[data-testid="unlock-go"]');
  await expect(page.locator('[data-testid="q-auto"]')).toBeVisible();
  await expect(page.locator('[data-testid="style-safe"]')).toBeVisible();
});
