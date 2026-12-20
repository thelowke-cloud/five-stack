// World rankings, the stats hub (maps, styles, pistols, heatmaps, a radar over time), season awards, the
// records book and the replay archive. Reached from Compete.
import type { App, Screen } from '../app';
import { capList, esc, icon, mono, toast, off } from '../dom';
import { rankings, playerRankings, statsHub, histOf, pinRound, unpin, HEAT_GRID } from '../../engine/history';
import { tierLabel } from '../../engine/game';
import { getMap, MAP_IDS } from '../../engine/maps/maps';
import { STYLE_IDS, STYLE_NAME } from '../../engine/style';
import { STAT_KEYS, STAT_LABEL } from '../../engine/types';
import { isOpen, lockReason, pinSlots } from '../../engine/unlocks';
import { pageHead } from './menu';
import { cap } from '../helpers';
import { feedback } from '../feel';

const pct = (w: number, n: number) => (n ? `${Math.round((w / n) * 100)}%` : '–');
function locked(app: App, id: string, title: string): string | null {
  return isOpen(app.w!, id) ? null : `${pageHead(title)}<div class="panel"><div class="why-off">${icon('lock', 'ic s')} ${esc(lockReason(app.w!, id))}</div></div>`;
}

/** The buttons on Compete (locked ones say what opens them). */
export function historyLinks(app: App): string {
  const w = app.w!;
  const items: [string, string, string][] = [['rankings', 'rankings', 'World rankings'], ['statsHub', 'stats', 'Stats hub'], ['awards', 'awards', 'Season awards'], ['records', 'records', 'Records book'], ['replays', 'replays', 'Replay archive']];
  return `<div class="panel"><h2><span>The world</span></h2><div class="grid2">${items.map(([id, view, name]) => isOpen(w, id)
    ? `<button class="btn small" data-act="open" data-arg="${view}" data-testid="h-${view}">${esc(name)}</button>`
    : `<button class="btn small off" aria-disabled="true" data-why="${esc(lockReason(w, id))}" data-testid="h-${view}">${icon('lock', 'ic s')}${esc(name)}</button>`).join('')}</div></div>`;
}

let rankTab: 'teams' | 'players' = 'teams';
const rankingsView: Screen = {
  actions: { rankTab: (app, t) => { rankTab = t as 'teams' | 'players'; app.render(); } },
  render(app) {
    const lock = locked(app, 'rankings', 'World rankings'); if (lock) return lock;
    const w = app.w!;
    const tabs = `<div class="seg" style="margin:8px 0">${(['teams', 'players'] as const).map((t) => `<button class="${rankTab === t ? 'on' : ''}" data-act="rankTab" data-arg="${t}" data-testid="rank-${t}">${t === 'teams' ? 'Teams' : 'Players'}</button>`).join('')}</div>`;
    const mvA = (x: { prev: number | null; place: number }) => x.prev === null ? '<span class="mv new">new</span>' : x.prev > x.place ? `<span class="mv up">▲${x.prev - x.place}</span>` : x.prev < x.place ? `<span class="mv down">▼${x.place - x.prev}</span>` : '<span class="mv same">–</span>';
    if (rankTab === 'players') {
      const pr = playerRankings(w);
      const top = pr.slice(0, 12), mineRows = pr.filter((x) => (x.mine || x.you) && x.place > 12);
      const show = [...top, ...mineRows, ...pr.slice(12, 30).filter((x) => !mineRows.includes(x))];
      return `${pageHead('World rankings')}${tabs}
        <div class="panel"><div class="dim" style="font-size:12px">Every player with five rated matches: recent ratings, weighed by the strength of their team. Your players are marked.</div></div>
        <div class="panel"><div class="list" data-testid="player-rankings">${capList(show.map((x) => `<div class="li rank-row${x.mine || x.you ? ' you' : ''}" data-act="open" data-arg="player|${x.id}"><span class="num rk">${x.place}</span>${mono(x.handle, x.color)}<div class="main"><div class="t">${esc(x.handle)}${x.you ? ' <span class="pill lime">you</span>' : ''}</div><div class="s">${esc(x.org)}</div></div><span class="num">${x.pts}</span>${mvA(x)}</div>`), 12, 'players', 'rankings-all')}</div></div>`;
    }
    const r = rankings(w);
    const mine = r.find((x) => x.you);
    const show = r.slice(0, 30).filter((x) => x !== mine || x.place <= 12);
    if (mine && mine.place > 12) show.splice(12, 0, mine);
    const arrow = (x: typeof r[number]) => x.prev === null ? '<span class="mv new">new</span>' : x.prev > x.place ? `<span class="mv up">▲${x.prev - x.place}</span>` : x.prev < x.place ? `<span class="mv down">▼${x.place - x.prev}</span>` : '<span class="mv same">–</span>';
    return `${pageHead('World rankings')}${tabs}
      <div class="panel"><div class="dim" style="font-size:12px">Every team, by a rating that moves with each result: more for big stages and for upsets. Arrows: places since last week.</div></div>
      <div class="panel"><div class="list" data-testid="rankings">${capList(show.map((x) => `<div class="li rank-row${x.you ? ' you' : ''}" data-act="open" data-arg="opp|${x.id}" data-flip="rk:${x.id}"><span class="num rk">${x.place}</span>${mono(x.name, x.color)}<div class="main"><div class="t">${esc(x.name)}</div><div class="s">${esc(x.tier === 'partner' ? 'Partner' : tierLabel(x.tier))}</div></div><span class="num">${x.pts}</span>${arrow(x)}</div>`), 12, 'teams', 'rankings-all')}</div></div>`;
  },
};

function heatSvg(map: string, k: number[], d: number[], mode: 'k' | 'd'): string {
  const cm = getMap(map);
  const vals = mode === 'k' ? k : d; const max = Math.max(1, ...vals);
  const W = 320, H = Math.round((cm.h / cm.w) * W);
  const cw = W / HEAT_GRID, ch = H / HEAT_GRID;
  const nodes = cm.nodes.map((n) => `<circle cx="${((n.x / cm.w) * W).toFixed(1)}" cy="${((n.y / cm.h) * H).toFixed(1)}" r="1.6" class="hm-node"/>`).join('');
  const cells = vals.map((v, i) => v ? `<rect x="${((i % HEAT_GRID) * cw).toFixed(1)}" y="${(Math.floor(i / HEAT_GRID) * ch).toFixed(1)}" width="${cw.toFixed(1)}" height="${ch.toFixed(1)}" class="hm-${mode}" style="opacity:${(0.15 + 0.75 * (v / max)).toFixed(2)}"/>` : '').join('');
  return `<svg class="heat" viewBox="0 0 ${W} ${H}" role="img" aria-label="${mode === 'k' ? 'kills' : 'deaths'} on ${esc(map)}">${cells}${nodes}</svg>`;
}
function radarSvg(series: { label: string; s: Record<string, number>; cls: string }[]): string {
  const cx = 150, cy = 120, R = 92;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / STAT_KEYS.length;
  const pt = (i: number, v: number) => { const r = (Math.max(20, Math.min(99, v)) - 20) / 79 * R; return [cx + Math.cos(ang(i)) * r, cy + Math.sin(ang(i)) * r]; };
  const rings = [0.33, 0.66, 1].map((f) => `<polygon points="${STAT_KEYS.map((_, i) => `${(cx + Math.cos(ang(i)) * R * f).toFixed(1)},${(cy + Math.sin(ang(i)) * R * f).toFixed(1)}`).join(' ')}" class="rd-ring"/>`).join('');
  const labels = STAT_KEYS.map((k, i) => { const x = cx + Math.cos(ang(i)) * (R + 16), y = cy + Math.sin(ang(i)) * (R + 16) + 4; return `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="middle" class="rd-lab">${esc(STAT_LABEL[k])}</text>`; }).join('');
  const polys = [...series].reverse().map((s) => `<polygon points="${STAT_KEYS.map((k, i) => pt(i, s.s[k]).map((v) => v.toFixed(1)).join(',')).join(' ')}" class="rd ${s.cls}"/>`).join('');
  return `<svg class="radar" viewBox="0 0 300 245" role="img" aria-label="team stats over time">${rings}${polys}${labels}</svg>`;
}

let heatMap = '';
let heatMode: 'k' | 'd' = 'd';
const statsView: Screen = {
  render(app) {
    const lock = locked(app, 'statsHub', 'Stats hub'); if (lock) return lock;
    const w = app.w!; const h = histOf(w); const s = statsHub(w);
    const maps = MAP_IDS.filter((m) => s.byMap[m] || h.heat[m]);
    heatMap = maps.includes(heatMap) ? heatMap : maps[0] ?? MAP_IDS[0];
    const hm = h.heat[heatMap];
    const snap = (back: number) => h.snaps[Math.max(0, h.snaps.length - 1 - back)];
    const series = h.snaps.length ? [{ label: 'Now', s: snap(0).s, cls: 'now' }, ...(h.snaps.length > 4 ? [{ label: '4 weeks ago', s: snap(4).s, cls: 'mid' }] : []), ...(h.snaps.length > 12 ? [{ label: '12 weeks ago', s: snap(12).s, cls: 'old' }] : [])] : [];
    return `${pageHead('Stats hub')}
      <div class="panel" data-testid="stats-maps"><h2><span>Maps</span><span class="dim">${s.maps} played</span></h2>${MAP_IDS.map((m) => { const x = s.byMap[m]; return `<div class="stat"><span>${esc(cap(m))}</span><div class="bar"><i style="width:${x ? Math.round((x.w / x.n) * 100) : 0}%"></i></div><span class="v">${x ? pct(x.w, x.n) : '–'}</span></div>`; }).join('')}</div>
      <div class="panel"><h2><span>Against each style</span></h2>${STYLE_IDS.map((k) => { const x = s.byStyle[k]; return `<div class="kv"><span>${esc(STYLE_NAME[k])}</span><span class="n">${pct(x.w, x.n)} <span class="dim">of ${x.n}</span></span></div>`; }).join('')}</div>
      <div class="panel"><h2><span>Pistols and saves</span></h2>
        <div class="kv"><span>Pistol rounds won</span><span class="n">${pct(s.pistol.won, s.pistol.of)}</span></div>
        <div class="kv"><span>Pistol wins converted (next round won too)</span><span class="n">${pct(s.pistol.converted, s.pistol.won)}</span></div>
        <div class="kv"><span>Eco and force rounds won</span><span class="n">${pct(s.eco.won, s.eco.of)}</span></div></div>
      ${h.perc?.maps ? (() => { const pt = h.perc!; const per = (x: number) => (x / pt.maps).toFixed(1);
        const rows: [string, string][] = [['untraded', 'Deaths untraded'], ['outCone', 'Deaths from outside your view'], ['caughtOpen', 'Caught in the open'], ['offAngle', 'Kills from off-angles'], ['crossfire', 'Crossfire kills'], ['flank', 'Kills from the flank'], ['soundTurns', 'Turned to a sound']];
        return `<div class="panel" data-testid="stats-positioning"><h2><span>Positioning</span><span class="dim">a map: you · them</span></h2>${rows.map(([k, n]) => `<div class="kv"><span>${esc(n)}</span><span class="n">${per(pt.mine[k] ?? 0)} <span class="dim">· ${per(pt.theirs[k] ?? 0)}</span></span></div>`).join('')}</div>`; })() : ''}
      <div class="panel" data-testid="heatmap"><h2><span>Heatmap</span><span class="seg small-seg">${(['d', 'k'] as const).map((md) => `<button class="${heatMode === md ? 'on' : ''}" data-act="heatMode" data-arg="${md}">${md === 'd' ? 'Deaths' : 'Kills'}</button>`).join('')}</span></h2>
        <div class="seg wrap">${maps.map((m) => `<button class="${m === heatMap ? 'on' : ''}" data-act="heatMap" data-arg="${m}">${esc(cap(m))}</button>`).join('')}</div>
        ${hm ? heatSvg(heatMap, hm.k, hm.d, heatMode) : '<div class="dim mt">Watch or play a match on this map: the heatmap fills from the rounds you have logs for.</div>'}</div>
      <div class="panel" data-testid="radar"><h2><span>Your five over time</span></h2>${series.length ? `${radarSvg(series)}<div class="rd-key">${series.map((x) => `<span class="rd-k ${x.cls}">${esc(x.label)}</span>`).join('')}</div>` : '<div class="dim">A snapshot is taken every week.</div>'}</div>`;
  },
  actions: {
    heatMap: (app, m) => { heatMap = m; app.render(); },
    heatMode: (app, m) => { heatMode = m as 'k' | 'd'; app.render(); },
  },
};

const awardsView: Screen = {
  render(app) {
    const lock = locked(app, 'awards', 'Season awards'); if (lock) return lock;
    const h = histOf(app.w!);
    const seasons = [...new Set(h.awards.map((a) => a.season))].sort((a, b) => b - a);
    return `${pageHead('Season awards')}${seasons.map((s) => `<div class="panel award-season" data-testid="awards"><h2><span>Season ${s}</span></h2>${h.awards.filter((a) => a.season === s).map((a) => `<div class="award${a.you ? ' you' : ''}"><div class="aw-title">${esc(a.title)}</div><div class="aw-who">${esc(a.who)}${a.org ? ` <span class="dim">· ${esc(a.org)}</span>` : ''}</div><div class="dim" style="font-size:12px">${esc(a.value)}</div></div>`).join('')}</div>`).join('') || '<div class="panel"><div class="dim">Awards are handed out when a season ends (every seven days).</div></div>'}`;
  },
};

const recordsView: Screen = {
  render(app) {
    const lock = locked(app, 'records', 'Records book'); if (lock) return lock;
    const h = histOf(app.w!);
    const recs = Object.values(h.records);
    return `${pageHead('Records book')}
      <div class="panel" data-testid="records">${recs.map((r) => `<div class="kv"><span>${esc(r.title)}<div class="dim" style="font-size:12px">${esc(r.holder)}${r.you ? ' <span class="lime">· yours</span>' : ''}</div></span><span class="n">${esc(r.label)}</span></div>`).join('') || '<div class="dim">No records yet.</div>'}</div>
      <div class="panel"><h2><span>Broken lately</span></h2>${h.recordsLog.slice(-8).reverse().map((x) => `<div class="li"><div class="main" style="white-space:normal">${esc(x.text)}</div></div>`).join('') || '<div class="dim">Nothing broken yet.</div>'}</div>`;
  },
};

const replaysView: Screen = {
  render(app) {
    const lock = locked(app, 'replays', 'Replay archive'); if (lock) return lock;
    const w = app.w!; const h = histOf(w);
    return `${pageHead('Replay archive')}
      <div class="panel"><div class="dim" style="font-size:12px">Pin a key round from any result screen. Pinned rounds are kept for good; ${h.pins.length} of ${pinSlots(w)} slots used.</div></div>
      ${(h.auto ?? []).length ? `<div class="panel" data-testid="auto-replays"><h2><span>Finals and milestones</span><span class="dim">kept for you</span></h2><div class="list">${(h.auto ?? []).slice().reverse().map((p) => `<div class="li"><div class="main"><div class="t">${esc(p.label)}</div><div class="s">${esc(p.vs)}</div></div><button class="btn small" data-act="open" data-arg="live|pin:${esc(p.id)}">${icon('play', 'ic s')}Play</button></div>`).join('')}</div></div>` : ''}
      <div class="panel" data-testid="replays"><h2><span>Pinned</span></h2><div class="list">${h.pins.slice().reverse().map((p) => `<div class="li"><div class="main"><div class="t">${esc(p.label)}</div><div class="s">${esc(p.vs)}</div></div><button class="btn small" data-act="open" data-arg="live|pin:${esc(p.id)}">${icon('play', 'ic s')}Play</button><button class="btn small ghost" data-act="unpin" data-arg="${esc(p.id)}" aria-label="unpin">${icon('x', 'ic s')}</button></div>`).join('') || '<div class="dim">No pinned rounds.</div>'}</div></div>`;
  },
  actions: {
    unpin: (app, id) => { unpin(app.w!, id); app.save(); app.render(); },
  },
};

export const actions: Screen['actions'] = {
  pin: (app, arg) => {
    const [id, mi, ri] = arg.split('|');
    const w = app.w!;
    if (!isOpen(w, 'replays')) { toast(lockReason(w, 'replays')); return; }
    const p = pinRound(w, id, Number(mi), Number(ri));
    if (p) { feedback('confirm'); toast(`Pinned: ${p.label}.`); app.save(); app.render(); }
    else toast(histOf(w).pins.length >= pinSlots(w) ? 'Every pin slot is used. Unpin one in the archive.' : 'Already pinned.');
  },
};
export function pinButton(app: App, id: string, mi: number, ri: number): string {
  const w = app.w!; if (!isOpen(w, 'replays')) return '';
  const pinned = histOf(w).pins.some((p) => p.id === `${id}:${mi}:${ri}`);
  return `<button class="btn small ghost" data-act="pin" data-arg="${id}|${mi}|${ri}" ${off(pinned, 'Pinned already')} aria-label="pin round">${icon('star', 'ic s')}</button>`;
}

export const VIEWS: Record<string, Screen> = { rankings: rankingsView, stats: statsView, awards: awardsView, records: recordsView, replays: replaysView };
