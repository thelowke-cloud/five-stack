import { test, expect, type Page } from '@playwright/test';
import { freshStart, devTeam, openFromMenu, toMenu, clearOverlays, shots, tap } from './helpers';

const TAPPABLE = '[data-act], button, label.btn, select, input[type="checkbox"], .tri';

/** Every distinct kind of tappable element on the current page: one sample per class signature. */
async function pressAll(page: Page): Promise<{ kinds: string[]; failed: string[] }> {
  return page.evaluate(async (sel) => {
    const seen = new Map<string, HTMLElement>();
    for (const el of [...document.querySelectorAll<HTMLElement>(sel)]) {
      if (el.closest('.page.under, .page.leaving')) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if ((el as HTMLButtonElement).disabled) continue;
      const kind = `${el.tagName.toLowerCase()}.${[...el.classList].filter((c) => !['pressed', 'busy', 'enter', 'on', 'wide', 'mt'].includes(c)).sort().join('.')}`;
      if (!seen.has(kind)) seen.set(kind, el);
    }
    const failed: string[] = [];
    for (const [kind, el] of seen) {
      if (!el.isConnected) continue;   // the page re-rendered under the sweep (the 20 s tick): sample gone
      const t0 = performance.now();
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
      const has = el.classList.contains('pressed');
      const dt = performance.now() - t0;
      await new Promise((r) => setTimeout(r, 90));
      const tf = getComputedStyle(el).transform;
      el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
      if (!has || dt > 50 || tf === 'none') failed.push(`${kind} on ${document.querySelector('.page.top-page')?.getAttribute('data-view')} pressed=${has}->${el.classList.contains('pressed')} in ${dt.toFixed(1)}ms transform=${tf} connected=${el.isConnected}`);
      await new Promise((r) => setTimeout(r, 80));
    }
    return { kinds: [...seen.keys()], failed };
  }, TAPPABLE);
}

test('every tappable kind answers on pointer down; push and pop slide; back works at every depth', async ({ page }) => {
  await freshStart(page);
  const kinds = new Set<string>(); const failed: string[] = [];
  const sweep = async () => { const r = await pressAll(page); r.kinds.forEach((k) => kinds.add(k)); failed.push(...r.failed); };
  await sweep();                                   // solo menu
  await openFromMenu(page, 'm-ranked'); await sweep();
  await tap(page, '[data-testid="ranked-setup"]'); await sweep();
  await openFromMenu(page, 'm-train'); await sweep();
  await devTeam(page); await sweep();              // team menu
  for (const id of ['m-next', 'm-squad', 'm-tactics', 'm-scout', 'm-compete', 'm-org', 'm-news']) { await openFromMenu(page, id); await sweep(); }
  await openFromMenu(page, 'm-settings'); await sweep();
  expect(failed).toEqual([]);
  expect(kinds.size).toBeGreaterThan(10);

  // push slides the new page in over the old one; pop slides it out
  await toMenu(page);
  await page.click('[data-testid="m-squad"]');
  expect(await page.locator('.page.slide-in').count()).toBe(1);
  expect(await page.locator('.page.under').count()).toBe(1);
  await page.waitForTimeout(300);
  await page.click('.ohead .back');
  expect(await page.locator('.page.leaving').count()).toBe(1);
  await page.waitForTimeout(300);
  expect(await page.locator('.page').count()).toBe(1);

  // input during a transition is honoured: tap a menu item, then back, without waiting
  await page.click('[data-testid="m-org"]');
  await page.click('.ohead .back');
  await page.waitForTimeout(300);
  await expect(page.locator('[data-testid="menu"]')).toBeVisible();

  // the hardware back path (the browser back here; Android calls the same function) at every depth
  const depth = () => page.evaluate(() => (window as any).__fs.app.stack.length);
  await openFromMenu(page, 'm-squad');
  await page.locator('[data-testid="roster-row"] .main').nth(1).click(); await page.waitForTimeout(260);
  const d0 = await depth();
  expect(d0).toBe(2);
  await page.goBack(); await page.waitForTimeout(260); expect(await depth()).toBe(1);
  await page.goBack(); await page.waitForTimeout(260); expect(await depth()).toBe(0);
  // from the menu it asks before leaving; back again dismisses the question
  await page.goBack(); await page.waitForTimeout(200);
  await expect(page.locator('[data-testid="confirm"]')).toBeVisible();
  await page.evaluate(() => (window as any).__fs.back()); await page.waitForTimeout(200);
  await expect(page.locator('[data-testid="confirm"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="menu"]')).toBeVisible();
});

test('tap-to-response under 100 ms on the ten most used actions at 4x CPU slowdown', async ({ page }) => {
  await freshStart(page);
  await devTeam(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const results: [string, number][] = [];
  const measure = async (name: string, sel: string) => {
    await page.evaluate(() => { performance.clearMarks('tap-down'); performance.clearMarks('tap-response'); });
    await page.click(sel);
    const ms = await page.evaluate(() => {
      const d = performance.getEntriesByName('tap-down').pop(), r = performance.getEntriesByName('tap-response').pop();
      return d && r ? r.startTime - d.startTime : -1;
    });
    results.push([name, ms]);
    await page.waitForTimeout(350);
    await clearOverlays(page);
  };
  const home = async () => { await page.evaluate(() => (window as any).__fs.app.goMenu()); await page.waitForTimeout(350); await clearOverlays(page); };
  await home(); await measure('open Next match', '[data-testid="m-next"]');
  await home(); await measure('open Squad', '[data-testid="m-squad"]');
  await measure('open a player', '[data-testid="roster-row"] .main');
  await measure('back', '.ohead .back');
  await home(); await measure('open Tactics', '[data-testid="m-tactics"]');
  await measure('pick a style', 'button[data-act="tacPreset"][data-arg="reads"]');
  await home(); await measure('open Compete', '[data-testid="m-compete"]');
  await home(); await measure('open Org', '[data-testid="m-org"]');
  await home(); await measure('open News', '[data-testid="m-news"]');
  await home(); await measure('open Scout', '[data-testid="m-scout"]');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  console.log(results.map(([n, ms]) => `${n}: ${ms.toFixed(1)} ms`).join('\n'));
  for (const [n, ms] of results) { expect(ms, n).toBeGreaterThanOrEqual(0); expect(ms, n).toBeLessThan(100); }
});

test('screen videos at 390x844', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'videos once');
  const dir = 'screenshots/round3-video';
  shots('round3-video');
  const record = async (name: string, run: (p: Page) => Promise<void>) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: `test-results/video-${name}`, size: { width: 390, height: 844 } }, hasTouch: true });
    const p = await ctx.newPage();
    await run(p);
    await p.waitForTimeout(600);
    const v = p.video();
    await ctx.close();
    if (v) await v.saveAs(`${dir}/${name}.webm`);
  };
  await record('01-cold-start-to-menu', async (p) => {
    await p.goto('/'); await p.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('five-stack'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }); }); await p.reload();
    await p.waitForTimeout(1200);
    await p.click('[data-testid="t-new"]'); await p.waitForTimeout(500);
    await p.fill('#handle', 'mira'); await p.waitForTimeout(300);
    await p.click('[data-act="start"]'); await p.waitForTimeout(1200);
  });
  await record('02-three-pages-and-back', async (p) => {
    await freshStart(p); await devTeam(p); await p.waitForTimeout(500);
    for (const id of ['m-squad', 'm-tactics', 'm-compete']) { await p.click(`[data-testid="${id}"]`); await p.waitForTimeout(900); await p.click('.ohead .back'); await p.waitForTimeout(700); }
    await p.click('[data-testid="m-squad"]'); await p.waitForTimeout(700);
    await p.locator('[data-testid="roster-row"] .main').nth(1).click(); await p.waitForTimeout(800);
    await p.goBack(); await p.waitForTimeout(600); await p.goBack(); await p.waitForTimeout(800);
  });
  await record('03-match-result-counting', async (p) => {
    await freshStart(p); await devTeam(p);
    for (let i = 0; i < 30; i++) {
      await openFromMenu(p, 'm-next');
      const watch = p.locator('button[data-act="instantMatch"]');
      if (await watch.count()) { await watch.first().click(); break; }
      const cup = p.locator('button[data-act="quickCup"]');
      if (await cup.count()) { await cup.click(); await p.waitForTimeout(200); }
      await p.evaluate(async () => { await (window as any).__fs.away(0.5); });
    }
    await p.waitForTimeout(2500);
  });
  await record('04-promotion', async (p) => {
    await freshStart(p); await devTeam(p);
    for (let i = 0; i < 300; i++) {
      const m = p.locator('[data-testid="moment"]');
      if (await m.count()) { if ((await m.locator('.kicker').textContent())?.includes('Promoted')) { await p.waitForTimeout(2500); break; } await m.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(150); continue; }
      const c = p.locator('.sheet .choice'); if (await c.count()) { await c.last().click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(150); continue; }
      await p.evaluate(() => (window as any).__fs.app.w.flags.quickSim = 1);
      await p.evaluate(async () => { (window as any).__fs.app.goMenu(); await (window as any).__fs.away(3); });
      await p.waitForTimeout(150);
    }
  });
});
