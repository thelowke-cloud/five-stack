// What the fast model predicts for the skill-curve rows, to set beside the full sim (scripts/skill-curve.ts).
import { reactFromAim } from '../src/engine/player';
import { quickWeights, quickStyleWeights, mapWinOf } from '../src/engine/game';
import { gapFeature } from '../src/engine/match';
import { matchupEdge } from '../src/engine/style';
import { PURE, BLEND } from './style-loop';
const mapWin = (p: number) => {
  const memo = new Map<string, number>();
  const f = (x: number, y: number): number => {
    if (x === 13) return 1; if (y === 13) return 0;
    if (x === 12 && y === 12) return (p * p) / (p * p + (1 - p) * (1 - p));
    const k = `${x},${y}`; const c = memo.get(k); if (c !== undefined) return c;
    const v = p * f(x + 1, y) + (1 - p) * f(x, y + 1); memo.set(k, v); return v;
  };
  return f(0, 0);
};
const q = { tempo: 0.9, structure: 0.9, reads: 0.9 };
const st = (k: string) => (k === 'blend' ? BLEND : (PURE as Record<string, typeof BLEND>)[k]);
const pct = (x: number) => (100 * x).toFixed(1) + '%';
const lvl = +(process.argv[2] ?? 56);
for (const [a, b] of [['structure', 'tempo'], ['tempo', 'reads'], ['reads', 'structure']]) {
  const z = quickStyleWeights(lvl)[0] * matchupEdge(st(a), q, st(b), q);
  console.log(`loop ${a} > ${b}`.padEnd(30), pct(mapWinOf(z)));
}
for (const d of [4, 8, 15]) for (const [a, b] of [['tempo', 'structure'], ['reads', 'tempo'], ['structure', 'reads']]) {
  const w = quickWeights(lvl + d / 2);
  // +d on every stat also brings the reaction d points of aim imply (in point units, 2 ms a point)
  const rq = (reactFromAim(lvl) - reactFromAim(lvl + d)) / 2;
  const z = w.reduce((s, x, i) => s + x * (i < 7 ? gapFeature(d) : i === 8 ? gapFeature(rq) : 0), 0) + quickStyleWeights(lvl)[0] * matchupEdge(st(a), q, st(b), q);
  console.log(`+${d} ${a} into ${b}`.padEnd(30), pct(mapWinOf(z)));
}
for (const l of [45, 55, 65]) for (const [k, i] of [['aim', 0], ['util', 2], ['sense', 1]] as [string, number][]) {
  const w = quickWeights(l + 7.5);
  console.log(`+15 ${k} @${l}`.padEnd(30), pct(mapWinOf(w[i] * gapFeature(15))));
}
