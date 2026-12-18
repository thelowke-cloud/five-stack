import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
const rng = new Rng('ms');
const taken = new Set<string>();
const roles = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
function side(level: number, name: string): MatchSide {
  const players = roles.map((a) => genPlayer(rng, { level, age: 21, week: 0, archetype: a, taken }));
  return { orgId: name, name, tag: name.slice(0, 3).toUpperCase(), players, bench: [], iglId: players[2].id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 };
}
const patch = makePatch(1, 1);
let w = 0; const N = +(process.argv[2] ?? 20); const t0 = Date.now(); let rounds = 0;
for (let i = 0; i < N; i++) {
  const A = side(+(process.argv[3] ?? 60), 'alpha'), B = side(+(process.argv[4] ?? 60), 'beta');
  const r = playMatch(A, B, { bo: 3, stage: 0.2, lan: false, patch, seed: 's' + i, log: false, week: 0 });
  if (r.winner === 0) w++;
  rounds += r.maps.reduce((s, m) => s + m.rounds.length, 0);
  if (i < 3) console.log(r.mapScore, r.maps.map((m) => `${m.map} ${m.score.join('-')} key ${m.keyRounds}`).join(' | '), 'mvp rating', r.lines.find((l) => l.id === r.mvp)?.rating.toFixed(2));
}
console.log(`A wins ${w}/${N}; ${(Date.now() - t0) / N} ms/match; ${(rounds / N).toFixed(1)} rounds/match; ${((Date.now() - t0) / rounds).toFixed(2)} ms/round`);
