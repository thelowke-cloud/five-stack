// Measures what each match-plan option does to the win rate of a ranked game, in the full sim.
// Baseline: the default plan for the player's role. Each variant changes one thing.
// Usage: npx tsx scripts/plan-impact.ts [gamesPerVariant]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { createWorld } from '../src/engine/game';
import { playRanked } from '../src/engine/solo';
import { defaultPlan, JOBS_FOR_ROLE, type MatchPlan, type Job } from '../src/engine/plan';
import type { Role } from '../src/engine/types';

type Variant = { name: string; f: (role: Role) => MatchPlan; focus?: number; warm?: number };
const offJob = (r: Role): Job => (['entry', 'trade', 'anchor', 'lurker', 'support'] as Job[]).find((j) => !JOBS_FOR_ROLE[r].includes(j))!;
export const VARIANTS: Variant[] = [
  { name: 'baseline', f: (r) => defaultPlan(r) },
  { name: 'job:second-fit', f: (r) => ({ ...defaultPlan(r), job: JOBS_FOR_ROLE[r][1] }) },
  { name: 'job:off-role', f: (r) => ({ ...defaultPlan(r), job: offJob(r) }) },
  { name: 'risk:safe', f: (r) => ({ ...defaultPlan(r), risk: 'safe' }) },
  { name: 'risk:aggressive', f: (r) => ({ ...defaultPlan(r), risk: 'aggressive' }) },
  { name: 'priority:kills', f: (r) => ({ ...defaultPlan(r), priority: 'kills' }) },
  { name: 'priority:team', f: (r) => ({ ...defaultPlan(r), priority: 'team' }) },
  { name: 'money:force', f: (r) => ({ ...defaultPlan(r), money: 'force' }) },
  { name: 'money:save', f: (r) => ({ ...defaultPlan(r), money: 'save' }) },
  { name: 'where:A/A', f: (r) => ({ ...defaultPlan(r), siteAtk: 'A', siteDef: 'A' }) },
  { name: 'focus:50', f: (r) => defaultPlan(r), focus: 50 },
  { name: 'focus:30', f: (r) => defaultPlan(r), focus: 30 },
  { name: 'warm:2', f: (r) => defaultPlan(r), warm: 2 },
  { name: 'job:lurker', f: (r) => ({ ...defaultPlan(r), job: 'lurker' }) },
];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;

function run(variant: number, n: number, seed: string): { wins: number; games: number; rating: number } {
  let now = 1_700_000_000_000;
  const w = createWorld(seed, now, 'tester');
  const me = w.players[w.userPlayerId];
  const stats0 = { ...me.stats };
  let wins = 0, games = 0, rating = 0;
  for (let i = 0; i < n; i++) {
    me.stats = { ...stats0 }; me.rr = 900; me.form = 0; me.fatigue = 0;
    w.solo.focus = VARIANTS[variant].focus ?? 100; w.solo.focusAt = now; w.solo.warmup = VARIANTS[variant].warm ?? 0; w.solo.endedOnWin = false; w.solo.placementsLeft = 0;
    const r = playRanked(w, now, { plan: VARIANTS[variant].f(me.role), played: false, ...(process.env.SHIFT ? { foeShift: +process.env.SHIFT } : {}) });
    now += 60 * 60_000;
    if (!r) continue;
    games++; if (r.win) wins++; rating += r.rating;
  }
  return { wins, games, rating };
}

if (!isMainThread) {
  const { jobs } = workerData as { jobs: { v: number; n: number; seed: string }[] };
  for (const j of jobs) parentPort!.postMessage({ v: j.v, ...run(j.v, j.n, j.seed) });
} else {
  const per = +(process.argv[2] ?? 600);
  const chunk = 50;
  // the same seeds (worlds, lobbies) for every variant: paired comparison
  const jobs = VARIANTS.flatMap((x, v) => (ONLY && !ONLY.includes(x.name) ? [] : null) ??  Array.from({ length: per / chunk }, (_, k) => ({ v, n: chunk, seed: `pi${k}` })));
  const nw = Math.max(1, Math.min(cpus().length, 4));
  const parts: typeof jobs[] = Array.from({ length: nw }, () => []);
  jobs.forEach((j, i) => parts[i % nw].push(j));
  const agg = VARIANTS.map(() => ({ wins: 0, games: 0, rating: 0 }));
  await Promise.all(parts.map((p) => new Promise<void>((res) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { jobs: p } });
    wk.on('message', (m: { v: number; wins: number; games: number; rating: number }) => { const a = agg[m.v]; a.wins += m.wins; a.games += m.games; a.rating += m.rating; });
    wk.on('exit', () => res());
    wk.on('error', (e) => { console.error(e); res(); });
  })));
  const base = agg[0].wins / agg[0].games;
  const logit = (p: number) => Math.log(p / (1 - p));
  console.log('variant              games  win%    vs base  logit   rating');
  for (const [i, a] of agg.entries()) {
    if (!a.games) continue;
    const p = a.wins / a.games;
    console.log(`${VARIANTS[i].name.padEnd(20)} ${String(a.games).padStart(5)}  ${(p * 100).toFixed(1).padStart(5)}  ${((p - base) * 100).toFixed(1).padStart(6)}  ${(logit(p) - logit(base)).toFixed(3).padStart(6)}  ${(a.rating / a.games).toFixed(3)}`);
  }
}
