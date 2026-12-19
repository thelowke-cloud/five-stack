// Ablation: team A = team B with one stat raised for all five. Round win rate of A, per level.
import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMap, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import type { Player } from '../src/engine/types';
import { T } from '../src/engine/round';
if (process.env.T) Object.assign(T, JSON.parse(process.env.T));
const patch = makePatch(1, 1);
const N = +(process.argv[2] ?? 60);
const levels = (process.argv[3] ?? '40,60,80').split(',').map(Number);
const stats = (process.argv[4] ?? 'aim,sense,util,comms,cons,clutch,igl').split(',');
const D = +(process.argv[5] ?? 15);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
// STYLE=tier: both teams play the style field of their level (Tempo low, Structure middle, a mix on top)
const tierStyle = (lvl: number) => process.env.STYLE !== 'tier' ? undefined : { blend: lvl < 50 ? { tempo: 0.8, structure: 0.1, reads: 0.1 } : lvl < 72 ? { tempo: 0.15, structure: 0.7, reads: 0.15 } : { tempo: 1 / 3, structure: 1 / 3, reads: 1 / 3 }, q: 0.75 };
let curLvl = 60;
import { styleInput, teamFit } from '../src/engine/style';
// STYLE=fit: both teams run Structure, executed as well as their roster fits it (utility raises the fit)
const fitStyle = (ps: Player[], iglId: string) => styleInput({ tempo: 0, structure: 1, reads: 0 }, teamFit(ps, iglId), { tempo: 0.4, structure: 0.85, reads: 0.4 });
function side(ps: Player[], name: string, iglId: string): MatchSide {
  return { style: process.env.STYLE === 'fit' ? fitStyle(ps, iglId) : tierStyle(curLvl), orgId: name, name, tag: name, players: ps, bench: [], iglId, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 };
}
const t0 = Date.now();
for (const lvl of levels) {
  curLvl = lvl;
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
