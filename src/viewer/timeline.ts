// Pure playback model of a round event log. Shared by the canvas renderer and the invariant tests,
// so what the tests check is exactly what is drawn.
import type { CompiledMap } from '../engine/maps/geometry';
import type { RoundEvent, UtilKind } from '../engine/events';
import { ROUND_TIME, SPIKE_TIME, PLANT_TIME, DEFUSE_TIME } from '../engine/events';
import { VIS, SND } from '../engine/round';

export interface Leg { t0: number; t1: number; pts: [number, number][]; cum: number[]; len: number; ease0: boolean; ease1: boolean; nodes: number[] }
export interface PTrack {
  spawn: [number, number];
  spawnNode: number;
  legs: Leg[];
  deathT: number;            // Infinity if survived
  deathPos: [number, number] | null;
  faces: { t: number; ang: number }[];
  aims: { t: number; target: number }[];
  blinds: { t0: number; t1: number }[];
  checks: { t: number; ang: number; u: number }[];          // glances: part of the view until u, the facing stays
  notices: { t: number; why: 'sound' | 'shot' | 'call' | 'flank' }[];   // turned to a sound, a call, a shot from behind
}
/** A sound from the log: footsteps from loud moves, the rest from sound events. */
export interface SoundTrack { t: number; p: number; x: number; y: number; r: number; s: string }
/** A ring worth drawing by default: a sound someone reacted to, a fake that pulled a rotation, the plant, the defuse. */
export interface RingTrack { t: number; p: number; x: number; y: number; r: number; why: 'heard' | 'fake' | 'plant' | 'defuse' }
export interface UtilTrack { id: number; p: number; u: UtilKind; x: number; y: number; x2?: number; y2?: number; r: number; t0: number; t1: number }
export interface KillTrack { t: number; p: number; v: number; trade: boolean; first: boolean; util?: boolean }

export interface Timeline {
  players: PTrack[];
  utils: UtilTrack[];
  kills: KillTrack[];
  plantStarts: { t0: number; t1: number; p: number; done: boolean }[];
  defuseStarts: { t0: number; t1: number; p: number; done: boolean }[];
  plantT: number; plantNode: number; plantPos: [number, number] | null;
  spikeDrops: { t: number; pos: [number, number]; pickT: number }[];
  carriers: { t: number; p: number }[];
  endT: number;
  winner: 'atk' | 'def';
  reason: string;
  calls: { t: number; side: string; c: string; site?: string }[];
  sounds: SoundTrack[];
  heard: { t: number; p: number; x: number; y: number; sx: number; sy: number; r: number }[];
  rings: RingTrack[];
  blindKills: { t: number; p: number; v: number; aimT: number }[];   // kills that began outside the victim's view
  map: CompiledMap;
  // time compression
  segs: { s0: number; s1: number; d0: number; d1: number }[];
  displayLen: number;
}

const EASE = 0.3; // seconds of acceleration / deceleration at the ends of a leg

export function buildTimeline(map: CompiledMap, events: RoundEvent[], nPlayers = 10): Timeline {
  const N = map.nodes;
  const players: PTrack[] = [];
  for (let i = 0; i < nPlayers; i++) players.push({ spawn: [0, 0], spawnNode: 0, legs: [], deathT: Infinity, deathPos: null, faces: [], aims: [], blinds: [], checks: [], notices: [] });
  const utils: UtilTrack[] = [];
  const kills: KillTrack[] = [];
  const plantStarts: Timeline['plantStarts'] = [];
  const defuseStarts: Timeline['defuseStarts'] = [];
  const spikeDrops: Timeline['spikeDrops'] = [];
  const calls: Timeline['calls'] = [];
  const carriers: Timeline['carriers'] = [];
  const sounds: SoundTrack[] = [], heard: Timeline['heard'] = [], rings: RingTrack[] = [];
  let plantT = Infinity, plantNode = -1, endT = 0, winner: 'atk' | 'def' = 'def', reason = '';
  const open: Record<number, UtilTrack> = {};
  const curLeg: (Leg | null)[] = new Array(nPlayers).fill(null);
  for (const e of events) {
    switch (e.k) {
      case 'spawn': { const nd = N[e.node]; players[e.p].spawn = [nd.x, nd.y]; players[e.p].spawnNode = e.node; players[e.p].faces.push({ t: 0, ang: e.face }); break; }
      case 'move': {
        if (e.loud) { const a0 = N[e.from]; sounds.push({ t: e.t, p: e.p, x: a0.x, y: a0.y, r: e.dash ? SND.dash : SND.run, s: e.dash ? 'dash' : 'run' }); }
        const a = N[e.from], b = N[e.to];
        const L = curLeg[e.p];
        if (L && Math.abs(L.t1 - e.t) < 1e-3) {
          L.pts.push([b.x, b.y]); L.len += Math.hypot(b.x - a.x, b.y - a.y); L.cum.push(L.len); L.t1 = e.t1; L.nodes.push(e.to);
        } else {
          const leg: Leg = { t0: e.t, t1: e.t1, pts: [[a.x, a.y], [b.x, b.y]], cum: [0, Math.hypot(b.x - a.x, b.y - a.y)], len: Math.hypot(b.x - a.x, b.y - a.y), ease0: true, ease1: true, nodes: [e.from, e.to] };
          players[e.p].legs.push(leg); curLeg[e.p] = leg;
        }
        break;
      }
      case 'face':
        if (e.why === 'check') players[e.p].checks.push({ t: e.t, ang: e.ang, u: e.u ?? e.t + 0.6 });
        else {
          players[e.p].faces.push({ t: e.t, ang: e.ang });
          if (e.why === 'sound' || e.why === 'shot' || e.why === 'call' || e.why === 'flank') players[e.p].notices.push({ t: e.t, why: e.why });
        }
        break;
      case 'sound':
        sounds.push({ t: e.t, p: e.p, x: e.x, y: e.y, r: e.r, s: e.s });
        if (e.s === 'plant' || e.s === 'defuse') rings.push({ t: e.t, p: e.p, x: e.x, y: e.y, r: e.r, why: e.s });
        break;
      case 'heard':
        heard.push({ t: e.t, p: e.p, x: e.x, y: e.y, sx: e.sx, sy: e.sy, r: e.r });
        if (!rings.some((g) => g.why === 'heard' && Math.abs(g.x - e.sx) < 0.01 && Math.abs(g.y - e.sy) < 0.01 && e.t - g.t < 1.5)) rings.push({ t: e.t, p: -1, x: e.sx, y: e.sy, r: e.r, why: 'heard' });
        break;
      case 'aim': players[e.p].aims.push({ t: e.t, target: e.target }); break;
      case 'blind': players[e.p].blinds.push({ t0: e.t, t1: e.until }); break;
      case 'util': { const u: UtilTrack = { id: e.id, p: e.p, u: e.u, x: e.x, y: e.y, x2: e.x2, y2: e.y2, r: e.r, t0: e.t, t1: e.t + e.dur }; utils.push(u); open[e.id] = u; break; }
      case 'utilEnd': { const u = open[e.id]; if (u) u.t1 = Math.min(u.t1, e.t); break; }
      case 'trap': { /* trap triggered: handled via utilEnd */ break; }
      case 'kill': {
        kills.push({ t: e.t, p: e.p, v: e.v, trade: e.trade, first: e.first, util: !!e.util });
        const v = players[e.v]; v.deathT = e.t; break;
      }
      case 'plantStart': plantStarts.push({ t0: e.t, t1: e.t + PLANT_TIME, p: e.p, done: false }); break;
      case 'plantStop': { const s = [...plantStarts].reverse().find((x) => x.p === e.p && !x.done); if (s) s.t1 = e.t; break; }
      case 'plant': { const s = [...plantStarts].reverse().find((x) => x.p === e.p); if (s) { s.done = true; s.t1 = e.t; } plantT = e.t; plantNode = e.node; break; }
      case 'defuseStart': defuseStarts.push({ t0: e.t, t1: e.t + DEFUSE_TIME, p: e.p, done: false }); break;
      case 'defuseStop': { const s = [...defuseStarts].reverse().find((x) => x.p === e.p && !x.done); if (s) s.t1 = e.t; break; }
      case 'defuse': { const s = [...defuseStarts].reverse().find((x) => x.p === e.p); if (s) { s.done = true; s.t1 = e.t; } break; }
      case 'drop': spikeDrops.push({ t: e.t, pos: [N[e.node].x, N[e.node].y], pickT: Infinity }); break;
      case 'pickup': { const d = spikeDrops[spikeDrops.length - 1]; if (d && d.pickT === Infinity) d.pickT = e.t; carriers.push({ t: e.t, p: e.p }); break; }
      case 'call': calls.push({ t: e.t, side: e.side, c: e.c, site: e.site }); break;
      case 'end': endT = e.t; winner = e.winner; reason = e.reason; break;
    }
  }
  // utilities never outlive the round on screen
  for (const u of utils) u.t1 = Math.min(u.t1, endT + 0.5);
  // death positions
  for (const p of players) if (p.deathT < Infinity) p.deathPos = posAt(p, p.deathT);
  // a fake that pulled a rotation: the attackers' utility right after their fake call, then a defensive rotation
  for (const f of calls.filter((c) => c.side === 'atk' && c.c === 'fake')) {
    if (!calls.some((c) => c.side === 'def' && c.t > f.t && c.t - f.t < 10 && c.site === f.site)) continue;
    for (const snd of sounds) if (snd.s === 'util' && snd.p < 5 && snd.t >= f.t - 0.01 && snd.t - f.t < 1.5) rings.push({ t: snd.t, p: snd.p, x: snd.x, y: snd.y, r: snd.r, why: 'fake' });
  }
  rings.sort((a, b) => a.t - b.t);
  const tl: Timeline = { players, utils, kills, plantStarts, defuseStarts, plantT, plantNode, plantPos: plantNode >= 0 ? [N[plantNode].x, N[plantNode].y] : null, spikeDrops, carriers, endT, winner, reason, calls, sounds, heard, rings, blindKills: [], map, segs: [], displayLen: 0 };
  // kills that began outside the victim's view: the killer's last aim at the victim before the kill
  for (const k of kills) {
    if (k.util) continue;
    const a = [...players[k.p].aims].reverse().find((x) => x.target === k.v && x.t <= k.t);
    if (!a) continue;
    const kp = posAt(players[k.p], a.t);
    if (!inViewAt(tl, k.v, kp[0], kp[1], a.t - 1e-4)) tl.blindKills.push({ t: k.t, p: k.p, v: k.v, aimT: a.t });
  }
  buildCompression(tl);
  return tl;
}

function legS(leg: Leg, t: number): number {
  const dur = leg.t1 - leg.t0;
  if (dur <= 0) return leg.len;
  const a = Math.min(EASE, dur / 3);
  const tt = Math.min(Math.max(t - leg.t0, 0), dur);
  // trapezoid velocity: accelerate over a, cruise, decelerate over a. Area = len.
  const vmax = leg.len / (dur - a);
  if (tt < a) return 0.5 * (vmax / a) * tt * tt;
  if (tt > dur - a) { const r = dur - tt; return leg.len - 0.5 * (vmax / a) * r * r; }
  return 0.5 * vmax * a + vmax * (tt - a);
}

export function legPeakSpeed(leg: Leg): number { const dur = leg.t1 - leg.t0; const a = Math.min(EASE, dur / 3); return leg.len / Math.max(1e-6, dur - a); }

export function posOnLeg(leg: Leg, s: number): [number, number] {
  const cum = leg.cum;
  let k = 1;
  while (k < cum.length - 1 && cum[k] < s) k++;
  const seg = cum[k] - cum[k - 1];
  const f = seg > 0 ? (s - cum[k - 1]) / seg : 1;
  const a = leg.pts[k - 1], b = leg.pts[k];
  return [a[0] + (b[0] - a[0]) * Math.min(1, Math.max(0, f)), a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, f))];
}

export function posAt(p: PTrack, t: number): [number, number] {
  const tt = Math.min(t, p.deathT);
  let last: [number, number] = p.spawn;
  for (const leg of p.legs) {
    if (tt < leg.t0) return last;
    if (tt <= leg.t1) return posOnLeg(leg, legS(leg, tt));
    last = leg.pts[leg.pts.length - 1];
  }
  return last;
}

export function isMovingAt(p: PTrack, t: number): boolean {
  for (const leg of p.legs) if (t > leg.t0 && t < leg.t1) return true;
  return false;
}

export function facingAt(tl: Timeline, i: number, t: number): number {
  const p = tl.players[i];
  // moving: face along the path
  for (const leg of p.legs) if (t >= leg.t0 && t <= leg.t1) {
    const s = legS(leg, t);
    const a = posOnLeg(leg, Math.max(0, s - 0.2)), b = posOnLeg(leg, Math.min(leg.len, s + 0.4));
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-3) return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  // most recent of face/aim
  let ang = 0, tf = -1;
  for (const f of p.faces) if (f.t <= t && f.t >= tf) { tf = f.t; ang = f.ang; }
  for (const a of p.aims) if (a.t <= t && a.t >= tf) {
    const q = tl.players[a.target];
    if (q.deathT < a.t) continue;
    const me = posAt(p, t), them = posAt(q, Math.min(t, q.deathT));
    tf = a.t; ang = Math.atan2(them[1] - me[1], them[0] - me[0]);
  }
  // after a leg ends with no newer face event, keep the leg's last heading
  for (const leg of p.legs) if (leg.t1 <= t && leg.t1 > tf) {
    const n = leg.pts.length; const a = leg.pts[n - 2], b = leg.pts[n - 1];
    tf = leg.t1; ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  }
  return ang;
}

export function aliveAt(tl: Timeline, i: number, t: number): boolean { return t < tl.players[i].deathT; }

/** What a player can see at t: the facing, and a glance if one is on. Same test as the sim (round.ts VIS). */
export function viewAt(tl: Timeline, i: number, t: number): { face: number; check: number | null } {
  const p = tl.players[i];
  // the latest glance that has started; an end marker (u at its own time) closes it
  let last: { t: number; ang: number; u: number } | null = null;
  for (const c of p.checks) if (c.t <= t) last = c;
  // the log nudges same-tick events by a microsecond; a glance ends when the player moves on (the sim ends it there)
  const startedMove = last ? p.legs.some((l) => l.t0 > last!.t + 1e-6 && l.t0 <= t) : false;
  const check = last && t <= last.u + 1e-5 && !startedMove ? last.ang : null;
  return { face: facingAt(tl, i, t), check };
}
export function inViewAt(tl: Timeline, i: number, x: number, y: number, t: number): boolean {
  const me = posAt(tl.players[i], t);
  const dir = Math.atan2(y - me[1], x - me[0]);
  const v = viewAt(tl, i, t);
  const d = Math.min(angGap(v.face, dir), v.check === null ? 9 : angGap(v.check, dir));
  return d <= VIS.peri + 0.02;
}
function angGap(a: number, b: number): number { let d = Math.abs(a - b) % (Math.PI * 2); if (d > Math.PI) d = Math.PI * 2 - d; return d; }
/** The node a player stands on (or the nearer end of the edge they are walking). */
export function nodeAt(tl: Timeline, i: number, t: number): number {
  const p = tl.players[i];
  let node = p.spawnNode;
  const [x, y] = posAt(p, t);
  for (const leg of p.legs) {
    if (t < leg.t0) break;
    if (t <= leg.t1) { let best = leg.nodes[0], bd = Infinity; for (const n of leg.nodes) { const d = Math.hypot(tl.map.nodes[n].x - x, tl.map.nodes[n].y - y); if (d < bd) { bd = d; best = n; } } return best; }
    node = leg.nodes[leg.nodes.length - 1];
  }
  return node;
}
/** Team view: does side `mine` see enemy j at t (a teammate alive, a clear line, j in that teammate's view)? */
export function teamSees(tl: Timeline, mine: 'atk' | 'def', j: number, t: number): boolean {
  if (!aliveAt(tl, j, t)) return false;
  const n = tl.map.nodes.length, nj = nodeAt(tl, j, t);
  const [jx, jy] = posAt(tl.players[j], t);
  for (let i = mine === 'atk' ? 0 : 5, e = i + 5; i < e; i++) {
    if (!aliveAt(tl, i, t)) continue;
    if (!tl.map.sight[nodeAt(tl, i, t) * n + nj]) continue;
    if (inViewAt(tl, i, jx, jy, t)) return true;
  }
  return false;
}
/** Team view: where side `mine` last saw enemy j (up to 8 seconds back), or null. */
export function lastSeen(tl: Timeline, mine: 'atk' | 'def', j: number, t: number): [number, number] | null {
  for (let back = 0.25; back <= 8; back += 0.25) {
    const tt = t - back;
    if (tt < 0) break;
    if (teamSees(tl, mine, j, tt)) return posAt(tl.players[j], tt);
  }
  return null;
}
/** Team view: could anyone on side `mine` hear this sound? */
export function teamHears(tl: Timeline, mine: 'atk' | 'def', s: { t: number; x: number; y: number; r: number }): boolean {
  for (let i = mine === 'atk' ? 0 : 5, e = i + 5; i < e; i++) {
    if (!aliveAt(tl, i, s.t)) continue;
    const [x, y] = posAt(tl.players[i], s.t);
    if (Math.hypot(x - s.x, y - s.y) <= s.r) return true;
  }
  return false;
}
export function aliveCount(tl: Timeline, side: 'atk' | 'def', t: number): number {
  let c = 0; const lo = side === 'atk' ? 0 : 5;
  for (let i = lo; i < lo + 5; i++) if (aliveAt(tl, i, t)) c++;
  return c;
}

// ---------------------------------------------------------------- time compression
// Quiet setup time runs fast; anything near contact, utility or the spike runs close to real time.
function buildCompression(tl: Timeline) {
  const marks: number[] = [];
  for (const k of tl.kills) marks.push(k.t);
  for (const p of tl.players) for (const a of p.aims) marks.push(a.t);
  for (const u of tl.utils) if (u.u !== 'trap') marks.push(u.t0);
  for (const s of tl.plantStarts) marks.push(s.t0, s.t1);
  for (const s of tl.defuseStarts) marks.push(s.t0, s.t1);
  marks.push(tl.endT);
  const end = tl.endT + 1.2;
  const step = 0.1;
  const nSteps = Math.ceil(end / step);
  const action = new Uint8Array(nSteps);
  for (const m of marks) {
    const a = Math.max(0, Math.floor((m - 1.2) / step)), b = Math.min(nSteps - 1, Math.ceil((m + 1.0) / step));
    for (let i = a; i <= b; i++) action[i] = 1;
  }
  let A = 0, Q = 0;
  for (let i = 0; i < nSteps; i++) if (action[i]) A += step; else Q += step;
  const target = Math.min(12, Math.max(8, 7 + A * 0.12));
  let va = Math.max(1.4, A / (target * 0.75));
  let vq = Q > 0 ? Q / Math.max(0.5, target - A / va) : va;
  if (vq < va) vq = va;
  const segs: Timeline['segs'] = [];
  let d = 0;
  for (let i = 0; i < nSteps; i++) {
    const v = action[i] ? va : vq;
    const s0 = i * step, s1 = Math.min(end, (i + 1) * step);
    const d1 = d + (s1 - s0) / v;
    const prev = segs[segs.length - 1];
    if (prev && Math.abs((prev.s1 - prev.s0) / (prev.d1 - prev.d0) - v) < 1e-9 && Math.abs(prev.s1 - s0) < 1e-9) { prev.s1 = s1; prev.d1 = d1; }
    else segs.push({ s0, s1, d0: d, d1 });
    d = d1;
  }
  tl.segs = segs;
  tl.displayLen = d;
}

export function displayToSim(tl: Timeline, d: number): number {
  if (d <= 0) return 0;
  for (const s of tl.segs) if (d <= s.d1) return s.s0 + ((d - s.d0) / (s.d1 - s.d0)) * (s.s1 - s.s0);
  return tl.segs.length ? tl.segs[tl.segs.length - 1].s1 : 0;
}
export function simToDisplay(tl: Timeline, t: number): number {
  for (const s of tl.segs) if (t <= s.s1) return s.d0 + ((t - s.s0) / (s.s1 - s.s0)) * (s.d1 - s.d0);
  return tl.displayLen;
}

export function roundClock(tl: Timeline, t: number): { label: string; spike: boolean } {
  if (t >= tl.plantT) {
    const r = Math.max(0, SPIKE_TIME - (t - tl.plantT));
    return { label: `${Math.floor(r)}`.padStart(2, '0'), spike: true };
  }
  const r = Math.max(0, ROUND_TIME - t);
  const m = Math.floor(r / 60), s = Math.floor(r % 60);
  return { label: `${m}:${String(s).padStart(2, '0')}`, spike: false };
}

export function spikeAt(tl: Timeline, t: number): { pos: [number, number]; planted: boolean; carrier: number } | null {
  if (t >= tl.plantT && tl.plantPos) return { pos: tl.plantPos, planted: true, carrier: -1 };
  for (const d of tl.spikeDrops) if (t >= d.t && t < d.pickT) return { pos: d.pos, planted: false, carrier: -1 };
  let c = -1;
  for (const x of tl.carriers) if (x.t <= t) c = x.p;
  if (c >= 0 && t < tl.players[c].deathT && !(t >= tl.plantT)) return { pos: posAt(tl.players[c], t), planted: false, carrier: c };
  return null;
}
