// Fit the fast match model to the spatial sim: per skill band, a logistic regression of round wins
// on team stat differences. Output: src/engine/quickfit.json
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer, marketValue, reactOf } from '../src/engine/player';
import { libraryOf, playById, type Book } from '../src/engine/plays';
import { playMap, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import { writeFileSync } from 'node:fs';
import { gapFeature } from '../src/engine/match';
import { STAT_KEYS } from '../src/engine/types';
import type { Player } from '../src/engine/types';
import { matchupEdge, norm, newProfile, sampleRec, estimate, STYLE_IDS, type StyleBlend } from '../src/engine/style';

const FEATS = ['aim', 'sense', 'util', 'clutch', 'cons', 'comms', 'igl', 'star', 'react', 'book', 'exp'] as const;
const patch = makePatch(1, 1);
const N = +(process.argv[2] ?? 260);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;

function team(rng: Rng, lvl: number, taken: Set<string>): Player[] {
  const off: Record<string, number> = {}; for (const k of STAT_KEYS) off[k] = rng.gauss(0, 7);
  const topHeavy = rng.chance(0.5) ? rng.range(4, 12) : 0;
  return archs.map((a, i) => { const p = genPlayer(rng, { level: lvl + (i < 2 ? topHeavy : -topHeavy * 0.66), age: 21, week: 0, archetype: a, taken, spread: 7 }); for (const k of STAT_KEYS) p.stats[k] = clamp(p.stats[k] + off[k], 2, 98); p.traits = []; return p; });
}
// styles: half the teams pure, half blended; execution quality per style from 0.3 to 0.95
function randBlend(rng: Rng): StyleBlend {
  if (rng.chance(0.5)) { const k = rng.pick(STYLE_IDS); return { tempo: k === 'tempo' ? 1 : 0, structure: k === 'structure' ? 1 : 0, reads: k === 'reads' ? 1 : 0 }; }
  return norm({ tempo: rng.next(), structure: rng.next(), reads: rng.next() });
}
function side(ps: Player[], name: string, rng: Rng): MatchSide & { qBy: StyleBlend; prof: ReturnType<typeof newProfile> } {
  const igl = [...ps].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  const blend = randBlend(rng);
  const qBy = { tempo: rng.range(0.3, 0.95), structure: rng.range(0.3, 0.95), reads: rng.range(0.3, 0.95) };
  const prof = newProfile(blend, rng, ps, 0);
  const tendency: MatchSide['tendency'] = {};
  for (const m of MAP_IDS) tendency[m] = { siteA: prof.siteA[m], stackA: 0.5 };
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency, prep: 0, orders: { ...DEFAULT_ORDERS, pace: Math.round(prof.pace), ecoDiscipline: prof.save }, skinBonus: 0, chemistry: 0, analyst: rng.range(0, 0.8), coach: 0,
    style: { blend, q: STYLE_IDS.reduce((a, k) => a + blend[k] * qBy[k], 0), qBy }, lurker: prof.lurker, qBy, prof };
}
/** A side studies k of the opponent's games (sampled from the opponent's real profile). */
function study(me: ReturnType<typeof side>, opp: ReturnType<typeof side>, k: number, rng: Rng): number {
  if (!k) return 0;
  const recs = Array.from({ length: k }, (_, i) => sampleRec(opp.prof, 'f' + i, -i, 'x', MAP_IDS[i % MAP_IDS.length], 12, rng));
  const e = estimate(recs, 0, me.analyst);
  const siteA: Record<string, number> = {}, fav: Record<string, 'A' | 'B'> = {};
  for (const [m, r] of Object.entries(e.siteAByMap)) { siteA[m] = r.mid; if (r.lo > 0.5) fav[m] = 'A'; else if (r.hi < 0.5) fav[m] = 'B'; }
  const conf = clamp(k / 6, 0, 1);
  me.read = { siteA, pistolA: e.pistolA.mid, pistolConf: e.pistolA.lo > 0.5 || e.pistolA.hi < 0.5 ? clamp(1 - (e.pistolA.hi - e.pistolA.lo), 0, 1) : 0, fav, conf };
  return conf * (0.5 + me.analyst * 0.5);
}
/** A random playbook: k plays a side on every map at one familiarity; depth as mapStrength counts it (points). */
function randBook(rng: Rng): { book: Book; depth: number } {
  const k = rng.int(2, 7), fam = rng.range(0.15, 0.95);
  const b: Book = { owned: [], active: {}, fam: {} };
  for (const m of MAP_IDS) {
    b.active[m] = { atk: [], def: [] };
    for (const s of ['atk', 'def'] as const) {
      const lib = libraryOf(m).filter((p) => p.side === s);
      const chosen = [...lib.filter((p) => p.pistol).slice(0, 1), ...rng.shuffle(lib.filter((p) => !p.pistol)).slice(0, k)];
      b.active[m][s] = chosen.map((p) => p.id); for (const p of chosen) { b.owned.push(p.id); b.fam[p.id] = fam; }
    }
  }
  return { book: b, depth: Math.min(1, k / 4) * fam * 100 };
}
void playById;
function feats(ps: Player[], iglId: string): number[] {
  const m = (k: string) => ps.reduce((s, p) => s + (p.stats as Record<string, number>)[k], 0) / ps.length;
  const igl = ps.find((p) => p.id === iglId)!;
  // concentration: how far the best two stand above the team (one strong player wins chains of duels)
  const mv = ps.map((p) => marketValue(p.stats)).sort((a, b) => b - a);
  const star = (mv[0] + mv[1]) / 2 - mv.reduce((a, b) => a + b, 0) / mv.length;
  // reaction in stat-point units: 2 ms faster is worth about one point (the sim's compression)
  const quick = ps.reduce((s, p) => s + (250 - reactOf(p)) / 2, 0) / ps.length;
  return [m('aim'), m('sense'), m('util'), m('clutch'), m('cons'), m('comms'), (igl.stats.comms + igl.stats.sense) / 2, star, quick];
}
function fit(X: number[][], y: number[]): { w: number[]; b: number } {
  const d = X[0].length; const w = new Array(d).fill(0); let b = 0; const lr = 0.002; const l2 = 0.002;
  for (let it = 0; it < 3000; it++) {
    const g = new Array(d).fill(0); let gb = 0;
    for (let i = 0; i < X.length; i++) {
      let z = b; for (let j = 0; j < d; j++) z += w[j] * X[i][j];
      const p = 1 / (1 + Math.exp(-z)); const e = p - y[i];
      for (let j = 0; j < d; j++) g[j] += e * X[i][j]; gb += e;
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (g[j] / X.length + l2 * w[j]); b -= lr * gb / X.length * 10;
  }
  return { w, b };
}
const bands = [35, 45, 55, 65, 75, 85];
const out: { level: number; w: Record<string, number>; b: number; n: number }[] = [];
const styleW: number[] = [], prepW: number[] = [];
for (const lvl of bands) {
  const rng = new Rng('fit' + lvl); const taken = new Set<string>();
  const X: number[][] = [], y: number[] = [];
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const A = team(rng, lvl, taken), B = team(rng, lvl, taken);
    const sa = side(A, 'A', rng), sb = side(B, 'B', rng);
    // playbooks and map experience (round 4)
    const ba = randBook(rng), bb = randBook(rng); sa.book = ba.book; sb.book = bb.book;
    const ea = rng.next(), eb = rng.next(); sa.mapExp = Object.fromEntries(MAP_IDS.map((m) => [m, ea])); sb.mapExp = Object.fromEntries(MAP_IDS.map((m) => [m, eb]));
    const prepA = study(sa, sb, rng.chance(0.5) ? rng.int(1, 10) : 0, rng), prepB = study(sb, sa, rng.chance(0.5) ? rng.int(1, 10) : 0, rng);
    const edge = matchupEdge(sa.style!.blend, sa.qBy, sb.style!.blend, sb.qBy);
    const map = MAP_IDS[i % MAP_IDS.length];
    const r = playMap(map, sa, sb, { bo: 1, stage: 0, lan: false, patch, seed: `fit${lvl}:${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
    const fa = [...feats(A, sa.iglId!), ba.depth, ea * 100], fb = [...feats(B, sb.iglId!), bb.depth, eb * 100];
    const diff = [...fa.map((v, j) => gapFeature(v - fb[j])), edge * 10, (prepA - prepB) * 10]; // scaled so plain gradient descent converges
    for (const rd of r.rounds) { X.push(diff); y.push(rd.winner === 0 ? 1 : 0); }
  }
  const f = fit(X, y);
  const wObj = Object.fromEntries(FEATS.map((k, j) => [k, +f.w[j].toFixed(4)]));
  styleW.push(f.w[FEATS.length] * 10); prepW.push(f.w[FEATS.length + 1] * 10);
  wObj.style = +(f.w[FEATS.length] * 10).toFixed(4); wObj.prep = +(f.w[FEATS.length + 1] * 10).toFixed(4);
  out.push({ level: lvl, w: wObj, b: +f.b.toFixed(3), n: X.length });
  console.log(lvl, JSON.stringify(wObj), 'rounds', X.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
console.log('style', styleW.map((x) => x.toFixed(3)).join(' '), 'prep', prepW.map((x) => x.toFixed(3)).join(' '));
writeFileSync('src/engine/quickfit.json', JSON.stringify({ fitted: new Date(0).toISOString(), feats: FEATS, bands: out, calib: 0.68, calibNote: 'stat weights x0.68: fitted on random rosters, the weights overstate controlled gaps (skill-curve rows) by about 1.45x; re-measure with scripts/fast-vs-full.ts' }, null, 1));
