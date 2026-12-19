// Time to simulate full matches (the Autopilot path), and the average round length on screen at 1x.
// Usage: npx tsx scripts/perf-match.ts [matches=40]
import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { buildTimeline } from '../src/viewer/timeline';
const N = +(process.argv[2] ?? 40);
const rng = new Rng('perf'); const taken = new Set<string>(); const patch = makePatch(1, 1);
const mk = (name: string, lvl: number): MatchSide => {
  const players = (['fragger', 'support', 'caller', 'anchor', 'flex'] as const).map((a) => genPlayer(rng, { level: lvl, age: 21, week: 0, archetype: a, taken }));
  return { orgId: name, name, tag: name.slice(0, 3), players, bench: [], iglId: players[2].id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 };
};
const times: number[] = []; let lens = 0, rounds = 0;
for (let i = 0; i < N; i++) {
  const a = mk('A' + i, 45 + (i % 5) * 8), b = mk('B' + i, 45 + (i % 5) * 8);
  const t0 = performance.now();
  const r = playMatch(a, b, { bo: 1, stage: 0, lan: false, patch, seed: `perf${i}`, log: true, week: 0 });
  times.push(performance.now() - t0);
  for (const mp of r.maps) for (const rd of mp.rounds) if (rd.events) { lens += buildTimeline(getMap(mp.map), rd.events).displayLen; rounds++; }
}
times.sort((x, y) => x - y);
console.log(`bo1 full sim with logs: median ${times[Math.floor(N / 2)].toFixed(0)} ms, p90 ${times[Math.floor(N * 0.9)].toFixed(0)} ms over ${N} matches`);
console.log(`round length on screen at 1x: mean ${(lens / Math.max(1, rounds)).toFixed(1)} s over ${rounds} logged rounds`);
