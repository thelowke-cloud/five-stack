// Live match: the top-down map, one caption line, the score, your five, and three live calls.
// Live calls re-simulate the match from the next round (the sim is deterministic per round seed).
import type { App, Screen } from '../app';
import { esc, icon, mono, toast } from '../dom';
import { RoundPlayer } from '../../viewer/player';
import { roundClock, aliveCount } from '../../viewer/timeline';
import { getMap } from '../../engine/maps/maps';
import type { MatchResult, RoundSummary, LiveCalls, PlayerLine } from '../../engine/match';
import { BUY_LABEL } from '../../engine/match';
import { simulateUserMatch, playMatchRec, userMatchArgs } from '../../engine/game';
import { runMatch } from '../simClient';
import { buildCaptions, captionAt, type Caption, type CaptionCtx } from '../../engine/text/captions';
import type { LineMemory } from '../../engine/text/lines';
import { Rng } from '../../engine/rng';
import type { World } from '../../engine/world';
import { cap } from '../helpers';
import { headline } from '../../engine/text/headline';
import { whyLine, styleOfRound } from './tactics';
import { payHtml } from './climb';
import { feedback } from '../feel';
import { unlocked } from '../../engine/ladder';
import type { MatchPay, Lesson } from '../../engine/ladder';
import { userOrg } from '../../engine/game';
import { playOf } from '../../engine/playbook';
import { STYLE_IDS, STYLE_NAME, BEATEN_BY, mainStyle, pure, type StyleId } from '../../engine/style';

interface LiveState {
  mode: 'live' | 'replay' | 'round';
  matchId?: string;
  detailId?: string;
  res: MatchResult;
  mapIdx: number; roundIdx: number;
  player: RoundPlayer | null;
  speed: number;            // 0 pause, 1, 2
  calls: Map<string, LiveCalls>;
  caps: Caption[];
  facts: CaptionCtx['facts'];
  pace: number;
  timeoutsLeft: number;
  oppTag: string; myTag: string; myName: string; oppName: string;
  ending: number;
  only?: number;            // single round replay
  styleCall?: StyleId;      // half-time adjustment chosen
}
let L: LiveState | null = null;

function capMem(w: World): LineMemory {
  const x = w as World & { capRecent?: string[]; __capMem?: LineMemory };
  if (!x.__capMem) { x.capRecent ??= []; x.__capMem = { recent: x.capRecent, cap: 20000 }; Object.defineProperty(x, '__capMem', { enumerable: false, writable: true, value: x.__capMem }); }
  return x.__capMem;
}

function hookFor(calls: Map<string, LiveCalls>) {
  return (st: { map: number; round: number }) => calls.get(`${st.map}:${st.round}`);
}

function start(app: App, arg: string) {
  const w = app.w!;
  const [kind, id, mi, ri] = arg.split(':');
  const facts = { firstKills: {}, pistolLosses: {}, streak: [0, 0] as [number, number] };
  if (kind === 'match') {
    const m = w.matches[id];
    // computed in the worker before the page opened; in place only as a fallback
    const res = preloaded.get(id) ?? simulateUserMatch(w, m);
    preloaded.delete(id);
    const oppId = m.a === w.userOrgId ? m.b! : m.a!;
    const me = w.orgs[w.userOrgId!], opp = w.orgs[oppId];
    L = { mode: 'live', matchId: id, res, mapIdx: 0, roundIdx: 0, player: null, speed: 1, calls: new Map(), caps: [], facts, pace: w.orders.pace, timeoutsLeft: 2, oppTag: opp.tag, myTag: me.tag, myName: me.name, oppName: opp.name, ending: 0 };
  } else {
    const d = w.details[id];
    const vs = w.orgs[d.vs];
    const ranked = d.vs === 'ranked';
    L = { mode: kind === 'round' ? 'round' : 'replay', detailId: id, res: d, mapIdx: Number(mi ?? 0), roundIdx: Number(ri ?? 0), player: null, speed: 1, calls: new Map(), caps: [], facts, pace: 0, timeoutsLeft: 0, oppTag: ranked ? 'ENEMY' : vs?.tag ?? '?', myTag: ranked ? 'YOU' : w.orgs[w.userOrgId!]?.tag ?? 'YOU', myName: ranked ? 'Your team' : w.orgs[w.userOrgId!]?.name ?? '', oppName: ranked ? 'Enemy team' : vs?.name ?? '', ending: 0, only: kind === 'round' ? Number(ri) : undefined };
    if (kind !== 'round') { // replay from the first round that has a log
      const mp = d.maps[0]; const first = mp?.rounds.findIndex((r) => r.events);
      L.roundIdx = Math.max(0, first ?? 0);
    }
  }
}

/** Test hook: the live state (read-only use in Playwright). */
export function liveState() { return L; }

function curRound(): RoundSummary | null { return L ? L.res.maps[L.mapIdx]?.rounds[L.roundIdx] ?? null : null; }

function scoreBefore(r: RoundSummary): [number, number] {
  return [r.score[0] - (r.winner === 0 ? 1 : 0), r.score[1] - (r.winner === 1 ? 1 : 0)];
}

function kdaUpTo(t: number): Map<string, [number, number, number]> {
  const out = new Map<string, [number, number, number]>();
  if (!L) return out;
  const mp = L.res.maps[L.mapIdx];
  mp.rounds.forEach((r, i) => {
    if (i > L!.roundIdx) return;
    for (const k of r.kills) {
      if (i === L!.roundIdx && k.t > t) continue;
      const a = out.get(k.killer) ?? [0, 0, 0]; a[0]++; out.set(k.killer, a);
      const b = out.get(k.victim) ?? [0, 0, 0]; b[1]++; out.set(k.victim, b);
    }
  });
  return out;
}

function myFive(app: App): { id: string; name: string }[] {
  const r = curRound(); if (!r?.ids) return [];
  const meAtk = r.atkTeam === 0;
  return r.ids.map((id, i) => ({ id, name: r.names![i] })).filter((_, i) => (i < 5) === meAtk);
}

function formWordLive(k: number, d: number): string {
  if (k - d >= 4 || (k >= 6 && k > d * 1.5)) return 'hot';
  if (d - k >= 4) return 'tilted';
  if (k >= 4 && d >= 4) return 'wild';
  return 'ok';
}

export function render(app: App, arg?: string): string {
  if (!L || (arg && !arg.startsWith(L.mode === 'live' ? `match:${L.matchId}` : `${L.mode === 'round' ? 'round' : 'detail'}:${L.detailId}`))) start(app, arg!);
  const r = curRound();
  const mp = L!.res.maps[L!.mapIdx];
  const sb = r ? scoreBefore(r) : [0, 0];
  const mapScore = L!.res.maps.slice(0, L!.mapIdx).reduce((a, m) => { a[m.winner]++; return a; }, [0, 0]);
  const strip = Array.from({ length: 24 }, (_, i) => { const x = mp.rounds[i]; return `<i class="${x && i < L!.roundIdx ? (x.winner === 0 ? 'w' : 'l') : ''}${i === L!.roundIdx ? ' cur' : ''}"></i>`; }).join('');
  const live = L!.mode === 'live';
  return `<div class="live">
    <div class="ohead"><button class="back" data-act="leaveLive">${icon('back')}</button><h1>${esc(L!.myTag)} vs ${esc(L!.oppTag)}</h1><span class="pill">${esc(cap(mp.map))}${L!.res.maps.length > 1 || live ? ` · map ${L!.mapIdx + 1}` : ''}</span><button class="btn small" data-act="linstant">${L!.mode === 'round' ? 'End' : 'Instant'}</button></div>
    <div class="scoreboard"><div class="tm">${esc(L!.myTag)}<div class="buy" id="buy0">${r ? BUY_LABEL[r.buy[0]] : ''}</div></div><div class="big"><span class="lime" id="s0">${sb[0]}</span> : <span class="coral" id="s1">${sb[1]}</span></div><div class="tm r">${esc(L!.oppTag)}<div class="buy" id="buy1">${r ? BUY_LABEL[r.buy[1]] : ''}</div></div></div>
    ${mapScore[0] + mapScore[1] > 0 ? `<div class="center dim" style="font-size:12px">Maps ${mapScore[0]}-${mapScore[1]}</div>` : ''}
    <div class="strip">${strip}</div>
    <div class="mapbox"><div class="hud"><span>R${r?.n ?? ''}</span><span class="sty" data-testid="round-style">${esc(styleOfRound(r?.st))}</span><span id="clock">1:40</span></div><canvas id="cv"></canvas></div>
    <div class="caption" id="cap"><span class="alive" id="alive">5v5</span><span id="capline"></span></div>
    <div class="speed"><button class="btn small" data-act="lpause" id="bp">${icon('pause', 'ic s')}</button><button class="btn small ${L!.speed === 1 ? 'on' : ''}" data-act="lspeed" data-arg="1">1x</button><button class="btn small ${L!.speed === 2 ? 'on' : ''}" data-act="lspeed" data-arg="2">2x</button><button class="btn small" data-act="lkill" aria-label="skip to next kill">${icon('skip', 'ic s')}</button><input type="range" id="scrub" min="0" max="1000" value="0" aria-label="scrub"/></div>
    <div class="five" id="five"></div>
    ${live ? `<div class="calls"><div class="inner"><button class="btn" data-act="lcall" data-arg="timeout" ${L!.timeoutsLeft <= 0 ? 'disabled data-why="No timeouts left"' : ''}>${icon('timeout', 'ic s')}Timeout · ${L!.timeoutsLeft}</button><button class="btn" data-act="lcall" data-arg="pace">${icon('gauge', 'ic s')}${L!.pace < 0 ? 'Slow' : L!.pace > 0 ? 'Fast' : 'Normal'}</button><button class="btn" data-act="lcall" data-arg="sub">${icon('swap', 'ic s')}Sub</button>${unlocked(app.w!, 'halftime') ? `<button class="btn" data-act="lcall" data-arg="style" data-testid="call-style">${icon('gauge', 'ic s')}${esc(L!.styleCall ? STYLE_NAME[L!.styleCall] : 'Style')}</button>` : ''}</div></div>` : ''}
  </div>`;
}

function setupRound(app: App) {
  const w = app.w!;
  const r = curRound();
  const cv = app.root.querySelector('#cv') as HTMLCanvasElement | null;
  if (!r || !cv) return;
  if (!r.events) { nextRound(app); return; }
  const map = getMap(L!.res.maps[L!.mapIdx].map);
  const box = cv.parentElement!;
  const width = Math.min(box.clientWidth || 360, 496);
  const height = Math.round(width * (map.h / map.w)) + 26;
  L!.player?.stop();
  const p = new RoundPlayer(cv, map, r.events, { mine: r.atkTeam === 0 ? 'atk' : 'def', names: r.names ?? [] });
  p.resize(width, height);
  L!.player = p;
  // captions for this round
  const traits: Record<string, string[]> = {};
  for (const id of r.ids ?? []) traits[id] = w.players[id]?.traits ?? [];
  const call = L!.calls.get(`${L!.mapIdx}:${r.n}`);
  L!.caps = buildCaptions(r, { me: 0, map, mapResult: L!.res.maps[L!.mapIdx], roundIdx: L!.roundIdx, traits, oppTag: L!.oppTag, facts: L!.facts, calls: { pace: call?.pace } }, capMem(w), new Rng(`cap:${w.seed}:${L!.detailId ?? L!.matchId}:${L!.mapIdx}:${L!.roundIdx}`));
  const five = app.root.querySelector('#five')!;
  const capEl = app.root.querySelector('#capline')!, aliveEl = app.root.querySelector('#alive')!, clockEl = app.root.querySelector('#clock')!, scrub = app.root.querySelector('#scrub') as HTMLInputElement;
  const meAtk = r.atkTeam === 0;
  p.onFrame = (t, d) => {
    capEl.textContent = captionAt(L!.caps, t);
    const a = aliveCount(p.tl, meAtk ? 'atk' : 'def', t), b = aliveCount(p.tl, meAtk ? 'def' : 'atk', t);
    aliveEl.textContent = `${a}v${b}`;
    const c = roundClock(p.tl, t); clockEl.textContent = c.label; clockEl.className = c.spike ? 'spike' : '';
    if (scrub && document.activeElement !== scrub) scrub.value = String(Math.round((d / p.tl.displayLen) * 1000));
    const kda = kdaUpTo(t);
    five.innerHTML = myFive(app).map((x) => { const v = kda.get(x.id) ?? [0, 0, 0]; const fw = formWordLive(v[0], v[1]); return `<div class="p"><span>${esc(x.name)}</span><span class="kda">${v[0]} / ${v[1]} / ${v[2]}</span><span class="fw ${fw}">${fw}</span></div>`; }).join('');
  };
  p.onEnd = () => {
    const s0 = app.root.querySelector('#s0'), s1 = app.root.querySelector('#s1');
    if (s0 && s1) { s0.textContent = String(r.score[0]); s1.textContent = String(r.score[1]); }
    L!.ending = window.setTimeout(() => nextRound(app), L!.speed === 2 ? 450 : 900);
  };
  scrub.oninput = () => { p.pause(); p.seekDisplay((+scrub.value / 1000) * p.tl.displayLen); };
  p.render();
  if (L!.speed > 0) p.play(L!.speed); else p.pause();
}

function nextRound(app: App) {
  if (!L) return;
  if (L.mode === 'round') { finish(app); return; }
  const mp = L.res.maps[L.mapIdx];
  if (L.roundIdx + 1 < mp.rounds.length) { L.roundIdx++; }
  else if (L.mapIdx + 1 < L.res.maps.length) { L.mapIdx++; L.roundIdx = 0; L.facts.streak = [0, 0]; L.timeoutsLeft = L.mode === 'live' ? 2 : 0; toast(`Map ${L.mapIdx} to ${mp.winner === 0 ? L.myTag : L.oppTag}, ${mp.score[0]}-${mp.score[1]}.`); }
  else { finish(app); return; }
  // replays skip rounds without a stored log
  if (L.mode === 'replay' && !curRound()?.events) { nextRound(app); return; }
  app.render();
}

function finish(app: App) {
  if (!L) return;
  const w = app.w!;
  L.player?.stop(); clearTimeout(L.ending);
  if (L.mode === 'live' && L.matchId) {
    const m = w.matches[L.matchId];
    playMatchRec(w, m, { result: L.res });
    const did = m.detail!;
    L = null;
    app.stack.pop();
    app.push('result', did);
    app.save(true);
    return;
  }
  const did = L.detailId!;
  const mode = L.mode;
  L = null;
  app.stack.pop();
  if (mode === 'replay') app.push('result', did); else app.render();
}

export function mount(app: App) { setupRound(app); }
export function unmount() { if (L?.player) L.player.stop(); if (L) clearTimeout(L.ending); }

function reSim(app: App) {
  // a call changes the match from the next round on: re-run with the calls so far, in the worker
  const w = app.w!;
  const id = L!.matchId!;
  const m = w.matches[id];
  const { sa, sb, ctx } = userMatchArgs(w, m);
  void runMatch(sa, sb, ctx, new Map(L!.calls)).then((res) => { if (L && L.matchId === id) L.res = res; });
}

/** Results computed off the main thread before the live page opens. */
const preloaded = new Map<string, MatchResult>();
export async function preloadMatch(app: App, id: string) {
  const w = app.w!; const m = w.matches[id];
  if (!m || preloaded.has(id)) return;
  const { sa, sb, ctx } = userMatchArgs(w, m);
  preloaded.set(id, await runMatch(sa, sb, ctx));
}

export const actions: Screen['actions'] = {
  leaveLive: (app) => {
    if (L?.mode === 'live') { // leaving a live match plays it out
      const m = app.w!.matches[L.matchId!];
      L.player?.stop(); clearTimeout(L.ending);
      playMatchRec(app.w!, m, { result: L.res });
      const did = m.detail!; L = null; app.stack.pop(); app.push('result', did); return;
    }
    L?.player?.stop(); if (L) clearTimeout(L.ending); L = null; app.pop();
  },
  lpause: (app) => { if (!L?.player) return; if (L.speed > 0) { L.speed = 0; L.player.pause(); } else { L.speed = 1; L.player.play(1); } },
  lspeed: (app, v) => { if (!L?.player) return; L.speed = Number(v); L.player.play(L.speed); app.root.querySelectorAll('.speed .btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.arg === v)); },
  lkill: () => { L?.player?.skipToNextKill(); },
  linstant: (app) => finish(app),
  lcall: (app, what) => {
    if (!L || L.mode !== 'live') return;
    const r = curRound(); if (!r) return;
    const key = `${L.mapIdx}:${r.n + 1}`;
    const c = { ...(L.calls.get(key) ?? {}) };
    if (what === 'timeout') { if (L.timeoutsLeft <= 0) return; c.timeout = true; L.timeoutsLeft--; toast('Timeout called for next round.'); }
    if (what === 'pace') { L.pace = L.pace >= 1 ? -1 : L.pace + 1; c.pace = L.pace; toast(`Pace: ${L.pace < 0 ? 'slow' : L.pace > 0 ? 'fast' : 'normal'} from next round.`); }
    if (what === 'sub') {
      const w = app.w!; const o = w.orgs[w.userOrgId!];
      const bench = o.roster.slice(5).map((id) => w.players[id]).filter(Boolean);
      if (!bench.length) { toast('Nobody on the bench.'); return; }
      const five = myFive(app); const kda = kdaUpTo(Infinity);
      const worst = five.filter((x) => !w.players[x.id]?.isUser).sort((a, b) => { const ka = kda.get(a.id) ?? [0, 0, 0], kb = kda.get(b.id) ?? [0, 0, 0]; return (ka[0] - ka[1]) - (kb[0] - kb[1]); })[0];
      if (!worst) return;
      c.sub = { out: worst.id, in: bench[0].id };
      toast(`${bench[0].handle} in for ${worst.name} next round.`);
    }
    if (what === 'style') {
      // a half-time change: cycle to the style that beats what they have shown, then the others
      const w = app.w!; const o = userOrg(w);
      const mp = L.res.maps[L.mapIdx];
      const theirs: Record<StyleId, number> = { tempo: 0, structure: 0, reads: 0 };
      for (const x of mp.rounds.slice(0, L.roundIdx + 1)) { const s = x.st?.[1]; if (s) theirs[s]++; }
      const counter = BEATEN_BY[STYLE_IDS.reduce((a, k) => (theirs[k] > theirs[a] ? k : a), 'tempo' as StyleId)];
      const cur = L.styleCall ?? (o ? mainStyle(playOf(w, o).blend) : 'tempo');
      const order = [counter, ...STYLE_IDS.filter((k) => k !== counter)];
      const next = L.styleCall === undefined ? counter : order[(order.indexOf(cur) + 1) % 3];
      L.styleCall = next;
      c.style = pure(next);
      toast(`${STYLE_NAME[next]} from the next half. New calls run a little rough at first.`);
    }
    L.calls.set(key, c);
    reSim(app);
    const btns = app.root.querySelectorAll('.calls .btn');
    btns[0]?.toggleAttribute('disabled', L.timeoutsLeft <= 0);
    if (btns[0]) btns[0].innerHTML = `${icon('timeout', 'ic s')}Timeout · ${L.timeoutsLeft}`;
    if (btns[1]) btns[1].innerHTML = `${icon('gauge', 'ic s')}${L.pace < 0 ? 'Slow' : L.pace > 0 ? 'Fast' : 'Normal'}`;
    if (btns[3]) btns[3].innerHTML = `${icon('gauge', 'ic s')}${esc(L.styleCall ? STYLE_NAME[L.styleCall] : 'Style')}`;
  },
};

// ---------------------------------------------------------------- result screen
const rewarded = new Set<string>();
const resultView: Screen = {
  mount(app, _el, id) {
    const d = id ? app.w!.details[id] : null;
    if (d && d.winner === 0 && !rewarded.has(id!)) { rewarded.add(id!); feedback('reward'); app.root.querySelector('.headline')?.closest('.panel')?.classList.add('pulse'); }
  },
  render(app, id) {
    const w = app.w!; const d = w.details[id!];
    if (!d) return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Result</h1></div>`;
    const ranked = d.vs === 'ranked';
    const opp = ranked ? null : w.orgs[d.vs];
    const won = d.winner === 0;
    const myIds = new Set(d.maps[0].rounds[0]?.ids?.filter((_, i) => (i < 5) === (d.maps[0].rounds[0].atkTeam === 0)) ?? []);
    if (!myIds.size) { // fall back on the user's roster
      const o = w.userOrgId ? w.orgs[w.userOrgId] : null; (o?.roster ?? [w.userPlayerId]).forEach((x) => myIds.add(x));
    }
    const lines = d.lines.filter((l) => myIds.has(l.id)).sort((a, b) => b.rating - a.rating);
    const maxR = Math.max(1.6, ...lines.map((l) => l.rating));
    const hl = headline(w, d, lines, won, opp?.name ?? 'the enemy team');
    const keys = d.maps.flatMap((mp, mi) => mp.keyRounds.map((ri) => ({ mi, ri, r: mp.rounds[ri] }))).filter((x) => x.r?.events).slice(0, 3);
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>${esc(d.compName)}</h1></div>
      <div class="panel"><div class="row between"><div><div class="${won ? 'lime' : 'coral'}" style="font:600 13px var(--num);letter-spacing:.1em">${won ? 'WIN' : 'LOSS'}</div><div class="headline">${esc(hl)}</div></div>${opp ? mono(opp.name, opp.color, true) : ''}</div>
      ${d.maps.map((mp) => { const why = whyLine(mp, 0); return `<div class="mt"><div class="row between" style="font-size:12px"><span class="dim">${esc(cap(mp.map))}</span><span class="num">${mp.score[0]}-${mp.score[1]}</span></div><div class="strip">${Array.from({ length: Math.max(24, mp.rounds.length) }, (_, i) => { const r = mp.rounds[i]; return `<i class="${r ? (r.winner === 0 ? 'w' : 'l') : ''}"></i>`; }).join('')}</div>${why ? `<div class="why" data-testid="why">${esc(why)}</div>` : ''}</div>`; }).join('')}</div>
      ${payHtml(w, (d as typeof d & { pay?: MatchPay }).pay, (d as typeof d & { lessons?: Lesson[] }).lessons)}
      <div class="panel"><h2><span>Ratings</span></h2>${lines.map((l: PlayerLine) => `<div class="rating"><span>${esc(w.players[l.id]?.handle ?? '?')}</span><div class="bar"><i class="${l.rating < 1 ? 'coral' : ''}" style="width:${(l.rating / maxR) * 100}%"></i></div><span class="num" style="text-align:right"><span data-count="rating:${id}:${l.id}" data-from="0" data-v="${l.rating.toFixed(2)}" data-fmt="r2">${l.rating.toFixed(2)}</span></span></div>`).join('')}</div>
      ${keys.length ? `<div class="panel"><h2><span>Key rounds</span></h2><div class="btns">${keys.map((k) => `<button class="btn small" data-act="open" data-arg="live|round:${id}:${k.mi}:${k.ri}">${icon('play', 'ic s')}R${k.r.n}</button>`).join('')}</div></div>` : ''}
      <button class="btn primary wide" data-act="back">Done</button>`;
  },
};

export const VIEWS: Record<string, Screen> = { live: { render, mount, unmount, actions, onBack: (app) => { void actions!.leaveLive(app, '', app.root); return true; } }, result: resultView };
