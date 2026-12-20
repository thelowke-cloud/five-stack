// One choice before a game: what each play style does in the full sim, by lobby. A player at level 50 (1,400 RR)
// plays ranked bo1s in lobbies drawn weaker (-300 RR), even, and stronger (+300 RR); stats, RR and focus are reset
// before each game, so only the style differs. Reports win rate, opening duels and rating per style and lobby, and,
// in even lobbies, the long-rotation maps apart from the rest.
// Usage: npx tsx scripts/style-check.ts [games per cell=150]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';

const LOBBIES = (process.env.LOBBIES ?? 'weaker:-300,even:0,stronger:150').split(',').map((x) => { const [name, v] = x.split(':'); return { name, shift: +v }; });
const STYLES = (process.env.STYLES ?? 'carry,team,safe,lurk').split(',');
const STYLEX = process.env.STYLEX ? JSON.parse(process.env.STYLEX) : {};
type Job = { style: string; lobby: string; shift: number; n: number; seed: string; maps?: 'long' | 'short' };

if (!isMainThread) {
  const { jobs } = workerData as { jobs: Job[] };
  const STYLEX = process.env.STYLEX ? JSON.parse(process.env.STYLEX) : {};
  const { createWorld, poolOf } = await import('../src/engine/game');
  const { playRanked } = await import('../src/engine/solo');
  const { styleToPlan, LONG_ROTATION_MAPS } = await import('../src/engine/styles');
  const { Rng } = await import('../src/engine/rng');
  const R = await import('../src/engine/round');
  if (process.env.LURKX) Object.assign(R.LURK, JSON.parse(process.env.LURKX));
  for (const j of jobs) {
    const w = createWorld(j.seed, 1_700_000_000_000, 'bot');
    const me = w.players[w.userPlayerId];
    const base = { aim: 50, sense: 50, util: 50, clutch: 50, comms: 50, cons: 50 };
    const rng = new Rng(j.seed + 'm');
    let win = 0, fk = 0, fd = 0, rating = 0, gap = 0, n = 0;
    w.solo.placementsLeft = 0;
    const pool = poolOf(w);
    const maps = j.maps === 'long' ? pool.filter((m) => LONG_ROTATION_MAPS.includes(m)) : j.maps === 'short' ? pool.filter((m) => !LONG_ROTATION_MAPS.includes(m)) : pool;
    for (let i = 0; i < j.n; i++) {
      me.stats = { ...base }; me.rr = 1400; me.form = 0; me.fatigue = 0; w.solo.focus = 100; w.solo.warmup = 0;
      const map = rng.pick(maps);
      const base0 = j.style.includes(':') ? j.style.split(':')[0] : j.style;
      const plan = { ...styleToPlan(base0 as never, { map }), ...(STYLEX[j.style] ?? {}) };
      const r = playRanked(w, w.now, { plan, foeShift: j.shift, map });
      if (!r) continue;
      n++; if (r.win) win++;
      const line = r.detail.lines.find((l) => l.id === me.id)!;
      fk += line.fk; fd += line.fd; rating += line.rating;
      const foes = r.detail.lines.filter((l) => !r.detail.lines.slice(0, 5).some((x) => x.id === l.id)).map((l) => w.players[l.id]).filter(Boolean);
      gap += foes.reduce((s, p) => s + p.stats.aim, 0) / Math.max(1, foes.length) - 50;
    }
    parentPort!.postMessage({ ...j, win, fk, fd, rating, gap, n });
  }
} else {
  const N = +(process.argv[2] ?? 150), chunk = 25;
  const jobs: Job[] = [];
  for (const s of STYLES) {
    for (const L of LOBBIES) for (let k = 0; k < N / chunk; k++) jobs.push({ style: s, lobby: L.name, shift: L.shift, n: chunk, seed: `sc:${L.name}:${k}` });   // the same lobbies and maps for every style (paired)
    for (const m of ['long', 'short'] as const) for (let k = 0; k < N / chunk; k++) jobs.push({ style: s, lobby: `even-${m}`, shift: 0, n: chunk, seed: `sc:${m}:${k}`, maps: m });
  }
  const nw = Math.min(cpus().length, +(process.env.WORKERS ?? 4));
  const parts: Job[][] = Array.from({ length: nw }, () => []); jobs.forEach((j, i) => parts[i % nw].push(j));
  const agg: Record<string, { win: number; fk: number; fd: number; rating: number; gap: number; n: number }> = {};
  await Promise.all(parts.map((p) => new Promise<void>((res) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { jobs: p } });
    wk.on('message', (m: Job & { win: number; fk: number; fd: number; rating: number; gap: number; n: number }) => { const a = (agg[`${m.style}|${m.lobby}`] ??= { win: 0, fk: 0, fd: 0, rating: 0, gap: 0, n: 0 }); a.win += m.win; a.fk += m.fk; a.fd += m.fd; a.rating += m.rating; a.gap += m.gap; a.n += m.n; });
    wk.on('exit', () => res()); wk.on('error', (e) => { console.error(e); res(); });
  })));
  for (const L of [...LOBBIES.map((l) => l.name), 'even-long', 'even-short']) {
    const rows = STYLES.map((s) => ({ s, a: agg[`${s}|${L}`] })).filter((x) => x.a?.n);
    const best = rows.sort((x, y) => y.a.win / y.a.n - x.a.win / x.a.n)[0];
    console.log(`${L.padEnd(10)} (enemy aim ${(rows[0].a.gap / rows[0].a.n).toFixed(1)} vs yours) ` + STYLES.map((s) => { const a = agg[`${s}|${L}`]; return `${s} ${(100 * a.win / a.n).toFixed(1)}% fk ${(a.fk / a.n).toFixed(1)}-${(a.fd / a.n).toFixed(1)} r ${(a.rating / a.n).toFixed(2)}`; }).join(' | ') + `  best: ${best.s}`);
  }
}
