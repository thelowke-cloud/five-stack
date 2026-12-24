// Playstyles: the triangle, roster fit, playbook familiarity, tendency profiles, compact match
// records and what a VOD review can estimate from them. The round sim (round.ts) plays the styles;
// nothing here changes a result directly.
import { Rng, clamp } from './rng';
import { STYLE_IDS, type StyleBlend, type StyleId, type StyleIn } from './round';
import type { Player, Org } from './types';
import { MAP_IDS } from './maps/maps';
import { leanBlend } from './regions';

export { STYLE_IDS };
export type { StyleBlend, StyleId };
export const STYLE_NAME: Record<StyleId, string> = { tempo: 'Tempo', structure: 'Structure', reads: 'Reads' };
/** Each style beats one other: structure > tempo > reads > structure. */
export const BEATS: Record<StyleId, StyleId> = { structure: 'tempo', tempo: 'reads', reads: 'structure' };
export const BEATEN_BY: Record<StyleId, StyleId> = { tempo: 'structure', reads: 'tempo', structure: 'reads' };
export const BEAT_LINE: Record<StyleId, string> = { structure: 'Utility stops rushes.', tempo: 'Speed gives no time to read.', reads: 'Reads beat scripts.' };
export const STYLE_HOW: Record<StyleId, string> = {
  tempo: 'Fast hits, entry duelists and trades. Pushes forward on defence.',
  structure: 'Rehearsed executes with synced utility. Anchors hold the chokes on defence.',
  reads: 'Loose defaults, lurks and late calls. Rotates and stacks on what it sees.',
};

export function pure(s: StyleId): StyleBlend { return { tempo: s === 'tempo' ? 1 : 0, structure: s === 'structure' ? 1 : 0, reads: s === 'reads' ? 1 : 0 }; }
export function norm(b: StyleBlend): StyleBlend {
  const t = Math.max(1e-6, b.tempo + b.structure + b.reads);
  return { tempo: Math.max(0, b.tempo) / t, structure: Math.max(0, b.structure) / t, reads: Math.max(0, b.reads) / t };
}
export function mainStyle(b: StyleBlend): StyleId { return STYLE_IDS.reduce((a, k) => (b[k] > b[a] ? k : a), 'tempo' as StyleId); }
/** "Tempo", "Structure-Reads blend", "Balanced". */
export function blendName(b: StyleBlend): string {
  const s = [...STYLE_IDS].sort((x, y) => b[y] - b[x]);
  if (b[s[0]] >= 0.6) return STYLE_NAME[s[0]];
  if (b[s[0]] < 0.45 && b[s[2]] > 0.2) return 'Balanced';
  return `${STYLE_NAME[s[0]]}-${STYLE_NAME[s[1]]}`;
}

// ------------------------------------------------------------------------------- roster fit
const z = (v: number) => clamp((v - 30) / 55, 0, 1);
/** How well a player suits each style, 0..1, from stats, role and traits. */
export function playerFit(p: Player): StyleBlend {
  const s = p.stats, t = new Set(p.traits);
  const flex = new Set(p.agents.filter((a) => a.prof >= 0.5).map((a) => a.agent)).size >= 3 ? 1 : 0;
  const tr = (ids: string[]) => Math.min(1, ids.filter((x) => t.has(x)).length * 0.5);
  return {
    tempo: clamp(0.5 * z(s.aim) + 0.15 * z(s.comms) + 0.15 * (p.role === 'duelist' ? 1 : 0.3) + 0.2 * tr(['entry_king', 'fearless', 'attack_minded', 'frontrunner', 'smurf']) - 0.1 * tr(['patient', 'baiter']), 0, 1),
    structure: clamp(0.45 * z(s.util) + 0.25 * z(s.comms) + 0.15 * z(s.cons) + 0.15 * (p.role === 'controller' || p.role === 'sentinel' ? 1 : 0.3) + 0.15 * tr(['util_nerd', 'metronome', 'anchor', 'patient']) - 0.1 * tr(['hot_head', 'streaky']), 0, 1),
    reads: clamp(0.45 * z(s.sense) + 0.2 * z(s.clutch) + 0.15 * flex + 0.1 * (p.role === 'initiator' ? 1 : 0.4) + 0.15 * tr(['lurker', 'info_hoarder', 'quiet_genius', 'clutch_gene', 'calm_voice']), 0, 1),
  };
}
/** Team fit: average player fit plus what the team as a whole brings (role coverage, the caller). */
export function teamFit(players: Player[], iglId: string | null): StyleBlend {
  if (!players.length) return { tempo: 0, structure: 0, reads: 0 };
  const fits = players.map(playerFit);
  const avg = (k: StyleId) => fits.reduce((a, f) => a + f[k], 0) / fits.length;
  const roles = new Set(players.map((p) => p.role));
  const igl = players.find((p) => p.id === iglId);
  const iglQ = igl ? z((igl.stats.sense + igl.stats.comms) / 2) : 0;
  const entries = players.filter((p) => p.role === 'duelist' || p.traits.includes('entry_king')).length;
  return {
    tempo: clamp(avg('tempo') * 0.85 + Math.min(2, entries) * 0.075, 0, 1),
    structure: clamp(avg('structure') * 0.85 + (roles.has('controller') ? 0.08 : -0.1) + (roles.has('sentinel') ? 0.07 : -0.05), 0, 1),
    reads: clamp(avg('reads') * 0.75 + iglQ * 0.25, 0, 1),
  };
}

// ------------------------------------------------------------------------------- playbook
export interface PlayState {
  blend: StyleBlend;               // what the team sets out to play
  fam: StyleBlend;                 // playbook familiarity per style 0..1
  prof: Profile;                   // the real tendencies the sim plays from
  recs: PlayRec[];                 // compact records of what they played (last 10 matches)
  lossesTo: StyleBlend;            // recent losses to each style (drift trigger)
  adapt: boolean;                  // changes style between maps and studies opponents
  rk?: string;                     // starting five when last checked (roster-change drift)
}
export interface Profile {
  blend: StyleBlend;
  siteA: Record<string, number>;   // share of attack rounds into A, per map
  fav: Record<string, 'A' | 'B'>;  // favourite execute site per map
  pace: number;                    // -1 slow .. 1 fast
  pistolA: number;                 // share of attack pistols into A
  save: number;                    // eco discipline 0..1
  lurker: string | null;           // player id who takes the lurks
  v: number;                       // version: bumps when the profile drifts
  week: number;                    // week of the last drift
}
/** One map a team played: enough to estimate its tendencies, nothing more. */
export interface PlayRec {
  id: string;                      // match id
  w: number;                       // week
  o: string;                       // opponent org id
  m: string;                       // map
  r: number;                       // attack rounds
  st: [number, number, number];    // attack rounds per style (tempo, structure, reads)
  a: number;                       // attack rounds that went to A
  h: number;                       // attack rounds that went to a site
  p: 0 | 1 | 2;                    // attack pistol: none seen, A, B
  e: number;                       // eco (saved) rounds
  x: number;                       // average time to first contact on attack (s)
  sc?: boolean;                    // a scrim
  pl?: string;                     // plays run, both sides: "libraryIndex:rounds,..." (plays.ts libraryOf(map))
}
export const RECS_MATCHES = 10;    // keep each team's last 10 matches
export const RECS_HARD_CAP = 24;   // never more than 24 map records per team (bo3s)

/** Tier style fields: low tiers rush, the middle runs set plays, the top mixes and adapts. */
export function tierBlend(tier: string, rng: Rng): StyleBlend {
  const jitter = () => rng.range(0, 0.25);
  if (tier === 'open' || tier === 'intermediate' || tier === 'amateur') return norm({ tempo: 0.7 + jitter(), structure: 0.1 + jitter() * 0.5, reads: 0.1 + jitter() * 0.5 });
  if (tier === 'advanced' || tier === 'elite' || tier === 'contender') return norm({ tempo: 0.15 + jitter() * 0.6, structure: 0.65 + jitter(), reads: 0.15 + jitter() * 0.6 });
  const main = rng.pick(STYLE_IDS);
  const b = { tempo: 0.2 + jitter(), structure: 0.2 + jitter(), reads: 0.2 + jitter() };
  b[main] += 0.35;
  return norm(b);
}
export function adaptiveTier(tier: string): boolean { return tier === 'invite' || tier === 'challengers' || tier === 'circuit'; }

export function newProfile(blend: StyleBlend, rng: Rng, roster: Player[], week: number): Profile {
  const siteA: Record<string, number> = {}, fav: Record<string, 'A' | 'B'> = {};
  for (const m of MAP_IDS) { siteA[m] = clamp(0.5 + rng.gauss(0, 0.2), 0.15, 0.85); fav[m] = siteA[m] >= 0.5 ? 'A' : 'B'; }
  const lurkCand = roster.filter((p) => p.traits.includes('lurker'));
  const lurker = (lurkCand[0] ?? [...roster].sort((a, b) => playerFit(b).reads - playerFit(a).reads)[0])?.id ?? null;
  return {
    blend: { ...blend }, siteA, fav, pace: clamp(blend.tempo - blend.reads * 0.6 + rng.gauss(0, 0.2), -1, 1),
    pistolA: clamp(0.5 + rng.gauss(0, 0.3), 0.05, 0.95), save: clamp(0.4 + blend.structure * 0.4 + rng.gauss(0, 0.12), 0.1, 0.95), lurker, v: 1, week,
  };
}

export function initPlay(org: Org, roster: Player[], rng: Rng, week: number): PlayState {
  const blend = org.isUser ? tierBlend(org.tier, rng) : leanBlend(tierBlend(org.tier, rng), org.region, org.tier);   // round 6
  const fam = { tempo: 0.3 + 0.5 * blend.tempo, structure: 0.3 + 0.5 * blend.structure, reads: 0.3 + 0.5 * blend.reads };
  return { blend, fam, prof: newProfile(blend, rng, roster, week), recs: [], lossesTo: { tempo: 0, structure: 0, reads: 0 }, adapt: adaptiveTier(org.tier) };
}

/** Execution quality per style: roster fit times playbook familiarity. */
export function styleQ(fit: StyleBlend, fam: StyleBlend): StyleBlend {
  const q = (k: StyleId) => clamp((0.25 + 0.75 * fit[k]) * (0.55 + 0.45 * fam[k]), 0.05, 1);
  return { tempo: q('tempo'), structure: q('structure'), reads: q('reads') };
}
/** What the round sim gets: the blend it plays and how well it executes each style. */
export function styleInput(blend: StyleBlend, fit: StyleBlend, fam: StyleBlend, mult = 1): StyleIn {
  const q = styleQ(fit, fam);
  const by = { tempo: q.tempo * mult, structure: q.structure * mult, reads: q.reads * mult };
  return { blend: norm(blend), q: STYLE_IDS.reduce((a, k) => a + blend[k] * by[k], 0), qBy: by };
}

/** Matchup edge of A over B in [-1, 1]: how often A's style beats B's, weighted by execution. */
export function matchupEdge(a: StyleBlend, qa: StyleBlend, b: StyleBlend, qb: StyleBlend): number {
  let e = 0;
  for (const x of STYLE_IDS) for (const y of STYLE_IDS) {
    if (x === y) continue;
    const sign = BEATS[x] === y ? 1 : -1;
    e += sign * a[x] * b[y] * Math.sqrt(qa[x] * qb[y]);
  }
  return e;
}

/** The pre-match line: "They play Tempo. Your Structure counters it." */
export function matchupLine(mine: StyleBlend, theirs: StyleBlend, known: boolean): string {
  if (!known) return 'Their style is unknown. A review would show it.';
  const tm = mainStyle(theirs), mm = mainStyle(mine);
  const their = theirs[tm] >= 0.5 ? STYLE_NAME[tm] : blendName(theirs);
  if (BEATS[mm] === tm && mine[mm] >= 0.45) return `They play ${their}. Your ${STYLE_NAME[mm]} counters it.`;
  if (BEATS[tm] === mm && theirs[tm] >= 0.45) return `They play ${their}. It counters your ${STYLE_NAME[mm]}.`;
  if (tm === mm) return `They play ${their}, the same as you.`;
  return `They play ${their}. Neither side has the edge on style.`;
}

// ------------------------------------------------------------------------------- familiarity
/** Playbook familiarity grows with use; the unused styles fade slowly. */
export function practise(ps: PlayState, share: StyleBlend, amount: number) {
  for (const k of STYLE_IDS) ps.fam[k] = clamp(ps.fam[k] + amount * share[k] - 0.004 * (1 - share[k]), 0.1, 1);
}
/** Changing the blend costs familiarity across the board: new habits interfere with old ones. */
export function setBlend(ps: PlayState, b: StyleBlend) {
  const nb = norm(b);
  const moved = STYLE_IDS.reduce((a, k) => a + Math.abs(nb[k] - ps.blend[k]), 0) / 2;
  if (moved > 0.1) for (const k of STYLE_IDS) ps.fam[k] = clamp(ps.fam[k] - moved * 0.12, 0.1, 1);
  ps.blend = nb;
  ps.prof.blend = { ...nb };
}

/** Profiles drift after a patch, a roster change, or repeated losses to the same counter. */
export function driftProfile(ps: PlayState, rng: Rng, week: number, reason: 'patch' | 'roster' | 'counter', roster: Player[]) {
  const p = ps.prof;
  if (reason === 'counter' && ps.adapt !== undefined) {
    const worst = mainStyle(ps.lossesTo);
    // move toward the style that beats what keeps beating them
    const answer = BEATEN_BY[worst];
    const b = { ...ps.blend }; b[answer] += 0.3;
    setBlend(ps, b);
    ps.lossesTo = { tempo: 0, structure: 0, reads: 0 };
  }
  for (const m of MAP_IDS) { p.siteA[m] = clamp(p.siteA[m] + rng.gauss(0, reason === 'patch' ? 0.15 : 0.22), 0.15, 0.85); p.fav[m] = p.siteA[m] >= 0.5 ? 'A' : 'B'; }
  p.pistolA = clamp(p.pistolA + rng.gauss(0, 0.3), 0.05, 0.95);
  p.pace = clamp(p.pace + rng.gauss(0, 0.25), -1, 1);
  if (reason === 'roster') p.lurker = (roster.find((x) => x.traits.includes('lurker')) ?? [...roster].sort((a, b) => playerFit(b).reads - playerFit(a).reads)[0])?.id ?? null;
  p.v++; p.week = week;
}

// ------------------------------------------------------------------------------- records
export function pushRec(ps: PlayState, rec: PlayRec) {
  ps.recs.push(rec);
  // keep the last RECS_MATCHES distinct matches, and never more than the hard cap
  const ids: string[] = [];
  for (let i = ps.recs.length - 1; i >= 0; i--) if (!ids.includes(ps.recs[i].id)) ids.push(ps.recs[i].id);
  const keep = new Set(ids.slice(0, RECS_MATCHES));
  ps.recs = ps.recs.filter((r) => keep.has(r.id)).slice(-RECS_HARD_CAP);
}

/** Fast-model record: samples a map from the same profile the full sim plays from. */
export function sampleRec(prof: Profile, id: string, week: number, opp: string, map: string, atkRounds: number, rng: Rng, ecoRate = 0.18): PlayRec {
  const st: [number, number, number] = [0, 0, 0];
  let a = 0, h = 0, e = 0, x = 0;
  for (let i = 0; i < atkRounds; i++) {
    const s = rng.weighted([0, 1, 2], [prof.blend.tempo, prof.blend.structure, prof.blend.reads]);
    st[s]++;
    if (rng.chance(0.93)) { h++; if (rng.chance(prof.siteA[map] ?? 0.5)) a++; }
    if (rng.chance(ecoRate * (0.6 + prof.save * 0.8))) e++;
    x += [12, 19, 23][s] + rng.gauss(0, 3) - prof.pace * 2;
  }
  return { id, w: week, o: opp, m: map, r: atkRounds, st, a, h, p: rng.chance(prof.pistolA) ? 1 : 2, e, x: Math.round(x / Math.max(1, atkRounds) * 10) / 10 };
}

// ------------------------------------------------------------------------------- VOD review
export interface Range { lo: number; hi: number; mid: number; n: number }
export interface Estimate {
  games: number;
  style: Record<StyleId, Range>;   // share of attack rounds in each style
  siteA: Range;                    // all maps
  siteAByMap: Record<string, Range>;
  pistolA: Range;
  save: Range;
  pace: { lo: number; hi: number } | null; // time to first contact on attack
}
/** Ranges from the records a team has reviewed. Recent games weigh more; more games narrow it.
 *  Never reads the hidden profile. z = 1.64 (a 90% band). */
export function estimate(recs: PlayRec[], now: number, analyst = 0): Estimate {
  const sorted = [...recs].sort((a, b) => b.w - a.w);
  const wOf = (i: number) => Math.pow(0.82, i);
  const zz = 1.64 - analyst * 0.2; // a good analyst reads the same footage more precisely
  const prop = (get: (r: PlayRec) => [number, number]): Range => {
    let k = 0, n = 0, ne = 0;
    sorted.forEach((r, i) => { const [x, m] = get(r); k += x * wOf(i); n += m * wOf(i); ne += m * wOf(i) * wOf(i); });
    const nEff = n > 0 ? (n * n) / Math.max(1e-9, ne) : 0;
    // games are clustered (a map is not 12 independent rounds): count a map as about 4 rounds' worth
    const nInfo = Math.min(nEff, sorted.length * 4) + 2;
    const p = (k + 1) / (n + 2);
    const half = zz * Math.sqrt(p * (1 - p) / nInfo) + 0.03;
    return { lo: clamp(p - half, 0, 1), hi: clamp(p + half, 0, 1), mid: p, n: sorted.length };
  };
  const style = {} as Record<StyleId, Range>;
  STYLE_IDS.forEach((s, j) => { style[s] = prop((r) => [r.st[j], r.r]); });
  const siteAByMap: Record<string, Range> = {};
  for (const m of new Set(sorted.map((r) => r.m))) siteAByMap[m] = prop((r) => (r.m === m ? [r.a, r.h] : [0, 0]));
  const xs = sorted.map((r) => r.x);
  const mx = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  const sd = xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mx) ** 2, 0) / (xs.length - 1)) : 4;
  void now;
  return {
    games: sorted.length, style, siteA: prop((r) => [r.a, r.h]), siteAByMap,
    pistolA: prop((r) => (r.p ? [r.p === 1 ? 1 : 0, 1] : [0, 0])), save: prop((r) => [r.e, r.r]),
    pace: xs.length ? { lo: Math.round((mx - 1.3 * sd / Math.sqrt(xs.length) - 1) * 10) / 10, hi: Math.round((mx + 1.3 * sd / Math.sqrt(xs.length) + 1) * 10) / 10 } : null,
  };
}
export function estBlend(e: Estimate): StyleBlend { return norm({ tempo: e.style.tempo.mid, structure: e.style.structure.mid, reads: e.style.reads.mid }); }
export function pctRange(r: Range): string { return `${Math.round(r.lo * 100)}–${Math.round(r.hi * 100)}%`; }
