// Round 5, part 3b: what a stat is worth at each rank, measured in the full sim.
// A ranked lobby at a rank's level: two identical rosters of five; team A gets +10 in one stat for all five
// (reaction: the reaction time that 10 more aim would bring). Reports team A's map win rate and mean rating
// against the same lobby without the +10.
// Usage: npx tsx scripts/rank-curve.ts [maps=600]   RANKS=Gold,Diamond   (TX, VISX, SNDX, ST overrides as skill-curve)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';

/** The typical player level (stat mean) of each rank's lobbies: belongRr's line, at mid-rank. */
export const RANK_LEVEL: Record<string, number> = { Iron: 18, Bronze: 26, Silver: 33, Gold: 41, Platinum: 49, Diamond: 56, Ascendant: 64, Immortal: 72 };
export const CURVE_STATS = ['base', 'aim', 'react', 'sense', 'util', 'comms', 'cons', 'clutch'] as const;
type Job = { rank: string; stat: string; n: number; seed: string };

if (!isMainThread) {
  const { jobs } = workerData as { jobs: Job[] };
  const R = await import('../src/engine/round');
  if (process.env.TX) Object.assign(R.T, JSON.parse(process.env.TX));
  if (process.env.VISX) Object.assign(R.VIS, JSON.parse(process.env.VISX));
  if (process.env.SNDX) Object.assign(R.SND, JSON.parse(process.env.SNDX));
  if (process.env.ST) Object.assign(R.ST, JSON.parse(process.env.ST));
  const { roster, side, BLEND } = await import('./style-loop');
  const { playMap } = await import('../src/engine/match');
  const { MAP_IDS } = await import('../src/engine/maps/maps');
  const { makePatch } = await import('../src/engine/agents');
  const { reactOf, reactFromAim } = await import('../src/engine/player');
  const { Rng, clamp } = await import('../src/engine/rng');
  const patch = makePatch(1, 1);
  for (const j of jobs) {
    const rng = new Rng(j.seed);
    let win = 0, rating = 0;
    for (let i = 0; i < j.n; i++) {
      const base = roster(rng, RANK_LEVEL[j.rank]);
      const A = base.map((p) => { const c = JSON.parse(JSON.stringify(p)); c.id = 'a' + p.id; return c; });
      const B = base.map((p) => { const c = JSON.parse(JSON.stringify(p)); c.id = 'b' + p.id; return c; });
      // all five get the +10 (one player's +10 is a fifth of this, and too small to see in affordable samples)
      A.forEach((me: any, k: number) => {
        if (j.stat === 'react') me.react = reactOf(base[k]) + reactFromAim(base[k].stats.aim + 10) - reactFromAim(base[k].stats.aim);
        else if (j.stat !== 'base') me.stats[j.stat] = clamp(me.stats[j.stat] + 10, 1, 99);
      });
      const r = playMap(MAP_IDS[i % MAP_IDS.length], side(A, 'A', BLEND, 0.9, rng), side(B, 'B', BLEND, 0.9, rng), { bo: 1, stage: 0, lan: false, patch, seed: `${j.seed}:${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
      if (r.winner === 0) win++;
      rating += A.reduce((t: number, me: any) => t + (r.lines.find((l) => l.id === me.id)?.rating ?? 1), 0) / 5;
    }
    parentPort!.postMessage({ ...j, win, rating });
  }
} else {
  const N = +(process.argv[2] ?? 600);
  const ranks = process.env.RANKS?.split(',') ?? Object.keys(RANK_LEVEL);
  const chunk = 50;
  const jobs: Job[] = ranks.flatMap((rank) => CURVE_STATS.flatMap((stat) => Array.from({ length: Math.ceil(N / chunk) }, (_, k) => ({ rank, stat, n: chunk, seed: `rc:${rank}:${k}` }))));
  const nw = Math.max(1, Math.min(cpus().length, +(process.env.WORKERS ?? 4)));
  const parts: Job[][] = Array.from({ length: nw }, () => []);
  jobs.forEach((j, k) => parts[k % nw].push(j));
  const agg: Record<string, { win: number; rating: number; n: number }> = {};
  const t0 = Date.now();
  await Promise.all(parts.map((p) => new Promise<void>((res) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { jobs: p }, env: process.env });
    w.on('message', (m: Job & { win: number; rating: number }) => { const a = (agg[`${m.rank}|${m.stat}`] ??= { win: 0, rating: 0, n: 0 }); a.win += m.win; a.rating += m.rating; a.n += m.n; });
    w.on('exit', () => res()); w.on('error', (e) => { console.error(e); res(); });
  })));
  const out: Record<string, Record<string, { win: number; rating: number }>> = {};
  console.log(`+10 for a whole team, ${N} maps per cell (same seeds per rank, so the base cancels most noise)`);
  console.log(`rank       lvl   ${CURVE_STATS.slice(1).map((s) => s.padStart(12)).join('')}   aim+react  others  (win-rate points over base / rating over base)`);
  for (const rank of ranks) {
    const b = agg[`${rank}|base`];
    const row: Record<string, { win: number; rating: number }> = {};
    for (const s of CURVE_STATS.slice(1)) { const a = agg[`${rank}|${s}`]; row[s] = { win: 100 * (a.win - b.win) / a.n, rating: (a.rating - b.rating) / a.n }; }
    out[rank] = row;
    const ar = row.aim.win + row.react.win, oth = ['sense', 'util', 'comms', 'cons', 'clutch'].reduce((t, s) => t + row[s].win, 0);
    console.log(`${rank.padEnd(10)} ${String(RANK_LEVEL[rank]).padStart(3)}   ${CURVE_STATS.slice(1).map((s) => `${row[s].win.toFixed(1)}/${row[s].rating.toFixed(2)}`.padStart(12)).join('')}   ${ar.toFixed(1).padStart(8)}  ${oth.toFixed(1).padStart(6)}`);
  }
  if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify(out));
  console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
