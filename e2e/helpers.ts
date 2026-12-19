import { expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

export const shots = (p: string) => { mkdirSync(`screenshots/${p}`, { recursive: true }); return p; };

/** Tap through full-screen moments and drama cards (the last option, which usually changes nothing). */
export async function clearOverlays(page: Page, choice: 'first' | 'last' = 'last') {
  // the app re-renders on its own (moments, cards, ticks), so every tap here may race: short timeouts, then look again
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(120);
    const m = page.locator('.moment:not(.catching)');
    if (await m.count()) { await m.first().click({ timeout: 3000 }).catch(() => {}); continue; }
    const c = page.locator('.sheet .choice');
    const n = await c.count();
    if (n) { await (choice === 'first' ? c.first() : c.nth(n >= 3 ? 1 : n - 1)).click({ timeout: 3000 }).catch(() => {}); continue; }
    break;
  }
}
/** A clean install: title screen, New career, a handle, the solo menu. */
export async function freshStart(page: Page, handle = 'tester') {
  await page.goto('/');
  await page.evaluate(async () => { localStorage.clear(); await new Promise((r) => { const q = indexedDB.deleteDatabase('five-stack'); q.onsuccess = q.onerror = q.onblocked = () => r(null); }); });
  await page.reload();
  await expect(page.locator('[data-testid="title"]')).toBeVisible();
  await page.click('[data-testid="t-new"]');
  await page.fill('#handle', handle);
  await page.click('[data-act="start"]');
  await expect(page.locator('[data-testid="menu"]')).toBeVisible();
}
export async function toMenu(page: Page) {
  await page.evaluate(() => (window as any).__fs.app.goMenu());
  await page.waitForTimeout(260);
  await clearOverlays(page);
}
export async function openFromMenu(page: Page, testid: string) {
  await toMenu(page);
  await page.click(`[data-testid="${testid}"]`);
  await page.waitForTimeout(260);
  await clearOverlays(page);
}
export async function away(page: Page, hours: number) {
  await page.evaluate(async (h) => { await (window as any).__fs.away(h); }, hours);
  await page.waitForTimeout(80);
}
/** Skip the solo stage with strong contacts (the dev hook) and land on the team menu. */
export async function devTeam(page: Page) {
  await page.evaluate(async () => { await (window as any).__fs.devTeam(); });
  await page.waitForTimeout(150);
  await clearOverlays(page);
}
/** Tap a button once page transitions have settled; on failure, say what was moving. */
export async function tap(page: Page, selector: string) {
  await page.waitForFunction(() => document.querySelectorAll('.page').length === 1, undefined, { timeout: 5000 }).catch(() => {});
  await clearOverlays(page);
  try { await page.click(selector, { timeout: 6000 }); }
  catch {
    // a moment or card can land on top between the check and the tap: clear again and retry once
    await clearOverlays(page);
    try { await page.click(selector, { timeout: 6000 }); return; } catch (e) { (page as unknown as { __err?: unknown }).__err = e; }
    const e = (page as unknown as { __err?: unknown }).__err;
    const info = await page.evaluate(async (sel) => {
      const out: string[] = [];
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 30));
        const el = document.querySelector(sel.replace('text=', '')) ?? [...document.querySelectorAll('button')].find((b) => b.textContent === sel.replace('text=', ''));
        const r = el?.getBoundingClientRect();
        const top = r ? document.elementFromPoint(r.x + 5, r.y + 5) : null;
        out.push(`top=${top?.className} ${r?.x.toFixed(1)},${r?.y.toFixed(1)} pages=${document.querySelectorAll('.page').length} anim=${document.getAnimations().map((a) => (a as CSSAnimation).animationName ?? 'transition').join('+')}`);
      }
      return out.join(' | ');
    }, selector);
    throw new Error(`tap ${selector} failed: ${info}\n${String(e).slice(0, 300)}`);
  }
}
