// Fit the fast match model to the spatial sim: per skill band, a logistic regression of round wins
// on team stat differences. Output: src/engine/quickfit.json
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMap, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import { writeFileSync } from 'node:fs';
import { STAT_KEYS } from '../src/engine/types';
import type { Player } from '../src/engine/types';

const FEATS = ['aim', 'sense', 'util', 'clutch', 'cons', 'comms', 'igl'] as const;
const patch = makePatch(1, 1);
const N = +(process.argv[2] ?? 260);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;

function team(rng: Rng, lvl: number, taken: Set<string>): Player[] {
  const off: Record<string, number> = {}; for (const k of STAT_KEYS) off[k] = rng.gauss(0, 7);
  return archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 21, week: 0, archetype: a, taken, spread: 7 }); for (const k of STAT_KEYS) p.stats[k] = clamp(p.stats[k] + off[k], 2, 98); p.traits = []; return p; });
}
function side(ps: Player[], name: string): MatchSide {
  const igl = [...ps].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 };
}
function feats(ps: Player[], iglId: string): number[] {
  const m = (k: string) => ps.reduce((s, p) => s + (p.stats as Record<string, number>)[k], 0) / ps.length;
  const igl = ps.find((p) => p.id === iglId)!;
  return [m('aim'), m('sense'), m('util'), m('clutch'), m('cons'), m('comms'), (igl.stats.comms + igl.stats.sense) / 2];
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
for (const lvl of bands) {
  const rng = new Rng('fit' + lvl); const taken = new Set<string>();
  const X: number[][] = [], y: number[] = [];
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const A = team(rng, lvl, taken), B = team(rng, lvl, taken);
    const sa = side(A, 'A'), sb = side(B, 'B');
    const map = MAP_IDS[i % MAP_IDS.length];
    const r = playMap(map, sa, sb, { bo: 1, stage: 0, lan: false, patch, seed: `fit${lvl}:${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
    const fa = feats(A, sa.iglId!), fb = feats(B, sb.iglId!);
    const diff = fa.map((v, j) => v - fb[j]);
    for (const rd of r.rounds) { X.push(diff); y.push(rd.winner === 0 ? 1 : 0); }
  }
  const f = fit(X, y);
  const wObj = Object.fromEntries(FEATS.map((k, j) => [k, +f.w[j].toFixed(4)]));
  out.push({ level: lvl, w: wObj, b: +f.b.toFixed(3), n: X.length });
  console.log(lvl, JSON.stringify(wObj), 'rounds', X.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
writeFileSync('src/engine/quickfit.json', JSON.stringify({ fitted: new Date(0).toISOString(), feats: FEATS, bands: out }, null, 1));
