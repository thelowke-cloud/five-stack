// The Playbook page (round 4): per map and side, your active plays as rows and the library below. A play's detail
// says what it does and what beats it, and "Watch it" runs it in the viewer (playdemo.ts).
import type { App, Screen } from '../app';
import { esc, icon, toast, off } from '../dom';
import { userOrg } from '../../engine/game';
import { bookOf, bookCap } from '../../engine/playbook';
import { libraryOf, playById, KIND_LABEL, type PlayDef } from '../../engine/plays';
import { MAP_IDS } from '../../engine/maps/maps';
import { STYLE_NAME } from '../../engine/style';
import { cap } from '../helpers';

let mapSel = MAP_IDS[0];
let sideSel: 'atk' | 'def' = 'atk';
let info: string | null = null;

const famBar = (f: number) => `<div class="bar fam"><i style="width:${Math.round(f * 100)}%"></i></div>`;
const tag = (p: PlayDef) => `${KIND_LABEL[p.kind]}${p.style ? ` · ${STYLE_NAME[p.style]}` : ''}`;
const needs = (p: PlayDef) => [p.needs.util?.length ? `utility: ${p.needs.util.join(', ')}` : '', p.needs.lurker ? 'a lurker' : '', p.needs.igl ? `a shot-caller of ${p.needs.igl}+` : '', p.pistol ? 'pistol rounds only' : '', p.antiSave ? 'only when they save' : ''].filter(Boolean).join(' · ') || 'nothing special';

const KIND_ORDER = ['exec', 'rush', 'split', 'default', 'mid', 'fake', 'lurk', 'pistol', 'antisave', 'standard', 'stack', 'crossfire', 'push', 'retake', 'dpistol'];
const KIND_GROUP: Record<string, string> = { exec: 'Executes', rush: 'Rushes', split: 'Splits', default: 'Defaults', mid: 'Mid control', fake: 'Fakes', lurk: 'Lurks', pistol: 'Pistol rounds', antisave: 'Against a save', standard: 'Standard setups', stack: 'Stacks', crossfire: 'Crossfires', push: 'Pushes', retake: 'Retakes', dpistol: 'Pistol rounds' };
const playbookView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w);
    const head = `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Playbook</h1></div>`;
    if (!o) return `${head}<div class="panel dim">You need a team first.</div>`;
    const book = bookOf(w, o);
    const capN = bookCap(w, o);
    const active = book.active[mapSel]?.[sideSel] ?? [];
    const lib = libraryOf(mapSel).filter((p) => p.side === sideSel);
    const owned = lib.filter((p) => book.owned.includes(p.id) && !active.includes(p.id));
    const locked = lib.filter((p) => !book.owned.includes(p.id));
    // round 5: the page is the active set and the next five you could add (best known first); the rest is one row
    const next = [...owned].sort((a, b) => (book.fam[b.id] ?? 0) - (book.fam[a.id] ?? 0)).slice(0, 5);
    const p = info ? playById(info) : null;
    const row = (x: PlayDef, act: string, tid = 'play') => `<div class="li play-row" data-testid="${tid}-${x.id}"><button class="main" data-act="pbInfo" data-arg="${x.id}"><div class="t">${esc(x.name)}</div><div class="s">${esc(tag(x))}</div></button>${famBar(book.fam[x.id] ?? 0)}${act}</div>`;
    return `${head}
      <div class="chips" data-testid="pb-maps">${MAP_IDS.map((m) => `<button class="chip ${m === mapSel ? 'on' : ''}" data-act="pbMap" data-arg="${m}">${esc(cap(m))}</button>`).join('')}</div>
      <div class="seg mt"><button class="${sideSel === 'atk' ? 'on' : ''}" data-act="pbSide" data-arg="atk">Attack</button><button class="${sideSel === 'def' ? 'on' : ''}" data-act="pbSide" data-arg="def">Defence</button></div>
      <div class="panel" data-testid="pb-active"><h2><span>Active</span><span class="dim">${active.length} of ${capN}</span></h2>
        <div class="list">${active.map((id) => playById(id)).filter(Boolean).map((x) => row(x!, `<button class="btn small" data-act="pbDrop" data-arg="${x!.id}" ${off(active.length <= 1, 'Keep at least one play')}>Drop</button>`)).join('')}</div>
        <div class="dim mt" style="font-size:12px">The caller picks from these each round: what fits the money, what has worked this map, and the read of the opponent. Familiarity grows when you run a play and when you practise.</div></div>
      <div class="panel" data-testid="pb-next"><h2><span>Next you can add</span><span class="dim">${owned.length ? `${Math.min(5, owned.length)} of ${owned.length}` : 'none'}</span></h2>
        <div class="list">${next.map((x) => row(x, `<button class="btn small" data-act="pbAdd" data-arg="${x.id}" ${off(active.length >= capN, `${capN} plays at most: drop one first`)}>Add</button>`)).join('') || '<div class="dim" style="font-size:12px">Every play you know is active. New ones come from your coach and analyst, from promotions, and from an opponent\u2019s tape.</div>'}</div></div>
      <details class="panel" data-testid="pb-all"><summary>All plays <span class="dim">${lib.length} on ${esc(cap(mapSel))}, by type</span></summary>
        ${KIND_ORDER.filter((k) => lib.some((x) => x.kind === k)).map((k) => `<div class="pb-kind">${esc(KIND_GROUP[k] ?? k)}</div><div class="list">${lib.filter((x) => x.kind === k).map((x) => book.owned.includes(x.id)
          ? row(x, active.includes(x.id) ? '<span class="pill lime">active</span>' : `<button class="btn small" data-act="pbAdd" data-arg="${x.id}" ${off(active.length >= capN, `${capN} plays at most: drop one first`)}>Add</button>`, 'pball')
          : `<div class="li play-row locked"><button class="main" data-act="pbInfo" data-arg="${x.id}"><div class="t">${icon('lock', 'ic s')} ${esc(x.name)}</div><div class="s">${esc(tag(x))}</div></button></div>`).join('')}</div>`).join('')}
        ${locked.length ? '<div class="dim mt" style="font-size:12px">Locked plays come from your coach and analyst, from promotions, and from an opponent\u2019s tape: copy a play you saw them run in a review or a scrim. A copied play starts unfamiliar.</div>' : ''}</details>
      ${p ? `<div class="sheet" data-act="pbClose"><div class="card opt-sheet" data-act="none" data-testid="play-detail"><div class="row between"><b>${esc(p.name)}</b><button class="back" data-act="pbClose" aria-label="Close">${icon('x', 'ic s')}</button></div>
        <div class="dim" style="font-size:12px">${esc(tag(p))} · ${esc(cap(p.map))} · ${p.side === 'atk' ? 'attack' : 'defence'} · ${p.loud >= 0.7 ? 'loud' : p.loud <= 0.3 ? 'quiet' : 'some noise'} · ${p.fast >= 0.7 ? 'fast' : p.fast <= 0.3 ? 'slow' : 'steady'}</div>
        <p class="how">${esc(p.how)}</p><p class="how"><b>Beaten by:</b> ${esc(p.weak)}</p><p class="how dim">Needs ${esc(needs(p))}.</p>
        ${book.owned.includes(p.id) ? `<div class="stat"><span class="dim">Familiarity</span>${famBar(book.fam[p.id] ?? 0)}<span class="v">${Math.round((book.fam[p.id] ?? 0) * 100)}</span></div>` : ''}
        <button class="btn primary wide mt" data-act="pbWatch" data-arg="${p.id}" data-testid="play-watch">${icon('play', 'ic s')}Watch it</button></div></div>` : ''}`;
  },
  onBack: (app) => { if (info) { info = null; app.render(); return true; } return false; },
  unmount() { info = null; },
  actions: {
    pbMap: (app, m) => { mapSel = m; app.render(); },
    pbSide: (app, s) => { sideSel = s as 'atk' | 'def'; app.render(); },
    pbInfo: (app, id) => { info = id; app.render(); },
    pbClose: (app) => { info = null; app.render(); },
    none: () => {},
    pbWatch: (app, id) => { info = null; app.push('live', `demo:${id}`); },
    pbAdd: (app, id) => {
      const w = app.w!; const o = userOrg(w); if (!o) return;
      const book = bookOf(w, o); const list = (book.active[mapSel] ??= { atk: [], def: [] })[sideSel];
      if (list.length >= bookCap(w, o) || list.includes(id)) return;
      list.push(id); app.save(true); toast(`${playById(id)!.name} is in the active set.`); app.render();
    },
    pbDrop: (app, id) => {
      const w = app.w!; const o = userOrg(w); if (!o) return;
      const book = bookOf(w, o); const a = book.active[mapSel]; if (!a || a[sideSel].length <= 1) return;
      a[sideSel] = a[sideSel].filter((x) => x !== id); app.save(true); app.render();
    },
  },
};
export const VIEWS: Record<string, Screen> = { playbook: playbookView };
