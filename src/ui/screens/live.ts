import { PLAY_STYLES, type PlayStyleId } from '../../engine/styles';
import { styleWhy, type PlanTally } from '../../engine/plan';
// Live match: the top-down map, one caption line, the score, your five, and three live calls.
// Live calls re-simulate the match from the next round (the sim is deterministic per round seed).
import { playDemo } from '../../engine/playdemo';
import { focusPenalty, FOCUS } from '../../engine/plan';
import { playById } from '../../engine/plays';
import type { App, Screen } from '../app';
import { esc, icon, mono, toast } from '../dom';
import { RoundPlayer } from '../../viewer/player';
import { roundClock, aliveCount, posAt } from '../../viewer/timeline';
import { getMap } from '../../engine/maps/maps';
import type { MatchResult, RoundSummary, LiveCalls, PlayerLine, PercTeam } from '../../engine/match';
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
import type { RankedPrep, RankedOpts } from '../../engine/solo';
import { planLabel, type MatchPlan, type ClutchMode } from '../../engine/plan';
import { settings } from '../feel';
import { isOpen, nextUnlocks } from '../../engine/unlocks';
import { planRows, setPlanField } from './plan';
import { pinButton } from './history';
import { histOf } from '../../engine/history';
import { STAT_LABEL } from '../../engine/types';
import type { MatchGrowth } from '../../engine/world';

interface LiveState {
  stageInfo?: { event: string; label: string };   // a stage match: crowd strip, stage frame, the event and round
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
  ranked?: RankedPrep;      // a ranked game being played (finished when the match ends)
  plan?: MatchPlan;         // your plan as it stands (a half-time change shows here)
  planDraft?: MatchPlan;    // the half-time sheet, open
  clutchUsed: number[];     // clutch cards shown per map
  clutchDone: Set<string>;  // rounds already decided
  clutchCard?: { key: string; t: number; timer: number; until: number; def: ClutchMode };
  view?: 'caster' | 'team';  // team: only what your team knows
  selected?: number;         // the tapped player (their cone shows)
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
  if (kind === 'pin') {
    // a pinned round from the archive: it carries its own log
    const hh = histOf(w); const pin = [...hh.pins, ...(hh.auto ?? [])].find((p) => p.id === arg.slice(4));
    if (!pin) return;
    const res = { winner: 0, maps: [{ map: pin.map, pickedBy: null, score: pin.round.score, winner: pin.round.winner, rounds: [pin.round], lines: [], keyRounds: [], comps: [[], []], firstAtk: pin.round.atkTeam }], mapScore: [0, 0], veto: [], mvp: '', lines: [] } as unknown as MatchResult;
    L = { mode: 'round', detailId: arg, res, mapIdx: 0, roundIdx: 0, player: null, speed: 1, calls: new Map(), caps: [], facts, pace: 0, timeoutsLeft: 0, oppTag: pin.vs === 'Ranked' ? 'ENEMY' : w.orgs[Object.keys(w.orgs).find((id) => w.orgs[id].name === pin.vs) ?? '']?.tag ?? 'THEM', myTag: 'YOU', myName: '', oppName: pin.vs, ending: 0, only: 0, clutchUsed: [], clutchDone: new Set() };
    return;
  }
  if (kind === 'demo') {
    // a play's detail: one round of the play, drawn by the viewer from the sim's own log
    const res = playDemo(arg.slice(5));
    if (!res) return;
    const p = playById(arg.slice(5))!;
    L = { mode: 'round', detailId: arg, res, mapIdx: 0, roundIdx: 0, player: null, speed: 1, calls: new Map(), caps: [], facts, pace: 0, timeoutsLeft: 0, oppTag: p.side === 'atk' ? 'DEF' : 'ATK', myTag: 'US', myName: p.name, oppName: '', ending: 0, only: 0, clutchUsed: [], clutchDone: new Set() };
    return;
  }
  if (kind === 'ranked' && !pendingRanked) return;
  if (kind === 'ranked' && pendingRanked) {
    const { prep, res } = pendingRanked; pendingRanked = null;
    L = { mode: 'live', res, mapIdx: 0, roundIdx: 0, player: null, speed: 1, calls: new Map(), caps: [], facts, pace: 0, timeoutsLeft: 0, oppTag: 'ENEMY', myTag: 'YOU', myName: 'Your team', oppName: 'Enemy team', ending: 0, ranked: prep, plan: prep.A.plan?.plan, clutchUsed: [0], clutchDone: new Set() };
    return;
  }
  if (kind === 'match') {
    const m = w.matches[id];
    // computed in the worker before the page opened; in place only as a fallback
    const res = preloaded.get(id) ?? simulateUserMatch(w, m);
    preloaded.delete(id);
    const oppId = m.a === w.userOrgId ? m.b! : m.a!;
    const me = w.orgs[w.userOrgId!], opp = w.orgs[oppId];
    const args = userMatchArgs(w, m);
    const comp = w.comps[m.compId];
    L = { stageInfo: comp?.lan ? { event: comp.name, label: m.label } : undefined, mode: 'live', matchId: id, res, mapIdx: 0, roundIdx: 0, player: null, speed: 1, calls: new Map(), caps: [], facts, pace: w.orders.pace, timeoutsLeft: 2, oppTag: opp.tag, myTag: me.tag, myName: me.name, oppName: opp.name, ending: 0, plan: isOpen(w, 'teamPlan') ? args.sa.plan?.plan : undefined, clutchUsed: [0, 0, 0, 0, 0], clutchDone: new Set() };
  } else {
    const d = w.details[id];
    const vs = w.orgs[d.vs];
    const ranked = d.vs === 'ranked';
    L = { mode: kind === 'round' ? 'round' : 'replay', detailId: id, res: d, mapIdx: Number(mi ?? 0), roundIdx: Number(ri ?? 0), player: null, speed: 1, calls: new Map(), caps: [], facts, pace: 0, timeoutsLeft: 0, oppTag: ranked ? 'ENEMY' : vs?.tag ?? '?', myTag: ranked ? 'YOU' : w.orgs[w.userOrgId!]?.tag ?? 'YOU', myName: ranked ? 'Your team' : w.orgs[w.userOrgId!]?.name ?? '', oppName: ranked ? 'Enemy team' : vs?.name ?? '', ending: 0, only: kind === 'round' ? Number(ri) : undefined, clutchUsed: [], clutchDone: new Set() };
    if (kind !== 'round') { // replay from the first round that has a log
      const mp = d.maps[0]; const first = mp?.rounds.findIndex((r) => r.events);
      L.roundIdx = Math.max(0, first ?? 0);
    }
  }
}

let pendingRanked: { prep: RankedPrep; res: MatchResult; opts: RankedOpts } | null = null;
/** "Play it": the ranked game was simulated in the worker; the live page shows it and finishes it. */
export function startRankedLive(prep: RankedPrep, res: MatchResult, opts: RankedOpts) { pendingRanked = { prep, res, opts }; L = null; }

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
  if (!L || (arg && !arg.startsWith(L.ranked ? 'ranked:' : L.mode === 'live' ? `match:${L.matchId}` : L.detailId?.startsWith('pin:') || L.detailId?.startsWith('demo:') ? L.detailId : `${L.mode === 'round' ? 'round' : 'detail'}:${L.detailId}`))) start(app, arg!);
  if (!L) return `${'<div class="ohead"><button class="back" data-act="back">'}${icon('back')}</button><h1>Match</h1></div>`;
  const r = curRound();
  const mp = L!.res.maps[L!.mapIdx];
  const sb = r ? scoreBefore(r) : [0, 0];
  const mapScore = L!.res.maps.slice(0, L!.mapIdx).reduce((a, m) => { a[m.winner]++; return a; }, [0, 0]);
  const strip = Array.from({ length: 24 }, (_, i) => { const x = mp.rounds[i]; return `<i class="${x && i < L!.roundIdx ? (x.winner === 0 ? 'w' : 'l') : ''}${i === L!.roundIdx ? ' cur' : ''}"></i>`; }).join('');
  const live = L!.mode === 'live';
  const si = L!.stageInfo;
  return `<div class="live${si ? ' onstage' : ''}">${si ? `<div class="stagebar" data-testid="stage-bar"><span>${esc(si.event)}</span><span class="dim">${esc(si.label)} · on stage</span></div><div class="crowd" id="crowd" aria-hidden="true">${'<i></i>'.repeat(28)}</div>` : ''}
    <div class="ohead"><button class="back" data-act="leaveLive">${icon('back')}</button><h1>${esc(L!.myTag)} vs ${esc(L!.oppTag)}</h1><span class="pill">${esc(cap(mp.map))}${L!.res.maps.length > 1 || live ? ` · map ${L!.mapIdx + 1}` : ''}</span><button class="btn small" data-act="linstant">${L!.mode === 'round' ? 'End' : 'Instant'}</button></div>
    <div class="scoreboard"><div class="tm">${esc(L!.myTag)}<div class="buy" id="buy0">${r ? BUY_LABEL[r.buy[0]] : ''}</div></div><div class="big"><span class="lime" id="s0">${sb[0]}</span> : <span class="coral" id="s1">${sb[1]}</span></div><div class="tm r">${esc(L!.oppTag)}<div class="buy" id="buy1">${r ? BUY_LABEL[r.buy[1]] : ''}</div></div></div>
    ${mapScore[0] + mapScore[1] > 0 ? `<div class="center dim" style="font-size:12px">Maps ${mapScore[0]}-${mapScore[1]}</div>` : ''}
    <div class="strip">${strip}</div>
    <div class="mapbox"><div class="hud"><span>R${r?.n ?? ''}</span><span class="sty" data-testid="round-style">${esc(styleOfRound(r?.st))}</span><span id="clock">1:40</span></div>${playLine(r)}<canvas id="cv"></canvas></div>
    <div class="caption" id="cap"><span class="alive" id="alive">5v5</span><span id="capline"></span></div>
    <div class="speed"><button class="btn small" data-act="lpause" id="bp">${icon('pause', 'ic s')}</button><button class="btn small ${L!.speed === 1 ? 'on' : ''}" data-act="lspeed" data-arg="1">1x</button><button class="btn small ${L!.speed === 2 ? 'on' : ''}" data-act="lspeed" data-arg="2">2x</button><button class="btn small" data-act="lkill" aria-label="skip to next kill">${icon('skip', 'ic s')}</button>${isOpen(app.w!, 'teamView') ? `<button class="btn small ${L!.view === 'team' ? 'on' : ''}" data-act="lview" data-testid="view-toggle" aria-label="team view">${icon('eye', 'ic s')}</button>` : ''}<input type="range" id="scrub" min="0" max="1000" value="0" aria-label="scrub"/></div>
    <div class="five" id="five"></div>
    ${live && L!.ranked ? `<div class="calls"><div class="inner">${planBtn()}</div></div>` : ''}
    ${live && !L!.ranked ? `<div class="calls"><div class="inner">${L!.plan ? planBtn() : ''}<button class="btn" data-act="lcall" data-arg="timeout" ${L!.timeoutsLeft <= 0 ? 'disabled data-why="No timeouts left"' : ''}>${icon('timeout', 'ic s')}Timeout · ${L!.timeoutsLeft}</button><button class="btn" data-act="lcall" data-arg="pace">${icon('gauge', 'ic s')}${L!.pace < 0 ? 'Slow' : L!.pace > 0 ? 'Fast' : 'Normal'}</button><button class="btn" data-act="lcall" data-arg="sub">${icon('swap', 'ic s')}Sub</button>${unlocked(app.w!, 'halftime') ? `<button class="btn" data-act="lcall" data-arg="style" data-testid="call-style">${icon('gauge', 'ic s')}${esc(L!.styleCall ? STYLE_NAME[L!.styleCall] : 'Style')}</button>` : ''}</div></div>` : ''}
    ${L!.planDraft ? halfSheet(app) : ''}
    ${L!.clutchCard ? clutchHtml() : ''}
  </div>`;
}

/** Round 5b: when the play style clearly won or cost the game, the why line says so. */
function styleWhyLine(d: MatchResult & { growth?: { style?: string; tally?: PlanTally } }, won: boolean): string {
  const g = d.growth; if (!g?.style || !g.tally || g.style === 'custom') return '';
  const st = PLAY_STYLES[g.style as PlayStyleId]; if (!st) return '';
  const line = styleWhy(g.style, st.name, g.tally, won);
  return line ? `<div class="why ${won ? '' : 'coral'}" data-testid="why-style">${esc(line)}</div>` : '';
}
/** Round 5: when tiredness or tilt decided a ranked game, it is the headline "why", not a footnote. */
function tiredWhy(d: MatchResult & { vs?: string; growth?: { focus?: number[]; tilted?: boolean } }, won: boolean): string {
  const g = d.growth; if (d.vs !== 'ranked' || !g?.focus) return '';
  const f = g.focus[0];
  if (f >= FOCUS.sharpAbove && !g.tilted) return '';
  const p = focusPenalty(f);
  const cost = f < FOCUS.sharpAbove ? `aim ${Math.round(p.aim ?? 0)}, consistency ${Math.round(p.cons ?? 0)} all game` : '';
  const what = `${f < FOCUS.sharpAbove ? `You played tired (focus ${f})` : 'You started tilted'}${f < FOCUS.sharpAbove && g.tilted ? ' and started tilted' : ''}`;
  return `<div class="why ${won ? '' : 'coral'}" data-testid="why-tired"><b>${esc(what)}</b>${cost ? `: ${esc(cost)}` : ''}.${won ? ' You won anyway.' : ' Sleep resets it.'}</div>`;
}
/** Your best and worst play of the match, with their round records (plays run at least three rounds). */
function bestWorstPlay(d: MatchResult): string {
  const tot: Record<string, [number, number]> = {};
  for (const mp of d.maps) for (const [id, [a, b]] of Object.entries(mp.playRecs?.[0] ?? {})) { const t = (tot[id] ??= [0, 0]); t[0] += a; t[1] += b; }
  const rows = Object.entries(tot).filter(([, [a, b]]) => a + b >= 3).map(([id, [a, b]]) => ({ id, a, b, r: (a + 0.5) / (a + b + 1) })).sort((x, y) => y.r - x.r);
  if (rows.length < 2) return '';
  const f = (x: { id: string; a: number; b: number }) => `${esc(playById(x.id)?.name ?? '?')} ${x.a}-${x.b}`;
  return `<div class="dim mt" style="font-size:12px" data-testid="best-play">Best play: <b class="lime">${f(rows[0])}</b> · worst: <b class="coral">${f(rows[rows.length - 1])}</b></div>`;
}
/** The play each side runs this round, small: ours first. */
function playLine(r: RoundSummary | undefined | null): string {
  const ids = r?.plays; if (!ids || (!ids[0] && !ids[1])) return '';
  const nm = (id: string | null) => (id ? playById(id)?.name ?? '' : '');
  return `<span class="playname" data-testid="round-play">${esc(nm(ids[0]))}${ids[1] ? `<span class="dim"> v ${esc(nm(ids[1]))}</span>` : ''}</span>`;
}
function planBtn(): string {
  const r = curRound(); const n = r?.n ?? 0; const bo = L!.res.maps.length > 1 || !L!.ranked;
  const closed = n >= 12 && !bo;
  return `<button class="btn" data-act="lplan" data-testid="call-plan" ${closed ? 'disabled data-why="The plan changes at half-time or between maps"' : ''}>${icon('swap', 'ic s')}Plan</button>`;
}
function halfSheet(app: App): string {
  const r = curRound(); const n = r?.n ?? 0;
  const when = n < 12 ? 'From the second half' : 'From the next map';
  return `<div class="sheet" data-testid="half-plan"><div class="card drama"><div class="row between"><b>Your plan</b><span class="dim">${esc(when)}</span></div>${planRows(app, L!.planDraft!, 'half')}<div class="btns mt"><button class="btn" data-act="lplanCancel">Keep it</button><button class="btn primary" data-act="lplanApply">Change it</button></div></div></div>`;
}
function clutchHtml(): string {
  const c = L!.clutchCard!;
  const left = Math.max(0, c.until - performance.now());
  return `<div class="clutch-card" data-testid="clutch"><div class="kicker">Clutch</div><div class="title">You are the last one alive.</div>
    <div class="bar wide"><i class="clutch-timer" style="animation-duration:${Math.round(left)}ms"></i></div>
    <div class="btns"><button class="btn big ${c.def === 'time' ? 'on' : ''}" data-act="lclutch" data-arg="time" data-testid="clutch-time">Play for time<span class="bsub">Hold, make them come</span></button><button class="btn big ${c.def === 'fight' ? 'on' : ''}" data-act="lclutch" data-arg="fight" data-testid="clutch-fight">Take the fight<span class="bsub">Hunt the nearest</span></button></div></div>`;
}
/** Your player just became the last alive against two or more: offer the card (one or two a map). */
function maybeClutch(app: App, r: RoundSummary, t: number): boolean {
  if (!L || L.mode !== 'live' || !L.plan || r.clutchT === undefined || t < r.clutchT || L.clutchCard) return false;
  const key = `${L.mapIdx}:${r.n}`;
  if (L.clutchDone.has(key) || !settings().clutchCards || (L.clutchUsed[L.mapIdx] ?? 0) >= 2) return false;
  L.clutchDone.add(key);
  L.clutchUsed[L.mapIdx] = (L.clutchUsed[L.mapIdx] ?? 0) + 1;
  L.player?.pause();
  const def: ClutchMode = r.clutchMode ?? 'time';
  const ms = 5000;
  L.clutchCard = { key, t: r.clutchT, def, until: performance.now() + ms, timer: window.setTimeout(() => { void chooseClutch(app, def); }, ms) };
  feedback('confirm');
  overlay(app, '.clutch-card', clutchHtml());
  return true;
}
/** Add, swap or remove an overlay in the live page without restarting the round. */
function overlay(app: App, sel: string, html: string) {
  const host = app.root.querySelector('.live'); if (!host) return;
  const cur = host.querySelector(sel);
  if (cur) { if (html) cur.outerHTML = html; else cur.remove(); }
  else if (html) host.insertAdjacentHTML('beforeend', html);
}
async function chooseClutch(app: App, mode: ClutchMode) {
  if (!L?.clutchCard) return;
  const c = L.clutchCard; clearTimeout(c.timer); L.clutchCard = undefined;
  overlay(app, '.clutch-card', '');
  const r = curRound();
  if (r && mode !== (r.clutchMode ?? 'time')) {
    // replay the same round with the choice: identical up to the clutch, different after it
    const calls = new Map(L.calls); calls.set(c.key, { ...(calls.get(c.key) ?? {}), clutch: mode });
    L.calls = calls;
    const res = await simWith(app, calls);
    if (!L) return;
    L.res = res;
    setupRound(app);   // the round's new events, from the moment of the clutch
  }
  if (L?.player) { L.player.seekSim(c.t); if (L.speed > 0) L.player.play(L.speed); }
}
async function simWith(app: App, calls: Map<string, LiveCalls>): Promise<MatchResult> {
  if (L!.ranked) { const p = L!.ranked; return runMatch(p.A, p.B, p.ctx, new Map(calls)); }
  const { sa, sb, ctx } = userMatchArgs(app.w!, app.w!.matches[L!.matchId!]);
  return runMatch(sa, sb, ctx, new Map(calls));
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
  const st = settings();
  const p = new RoundPlayer(cv, map, r.events, { mine: r.atkTeam === 0 ? 'atk' : 'def', names: r.names ?? [], cones: st.cones, rings: st.rings, view: isOpen(w, 'teamView') ? L!.view ?? 'caster' : 'caster', selected: L!.selected ?? -1 });
  // tap a dot: that player's cone (once vision cones are open on the track)
  cv.onclick = (e) => {
    if (!isOpen(w, 'cones') || !L?.player) return;
    const rect = cv.getBoundingClientRect(); const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const pl = L.player, rr = pl.renderer; let best = -1, bd = 18;
    for (let i = 0; i < pl.tl.players.length; i++) { if (pl.tl.players[i].deathT <= pl.t) continue; const [x, y] = posAt(pl.tl.players[i], pl.t); const d = Math.hypot(rr.X(x) - mx, rr.Y(y) - my); if (d < bd) { bd = d; best = i; } }
    L.selected = best === L.selected ? -1 : best;
    pl.opts.selected = L.selected; pl.render();
  };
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
    if (maybeClutch(app, r, t)) return;
    capEl.textContent = captionAt(L!.caps, t);
    const a = aliveCount(p.tl, meAtk ? 'atk' : 'def', t), b = aliveCount(p.tl, meAtk ? 'def' : 'atk', t);
    aliveEl.textContent = `${a}v${b}`;
    const c = roundClock(p.tl, t); clockEl.textContent = c.label; clockEl.className = c.spike ? 'spike' : '';
    if (scrub && document.activeElement !== scrub) scrub.value = String(Math.round((d / p.tl.displayLen) * 1000));
    const kda = kdaUpTo(t);
    five.innerHTML = myFive(app).map((x) => { const v = kda.get(x.id) ?? [0, 0, 0]; const fw = formWordLive(v[0], v[1]); return `<div class="p"><span>${esc(x.name)}</span><span class="kda">${v[0]} / ${v[1]} / ${v[2]}</span><span class="fw ${fw}">${fw}</span></div>`; }).join('');
  };
  // online: a technical pause before the round says so
  if (r.pause === 'tech') L!.caps = [{ t: 0, line: 'Technical pause. Both teams wait it out.' }, ...L!.caps];
  p.onEnd = () => {
    // on stage the crowd reacts to big rounds: a clutch, an eco win, four or more kills by one team, a map point
    const crowd = app.root.querySelector('#crowd');
    if (crowd && (r.clutch?.won || (r.buy[r.winner] === 'eco' && r.buy[1 - r.winner] !== 'eco') || r.kills.filter((k) => (r.ids ?? []).indexOf(k.killer) < 5 === (r.atkTeam === r.winner)).length >= 4 || Math.max(...r.score) === 12)) {
      crowd.classList.remove('cheer'); void (crowd as HTMLElement).offsetWidth; crowd.classList.add('cheer');
    }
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
  if (L.ranked) { finishRankedLive(app); return; }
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

function finishRankedLive(app: App) {
  if (!L?.ranked) return;
  L.player?.stop(); clearTimeout(L.ending); if (L.clutchCard) clearTimeout(L.clutchCard.timer);
  const r = L.ranked.finish(L.res);
  L = null;
  app.stack.pop();
  app.push('result', r.matchId);
  app.save(true);
}

export function mount(app: App) { setupRound(app); }
export function unmount() { if (L?.player) L.player.stop(); if (L) clearTimeout(L.ending); }

function reSim(app: App) {
  // a call changes the match from the next round on: re-run with the calls so far, in the worker
  const me = L!;
  void simWith(app, me.calls).then((res) => { if (L === me) L.res = res; });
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
    if (L?.ranked) { finishRankedLive(app); return; }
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
  lview: (app) => {
    if (!L?.player) return;
    L.view = L.view === 'team' ? 'caster' : 'team';
    L.player.opts.view = L.view; L.player.render();
    app.root.querySelector('[data-testid="view-toggle"]')?.classList.toggle('on', L.view === 'team');
    toast(L.view === 'team' ? 'Team view: only what your team knows.' : 'Caster view: everything.');
  },
  lplan: (app) => { if (!L?.plan) return; L.planDraft = { ...L.plan }; L.player?.pause(); overlay(app, '.sheet', halfSheet(app)); },
  lplanCancel: (app) => { if (!L) return; L.planDraft = undefined; overlay(app, '.sheet', ''); if (L.speed > 0) L.player?.play(L.speed); },
  planSet: (app, arg) => { if (!L?.planDraft) return; const [k, v] = arg.split('|'); setPlanField(L.planDraft, k.replace(/^half\./, ''), v); overlay(app, '.sheet', halfSheet(app)); },
  lplanApply: (app) => {
    if (!L?.planDraft) return;
    const r = curRound(); const n = r?.n ?? 0;
    const key = n < 12 ? `${L.mapIdx}:13` : `${L.mapIdx + 1}:1`;
    L.calls.set(key, { ...(L.calls.get(key) ?? {}), plan: L.planDraft });
    L.plan = L.planDraft; L.planDraft = undefined;
    app.w!.solo.plan = { ...L.plan };
    toast(`${planLabel(L.plan)}, ${n < 12 ? 'from the second half' : 'from the next map'}.`);
    reSim(app);
    overlay(app, '.sheet', '');
    if (L.speed > 0) L.player?.play(L.speed);
  },
  lclutch: (app, mode) => { void chooseClutch(app, mode as ClutchMode); },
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
/** At most three positioning counts: the ones where you and they differed most. The full set is in the stats hub. */
function positioningChips(d: MatchResult): string {
  const sum = (ti: 0 | 1, k: keyof PercTeam) => d.maps.reduce((a, m) => a + (m.perc?.[ti]?.[k] ?? 0), 0);
  const c: { n: number; s: number; good: boolean; t: string }[] = [];
  const add = (k: keyof PercTeam, good: boolean, t: (n: number) => string) => { const n = sum(0, k), o = sum(1, k); if (n >= 2) c.push({ n, s: Math.abs(n - o) + n * 0.1, good, t: t(n) }); };
  add('outCone', false, (n) => `${n} team deaths from outside their view`);
  add('untraded', false, (n) => `${n} team deaths untraded`);
  add('caughtOpen', false, (n) => `${n} team deaths in the open`);
  add('crossfire', true, (n) => `${n} team crossfire kills`);
  add('flank', true, (n) => `${n} team kills from the flank`);
  add('offAngle', true, (n) => `${n} team kills from off-angles`);
  const top = c.sort((a, b) => b.s - a.s).slice(0, 3);
  return top.length ? `<div class="chips pos-chips" data-testid="positioning">${top.map((x) => `<span class="chip ${x.good ? 'good' : 'bad'}">${esc(x.t)}</span>`).join('')}</div>` : '';
}

/** What you trained, compact: the three biggest gains; the rest, and the plan's lines, behind "more". */
function growthHtml(app: App, id: string, g: MatchGrowth): string {
  const w = app.w!;
  const gains = [...g.gains].sort((a, b) => b.gain - a.gain);
  const max = Math.max(0.3, ...gains.map((x) => x.gain));
  const row = (x: typeof gains[number]) => `<div class="growth-row"><span>${esc(STAT_LABEL[x.stat])}</span><div class="bar"><i style="width:${Math.round((x.gain / max) * 100)}%"></i></div><span class="num lime">+<span data-count="g:${id}:${x.stat}" data-from="0" data-v="${x.gain.toFixed(2)}" data-fmt="r2">${x.gain.toFixed(2)}</span></span><span class="gr-why">${esc(x.why)}</span></div>`;
  const notes = [g.played ? 'Played it: 1.5x growth' : 'Autopilot: normal growth', `focus ${g.focus[0]} to ${g.focus[1]}`, g.focus[0] < FOCUS.sharpAbove ? 'tired, so less sticks' : '', g.tilted ? 'started tilted' : '', g.warm ? 'warmed up' : ''].filter(Boolean).join(' · ');
  const review = w.solo.reviewFor === id && isOpen(w, 'review');
  const rest = gains.slice(3);
  return `<div class="panel" data-testid="growth"><h2><span>What you trained</span><span class="dim" data-testid="growth-style">${esc(g.style && g.style !== 'custom' && PLAY_STYLES[g.style as PlayStyleId] ? PLAY_STYLES[g.style as PlayStyleId].name : planLabel(g.plan))}</span></h2>${g.lines[0] ? `<div class="plan-line" data-testid="plan-line">${esc(g.lines[0])}</div>` : ''}${gains.slice(0, 3).map(row).join('')}
    <details class="more" data-testid="growth-more"><summary>More</summary>${rest.map(row).join('')}<div data-testid="plan-result">${g.lines.slice(1).map((l) => `<div class="plan-line">${esc(l)}</div>`).join('')}</div><div class="dim" style="font-size:12px;margin-top:6px">${esc(notes)}</div></details>
    ${review ? `<button class="btn wide mt" data-act="open" data-arg="review|${id}" data-testid="review-open">Review a moment<span class="bsub">A small, specific gain</span></button>` : ''}</div>`;
}
/** Your own numbers, apart from the team's. */
function ownLine(w: import('../../engine/world').World, l: PlayerLine | undefined, ranked: boolean): string {
  if (!l) return '';
  return `<div class="panel" data-testid="own-line"><h2><span>Your game</span><span class="num ${l.rating >= 1 ? 'lime' : 'coral'}">${l.rating.toFixed(2)}</span></h2><div class="own-stats"><span><b class="num">${l.k}</b> kills</span><span><b class="num">${l.d}</b> deaths</span><span><b class="num">${l.a}</b> assists</span>${l.fk || l.fd ? `<span><b class="num">${l.fk}-${l.fd}</b> opening duels</span>` : ''}${l.clutches ? `<span><b class="num">${l.clutches}</b> clutch${l.clutches > 1 ? 'es' : ''}</span>` : ''}</div>${ranked ? '' : `<div class="dim" style="font-size:12px;margin-top:4px">${esc(w.players[l.id]?.handle ?? '')}, your player. A rating of 1.00 is an average game.</div>`}</div>`;
}
/** The next unlock, one line, at the very end. */
function nextUnlockLine(app: App): string {
  const u = nextUnlocks(app.w!, 1)[0];
  if (!u) return '';
  return `<div class="next-unlock dim" data-testid="next-unlock">${icon('lock', 'ic s')} Next: <b>${esc(u.item.name)}</b> · ${esc(u.reason)} · ${Math.round(u.progress * 100)}%</div>`;
}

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
      ${tiredWhy(d, won)}
      ${styleWhyLine(d, won)}
      ${positioningChips(d)}
      ${bestWorstPlay(d)}
      ${d.maps.map((mp) => { const why = whyLine(mp, 0); return `<div class="mt"><div class="row between" style="font-size:12px"><span class="dim">${esc(cap(mp.map))}</span><span class="num">${mp.score[0]}-${mp.score[1]}</span></div><div class="strip">${Array.from({ length: Math.max(24, mp.rounds.length) }, (_, i) => { const r = mp.rounds[i]; return `<i class="${r ? (r.winner === 0 ? 'w' : 'l') : ''}"></i>`; }).join('')}</div>${why ? `<div class="why" data-testid="why">${esc(why)}</div>` : ''}</div>`; }).join('')}</div>
      ${ownLine(w, d.lines.find((l) => l.id === w.userPlayerId), ranked)}
      ${d.growth ? growthHtml(app, id!, d.growth) : ''}
      ${payHtml(w, (d as typeof d & { pay?: MatchPay }).pay, (d as typeof d & { lessons?: Lesson[] }).lessons)}
      <details class="panel" data-testid="ratings"><summary>Ratings <span class="dim">1.00 is an average game</span></summary>${lines.map((l: PlayerLine) => `<div class="rating"><span>${esc(w.players[l.id]?.handle ?? '?')}</span><div class="bar"><i class="${l.rating < 1 ? 'coral' : ''}" style="width:${(l.rating / maxR) * 100}%"></i></div><span class="num" style="text-align:right">${l.rating.toFixed(2)}</span></div>`).join('')}</details>
      ${keys.length ? `<details class="panel" data-testid="key-rounds"><summary>Key rounds</summary><div class="btns">${keys.map((k) => `<span class="keyround"><button class="btn small" data-act="open" data-arg="live|round:${id}:${k.mi}:${k.ri}">${icon('play', 'ic s')}R${k.r.n}</button>${pinButton(app, id!, k.mi, k.ri)}</span>`).join('')}</div></details>` : ''}
      ${nextUnlockLine(app)}
      <div class="done-bar"><button class="btn primary wide" data-act="back" data-testid="result-done">Done</button></div>`;
  },
};

export const VIEWS: Record<string, Screen> = { live: { render, mount, unmount, actions, onBack: (app) => { void actions!.leaveLive(app, '', app.root); return true; } }, result: resultView };
