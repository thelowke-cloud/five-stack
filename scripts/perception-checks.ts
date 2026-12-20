// Perception round balance checks (BALANCE.md): full spatial sim, two copies of one roster with one thing changed.
//   react    20 ms of reaction against 10 points of aim, per tier
//   fastdumb a fast, low-sense five against a slow, smart five, per tier (should win low and lose high)
//   cone     the share of kills that start outside the victim's view, per tier (should fall with tier)
//   move     the same team running its executes against walking them: attack round win and time to plant
// Usage: npx tsx scripts/perception-checks.ts <check> [maps per tier=400]
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer, reactOf } from '../src/engine/player';
import { playMap, DEFAULT_ORDERS, roundTap, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import type { Player } from '../src/engine/types';
import type { Movement } from '../src/engine/plan';
import { BLEND } from './style-loop';
import { VIS } from '../src/engine/round';
if (process.env.VISX) Object.assign(VIS, JSON.parse(process.env.VISX));

const check = process.argv[2] ?? 'react';
const N = +(process.argv[3] ?? 400);
const TIERS = [40, 55, 70];
const patch = makePatch(1, 1);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;

function roster(rng: Rng, lvl: number): Player[] {
  const taken = new Set<string>();
  return archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 22, week: 0, archetype: a, taken, spread: 6 }); p.traits = []; return p; });
}
function copy(ps: Player[], tag: string, f: (p: Player) => void = () => {}): Player[] {
  return ps.map((p) => { const c = JSON.parse(JSON.stringify(p)) as Player; c.id = tag + p.id; c.react = reactOf(p); f(c); return c; });
}
function side(ps: Player[], name: string, move?: Movement, blend = BLEND): MatchSide {
  const igl = [...ps].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  const tendency: MatchSide['tendency'] = {};
  for (const m of MAP_IDS) tendency[m] = { siteA: 0.5, stackA: 0.5 };
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0, style: { blend, q: 0.9 }, ...(move ? { move } : {}) };
}
interface Out { win: number; atk: number; kills: number; outCone: number; plantT: number; plants: number; atkRounds: number }
function run(lvl: number, seed: string, mkA: (b: Player[]) => Player[], mkB: (b: Player[]) => Player[], moveA?: Movement, moveB?: Movement, blendB = BLEND): Out {
  const rng = new Rng(seed + lvl);
  const o: Out = { win: 0, atk: 0, kills: 0, outCone: 0, plantT: 0, plants: 0, atkRounds: 0 };
  roundTap.fn = (res, atkTeam) => {
    if (atkTeam !== 0) return;
    if (res.planted && res.plantT >= 0) { o.plantT += res.plantT; o.plants++; }
  };
  for (let i = 0; i < N; i++) {
    const base = roster(rng, lvl);
    const A = side(mkA(base), 'A', moveA), B = side(mkB(base), 'B', moveB, blendB);
    const r = playMap(MAP_IDS[i % MAP_IDS.length], A, B, { bo: 1, stage: 0, lan: false, patch, seed: `${seed}:${lvl}:${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
    if (r.winner === 0) o.win++;
    for (const rd of r.rounds) if (rd.atkTeam === 0) { o.atkRounds++; if (rd.winner === 0) o.atk++; }
    for (const t of r.perc ?? []) { o.kills += t.kills; o.outCone += t.outCone; }
  }
  roundTap.fn = null;
  return o;
}
const pct = (x: number) => (100 * x).toFixed(1) + '%';
const shift = (p: Player, k: keyof Player['stats'], d: number) => { p.stats[k] = clamp(p.stats[k] + d, 1, 99); };

for (const lvl of TIERS) {
  if (check === 'react') {
    // A is 20 ms quicker, B aims 10 points better (B's reaction stays as it was: the two are separate now)
    const r = run(lvl, 'rx', (b) => copy(b, 'a', (p) => { p.react = reactOf(p) - 20; }), (b) => copy(b, 'b', (p) => shift(p, 'aim', 10)));
    console.log(`level ${lvl}: 20 ms quicker beats 10 aim in ${pct(r.win / N)} of maps`);
  } else if (check === 'fastdumb') {
    // fast and raw against slow and smart (FD=ms,sense; default 25 ms quicker and 15 less game sense against the mirror)
    const [ms, se] = (process.env.FD ?? '25,15').split(',').map(Number);
    const r = run(lvl, 'fd', (b) => copy(b, 'a', (p) => { p.react = reactOf(p) - ms; shift(p, 'sense', -se); }), (b) => copy(b, 'b', (p) => { p.react = reactOf(p) + ms; shift(p, 'sense', se); }));
    console.log(`level ${lvl}: fast low-sense five (${ms} ms quicker, ${se} less sense, against the mirror) wins ${pct(r.win / N)} of maps`);
  } else if (check === 'cone') {
    const r = run(lvl, 'oc', (b) => copy(b, 'a'), (b) => copy(b, 'b'));
    console.log(`level ${lvl}: ${pct(r.outCone / Math.max(1, r.kills))} of kills began outside the victim's view (${r.kills} kills)`);
  } else if (check === 'move3') {
    // round 5: run, mixed and quiet against three common defence setups (the pure styles: aggressive peeks,
    // a structured hold with stalls, a read-and-react defence that listens). Each should be best against one.
    const setups = { peeks: { tempo: 1, structure: 0, reads: 0 }, hold: { tempo: 0, structure: 1, reads: 0 }, listen: { tempo: 0, structure: 0, reads: 1 } } as const;
    for (const [sn, bl] of Object.entries(setups)) {
      const rs = (['run', 'mixed', 'quiet'] as Movement[]).map((mv) => ({ mv, r: run(lvl, 'm3' + sn, (b) => copy(b, 'a'), (b) => copy(b, 'b'), mv, undefined, bl) }));
      console.log(`level ${lvl}, against ${sn}: ${rs.map((x) => `${x.mv} ${pct(x.r.atk / x.r.atkRounds)}`).join(', ')}; best ${rs.sort((a, b) => b.r.atk / b.r.atkRounds - a.r.atk / a.r.atkRounds)[0].mv}`);
    }
  } else if (check === 'move') {
    const run1 = run(lvl, 'mv', (b) => copy(b, 'a'), (b) => copy(b, 'b'), 'run');
    const walk = run(lvl, 'mv', (b) => copy(b, 'a'), (b) => copy(b, 'b'), 'quiet');
    const mixed = run(lvl, 'mv', (b) => copy(b, 'a'), (b) => copy(b, 'b'), 'mixed');
    for (const [name, r] of [['running', run1], ['walking near the sites', mixed], ['walking all the way', walk]] as const) console.log(`level ${lvl}: ${name} — attack rounds won ${pct(r.atk / r.atkRounds)}, maps ${pct(r.win / N)}, plant at ${(r.plantT / Math.max(1, r.plants)).toFixed(1)} s (${pct(r.plants / r.atkRounds)} of attack rounds)`);
  }
}
