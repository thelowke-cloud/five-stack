// Scout: send scouts to regions, read uncertain reports, chase prospects before rivals do.
import type { App, Screen } from '../app';
import { feedback } from '../feel';
import { startTrial, trialSession, endTrial, trialOf, TRIAL_SESSIONS } from '../../engine/trials';
import { askingWage } from '../../engine/roster';
import { esc, icon, money, mono, toast } from '../dom';
import { REGIONS, REGION_BY_ID } from '../../engine/names';
import { sendScout, scoutAgain, POT_TILES } from '../../engine/scouting';
import { STAT_KEYS, STAT_LABEL } from '../../engine/types';
import { ageOf, rankName } from '../../engine/player';
import { offerContract } from '../../engine/roster';
import { TRAIT_BY_ID } from '../../engine/traits';
import { PACING } from '../../engine/pacing';
import { cap } from '../helpers';
import { regionLine } from '../../engine/regions';
import { whenDay } from '../../engine/days';

export function render(app: App): string {
  const w = app.w!; const now = app.now();
  const usable = w.stage === 'solo' ? [] : w.stage === 'captain' ? w.scouts.slice(0, 1) : w.scouts;
  const open = w.prospects.filter((p) => p.status === 'open' || p.status === 'trial').sort((a, b) => (b.rare ? 1 : 0) - (a.rare ? 1 : 0) || b.foundAt - a.foundAt);
  return `<div class="top"><div><h1>Scouting</h1><div class="sub">${w.stage === 'solo' ? 'Scouts work for teams. Form one first.' : w.stage === 'captain' ? 'One scout while you still play. The rest come when you run the org.' : `${w.scouts.length} scouts`}</div></div></div>
  <div class="screen">
    ${usable.map((s) => {
      const busy = s.trip && s.trip.doneAt > now;
      return `<div class="panel"><div class="row between"><div class="row">${mono(s.name, s.color)}<div><div>${esc(s.name)}</div><div class="dim" style="font-size:12px">Skill ${s.skill} · ${s.personality} · ${money(s.wage)}/wk</div></div></div>${busy ? `<span class="gold num">${cap(whenDay(w, s.trip!.doneAt))}</span>` : '<span class="pill">idle</span>'}</div>
      ${busy ? `<div class="dim mt" style="font-size:12px">${icon('pin', 'ic s')} In ${esc(REGION_BY_ID[s.trip!.region].name)}</div>` : `<select class="text mt" data-change="sendScout" data-scout="${s.id}" id="reg-${s.id}"><option value="">Send to a region</option>${REGIONS.map((r) => `<option value="${s.id}|${r.id}">${esc(r.name)}: ${esc(regionLine(r.id))}</option>`).join('')}</select>`}</div>`;
    }).join('')}
    <div class="panel"><h2><span>Prospects</span><span class="dim">${open.length}</span></h2><div class="list">${open.map((pr) => { const p = w.players[pr.playerId]; if (!p) return ''; return `<div class="li" data-act="open" data-arg="report|${p.id}">${mono(p.handle, pr.rare ? '#F2C14E' : '#3A4250')}<div class="main"><div class="t">${esc(p.handle)} ${pr.rare ? '<span class="pill rare">Rare find</span>' : ''}</div><div class="s">${cap(p.role)} · ${Math.floor(ageOf(p, w.week))} · ${POT_TILES[pr.potLo]}${pr.potHi > pr.potLo ? `–${POT_TILES[pr.potHi]}` : ''} potential${pr.watchers.length ? ` · <span class="coral">${pr.watchers.length} watching</span>` : ''}</div></div>${pr.rescoutAt ? `<span class="gold num" style="font-size:12px">${cap(whenDay(w, pr.rescoutAt))}</span>` : ''}</div>`; }).join('') || '<div class="dim">No reports yet.</div>'}</div></div>
    ${w.prospects.some((p) => p.status === 'lost') ? `<div class="panel"><h2><span>Lost</span></h2><div class="list">${w.prospects.filter((p) => p.status === 'lost').slice(-5).map((pr) => `<div class="li"><div class="main"><div class="t">${esc(w.players[pr.playerId]?.handle ?? '?')}</div><div class="s">signed by ${esc(w.orgs[pr.lostTo ?? '']?.name ?? 'someone')}</div></div></div>`).join('')}</div></div>` : ''}
  </div>`;
}

export const actions: Screen['actions'] = {
  sendScout: (app, v) => { if (!v) return; const [sid, reg] = v.split('|'); if (sendScout(app.w!, sid, reg, app.now())) toast(`Back ${whenDay(app.w!, app.w!.scouts.find((s) => s.id === sid)!.trip!.doneAt)}.`); app.render(); },
};

const reportView: Screen = {
  render(app, id) {
    const w = app.w!; const p = w.players[id!]; const pr = w.prospects.find((x) => x.playerId === id); if (pr) pr.seen = true;
    if (!p || !pr) return '';
    const s = w.scouts.find((x) => x.id === pr.scoutId) ?? w.scouts[0];
    const watcher = pr.watchers.map((o) => w.orgs[o]?.name).filter(Boolean);
    const now = app.now();
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Scout report</h1></div>
      <div class="panel"><div class="row between"><div class="row">${mono(p.handle, pr.rare ? '#F2C14E' : '#3A4250', true)}<div><div style="font:600 18px var(--num)">${esc(p.handle)}</div><div class="dim" style="font-size:12px">${Math.floor(ageOf(p, w.week))} · ${cap(p.role)} · ${esc(rankName(p.rr))}</div><div class="dim" style="font-size:12px">${esc(REGION_BY_ID[p.region]?.name ?? '')} · seen ${pr.looks}x</div></div></div>${pr.rare ? '<span class="pill rare">Rare find</span>' : ''}</div></div>
      <div class="panel"><h2><span>Potential</span></h2><div class="tiles">${POT_TILES.map((t, i) => `<span class="${i >= pr.potLo && i <= pr.potHi ? 'lit' : ''}">${t}</span>`).join('')}</div></div>
      <div class="panel"><h2><span>Stats</span><span class="dim">ranges narrow each look</span></h2>${STAT_KEYS.map((k) => { const r = pr.ranges[k]; return `<div class="stat range"><span class="dim">${STAT_LABEL[k]}</span>${r.seen ? `<div class="rangebar"><i style="left:${r.lo}%;width:${Math.max(2, r.hi - r.lo)}%"></i></div><span class="v" style="font-size:12px">${r.lo}–${r.hi}</span>` : `<span class="unseen">unseen</span><span></span>`}</div>`; }).join('')}${pr.react ? `<div class="kv" data-testid="scout-react"><span class="dim">Reaction</span><span class="n">${pr.react.lo}–${pr.react.hi} ms</span></div>` : ''}</div>
      <div class="panel"><div class="row" style="margin-bottom:8px">${mono(s.name, s.color)}<span class="dim" style="font-size:12px">${esc(s.name)}</span></div><div class="note">${esc(pr.note)}</div></div>
      <div class="panel"><h2><span>Traits</span></h2>${pr.shownTraits.map((t) => { const d = TRAIT_BY_ID[t]; return `<span class="chip ${d.good > 0 ? 'good' : d.good < 0 ? 'bad' : ''}">${esc(d.short)}</span>`; }).join('')}${Array.from({ length: pr.hiddenCount }, () => '<span class="chip hidden">hidden</span>').join('')}${!pr.shownTraits.length && !pr.hiddenCount ? '<span class="dim">None seen.</span>' : ''}</div>
      <div style="height:120px"></div>
      <div class="bottombar"><div class="inner"><div class="row between" style="font-size:12px;margin-bottom:8px"><span>Asks <b class="num">${money(pr.askWage)}</b>/wk</span><span class="${watcher.length ? 'coral' : 'dim'}">${watcher.length ? `${esc(watcher[0])} watching` : 'Nobody else watching'}</span></div>
      ${pr.status === 'trial' ? (() => { const t = trialOf(w, p.id); const n = t?.sessions ?? 0; return `<div class="dim" style="font-size:12px;margin-bottom:8px" data-testid="trial-state">Trial: ${n} of ${TRIAL_SESSIONS} sessions${t?.ratings.length ? ` · ratings ${t.ratings.map((r) => r.toFixed(2)).join(', ')}` : ''}</div><div class="btns"><button class="btn" data-act="trialSession" data-arg="${p.id}" ${n >= TRIAL_SESSIONS ? 'disabled' : ''}>Trial session</button><button class="btn primary" data-act="trialSign" data-arg="${p.id}">Sign · ${money(Math.max(pr.askWage, askingWage(w, p.id)))}</button><button class="btn" data-act="trialRelease" data-arg="${p.id}">Release</button></div>`; })() : `<div class="btns"><button class="btn primary" data-act="trial" data-arg="${p.id}" ${pr.status !== 'open' || w.stage === 'solo' ? 'disabled' : ''}>Offer a trial</button><button class="btn" data-act="rescout" data-arg="${p.id}" ${pr.rescoutAt ? 'disabled' : ''}>${pr.rescoutAt ? `Back ${whenDay(w, pr.rescoutAt)}` : `Scout again · ${Math.round(PACING.rescoutMs / 3600000)}h`}</button></div>`}</div></div>`;
  },
  actions: {
    rescout: (app, id) => { if (scoutAgain(app.w!, id, app.now())) toast('Scout goes back for another look.'); app.render(); },
    trial: (app, id) => {
      const w = app.w!; const pr = w.prospects.find((x) => x.playerId === id)!;
      const p = w.players[id];
      if (p.contract) { toast(`Signed with ${w.orgs[p.contract.orgId]?.name}. Make a bid from their page.`); return; }
      const r = startTrial(w, id, app.now());
      toast(r.ok ? `${p.handle} starts a trial: ${TRIAL_SESSIONS} sessions, then sign or release.` : r.reason ?? 'No deal.');
      void pr; void offerContract;
      app.render();
    },
    trialSession: (app, id) => {
      const r = trialSession(app.w!, id, app.now());
      if (!r) { toast('No more sessions.'); return; }
      toast(`Rated ${r.rating.toFixed(2)}.${r.revealed ? ` Showed: ${TRAIT_BY_ID[r.revealed]?.name ?? r.revealed}.` : ''}`);
      app.save(true);
      app.render();
    },
    trialSign: (app, id) => { const r = endTrial(app.w!, id, true); if (r.ok) feedback('reward'); toast(r.ok ? `${app.w!.players[id].handle} signs.` : r.reason ?? 'No deal.'); app.render(); },
    trialRelease: (app, id) => { endTrial(app.w!, id, false); toast('Released after the trial.'); app.render(); },
  },
};

export const VIEWS: Record<string, Screen> = { report: reportView };
