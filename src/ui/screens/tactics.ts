// Tactics: the style triangle, the opponent page (what a review shows), prep slots and the
// result screen's "why" line.
import { regionOf, regionLine } from '../../engine/regions';
import { REGION_BY_ID } from '../../engine/names';
import type { App, Screen } from '../app';
import { esc, icon, mono, toast, off } from '../dom';
import { unlocked } from '../../engine/ladder';
import { userOrg, nextUserMatch } from '../../engine/game';
import { playOf, sideStyle, userEstimate, reviewedRecs, unreviewed, usePrep, prepState, reviewRate, PREP_LABEL, startersOf, bookOf, analystOf, type PrepAction } from '../../engine/playbook';
import { playShares, playById, learnPlay, answerFor, BOOK } from '../../engine/plays';
import { STYLE_IDS, STYLE_NAME, BEATS, BEAT_LINE, STYLE_HOW, playerFit, blendName, matchupLine, estBlend, pctRange, mainStyle, norm, setBlend, type StyleBlend, type StyleId, type Range } from '../../engine/style';
import { scrimAnswer, scrimChance, playScrim } from '../../engine/scrim';
import type { World } from '../../engine/world';
import type { MapResult, StyleTally } from '../../engine/match';
import { cap, oppOf } from '../helpers';

// ---------------------------------------------------------------- the triangle
// corners: tempo top, structure bottom left, reads bottom right
const TRI: Record<StyleId, [number, number]> = { tempo: [160, 34], structure: [38, 246], reads: [282, 246] };
function at(b: StyleBlend): [number, number] {
  const n = norm(b);
  return [STYLE_IDS.reduce((a, k) => a + n[k] * TRI[k][0], 0), STYLE_IDS.reduce((a, k) => a + n[k] * TRI[k][1], 0)];
}
function fromPoint(x: number, y: number): StyleBlend {
  // barycentric coordinates in the triangle, clamped to it
  const [x1, y1] = TRI.tempo, [x2, y2] = TRI.structure, [x3, y3] = TRI.reads;
  const d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3);
  let a = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / d;
  let b = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / d;
  a = Math.max(0, a); b = Math.max(0, b);
  let c = Math.max(0, 1 - a - b);
  const s = a + b + c; a /= s; b /= s; c /= s;
  const r = (v: number) => Math.round(v * 20) / 20;
  return norm({ tempo: r(a), structure: r(b), reads: r(c) });
}
// ---------------------------------------------------------------- triangle layout (no label overlaps)
export interface Box { x: number; y: number; w: number; h: number; kind: string }
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Rough text box: 9.5 px text is about 5.3 px a character. */
function textBox(x: number, y: number, text: string, size: number, anchor: 'start' | 'end' | 'middle', kind: string): Box {
  const w = text.length * size * 0.56, h = size + 2;
  const left = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return { x: left, y: y - size, w, h, kind };
}
function arrowGeom(from: StyleId, to: StyleId): [number, number, number, number] {
  const [ax, ay] = TRI[from], [bx, by] = TRI[to];
  const mx = ax + (bx - ax) * 0.5, my = ay + (by - ay) * 0.5;
  // pull the arrow inside the triangle a little and shorten it
  const cx = 160, cy = 175;
  const ix = mx + (cx - mx) * 0.08, iy = my + (cy - my) * 0.08;
  const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
  const ux = dx / L, uy = dy / L;
  return [ix - ux * 34, iy - uy * 34, ix + ux * 34, iy + uy * 34];
}
function reasonGeom(from: StyleId, to: StyleId, text: string): { x: number; y: number; l1: string; l2: string } {
  const [ax, ay] = TRI[from], [bx, by] = TRI[to];
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const cx = 160, cy = 175;
  const words = text.replace(/\.$/, '').split(' ');
  const half = Math.ceil(words.length / 2);
  return { x: mx + (cx - mx) * 0.3, y: my + (cy - my) * 0.3, l1: words.slice(0, half).join(' '), l2: words.slice(half).join(' ') };
}
export interface TriLayout {
  fixed: Box[];                                            // corners, reasons, arrows, the team and opponent marks
  dots: { x: number; y: number; name: string; lx: number; ly: number; anchor: 'start' | 'end' | 'middle'; box: Box }[];
}
/** Place every player's dot and name so no name touches another name, a dot, an arrow, a reason or a corner label. */
export function layoutTriangle(b: StyleBlend, players: { name: string; fit: StyleBlend }[], opp?: StyleBlend | null): TriLayout {
  const fixed: Box[] = [];
  for (const s of STYLE_IDS) {
    const [x, y] = TRI[s]; const lab = s === 'tempo' ? [x, y - 12] : [x, y + 22];
    fixed.push(textBox(lab[0], lab[1], STYLE_NAME[s], 13, 'middle', 'corner'));
    fixed.push({ x: x - 6, y: y - 6, w: 12, h: 12, kind: 'corner' });
  }
  for (const s of Object.keys(BEATS) as StyleId[]) {
    const r = reasonGeom(s, BEATS[s], BEAT_LINE[s]);
    fixed.push(textBox(r.x, r.y - 3, r.l1, 10.5, 'middle', 'reason'), textBox(r.x, r.y + 9, r.l2, 10.5, 'middle', 'reason'));
    const [sx, sy, ex, ey] = arrowGeom(s, BEATS[s]);
    for (let k = 0; k <= 10; k++) { const t = k / 10; fixed.push({ x: sx + (ex - sx) * t - 3, y: sy + (ey - sy) * t - 3, w: 6, h: 6, kind: 'arrow' }); }
  }
  const [tx, ty] = at(b);
  fixed.push({ x: tx - 10, y: ty - 10, w: 20, h: 20, kind: 'team' });
  if (opp) { const [ox, oy] = at(opp); fixed.push({ x: ox - 8, y: oy - 8, w: 16, h: 16, kind: 'opp' }, textBox(ox, oy - 11, 'them', 9, 'middle', 'opp')); }
  const taken: Box[] = [...fixed];
  const dots: TriLayout['dots'] = [];
  players.forEach((p) => {
    const f = p.fit; const lo = Math.min(f.tempo, f.structure, f.reads);
    const e = { tempo: Math.pow(f.tempo - lo + 0.02, 1.6), structure: Math.pow(f.structure - lo + 0.02, 1.6), reads: Math.pow(f.reads - lo + 0.02, 1.6) };
    let [x, y] = at(e);
    x = 160 + (x - 160) * 0.8; y = 175 + (y - 175) * 0.8;
    // try the dot where it belongs, then nudged a little at a time; the name takes the first free spot around it
    const x0 = x, y0 = y;
    let best: { x: number; y: number; c: [number, number, 'start' | 'end' | 'middle']; box: Box; dot: Box; n: number } | null = null;
    const shifts: [number, number][] = [[0, 0]];
    for (let r = 6; r <= 42; r += 6) shifts.push([0, r], [0, -r], [r, 0], [-r, 0], [r, r], [-r, r], [r, -r], [-r, -r]);
    for (const [sx, sy] of shifts) {
      x = x0 + sx; y = y0 + sy;
      const dot: Box = { x: x - 4, y: y - 4, w: 8, h: 8, kind: 'dot' };
      const dotHits = taken.filter((t) => overlap(t, dot)).length;
      const cands: [number, number, 'start' | 'end' | 'middle'][] = [[x + 6, y + 3, 'start'], [x - 6, y + 3, 'end'], [x, y - 7, 'middle'], [x, y + 13, 'middle'], [x + 6, y + 13, 'start'], [x - 6, y - 5, 'end'], [x + 6, y - 5, 'start'], [x - 6, y + 13, 'end']];
      for (const c of cands) {
        const box = textBox(c[0], c[1], p.name, 9.5, c[2], 'name');
        const inside = box.x >= 0 && box.x + box.w <= 320 && box.y >= 0 && box.y + box.h <= 280;
        const n = dotHits * 2 + taken.filter((t) => overlap(t, box)).length + (overlap(box, dot) ? 1 : 0) + (inside ? 0 : 5) + Math.hypot(sx, sy) / 1000;
        if (!best || n < best.n) best = { x, y, c, box, dot, n };
      }
      if (best && best.n < 1) break;
    }
    x = best!.x; y = best!.y;
    taken.push(best!.dot, best!.box);
    dots.push({ x, y, name: p.name, lx: best!.c[0], ly: best!.c[1], anchor: best!.c[2], box: best!.box });
  });
  return { fixed, dots };
}

function arrow(from: StyleId, to: StyleId): string {
  const [sx, sy, ex, ey] = arrowGeom(from, to);
  return `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" class="tri-arrow" marker-end="url(#ah)"/>`;
}
/** Reason text sits inside the triangle, between the arrow and the centre, on two short lines. */
function reasonText(from: StyleId, to: StyleId, text: string): string {
  const r = reasonGeom(from, to, text);
  return `<text x="${r.x.toFixed(0)}" y="${(r.y - 3).toFixed(0)}" text-anchor="middle" class="tri-reason"><tspan x="${r.x.toFixed(0)}">${esc(r.l1)}</tspan><tspan x="${r.x.toFixed(0)}" dy="12">${esc(r.l2)}</tspan></text>`;
}

export function triangleSvg(w: World, b: StyleBlend, players: { name: string; fit: StyleBlend }[], opp?: StyleBlend | null): string {
  const pts = `${TRI.tempo.join(',')} ${TRI.structure.join(',')} ${TRI.reads.join(',')}`;
  const arrows = (Object.keys(BEATS) as StyleId[]).map((s) => arrow(s, BEATS[s])).join('');
  const reasons = (Object.keys(BEATS) as StyleId[]).map((s) => reasonText(s, BEATS[s], BEAT_LINE[s])).join('');
  const corners = STYLE_IDS.map((s) => { const [x, y] = TRI[s]; const lab = s === 'tempo' ? [x, y - 12] : [x, y + 22]; return `<circle cx="${x}" cy="${y}" r="5" class="tri-corner"/><text x="${lab[0]}" y="${lab[1]}" text-anchor="middle" class="tri-label">${STYLE_NAME[s]}</text>`; }).join('');
  // each player's fit, sharpened so differences show (a player sits toward the style they suit best); names never overlap
  const lay = layoutTriangle(b, players, opp);
  const dots = lay.dots.map((d) => `<g class="tri-player"><circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="3.5"/><text x="${d.lx.toFixed(1)}" y="${d.ly.toFixed(1)}" text-anchor="${d.anchor}">${esc(d.name)}</text></g>`).join('');
  const [tx, ty] = at(b);
  const oppDot = opp ? (() => { const [ox, oy] = at(opp); return `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="7" class="tri-opp"/><text x="${ox.toFixed(1)}" y="${(oy - 11).toFixed(1)}" text-anchor="middle" class="tri-opplab">them</text>`; })() : '';
  void w;
  return `<svg class="tri" id="tri" viewBox="0 0 320 280" role="img" aria-label="Style triangle">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="tri-head"/></marker></defs>
    <polygon points="${pts}" class="tri-body"/>${arrows}${reasons}${corners}${dots}${oppDot}
    <circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="9" class="tri-team"/><text x="${tx.toFixed(1)}" y="${(ty + 3.5).toFixed(1)}" text-anchor="middle" class="tri-teamlab">US</text>
  </svg>`;
}

function famBars(fam: StyleBlend, fit: StyleBlend): string {
  return STYLE_IDS.map((s) => `<div class="stat"><span class="dim">${STYLE_NAME[s]}</span><div class="bar dual"><i style="width:${Math.round(fam[s] * 100)}%"></i><b style="left:${Math.round(fit[s] * 100)}%"></b></div><span class="v">${Math.round(fam[s] * 100)}</span></div>`).join('');
}

const tacticsView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w);
    if (!o) return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Tactics</h1></div><div class="panel dim">You need a team first.</div>`;
    const ps = playOf(w, o);
    const st = startersOf(w, o);
    const { fit } = sideStyle(w, o, st);
    const players = st.map((p) => ({ name: p.handle, fit: playerFit(p) }));
    const pending = (app as App & { pendingBlend?: StyleBlend }).pendingBlend;
    const b = pending ?? ps.blend;
    const fitRows = st.map((p) => { const f = playerFit(p); const best = STYLE_IDS.reduce((a, k) => (f[k] > f[a] ? k : a), 'tempo' as StyleId); return `<tr><td>${esc(p.handle)}</td>${STYLE_IDS.map((k) => `<td class="n ${k === best ? 'lime' : ''}">${Math.round(f[k] * 100)}</td>`).join('')}</tr>`; }).join('');
    const changed = pending && STYLE_IDS.some((k) => Math.abs(pending[k] - ps.blend[k]) > 0.01);
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Tactics</h1></div>
      <div class="panel" data-testid="tactics"><h2><span>${esc(blendName(b))}</span><span class="dim">tap the triangle</span></h2>
        ${triangleSvg(w, b, players)}
        <div class="grid3 mt">${STYLE_IDS.map((s) => `<button class="btn small ${b[s] >= 0.99 ? 'on' : ''}" data-act="tacPreset" data-arg="${s}">${STYLE_NAME[s]}</button>`).join('')}</div>
        <button class="btn small wide mt" data-act="tacPreset" data-arg="blend">Even blend</button>
        ${changed ? `<div class="dim mt" style="font-size:12px">Changing the book costs familiarity across all three styles.</div><button class="btn primary wide mt" data-act="tacSave">Use this</button>` : ''}
      </div>
      <div class="panel"><h2><span>What each style does</span></h2>${STYLE_IDS.map((s) => `<p class="how"><b>${STYLE_NAME[s]}.</b> ${esc(STYLE_HOW[s])} ${esc(BEAT_LINE[s])}</p>`).join('')}</div>
      <div class="panel"><h2><span>Playbook</span><span class="dim">familiarity · marker = roster fit</span></h2>${famBars(ps.fam, fit)}
        <div class="dim mt" style="font-size:12px">Familiarity grows with matches, practice and scrims. A style the roster does not fit stays weak however much you run it.</div></div>
      <div class="panel"><h2><span>Fit by player</span></h2><table class="table"><tr><th>Player</th>${STYLE_IDS.map((s) => `<th class="n">${STYLE_NAME[s].slice(0, 5)}</th>`).join('')}</tr>${fitRows}</table></div>`;
  },
  mount(app, el) {
    const svg = el.querySelector('#tri') as SVGSVGElement | null;
    if (!svg) return;
    svg.addEventListener('click', (e) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 320, y = ((e.clientY - r.top) / r.height) * 280;
      (app as App & { pendingBlend?: StyleBlend }).pendingBlend = fromPoint(x, y);
      app.render();
    });
  },
  actions: {
    tacPreset: (app, s) => { (app as App & { pendingBlend?: StyleBlend }).pendingBlend = s === 'blend' ? norm({ tempo: 1, structure: 1, reads: 1 }) : { tempo: s === 'tempo' ? 1 : 0, structure: s === 'structure' ? 1 : 0, reads: s === 'reads' ? 1 : 0 }; app.render(); },
    tacSave: (app) => {
      const a = app as App & { pendingBlend?: StyleBlend }; const o = userOrg(app.w!);
      if (!o || !a.pendingBlend) return;
      setBlend(playOf(app.w!, o), a.pendingBlend);
      a.pendingBlend = undefined;
      toast(`Playbook set: ${blendName(playOf(app.w!, o).blend)}.`);
      app.render();
    },
  },
};

// ---------------------------------------------------------------- opponent page
function rangeBar(label: string, r: Range): string {
  return `<div class="rangebar"><span class="dim">${esc(label)}</span><div class="rb"><i style="left:${(r.lo * 100).toFixed(1)}%;width:${((r.hi - r.lo) * 100).toFixed(1)}%"></i><b style="left:${(r.mid * 100).toFixed(1)}%"></b></div><span class="v">${pctRange(r)}</span></div>`;
}
/** The plays the tape shows them running, as ranges; copy one (it starts unfamiliar), or set your answer to it. */
function theirPlays(app: App, oppId: string, recs: { m: string; pl?: string }[], canAnswer: boolean): string {
  const w = app.w!; const o = userOrg(w); if (!o) return '';
  const shares = playShares(recs, analystOf(w, o)).filter((x) => x.rounds >= 2).slice(0, 8);
  if (!shares.length) return '';
  const book = bookOf(w, o);
  return `<div class="panel" data-testid="their-plays"><h2><span>Plays they run</span><span class="dim">share of their rounds on that side</span></h2>
    ${shares.map((x) => { const p = playById(x.id)!; const ans = p.side === 'atk' ? answerFor(book, p.id) : null; const set = w.prep?.answer?.[p.map] === ans && !!ans;
      return `<div class="rangebar"><span class="dim">${esc(p.name)} · ${esc(cap(p.map))}</span><div class="rb"><i style="left:${(x.lo * 100).toFixed(1)}%;width:${((x.hi - x.lo) * 100).toFixed(1)}%"></i><b style="left:${(x.mid * 100).toFixed(1)}%"></b></div><span class="v">${Math.round(x.lo * 100)}–${Math.round(x.hi * 100)}%</span></div>
      <div class="row" style="gap:6px;margin:2px 0 8px">${book.owned.includes(p.id) ? '<span class="pill">In your book</span>' : `<button class="btn small" data-act="oppCopy" data-arg="${p.id}" data-testid="copy-${p.id}">Copy</button>`}
      ${p.side === 'atk' ? (set ? `<span class="pill">Answer set: ${esc(playById(ans!)!.name)}</span>` : `<button class="btn small" data-act="oppAnswer" data-arg="${oppId}|${p.id}" ${off(!canAnswer || !ans, !ans ? 'None of your active defence plays on this map answers it' : 'Answers use a prep slot before your next match against them')}>Answer${ans ? `: ${esc(playById(ans)!.name)}` : ''}</button>`) : ''}</div>`; }).join('')}
    <div class="dim" style="font-size:12px">An answer makes your caller lean on that defence on that map. It uses a prep slot.</div></div>`;
}
const oppView: Screen = {
  render(app, id) {
    const w = app.w!; const opp = w.orgs[id!]; const o = userOrg(w);
    if (!opp || !o) return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Opponent</h1></div>`;
    const e = userEstimate(w, opp.id);
    const recs = reviewedRecs(w, opp.id).sort((a, b) => b.w - a.w);
    const left = unreviewed(w, opp.id).length;
    const m = nextUserMatch(w);
    const isNext = m && oppOf(w, m) === opp.id;
    const slots = m ? prepState(w, m.id) : { used: [], left: 0 };
    const mine = playOf(w, o).blend;
    const line = matchupLine(mine, e ? estBlend(e) : mine, !!e);
    const chance = scrimChance(w, opp.id);
    const hide = !!(app as App & { hideBook?: boolean }).hideBook;
    const byMap = e ? Object.entries(e.siteAByMap).sort((a, b) => b[1].n - a[1].n) : [];
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>${esc(opp.name)}</h1></div>
      <div class="panel" data-testid="opp-page"><div class="row between"><div class="row">${mono(opp.name, opp.color, true)}<div><div style="font-weight:600">${esc(opp.name)}</div><div class="dim" style="font-size:12px">${esc(opp.tag)} · rep ${Math.round(opp.rep)}${opp.isRival ? ' · rival' : ''}</div><div class="dim" style="font-size:12px" data-testid="opp-region">${esc(REGION_BY_ID[regionOf(w, opp)]?.name ?? '')}: ${esc(regionLine(regionOf(w, opp)).split(', ').slice(0, 2).join(', '))}</div></div></div></div>
        <div class="matchline mt">${esc(line)}</div></div>
      <div class="panel"><h2><span>What the tape shows</span><span class="dim">${recs.length} map${recs.length === 1 ? '' : 's'} reviewed</span></h2>
        ${e ? `${STYLE_IDS.map((s) => rangeBar(STYLE_NAME[s], e.style[s])).join('')}
          ${rangeBar('Hits A', e.siteA)}
          ${byMap.slice(0, 3).map(([mp, r]) => rangeBar(`A on ${cap(mp)}`, r)).join('')}
          ${rangeBar('Pistol to A', e.pistolA)}${rangeBar('Saves', e.save)}
          ${e.pace ? `<div class="rangebar"><span class="dim">First contact</span><div class="dim" style="font-size:12px">${e.pace.lo.toFixed(0)}–${e.pace.hi.toFixed(0)} s into the round</div></div>` : ''}
          <div class="dim mt" style="font-size:12px">Ranges narrow with more games. Recent games count most. Your analyst reads the same tape more precisely.</div>`
          : '<div class="dim">Nothing reviewed yet. Every map you review narrows the read.</div>'}
      </div>
      ${theirPlays(app, opp.id, recs, !!isNext && slots.left > 0)}
      <div class="panel"><h2><span>Prep</span>${m ? `<span class="dim">${slots.left} of 2 slots before the next match</span>` : ''}</h2>
        <button class="btn wide" data-act="oppReview" data-arg="${opp.id}" ${off(!m || slots.left <= 0 || !left, !m ? 'No match coming up: prep slots open before a match' : slots.left <= 0 ? 'Both prep slots are used for this match' : 'Every game on file is reviewed')}>${icon('film', 'ic s')}Review more · ${Math.min(left, reviewRate(w))} map${Math.min(left, reviewRate(w)) === 1 ? '' : 's'} (${left} on file)</button>
        <div class="row between mt"><label class="row" style="gap:8px;font-size:13px"><input type="checkbox" data-change="toggleHide" ${hide ? 'checked' : ''}/> Hide our playbook</label><span class="dim" style="font-size:12px">${opp.isRival ? 'They refuse' : `${Math.round(chance * 100)}% they say yes`}</span></div>
        <button class="btn wide mt" data-act="oppScrim" data-arg="${opp.id}" ${off(!unlocked(w, 'scrims') || !m || slots.left <= 0, !unlocked(w, 'scrims') ? 'Locked: scrims unlock in Intermediate' : !m ? 'No match coming up: prep slots open before a match' : 'Both prep slots are used for this match')}>${!unlocked(w, 'scrims') ? icon('lock', 'ic s') : ''}${icon('swap', 'ic s')}Request scrim</button>
        <div class="dim mt" style="font-size:12px">${isNext ? 'Next opponent.' : 'Not your next opponent: a scrim still teaches both teams.'} A scrim shows them your habits too. Hiding the book leaks less and teaches you less.</div>
      </div>
      ${recs.length ? `<div class="panel"><h2><span>Reviewed games</span></h2><div class="list">${recs.slice(0, 10).map((r) => `<div class="li"><div class="main"><div class="t">${esc(cap(r.m))} vs ${esc(w.orgs[r.o]?.name ?? '?')}${r.sc ? ' <span class="pill">scrim</span>' : ''}</div><div class="s">Week ${r.w} · ${r.r} attack rounds · A ${r.a}/${r.h} · ${STYLE_IDS.map((s, j) => `${STYLE_NAME[s].slice(0, 1)} ${r.st[j]}`).join(' ')}</div></div></div>`).join('')}</div></div>` : ''}`;
  },
  actions: {
    oppReview: (app, id) => {
      const w = app.w!; const m = nextUserMatch(w); if (!m) return;
      const line = usePrep(w, m.id, id, 'review');
      toast(line ?? 'No prep slots left.');
      app.render();
    },
    oppCopy: (app, id) => {
      const w = app.w!; const o = userOrg(w); if (!o) return;
      if (learnPlay(bookOf(w, o), id, BOOK.copyFam)) { toast(`${playById(id)!.name} copied. It starts unfamiliar: add it on the Playbook page.`); app.save(true); }
      app.render();
    },
    oppAnswer: (app, arg) => {
      const w = app.w!; const o = userOrg(w); const m = nextUserMatch(w); if (!o || !m) return;
      const [opp, id] = arg.split('|'); const ans = answerFor(bookOf(w, o), id); if (!ans) return;
      const line = usePrep(w, m.id, opp, 'answer');
      if (!line) { toast('No prep slots left.'); return; }
      w.prep!.answer = { ...(w.prep!.answer ?? {}), [playById(id)!.map]: ans };
      toast(`Against ${playById(id)!.name}: ${playById(ans)!.name}.`);
      app.save(true); app.render();
    },
    toggleHide: (app) => { const a = app as App & { hideBook?: boolean }; a.hideBook = !a.hideBook; },
    oppScrim: (app, id) => {
      const w = app.w!; const m = nextUserMatch(w); if (!m) return;
      if (prepState(w, m.id).left <= 0) { toast('No prep slots left.'); return; }
      const ans = scrimAnswer(w, id);
      if (!ans.ok) { toast(ans.why); return; }
      const r = playScrim(w, id, !!(app as App & { hideBook?: boolean }).hideBook, app.now());
      if (!r) return;
      usePrep(w, m.id, id, 'scrim');
      app.save(true);
      app.push('live', `detail:${r.detailId}`);
    },
  },
};

// ---------------------------------------------------------------- prep slots on Home
export function prepPanel(app: App): string {
  const w = app.w!; const o = userOrg(w); const m = nextUserMatch(w);
  if (!o || !m) return '';
  const oppId = oppOf(w, m); const opp = w.orgs[oppId];
  const st = prepState(w, m.id);
  const e = userEstimate(w, oppId);
  const line = matchupLine(playOf(w, o).blend, e ? estBlend(e) : playOf(w, o).blend, !!e);
  const acts: PrepAction[] = ['practice', 'review', 'scrim', 'rest'];
  const slots = Array.from({ length: 2 }, (_, i) => { const u = st.used[i] as PrepAction | undefined; return `<div class="slot ${u ? 'used' : ''}">${u ? esc(PREP_LABEL[u]) : 'Open slot'}</div>`; }).join('');
  return `<div class="panel" data-testid="prep"><h2><span>Prep</span><span class="dim">${st.left} of 2 left</span></h2>
    <div class="matchline">${esc(line)}</div>
    <div class="slots mt">${slots}</div>
    ${st.left > 0 ? `<div class="grid2 mt">${acts.map((a) => a === 'scrim' && !unlocked(w, 'scrims') ? `<button class="btn small locked" data-act="prep" data-arg="${a}|${oppId}" aria-disabled="true" data-why="Locked: scrims unlock in Intermediate">${icon('lock', 'ic s')}${esc(PREP_LABEL[a])}</button>` : `<button class="btn small" data-act="prep" data-arg="${a}|${oppId}">${esc(PREP_LABEL[a])}</button>`).join('')}</div>` : ''}
    <div class="row between mt"><button class="btn ghost small" data-act="open" data-arg="opp|${oppId}">${esc(opp?.name ?? '')} file</button><button class="btn ghost small" data-act="open" data-arg="tactics">Tactics</button></div>
  </div>`;
}
export const prepActions: Screen['actions'] = {
  prep: (app, arg) => {
    const [a, oppId] = arg.split('|') as [PrepAction, string];
    const w = app.w!; const m = nextUserMatch(w); if (!m) return;
    if (a === 'scrim') { app.push('opp', oppId); return; }
    const line = usePrep(w, m.id, oppId, a);
    toast(line ?? 'No prep slots left.');
    app.render();
  },
};

// ---------------------------------------------------------------- the "why" line
/** One sentence on why the map went the way it did, from the sim's own counters. */
export function whyLine(mp: MapResult, me: 0 | 1 = 0): string | null {
  if (!mp.tally) return null;
  const mine = mp.tally[me], theirs = mp.tally[1 - me];
  const won = mp.winner === me;
  const cands: { s: number; t: string }[] = [];
  const add = (s: number, t: string) => cands.push({ s, t });
  const rounds = (t: StyleTally) => STYLE_IDS.reduce((a, k) => a + t.rounds[k], 0);
  // the loser's rushes into held utility, or the winner's
  if (mine.rushes >= 4 && mine.rushStopped >= 3) add(mine.rushStopped / mine.rushes * 3 + (won ? 0 : 1), `Their held utility stopped ${mine.rushStopped} of your ${mine.rushes} rushes.`);
  if (theirs.rushes >= 4 && theirs.rushStopped >= 3) add(theirs.rushStopped / theirs.rushes * 3 + (won ? 1 : 0), `Your held utility stopped ${theirs.rushStopped} of their ${theirs.rushes} rushes.`);
  if (mine.baited >= 3) add(mine.baited / 3 + (won ? 1 : 0), `You baited out their held mollies ${mine.baited} times before going in.`);
  if (theirs.baited >= 3) add(theirs.baited / 3 + (won ? 0 : 1), `They baited out your held mollies ${theirs.baited} times before going in.`);
  if (mine.peekKills >= 4) add(mine.peekKills / 3 + (won ? 1 : 0), `Your forward pushes on defence picked off ${mine.peekKills} players early.`);
  if (theirs.peekKills >= 4) add(theirs.peekKills / 3 + (won ? 0 : 1), `Their forward pushes caught ${theirs.peekKills} of your players before you set up.`);
  if (mine.antiExec >= 3) add(mine.antiExec / 2.5 + (won ? 1 : 0), `You hit their executes ${mine.antiExec} times before they went.`);
  if (theirs.antiExec >= 3) add(theirs.antiExec / 2.5 + (won ? 0 : 1), `They hit your executes ${theirs.antiExec} times before they went.`);
  if (mine.known >= 8) add(mine.known / 6 + (won ? 1 : 0), `You had their spots read: ${mine.known} duels on angles you had seen before.`);
  if (theirs.known >= 8) add(theirs.known / 6 + (won ? 0 : 1), `They had your spots read: ${theirs.known} duels on angles they had seen before.`);
  if (mine.lurkKills >= 4) add(mine.lurkKills / 3 + (won ? 1 : 0), `Your lurker got ${mine.lurkKills} kills behind their rotations.`);
  if (theirs.lurkKills >= 4) add(theirs.lurkKills / 3 + (won ? 0 : 1), `Their lurker got ${theirs.lurkKills} kills behind your rotations.`);
  // utility that won rounds without a duel
  const n = (t: StyleTally, k: keyof StyleTally) => (t[k] as number | undefined) ?? 0;
  if (n(mine, 'sync') + n(mine, 'noSync') >= 6 && n(mine, 'noSync') >= 4) add(n(mine, 'noSync') / 3 + (won ? 0 : 1), `Your executes went in out of sync ${n(mine, 'noSync')} times: late smokes, one at a time through the door.`);
  if (n(theirs, 'sync') >= 5) add(n(theirs, 'sync') / 4 + (won ? 0 : 1), `Their executes landed in sync ${n(theirs, 'sync')} times: smokes, flashes and the entry together.`);
  if (n(mine, 'sync') >= 5) add(n(mine, 'sync') / 4 + (won ? 1 : 0), `Your executes landed in sync ${n(mine, 'sync')} times: smokes, flashes and the entry together.`);
  if (n(mine, 'denyWon') >= 3) add(n(mine, 'denyWon') / 2 + (won ? 1 : 0), `Your mollies on the spike ran the clock out ${n(mine, 'denyWon')} times.`);
  if (n(theirs, 'denyWon') >= 3) add(n(theirs, 'denyWon') / 2 + (won ? 0 : 1), `Their mollies on the spike ran the clock out ${n(theirs, 'denyWon')} times.`);
  if (n(mine, 'plantStall') >= 4) add(n(mine, 'plantStall') / 3 + (won ? 1 : 0), `You burned the plant ${n(mine, 'plantStall')} times and made them wait.`);
  if (n(theirs, 'plantStall') >= 4) add(n(theirs, 'plantStall') / 3 + (won ? 0 : 1), `They burned your plant ${n(theirs, 'plantStall')} times.`);
  if (n(mine, 'retakeWon') >= 2) add(n(mine, 'retakeWon') / 1.5 + (won ? 1 : 0), `Your retake utility won ${n(mine, 'retakeWon')} defuses: the spike smoked off, the corners burned.`);
  if (n(theirs, 'retakeWon') >= 2) add(n(theirs, 'retakeWon') / 1.5 + (won ? 0 : 1), `Their retake utility won ${n(theirs, 'retakeWon')} defuses: the spike smoked off, the corners burned.`);
  // positioning, when it decided the map
  const pm = mp.perc?.[me], po = mp.perc?.[1 - me];
  if (pm && po) {
    if (pm.outCone >= 4 && pm.outCone - po.outCone >= 3) add(pm.outCone / 3 + (won ? 0 : 1), `${pm.outCone} of your deaths came from outside your view.`);
    if (po.outCone >= 4 && po.outCone - pm.outCone >= 3) add(po.outCone / 3 + (won ? 1 : 0), `You caught them looking the other way ${po.outCone} times.`);
    if (pm.crossfire >= 3) add(pm.crossfire / 2.5 + (won ? 1 : 0), `Your crossfires took ${pm.crossfire} of them.`);
    if (po.crossfire >= 3) add(po.crossfire / 2.5 + (won ? 0 : 1), `You walked into ${po.crossfire} crossfires.`);
    if (pm.flank >= 3) add(pm.flank / 2.5 + (won ? 1 : 0), `${pm.flank} kills came from behind their lines.`);
    if (po.flank >= 3) add(po.flank / 2.5 + (won ? 0 : 1), `They got behind you ${po.flank} times.`);
    if (pm.caughtOpen >= 3) add(pm.caughtOpen / 2.5 + (won ? 0 : 1), `You were caught in the open ${pm.caughtOpen} times on rotations.`);
    if (pm.untraded - po.untraded >= 5) add((pm.untraded - po.untraded) / 4 + (won ? 0 : 1), `${pm.untraded} of your deaths went untraded: too far apart.`);
  }
  // fallback: which style carried the rounds
  const side = won ? mine : theirs;
  if (rounds(side) >= 8) {
    const best = STYLE_IDS.filter((k) => side.rounds[k] >= 4).sort((a, b) => side.won[b] / side.rounds[b] - side.won[a] / side.rounds[a])[0];
    if (best) add(0.5, `${won ? 'Your' : 'Their'} ${STYLE_NAME[best]} rounds won ${side.won[best]} of ${side.rounds[best]}.`);
  }
  if (!cands.length) return null;
  return cands.sort((a, b) => b.s - a.s)[0].t;
}

export function styleOfRound(st: [StyleId | null, StyleId | null] | undefined, me: 0 | 1 = 0): string {
  if (!st || !st[0] || !st[1]) return '';
  return `${STYLE_NAME[st[me]!]} v ${STYLE_NAME[st[1 - me]!]}`;
}

export const VIEWS: Record<string, Screen> = { tactics: tacticsView, opp: oppView };
export { mainStyle };
