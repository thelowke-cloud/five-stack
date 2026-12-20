import { test, expect, type Page } from '@playwright/test';
import { shots, clearOverlays, freshStart, devTeam, openFromMenu, toMenu, away, tap } from './helpers';

async function newTeam(page: Page) {
  await freshStart(page);
  await devTeam(page);
}
const rect = async (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, vis: r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' }; }));
const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('live calls change only rounds not yet shown; toasts never cover titles or buttons', async ({ page }, info) => {
  const dir = shots(`round2-${info.project.name}`);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await newTeam(page);
  // a bench player, so the sub call has someone to bring in
  await page.evaluate(() => {
    const w = (window as any).__fs.app.w; const o = w.orgs[w.userOrgId];
    const fa = Object.values(w.players).find((p: any) => !p.contract && !p.retired && !p.isUser) as any;
    fa.contract = { orgId: o.id, wage: 50, untilWeek: w.week + 40, buyout: 500 }; fa.joinedWeek = w.week; o.roster.push(fa.id);
  });
  await page.screenshot({ path: `screenshots/${dir}/menu-track.png`, fullPage: true });
  await expect(page.locator('[data-testid="track-strip"]')).toBeVisible();

  // something to watch: a held match, or a quick cup when nothing is due
  let inLive = false;
  for (let i = 0; i < 30 && !inLive; i++) {
    await openFromMenu(page, 'm-next');
    const watch = page.locator('button[data-act="watchMatch"]');
    if (await watch.count()) { await watch.first().click(); inLive = true; break; }
    const cup = page.locator('button[data-act="quickCup"]');
    if (await cup.count()) { await cup.click(); await page.waitForTimeout(200); await away(page, 0.3); continue; }
    await away(page, 1);
  }
  expect(inLive).toBe(true);
  await expect(page.locator('#cv')).toBeVisible();
  await expect(page.locator('[data-testid="round-style"]')).toBeVisible();
  await page.waitForTimeout(1500);

  // rounds shown so far, as the viewer holds them
  const shown = async () => page.evaluate(async () => {
    const L = await (window as any).__fs.live();
    const mp = L.res.maps[L.mapIdx];
    return { idx: L.roundIdx, rounds: JSON.stringify(mp.rounds.slice(0, L.roundIdx + 1).map((r: any) => ({ w: r.winner, k: r.kills, s: r.score, e: r.events?.length }))) };
  });
  // let a few rounds play so there is history to protect
  await page.click('button[data-act="lspeed"][data-arg="2"]');
  await expect.poll(async () => page.evaluate(async () => (await (window as any).__fs.live()).roundIdx), { timeout: 120_000 }).toBeGreaterThanOrEqual(2);
  const before = await shown();
  for (const call of ['timeout', 'pace', 'sub']) {
    const b = page.locator(`button[data-act="lcall"][data-arg="${call}"]`);
    if (!(await b.isDisabled())) await b.click();
    await page.waitForTimeout(250);
    // the toast for the call: it must not sit on a title or a button
    const toast = await rect(page, '#toast.on');
    if (toast.length) {
      const targets = [...await rect(page, '.overlay h1'), ...await rect(page, '.overlay button')].filter((r) => r.vis);
      for (const t of targets) expect(overlap(toast[0], t)).toBe(false);
    }
    const after = await shown();
    // the same rounds (up to the one on screen when the call was made) are exactly as they were
    const n = before.idx + 1;
    expect(JSON.parse(after.rounds).slice(0, n)).toEqual(JSON.parse(before.rounds).slice(0, n));
  }
  await page.screenshot({ path: `screenshots/${dir}/live-calls.png` });
  await page.click('button[data-act="linstant"]');
  await clearOverlays(page);
  await expect(page.locator('.headline')).toBeVisible();
  await page.screenshot({ path: `screenshots/${dir}/result.png`, fullPage: true });
  await tap(page, 'text=Done');
  await clearOverlays(page);

  // toasts on ordinary screens too: open tactics, save a style, check the toast position
  await openFromMenu(page, 'm-tactics');
  await expect(page.locator('[data-testid="tactics"]')).toBeVisible();
  await page.click('button[data-act="tacPreset"][data-arg="structure"]');
  await page.screenshot({ path: `screenshots/${dir}/tactics-triangle.png`, fullPage: true });
  await page.click('button[data-act="tacSave"]');
  const t2 = await rect(page, '#toast.on');
  expect(t2.length).toBe(1);
  const targets = [...await rect(page, 'h1'), ...await rect(page, 'button')].filter((r) => r.vis);
  for (const t of targets) expect(overlap(t2[0], t)).toBe(false);
  expect(errors).toEqual([]);
});

test('owner stage: retire, the old player becomes coach, hire scouting staff', async ({ page }, info) => {
  const dir = shots(`round2-${info.project.name}`);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newTeam(page);
  // age the player to the point where the retirement question comes up
  await page.evaluate(() => { const w = (window as any).__fs.app.w; const me = w.players[w.userPlayerId]; me.birthWeek = w.week - 56 * 25.8; });
  let asked = false;
  for (let i = 0; i < 12 && !asked; i++) {
    await away(page, 3);
    for (let k = 0; k < 12; k++) {
      await page.waitForTimeout(250);
      const m = page.locator('.moment'); if (await m.count()) { await m.first().click({ timeout: 3000 }).catch(() => {}); continue; }
      const coach = page.locator('.sheet .choice:has-text("Retire, coach")');
      if (await coach.count()) { await page.screenshot({ path: `screenshots/${dir}/retire-card.png` }); await coach.click({ timeout: 5000 }); asked = true; break; }
      // other cards: the middle option where there is one (neither the first nor a sale), else the last
      const c = page.locator('.sheet .choice');
      const n = await c.count();
      if (n) { await c.nth(n >= 3 ? 1 : n - 1).click({ timeout: 3000 }).catch(() => {}); continue; }
      break;
    }
    if (!asked && (await page.evaluate(() => (window as any).__fs.app.w.stage)) === 'owner') break;
  }
  expect(asked).toBe(true);
  await clearOverlays(page);
  const stage = await page.evaluate(() => (window as any).__fs.app.w.stage);
  expect(stage).toBe('owner');
  await openFromMenu(page, 'm-org');
  await expect(page.locator('text=your old self')).toBeVisible();
  // scouting staff
  const scoutsBefore = await page.evaluate(() => (window as any).__fs.app.w.scouts.length);
  await page.evaluate(() => { (window as any).__fs.app.w.orgs[(window as any).__fs.app.w.userOrgId].money = 50000; });
  await page.click('button[data-arg="staffMarket"]');
  const scoutRow = page.locator('.li:has-text("scout") button[data-act="hire"]');
  await expect(scoutRow.first()).toBeVisible();
  await scoutRow.first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__fs.app.w.scouts.length)).toBe(scoutsBefore + 1);
  await toMenu(page);
  await expect(page.locator('[data-testid="m-staff"]')).toBeVisible();
  await openFromMenu(page, 'm-staff');
  await page.screenshot({ path: `screenshots/${dir}/owner-staff.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('a promotion is an event: badge, prize, fans, the next rivals', async ({ page }, info) => {
  const dir = shots(`round2-${info.project.name}`);
  await newTeam(page);
  // play the team up through its first split
  let promoted = false;
  for (let i = 0; i < 600 && !promoted; i++) {
    const m = page.locator('[data-testid="moment"]');
    if (await m.count()) {
      const kicker = await m.locator('.kicker').textContent();
      if (kicker?.includes('Promoted')) {
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `screenshots/${dir}/promotion-moment.png` });
        await expect(m.locator('.mstat')).toHaveCount(2);
        promoted = true; break;
      }
      await m.click(); await page.waitForTimeout(120); continue;
    }
    // cards: take the last option (usually the one that changes nothing), never sell the roster
    const c = page.locator('.sheet .choice'); if (await c.count()) { await c.last().click(); await page.waitForTimeout(120); continue; }
    if (await page.locator('.headline').count()) { await page.click('text=Done', { timeout: 4000 }).catch(() => {}); await page.waitForTimeout(200); continue; }
    if (await page.locator('[data-view="live"]').count()) { await page.click('button[data-act="linstant"]'); await page.waitForTimeout(200); continue; }
    await openFromMenu(page, 'm-next');
    // round 5: every match of yours waits on its day; this loop only needs results, so it takes Autopilot
    const auto = page.locator('button[data-act="instantMatch"]');
    if (await auto.count()) { await auto.first().click(); await page.waitForTimeout(400); continue; }
    await toMenu(page);
    await away(page, 2);
  }
  expect(promoted).toBe(true);
});
