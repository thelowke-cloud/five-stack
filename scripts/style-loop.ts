// Style loop check: full spatial sim, equal skill (identical rosters), N maps per pairing.
// Usage: npx tsx scripts/style-loop.ts [maps=300] [q=0.9]
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMap, DEFAULT_ORDERS, roundTap, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import { STAT_KEYS, type Player } from '../src/engine/types';
import { ST, type StyleBlend, type StyleId } from '../src/engine/round';
if (process.env.ST) Object.assign(ST, JSON.parse(process.env.ST));

const N = +(process.argv[2] ?? 300);
const Q = +(process.argv[3] ?? 0.9);
const patch = makePatch(1, 1);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
export const PURE: Record<StyleId, StyleBlend> = { tempo: { tempo: 1, structure: 0, reads: 0 }, structure: { tempo: 0, structure: 1, reads: 0 }, reads: { tempo: 0, structure: 0, reads: 1 } };
const BLEND: StyleBlend = { tempo: 1 / 3, structure: 1 / 3, reads: 1 / 3 };

function roster(rng: Rng, lvl: number, tag: string): Player[] {
  const taken = new Set<string>();
  return archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 22, week: 0, archetype: a, taken, spread: 6 }); p.traits = []; p.id = tag + p.id; return p; });
}
function clone(ps: Player[], tag: string, delta = 0): Player[] {
  return ps.map((p) => { const c = JSON.parse(JSON.stringify(p)) as Player; c.id = tag + p.id; for (const k of STAT_KEYS) c.stats[k] = clamp(c.stats[k] + delta, 1, 99); return c; });
}
function side(ps: Player[], name: string, blend: StyleBlend, q: number, rng: Rng, prep = 0): MatchSide {
  const igl = [...ps].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  const tendency: MatchSide['tendency'] = {};
  for (const m of MAP_IDS) tendency[m] = { siteA: clamp(0.5 + rng.gauss(0, 0.22), 0.1, 0.9), stackA: clamp(0.5 + rng.gauss(0, 0.2), 0.1, 0.9) };
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency, prep, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0, style: { blend, q } };
}

export interface PairOut { maps: number; win: number; rAtk: number; rDef: number; rounds: number; sc: Record<string, number> }
export function pair(a: StyleBlend, b: StyleBlend, n: number, seed: string, opts: { q?: number; qb?: number; delta?: number; lvl?: number } = {}): PairOut {
  const rng = new Rng(seed);
  let win = 0, ra = 0, na = 0, rd = 0, nd = 0;
  const sc: Record<string, number> = {};
  const add = (k: string, v: number) => { sc[k] = (sc[k] ?? 0) + v; };
  roundTap.fn = (res, atkTeam) => {
    const key = `${res.styles[0]?.[0] ?? '-'}${res.styles[1]?.[0] ?? '-'}`; // atk style, def style
    add(key + ':n', 1); if (res.winner === 'atk') add(key + ':w', 1);
    const c = res.sc;
    add(key + ':stall', c.stallThrown); add(key + ':stallHits', c.stallHits); add(key + ':baited', c.baited);
    add(key + ':stackHit', +c.stackHit); if (c.stackHit && res.winner === 'atk') add(key + ':stackHitW', 1); if (c.stackDodged && res.winner === 'atk') add(key + ':dodgedW', 1);
    if (c.stallThrown && res.winner === 'atk') add(key + ':stallW', 1); if (c.stallThrown) add(key + ':stallR', 1); if (c.baited && res.winner === 'atk') add(key + ':baitW', 1); if (c.baited) add(key + ':baitR', 1);
    if (res.site) { add(key + ':site' + res.site, 1); }
    if (c.burntAtGo) { add(key + ':burnt', 1); if (res.winner === 'atk') add(key + ':burntW', 1); } add(key + ':dodged', +c.stackDodged); add(key + ':peekK', c.peekKills); add(key + ':peekD', c.peekDeaths);
    add(key + ':lurkK', c.lurkKills); add(key + ':known', c.knownSpot); add(key + ':anti', c.antiExec); if (c.antiExec) { add(key + ':antiR', 1); if (res.winner === 'atk') add(key + ':antiW', 1); } add(key + ':contact', res.firstContactT); add(key + ':utilPreA', c.utilPre[0]); add(key + ':dur', res.duration);
    add(key + ':open:' + res.opening.split(':')[0], 1);
    void atkTeam;
  };
  for (let i = 0; i < n; i++) {
    const lvl = opts.lvl ?? 50 + (i % 5) * 6;
    const base = roster(rng, lvl, 'x');
    const A = side(clone(base, 'a', opts.delta ?? 0), 'A', a, opts.q ?? Q, rng), B = side(clone(base, 'b'), 'B', b, opts.qb ?? opts.q ?? Q, rng);
    const map = MAP_IDS[i % MAP_IDS.length];
    const r = playMap(map, A, B, { bo: 1, stage: 0, lan: false, patch, seed: `${seed}:${i}`, log: false, week: 0 }, rng.fork(i), (i % 2) as 0 | 1);
    if (r.winner === 0) win++;
    for (const rd0 of r.rounds) {
      if (rd0.atkTeam === 0) { na++; if (rd0.winner === 0) ra++; } else { nd++; if (rd0.winner === 0) rd++; }
    }
  }
  return { maps: n, win: win / n, rAtk: ra / Math.max(1, na), rDef: rd / Math.max(1, nd), rounds: na + nd, sc };
}

const pct = (x: number) => (100 * x).toFixed(1) + '%';
if (process.argv[1]?.endsWith('style-loop.ts')) {
  const only = process.env.ONLY?.split(',');
  if (process.env.EDGES) {
    // round-edge matrix: M[x][y] = attack round win of style x against defence style y
    const M: Record<string, number> = {};
    for (const [x, y] of ([['structure', 'tempo'], ['tempo', 'reads'], ['reads', 'structure']] as [StyleId, StyleId][]).filter(([x]) => !process.env.PAIRS || process.env.PAIRS.includes(x[0]))) {
      const r = pair(PURE[x], PURE[y], N, (process.env.SEED ?? 'edge:') + x + y);
      M[x[0] + y[0]] = r.rAtk; M[y[0] + x[0]] = 1 - r.rDef;
      console.log(`${x} v ${y}: maps ${pct(r.win)}  edge ${((r.rAtk - (1 - r.rDef)) * 100).toFixed(1)}  (${x} atk ${pct(r.rAtk)}, ${y} atk ${pct(1 - r.rDef)})`);
    }
    process.exit(0);
  }
  const rows: [string, StyleBlend, StyleBlend, object?][] = [
    ['structure > tempo', PURE.structure, PURE.tempo],
    ['tempo > reads', PURE.tempo, PURE.reads],
    ['reads > structure', PURE.reads, PURE.structure],
    ['mirror tempo', PURE.tempo, PURE.tempo],
    ['mirror structure', PURE.structure, PURE.structure],
    ['mirror reads', PURE.reads, PURE.reads],
    ['blend v tempo', BLEND, PURE.tempo],
    ['blend v structure', BLEND, PURE.structure],
    ['blend v reads', BLEND, PURE.reads],
    ['+8 tempo into structure', PURE.tempo, PURE.structure, { delta: 8 }],
    ['+8 reads into tempo', PURE.reads, PURE.tempo, { delta: 8 }],
    ['+8 structure into reads', PURE.structure, PURE.reads, { delta: 8 }],
    ['+8 no style (both blend)', BLEND, BLEND, { delta: 8 }],
  ];
  for (const [name, a, b, o] of rows) {
    if (only && !only.some((x) => name.includes(x))) continue;
    const t0 = Date.now();
    const r = pair(a, b, N, 'loop:' + name, o as object);
    if (process.env.DIAG) for (const key of [...new Set(Object.keys(r.sc).map((k) => k.split(':')[0]))]) {
      const g = (k: string) => r.sc[key + ':' + k] ?? 0; const n = g('n');
      const opens = Object.keys(r.sc).filter((k) => k.startsWith(key + ':open:')).map((k) => `${k.split(':')[2]} ${(100 * r.sc[k] / n).toFixed(0)}`).join(' ');
      console.log(`   ${key} cond: stackHit win ${pct(g('stackHitW') / Math.max(1, g('stackHit')))} dodged win ${pct(g('dodgedW') / Math.max(1, g('dodged')))} stall-round win ${pct(g('stallW') / Math.max(1, g('stallR')))} (${pct(g('stallR') / n)} of rounds) baited win ${pct(g('baitW') / Math.max(1, g('baitR')))} (${pct(g('baitR') / n)}) burnt ${pct(g('burnt') / n)} burntW ${pct(g('burntW') / Math.max(1, g('burnt')))} known ${(g('known') / n).toFixed(2)} anti ${(g('anti') / n).toFixed(2)} antiR ${pct(g('antiR') / n)} antiW ${pct(g('antiW') / Math.max(1, g('antiR')))} siteA ${pct(g('siteA') / Math.max(1, g('siteA') + g('siteB')))}`);
      console.log(`   ${key} atk ${pct(g('w') / n)} stall ${(g('stall') / n).toFixed(2)} hits ${(g('stallHits') / n).toFixed(2)} baited ${(g('baited') / n).toFixed(2)} stack ${pct(g('stackHit') / n)} dodged ${pct(g('dodged') / n)} peekK ${(g('peekK') / n).toFixed(2)} peekD ${(g('peekD') / n).toFixed(2)} lurkK ${(g('lurkK') / n).toFixed(2)} contact ${(g('contact') / n).toFixed(1)} utilPre ${(g('utilPreA') / n).toFixed(1)} | ${opens}`);
    }
    console.log(`${name.padEnd(26)} maps ${pct(r.win)}  rounds atk ${pct(r.rAtk)} def ${pct(r.rDef)}  (${r.maps} maps, ${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
}
