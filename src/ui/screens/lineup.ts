// The lineup before a match (round 4): each starter's fatigue and what playing tired costs, who to rest, and the
// sixth player: a bench player who plays one map of the series as its specialist. Without a lineup the standing
// order (rotate tired starters) decides, as for Autopilot matches.
import type { App, Screen } from '../app';
import { esc, icon, toast } from '../dom';
import { userOrg, poolOf } from '../../engine/game';
import { tiredCost, injured, LOAD } from '../../engine/load';

import { cap } from '../helpers';
import { ageLimited, tooYoung } from '../../engine/business';

const lineupView: Screen = {
  render(app, id) {
    const w = app.w!; const o = userOrg(w); const m = id ? w.matches[id] : undefined;
    const head = `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Lineup</h1></div>`;
    if (!o || !m || m.played) return `${head}<div class="panel dim">No match to set a lineup for.</div>`;
    curMatch = m.id;
    const lu = w.lineupFor?.matchId === m.id ? w.lineupFor : { matchId: m.id, rest: [] as string[], subs: {} as Record<string, { inId: string; outId: string }> };
    const ps = o.roster.map((pid) => w.players[pid]).filter(Boolean);
    const st = ps.slice(0, 5), bench = ps.slice(5);
    const limited = ageLimited(w.comps[m.compId]);
    const chips = (p: typeof ps[number]) => [
      limited && tooYoung(p, w.week) ? '<span class="pill coral">Under 18: sits out</span>' : '',
      injured(p, w.week) ? `<span class="pill coral">Out until week ${p.injuredUntil}</span>` : '',
      (p.burnout ?? 0) >= LOAD.burnForm ? '<span class="pill coral">Burnt out</span>' : (p.burnout ?? 0) >= LOAD.burnForm - 15 ? '<span class="pill">Worn down</span>' : '',
      (p.wrist ?? 0) >= LOAD.wristWarn ? '<span class="pill coral">Sore wrist</span>' : '',
    ].join('');
    const row = (p: typeof ps[number], starter: boolean) => {
      const c = tiredCost(p); const resting = lu.rest.includes(p.id);
      return `<div class="li lineup-row" data-testid="lu-${p.id}"><div class="main"><div class="t">${esc(p.handle)} <span class="dim">· ${esc(p.role)}</span> ${chips(p)}</div>
        <div class="s">Fatigue ${Math.round(p.fatigue)}${p.fatigue >= 20 ? ` · tired costs ${c.aim} aim, ${c.cons} consistency, ${c.react} ms` : ' · fresh'}</div></div>
        <div class="bar fam"><i class="${p.fatigue > 60 ? 'coral' : ''}" style="width:${Math.round(p.fatigue)}%"></i></div>
        ${starter && !p.isUser ? `<button class="btn small ${resting ? 'on' : ''}" data-act="luRest" data-arg="${p.id}" ${!bench.length ? 'disabled data-why="Nobody on the bench to come in"' : ''} data-testid="lu-rest-${p.id}">${resting ? 'Resting' : 'Rest'}</button>` : ''}</div>`;
    };
    const subRow = (mp: string) => {
      const cur = lu.subs[mp];
      const opts = [`<option value="${mp}||">Usual five</option>`, ...bench.flatMap((b) => st.filter((s) => !s.isUser).map((s) => `<option value="${mp}|${b.id}|${s.id}" ${cur?.inId === b.id && cur?.outId === s.id ? 'selected' : ''}>${esc(b.handle)} for ${esc(s.handle)}</option>`))];
      return `<div class="row between" style="margin:4px 0"><span>${esc(cap(mp))}</span><select data-change="luSub" data-testid="lu-sub-${mp}">${opts.join('')}</select></div>`;
    };
    return `${head}
      <div class="panel" data-testid="lineup"><h2><span>Starters</span><span class="dim">${lu.rest.length ? `${lu.rest.length} resting` : 'rest anyone tired'}</span></h2><div class="list">${st.map((p) => row(p, true)).join('')}</div></div>
      <div class="panel"><h2><span>Bench</span></h2>${bench.length ? `<div class="list">${bench.map((p) => row(p, false)).join('')}</div>` : '<div class="dim">Nobody on the bench. Sign a sixth player to rest anyone.</div>'}</div>
      ${bench.length ? `<div class="panel" data-testid="lineup-subs"><h2><span>Map specialist</span><span class="dim">swaps between maps are free</span></h2>${poolOf(w).map(subRow).join('')}
        <div class="dim mt" style="font-size:12px">A specialist knows the plays they practise with you; a stand-in signed this week knows none of them.</div></div>` : ''}
      <div class="btns mt"><button class="btn primary" data-act="luSave" data-arg="${m.id}" data-testid="lu-save">Use this lineup</button><button class="btn" data-act="luAuto" data-arg="${m.id}">Standing orders</button></div>`;
  },
  actions: {
    luRest: (app, pid) => { const lu = edit(app); lu.rest = lu.rest.includes(pid) ? lu.rest.filter((x) => x !== pid) : [...lu.rest, pid]; app.render(); },
    luSub: (app, v) => {
      const [mp, inId, outId] = v.split('|'); const lu = edit(app);
      if (inId && outId) lu.subs[mp] = { inId, outId }; else delete lu.subs[mp];
      app.render();
    },
    luSave: (app) => { const lu = edit(app); app.save(true); toast(lu.rest.length || Object.keys(lu.subs).length ? 'Lineup set for this match.' : 'The usual five.'); app.back(); },
    luAuto: (app) => { const w = app.w!; if (w.lineupFor?.matchId === curMatch) w.lineupFor = undefined; app.save(true); app.back(); },
  },
};
let curMatch = '';
/** The lineup for the match on screen (created on the first change). */
function edit(app: App): NonNullable<import('../../engine/world').World['lineupFor']> {
  const w = app.w!;
  if (w.lineupFor?.matchId !== curMatch) w.lineupFor = { matchId: curMatch, rest: [], subs: {} };
  return w.lineupFor;
}
export const VIEWS: Record<string, Screen> = { lineup: lineupView };
