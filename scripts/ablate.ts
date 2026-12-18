// Ablation: team A = team B with one stat raised for all five. Round win rate of A, per level.
import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMap, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import type { Player } from '../src/engine/types';
const patch = makePatch(1, 1);
const N = +(process.argv[2] ?? 60);
const levels = (process.argv[3] ?? '40,60,80').split(',').map(Number);
const stats = (process.argv[4] ?? 'aim,sense,util,comms,cons,clutch,igl').split(',');
const D = +(process.argv[5] ?? 15);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
function side(ps: Player[], name: string, iglId: string): MatchSide {
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 };
}
const t0 = Date.now();
for (const lvl of levels) {
  const row: string[] = [];
  for (const st of stats) {
    const rng = new Rng(`ab${lvl}${st}`); const taken = new Set<string>();
    let won = 0, tot = 0, maps = 0;
    for (let i = 0; i < N; i++) {
      const base = archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 21, week: 0, archetype: a, taken, spread: 5 }); p.traits = []; return p; });
      const A = base.map((p) => ({ ...p, id: p.id + 'a', stats: { ...p.stats } }));
      const B = base.map((p) => ({ ...p, id: p.id + 'b', stats: { ...p.stats } }));
      if (st === 'igl') { A[2].stats.comms += D; A[2].stats.sense += D; }
      else for (const p of A) (p.stats as Record<string, number>)[st] = Math.min(99, (p.stats as Record<string, number>)[st] + D);
      const r = playMap(MAP_IDS[i % 5], side(A, 'A', A[2].id), side(B, 'B', B[2].id), { bo: 1, stage: 0, lan: false, patch, seed: `ab${lvl}${st}${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
      for (const rd of r.rounds) { tot++; if (rd.winner === 0) won++; }
      if (r.winner === 0) maps++;
    }
    row.push(`${st} ${(won / tot * 100).toFixed(0)}%/${(maps / N * 100).toFixed(0)}%`);
  }
  console.log(`L${lvl}: ${row.join('  ')}`);
}
console.log(((Date.now() - t0) / 1000).toFixed(0) + 's');
