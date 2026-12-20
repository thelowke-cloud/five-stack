// Skill against style, and what a stat is worth, in the full sim (parallel).
// Usage: npx tsx scripts/skill-curve.ts [maps=200]   ONLY=name1,name2   LVL=55
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';

type Row = { name: string; a: string; b: string; delta?: number; stat?: string; lvl?: number; q?: number; qb?: number; prepGames?: number };
const COUNTER: [string, string][] = [['tempo', 'structure'], ['reads', 'tempo'], ['structure', 'reads']];  // [a, the style that beats a]
const LV = process.env.LVL ? +process.env.LVL : undefined;
export const ROWS: Row[] = [
  { name: 'loop structure > tempo', a: 'structure', b: 'tempo' }, { name: 'loop tempo > reads', a: 'tempo', b: 'reads' }, { name: 'loop reads > structure', a: 'reads', b: 'structure' },
  { name: 'mirror tempo', a: 'tempo', b: 'tempo' }, { name: 'mirror structure', a: 'structure', b: 'structure' }, { name: 'mirror reads', a: 'reads', b: 'reads' },
  { name: 'blend v tempo', a: 'blend', b: 'tempo' }, { name: 'blend v structure', a: 'blend', b: 'structure' }, { name: 'blend v reads', a: 'blend', b: 'reads' },
  { name: 'prep: 10 games + practice', a: 'blend', b: 'blend', prepGames: 10, q: 0.9 * 1.03, qb: 0.9 },
  ...[4, 8, 15].flatMap((d) => COUNTER.map(([a, b]) => ({ name: `+${d} ${a} into ${b}`, a, b, delta: d, lvl: LV }))),
  ...[45, 55, 65].flatMap((lvl) => (['aim', 'util', 'sense'] as const).map((stat) => ({ name: `+15 ${stat} @${lvl}`, a: 'blend', b: 'blend', delta: 15, stat, lvl }))),
];

if (!isMainThread) {
  const { jobs } = workerData as { jobs: { i: number; n: number; seed: string }[] };
  const { pair, PURE, BLEND } = await import('./style-loop');
  const { SKILL } = await import('../src/engine/match');
  if (process.env.GAP) SKILL.gap = +process.env.GAP;
  if (process.env.CURVE) SKILL.curve = +process.env.CURVE;
  if (process.env.INDIV) SKILL.indiv = +process.env.INDIV;
  const R = await import('../src/engine/round');
  if (process.env.ST) Object.assign(R.ST, JSON.parse(process.env.ST));
  if (process.env.UT) Object.assign(R.UT, JSON.parse(process.env.UT));
  if (process.env.TT) Object.assign(R.T, JSON.parse(process.env.TT));
  if (process.env.SNDX) Object.assign(R.SND, JSON.parse(process.env.SNDX));
  if (process.env.PREPX) Object.assign(R.PREP, JSON.parse(process.env.PREPX));
  if (process.env.TX) Object.assign(R.T, JSON.parse(process.env.TX));
  if (process.env.VISX) Object.assign(R.VIS, JSON.parse(process.env.VISX));
  const st = (k: string) => (k === 'blend' ? BLEND : (PURE as Record<string, typeof BLEND>)[k]);
  for (const j of jobs) {
    const r = ROWS[j.i];
    const o = pair(st(r.a), st(r.b), j.n, j.seed, { delta: r.delta, stat: r.stat, lvl: r.lvl, q: r.q, qb: r.qb, prepGames: r.prepGames });
    parentPort!.postMessage({ i: j.i, wins: o.win * o.maps, maps: o.maps, ra: o.rAtk, rd: o.rDef });
  }
} else {
  const N = +(process.argv[2] ?? 200);
  const only = process.env.ONLY?.split(',');
  const chunk = 25;
  const jobs = ROWS.flatMap((r, i) => (only && !only.some((x) => r.name.includes(x)) ? [] : Array.from({ length: Math.ceil(N / chunk) }, (_, k) => ({ i, n: chunk, seed: `sc:${r.name}:${k}` }))));
  const nw = Math.max(1, Math.min(cpus().length, 4));
  const parts: typeof jobs[] = Array.from({ length: nw }, () => []);
  jobs.forEach((j, k) => parts[k % nw].push(j));
  const agg = ROWS.map(() => ({ wins: 0, maps: 0, rr: 0 }));
  const t0 = Date.now();
  await Promise.all(parts.map((p) => new Promise<void>((res) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { jobs: p }, env: process.env });
    w.on('message', (m: { i: number; wins: number; maps: number; ra: number; rd: number }) => { const a = agg[m.i]; a.wins += m.wins; a.maps += m.maps; a.rr += ((m.ra + m.rd) / 2) * m.maps; });
    w.on('exit', () => res()); w.on('error', (e) => { console.error(e); res(); });
  })));
  for (const [i, a] of agg.entries()) if (a.maps) console.log(`${ROWS[i].name.padEnd(28)} maps ${(100 * a.wins / a.maps).toFixed(1).padStart(5)}%  rounds ${(100 * a.rr / a.maps).toFixed(1)}%  (${a.maps})`);
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
