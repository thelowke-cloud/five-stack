// Style loop check: full spatial sim, equal skill (identical rosters), N maps per pairing.
// Usage: npx tsx scripts/style-loop.ts [maps=300] [q=0.9]
//   EDGES=1        round-edge matrix only (tuning)       ONLY=a,b   rows whose name contains a or b
//   ST='{...}'     override style tuning constants      DIAG=1     per atk/def style counters
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer, reactOf, reactFromAim } from '../src/engine/player';
import { playMap, DEFAULT_ORDERS, roundTap, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import { STAT_KEYS, type Player } from '../src/engine/types';
import { ST, type StyleBlend, type StyleId } from '../src/engine/round';
import { newProfile, sampleRec, estimate, matchupEdge, norm, STYLE_IDS, type Profile } from '../src/engine/style';
import { quickStyleWeights } from '../src/engine/game';
if (process.env.ST) Object.assign(ST, JSON.parse(process.env.ST));

const N = +(process.argv[2] ?? 300);
const Q = +(process.argv[3] ?? 0.9);
const patch = makePatch(1, 1);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
export const PURE: Record<StyleId, StyleBlend> = { tempo: { tempo: 1, structure: 0, reads: 0 }, structure: { tempo: 0, structure: 1, reads: 0 }, reads: { tempo: 0, structure: 0, reads: 1 } };
export const BLEND: StyleBlend = { tempo: 1 / 3, structure: 1 / 3, reads: 1 / 3 };

export function roster(rng: Rng, lvl: number): Player[] {
  const taken = new Set<string>();
  return archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 22, week: 0, archetype: a, taken, spread: 6 }); p.traits = []; return p; });
}
function clone(ps: Player[], tag: string, delta = 0, stat?: string): Player[] {
  return ps.map((p) => {
    const c = JSON.parse(JSON.stringify(p)) as Player; c.id = tag + p.id;
    // "d points better" means every stat, and the reaction d points of aim used to imply
    if (!stat || stat === 'react') c.react = reactOf(p) + reactFromAim(p.stats.aim + delta) - reactFromAim(p.stats.aim);
    for (const k of STAT_KEYS) if ((!stat || k === stat) && stat !== 'react') c.stats[k] = clamp(c.stats[k] + delta, 1, 99);
    return c;
  });
}
type Side = MatchSide & { prof: Profile };
export function side(ps: Player[], name: string, blend: StyleBlend, q: number, rng: Rng): Side {
  const igl = [...ps].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  const prof = newProfile(blend, rng, ps, 0);
  const tendency: MatchSide['tendency'] = {};
  for (const m of MAP_IDS) tendency[m] = { siteA: prof.siteA[m], stackA: 0.5 };
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0, style: { blend, q }, prof };
}
/** Full preparation: reviewed `games` of the opponent (records sampled from its real profile). */
function prepare(me: Side, opp: Side, games: number, rng: Rng) {
  const recs = Array.from({ length: games }, (_, i) => sampleRec(opp.prof, 'p' + i, -i, 'x', MAP_IDS[i % MAP_IDS.length], 12, rng));
  const e = estimate(recs, 0, me.analyst);
  const siteA: Record<string, number> = {}, fav: Record<string, 'A' | 'B'> = {};
  for (const [m, r] of Object.entries(e.siteAByMap)) { siteA[m] = r.mid; if (r.lo > 0.5) fav[m] = 'A'; else if (r.hi < 0.5) fav[m] = 'B'; }
  me.read = { siteA, pistolA: e.pistolA.mid, pistolConf: e.pistolA.lo > 0.5 || e.pistolA.hi < 0.5 ? clamp(1 - (e.pistolA.hi - e.pistolA.lo), 0, 1) : 0, fav, conf: clamp(games / 6, 0, 1) };
}

export interface PairOut { maps: number; win: number; rAtk: number; rDef: number; rounds: number; sc: Record<string, number> }
export interface PairOpts { q?: number; qb?: number; delta?: number; lvl?: number; prepGames?: number; analyst?: number; stat?: string }
/** pair(), yielding to the event loop every 25 maps (same results): long test runs keep their worker responsive. */
export async function pairAsync(a: StyleBlend, b: StyleBlend, n: number, seed: string, opts: PairOpts = {}): Promise<PairOut> {
  const g = pairGen(a, b, n, seed, opts);
  for (;;) { const r = g.next(); if (r.done) return r.value; await new Promise((res) => setImmediate(res)); }
}
export function pair(a: StyleBlend, b: StyleBlend, n: number, seed: string, opts: PairOpts = {}): PairOut {
  const g = pairGen(a, b, n, seed, opts);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
function* pairGen(a: StyleBlend, b: StyleBlend, n: number, seed: string, opts: PairOpts = {}): Generator<void, PairOut> {
  const rng = new Rng(seed);
  let win = 0, ra = 0, na = 0, rd = 0, nd = 0;
  const sc: Record<string, number> = {};
  const add = (k: string, v: number) => { sc[k] = (sc[k] ?? 0) + v; };
  roundTap.fn = (res) => {
    const key = `${res.styles[0]?.[0] ?? '-'}${res.styles[1]?.[0] ?? '-'}`; // atk style, def style
    const c = res.sc;
    add(key + ':n', 1); if (res.winner === 'atk') add(key + ':w', 1);
    add(key + ':stall', c.stallThrown); add(key + ':stallHits', c.stallHits); add(key + ':baited', c.baited);
    add(key + ':peekK', c.peekKills); add(key + ':lurkK', c.lurkKills); add(key + ':anti', c.antiExec); add(key + ':known', c.knownSpot);
    // viewer metrics by the attacking style: time to first contact, utility thrown before it
    if (res.styles[0]) {
      const s = res.styles[0];
      if (res.firstContactT >= 0) { add('fc:' + s, res.firstContactT); add('fcn:' + s, 1); }
      add('pre:' + s, c.utilPre[0]); add('pren:' + s, 1);
    }
    if (res.styles[1]) { add('dpre:' + res.styles[1], c.utilPre[1]); add('dpren:' + res.styles[1], 1); }
    add(key + ':open:' + res.opening.split(':')[0], 1); if (res.winner === 'atk') add(key + ':openw:' + res.opening.split(':')[0], 1);
  };
  for (let i = 0; i < n; i++) {
    if (i && i % 25 === 0) { const keep: typeof roundTap.fn = roundTap.fn; yield; roundTap.fn = keep; }
    const lvl = opts.lvl ?? 50 + (i % 5) * 6;
    const base = roster(rng, lvl);
    const A = side(clone(base, 'a', opts.delta ?? 0, opts.stat), 'A', a, opts.q ?? Q, rng), B = side(clone(base, 'b'), 'B', b, opts.qb ?? opts.q ?? Q, rng);
    if (opts.prepGames) { A.analyst = opts.analyst ?? 0.8; prepare(A, B, opts.prepGames, rng); }
    const maps = process.env.MAPS ? process.env.MAPS.split(',') : MAP_IDS;
    const map = maps[i % maps.length];
    const r = playMap(map, A, B, { bo: 1, stage: 0, lan: false, patch, seed: `${seed}:${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
    if (r.winner === 0) win++;
    for (const rd0 of r.rounds) {
      if (rd0.atkTeam === 0) { na++; if (rd0.winner === 0) ra++; } else { nd++; if (rd0.winner === 0) rd++; }
    }
  }
  roundTap.fn = null;
  return { maps: n, win: win / n, rAtk: ra / Math.max(1, na), rDef: rd / Math.max(1, nd), rounds: na + nd, sc };
}

/** What the fast model predicts for a pairing at equal skill: the fitted style weight on the matchup edge. */
export function fastPredict(a: StyleBlend, b: StyleBlend, q = Q, level = 62): number {
  const qq = { tempo: q, structure: q, reads: q };
  const z = quickStyleWeights(level)[0] * matchupEdge(a, qq, b, qq);
  const p = 1 / (1 + Math.exp(-z));
  const memo = new Map<string, number>();
  const f = (x: number, y: number): number => {
    if (x === 13) return 1; if (y === 13) return 0;
    if (x === 12 && y === 12) return (p * p) / (p * p + (1 - p) * (1 - p));
    const k = `${x},${y}`; const c = memo.get(k); if (c !== undefined) return c;
    const v = p * f(x + 1, y) + (1 - p) * f(x, y + 1); memo.set(k, v); return v;
  };
  return f(0, 0);
}

const pct = (x: number) => (100 * x).toFixed(1) + '%';
export const ROWS: [string, StyleBlend, StyleBlend, PairOpts?][] = [
  ['structure > tempo', PURE.structure, PURE.tempo],
  ['tempo > reads', PURE.tempo, PURE.reads],
  ['reads > structure', PURE.reads, PURE.structure],
  ['mirror tempo', PURE.tempo, PURE.tempo],
  ['mirror structure', PURE.structure, PURE.structure],
  ['mirror reads', PURE.reads, PURE.reads],
  ['blend v tempo', BLEND, PURE.tempo],
  ['blend v structure', BLEND, PURE.structure],
  ['blend v reads', BLEND, PURE.reads],
  ['+8 tempo into structure', PURE.tempo, PURE.structure, { delta: 8 }],
  ['+8 reads into tempo', PURE.reads, PURE.tempo, { delta: 8 }],
  ['+8 structure into reads', PURE.structure, PURE.reads, { delta: 8 }],
  ['prep: 10 games reviewed + practice', BLEND, BLEND, { prepGames: 10, q: Q * 1.03, qb: Q }],
];
if (process.argv[1]?.endsWith('style-loop.ts')) {
  const only = process.env.ONLY?.split(',');
  if (process.env.EDGES) {
    for (const [x, y] of ([['structure', 'tempo'], ['tempo', 'reads'], ['reads', 'structure']] as [StyleId, StyleId][]).filter(([x]) => !process.env.PAIRS || process.env.PAIRS.includes(x[0]))) {
      const r = pair(PURE[x], PURE[y], N, (process.env.SEED ?? 'edge:') + x + y);
      console.log(`${x} v ${y}: maps ${pct(r.win)}  edge ${((r.rAtk - (1 - r.rDef)) * 100).toFixed(1)}  (${x} atk ${pct(r.rAtk)}, ${y} atk ${pct(1 - r.rDef)})`);
    }
    process.exit(0);
  }
  const metrics: Record<string, number> = {};
  for (const [name, a, b, o] of ROWS) {
    if (only && !only.some((x) => name.includes(x))) continue;
    const t0 = Date.now();
    const r = pair(a, b, N, 'loop:' + name, o);
    for (const [k, v] of Object.entries(r.sc)) if (/^(fc|fcn|pre|pren|dpre|dpren):/.test(k)) metrics[k] = (metrics[k] ?? 0) + v;
    if (process.env.DIAG) for (const key of [...new Set(Object.keys(r.sc).filter((k) => /^[trs-][trs-]:/.test(k)).map((k) => k.split(':')[0]))]) {
      const g = (k: string) => r.sc[key + ':' + k] ?? 0; const n = g('n');
      console.log(`   ${key} atk ${pct(g('w') / n)} stall ${(g('stall') / n).toFixed(2)} hits ${(g('stallHits') / n).toFixed(2)} baited ${(g('baited') / n).toFixed(2)} peekK ${(g('peekK') / n).toFixed(2)} lurkK ${(g('lurkK') / n).toFixed(2)} anti ${(g('anti') / n).toFixed(2)} known ${(g('known') / n).toFixed(2)}`);
    }
    const fast = o?.delta || o?.prepGames ? '' : `  fast model ${pct(fastPredict(a, b))}`;
    console.log(`${name.padEnd(36)} maps ${pct(r.win)}  rounds atk ${pct(r.rAtk)} def ${pct(r.rDef)}${fast}  (${r.maps} maps, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  console.log('\nviewer metrics by attacking style (first contact s, utility before first contact):');
  for (const s of STYLE_IDS) if (metrics['fcn:' + s]) console.log(`  ${s.padEnd(10)} contact ${(metrics['fc:' + s] / metrics['fcn:' + s]).toFixed(1)} s  util ${(metrics['pre:' + s] / metrics['pren:' + s]).toFixed(2)} atk  ${(metrics['dpre:' + s] / Math.max(1, metrics['dpren:' + s])).toFixed(2)} def (when defending in this style)`);
  void norm;
}
