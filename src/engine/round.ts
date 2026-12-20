// Spatial round simulation. Rounds are resolved on the map graph: players move node to node,
// duels only happen between players standing on nodes that share a clear sight edge at that
// moment (smokes and walls block sight), and the whole round is written to a timestamped log.
import type { CompiledMap } from './maps/geometry';
import { pathWeighted } from './maps/geometry';
import { Rng, clamp } from './rng';
import type { AbilityKind } from './agents';
import type { Role, Stats, StatDelta, Side } from './types';
import {
  type RoundEvent, type UtilKind, type SoundKind, ROUND_TIME, SPIKE_TIME, PLANT_TIME, DEFUSE_TIME, RUN_SPEED, WALK_SPEED, DASH_SPEED,
} from './events';
import { spotsOf, type Spots } from './spots';
import { playById, type PlayDef } from './plays';
import { mapTactics, type Lane, type MapTactics } from './tactics';

export interface SimPlayerIn {
  id: string;
  name: string;
  role: Role;
  agent: string;
  traits: string[];
  eff: Stats;
  react?: number;           // reaction time in seconds (Part 1, perception round); old callers: from aim
  ctx: { clutch: StatDelta; postplant: StatDelta; retake: StatDelta; firstDuel: StatDelta; };
  loadout: 0 | 1 | 2 | 3;   // pistol, eco upgrade, force, full
  armor: number;            // 0, 25, 50
  util: Partial<Record<AbilityKind, number>>;
  potency: number;          // patch multiplier for this agent
  behaviour?: 'aggressive' | 'passive' | 'lurker' | 'flashy';
  plan?: import('./plan').MatchPlan;   // your own player's match plan
  clutch?: import('./plan').ClutchMode; // what you do when you are the last one alive
}

export interface TeamMemory {
  stratScore: Record<string, number>;   // attackers: running success per opening
  oppSiteHits: { A: number; B: number }; // defenders: where attackers went
  oppStack: { A: number; B: number };    // attackers: how many defenders sat on each site
  lastStrat?: string;
  spots?: Record<number, number>;        // where enemies were met this map (decays each round)
  fakesBitten?: number;                  // defenders: fakes this map that pulled a rotation
  prep?: number;                         // preparation: how sure the review is (0-1)
  prepSpots?: Record<number, number>;    // preparation: where the reviewed tape shows them holding (does not decay)
  seenPlays?: Record<string, number>;    // round 5, defenders: how often this map they have seen each attack play run at them
}
export function newMemory(): TeamMemory { return { stratScore: {}, oppSiteHits: { A: 0, B: 0 }, oppStack: { A: 0, B: 0 } }; }

export type StyleId = 'tempo' | 'structure' | 'reads';
export const STYLE_IDS: StyleId[] = ['tempo', 'structure', 'reads'];
export interface StyleBlend { tempo: number; structure: number; reads: number }
/** A team's playstyle as the round sim uses it: the blend sets how often each style is played,
 *  q (0..1) how well it is executed (roster fit times playbook familiarity). */
export interface StyleIn { blend: StyleBlend; q: number; qBy?: StyleBlend }

export interface TeamIn {
  players: SimPlayerIn[];
  igl: number;        // shot-calling quality 0..100 (already includes comms/sense of the caller)
  memory: TeamMemory;
  pace: number;       // -1 slow .. +1 fast (live call)
  style?: StyleIn;
  stackFor?: 'A' | 'B';   // preparation: stack this site (their pistol habit)
  holdFor?: 'A' | 'B';    // preparation: keep a molly back for their favourite execute
  move?: import('./plan').Movement;   // a team-wide movement call (players with their own plan keep theirs)
  play?: { id: string; fam: number };  // the play the caller chose for this round (plays.ts) and how well it is known
}

export interface RoundInput {
  map: CompiledMap;
  atk: TeamIn;
  def: TeamIn;
  rng: Rng;
  log: boolean;
  forceStrat?: string;  // for tests: opening id
  leanA?: number;       // attacking habit: -1 always B .. +1 always A
  forceStyle?: { atk?: StyleId; def?: StyleId };
}

/** What the styles did this round (counters behind the result screen's "why" line). */
export interface StyleCounters {
  stallThrown: number;   // defenders' held utility thrown on a choke
  stallHits: number;     // attackers stopped or burned by it
  baited: number;        // held utility spent on a site the attack did not hit
  stackHit: boolean;     // the attack hit a site the defence had stacked (3+)
  stackDodged: boolean;  // the attack hit a site the defence had left light (1 or fewer)
  peekKills: number;     // early picks by defenders pushed forward
  peekDeaths: number;    // defenders lost while pushed forward
  lurkKills: number;
  readSwitch: boolean;   // the caller changed site on what the team saw
  antiExec: number;      // reads defence: utility thrown onto a grouped execute before it went
  knownSpot: number;     // duels where a reads team pre-aimed a spot it had met the enemy on before
  burntAtGo: number;     // held stall utility already spent on the site when the attack went in
  util5: { sync: number; noSync: number; plantStall: number; postDeny: number; sightSmoke: number; corner: number };  // utility that won time or a duel without one
  utilPre: [number, number]; // utility thrown before first contact [atk, def]
}

export interface KillRec { t: number; killer: number; victim: number; trade: boolean; first: boolean; assist: number[]; util?: boolean }
export interface RoundResult {
  winner: Side;
  reason: 'elim' | 'time' | 'spike' | 'defuse';
  duration: number;
  opening: string;
  site: 'A' | 'B' | null;
  setup: string;
  plays: [string | null, string | null];   // [atk, def] play ids from the teams' books (null: improvised)
  kills: KillRec[];
  planted: boolean;
  plantT: number;          // when the spike went down (-1 if it did not)
  planter: number;
  defuser: number;
  survivors: number[];
  clutch: { p: number; vs: number; won: boolean } | null;
  events: RoundEvent[];
  calls: string[];
  firstContactT: number;
  utilThrown: number[];   // per player
  utilUseful: number[];   // per player (smoke blocked a sight, flash blinded an enemy, recon revealed)
  styles: [StyleId | null, StyleId | null];  // [atk, def] style played this round
  lurkers: number[];       // players who lurked this round (sim index)
  planSave: number;        // your player saved a lost round (index, -1 none)
  clutchT: number; clutchP: number;   // when your own player became the last alive with 2+ enemies left
  clutchMode: import('./plan').ClutchMode | null;
  sc: StyleCounters;
  perc: PercCounts;            // positioning and perception counts, indexed [atk, def] by the side they concern
}

// ---------------------------------------------------------------------------------------

type Task = 'spawn' | 'stage' | 'hold' | 'exec' | 'lurk' | 'rotate' | 'postplant' | 'retake' | 'defuse' | 'hunt' | 'fetch' | 'fallback' | 'peek';

interface P {
  i: number; side: Side; inp: SimPlayerIn; team: TeamIn;
  alive: boolean; hp: number;
  node: number; moving: boolean; from: number; to: number; t0: number; t1: number; dash: boolean;
  path: number[];
  speed: number;
  waitUntil: number;
  task: Task;
  face: number;
  watch: number;          // node index this player is watching while holding (-1 none)
  target: number; fireAt: number;
  blindUntil: number; revealedUntil: number; stunUntil: number;
  lastKillT: number; lastVictimNode: number;
  group: number;          // 0 main, 1 second group, 2 lurker
  util: Partial<Record<AbilityKind, number>>;
  dmgFrom: Map<number, number>;
  flashedBy: number; flashedUntil: number;
  planting: number; defusing: number;
  spikeCarrier: boolean;
  utilThrown: number; utilUseful: number;
  firstDuelDone: boolean;
  resume: { dest: number; task: Task } | null;
  fetching: boolean;
  // perception (cones and sound)
  checkDir: number; checkUntil: number;   // a corner checked on arrival (part of the view until checkUntil)
  lastNoise: number; revertAt: number;   // last footstep noise; when a holder turns back to their angle
  heardPush: number;                     // last time this player heard the attack near their site
}

interface ActiveUtil { id: number; u: UtilKind; x: number; y: number; x2: number; y2: number; r: number; until: number; owner: number; side: Side; used: boolean; stall?: boolean; hitBy?: Set<number> }

const DT = 0.2;
/** Duel and utility tuning (see BALANCE.md for how these were set). */
export const T = {
  reactFloor: 0.14, reactSpan: 0.55, reactScale: 22, accSpan: 1.0, accScale: 25, utilMid: 62, utilWidth: 6, senseReact: 0.0014, turnBase: 0.6, turnSense: 0.0048, clutchReact: 0.0016,
  accBase: 1.3, accDiv: 320, flashDelay: 0.45, flashRadius: 15, flashBase: 0.3, flashUtil: 1.3, holdBonus: 0.02, safeBonus: 0.036, peekAdv: 0.035, revealReact: 0.06,
  calloutReveal: 2.2, spotReveal: 1.6, lapse: 0.0015, rotateDelayPerIgl: 0.085, aimReact: 0,
};
/** Style tuning: how strongly each style's habits show at full execution quality. */
/** Utility that wins rounds without a duel (round 3). Each scales with the thrower's utility quality. */
export const UT = { syncBase: 0.05, syncSpan: 0.9, cover: 0.12, coverT: 5, noSync: 0.04, stallPlant: 1, denyDur: 12, tempoSync: 0, sightSmoke: 1, corner: 1, on: 1 };
/** Vision cones (perception round). Angles are half-widths: a clear cone of 100 degrees, a peripheral band to 160. */
export const VIS = { clear: (50 * Math.PI) / 180, peri: (80 * Math.PI) / 180, periDelay: 0.12, periSense: 0.002, turnShot: 0.05, turnShotSense: 0.001,
  preaim: 0.5, preaimReact: 0.015, offTurn: 0.08, offReact: 0.02, openReact: 0.02, checkT: 0.6, double: 0.45, on: 1,
  corners: 1, glances: 1, calls: 1, cross: 1, flank: 1, turnShotOn: 1, pack: 22, packCall: 0.15 };
/** Plays (round 4): how much familiarity with the play in use matters. A barely known play has utility out of step
 *  (timing error up to 1 + timing), arrivals up to `late` s late (defence: `lateDef`), and no drilled angles. */
export const PLAYK = { timing: 4, late: 3, lateDef: 4, drill: 1.4, stageLate: 4, drillAll: 0 };   // round 5: drill 0.8 -> 1.4, stageLate 2 -> 4 (familiarity was worth nothing measurable)
/** Round 5: repetition is readable. A defence that has seen this attack play k times this map pre-aims where it comes
 *  from: half the effect at k = half, scaled by the defence caller (a better caller reads sooner). The rush call:
 *  rushN attackers heard running at one site inside rushWin seconds, early in the round, and the defence calls it
 *  and rotates (a walked-in hit gives no such call). */
/** Round 5b: a player who chose the lurker job walks into the back of the defence's rotation when it is called. */
export const LURK = { base: 0.35, sense: 160, on: 1 };
export const REP = { half: 2, turn: 0.5, react: 1.1, on: 1 };
export const RUSH = { n: 3, win: 4, by: 30, call: 5, aim: 0.7, on: 0 };   // off: it broke the style loop (DECISIONS)   // aim: the called site's holders pre-aim the main
/** Preparation (a reviewed opponent): their hold spots pre-aimed, a rehearsed crossfire on their favourite site. */
export const PREP = { on: 1, spot: 0.6, cross: 0.5, spotsPerSite: 3 };
/** Sound: radius in map units by action. Walking makes none. Hearing gives an area and a direction, not a position. */
export const SND = { run: 14, dash: 18, util: 16, plant: 20, defuse: 20, shot: 34, every: 0.9, err: 9, turnBase: 0.3, revert: 2.5,
  readsWalk: 1, callLag: 0, turns: 1, threatRun: 0.5, threatUtil: 2.0, fakeMem: 0.6, fakeMemReads: 0.3, heardFor: 2.5, groupFor: 8, on: 1 };
export interface PercCounts { untraded: [number, number]; outCone: [number, number]; offAngle: [number, number]; crossfire: [number, number]; caughtOpen: [number, number]; flank: [number, number]; soundTurns: [number, number]; doubles: [number, number] }
export const newPerc = (): PercCounts => ({ untraded: [0, 0], outCone: [0, 0], offAngle: [0, 0], crossfire: [0, 0], caughtOpen: [0, 0], flank: [0, 0], soundTurns: [0, 0], doubles: [0, 0] });
export const ST = {
  // attack: opening mix per style
  tRush: 3, tExecT: [4, 10] as [number, number], tSpacing: 0.7, tGoWait: 0.7, tHabit: 0.9,
  sExec: 1.5, sDrill: 1, sDrillOff: 0, sHabit: 3, sSync: 0.7, sRepeat: 1.0, sExecT: [16, 28] as [number, number], sNoRead: 0.7,
  rDefault: 1.5, rFake: 3, rRead: 1.5, rSwitch: 1.2, rLurk: 0.6, rExecT: [24, 38] as [number, number], rUtilRead: 3, rFine: 0.5,
  // defence
  tPeek: 0.45, tDrill: 1.5, riskOrder: 3, tPeekHold: [28, 42] as [number, number], tVary: 1.6,
  sStallDist: 7, sStallFar: 24, sLead: 4, sChain: 0, sStallReact: 0.2, sCall: 0, sClear: 1, sDur: 13, sRotSlow: 2, sBurn: 90, sBurnWait: 2.0,
  rStack: 2, rRotFast: -1.5, rMid: 1.0, rGroupDist: 32, rGroupMin: 2, rExecN: 3, rReset: 6, rExecCall: 0, rExecAlways: 0,
  // reads: pre-aiming spots the enemy has been met on before (needs repeats and round time)
  rKnowExec: 1, rKnow: 1.05, rKnowTurn: 0.4, rKnowMin: 2.5, rKnowT: [12, 26] as [number, number],
};
const TAU = Math.PI * 2;

function angDiff(a: number, b: number): number { let d = Math.abs(a - b) % TAU; if (d > Math.PI) d = TAU - d; return d; }

function segCircle(x1: number, y1: number, x2: number, y2: number, cx: number, cy: number, r: number): boolean {
  const dx = x2 - x1, dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((cx - x1) * dx + (cy - y1) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const px = x1 + t * dx - cx, py = y1 + t * dy - cy;
  return px * px + py * py < r * r;
}
function segSeg(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

export function statWith(base: number, d?: number): number { return clamp(base + (d ?? 0), 1, 100); }

export class RoundSim {
  m: CompiledMap; tac: MapTactics; rng: Rng; n: number;
  ps: P[] = [];
  t = 0;
  ev: RoundEvent[] = [];
  log: boolean;
  utils: ActiveUtil[] = [];
  utilSeq = 1;
  traps: { id: number; node: number; owner: number; armedAt: number }[] = [];
  plantedAt = -1; plantNode = -1; planter = -1; defuser = -1;
  spikeNode = -1;  // dropped spike location
  defuseProgress = 0;
  kills: KillRec[] = [];
  firstContactT = -1;
  calls: string[] = [];
  result: RoundResult | null = null;
  // plan state
  opening = ''; site: 'A' | 'B' = 'A'; altSite: 'A' | 'B' = 'B'; setup = '';
  lanes: Lane[] = [];
  execT = 30;
  executed = false;
  fakeSite: 'A' | 'B' | null = null;
  defThreat = { A: 0, B: 0 };
  defRotatedTo: 'A' | 'B' | null = null;
  defRotateAt = -1;
  pendingRotate: 'A' | 'B' | null = null;
  atkSwitched = false;
  stratType = '';
  retakeGo = false;
  sawSite = { A: 0, B: 0 };
  // styles
  as: StyleId | null = null; ds: StyleId | null = null; qa = 0; qd = 0;
  sc: StyleCounters = { stallThrown: 0, stallHits: 0, baited: 0, stackHit: false, stackDodged: false, peekKills: 0, peekDeaths: 0, lurkKills: 0, readSwitch: false, antiExec: 0, knownSpot: 0, burntAtGo: 0, utilPre: [0, 0], util5: { sync: 0, noSync: 0, plantStall: 0, postDeny: 0, sightSmoke: 0, corner: 0 } };
  stallBy = { A: 0, B: 0 };
  planSave = -1; clutchT = -1; clutchP = -1; clutchMode: import('./plan').ClutchMode | null = null;
  stallLive = { A: -1, B: -1 };
  spots!: Spots;
  perc: PercCounts = newPerc();
  sounds: { id: number; p: number; x: number; y: number; r: number; s: SoundKind; t: number; fake: boolean }[] = [];
  soundSeq = 1;
  heardGroup = { A: new Map<number, number>(), B: new Map<number, number>() };   // attacker -> last time heard near the site
  heardRun = { A: new Map<number, number>(), B: new Map<number, number>() };     // attacker -> last time heard running near the site
  rushCalled = { A: false, B: false };
  repRead = 0;   // round 5: how well the defence reads this attack play from having seen it this map (0..1)
  fakeBit = false;
  setupCount = { A: 0, B: 0, mid: 0 };
  atkPlay: PlayDef | null = null; defPlay: PlayDef | null = null;
  famA = 1; famD = 1;   // how well each side knows the play it runs this round (1 when no play is set)

  constructor(public inp: RoundInput) {
    this.m = inp.map; this.rng = inp.rng; this.log = inp.log; this.n = inp.map.nodes.length;
    this.tac = mapTactics(inp.map);
    this.spots = spotsOf(inp.map);
    const pick = (s: StyleIn | undefined, f: StyleId | undefined): StyleId | null => {
      if (f) return f;
      if (!s) return null;
      const w = STYLE_IDS.map((k) => Math.max(0, s.blend[k]));
      return w[0] + w[1] + w[2] > 0 ? this.rng.weighted(STYLE_IDS, w) : null;
    };
    this.as = pick(inp.atk.style, inp.forceStyle?.atk); this.qa = this.as ? clamp(inp.atk.style?.qBy?.[this.as] ?? inp.atk.style?.q ?? 1, 0, 1) : 0;
    this.ds = pick(inp.def.style, inp.forceStyle?.def); this.qd = this.ds ? clamp(inp.def.style?.qBy?.[this.ds] ?? inp.def.style?.q ?? 1, 0, 1) : 0;
  }

  // ------------------------------------------------------------------ helpers
  emit(e: RoundEvent) { if (this.log) this.ev.push(e); }
  nodeXY(i: number) { const nd = this.m.nodes[i]; return nd; }
  aliveN = { atk: 5, def: 5 };
  aliveOf(side: Side) { return this.aliveN[side]; }
  enemiesOf(p: P) { return this.ps.filter((q) => q.alive && q.side !== p.side); }
  /** Utility quality, 0..1, as throwUtil uses it. */
  uq(p: P): number { return 1 / (1 + Math.exp(-(this.stat(p, 'util') - T.utilMid) / T.utilWidth)); }
  stat(p: P, k: keyof Stats): number {
    let v = p.inp.eff[k];
    const mine = this.aliveOf(p.side), theirs = this.aliveOf(p.side === 'atk' ? 'def' : 'atk');
    if (mine === 1 || mine < theirs) v += p.inp.ctx.clutch[k] ?? 0;
    if (this.plantedAt >= 0) v += (p.side === 'atk' ? p.inp.ctx.postplant[k] : p.inp.ctx.retake[k]) ?? 0;
    if (!p.firstDuelDone && this.kills.length === 0) v += p.inp.ctx.firstDuel[k] ?? 0;
    return clamp(v, 1, 100);
  }

  sightClear(a: number, b: number): boolean {
    if (!this.m.sight[a * this.n + b]) return false;
    if (this.utils.length === 0) return true;
    const A = this.m.nodes[a], B = this.m.nodes[b];
    for (const u of this.utils) {
      if (u.u === 'smoke' && segCircle(A.x, A.y, B.x, B.y, u.x, u.y, u.r)) { this.markUseful(u); return false; }
      if (u.u === 'wall' && segSeg(A.x, A.y, B.x, B.y, u.x, u.y, u.x2, u.y2)) { this.markUseful(u); return false; }
    }
    return true;
  }
  markUseful(u: ActiveUtil) { if (!u.used) { u.used = true; const o = this.ps[u.owner]; if (o) o.utilUseful++; } }

  inMolly(node: number, side: Side): ActiveUtil | null {
    const nd = this.m.nodes[node];
    for (const u of this.utils) if (u.u === 'molly' && u.side !== side && Math.hypot(nd.x - u.x, nd.y - u.y) < u.r) return u;
    return null;
  }

  dist(a: number, b: number) { return this.m.dist[a * this.n + b]; }

  /** throw error radius as a function of utility stat: wide misses at low skill, tight at high */
  throwError(util: number): number {
    // a sigmoid: everyone misses at the bottom, everyone lands at the top, the middle is where it is learnt
    return Math.abs(this.rng.normal()) * (0.4 + 6.5 / (1 + Math.exp((util - T.utilMid) / T.utilWidth)));
  }

  landPoint(x: number, y: number, err: number): [number, number] {
    for (let tries = 0; tries < 8; tries++) {
      const a = this.rng.range(0, TAU);
      const lx = x + Math.cos(a) * err, ly = y + Math.sin(a) * err;
      const cx = Math.floor(lx * 4), cy = Math.floor(ly * 4);
      if (cx >= 0 && cy >= 0 && cx < this.m.rw && cy < this.m.rh && this.m.raster[cy * this.m.rw + cx]) return [lx, ly];
      err *= 0.7;
    }
    return [x, y];
  }

  // ------------------------------------------------------------------ movement
  /** Pick a free node near dest so teammates don't stack on one spot. */
  freeDest(p: P, dest: number): number {
    const taken = (x: number) => this.ps.some((q) => q !== p && q.alive && q.side === p.side && (
      (q.path.length ? q.path[q.path.length - 1] : (q.moving ? q.to : q.node)) === x ||
      Math.hypot(this.m.nodes[x].x - this.m.nodes[q.path.length ? q.path[q.path.length - 1] : q.node].x, this.m.nodes[x].y - this.m.nodes[q.path.length ? q.path[q.path.length - 1] : q.node].y) < 1.5));
    if (!taken(dest)) return dest;
    const zone = this.m.nodes[dest].zone;
    const cands = this.m.walk[dest].filter((x) => !taken(x)).sort((a, b) => (this.m.nodes[b].zone === zone ? 1 : 0) - (this.m.nodes[a].zone === zone ? 1 : 0));
    if (cands.length) return cands[0];
    for (const x of this.m.walk[dest]) for (const y of this.m.walk[x]) if (y !== dest && !taken(y)) return y;
    return dest;
  }

  setPath(p: P, dest: number, task: Task, opts: { jitter?: number; speed?: number; via?: number[]; exact?: boolean } = {}) {
    if (!p.alive) return;
    if (!opts.exact && task !== 'retake' && task !== 'defuse' && task !== 'fetch' && !(task === 'exec' && p.spikeCarrier)) dest = this.freeDest(p, dest);
    const start = p.moving ? p.to : p.node;
    let path: number[];
    const j = opts.jitter ?? 0.25;
    const salt = this.rng.nextU32();
    const w = (a: number, b: number) => {
      let base = 1 + j * (((Math.imul(a * 73856093 ^ b * 19349663, 83492791) ^ salt) >>> 0) / 4294967296);
      // avoid enemy mollies
      if (this.utils.length && this.inMolly(b, p.side)) base += 50;
      return base;
    };
    if (opts.via && opts.via.length) {
      path = [start];
      let cur = start;
      for (const v of [...opts.via, dest]) { const seg = pathWeighted(this.m, cur, v, w); path.push(...seg.slice(1)); cur = v; }
    } else path = pathWeighted(this.m, start, dest, w);
    p.path = path.slice(1);
    p.task = task;
    if (opts.speed) p.speed = opts.speed;
  }

  startEdge(p: P, t0: number) {
    const nx = p.path.shift()!;
    const a = this.m.nodes[p.node], b = this.m.nodes[nx];
    const len = Math.hypot(a.x - b.x, a.y - b.y);
    // your movement choice: quiet always walks, mixed walks near the sites; Reads walks its approach
    const mv = p.inp.plan?.move ?? p.team.move;
    const nearSite = Math.min(this.tac.distToSite.A[nx], this.tac.distToSite.B[nx]) < 18;
    if (p.speed <= RUN_SPEED * 1.1 && p.speed > WALK_SPEED && (mv === 'quiet' || (mv === 'mixed' && nearSite) || (!mv && SND.on > 0 && SND.readsWalk > 0 && p.side === 'atk' && this.as === 'reads' && !this.executed && nearSite && this.rng.chance(this.qa * SND.readsWalk)))) p.speed = WALK_SPEED;
    else if ((mv === 'run' && p.speed < RUN_SPEED) || (mv === 'mixed' && !nearSite && p.speed === WALK_SPEED)) p.speed = RUN_SPEED;
    // running is loud, walking is silent
    let loud = false;
    if (SND.on && p.speed > WALK_SPEED * 1.2 && t0 - p.lastNoise >= SND.every) { p.lastNoise = t0; loud = true; this.noise(p, p.speed > RUN_SPEED * 1.5 ? 'dash' : 'run', a.x, a.y, t0, false, true); }
    this.endGlance(p, t0, false);   // moving on ends a glance; the viewer drops glances while moving, so no marker
    p.moving = true; p.from = p.node; p.to = nx; p.t0 = t0; p.t1 = t0 + len / p.speed; p.dash = p.speed > RUN_SPEED * 1.5;
    p.face = Math.atan2(b.y - a.y, b.x - a.x);
    this.dirty = true;
    this.emit({ t: t0, k: 'move', p: p.i, from: p.node, to: nx, t1: p.t1, dash: p.dash || undefined, loud: loud ? 1 : undefined });
  }

  canMove(p: P): boolean {
    return p.alive && p.target < 0 && this.t >= p.waitUntil && this.t >= p.blindUntil && p.planting < 0 && p.defusing < 0;
  }

  movePlayers() {
    for (const p of this.ps) {
      if (!p.alive) continue;
      if (p.moving) {
        // arrive (possibly several edges this tick)
        let guard = 0;
        while (p.moving && p.t1 <= this.t && guard++ < 6) {
          p.node = p.to; p.moving = false; this.dirty = true;
          const arriveT = p.t1;
          p.speed = Math.min(p.speed, RUN_SPEED * 1.1);
          this.onArrive(p, arriveT);
          if (!p.alive) break;
          if (p.path.length) this.checkCorner(p, arriveT);
          // continue unless someone noticed: p sees an enemy in view, or is caught in a still enemy's view
          if (p.path.length && this.canMove(p) && !(VIS.on ? this.contact(p) : this.anyVisibleEnemy(p)) && !this.blockedByMolly(p)) this.startEdge(p, arriveT);
        }
      } else if (p.path.length && this.canMove(p) && !this.blockedByMolly(p)) {
        if (!(VIS.on ? this.contact(p) : this.anyVisibleEnemy(p))) this.startEdge(p, this.t);
      }
    }
  }

  blockedByMolly(p: P): boolean {
    if (!p.path.length || this.utils.length === 0) return false;
    const u = this.inMolly(p.path[0], p.side);
    if (!u) { (p as P & { blockedSince?: number }).blockedSince = undefined; return false; }
    const pb = p as P & { blockedSince?: number };
    if (pb.blockedSince === undefined) pb.blockedSince = this.t;
    if (u.stall && u.hitBy && !u.hitBy.has(p.i)) { u.hitBy.add(p.i); this.sc.stallHits++; this.markUseful(u); }
    // a fast team does not wait for the fire to burn out: it runs through and pays for it
    if (p.side === 'atk' && this.as === 'tempo' && this.t - pb.blockedSince >= ST.sBurnWait * (1.5 - this.qa)) {
      pb.blockedSince = undefined;
      p.hp -= ST.sBurn;
      p.dmgFrom.set(u.owner, this.t);
      if (p.hp <= 0) { this.killPlayer(this.ps[u.owner], p, this.t, true); return true; }
      return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ perception: cones
  dirTo(a: number, b: number): number { const A = this.m.nodes[a], B = this.m.nodes[b]; return Math.atan2(B.y - A.y, B.x - A.x); }
  /** How far off p's view q stands: the smaller of the facing and a corner just checked. */
  viewAng(p: P, q: P): number {
    const dir = this.dirTo(p.node, q.moving ? q.to : q.node);
    let d = angDiff(p.face, dir);
    if (p.checkUntil >= this.t) d = Math.min(d, angDiff(p.checkDir, dir));
    return d;
  }
  inView(p: P, q: P): boolean { return !VIS.on || this.viewAng(p, q) <= VIS.peri; }
  /** Seen by p, or by a teammate right beside p (a pack clears angles together: the one next to you calls it at once). */
  packSees(p: P, q: P): boolean {
    if (this.inView(p, q)) return true;
    if (!VIS.pack) return false;
    const [px, py] = this.posOf(p);
    for (const o of this.ps) {
      if (o === p || !o.alive || o.side !== p.side) continue;
      const [ox, oy] = this.posOf(o);
      if (Math.hypot(ox - px, oy - py) > VIS.pack) continue;
      if (this.inView(o, q) && this.sightClear(o.moving ? o.to : o.node, q.node)) return true;
    }
    return false;
  }
  /** A fight starts when someone notices: p sees an enemy in their view, or a still enemy has p in theirs. */
  contact(p: P): boolean {
    for (const q of this.ps) {
      if (!q.alive || q.side === p.side || q.moving) continue;
      if (!this.sightClear(p.node, q.node)) continue;
      if (this.packSees(p, q) || this.inView(q, p)) return true;
    }
    return false;
  }
  /** p has spotted q and says so: each teammate who could help (in range, not fighting, q outside their view)
   *  hears the call with a chance set by p's comms, and turns toward it after a short delay. */
  callOut(p: P, q: P) {
    const comms = this.stat(p, 'comms');
    const chance = clamp((comms - 25) / 70, 0, 0.95) * (p.inp.plan?.priority === 'team' ? 1.2 : 1);
    for (const o of this.ps) {
      if (o === p || !o.alive || o.side !== p.side || o.moving || o.target >= 0 || o.planting >= 0 || o.defusing >= 0) continue;
      if (this.dist(o.node, q.node) > 26 || this.inView(o, q) || !this.rng.chance(chance)) continue;
      // a holder only leaves the angle for a call about their own site
      if (o.watch >= 0) { const s0 = this.siteOfNode(o.node) ?? this.nearSite(o.node); if (!s0 || (this.siteOfNode(q.node) !== s0 && this.tac.distToSite[s0][q.node] > 8)) continue; }
      const oo = o, qq = q;
      this.schedule(this.t + 0.25 + (100 - comms) / 250, () => {
        if (oo.alive && qq.alive && !oo.moving && oo.target < 0 && !this.inView(oo, qq)) { this.setFace(oo, this.dirTo(oo.node, qq.moving ? qq.to : qq.node), 'call'); if (oo.watch >= 0) oo.revertAt = this.t + SND.revert; }
      });
    }
  }
  /** Turning or moving on ends a glance; the log gets an end marker so the viewer stops drawing it at once. */
  endGlance(p: P, t = this.t, log = true) {
    if (p.checkUntil < t) return;
    p.checkUntil = -1;
    if (this.log && log) this.emit({ t, k: 'face', p: p.i, ang: p.checkDir, why: 'check', u: t });
  }
  setFace(p: P, ang: number, why?: 'check' | 'sound' | 'shot' | 'flank' | 'back' | 'call') {
    ang = Math.round(ang * 100) / 100;
    this.endGlance(p);
    p.face = ang;
    this.dirty = true;
    this.emit({ t: this.t, k: 'face', p: p.i, ang, why });
  }
  /** On arrival a mover checks a corner: a known spot in sight ahead. Good game sense checks the right one first,
   *  and keeps it in view a little longer (it checks more of them). */
  checkCorner(p: P, t: number) {
    if (!VIS.on || !VIS.corners) return;
    const a = this.m.nodes[p.node];
    const cands: number[] = [];
    for (const c of this.spots.commonList) {
      if (c === p.node || !this.m.sight[p.node * this.n + c]) continue;
      const b = this.m.nodes[c];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d > 28 || d < 2) continue;
      if (angDiff(p.face, Math.atan2(b.y - a.y, b.x - a.x)) > 2.1) continue;   // not behind
      cands.push(c);
    }
    if (!cands.length) return;
    const sense = this.stat(p, 'sense');
    // the right corner is the one enemies were met at before (this map's memory): a team that holds the same
    // spots gets checked first; one that varies them does not. Game sense decides how often the memory is used.
    const mem = p.team.memory.spots ?? {}, tape = p.team.memory.prepSpots ?? {};
    let known = -1, kc = 0;
    for (const c of cands) { const k = Math.max(mem[c] ?? 0, tape[c] ?? 0); if (k > kc) { kc = k; known = c; } }
    const pick = known >= 0 && this.rng.chance(0.2 + sense / 140) ? known : this.rng.pick(cands);
    const cd = this.dirTo(p.node, pick);
    if (angDiff(cd, p.face) <= VIS.clear) return;   // already in the clear cone: no glance needed
    p.checkDir = Math.round(cd * 100) / 100;
    p.checkUntil = t + VIS.checkT * (0.6 + sense / 100);
    if (this.log) this.emit({ t, k: 'face', p: p.i, ang: p.checkDir, why: 'check', u: Math.round(p.checkUntil * 1000) / 1000 });
  }

  // ------------------------------------------------------------------ perception: sound
  posOf(p: P): [number, number] {
    if (!p.moving) { const nd = this.m.nodes[p.node]; return [nd.x, nd.y]; }
    const f = this.m.nodes[p.from], to = this.m.nodes[p.to];
    const k = clamp((this.t - p.t0) / Math.max(0.01, p.t1 - p.t0), 0, 1);
    return [f.x + (to.x - f.x) * k, f.y + (to.y - f.y) * k];
  }
  noise(p: P, s: SoundKind, x: number, y: number, t: number, fake = false, onMove = false) {
    if (!SND.on) return;
    const r = SND[s];
    const id = this.soundSeq++;
    this.sounds.push({ id, p: p.i, x, y, r, s, t, fake });
    // footsteps ride on their move event (loud: 1); everything else is logged as a sound
    if (this.log && !onMove) this.emit({ t, k: 'sound', id, p: p.i, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, r, s });
  }
  /** Who heard what this tick, and what they did about it. Through walls: only the radius counts. */
  processSounds() {
    if (!this.sounds.length) return;
    const batch = this.sounds; this.sounds = [];
    for (const snd of batch) {
      const src = this.ps[snd.p];
      for (const L of this.ps) {
        if (!L.alive || L.side === src.side) continue;
        const [lx, ly] = this.posOf(L);
        if (Math.hypot(lx - snd.x, ly - snd.y) > snd.r) continue;
        const sense = this.stat(L, 'sense');
        // an area and a direction, not a position: better game sense reads more from the same sound
        const err = SND.err * (100 - sense) / 100;
        const ex = snd.x + this.rng.normal() * err, ey = snd.y + this.rng.normal() * err;
        const near = this.nearSiteXY(ex, ey);
        if (L.side === 'def' && src.side === 'atk' && near && (snd.s === 'run' || snd.s === 'dash' || snd.s === 'util')) {
          // the call to the team: how much it moves the defence depends on comms; fakes heard before count for less
          const mem = this.inp.def.memory;
          const bitten = mem.fakesBitten ?? 0;
          const fakeDisc = snd.s === 'util' ? Math.pow(this.ds === 'reads' ? SND.fakeMemReads : SND.fakeMem, bitten) : 1;
          const w = (snd.s === 'util' ? SND.threatUtil : SND.threatRun) * (0.5 + this.stat(L, 'comms') / 200) * fakeDisc;
          // the call takes time to land: a fast hit arrives before the defence can use what it heard
          if (this.plantedAt < 0) { const add = w / Math.max(1, this.aliveOf('def')); const site = near; if (SND.callLag > 0) this.schedule(this.t + SND.callLag * (1.4 - this.stat(L, 'comms') / 100), () => { if (this.plantedAt < 0) this.defThreat[site] += add; }); else this.defThreat[site] += add; }
          this.heardGroup[near].set(src.i, snd.t);
          if ((L as P & { stall?: 'A' | 'B' }).stall === near) L.heardPush = snd.t;
          // the rush call: several attackers heard running at one site at once, early: "they're coming"
          if (RUSH.on && snd.s !== 'util' && this.plantedAt < 0 && this.t <= RUSH.by && !this.rushCalled[near]) {
            this.heardRun[near].set(src.i, snd.t);
            const n = [...this.heardRun[near].values()].filter((t) => this.t - t <= RUSH.win).length;
            if (n >= RUSH.n) {
              this.rushCalled[near] = true;
              this.defThreat[near] += RUSH.call * (0.5 + this.stat(L, 'comms') / 200);
              if (this.log) this.emit({ t: this.t, k: 'call', side: 'def', c: 'rush', site: near });
            }
          }
        }
        // turning to it: a still player not already in a fight. A holder does not leave the angle for the noise:
        // they pre-aim the entry it will come through (good game sense picks the right one); others face the sound
        if (SND.turns && snd.s !== 'plant' && !L.moving && L.target < 0 && L.planting < 0 && L.defusing < 0) {
          const [px, py] = this.posOf(L);
          let dir = Math.atan2(ey - py, ex - px);
          if (L.watch >= 0) {
            const site = this.siteOfNode(L.node) ?? this.nearSite(L.node);
            const doors = site ? [...this.tac.doors[site], ...this.tac.ctDoors[site]].filter((d) => d !== L.node && this.m.sight[L.node * this.n + d]) : [];
            if (!doors.length) continue;
            const byDist = doors.map((d) => ({ d, k: Math.hypot(this.m.nodes[d].x - ex, this.m.nodes[d].y - ey) })).sort((x, y) => x.k - y.k);
            const door = this.rng.chance(0.4 + sense / 170) ? byDist[0].d : this.rng.pick(doors);
            dir = this.dirTo(L.node, door);
          }
          // a sharp holder keeps the angle unless the sound says the entry has changed; others turn more readily
          const turnP = L.watch >= 0 ? clamp(0.7 - sense / 140, 0.1, 0.6) : SND.turnBase + sense / 150;
          if (angDiff(L.face, dir) > VIS.clear && this.rng.chance(turnP)) {
            this.setFace(L, dir, 'sound');
            if (this.log) this.emit({ t: this.t, k: 'heard', p: L.i, id: snd.id, x: Math.round(ex * 10) / 10, y: Math.round(ey * 10) / 10, sx: Math.round(snd.x * 100) / 100, sy: Math.round(snd.y * 100) / 100, r: snd.r });
            this.perc.soundTurns[L.side === 'atk' ? 0 : 1]++;
            if (L.watch >= 0) L.revertAt = this.t + SND.revert;
          }
        }
      }
    }
  }
  /** Holders with more than one entry in sight glance at the other one now and then, keeping their angle: game
   *  sense decides how often (the holder's version of checking corners). */
  holderGlances() {
    if (!VIS.on || !VIS.glances || Math.round(this.t * 5) % 10 !== 0) return;   // every two seconds
    for (const p of this.ps) {
      if (!p.alive || p.moving || p.target >= 0 || p.watch < 0 || p.checkUntil >= this.t || p.planting >= 0 || p.defusing >= 0) continue;
      if (!this.rng.chance(clamp((this.stat(p, 'sense') - 20) / 110, 0, 0.7))) continue;
      const site = this.siteOfNode(p.node) ?? this.nearSite(p.node);
      if (!site) continue;
      const doors = [...this.tac.doors[site], ...this.tac.ctDoors[site]].filter((d) => d !== p.watch && d !== p.node && this.m.sight[p.node * this.n + d] && angDiff(p.face, this.dirTo(p.node, d)) > VIS.clear);
      if (!doors.length) continue;
      p.checkDir = Math.round(this.dirTo(p.node, this.rng.pick(doors)) * 100) / 100;
      p.checkUntil = this.t + 1.2;
      if (this.log) this.emit({ t: this.t, k: 'face', p: p.i, ang: Math.round(p.checkDir * 100) / 100, why: 'check', u: Math.round(p.checkUntil * 1000) / 1000 });
    }
  }
  /** A holder who turned to a sound and found nothing goes back to their angle. */
  revertFaces() {
    for (const p of this.ps) {
      if (p.revertAt < 0 || this.t < p.revertAt) continue;
      p.revertAt = -1;
      if (p.alive && !p.moving && p.target < 0 && p.watch >= 0) this.setFace(p, this.dirTo(p.node, p.watch), 'back');
    }
  }
  nearSiteXY(x: number, y: number): 'A' | 'B' | null { return this.nearSite(this.nearestNode(x, y)); }

  anyVisibleEnemy(p: P): boolean {
    for (const q of this.ps) {
      if (!q.alive || q.side === p.side || q.moving) continue;
      if (this.sightClear(p.node, q.node)) return true;
    }
    return false;
  }

  onArrive(p: P, t: number) {
    // traps
    if (p.side === 'atk' && this.traps.length) {
      const nd = this.m.nodes[p.node];
      for (const tr of this.traps) {
        const tn = this.m.nodes[tr.node];
        if (Math.hypot(tn.x - nd.x, tn.y - nd.y) < 2.2 && t >= tr.armedAt) {
          // good game sense spots and breaks it
          if (this.rng.chance(this.stat(p, 'sense') / 260)) {
            this.emit({ t, k: 'utilEnd', id: tr.id });
            p.waitUntil = Math.max(p.waitUntil, t + 1.0);
          } else {
            p.stunUntil = t + 2.0; p.revealedUntil = t + 2.5;
            this.emit({ t, k: 'trap', p: p.i, trapId: tr.id });
            this.emit({ t, k: 'utilEnd', id: tr.id });
            const owner = this.ps[tr.owner]; owner.utilUseful++;
            const s = this.siteOfNode(p.node) ?? this.nearSite(p.node);
            if (s) this.defThreat[s] += 3;
          }
          this.traps = this.traps.filter((x) => x !== tr);
          break;
        }
      }
    }
    // spike pickup
    if (p.side === 'atk' && this.spikeNode >= 0 && p.node === this.spikeNode && this.plantedAt < 0) {
      for (const q of this.ps) q.spikeCarrier = false;
      p.spikeCarrier = true; this.spikeNode = -1;
      this.emit({ t, k: 'pickup', p: p.i });
      this.afterPickup(p);
    }
    // about to step through a site door: wait a beat and call for a flash
    if (p.side === 'atk' && p.task === 'exec' && p.path.length && !(p as P & { flashed?: boolean }).flashed && this.m.nodes[p.path[0]].door && this.siteOfNode(p.path[0]) && this.t - this.lastEntryFlash > 1.2) {
      (p as P & { flashed?: boolean }).flashed = true;
      this.lastEntryFlash = this.t;
      this.entryFlash(p);
    }
    // info for defenders
    if (p.side === 'atk') {
      const s = this.siteOfNode(p.node);
      if (s) this.sawSite[s]++;
    }
    if (!p.path.length) this.onPathDone(p, t);
  }

  siteOfNode(node: number): 'A' | 'B' | null {
    if (this.tac.inSite.A[node]) return 'A';
    if (this.tac.inSite.B[node]) return 'B';
    return null;
  }
  nearSite(node: number): 'A' | 'B' | null {
    const dA = this.tac.distToSite.A[node], dB = this.tac.distToSite.B[node];
    if (Math.min(dA, dB) > 14) return null;
    return dA < dB ? 'A' : 'B';
  }

  // ------------------------------------------------------------------ combat
  ttk(p: P, q: P): number {
    const aim = this.stat(p, 'aim'), sense = this.stat(p, 'sense'), cons = this.stat(p, 'cons');
    const a = this.m.nodes[p.node], b = this.m.nodes[q.node];
    const dir = Math.atan2(b.y - a.y, b.x - a.x);
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    // reaction is its own stat now (who starts shooting first); aim decides how fast and how well the shots land
    let reaction = (p.inp.react !== undefined && !T.aimReact ? p.inp.react : T.reactFloor + T.reactSpan * Math.exp(-aim / T.reactScale)) - (sense - 50) * T.senseReact;
    let turn = (angDiff(p.face, dir) / Math.PI) * Math.max(0.08, T.turnBase - sense * T.turnSense);
    // last alive or outnumbered: the clutch stat takes over
    const mine = this.aliveOf(p.side), theirs = this.aliveOf(p.side === 'atk' ? 'def' : 'atk');
    if (mine === 1 || mine < theirs) reaction -= (this.stat(p, 'clutch') - 50) * T.clutchReact;
    // common spots are pre-aimed by anyone clearing; an off-angle surprises; caught moving in the open is punished
    if (VIS.on) {
      const clearing = p.task === 'exec' || p.task === 'lurk' || p.task === 'hunt' || p.task === 'retake' || p.task === 'rotate' || p.task === 'fetch';
      // a rehearsed Structure clear checks every spot on its script, off-angles included: playbook, not game sense
      // Tempo hits the same few entries over and over: its rush and execute through them are drilled too
      const styleDrill = p.side === 'atk' ? (this.as === 'structure' ? this.qa * ST.sDrill : this.as === 'tempo' && p.task === 'exec' ? this.qa * ST.tDrill : 0) : 0;
      // a play the team knows well is drilled too: its route's angles are checked by habit
      // (an execute or a split; a rush lives on speed, not on checking angles)
      // a drilled play: its attackers know where to look on the way in (round 5: every attack play, not only executes)
      const drill = Math.max(styleDrill, p.side === 'atk' && this.atkPlay && (PLAYK.drillAll || this.atkPlay.kind === 'exec' || this.atkPlay.kind === 'split') && (p.task === 'exec' || p.task === 'stage') ? this.famA * PLAYK.drill : 0);
      if (clearing && this.spots.common[q.node]) { const f = Math.max(sense / 100, drill); turn *= 1 - VIS.preaim * f; reaction -= VIS.preaimReact * f; }
      if (this.spots.off[q.node]) { turn += VIS.offTurn * (1 - (clearing ? drill * ST.sDrillOff : 0)); reaction += VIS.offReact * (1 - (clearing ? drill * ST.sDrillOff : 0)); }
      if (this.spots.open[q.node] && (q.task === 'rotate' || q.task === 'fallback' || q.task === 'hunt' || q.task === 'fetch')) reaction -= VIS.openReact;
    } else if (p.side === 'atk' && (p.task === 'exec' || p.task === 'lurk')) turn *= 1 - sense / 150;
    // peeker's advantage: whoever just stepped into the angle sees first
    if (this.t - p.t1 < 0.35 && p.t1 > 0) reaction -= T.peekAdv;
    // risk: an aggressive player takes the initiative, and is easier to find; a safe one waits on angles
    if (p.inp.plan?.risk === 'aggressive') reaction -= 0.03;
    if (q.inp.plan?.risk === 'aggressive') reaction -= 0.025;
    if (p.inp.plan?.risk === 'safe' && !p.moving) reaction -= T.safeBonus;
    if (this.t < q.revealedUntil) { turn *= 0.2; reaction -= T.revealReact; }
    // reads: an enemy standing where this team has met them before is pre-aimed
    const myStyle = p.side === 'atk' ? this.as : this.ds;
    // (a scripted execute walks the same path each round, so its entry spots get read too)
    // preparation: a spot the reviewed tape shows them holding is pre-aimed from the first second, by any style
    const tape = q.task === 'hold' ? p.team.memory.prepSpots?.[q.node] ?? 0 : 0;
    if (tape > 0 && PREP.on) {
      const f = Math.min(1, tape) * (p.team.memory.prep ?? 0);
      turn *= 1 - ST.rKnowTurn * f; reaction -= T.revealReact * PREP.spot * f;
    } else if (myStyle === 'reads' && (q.task === 'hold' || q.task === 'stage' || q.task === 'postplant' || (ST.rKnowExec && q.task === 'exec' && this.as === 'structure'))) {
      const k = p.team.memory.spots?.[q.node] ?? 0;
      // reading takes time: early fights (a fast hit) come before the read is made
      const ready = clamp((this.t - ST.rKnowT[0]) / (ST.rKnowT[1] - ST.rKnowT[0]), 0, 1);
      if (k >= ST.rKnowMin && ready > 0) { const f = Math.min(1, (k - ST.rKnowMin + 1) / 3) * (p.side === 'atk' ? this.qa : this.qd) * ready; turn *= 1 - ST.rKnowTurn * f; reaction -= T.revealReact * ST.rKnow * f; this.sc.knownSpot++; }
    }
    // a rush that was called: the holders of that site pre-aim the main it comes through
    if (RUSH.on && p.side === 'def' && q.side === 'atk' && q.task === 'exec' && !p.moving) {
      const ps = this.siteOfNode(p.node) ?? this.nearSite(p.node);
      if (ps && this.rushCalled[ps]) { turn *= 1 - 0.5 * RUSH.aim; reaction -= T.revealReact * RUSH.aim; }
    }
    // a play seen before this map: its entry is pre-aimed (defenders only, against the attackers running it)
    if (REP.on && this.repRead > 0 && p.side === 'def' && q.side === 'atk' && (q.task === 'exec' || q.task === 'stage')) {
      turn *= 1 - REP.turn * this.repRead; reaction -= T.revealReact * REP.react * this.repRead;
    }
    // holding an angle you were already watching
    if (p.watch >= 0 && !p.moving && (p.task === 'hold' || p.task === 'peek') && angDiff(p.face, dir) < 0.5) reaction -= T.holdBonus;
    // moving into a fight: counter-strafe cost
    if (p.task === "retake") reaction += 0.03;
    // entering behind a synced execute: the holder is smoked, flashed or pushed off the angle
    if (((p as P & { coverUntil?: number }).coverUntil ?? 0) > this.t) reaction -= UT.cover;
    // an execute out of sync: entrants come through one at a time into set angles
    if (((p as P & { exposedUntil?: number }).exposedUntil ?? 0) > this.t) reaction += UT.noSync;
    const shoot = [0.58, 0.47, 0.36, 0.25][p.inp.loadout];
    let rangePen = 1;
    if (p.inp.loadout <= 1 && dist > 16) rangePen = 1.25;
    if (p.inp.loadout === 2 && dist > 24) rangePen = 1.15;
    const armorF = q.inp.armor >= 50 ? 1.08 : q.inp.armor >= 25 ? 1.0 : 0.85;
    const acc = 1 + T.accSpan * Math.exp(-aim / T.accScale);
    // everyone has the same spread of good and bad shots; inconsistency only ever adds time (lapses)
    const sd = 0.22;
    const noise = Math.exp(this.rng.normal() * sd - (sd * sd) / 2);
    const lapse = Math.abs(this.rng.normal()) * (100 - cons) * T.lapse;
    let tt = reaction + turn + lapse + shoot * acc * rangePen * armorF * noise;
    if (q.hp < 50) tt *= 0.62;
    if (this.t < p.stunUntil) tt += 0.4;
    if (this.t - p.lastKillT < 0.6) tt += 0.12;
    return Math.max(0.12, tt);
  }

  validTarget(p: P, q: P): boolean {
    return p.alive && q.alive && !p.moving && !q.moving && this.t >= p.blindUntil && this.sightClear(p.node, q.node);
  }

  dirty = true;
  acquire() {
    if (!this.dirty) {
      // blindness wearing off or a stun ending can change who can shoot
      let wake = false;
      for (const p of this.ps) if (p.alive && p.blindUntil > this.t - DT && p.blindUntil <= this.t) { wake = true; break; }
      if (!wake) return;
    }
    this.dirty = false;
    for (const p of this.ps) {
      if (!p.alive || p.moving) continue;
      if (p.target >= 0) {
        const q = this.ps[p.target];
        if (!this.validTarget(p, q)) { p.target = -1; p.fireAt = Infinity; }
        else continue;
      }
      if (this.t < p.blindUntil) continue;
      let best = -1, bd = Infinity;
      const a = this.m.nodes[p.node];
      for (const q of this.ps) {
        if (!q.alive || q.side === p.side || q.moving) continue;
        if (!this.sightClear(p.node, q.node)) continue;
        if (!this.packSees(p, q)) continue;     // outside the cone (and the pack's): not seen until p turns
        const b = this.m.nodes[q.node];
        let d = Math.hypot(a.x - b.x, a.y - b.y);
        if (q.planting >= 0 || q.defusing >= 0) d *= 0.6;
        if (d < bd) { bd = d; best = q.i; }
      }
      if (best >= 0) {
        const q = this.ps[best];
        // seen by a pack-mate, not by p: the call takes a moment, then p turns (the turn is paid in ttk)
        const byPack = !this.inView(p, q);
        if (this.firstContactT < 0) this.firstContactT = this.t;
        p.target = best;
        // noticing: in the clear cone at once, in the peripheral band a little later (sooner with game sense)
        const va = this.viewAng(p, q);
        const notice = byPack ? VIS.packCall : VIS.on && va > VIS.clear ? VIS.periDelay + (100 - this.stat(p, 'sense')) * VIS.periSense : 0;
        // one burst can take two: a target standing right next to the last kill
        const dbl = VIS.on > 0 && this.t - p.lastKillT < 0.8 && p.lastVictimNode >= 0 && this.dist(p.lastVictimNode, q.node) < 3;
        p.fireAt = this.t + notice + this.ttk(p, q) * (dbl ? VIS.double : 1);
        if (dbl) (q as P & { dbl?: boolean }).dbl = true;
        const b = this.m.nodes[q.node];
        if (byPack) this.setFace(p, Math.atan2(b.y - a.y, b.x - a.x), 'call');
        p.face = Math.atan2(b.y - a.y, b.x - a.x);
        this.emit({ t: this.t, k: 'aim', p: p.i, target: best });
        // the call: teammates near enough to help turn toward it (how many, and how fast, depends on comms)
        if (VIS.on && VIS.calls) this.callOut(p, q);
        // was q looking the other way when this fight started? (counted if p kills q)
        (q as P & { blindTo?: Map<number, boolean> }).blindTo ??= new Map();
        (q as P & { blindTo?: Map<number, boolean> }).blindTo!.set(p.i, !this.inView(q, p));
        // caught looking the other way: q turns toward the shooter, late
        if (VIS.on && VIS.turnShotOn && q.target < 0 && !this.inView(q, p)) {
          const qq = q, pp = p;
          this.schedule(this.t + VIS.turnShot + (100 - this.stat(q, 'sense')) * VIS.turnShotSense, () => {
            if (qq.alive && pp.alive && qq.target < 0 && !qq.moving && !this.inView(qq, pp)) this.setFace(qq, this.dirTo(qq.node, pp.node), 'shot');
          });
        }
        // spotting: a good communicator calls the position, teammates pre-aim it
        q.revealedUntil = Math.max(q.revealedUntil, this.t + T.spotReveal * Math.max(0, this.stat(p, 'comms') - 30) / 40 * (p.inp.plan?.priority === 'team' ? 1.6 : 1));
        p.path = p.path.length ? p.path : [];
        this.onContact(p, q);
        const mem = p.team.memory; (mem.spots ??= {})[q.node] = (mem.spots[q.node] ?? 0) + 1;
      }
    }
  }

  fire() {
    let any = false;
    for (const p of this.ps) if (p.alive && p.target >= 0 && p.fireAt <= this.t) { any = true; break; }
    if (!any) return;
    const shooters = this.ps.filter((p) => p.alive && p.target >= 0 && p.fireAt <= this.t).sort((a, b) => a.fireAt - b.fireAt);
    for (const p of shooters) {
      if (!p.alive || p.target < 0) continue;
      const q = this.ps[p.target];
      if (!q.alive) { p.target = -1; continue; }
      // utility thrown since the last check (a smoke or wall landing) can still break the line
      if (q.moving || !this.sightClear(p.node, q.node) || p.blindUntil > p.fireAt) { p.target = -1; p.fireAt = Infinity; this.dirty = true; continue; }
      // close duel: the shooter takes damage
      if (q.target === p.i && q.fireAt - p.fireAt < 0.3) {
        p.hp -= this.rng.int(20, 85);
        p.dmgFrom.set(q.i, this.t);
        if (p.hp < 1) p.hp = 1;
      } else if (this.rng.chance(0.12)) {
        p.hp -= this.rng.int(10, 40); if (p.hp < 1) p.hp = 1;
        p.dmgFrom.set(q.i, this.t);
      }
      this.killPlayer(p, q, p.fireAt, false);
      p.firstDuelDone = true; q.firstDuelDone = true;
    }
  }

  killPlayer(killer: P, victim: P, t: number, byUtil: boolean) {
    victim.alive = false; victim.moving = false; victim.target = -1; victim.path = [];
    this.aliveN[victim.side]--;
    this.dirty = true;
    const prevKill = [...this.kills].reverse().find((k) => k.victim !== victim.i && this.ps[k.killer].side === victim.side);
    const trade = !!prevKill && t - prevKill.t < 3.0 && this.ps[prevKill.victim].side === killer.side && prevKill.killer === victim.i;
    const assist: number[] = [];
    for (const [who, when] of victim.dmgFrom) if (who !== killer.i && t - when < 6 && this.ps[who].side === killer.side) assist.push(who);
    if (victim.flashedBy >= 0 && t < victim.flashedUntil + 1.5 && victim.flashedBy !== killer.i && this.ps[victim.flashedBy].side === killer.side) assist.push(victim.flashedBy);
    const first = this.kills.length === 0;
    // positioning: where the kill came from
    if (!byUtil && VIS.on) {
      const vi = victim.side === 'atk' ? 0 : 1, ki = killer.side === 'atk' ? 0 : 1;
      const out = (victim as P & { blindTo?: Map<number, boolean> }).blindTo?.get(killer.i) ?? !this.inView(victim, killer);
      if (out) { this.perc.outCone[vi]++; const g = (globalThis as { __oc?: Record<string, number> }).__oc; if (g) { const key = `${killer.side}:${killer.task}>${victim.task}${victim.moving ? ':mv' : ''}`; g[key] = (g[key] ?? 0) + 1; } }
      if (this.spots.off[killer.node]) this.perc.offAngle[ki]++;
      if (out && this.ps.every((o) => !o.alive || o.side !== victim.side || o === victim || !this.inView(o, killer))) this.perc.flank[ki]++;
      if (out && killer.side === 'def' && this.ps.some((o) => o !== killer && o.alive && o.side === 'def' && !o.moving && this.inView(victim, o))) this.perc.crossfire[ki]++;
      if (this.spots.open[victim.node] && (victim.task === 'rotate' || victim.task === 'fallback' || victim.task === 'hunt' || victim.task === 'fetch')) this.perc.caughtOpen[vi]++;
      if ((victim as P & { dbl?: boolean }).dbl) this.perc.doubles[ki]++;
    }
    this.kills.push({ t, killer: killer.i, victim: victim.i, trade, first, assist, util: byUtil || undefined });
    if (this.plantedAt < 0) {
      if (killer.side === 'def' && killer.task === 'peek') this.sc.peekKills++;
      if (victim.side === 'def' && victim.task === 'peek') this.sc.peekDeaths++;
      if (killer.side === 'atk' && killer.group === 2) this.sc.lurkKills++;
    }
    this.emit({ t, k: 'kill', p: killer.i, v: victim.i, trade, first, hs: this.rng.chance(0.25 + killer.inp.eff.aim / 400), util: byUtil ? 'molly' : undefined });
    killer.lastKillT = t; killer.lastVictimNode = victim.node;
    if (!byUtil) { const kn = this.m.nodes[killer.node]; this.noise(killer, 'shot', kn.x, kn.y, t); }
    // the dead player's last call tells nearby teammates where the shot came from
    const call = T.calloutReveal * Math.max(0, this.stat(victim, 'comms') - 30) / 40;
    for (const o of this.ps) if (o.alive && o.side === victim.side && this.dist(o.moving ? o.to : o.node, victim.node) < 14) { killer.revealedUntil = Math.max(killer.revealedUntil, t + call); break; }
    killer.target = -1; killer.fireAt = Infinity;
    for (const o of this.ps) if (o.target === victim.i) { o.target = -1; o.fireAt = Infinity; }
    if (victim.planting >= 0) { victim.planting = -1; this.emit({ t, k: 'plantStop', p: victim.i }); }
    if (victim.defusing >= 0) { victim.defusing = -1; this.emit({ t, k: 'defuseStop', p: victim.i }); }
    if (victim.fetching && this.spikeNode >= 0) { victim.fetching = false; this.assignFetch(); }
    if (victim.spikeCarrier && this.plantedAt < 0) {
      victim.spikeCarrier = false; this.spikeNode = victim.node;
      this.emit({ t, k: 'drop', node: victim.node });
      this.assignFetch();
    }
    this.afterKill(killer, victim, t);
  }

  // ------------------------------------------------------------------ utility
  throwUtil(p: P, u: UtilKind, tx: number, ty: number, opts: { dur?: number; r?: number; dir?: number } = {}): ActiveUtil | null {
    const kind: AbilityKind = u;
    if (!p.alive || !(p.util[kind]! > 0)) return null;
    p.util[kind]! -= 1;
    p.utilThrown++;
    if (this.firstContactT < 0) this.sc.utilPre[p.side === 'atk' ? 0 : 1]++;
    const util = this.stat(p, 'util');
    const err = this.throwError(util) * (u === 'trap' ? 0.15 : u === 'wall' ? 0.5 : 1);
    const [x, y] = u === 'trap' ? [tx, ty] : this.landPoint(tx, ty, err);
    // utility is heard where it lands (a trap is set quietly)
    if (u !== 'trap') this.noise(p, 'util', x, y, this.t, (this as { faking?: boolean }).faking === true);
    const pot = p.inp.potency;
    const base: Record<UtilKind, [number, number]> = { smoke: [3.0, 14], flash: [9, 0.4], molly: [2.6, 6], wall: [3.4, 12], trap: [1.2, 60], recon: [11, 2.5] };
    // execution quality: a bad smoke is thin and early, a bad molly is short, a bad wall is half a wall
    const q = 1 / (1 + Math.exp(-(util - T.utilMid) / T.utilWidth));
    const r = (opts.r ?? base[u][0]) * (u === 'smoke' ? 0.45 + 0.55 * q : u === 'molly' ? 0.6 + 0.4 * q : u === 'recon' ? 0.5 + 0.5 * q : 1);
    const dur = (opts.dur ?? base[u][1]) * (u === 'flash' || u === 'recon' ? 1 : pot) * (u === 'smoke' || u === 'molly' || u === 'wall' ? 0.4 + 0.6 * q : 1);
    const id = this.utilSeq++;
    let x2 = x, y2 = y;
    let wx = x, wy = y;
    if (u === 'wall') {
      const d = opts.dir ?? 0; const half = 3.5 * pot * (0.5 + 0.5 * q);
      wx = x - Math.cos(d + Math.PI / 2) * half; wy = y - Math.sin(d + Math.PI / 2) * half;
      x2 = x + Math.cos(d + Math.PI / 2) * half; y2 = y + Math.sin(d + Math.PI / 2) * half;
    }
    const au: ActiveUtil = { id, u, x: wx, y: wy, x2, y2, r, until: this.t + dur, owner: p.i, side: p.side, used: false };
    this.emit({ t: this.t, k: 'util', p: p.i, u, x: wx, y: wy, x2: u === 'wall' ? x2 : undefined, y2: u === 'wall' ? y2 : undefined, r, dur, id });
    if (u === 'flash') this.popFlash(p, x, y, pot * (T.flashBase + T.flashUtil * q), 6 + 9 * q);
    else if (u === 'recon') this.popRecon(p, x, y, r);
    else if (u === 'trap') this.traps.push({ id, node: this.nearestNode(x, y), owner: p.i, armedAt: this.t + 1 });
    else this.utils.push(au);
    if (u === 'smoke' || u === 'molly') this.displace(au);
    this.dirty = true;
    return au;
  }

  /** Utility that lands on a holder pushes them off the angle: they back off a node and lose their pre-aim. */
  displace(u: ActiveUtil) {
    for (const q of this.ps) {
      if (!q.alive || q.side === u.side || q.moving || q.target >= 0) continue;
      const nd = this.m.nodes[q.node];
      if (Math.hypot(nd.x - u.x, nd.y - u.y) > u.r + 1.2) continue;
      const away = this.m.walk[q.node].filter((j) => { const b = this.m.nodes[j]; return Math.hypot(b.x - u.x, b.y - u.y) > Math.hypot(nd.x - u.x, nd.y - u.y); });
      if (!away.length) continue;
      const back = away.sort((a, b) => this.tac.distD[a] - this.tac.distD[b])[0];
      q.path = [back]; q.task = 'fallback'; q.watch = -1; q.waitUntil = this.t;
      this.markUseful(u);
    }
  }

  nearestNode(x: number, y: number): number {
    let best = 0, bd = Infinity;
    for (const nd of this.m.nodes) { const d = Math.hypot(nd.x - x, nd.y - y); if (d < bd) { bd = d; best = nd.i; } }
    return best;
  }

  popFlash(p: P, x: number, y: number, pot: number, radius = T.flashRadius) {
    const fn = this.nearestNode(x, y);
    let hit = false;
    for (const q of this.ps) {
      if (!q.alive || q.moving) continue;
      const nd = this.m.nodes[q.node];
      const d = Math.hypot(nd.x - x, nd.y - y);
      if (d > radius || !this.sightClear(q.node, fn)) continue;
      const dir = Math.atan2(y - nd.y, x - nd.x);
      const facing = angDiff(q.face, dir) < 1.3;
      if (!facing && q.side !== p.side) continue;
      if (q.side === p.side) {
        // a bad flash catches your own entry
        const bad = (100 - this.stat(p, 'util')) / 230 * (p.inp.behaviour === 'flashy' ? 2 : 1);
        if (!this.rng.chance(bad) || !facing) continue;
      } else {
        // good game sense turns away in time
        if (this.rng.chance(this.stat(q, 'sense') / 340)) continue;
      }
      const dur = (1.4 + this.rng.range(0, 0.5)) * pot * (1 - d / (radius * 2.2));
      q.blindUntil = Math.max(q.blindUntil, this.t + dur);
      if (q.side !== p.side) { q.watch = -1; this.setFace(q, q.face + Math.PI * (0.5 + this.rng.next() * 0.5)); }   // a flashed player turns away
      this.dirty = true;
      q.flashedBy = p.i; q.flashedUntil = this.t + dur;
      if (q.target >= 0) { q.fireAt += dur; }
      this.emit({ t: this.t, k: 'blind', p: q.i, until: this.t + dur, by: p.i });
      if (q.side !== p.side) hit = true;
    }
    if (hit) p.utilUseful++;
  }

  popRecon(p: P, x: number, y: number, r: number) {
    const fn = this.nearestNode(x, y);
    let hit = 0;
    for (const q of this.ps) {
      if (!q.alive || q.side === p.side || q.moving) continue;
      const nd = this.m.nodes[q.node];
      if (Math.hypot(nd.x - x, nd.y - y) > r || !this.m.sight[q.node * this.n + fn]) continue;
      q.revealedUntil = this.t + 3;
      hit++;
      if (p.side === 'def') { const s = this.siteOfNode(q.node) ?? this.nearSite(q.node); if (s) this.defThreat[s] += 1.5; }
    }
    if (hit) p.utilUseful++;
  }

  tickUtils() {
    if (!this.utils.length) return;
    const keep: ActiveUtil[] = [];
    for (const u of this.utils) {
      if (this.t >= u.until) { this.emit({ t: this.t, k: 'utilEnd', id: u.id }); this.dirty = true; continue; }
      keep.push(u);
      if (u.u === 'molly') {
        for (const q of this.ps) {
          if (!q.alive || q.side === u.side) continue;
          // running through fire hurts too (position along the edge being walked)
          let px: number, py: number;
          if (q.moving) {
            const f = this.m.nodes[q.from], to = this.m.nodes[q.to];
            const k = clamp((this.t - q.t0) / Math.max(0.01, q.t1 - q.t0), 0, 1);
            px = f.x + (to.x - f.x) * k; py = f.y + (to.y - f.y) * k;
          } else { const nd = this.m.nodes[q.node]; px = nd.x; py = nd.y; }
          if (Math.hypot(px - u.x, py - u.y) < u.r) {
            if (q.moving) { q.hp -= 32 * DT; this.markUseful(u); q.dmgFrom.set(u.owner, this.t); if (u.stall && u.hitBy && !u.hitBy.has(q.i)) { u.hitBy.add(q.i); this.sc.stallHits++; } if (q.hp <= 0) this.killPlayer(this.ps[u.owner], q, this.t, true); continue; }
            q.hp -= 32 * DT;
            this.markUseful(u);
            q.dmgFrom.set(u.owner, this.t);
            if (q.planting >= 0) { q.planting = -1; this.emit({ t: this.t, k: 'plantStop', p: q.i }); }
            if (q.defusing >= 0) { q.defusing = -1; this.emit({ t: this.t, k: 'defuseStop', p: q.i }); }
            if (q.hp <= 0) { this.killPlayer(this.ps[u.owner], q, this.t, true); continue; }
            // step out of the fire
            if (q.target < 0) {
              const out = this.m.walk[q.node].find((j) => !this.inMolly(j, q.side));
              if (out !== undefined) { const rest = q.path; q.path = [out, ...(rest[0] === out ? rest.slice(1) : [q.node, ...rest])]; q.waitUntil = 0; }
            }
          }
        }
      }
    }
    this.utils = keep;
  }

  // ------------------------------------------------------------------ plan: attackers
  chooseOpening(): void {
    const atk = this.inp.atk;
    const mem = atk.memory;
    const igl = atk.igl;
    const avgLoad = atk.players.reduce((s, p) => s + p.loadout, 0) / 5;
    const opts: { id: string; w: number }[] = [];
    const st = this.as, q = this.qa;
    // style: how much the caller trusts the team's habit vs what it has seen of the defence
    const habitK = st === 'structure' ? 1 + ST.sHabit * q : st === 'tempo' ? 1 - ST.tHabit * q : st === 'reads' ? 1 - 0.6 * q : 1;
    const readK = st === 'reads' ? 1 + ST.rRead * q : st === 'structure' ? 1 - 0.6 * q : 1;
    for (const s of ['A', 'B'] as const) {
      const lanes = this.tac.lanes[s];
      // knowledge of defenders: hit the lighter site
      const stackA = mem.oppStack.A, stackB = mem.oppStack.B;
      const light = (s === 'A' ? stackB - stackA : stackA - stackB);
      const habit = (this.inp.leanA ?? 0) * (s === 'A' ? 1 : -1);
      const siteW = Math.exp(clamp(light, -3, 3) * 0.55 * (igl / 70) * readK + habit * 0.7 * habitK);
      for (const ln of lanes) {
        const base = ln.score;
        opts.push({ id: `rush:${s}:${ln.id}`, w: base * siteW * (1.5 - igl / 130) * (avgLoad < 2 ? 1.7 : 1) * (1 + atk.pace * 0.6) });
        opts.push({ id: `exec:${s}:${ln.id}`, w: base * siteW * 1.6 });
      }
      if (lanes.length >= 2) opts.push({ id: `split:${s}:${lanes[0].id}+${lanes[1].id}`, w: siteW * (igl / 60) * 1.1 });
      const other = s === 'A' ? 'B' : 'A';
      opts.push({ id: `fake:${other}>${s}`, w: siteW * Math.pow(igl / 70, 2) * 0.8 * (avgLoad >= 2 ? 1 : 0.3) });
      opts.push({ id: `default:${s}`, w: siteW * (igl / 65) * 1.1 * (1 - atk.pace * 0.5) });
    }
    // style: the opening mix each style leans on
    if (st) {
      const mult: Record<string, number> = st === 'tempo'
        ? { rush: 1 + ST.tRush * q, exec: 1 + 0.6 * q, split: 1 - 0.6 * q, fake: 1 - 0.85 * q, default: 1 - 0.9 * q }
        : st === 'structure'
          ? { rush: 1 - 0.85 * q, exec: 1 + ST.sExec * q, split: 1 + q, fake: 1 - 0.5 * q, default: 1 - 0.8 * q }
          : { rush: 1 - 0.9 * q, exec: 1 - 0.5 * q, split: 1 - 0.2 * q, fake: 1 + ST.rFake * q, default: 1 + ST.rDefault * q };
      for (const o of opts) o.w *= mult[o.id.split(':')[0]] ?? 1;
    }
    // learned scores: repeat what works, drop what doesn't
    for (const o of opts) {
      const sc = mem.stratScore[o.id] ?? 0;
      o.w *= Math.exp(clamp(sc, -2.5, 2.5) * 0.45 * (0.4 + igl / 120));
      // good callers vary; a structured team runs its rehearsed execute again
      if (mem.lastStrat === o.id) o.w *= st === 'structure' ? 1 + ST.sRepeat * q : 0.55 + (100 - igl) / 200;
    }
    // a play from the team's book fixes the opening; without one the caller improvises as before
    const ap = this.inp.atk.play ? playById(this.inp.atk.play.id) : undefined;
    if (ap?.atk) {
      this.atkPlay = ap; this.famA = this.inp.atk.play!.fam;
      const k = this.inp.def.memory.seenPlays?.[ap.id] ?? 0;
      // a better caller reads a repeat sooner and acts on it harder: the edge grows with the caller, so with the tier
      this.repRead = k > 0 ? (k / (k + REP.half)) * clamp(Math.pow(this.inp.def.igl / 62, 2), 0.3, 1.6) : 0;
    }
    const pick = this.inp.forceStrat ?? ap?.atk?.opening ?? this.rng.weighted(opts.map((o) => o.id), opts.map((o) => o.w));
    this.opening = pick;
    const type = pick.split(':')[0];
    const rest = pick.slice(type.length + 1);
    this.stratType = type;
    if (type === 'fake') {
      const [f, s] = rest.split('>') as ['A' | 'B', 'A' | 'B'];
      this.fakeSite = f; this.site = s;
    } else this.site = rest.split(':')[0] as 'A' | 'B';
    this.altSite = this.site === 'A' ? 'B' : 'A';
    const lanes = this.tac.lanes[this.site];
    if (type === 'split') {
      const ids = (rest.split(':')[1] ?? '').split('+');
      this.lanes = ids.map((id) => lanes.find((l) => l.id === id)!).filter(Boolean);
    } else if (type === 'rush' || type === 'exec') {
      const ln = lanes.find((l) => l.id === rest.split(':')[1]);
      this.lanes = [ln ?? lanes[0]];
    } else {
      this.lanes = [this.rng.weighted(lanes, lanes.map((l) => l.score))];
    }
    if (!this.lanes.length) this.lanes = [lanes[0]];
    const paceShift = -atk.pace * 8;
    this.execT = type === 'rush' ? 0 : type === 'exec' ? this.rng.range(14, 32) + paceShift : type === 'split' ? this.rng.range(18, 34) + paceShift : type === 'fake' ? this.rng.range(24, 38) + paceShift : this.rng.range(32, 50) + paceShift;
    if (st) {
      const win = st === 'tempo' ? (type === 'rush' ? null : ST.tExecT) : st === 'structure' ? (type === 'exec' || type === 'split' ? ST.sExecT : null) : (type === 'default' || type === 'fake' ? ST.rExecT : null);
      if (win) this.execT = this.execT * (1 - q) + (this.rng.range(win[0], win[1]) + paceShift) * q;
    }
    this.execT = Math.max(0, this.execT);
  }

  openingLabel(): string {
    const ln = (l?: Lane) => l?.label ?? '';
    switch (this.stratType) {
      case 'rush': return `${ln(this.lanes[0])} rush`;
      case 'exec': return `${ln(this.lanes[0])} execute`;
      case 'split': return `${this.site} split`;
      case 'fake': return `fake ${this.fakeSite}, go ${this.site}`;
      default: return `default into ${this.site}`;
    }
  }

  planAttack() {
    const atk = this.ps.filter((p) => p.side === 'atk');
    // order by role for entry: duelist first, then initiator, then controller, then sentinel
    const order: Record<Role, number> = { duelist: 0, initiator: 1, controller: 3, sentinel: 2 };
    // your own plan moves you in the order: entry first, then the trade partner; support and anchor go in last
    // risk moves you in the order too: aggressive takes the opening duel, safe goes in behind and trades
    const pw = (p: P) => p.inp.plan ? ({ entry: -3, trade: -1.5, support: 2, anchor: 4, lurker: 0 } as const)[p.inp.plan.job] + (p.inp.plan.risk === 'aggressive' ? -ST.riskOrder : p.inp.plan.risk === 'safe' ? ST.riskOrder : 0) : 0;
    const sorted = [...atk].sort((a, b) => order[a.inp.role] - order[b.inp.role] + pw(a) - pw(b) + (a.inp.behaviour === 'aggressive' ? -0.5 : 0) - (b.inp.behaviour === 'aggressive' ? -0.5 : 0));
    const planLurker = atk.find((p) => p.inp.plan?.job === 'lurker');
    const lurkP = this.as === 'reads' ? 0.35 + ST.rLurk * this.qa : this.as ? 0.35 * (1 - this.qa) : 0.35;
    const lurkerCandidate = planLurker ?? (this.atkPlay?.atk?.lurker ? atk.find((p) => p.inp.behaviour === 'lurker') ?? sorted[3] : undefined) ?? (this.as && this.as !== 'reads' && this.qa > 0.5 ? undefined : atk.find((p) => p.inp.behaviour === 'lurker')) ?? (this.stratType !== 'rush' && this.rng.chance(lurkP) ? sorted[3] : undefined);
    const spaceK = this.as === 'tempo' ? 1 - ST.tSpacing * this.qa : this.as === 'structure' ? 1 - 0.25 * this.qa : 1;
    const comms = atk.reduce((s, p) => s + this.stat(p, 'comms'), 0) / 5;
    let k = 0;
    // playing for the round: you carry the spike (unless you are the entry or the lurker)
    const planCarrier = atk.find((p) => p.inp.plan?.priority === 'round' && p.inp.plan.job !== 'entry' && p !== lurkerCandidate);
    const carrier = planCarrier ?? sorted.find((p) => p.inp.role !== 'duelist' && p !== lurkerCandidate) ?? sorted[sorted.length - 1];
    carrier.spikeCarrier = true;
    this.emit({ t: 0, k: 'pickup', p: carrier.i });
    for (const p of sorted) {
      const spacing = (1.0 + Math.abs(this.rng.normal()) * (100 - comms) / 28) * spaceK * (this.atkPlay ? 1 + (1 - this.famA) : 1);
      // a play the team barely knows: people leave late and string out on the way
      if (this.atkPlay && this.famA < 1) p.waitUntil = Math.max(p.waitUntil, this.t + this.rng.range(0, PLAYK.stageLate * (1 - this.famA)));
      if (p === lurkerCandidate && this.stratType !== 'rush') {
        p.group = 2;
        const other = this.tac.lanes[this.altSite];
        const ln = other.length ? this.rng.pick(other) : this.lanes[0];
        this.setPath(p, ln.stage, 'lurk', { speed: WALK_SPEED });
        continue;
      }
      let lane = this.lanes[0];
      if (this.stratType === 'split' && this.lanes.length > 1) { lane = this.lanes[k % 2]; p.group = k % 2; }
      const spot = (ln: Lane, j: number) => ln.stageSpots[j % ln.stageSpots.length] ?? ln.stage;
      if (this.stratType === 'rush') {
        p.waitUntil = k * spacing * 0.6;
        this.setPath(p, lane.plant, 'exec', { via: [lane.door], speed: RUN_SPEED * (1.05 + atk.length * 0) });
      } else if (this.stratType === 'default') {
        // spread over every lane for information
        const all = [...this.tac.lanes.A, ...this.tac.lanes.B];
        const ln = all[k % all.length];
        this.setPath(p, spot(ln, Math.floor(k / all.length)), 'stage', { speed: WALK_SPEED * 1.2 });
      } else if (this.stratType === 'fake' && k < 2) {
        const fl = this.tac.lanes[this.fakeSite!][0];
        this.setPath(p, spot(fl, k), 'stage');
        p.group = 1;
      } else {
        this.setPath(p, spot(lane, k), 'stage');
      }
      (p as P & { order?: number }).order = k;
      (p as P & { spacing?: number }).spacing = spacing;
      k++;
    }
  }

  earlySmokes() {
    const used = new Set<number>();
    for (const ln of this.lanes) {
      if (ln.exposed < 0 || used.has(ln.exposed)) continue;
      const smoker = this.ps.filter((p) => p.side === 'atk' && (p.util.smoke ?? 0) >= 2).sort((a, b) => (b.util.smoke ?? 0) - (a.util.smoke ?? 0))[0];
      if (!smoker) continue;
      used.add(ln.exposed);
      const nd = this.m.nodes[ln.exposed];
      this.schedule(this.stratType === 'rush' ? 0.8 : this.rng.range(2.5, 6), () => this.throwUtil(smoker, 'smoke', nd.x, nd.y));
    }
  }

  goExecute(site: 'A' | 'B') {
    if (this.executed && site === this.site) return;
    this.executed = true;
    this.site = site;
    const lanes = this.tac.lanes[site];
    if (!this.lanes.length || this.lanes[0].site !== site) this.lanes = [this.rng.weighted(lanes, lanes.map((l) => l.score))];
    this.emit({ t: this.t, k: 'call', side: 'atk', c: 'go', site });
    this.calls.push(`atk:go:${site}`);
    this.sc.burntAtGo = this.stallBy[site];
    const atk = this.ps.filter((p) => p.side === 'atk' && p.alive);
    const comms = atk.reduce((s, p) => s + this.stat(p, 'comms'), 0) / Math.max(1, atk.length);
    // utility before the go: controller smokes the holds, initiator reveals, sentinel walls
    // the standard spots: where defenders who watch this door actually stand (teams know the common angles)
    const lane0 = this.lanes[0];
    const sync = this.as === 'structure' ? 1 - ST.sSync * this.qa : 1;
    const goWait = this.as === 'tempo' ? 1 - ST.tGoWait * this.qa : 1;
    const occupied = this.ps.filter((q) => q.alive && q.side === 'def' && !q.moving && (this.tac.inSite[site][q.node] || this.tac.distToSite[site][q.node] < 5) && this.m.sight[q.node * this.n + lane0.door]).map((q) => q.node);
    const holds = occupied.length ? [...occupied, ...this.tac.smokeSpots[site]] : this.tac.smokeSpots[site];
    let delay = 0;
    // (5) utility decides whether the execute's sync happens: smokes, flashes and the entry land together
    const qAtk = atk.reduce((a, p) => a + this.uq(p), 0) / Math.max(1, atk.length);
    // Tempo hits before the utility is all in: it leans on sync less
    const synced = UT.on > 0 && this.rng.chance(clamp((UT.syncBase + UT.syncSpan * qAtk) * (this.as === 'tempo' ? 1 - UT.tempoSync * this.qa : 1), 0, 0.95));
    if (UT.on > 0) { this.emit({ t: this.t, k: 'call', side: 'atk', c: synced ? 'sync' : 'nosync', site }); if (synced) this.sc.util5.sync++; else this.sc.util5.noSync++; }
    const syncErr = UT.on > 0 ? (synced ? 0.4 : 1.6) : 1;
    for (const p of atk) {
      if (p.fetching) continue;
      if (synced) (p as P & { coverUntil?: number }).coverUntil = this.t + 1.2 + UT.coverT;
      else if (UT.on > 0) (p as P & { exposedUntil?: number }).exposedUntil = this.t + 1.2 + UT.coverT;
      if (p.group === 2 && this.plantedAt < 0) {
        // lurker hits the flank when the go is called
        const ln = this.rng.pick(this.tac.lanes[site]);
        this.setPath(p, ln.door, 'lurk', { speed: RUN_SPEED });
        continue;
      }
      const lane = this.lanes.length > 1 && p.group <= 1 ? this.lanes[p.group % this.lanes.length] : this.lanes[0];
      // a play the team barely knows: utility goes out of step and people arrive late
      const unk = 1 - this.famA;
      const timingErr = Math.abs(this.rng.normal()) * (100 - this.stat(p, 'comms')) / 40 * sync * syncErr * (1 + PLAYK.timing * unk) + (unk > 0 ? this.rng.range(0, PLAYK.late * unk) : 0);
      if (p.inp.util.smoke && holds.length) {
        for (let s = 0; s < Math.min(p.inp.util.smoke ?? 0, 2); s++) {
          const h = holds[s % holds.length];
          const [sx, sy] = this.tac.ctDoors[site].includes(h) ? [this.m.nodes[h].x, this.m.nodes[h].y] : this.tac.smokePoint(h, lane.door);
          this.schedule(this.t + 0.3 + s * 0.4 + this.rng.range(-0.5, 0.5) * (100 - comms) / 50 * sync * (1 + PLAYK.timing * (1 - this.famA)), () => this.throwUtil(p, 'smoke', sx, sy));
        }
      }
      if ((p.util.molly ?? 0) > 0 && this.tac.holds[site].length) {
        // burn the angle that watches the door
        const h = occupied[occupied.length - 1] ?? (this.tac.holds[site].find((x) => x.watch === lane.door) ?? this.tac.holds[site][0]).node;
        const hn = this.m.nodes[h];
        this.schedule(this.t + 0.8 + this.rng.range(0, 0.6), () => this.throwUtil(p, 'molly', hn.x, hn.y));
      }
      if (p.inp.util.recon) {
        const c = this.m.nodes[this.tac.siteCenter[site]];
        this.schedule(this.t + 0.2, () => this.throwUtil(p, 'recon', c.x, c.y));
      }
      if (p.inp.util.wall && holds.length > 1) {
        const a = this.m.nodes[holds[holds.length - 1]], d = this.m.nodes[lane.door];
        this.schedule(this.t + 0.6, () => this.throwUtil(p, 'wall', (a.x + d.x) / 2, (a.y + d.y) / 2, { dir: Math.atan2(a.y - d.y, a.x - d.x) }));
      }
      const order = (p as P & { order?: number }).order ?? 0;
      const spacing = (p as P & { spacing?: number }).spacing ?? 1.3;
      p.waitUntil = this.t + 1.2 * goWait + order * spacing + timingErr;
      delay = Math.max(delay, order);
      const dest = p.spikeCarrier ? lane.plant : this.rng.pick(this.tac.siteEntryHolds[site]);
      this.setPath(p, dest, 'exec', { via: [lane.door], speed: RUN_SPEED });
    }
  }

  /** Structure: before the execute, utility clears the forward spots defenders like to push to. */
  clearForward() {
    if (this.executed) return;
    const spots = this.tac.peeks[this.site].slice(0, 2);
    for (const pk of spots) {
      const nd = this.m.nodes[pk.node];
      const thrower = this.ps.find((p) => p.alive && p.side === 'atk' && !p.fetching && p.group !== 2 && ((p.util.molly ?? 0) > 0 || (p.util.flash ?? 0) > 0) && this.dist(p.node, pk.node) < 26);
      if (!thrower) continue;
      this.throwUtil(thrower, (thrower.util.molly ?? 0) > 0 ? 'molly' : 'flash', nd.x, nd.y);
    }
  }

  scheduled: { t: number; fn: () => void }[] = [];
  lastEntryFlash = -10;
  schedule(t: number, fn: () => void) { this.scheduled.push({ t, fn }); }
  runScheduled() {
    if (!this.scheduled.length) return;
    const due = this.scheduled.filter((s) => s.t <= this.t);
    if (!due.length) return;
    this.scheduled = this.scheduled.filter((s) => s.t > this.t);
    for (const s of due) s.fn();
  }

  // entry flash: when an exec player is about to step through a door, a teammate flashes it
  entryFlash(p: P) {
    if (p.side !== 'atk' || p.task !== 'exec' || !p.path.length) return;
    const nextNode = p.path[0];
    const isDoor = this.m.nodes[nextNode].door && this.siteOfNode(nextNode);
    if (!isDoor) return;
    const mates = this.ps.filter((q) => q.alive && q.side === 'atk' && q !== p && (q.util.flash ?? 0) > 0 && this.dist(q.node, p.node) < 14);
    const flasher = mates[0] ?? ((p.util.flash ?? 0) > 0 ? p : null);
    if (!flasher) return;
    const site = this.siteOfNode(nextNode)!;
    const c = this.m.nodes[this.tac.siteCenter[site]], d = this.m.nodes[nextNode];
    const watcher = this.ps.find((q) => q.alive && q.side === 'def' && !q.moving && this.m.sight[q.node * this.n + nextNode]);
    const aimAt = watcher ? this.m.nodes[watcher.node] : c;
    const tx = d.x + (aimAt.x - d.x) * 0.4, ty = d.y + (aimAt.y - d.y) * 0.4;
    // timed to pop as the entry steps through the door; poor comms gets the timing wrong
    const a = this.m.nodes[p.node];
    const travel = Math.hypot(d.x - a.x, d.y - a.y) / Math.max(p.speed, WALK_SPEED);
    const err = this.rng.normal() * (100 - (this.stat(p, 'comms') + this.stat(flasher, 'util')) / 2) / 120 * (this.as === 'structure' ? 1 - ST.sSync * this.qa : 1) * (1 + PLAYK.timing * (1 - this.famA));
    const pause = 0.5;
    p.waitUntil = Math.max(p.waitUntil, this.t + pause);
    this.schedule(this.t + pause + Math.max(0.05, travel * 0.85 + err), () => { if (flasher.alive) this.throwUtil(flasher, 'flash', tx, ty); });
  }

  // ------------------------------------------------------------------ plan: defenders
  planDefense() {
    const def = this.ps.filter((p) => p.side === 'def');
    const mem = this.inp.def.memory;
    const igl = this.inp.def.igl;
    // read of the attackers: stack the site they keep hitting (good callers read harder)
    let lean = clamp((mem.oppSiteHits.A - mem.oppSiteHits.B) * Math.pow(igl / 100, 1.5) * 0.8, -2, 2);
    const ds = this.ds, qd = this.qd;
    if (this.inp.def.stackFor) lean = this.inp.def.stackFor === 'A' ? 2.5 : -2.5;
    // reads: the caller predicts the next site from what this match has shown and stacks it;
    // structure: the rehearsed setup stays put whatever the attack has done
    if (ds === 'reads') lean = clamp(lean * (1 + ST.rStack * qd), -3, 3);
    else if (ds === 'structure') lean *= 1 - 0.8 * qd;
    const setups: { id: string; a: number; mid: number; b: number; w: number }[] = [
      { id: '2-1-2', a: 2, mid: 1, b: 2, w: 3 },
      { id: '3-0-2', a: 3, mid: 0, b: 2, w: 1 + Math.max(0, lean) * 2 },
      { id: '2-0-3', a: 2, mid: 0, b: 3, w: 1 + Math.max(0, -lean) * 2 },
      { id: '3-1-1', a: 3, mid: 1, b: 1, w: 0.4 + Math.max(0, lean) * 1.5 },
      { id: '1-1-3', a: 1, mid: 1, b: 3, w: 0.4 + Math.max(0, -lean) * 1.5 },
      { id: '1-2-2', a: 1, mid: 2, b: 2, w: 0.6 },
      { id: '2-2-1', a: 2, mid: 2, b: 1, w: 0.6 },
    ];
    if (ds === 'structure') for (const x of setups) x.w *= x.id === '2-1-2' || x.id === '3-0-2' || x.id === '2-0-3' ? 1 + 2 * qd : 1 - 0.8 * qd;
    if (ds === 'reads') for (const x of setups) if (x.mid >= 2) x.w *= 1 + ST.rMid * qd * Math.max(0, 1 - Math.abs(lean) / 1.5);
    const dp = this.inp.def.play ? playById(this.inp.def.play.id) : undefined;
    if (dp?.def) { this.defPlay = dp; this.famD = this.inp.def.play!.fam; }
    const s = (dp?.def && setups.find((x) => x.id === dp.def!.setup)) || this.rng.weighted(setups, setups.map((x) => x.w));
    this.setup = s.id;
    this.setupCount = { A: s.a, B: s.b, mid: s.mid };
    // assign: sentinels anchor, duelists to mid/aggressive, rest fill
    const pool = [...def];
    const take = (pred: (p: P) => boolean) => { const i = pool.findIndex(pred); return i >= 0 ? pool.splice(i, 1)[0] : pool.shift(); };
    const slots: ('A' | 'B' | 'mid')[] = [];
    for (let i = 0; i < s.a; i++) slots.push('A');
    for (let i = 0; i < s.b; i++) slots.push('B');
    for (let i = 0; i < s.mid; i++) slots.push('mid');
    const used = new Set<number>();
    // structure: each site gets an anchor who carries a molly for the choke
    if (ds === 'structure') {
      const mol = pool.filter((q) => (q.util.molly ?? 0) > 0);
      const rest = pool.filter((q) => !((q.util.molly ?? 0) > 0));
      const firstA = slots.indexOf('A'), firstB = slots.indexOf('B');
      const order: P[] = new Array(slots.length);
      const m0 = mol.shift(), m1 = mol.shift();
      if (firstA >= 0 && m0) order[firstA] = m0; else if (m0) rest.unshift(m0);
      if (firstB >= 0 && m1) order[firstB] = m1; else if (m1) rest.unshift(m1);
      const left = [...mol, ...rest];
      for (let i = 0; i < order.length; i++) if (!order[i]) order[i] = left.shift()!;
      pool.length = 0; pool.push(...order.filter(Boolean));
    }
    // your own plan picks your slot: the lurker plays mid, the anchor (or a chosen site) holds a site
    const planDef = pool.find((q) => q.inp.plan);
    let planSlot = -1;
    if (planDef?.inp.plan) {
      const pl = planDef.inp.plan;
      const want = pl.job === 'lurker' ? 'mid' : pl.siteDef ?? (pl.job === 'anchor' ? (slots.includes('A') ? 'A' : 'B') : null);
      if (want) planSlot = slots.indexOf(want);
      if (planSlot >= 0) pool.splice(pool.indexOf(planDef), 1);
    }
    let slotIdx = -1;
    // crossfires: a second defender on a site covers the same door from another angle; setting it up takes comms
    const firstOn: Partial<Record<'A' | 'B' | 'mid', { node: number; watch: number }>> = {};
    const comms = def.reduce((a, q) => a + this.stat(q, 'comms'), 0) / Math.max(1, def.length);
    for (const slot of slots) {
      slotIdx++;
      let p: P;
      const got = slotIdx === planSlot ? planDef : ds === 'structure' ? pool.shift() : slot === 'mid' ? take((q) => q.inp.role === 'duelist' || q.inp.behaviour === 'aggressive') : take((q) => q.inp.role === 'sentinel' || q.inp.behaviour === 'passive');
      if (!got) break;
      p = got;
      (p as P & { slot?: string }).slot = slot;
      const cands = slot === 'mid' ? this.tac.midHolds : this.tac.holds[slot];
      const avail = cands.filter((c) => !used.has(c.node) && ![...used].some((u) => Math.hypot(this.m.nodes[u].x - this.m.nodes[c.node].x, this.m.nodes[u].y - this.m.nodes[c.node].y) < 2.5));
      const list = avail.length ? avail : cands;
      // positioning quality: high game sense picks the better angles
      const sense = this.stat(p, 'sense');
      // tempo varies its spots round to round; structure takes its rehearsed best spot every time
      const sharp = ds === 'tempo' ? 1 - ST.tVary * qd : ds === 'structure' ? 1 + 0.5 * qd : 1;
      const pickW = list.map((c, idx) => Math.exp(-idx * (sense / 60) * sharp) * (1 + this.rng.next() * 0.3));
      let h = this.rng.weighted(list, pickW);
      const f0 = firstOn[slot];
      // preparation: the crossfire on their favourite site is set up in practice, not called on the fly
      const prepX = Math.max(PREP.on && this.inp.def.holdFor === slot ? PREP.cross * (this.inp.def.memory.prep ?? 0) : 0, this.defPlay?.def?.cross === slot ? 0.4 + 0.6 * this.famD : 0);
      if (VIS.on && VIS.cross && f0 && slot !== 'mid' && this.rng.chance(Math.max(prepX, clamp((comms - 40) / 45, 0, 0.9)))) {
        const w0 = this.dirTo(f0.node, f0.watch);
        const cross = list.filter((c) => c.watch === f0.watch && c.node !== f0.node && angDiff(w0, this.dirTo(c.node, c.watch)) > Math.PI / 4);
        if (cross.length) { h = cross[0]; (p as P & { crossing?: boolean }).crossing = true; }
      }
      firstOn[slot] ??= { node: h.node, watch: h.watch };
      used.add(h.node);
      // aggressive players take an early peek outside the site first
      // tempo: everyone but the anchors pushes forward for an early pick
      const peekP = p.inp.behaviour === 'aggressive' ? 0.6 : p.inp.role === 'duelist' ? 0.15 : 0;
      const pr = p.inp.plan?.risk;
      const wantPeek = this.defPlay?.def?.push && !p.inp.plan ? p.inp.role !== 'sentinel' && slot !== 'mid' : p.inp.plan ? (pr === 'aggressive' || (p.inp.plan.job === 'entry' && pr !== 'safe')) && p.inp.plan.job !== 'anchor' : ds === 'tempo' ? this.rng.chance(Math.max(peekP, p.inp.role === 'sentinel' ? 0.1 * qd : ST.tPeek * qd)) : ds === 'structure' ? this.rng.chance(peekP * (1 - 0.8 * qd)) : this.rng.chance(peekP);
      if (slot !== 'mid' && wantPeek && this.tac.peeks[slot].length) {
        const pk = this.rng.pick(this.tac.peeks[slot]);
        this.setPath(p, pk.node, 'peek', { speed: RUN_SPEED });
        p.watch = pk.watch;
        (p as P & { home?: number; homeWatch?: number }).home = h.node;
        (p as P & { homeWatch?: number }).homeWatch = h.watch;
        (p as P & { peeker?: boolean }).peeker = true;
        const hold = ds === 'tempo' ? this.rng.range(14 + (ST.tPeekHold[0] - 14) * qd, 24 + (ST.tPeekHold[1] - 24) * qd) : this.rng.range(14, 24);
        this.schedule(hold, () => {
          if (p.alive && p.target < 0 && p.task === 'peek') { this.setPath(p, h.node, 'fallback', { speed: RUN_SPEED }); p.watch = h.watch; }
        });
      } else {
        this.setPath(p, h.node, 'hold', { speed: RUN_SPEED });
        p.watch = h.watch;
      }
      // structure: anchors keep a molly back for the choke instead of spending it on first contact
      if (ds === 'structure' && slot !== 'mid' && (p.util.molly ?? 0) > 0 && this.rng.chance(0.4 + 0.6 * qd)) (p as P & { stall?: 'A' | 'B' }).stall = slot;
      if (slot !== 'mid' && this.inp.def.holdFor === slot && (p.util.molly ?? 0) > 0 && !(p as P & { stall?: string }).stall && ![...def].some((o) => (o as P & { stall?: string }).stall === slot)) (p as P & { stall?: 'A' | 'B' }).stall = slot;
      // sentinels arm traps on the doors of their site
      if (slot !== 'mid' && (p.util.trap ?? 0) > 0) {
        const doors = this.tac.doors[slot];
        for (let i = 0; i < Math.min(p.util.trap ?? 0, doors.length); i++) {
          const d = this.m.nodes[doors[i]];
          this.schedule(2 + i * 0.5, () => this.throwUtil(p, 'trap', d.x, d.y));
        }
      }
      // initiators send recon into a lane mid-round
      if ((p.util.recon ?? 0) > 0) {
        // Reads plays for information: its recon goes out early
        this.schedule(ds === 'reads' ? this.rng.range(6, 6 + 12 * (1 - 0.5 * qd)) : this.rng.range(12, 30), () => {
          if (!p.alive || this.plantedAt >= 0) return;
          const site = slot === 'mid' ? (this.rng.chance(0.5) ? 'A' : 'B') : slot;
          const ln = this.rng.pick(this.tac.lanes[site]);
          const st = this.m.nodes[ln.stage];
          this.throwUtil(p, 'recon', st.x, st.y);
        });
      }
    }
    for (const p of def) if ((p as P & { slot?: string }).slot === 'A') mem; // noop: keep slot info
    // a setup the team barely knows: people get to their spots late
    if (this.defPlay) for (const p of def) p.waitUntil = Math.max(p.waitUntil, this.t + this.rng.range(0, PLAYK.lateDef * (1 - this.famD)));
    if (this.atkPlay) this.emit({ t: 0, k: 'call', side: 'atk', c: 'play:' + this.atkPlay.name });
    if (this.defPlay) this.emit({ t: 0, k: 'call', side: 'def', c: 'play:' + this.defPlay.name });
  }

  defRotate(site: 'A' | 'B', reason: string) {
    if (this.defRotatedTo === site) return;
    this.defRotatedTo = site;
    if (this.stratType === 'fake' && site === this.fakeSite && !this.executed) (this as { rotatedToFake?: boolean }).rotatedToFake = true;
    this.emit({ t: this.t, k: 'call', side: 'def', c: reason, site });
    this.calls.push(`def:${reason}:${site}`);
    // reads: the lurker waits for exactly this, and walks into the back of the rotation
    // (round 5b: so does a player whose own plan is the lurker job, by their game sense: the job's whole point)
    const lurk0 = this.plantedAt < 0 ? this.ps.find((q) => q.alive && q.side === 'atk' && q.group === 2 && q.target < 0) : undefined;
    const planLurk = !!lurk0 && lurk0.inp.plan?.job === 'lurker' && LURK.on > 0 && this.rng.chance(LURK.base + this.stat(lurk0, 'sense') / LURK.sense);
    if (this.plantedAt < 0 && ((this.as === 'reads' && this.rng.chance(this.qa)) || planLurk)) {
      const left = site === 'A' ? 'B' : 'A';
      const lurker = lurk0;
      if (lurker && this.tac.ctDoors[left].length) {
        this.setPath(lurker, this.tac.ctDoors[left][0], 'lurk', { speed: RUN_SPEED });
        this.calls.push(`atk:lurk:${left}`);
      }
    }
    const defs = this.ps.filter((p) => p.side === 'def' && p.alive);
    let stay = this.inp.def.igl > 55 && this.rng.chance(0.6) ? 1 : 0; // good callers leave one behind
    for (const p of defs) {
      const slot = (p as P & { slot?: string }).slot;
      if (slot === site || p.target >= 0) continue;
      if (stay > 0 && slot !== 'mid') { stay--; continue; }
      const holds = this.tac.retakeHolds[site];
      const h = this.rng.pick(holds);
      const delay = Math.max(0, (100 - this.stat(p, 'comms')) / 60 * this.rng.next());
      p.waitUntil = Math.max(p.waitUntil, this.t + delay);
      (p as P & { rotFrom?: number }).rotFrom = p.node;
      this.setPath(p, h.node, 'rotate', { speed: RUN_SPEED });
      p.watch = h.watch;
      (p as P & { slot?: string }).slot = site;
    }
  }

  // ------------------------------------------------------------------ event hooks
  onContact(p: P, q: P) {
    // defenders gain information from contact
    const atkP = p.side === 'atk' ? p : q;
    const s = this.siteOfNode(atkP.node) ?? this.nearSite(atkP.node);
    if (s) this.defThreat[s] += 1;
    // dash: duelists who just got a kill may dash out; handled in afterKill
  }

  afterKill(killer: P, victim: P, t: number) {
    const kp = killer.inp.plan;
    if (kp && killer.alive && this.plantedAt < 0 && killer.target < 0) {
      if (kp.priority === 'kills' && kp.risk !== 'safe') {
        const near = this.ps.filter((q) => q.alive && q.side !== killer.side).sort((a, b) => this.dist(killer.node, a.node) - this.dist(killer.node, b.node))[0];
        if (near && this.dist(killer.node, near.node) < 22) { this.setPath(killer, near.node, 'hunt', { speed: RUN_SPEED }); killer.waitUntil = t + 0.3; }
      }
    }
    // a defender who gets a pick and has good sense falls back a node to avoid the trade
    if (killer.side === 'def' && killer.alive && !killer.moving && killer.task !== 'retake' && this.plantedAt < 0) {
      if (this.rng.chance(this.stat(killer, 'sense') / 150)) {
        const back = this.m.walk[killer.node].filter((j) => this.tac.distToSite.A[j] + this.tac.distToSite.B[j] < this.tac.distToSite.A[killer.node] + this.tac.distToSite.B[killer.node] + 2 && !this.ps.some((o) => o.alive && o.side === 'atk' && !o.moving && this.m.sight[j * this.n + o.node]));
        if (back.length) { killer.path = [back[0], killer.node]; killer.waitUntil = t + 0.2; }
      }
    }
    if (killer.side === 'atk' && killer.alive && !killer.moving && (killer.util.dash ?? 0) > 0 && killer.inp.role === 'duelist') {
      // dash to the next node on the path or a safe neighbour
      const safe = this.m.walk[killer.node].filter((j) => !this.ps.some((o) => o.alive && o.side === 'def' && !o.moving && this.m.sight[j * this.n + o.node]));
      if (safe.length) {
        killer.util.dash! -= 1;
        const dest = killer.path.length ? killer.path[killer.path.length - 1] : -1;
        killer.path = [safe[0]];
        if (dest >= 0 && dest !== safe[0]) killer.resume = { dest, task: killer.task };
        killer.speed = DASH_SPEED; killer.waitUntil = t;
        killer.utilThrown++;
      }
    }
    // tactical reactions
    if (victim.side === 'atk' && this.plantedAt < 0 && this.executed && !this.atkSwitched) {
      const alive = this.aliveOf('atk'), dAlive = this.aliveOf('def');
      if (alive >= 2 && alive < dAlive && this.t < 70 && this.rng.chance(this.inp.atk.igl / 160)) {
        // switch site
        this.atkSwitched = true;
        this.goExecute(this.site === 'A' ? 'B' : 'A');
        this.emit({ t, k: 'call', side: 'atk', c: 'rotate', site: this.site });
      }
    }
  }

  onPathDone(p: P, t: number) {
    if (p.resume) { const r = p.resume; p.resume = null; this.setPath(p, r.dest, r.task, { exact: true }); if (p.path.length) return; }
    if (p.task === 'hold' || p.task === 'rotate' || p.task === 'fallback' || p.task === 'peek') {
      if (p.watch < 0 && p.side === 'def' && this.plantedAt < 0) {
        const s0 = this.siteOfNode(p.node) ?? this.nearSite(p.node);
        const doors = s0 ? this.tac.doors[s0].filter((d) => this.m.sight[p.node * this.n + d]) : [];
        if (doors.length) p.watch = doors[0];
      }
      if (p.watch >= 0) {
        const a = this.m.nodes[p.node], b = this.m.nodes[p.watch];
        p.face = Math.atan2(b.y - a.y, b.x - a.x);
        this.emit({ t, k: 'face', p: p.i, ang: p.face });
      }
      // a team that talks keeps someone on the flank after a rotation: they watch the way they came
      if (VIS.on && VIS.flank && p.task === 'rotate' && p.side === 'def' && (p as P & { rotFrom?: number }).rotFrom !== undefined && !this.ps.some((o) => o !== p && o.alive && o.side === 'def' && (o as P & { flankWatch?: boolean }).flankWatch)
        && this.rng.chance(clamp((this.stat(p, 'comms') - 35) / 60, 0, 0.85))) {
        (p as P & { flankWatch?: boolean }).flankWatch = true;
        this.setFace(p, this.dirTo(p.node, (p as P & { rotFrom?: number }).rotFrom!), 'flank');
      }
      if (p.task === 'fallback' || p.task === 'rotate') p.task = 'hold';
    } else if (p.task === 'stage') {
      // face the door
      const ln = this.lanes[0];
      const a = this.m.nodes[p.node], b = this.m.nodes[ln.door];
      p.face = Math.atan2(b.y - a.y, b.x - a.x);
      this.emit({ t, k: 'face', p: p.i, ang: p.face });
    } else if (p.task === 'exec' && p.side === 'atk') {
      p.task = 'hold';
      const c = this.m.nodes[this.tac.siteCenter[this.site]], a = this.m.nodes[p.node];
      const ent = this.tac.doors[this.site].map((d) => this.m.nodes[d]);
      // face the way defenders will come from
      const far = ent.sort((x, y) => Math.hypot(y.x - a.x, y.y - a.y) - Math.hypot(x.x - a.x, x.y - a.y))[0] ?? c;
      p.face = Math.atan2(far.y - a.y, far.x - a.x);
      this.emit({ t, k: 'face', p: p.i, ang: p.face });
    } else if (p.task === 'postplant') {
      const pl = this.m.nodes[this.plantNode], a = this.m.nodes[p.node];
      p.face = Math.atan2(pl.y - a.y, pl.x - a.x);
      p.watch = this.plantNode;
      p.task = 'hold';
      this.emit({ t, k: 'face', p: p.i, ang: p.face });
    } else if (p.task === 'fetch') {
      // reached drop, pickup handled in onArrive
    } else if (p.task === 'lurk') {
      p.task = 'hold';
    }
  }

  assignFetch() {
    if (this.spikeNode < 0) return;
    const atk = this.ps.filter((p) => p.alive && p.side === 'atk');
    if (!atk.length) return;
    const best = atk.sort((a, b) => this.dist(a.moving ? a.to : a.node, this.spikeNode) - this.dist(b.moving ? b.to : b.node, this.spikeNode))[0];
    for (const q of this.ps) q.fetching = false;
    best.fetching = true;
    this.setPath(best, this.spikeNode, 'fetch', { speed: RUN_SPEED });
  }
  afterPickup(p: P) {
    p.fetching = false;
    const ln = this.lanes[0];
    const plant = this.siteOfNode(p.node) === this.site ? this.rng.pick(this.m.plant[this.site]) : ln.plant;
    this.setPath(p, plant, 'exec', { speed: RUN_SPEED });
  }

  // ------------------------------------------------------------------ spike
  spikeLogic() {
    if (this.plantedAt < 0) {
      const c = this.ps.find((p) => p.alive && p.spikeCarrier);
      if (c && !c.moving && c.target < 0 && c.planting < 0 && (this.m.plant.A.includes(c.node) || this.m.plant.B.includes(c.node)) && !this.anyVisibleEnemy(c) && !this.inMolly(c.node, 'atk')) {
        c.planting = this.t; c.path = [];
        this.emit({ t: this.t, k: 'plantStart', p: c.i, node: c.node });
        { const cn = this.m.nodes[c.node]; this.noise(c, 'plant', cn.x, cn.y, this.t); }
        this.stallPlant(c);
      }
      // also plant if standing in site with path done
      if (c && !c.moving && c.target < 0 && c.planting < 0 && !c.path.length && this.siteOfNode(c.node) && !this.anyVisibleEnemy(c)) {
        c.planting = this.t;
        this.emit({ t: this.t, k: 'plantStart', p: c.i, node: c.node });
        { const cn = this.m.nodes[c.node]; this.noise(c, 'plant', cn.x, cn.y, this.t); }
      }
      if (c && c.planting >= 0) {
        if (c.target >= 0 || this.anyVisibleEnemy(c)) { c.planting = -1; this.emit({ t: this.t, k: 'plantStop', p: c.i }); }
        else if (this.t - c.planting >= PLANT_TIME) {
          c.planting = -1; c.spikeCarrier = false;
          this.plantedAt = this.t; this.plantNode = c.node; this.planter = c.i;
          this.emit({ t: this.t, k: 'plant', p: c.i, node: c.node });
          this.onPlant();
        }
      }
    } else {
      // defuse
      const defs = this.ps.filter((p) => p.alive && p.side === 'def');
      const d = defs.find((p) => p.defusing >= 0);
      if (d) {
        if (d.target >= 0 || this.anyVisibleEnemy(d) || this.inMolly(d.node, 'def')) {
          d.defusing = -1; this.emit({ t: this.t, k: 'defuseStop', p: d.i });
          if (this.defuseProgress >= DEFUSE_TIME / 2) this.defuseProgress = DEFUSE_TIME / 2; else this.defuseProgress = 0;
        } else {
          this.defuseProgress += DT;
          if (this.defuseProgress >= DEFUSE_TIME) { this.defuser = d.i; this.emit({ t: this.t, k: 'defuse', p: d.i }); this.finish('def', 'defuse'); }
        }
      } else {
        const atkAlive = this.aliveOf('atk');
        const remaining = SPIKE_TIME - (this.t - this.plantedAt);
        for (const p of defs) {
          if (p.node === this.plantNode && !p.moving && p.target < 0 && !this.anyVisibleEnemy(p) && !this.inMolly(p.node, 'def')) {
            // only start if there is time, or it's a desperate tap
            if (remaining > DEFUSE_TIME - this.defuseProgress + 0.2 || atkAlive === 0) {
              p.defusing = this.t; p.path = [];
              this.emit({ t: this.t, k: 'defuseStart', p: p.i });
              { const dn = this.m.nodes[p.node]; this.noise(p, 'defuse', dn.x, dn.y, this.t); }
              // attackers throw a molly on the defuser
              const ma = this.ps.find((q) => q.alive && q.side === 'atk' && (q.util.molly ?? 0) > 0);
              if (ma) {
                // (1) post-plant denial: a good molly on the spike runs the clock without a duel
                const pn = this.m.nodes[this.plantNode];
                this.schedule(this.t + 0.4 + this.rng.range(0, 1), () => { const u = this.throwUtil(ma, 'molly', pn.x, pn.y, UT.on ? { dur: UT.denyDur } : {}); if (u) this.sc.util5.postDeny++; });
              }
              break;
            }
          }
        }
      }
      if (this.t - this.plantedAt >= SPIKE_TIME && !this.result) this.finish('atk', 'spike');
    }
  }

  /** (2) A defender who hears the plant burns the spot without peeking: the plant stops, the clock runs. */
  stallPlant(c: P) {
    if (!UT.stallPlant || !UT.on) return;
    const nd = this.m.nodes[c.node];
    const d = this.ps.filter((q) => q.alive && q.side === 'def' && (q.util.molly ?? 0) > 0 && !(q as P & { stalledPlant?: boolean }).stalledPlant && this.dist(q.node, c.node) < 22)
      .sort((a, b) => this.uq(b) - this.uq(a))[0];
    if (!d || !this.rng.chance(this.uq(d))) return;
    (d as P & { stalledPlant?: boolean }).stalledPlant = true;
    this.schedule(this.t + 0.5 + (1 - this.uq(d)) * 1.2, () => { if (this.plantedAt < 0 && this.throwUtil(d, 'molly', nd.x, nd.y)) this.sc.util5.plantStall++; });
  }

  onPlant() {
    const site = this.siteOfNode(this.plantNode) ?? this.site;
    this.site = site;
    this.calls.push(`atk:plant:${site}`);
    // attackers take post-plant positions
    const spots = this.tac.postPlant(this.plantNode);
    let i = 0;
    for (const p of this.ps) {
      if (!p.alive || p.side !== 'atk' || p.target >= 0) continue;
      const s = spots[i++ % spots.length];
      if (s !== undefined) this.setPath(p, s, 'postplant', { speed: RUN_SPEED });
    }
    // defenders: group then retake
    this.defRotatedTo = null;
    this.defRotate(site, 'retake');
    this.retakeGo = false;
    for (const p of this.ps) if (p.alive && p.side === 'def') { p.task = 'rotate'; }
  }

  /** (3) smoke or wall the sightline onto the spike, (4) burn a post-plant corner instead of peeking it. */
  retakeUtil(p: P) {
    const watchers = this.ps.filter((q) => q.alive && q.side === 'atk' && this.m.sight[q.node * this.n + this.plantNode]);
    const spots = watchers.length ? watchers.map((q) => q.node) : this.tac.postPlant(this.plantNode).filter((x) => this.m.sight[x * this.n + this.plantNode]);
    if (!spots.length) return;
    const q = this.uq(p);
    const spot = spots[(this as { rtk?: number }).rtk = (((this as { rtk?: number }).rtk ?? -1) + 1) % spots.length];
    const nd = this.m.nodes[spot];
    if (UT.sightSmoke && (p.util.smoke ?? 0) > 0 && this.rng.chance(q)) {
      const [sx, sy] = this.tac.smokePoint(spot, this.plantNode);
      if (this.throwUtil(p, 'smoke', sx, sy)) this.sc.util5.sightSmoke++;
    } else if (UT.sightSmoke && (p.util.wall ?? 0) > 0 && this.rng.chance(q)) {
      const pn = this.m.nodes[this.plantNode];
      if (this.throwUtil(p, 'wall', (nd.x + pn.x) / 2, (nd.y + pn.y) / 2, { dir: Math.atan2(nd.y - pn.y, nd.x - pn.x) })) this.sc.util5.sightSmoke++;
    }
    if (UT.corner && (p.util.molly ?? 0) > 0 && this.rng.chance(q)) {
      if (this.throwUtil(p, 'molly', nd.x, nd.y)) this.sc.util5.corner++;
    }
  }

  saving = false;
  retakeLogic() {
    if (this.plantedAt < 0 || this.retakeGo || this.saving) return;
    const defs = this.ps.filter((p) => p.alive && p.side === 'def');
    const remaining = SPIKE_TIME - (this.t - this.plantedAt);
    // hopeless retake: save the guns
    const aA = this.aliveOf('atk');
    if (aA > 0 && defs.length <= aA - 2 + (this.inp.def.igl < 40 ? -1 : 0) && remaining < 35) {
      this.saving = true;
      this.emit({ t: this.t, k: 'call', side: 'def', c: 'save', site: this.site });
      for (const p of defs) if (p.target < 0) { const far = this.m.spawnD[0]; this.setPath(p, far, 'fallback', { speed: RUN_SPEED }); p.watch = -1; }
      return;
    }
    const gathered = defs.filter((p) => !p.moving && !p.path.length).length;
    if (gathered >= Math.min(defs.length, 2) || remaining < DEFUSE_TIME + 9) {
      this.retakeGo = true;
      this.emit({ t: this.t, k: 'call', side: 'def', c: 'retake', site: this.site });
      const pn = this.m.nodes[this.plantNode];
      let k = 0;
      for (const p of defs) {
        if ((p.util.flash ?? 0) > 0 && this.rng.chance(0.5)) this.throwUtil(p, 'flash', pn.x, pn.y);
        if (UT.on) this.retakeUtil(p);
        else if ((p.util.smoke ?? 0) > 0 && k === 0 && this.rng.chance(0.5)) {
          const pp = this.tac.postPlant(this.plantNode)[0];
          if (pp !== undefined) { const nd = this.m.nodes[pp]; this.throwUtil(p, 'smoke', nd.x, nd.y); }
        }
        p.waitUntil = this.t + 0.3 + k * 0.7;
        this.setPath(p, this.plantNode, 'retake', { speed: RUN_SPEED });
        k++;
      }
    }
  }

  // ------------------------------------------------------------------ high-level AI per tick
  think() {
    // attackers: execute timing
    if (!this.executed && this.t >= this.execT && this.stratType !== 'rush') {
      if (this.stratType === 'fake' && this.fakeSite) {
        // show utility at the fake site first
        const faker = this.ps.find((p) => p.alive && p.side === 'atk' && p.group === 1 && ((p.util.smoke ?? 0) > 0 || (p.util.flash ?? 0) > 0 || (p.util.molly ?? 0) > 0));
        const spots = this.tac.smokeSpots[this.fakeSite];
        if (faker && spots.length && !(this as { faked?: boolean }).faked) {
          (this as { faked?: boolean }).faked = true;
          const nd = this.m.nodes[spots[0]];
          const kind: UtilKind = (faker.util.smoke ?? 0) > 0 ? 'smoke' : (faker.util.molly ?? 0) > 0 ? 'molly' : 'flash';
          (this as { faking?: boolean }).faking = true;
          this.throwUtil(faker, kind, nd.x, nd.y);
          (this as { faking?: boolean }).faking = false;
          // the defence learns of it by hearing it (processSounds), not by being told
          this.emit({ t: this.t, k: 'call', side: 'atk', c: 'fake', site: this.fakeSite });
          this.execT = this.t + this.rng.range(6, 10);
          return;
        }
      }
      // the shot-caller's read: what the team has seen of the defence decides where the go goes
      const igl = this.inp.atk.igl;
      let s: 'A' | 'B' = this.site;
      let readChance = this.stratType === 'default' ? igl / 100 : clamp((igl - 30) / 55, 0, 0.95);
      if (this.as === 'reads') readChance = clamp(readChance * (1 + ST.rSwitch * this.qa), 0, 0.97);
      else if (this.as === 'structure') readChance *= 1 - ST.sNoRead * this.qa;
      else if (this.as === 'tempo') readChance *= 1 - 0.5 * this.qa;
      if (this.rng.chance(readChance)) {
        // reads also count the defence's utility already burnt on each site
        const burnt = this.as === 'reads' ? ST.rUtilRead * this.qa : 0;
        const nA = this.defNear('A') - burnt * this.stallBy.A, nB = this.defNear('B') - burnt * this.stallBy.B;
        if (Math.abs(nA - nB) >= (this.as === 'reads' ? 1 - ST.rFine * this.qa : 1)) s = nA < nB ? 'A' : 'B';
      }
      if (s !== this.site) { this.calls.push(`atk:read:${s}`); this.sc.readSwitch = true; }
      this.goExecute(s);
    }
    if (this.stratType === 'rush' && !this.executed) {
      this.executed = true;
      this.emit({ t: this.t, k: 'call', side: 'atk', c: 'rush', site: this.site });
    }
    // late round: everyone goes
    if (this.plantedAt < 0 && this.t > 78 && !(this as { lateGo?: boolean }).lateGo) {
      (this as { lateGo?: boolean }).lateGo = true;
      for (const p of this.ps) {
        if (!p.alive || p.side !== 'atk' || p.target >= 0 || p.fetching) continue;
        const carrier = p.spikeCarrier;
        const plant = this.m.plant[this.site].reduce((b, x) => this.dist(p.node, x) < this.dist(p.node, b) ? x : b, this.m.plant[this.site][0]);
        this.setPath(p, carrier ? plant : this.rng.pick(this.tac.siteEntryHolds[this.site]), 'exec', { speed: RUN_SPEED });
      }
      if (this.spikeNode >= 0) this.assignFetch();
    }
    // defenders: rotation on threat
    if (this.plantedAt < 0) {
      for (const s of ['A', 'B'] as const) {
        const thr = this.defThreat[s] + this.sawSite[s] * 0.8;
        const igl = this.inp.def.igl;
        let need = 2.2 + igl / 40;  // good callers wait for real info
        if (this.ds === 'structure') need *= 1 + ST.sRotSlow * this.qd;
        else if (this.ds === 'reads') need = Math.max(1.2, need - ST.rRotFast * this.qd);
        if (thr >= need && this.defRotatedTo !== s && this.pendingRotate !== s) {
          this.pendingRotate = s;
          this.defRotateAt = this.t + (0.8 + (100 - igl) * T.rotateDelayPerIgl + Math.abs(this.rng.normal()) * 0.8) * (this.ds === 'reads' ? 1 - 0.5 * this.qd : 1);
        }
      }
      if (this.pendingRotate && this.t >= this.defRotateAt) { this.defRotate(this.pendingRotate, 'rotate'); this.pendingRotate = null; }
      // decay info
      this.defThreat.A *= 0.995; this.defThreat.B *= 0.995;
    }
    // structure: anchors burn the choke as soon as attackers are heard close to it
    if ((this.ds === 'structure' || this.inp.def.holdFor) && this.plantedAt < 0) this.stallCheck();
    // reads: a caller who saw the team group up for an execute hits the group before it goes
    if (this.ds === 'reads' && this.plantedAt < 0 && !this.executed) this.readExecCheck();
    // defenders: delay utility on first contact at a door
    // (molly/smoke the door they see attackers coming through)
    for (const p of this.ps) {
      if (!p.alive || p.side !== 'def' || p.target < 0) continue;
      if ((p as P & { stall?: string }).stall) continue;
      const q = this.ps[p.target];
      if (!q.alive) continue;
      if ((p.util.molly ?? 0) > 0 && this.plantedAt < 0 && this.rng.chance(0.08)) {
        const nd = this.m.nodes[q.node];
        this.throwUtil(p, 'molly', nd.x, nd.y);
      }
    }
    // your own player: save a lost round, and the clutch
    for (const p of this.ps) {
      if (!p.alive || !p.inp.plan) continue;
      const mine = this.aliveOf(p.side), theirs = this.aliveOf(p.side === 'atk' ? 'def' : 'atk');
      const pp = p as P & { saved?: boolean; clutchOn?: boolean };
      if (p.inp.plan.priority === 'round' && p.side === 'atk' && this.plantedAt < 0 && this.t > 72 && mine === 1 && theirs >= 3 && !pp.saved) {
        pp.saved = true; p.path = []; p.task = 'hold'; this.planSave = p.i;
      }
      if (mine === 1 && theirs >= 2 && !pp.clutchOn && !pp.saved) {
        pp.clutchOn = true;
        this.clutchT = this.t; this.clutchP = p.i;
        const mode = p.inp.clutch ?? (p.inp.plan.risk === 'aggressive' ? 'fight' : p.inp.plan.risk === 'safe' ? 'time' : theirs <= 2 ? 'fight' : 'time');
        this.clutchMode = mode;
        if (mode === 'fight') {
          const near = this.ps.filter((q) => q.alive && q.side !== p.side).sort((a, b) => this.dist(p.node, a.node) - this.dist(p.node, b.node))[0];
          if (near && p.target < 0 && !p.spikeCarrier && p.defusing < 0) this.setPath(p, near.moving ? near.to : near.node, 'hunt', { speed: WALK_SPEED });
        } else if (p.side === 'atk' && this.plantedAt >= 0 && p.target < 0) { p.path = []; p.task = 'hold'; }
        else if (p.side === 'def' && this.plantedAt < 0 && p.target < 0) { p.path = []; p.task = 'hold'; }
      }
    }
    // hunt: when the round is decided by numbers, survivors seek the last enemies
    const aA = this.aliveOf('atk'), dA = this.aliveOf('def');
    if (this.plantedAt < 0 && aA > 0 && dA > 0 && this.t > 30 && dA >= aA + 2 && !(this as { hunt?: boolean }).hunt && this.rng.chance(0.02)) {
      (this as { hunt?: boolean }).hunt = true;
      const prey = this.ps.find((p) => p.alive && p.side === 'atk')!;
      for (const p of this.ps) if (p.alive && p.side === 'def' && p.target < 0 && this.rng.chance(0.5)) this.setPath(p, prey.moving ? prey.to : prey.node, 'hunt', { speed: WALK_SPEED });
    }
    // entry flash checks
    for (const p of this.ps) if (p.alive && !p.moving && p.task === 'exec' && p.path.length && this.t >= p.waitUntil - 0.05 && !(p as P & { flashed?: boolean }).flashed) {
      if (this.m.nodes[p.path[0]].door) { (p as P & { flashed?: boolean }).flashed = true; this.entryFlash(p); }
    }
  }

  /** Held stall utility: when an attacker is close to a site's door, the anchor holding a molly
   *  burns that door. Thrown at whatever comes first, so a fake or a default poke can bait it. */
  stallCheck() {
    for (const p of this.ps) {
      const site = (p as P & { stall?: 'A' | 'B' }).stall;
      if (!site || !p.alive || !((p.util.molly ?? 0) > 0) || (p as P & { stallAt?: number }).stallAt !== undefined) continue;
      // one fire at a time on a site: the next anchor keeps theirs until this one burns out
      if (ST.sChain && this.stallLive[site] > this.t) continue;
      let best: { door: number; d: number } | null = null;
      for (const q of this.ps) {
        if (!q.alive || q.side !== 'atk' || this.tac.inSite[site][q.node]) continue;
        const ds = this.tac.distToSite[site][q.node];
        if (ds > ST.sStallFar) continue;
        // a push on its way in: the anchor has to hear it (running is loud, walking is not) or see it
        const pushing = q.task === 'exec' && q.path.length > 0;
        const seen = q.revealedUntil > this.t || this.ps.some((d) => d.alive && d.side === 'def' && d.target === q.i);
        const heard = this.t - p.heardPush <= SND.heardFor;
        let door = -1, dd = Infinity;
        for (const ln of this.tac.lanes[site]) { const d = this.m.dist[q.node * this.n + ln.door]; if (d < dd) { dd = d; door = ln.door; } }
        if (SND.on ? !((heard || seen) && dd < ST.sStallFar) : !(dd < ST.sStallDist || ((pushing || seen) && dd < ST.sStallFar))) continue;
        // burn the way they are coming: a node a few steps ahead on their path, else the door
        let aim = door;
        if (pushing) for (const nd of q.path) { const d = this.dist(q.node, nd); if (d >= ST.sLead || nd === door) { aim = nd; break; } }
        if (!best || dd < best.d) best = { door: aim, d: dd };
      }
      if (!best) continue;
      const door = best.door;
      const react = ST.sStallReact + (1 - this.qd) * 1.5 + this.rng.range(0, 0.4);
      (p as P & { stallAt?: number }).stallAt = this.t + react;
      this.stallLive[site] = this.t + react + ST.sDur * 0.8;
      this.schedule(this.t + react, () => {
        if (!p.alive || this.plantedAt >= 0) return;
        const nd = this.m.nodes[door];
        const u = this.throwUtil(p, 'molly', nd.x, nd.y, { dur: ST.sDur });
        if (u) {
          u.stall = true; u.hitBy = new Set(); this.sc.stallThrown++; this.stallBy[site]++;
          // the rehearsed answer: util on the choke, then everyone rotates to it
          this.defThreat[site] += ST.sCall * this.qd;
          this.emit({ t: this.t, k: 'call', side: 'def', c: 'stall', site });
        }
      });
    }
  }

  antiExecDone = { A: false, B: false };
  /** Reads: attackers waiting together at a site's stage are a tell. The caller throws what the
   *  team has onto the group (a lineup, no sight needed) and pulls the team toward that site. */
  readExecCheck() {
    for (const s of ['A', 'B'] as const) {
      if (this.antiExecDone[s]) continue;
      const group = this.ps.filter((q) => q.alive && q.side === 'atk' && !q.moving && q.task === 'stage' && this.tac.distToSite[s][q.node] < ST.rGroupDist && !this.tac.inSite[s][q.node]);
      if (group.length < ST.rGroupMin) continue;
      // the tell is what was heard: a group that walked in quietly is not read
      if (SND.on && [...this.heardGroup[s].entries()].filter(([id, t]) => this.t - t <= SND.groupFor && group.some((q) => q.i === id)).length < ST.rGroupMin) continue;
      // hearing a group is not knowing: the better the read of this attack, the likelier the call
      const mem = this.inp.def.memory;
      const pred = s === 'A' ? mem.oppSiteHits.A - mem.oppSiteHits.B : mem.oppSiteHits.B - mem.oppSiteHits.A;
      const chance = ST.rExecAlways ? 1 : this.qd * clamp(0.7 + pred * 0.2, 0.4, 1) * clamp(this.inp.def.igl / 60, 0.5, 1.2);
      this.antiExecDone[s] = true;
      if (!this.rng.chance(chance)) continue;
      const cx = group.reduce((a, q) => a + this.m.nodes[q.node].x, 0) / group.length, cy = group.reduce((a, q) => a + this.m.nodes[q.node].y, 0) / group.length;
      let thrown = 0;
      for (const d of this.ps) {
        if (!d.alive || d.side !== 'def' || thrown >= ST.rExecN) continue;
        const kind: UtilKind | null = (d.util.molly ?? 0) > 0 ? 'molly' : (d.util.flash ?? 0) > 0 && this.dist(d.node, group[0].node) < 22 ? 'flash' : null;
        if (!kind) continue;
        this.schedule(this.t + 0.4 + this.rng.range(0, 0.6), () => {
          if (!d.alive || this.executed) return;
          if (this.throwUtil(d, kind, cx, cy)) {
            this.sc.antiExec++;
            // a scripted execute that gets hit before it goes has to reset: the timing is gone
            if (this.as === 'structure') this.execT = Math.max(this.execT, this.t + ST.rReset * (0.5 + 0.5 * this.qd));
          }
        });
        thrown++;
      }
      this.defThreat[s] += ST.rExecCall;
      this.emit({ t: this.t, k: 'call', side: 'def', c: 'read', site: s });
      this.calls.push(`def:read:${s}`);
    }
  }

  /** Defenders actually set up on or near a site (what lurks, default spreads and sound tell a caller). */
  defNear(s: 'A' | 'B'): number {
    let c = 0;
    for (const p of this.ps) if (p.alive && p.side === 'def' && (this.tac.inSite[s][p.node] || this.tac.distToSite[s][p.node] < 7)) c++;
    return c;
  }

  defSeenNear(s: 'A' | 'B'): number {
    let c = 0;
    for (const p of this.ps) if (p.alive && p.side === 'def' && (this.tac.inSite[s][p.node] || this.tac.distToSite[s][p.node] < 6)) {
      // only counts if an attacker could see them
      if (this.ps.some((q) => q.alive && q.side === 'atk' && this.m.sight[q.node * this.n + p.node])) c++;
    }
    return c + (this.inp.atk.memory.oppStack[s] * 0.3);
  }

  finishPerc(): PercCounts {
    // a death is traded when the killer dies to the victim's side within 3 seconds
    for (const k of this.kills) {
      if (k.util) continue;
      const traded = this.kills.some((x) => x.victim === k.killer && x.t > k.t && x.t - k.t <= 3);
      if (!traded) this.perc.untraded[this.ps[k.victim].side === 'atk' ? 0 : 1]++;
    }
    // a fake that pulled the rotation is remembered for the rest of the map
    if (this.stratType === 'fake' && this.fakeSite && (this as { rotatedToFake?: boolean }).rotatedToFake) {
      const mem = this.inp.def.memory; mem.fakesBitten = (mem.fakesBitten ?? 0) + 1;
    }
    return this.perc;
  }

  finish(winner: Side, reason: RoundResult['reason']) {
    if (this.result) return;
    this.emit({ t: this.t, k: 'end', winner, reason });
    const survivors = this.ps.filter((p) => p.alive).map((p) => p.i);
    // clutch: last alive on the winning side facing 2+ at some point
    let clutch: RoundResult['clutch'] = null;
    for (const side of ['atk', 'def'] as Side[]) {
      // find the moment a side dropped to one player
      let alive = 5, foes = 5, cp = -1, vs = 0;
      for (const k of this.kills) {
        if (this.ps[k.victim].side === side) alive--; else foes--;
        if (alive === 1 && cp < 0 && foes >= 2) { cp = this.ps.find((p) => p.side === side && (p.alive || this.kills.findIndex((x) => x.victim === p.i) > this.kills.indexOf(k)))?.i ?? -1; vs = foes; }
      }
      if (cp >= 0) clutch = { p: cp, vs, won: winner === side };
    }
    const hit = this.plantedAt >= 0 ? this.site : (this.executed ? this.site : null);
    if (hit) {
      const other = hit === 'A' ? 'B' : 'A';
      this.sc.baited = this.stallBy[other];
      this.sc.stackHit = this.setupCount[hit] >= 3;
      this.sc.stackDodged = this.setupCount[hit] <= 1;
    }
    this.result = {
      styles: [this.as, this.ds], sc: this.sc,
      lurkers: this.ps.filter((p) => p.group === 2).map((p) => p.i), planSave: this.planSave, clutchT: this.clutchT, clutchP: this.clutchP, clutchMode: this.clutchMode,
      winner, reason, duration: this.t, opening: this.opening, site: hit, setup: this.setup, plays: [this.atkPlay?.id ?? null, this.defPlay?.id ?? null],
      kills: this.kills, planted: this.plantedAt >= 0, planter: this.planter, defuser: this.defuser, survivors, clutch,
      events: this.ev, calls: this.calls, firstContactT: this.firstContactT, perc: this.finishPerc(), plantT: this.plantedAt,
      utilThrown: this.ps.map((p) => p.utilThrown), utilUseful: this.ps.map((p) => p.utilUseful),
    };
  }

  // ------------------------------------------------------------------ run
  run(): RoundResult {
    const { atk, def } = this.inp;
    const mk = (inp: SimPlayerIn, side: Side, team: TeamIn, i: number, node: number): P => ({
      i, side, inp, team, alive: true, hp: 100 + 0, node, moving: false, from: node, to: node, t0: 0, t1: 0, dash: false,
      path: [], speed: RUN_SPEED, waitUntil: 0, task: 'spawn', face: side === 'atk' ? -Math.PI / 2 : Math.PI / 2, watch: -1,
      target: -1, fireAt: Infinity, blindUntil: 0, revealedUntil: 0, stunUntil: 0, lastKillT: -10, lastVictimNode: -1, group: 0,
      util: { ...inp.util }, dmgFrom: new Map(), flashedBy: -1, flashedUntil: 0, planting: -1, defusing: -1, spikeCarrier: false,
      utilThrown: 0, utilUseful: 0, firstDuelDone: false, resume: null, fetching: false,
      checkDir: 0, checkUntil: -1, lastNoise: -10, revertAt: -1, heardPush: -10,
    });
    const aSp = this.rng.shuffle([...this.m.spawnA]), dSp = this.rng.shuffle([...this.m.spawnD]);
    atk.players.forEach((p, k) => this.ps.push(mk(p, 'atk', atk, k, aSp[k % aSp.length])));
    def.players.forEach((p, k) => this.ps.push(mk(p, 'def', def, 5 + k, dSp[k % dSp.length])));
    for (const p of this.ps) this.emit({ t: 0, k: 'spawn', p: p.i, node: p.node, face: p.face });
    this.chooseOpening();
    this.planAttack();
    this.earlySmokes();
    if (this.as === 'structure' && (this.stratType === 'exec' || this.stratType === 'split') && this.rng.chance(ST.sClear * this.qa)) this.schedule(Math.max(1, this.execT - this.rng.range(3, 5)), () => this.clearForward());
    this.planDefense();
    const maxT = ROUND_TIME + SPIKE_TIME + 5;
    while (!this.result && this.t < maxT) {
      this.t = Math.round((this.t + DT) * 1000) / 1000;
      this.fire();
      this.runScheduled();
      this.tickUtils();
      this.movePlayers();
      this.processSounds();
      this.revertFaces();
      this.holderGlances();
      this.acquire();
      this.spikeLogic();
      this.think();
      this.retakeLogic();
      const aA = this.aliveOf('atk'), dA = this.aliveOf('def');
      if (!this.result) {
        if (aA === 0 && this.plantedAt < 0) this.finish('def', 'elim');
        else if (dA === 0) this.finish('atk', 'elim');
        else if (this.plantedAt < 0 && this.t >= ROUND_TIME) this.finish('def', 'time');
        else if (aA === 0 && this.plantedAt >= 0) {
          // attackers dead but spike down: defenders must still defuse; ensure someone goes
          for (const p of this.ps) if (p.alive && p.side === 'def' && p.defusing < 0 && !p.path.length && p.node !== this.plantNode) this.setPath(p, this.plantNode, 'defuse', { speed: RUN_SPEED });
        }
      }
    }
    if (!this.result) this.finish(this.plantedAt >= 0 ? 'atk' : 'def', this.plantedAt >= 0 ? 'spike' : 'time');
    if (this.log) this.normalizeLog();
    return this.result!;
  }

  normalizeLog() {
    // stable sort by time; keep strictly increasing times with microscopic nudges
    const idx = this.ev.map((e, i) => ({ e, i }));
    idx.sort((a, b) => a.e.t - b.e.t || a.i - b.i);
    let last = -1;
    const r6 = (x: number) => Math.round(x * 1e6) / 1e6;   // microsecond times: the same order, a much smaller save
    this.ev = idx.map(({ e }) => {
      let t = r6(e.t);
      if (t <= last) t = r6(last + 1e-6);
      last = t;
      const out = (t !== e.t ? { ...e, t } : e) as RoundEvent & { t1?: number; until?: number };
      if (out.k === 'move') return { ...out, t1: r6(out.t1!) } as RoundEvent;
      if (out.k === 'blind') return { ...out, until: r6(out.until!) } as RoundEvent;
      return out;
    });
    this.result!.events = this.ev;
  }
}

export function simulateRound(inp: RoundInput): RoundResult {
  return new RoundSim(inp).run();
}
