// The climb: promotion track on Home, the idle offer, trophy shelf, career timeline, milestones,
// and the result screen's pay and lessons.
import { SHORT_TIER } from '../helpers';
import type { App, Screen } from '../app';
import { capList, esc, icon, money, toast } from '../dom';
import { userOrg, startQuickCup, tierLabel, LADDER, nextUserMatch } from '../../engine/game';
import { promotionTrack, idleOffer, MILESTONES, UNLOCKS, peakTier, unlocked } from '../../engine/ladder';
import { STAT_LABEL } from '../../engine/types';
import type { MatchPay, Lesson } from '../../engine/ladder';
import type { World } from '../../engine/world';

const STEPS = [...LADDER, 'challengers'];

export function trackPanel(app: App): string {
  const w = app.w!; const t = promotionTrack(w); const o = userOrg(w);
  if (!t || !o) return '';
  const cur = STEPS.indexOf(o.tier === 'amateur' ? 'open' : o.tier);
  const dots = STEPS.map((s, i) => `<div class="step ${i < cur ? 'done' : i === cur ? 'cur' : ''}"><i></i><span>${esc(SHORT_TIER[s] ?? tierLabel(s))}</span></div>`).join('');
  const nu = t.next;
  return `<div class="panel track" data-testid="track"><h2><span>${esc(t.division)}${t.place ? ` · ${t.place} of ${t.of}` : ''}</span>${t.place ? `<span class="dim">${t.points} pts · ${t.left} left</span>` : ''}</h2>
    <div class="steps">${dots}</div>
    <div class="need">${esc(t.need)}</div>
    ${nu ? `<div class="unlock mt">${icon('star', 'ic s')}<span>Next unlock in ${esc(tierLabel(nu.tier))}: <b>${esc(nu.name)}</b>. ${esc(nu.what)}</span></div>` : ''}
  </div>`;
}

/** Someone to scrim: the next opponent if there is one, else a team in the same division. */
function scrimTarget(w: World): string {
  const o = userOrg(w)!; const m = nextUserMatch(w);
  if (m) return m.a === o.id ? m.b! : m.a!;
  return Object.values(w.orgs).find((x) => !x.isUser && !x.isRival && x.tier === o.tier && x.roster.length >= 5)?.id ?? '';
}

export function idlePanel(app: App): string {
  const w = app.w!;
  if (!idleOffer(w, app.now())) return '';
  return `<div class="panel" data-testid="idle"><h2><span>Nothing due for two hours</span></h2>
    <div class="dim" style="font-size:13px">A quick cup: four teams around your level, bo1, first match in ten minutes.</div>
    <div class="btns mt"><button class="btn primary" data-act="quickCup">Enter a quick cup</button>${unlocked(w, 'scrims') ? `<button class="btn" data-act="open" data-arg="opp|${scrimTarget(w)}">Find a scrim</button>` : `<button class="btn locked" aria-disabled="true" data-act="open" data-arg="compete" data-why="Locked: scrims unlock in Intermediate">${icon('lock', 'ic s')}Scrim</button>`}</div></div>`;
}

export const climbActions: Screen['actions'] = {
  quickCup: (app) => {
    const c = startQuickCup(app.w!, app.now());
    toast(c ? `${c.name}: first match in ten minutes.` : 'No teams free right now.');
    app.render();
  },
};

export function payHtml(w: World, pay?: MatchPay | null, lessons?: Lesson[]): string {
  const parts: string[] = [];
  if (pay) parts.push(`<div class="kv"><span>Win bonus</span><span class="n lime countup" data-to="${pay.win}">${money(pay.win)}</span></div>${pay.streak ? `<div class="kv"><span>Streak bonus · ${pay.streakLen} in a row</span><span class="n lime">${money(pay.streak)}</span></div>` : ''}`);
  if (pay?.cut) parts.push(`<div class="kv"><span>Your backer keeps</span><span class="n coral">${money(-pay.cut)}</span></div>`);
  if (pay?.shares) parts.push(`<div class="kv"><span>The players' share</span><span class="n coral">${money(-pay.shares)}</span></div>`);
  if (lessons?.length) parts.push(`<div class="dim mt" style="font-size:12px">A close loss to a better team. They learnt from it:</div>${lessons.map((l) => `<div class="kv"><span>${esc(w.players[l.id]?.handle ?? '?')}</span><span class="n lime">${esc(STAT_LABEL[l.stat])} +${l.gain.toFixed(2)}</span></div>`).join('')}`);
  return parts.length ? `<div class="panel" data-testid="pay">${parts.join('')}</div>` : '';
}

export function shelfHtml(app: App): string {
  const w = app.w!; const o = userOrg(w);
  if (!o) return '';
  const tro = [...o.trophies].reverse();
  const shelf = tro.length ? `<div class="shelf">${tro.slice(0, 12).map((t) => `<div class="cup" title="${esc(t.name)}"><svg viewBox="0 0 24 24" class="ic"><path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4"/><path d="M12 13v4M8 20h8M10 17h4"/></svg><span>${esc(t.name.replace(' Playoffs', ''))}</span><span class="dim">S${t.season}</span></div>`).join('')}</div>` : '<div class="dim">Empty. A playoff win puts the first one here.</div>';
  const tl = [...(w.timeline ?? [])].reverse().slice(0, 14);
  const ms = MILESTONES.map((m) => ({ m, at: w.milestones?.[m.id] }));
  const got = ms.filter((x) => x.at).length;
  const peak = peakTier(w);
  return `<div class="panel" data-testid="shelf"><h2><span>Trophy shelf</span><span class="dim">${tro.length}</span></h2>${shelf}</div>
    <div class="panel" data-testid="timeline"><h2><span>Career</span></h2>${tl.length ? `<div class="timeline">${tl.map((x) => `<div class="ev ${esc(x.kind)}"><span class="dim">S${x.season} W${(x.week % 56) + 1}</span><span>${esc(x.text)}</span></div>`).join('')}</div>` : '<div class="dim">The story starts with the first promotion.</div>'}</div>
    <div class="panel"><h2><span>Milestones</span><span class="dim">${got}/${ms.length}</span></h2>${capList([...ms.filter((x) => !x.at), ...ms.filter((x) => x.at)].map(({ m, at }) => `<div class="kv"><span class="${at ? '' : 'dim'}">${at ? icon('check', 'ic s') : ''}${esc(m.name)}</span><span class="n ${at ? 'lime' : 'dim'}">${esc(m.reward)}</span></div>`), 2, 'milestones', 'milestones-all')}</div>
    <div class="panel"><h2><span>Unlocks</span></h2>${capList([...UNLOCKS.filter((u) => peak < STEPS.indexOf(u.tier)), ...UNLOCKS.filter((u) => peak >= STEPS.indexOf(u.tier))].map((u) => { const on = peak >= STEPS.indexOf(u.tier); return `<div class="kv"><span class="${on ? '' : 'dim'}">${esc(u.name)}<div class="dim" style="font-size:12px">${esc(u.what)}</div></span><span class="pill">${on ? 'open' : esc(tierLabel(u.tier))}</span></div>`; }), 1, 'unlocks', 'unlocks-all')}</div>`;
}

/** Count-up for numbers in moments and the result screen. */
export function animateCountups(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.countup[data-to]').forEach((el) => {
    const to = Number(el.dataset.to); if (!Number.isFinite(to) || el.dataset.done) return;
    el.dataset.done = '1';
    const fmt = el.dataset.fmt === 'num' ? (n: number) => Math.round(n).toLocaleString('en-US') : (n: number) => money(Math.round(n));
    const t0 = performance.now(), dur = 900;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / dur); el.textContent = fmt(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
