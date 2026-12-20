// Compete: your competitions, tables, brackets drawn as brackets, the whole ladder, the trophy shelf.
import { historyLinks } from './history';
import type { App, Screen } from '../app';
import { esc, icon, mono } from '../dom';
import { whenDay } from '../../engine/days';
import { userOrg, tierLabel, LADDER, involvesUser } from '../../engine/game';
import { sortTable, type Competition } from '../../engine/comps';
import type { World } from '../../engine/world';
import { trophySvg } from '../helpers';

function tableHtml(w: World, c: Competition, prevKey: string): string {
  const rows = sortTable(Object.values(c.table!));
  const prev: string[] = JSON.parse(sessionStorage.getItem(prevKey) ?? '[]');
  sessionStorage.setItem(prevKey, JSON.stringify(rows.map((r) => r.org)));
  const line = c.kind === 'ladder' ? 4 : 3;
  return `<table class="table" data-anim="${esc(prevKey)}"><tr><th>#</th><th>Team</th><th class="n">P</th><th class="n">W-L</th><th class="n">Maps</th><th class="n">Pts</th></tr>${rows.map((r, i) => {
    const was = prev.indexOf(r.org);
    const shift = was >= 0 && was !== i ? (was - i) * 33 : 0;
    const o = w.orgs[r.org];
    return `<tr class="${o?.isUser ? 'me' : ''} ${o?.isRival ? 'rival' : ''} ${i === line - 1 ? 'promo' : ''}" data-shift="${shift}"><td class="num">${i + 1}</td><td>${esc(o?.name ?? '?')}</td><td class="n">${r.p}</td><td class="n">${r.w}-${r.l}</td><td class="n">${r.mw}-${r.ml}</td><td class="n"><span data-count="${esc(prevKey)}:${r.org}" data-v="${r.pts}">${r.pts}</span></td></tr>`;
  }).join('')}</table>`;
}

/** Your path through a bracket in one line: each of your matches, its lane, and how it went. */
function pathLine(w: World, c: Competition): string {
  const lanes = (c.lives ?? 1) === 2 ? ['Upper', 'Lower'] : ['Upper', 'Middle', 'Lower'];
  const ms = (c.rounds ?? []).flat().map((id) => w.matches[id]).filter((m) => m && (w.orgs[m.a ?? '']?.isUser || w.orgs[m.b ?? '']?.isUser));
  if (!ms.length) return '';
  const step = (m: typeof ms[number]) => `${(c.lives ?? 1) > 1 && m.pool !== undefined ? lanes[m.pool] ?? '' : ''} ${m.label === 'Grand final' ? 'Final' : `R${(m.round ?? 0) + 1}`} ${m.played ? (w.orgs[m.winner ?? '']?.isUser ? 'W' : 'L') : 'next'}`.trim();
  return `<div class="dim" style="font-size:12px;margin-bottom:6px" data-testid="bracket-path">Your path: ${ms.map((m) => esc(step(m))).join(' → ')}</div>`;
}
function bracketHtml(w: World, c: Competition): string {
  if (!c.rounds?.length) return '<div class="dim">Draw pending.</div>';
  const lanes = (c.lives ?? 1) === 2 ? ['Upper', 'Lower'] : ['Upper', 'Middle', 'Lower'];
  return `${pathLine(w, c)}<div class="bracket">${c.rounds.map((ids, r) => {
    // old brackets can point at matches the save budget has pruned (only results the user played are kept)
    const ms = ids.map((id) => w.matches[id]).filter(Boolean);
    if (!ms.length) return '';
    const lastRound = r === c.rounds!.length - 1 && c.done;
    return `<div class="col"><h3>${esc(ms[0]?.label === 'Grand final' ? 'Final' : `Round ${r + 1}`)}</h3>${ms.map((m) => {
      const side = (id: string | null, k: 0 | 1) => {
        const o = id ? w.orgs[id] : null;
        const sc = m.score ? m.score[k] : '';
        const cls = m.played ? (m.winner === id ? 'w' : 'l') : '';
        // your next opponent: one tap to their page
        const next = !m.played && id && !o?.isUser && (w.orgs[m.a ?? '']?.isUser || w.orgs[m.b ?? '']?.isUser);
        return next ? `<button class="${cls} opp-link" data-act="open" data-arg="opp|${id}" data-testid="bracket-next-opp"><span>${esc(o?.tag ?? 'TBD')}</span><span class="num">${icon('chevron', 'ic s')}</span></button>`
          : `<div class="${cls} ${o?.isUser ? 'me' : ''}"><span>${esc(o?.tag ?? 'TBD')}</span><span class="num">${sc}</span></div>`;
      };
      const mine = w.orgs[m.a ?? '']?.isUser || w.orgs[m.b ?? '']?.isUser;
      return `<div><div class="bm${mine ? ' mine' : ''}">${side(m.a, 0)}${side(m.b, 1)}</div>${(c.lives ?? 1) > 1 && m.pool !== undefined ? `<div class="lane-label">${lanes[m.pool] ?? ''}</div>` : ''}</div>`;
    }).join('')}${lastRound && c.placements[0] ? `<div class="lane-label gold">${esc(w.orgs[c.placements[0]]?.name ?? '')} win</div>` : ''}</div>`;
  }).join('')}</div>`;
}

export function render(app: App): string {
  const w = app.w!; const o = userOrg(w); const now = app.now();
  const mine = o ? Object.values(w.comps).filter((c) => c.teams.includes(o.id) && (!c.done || c.startWeek >= w.week - 8)).sort((a, b) => Number(a.done) - Number(b.done) || b.startWeek - a.startWeek) : [];
  const upcoming = o ? Object.values(w.matches).filter((m) => !m.played && involvesUser(w, m) && m.a && m.b).sort((a, b) => a.at - b.at).slice(0, 4) : [];
  const shelf = w.trophies;
  return `<div class="top"><div><h1>Compete</h1><div class="sub">${o ? esc(o.partner ? 'Partner org' : tierLabel(o.tier)) : 'Solo queue'}</div></div></div>
  <div class="screen">
    ${upcoming.length ? `<div class="panel"><h2><span>Schedule</span></h2><div class="list">${upcoming.map((m) => { const opp = w.orgs[m.a === o!.id ? m.b! : m.a!]; return `<div class="li" data-act="open" data-arg="comp|${m.compId}">${mono(opp.name, opp.color)}<div class="main"><div class="t">${esc(opp.name)}${opp.isRival ? ' <span class="pill">rival</span>' : ''}</div><div class="s">${esc(w.comps[m.compId]?.name ?? '')} · ${esc(m.label)} · bo${m.bo}</div></div><span class="num dim">${m.at <= now ? 'today' : whenDay(w, m.at)}</span></div>`; }).join('')}</div></div>` : ''}
    ${mine.map((c) => `<div class="panel" data-act="open" data-arg="comp|${c.id}" style="cursor:pointer"><h2><span>${esc(c.name)}</span><span class="pill">${c.done ? 'done' : c.format === 'league' ? 'league' : 'bracket'}</span></h2>${c.format === 'league' && c.table ? tableHtml(w, c, `tbl:${c.id}`) : bracketHtml(w, c)}</div>`).join('')}
    ${o ? historyLinks(app) : ''}
    <div class="panel"><h2><span>The ladder</span></h2>${[...LADDER, 'challengers', 'circuit'].map((t) => { const teams = Object.values(w.orgs).filter((x) => x.tier === t); return `<div class="kv"><span>${esc(tierLabel(t))}</span><span class="dim" style="font-size:12px;text-align:right">${teams.slice(0, 8).map((x) => `<span class="${x.isUser ? 'lime' : x.isRival ? '' : ''}" style="${x.isRival ? 'color:#E6A1FF' : ''}">${esc(x.tag)}</span>`).join(' ')}</span></div>`; }).join('')}</div>
    <div class="panel"><h2><span>Trophy shelf</span><span class="dim">${shelf.length}</span></h2><div class="shelf">${shelf.slice(-8).map((t) => `<div class="tro">${trophySvg()}<span>${esc(t.name)}</span><span class="faint">S${t.season}</span></div>`).join('')}${Array.from({ length: Math.max(0, 4 - shelf.length) }, () => '<div class="tro empty">empty</div>').join('')}</div></div>
  </div>`;
}

export function mount(app: App) {
  // league tables animate when positions change
  app.root.querySelectorAll('tr[data-shift]').forEach((tr) => {
    const s = Number((tr as HTMLElement).dataset.shift);
    if (!s) return;
    const el = tr as HTMLElement;
    el.style.transition = 'none'; el.style.transform = `translateY(${s}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'transform 480ms cubic-bezier(.2,.8,.2,1)'; el.style.transform = ''; }));
  });
}

const compView: Screen = {
  render(app, id) {
    const w = app.w!; const c = w.comps[id!];
    if (!c) return '';
    const po = c.playoffIds?.map((x) => w.comps[x]).filter(Boolean) ?? [];
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>${esc(c.name)}</h1></div>
      <div class="panel">${c.format === 'league' && c.table ? tableHtml(w, c, `tbl:${c.id}`) : bracketHtml(w, c)}</div>
      ${po.map((p) => `<div class="panel"><h2><span>${esc(p.name)}</span></h2>${bracketHtml(w, p)}</div>`).join('')}
      ${c.prizes.length ? `<div class="panel"><h2><span>Prizes</span></h2>${c.prizes.slice(0, 4).map((p, i) => `<div class="kv"><span>${i + 1}${['st', 'nd', 'rd', 'th'][Math.min(3, i)]}</span><span class="n">$${p}</span></div>`).join('')}</div>` : ''}`;
  },
  mount,
};
export const VIEWS: Record<string, Screen> = { comp: compView };
