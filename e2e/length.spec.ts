import { test, expect, type Page } from '@playwright/test';
import { freshStart, devTeam, clearOverlays, shots } from './helpers';

// Round 5: at 360x640 no page is longer than two screens, unless the extra is a list that starts collapsed.
// Every page is opened in the solo stage and in the team stage; the tallest scrolling height on screen is measured.
const LIMIT = 2 * 640;

async function height(page: Page): Promise<number> {
  return page.evaluate(() => {
    let h = document.documentElement.scrollHeight;
    for (const el of document.querySelectorAll<HTMLElement>('*')) {
      const s = getComputedStyle(el);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.clientHeight > 200) h = Math.max(h, el.scrollHeight);
    }
    return h;
  });
}
async function visit(page: Page, kind: string, arg?: string): Promise<number> {
  await page.evaluate(([k, a]) => { const app = (window as any).__fs.app; app.confirm = null; app.goMenu(); if (k !== 'menu') app.push(k, a); }, [kind, arg ?? ''] as const);
  await page.waitForTimeout(450);
  return height(page);
}

test('no page is longer than two screens at 360x640', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-360', 'measured at 360x640');
  test.setTimeout(600_000);
  const dir = shots(info.project.name);
  await freshStart(page);
  const over: string[] = [];
  const menus: string[] = [];
  const check = async (name: string, kind: string, arg?: string) => {
    const h = await visit(page, kind, arg);
    // the main menu, with its agenda and Sleep, stays one screen
    if (kind === 'menu' && h > 640) { menus.push(`${name}: ${h}px`); await page.screenshot({ path: `screenshots/${dir}/long-${name}.png`, fullPage: true }); }
    if (h > LIMIT) { over.push(`${name}: ${h}px`); await page.screenshot({ path: `screenshots/${dir}/long-${name}.png`, fullPage: true }); }
  };
  const solo = await page.evaluate(() => { const w = (window as any).__fs.app.w; return { me: w.userPlayerId }; });
  for (const [name, kind, arg] of [['solo-menu', 'menu'], ['plan', 'ranked'], ['train', 'train'], ['player', 'player', solo.me], ['settings', 'settings'], ['news', 'news'], ['tryouts', 'tryouts'], ['pugs', 'pugs']] as [string, string, string?][]) await check(name, kind, arg);
  // the team stage, with a match played so a result exists
  await devTeam(page);
  await page.evaluate(async () => { await (window as any).__fs.sleep(3); });
  await clearOverlays(page);
  const ids = await page.evaluate(() => {
    const w = (window as any).__fs.app.w;
    const me = w.userOrgId;
    const comp = Object.values(w.comps).find((c: any) => c.teams?.includes(me)) as any;
    const next = Object.values(w.matches).filter((m: any) => !m.played && (m.a === me || m.b === me) && m.a && m.b).sort((a: any, b: any) => a.at - b.at)[0] as any;
    const opp = next ? (next.a === me ? next.b : next.a) : Object.keys(w.orgs).find((id) => id !== me);
    const det = Object.values(w.matches).filter((m: any) => m.played && (m.a === me || m.b === me) && m.detail && w.details[m.detail]).sort((a: any, b: any) => b.at - a.at)[0] as any;
    const views = Object.keys((window as any).__fs.app.views);
    return { comp: comp?.id, next: next?.id, opp, det: det?.detail, me: w.userPlayerId, fa: (Object.values(w.players).find((p: any) => !p.contract && !p.retired && !p.isUser) as any)?.id, views };
  });
  const withArg: Record<string, string | undefined> = { comp: ids.comp, opp: ids.opp, veto: ids.next, lineup: ids.next, result: ids.det, player: ids.me, deal: ids.fa };
  const skip = new Set(['live', 'review', 'reaction', 'title', 'newCareer', 'overnight', 'formTeam', 'tryouts', 'pugs']);
  for (const v of ids.views) {
    if (skip.has(v)) continue;
    if (v in withArg && !withArg[v]) continue;
    await check(`team-${v}`, v, withArg[v]);
  }
  expect(menus, `menus longer than one screen:\n${menus.join('\n')}`).toEqual([]);
  expect(over, `pages longer than ${LIMIT}px:\n${over.join('\n')}`).toEqual([]);
});

// Round 5b: no main-menu text is cut off (an ellipsis or a clipped line), in the solo stage and the team stage.
async function truncated(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const root = document.querySelector('.page[data-view="menu"]') ?? document.body;
    for (const el of root.querySelectorAll<HTMLElement>('*')) {
      if (!el.childNodes.length || !el.textContent?.trim()) continue;
      const s = getComputedStyle(el);
      const clips = s.textOverflow === 'ellipsis' || s.overflow === 'hidden' || s.overflowX === 'hidden';
      if (clips && el.scrollWidth > el.clientWidth + 1) out.push(`${el.className || el.tagName}: "${el.textContent.trim().slice(0, 60)}"`);
    }
    return out;
  });
}
test('no main-menu text is cut off at 360 px', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-360', 'measured at 360x640');
  test.setTimeout(300_000);
  await freshStart(page);
  const cut: string[] = [];
  const look = async (stage: string) => { await page.evaluate(() => { const a = (window as any).__fs.app; a.confirm = null; a.goMenu(); }); await page.waitForTimeout(500); await clearOverlays(page); cut.push(...(await truncated(page)).map((x) => `${stage}: ${x}`)); };
  await look('solo');
  // later in the solo stage: placements done, a few unlocks, a contact
  await page.evaluate(async () => { const fs = (window as any).__fs; await fs.track(60); const w = fs.app.w; w.solo.placementsLeft = 0; w.players[w.userPlayerId].rr = 1150; fs.app.render(); });
  await look('solo-later');
  await devTeam(page);
  await page.evaluate(async () => { const fs = (window as any).__fs; await fs.track(200); fs.app.render(); });
  await look('team');
  expect(cut, `cut-off menu text:\n${cut.join('\n')}`).toEqual([]);
});
