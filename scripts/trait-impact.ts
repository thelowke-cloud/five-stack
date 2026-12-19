// Trait impact on round win rate, and the skin cap check. Full spatial sim.
import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMap, playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import type { Player } from '../src/engine/types';
const patch = makePatch(1, 1);
const N = +(process.argv[2] ?? 40);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
function side(ps: Player[], name: string, skin = 0): MatchSide {
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: ps[2].id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: skin, chemistry: 0, analyst: 0, coach: 0 };
}
function pair(rng: Rng, lvl: number) {
  const taken = new Set<string>();
  const base = archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 21, week: 0, archetype: a, taken, spread: 5 }); p.traits = []; return p; });
  return { A: base.map((p) => ({ ...p, id: p.id + 'a', stats: { ...p.stats }, traits: [] as string[] })), B: base.map((p) => ({ ...p, id: p.id + 'b', stats: { ...p.stats }, traits: [] as string[] })) };
}
const traits: [string, number][] = [['fearless', 0.9], ['nervous', 0.9], ['pistol_tilt', 0], ['hot_head', 0], ['ice_veins', 0.9], ['clutch_gene', 0], ['metronome', 0], ['streaky', 0], ['eco_demon', 0], ['quiet_genius', 0], ['leader', 0], ['util_nerd', 0], ['info_hoarder', 0], ['one_tap', 0], ['comeback', 0], ['baiter', 0], ['entry_king', 0]];
if (!process.env.SKINS_ONLY) {
console.log('| trait | stage | round win % with trait on all five |');
console.log('|---|---|---|');
for (const [t, stage] of traits) {
  let won = 0, tot = 0;
  for (let i = 0; i < N; i++) {
    const rng = new Rng(`tr${t}${i}`); const { A, B } = pair(rng, 62);
    for (const p of A) p.traits = [t];
    const r = playMap(MAP_IDS[i % 5], side(A, 'A'), side(B, 'B'), { bo: 1, stage, lan: stage > 0.5, patch, seed: `tr${t}${i}`, log: false, week: 0 }, rng.fork(1), (i % 2) as 0 | 1);
    for (const rd of r.rounds) { tot++; if (rd.winner === 0) won++; }
  }
  console.log(`| ${t} | ${stage} | ${(won / tot * 100).toFixed(1)}% |`);
}
}
// skins: the same bo3 with and without the maximum skin bonus (5%)
let wSkin = 0, wNo = 0; const M = N * 3;
for (let i = 0; i < M; i++) {
  const rng = new Rng(`sk${i}`); const { A, B } = pair(rng, 60);
  const r1 = playMatch(side(A, 'A', 0.05), side(B, 'B'), { bo: 3, stage: 0.3, lan: false, patch, seed: `sk${i}`, log: false, week: 0 });
  const r0 = playMatch(side(A, 'A', 0), side(B, 'B'), { bo: 3, stage: 0.3, lan: false, patch, seed: `sk${i}`, log: false, week: 0 });
  if (r1.winner === 0) wSkin++; if (r0.winner === 0) wNo++;
}
console.log(`\nSkins: max bonus (5%) wins ${(wSkin / M * 100).toFixed(1)}% of identical bo3s vs ${(wNo / M * 100).toFixed(1)}% without (${M} matches). Difference ${((wSkin - wNo) / M * 100).toFixed(1)} points.`);
