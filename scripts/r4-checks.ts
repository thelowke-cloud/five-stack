// Round 4 balance checks (BALANCE.md), full spatial sim. Usage: npx tsx scripts/r4-checks.ts <check> [n]
//   plays     every play's round win across the field at equal skill (random books): none above 60%, none below 35%
//   depth     the same team with six familiar plays a map against two, per tier
//   pool      bo3 and bo5: strong on four maps against excellent on one and weak on the rest
//   rest      a rested five against the same five tired (fatigue 70), and what a lower-bracket run costs
//   copy      a copied play at low familiarity against a well-practised weaker play
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer, nightRecovery } from '../src/engine/player';
import { playMap, playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { PACING } from '../src/engine/pacing';
const PACING_FATIGUE = PACING.fatiguePerMap;
import { makePatch } from '../src/engine/agents';
import { MAP_IDS, START_POOL } from '../src/engine/maps/maps';
import { libraryOf, playById, type Book } from '../src/engine/plays';
import type { Player } from '../src/engine/types';
import { BLEND } from './style-loop';

import { PLAYK, REP, RUSH } from '../src/engine/round';
if (process.env.PLAYKX) Object.assign(PLAYK, JSON.parse(process.env.PLAYKX));
if (process.env.REPX) Object.assign(REP, JSON.parse(process.env.REPX));
if (process.env.RUSHX) Object.assign(RUSH, JSON.parse(process.env.RUSHX));
const check = process.argv[2] ?? 'plays';
const N = +(process.argv[3] ?? 300);
const patch = makePatch(1, 1);
const archs = ['fragger', 'support', 'caller', 'anchor', 'flex'] as const;
const pct = (x: number) => (100 * x).toFixed(1) + '%';

function roster(rng: Rng, lvl: number): Player[] {
  const taken = new Set<string>();
  return archs.map((a) => { const p = genPlayer(rng, { level: lvl, age: 22, week: 0, archetype: a, taken, spread: 6 }); p.traits = []; return p; });
}
const copy = (ps: Player[], tag: string, f: (p: Player) => void = () => {}) => ps.map((p) => { const c = JSON.parse(JSON.stringify(p)) as Player; c.id = tag + p.id; f(c); return c; });
function side(ps: Player[], name: string, book?: Book, mapExp?: Record<string, number>): MatchSide {
  const igl = [...ps].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  const tendency: MatchSide['tendency'] = {}; for (const m of MAP_IDS) tendency[m] = { siteA: 0.5, stackA: 0.5 };
  const mapSkill: Record<string, number> = {};
  if (book) for (const m of MAP_IDS) { const ids = [...(book.active[m]?.atk ?? []), ...(book.active[m]?.def ?? [])].filter((id) => !playById(id)!.pistol); mapSkill[m] = ids.length ? Math.min(1, ids.length / 8) * ids.reduce((a, id) => a + (book.fam[id] ?? 0), 0) / ids.length : 0.1; }
  return { orgId: name, name, tag: name, players: ps, bench: [], iglId: igl.id, mapSkill, tendency, prep: 0, orders: { ...DEFAULT_ORDERS, vetoAuto: true }, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0, style: { blend: BLEND, q: 0.9 }, ...(book ? { book } : {}), ...(mapExp ? { mapExp } : {}) };
}
/** A book with the given plays active on every map (per side: the first k of a shuffled library), at one familiarity. */
function bookOfK(rng: Rng, k: number, fam: number, maps = MAP_IDS): Book {
  const b: Book = { owned: [], active: {}, fam: {} };
  for (const m of maps) {
    b.active[m] = { atk: [], def: [] };
    for (const s of ['atk', 'def'] as const) {
      const lib = libraryOf(m).filter((p) => p.side === s);
      const pistol = lib.filter((p) => p.pistol), rest = rng.shuffle(lib.filter((p) => !p.pistol));
      const chosen = [...pistol.slice(0, 1), ...rest.slice(0, k)];
      b.active[m][s] = chosen.map((p) => p.id);
      for (const p of chosen) { b.owned.push(p.id); b.fam[p.id] = fam; }
    }
  }
  return b;
}
const ctxOf = (seed: string, bo: 1 | 3 | 5 = 1, map?: string) => ({ bo, stage: 0, lan: false, patch, seed, log: false, week: 0, pool: START_POOL, ...(map ? { fixedMap: map } : {}) });

if (check === 'plays') {
  // the field: random books (four to seven plays a side), random familiarity; equal skill (two copies of one roster)
  const tally: Record<string, [number, number]> = {};
  for (let i = 0; i < N; i++) {
    const rng = new Rng('pl' + i);
    const base = roster(rng, 50 + (i % 5) * 6);
    const A = side(copy(base, 'a'), 'A', bookOfK(rng, rng.int(4, 7), rng.range(0.4, 0.9))), B = side(copy(base, 'b'), 'B', bookOfK(rng, rng.int(4, 7), rng.range(0.4, 0.9)));
    const map = MAP_IDS[i % MAP_IDS.length];
    const r = playMap(map, A, B, ctxOf('pl' + i), rng.fork(1), (i % 2) as 0 | 1);
    for (const ti of [0, 1] as const) for (const [id, [w, l]] of Object.entries(r.playRecs![ti])) { const t = (tally[id] ??= [0, 0]); t[0] += w; t[1] += l; }
  }
  // pistol and anti-save plays only run in those rounds, so the economy, not the play, sets their rate: reported apart
  const sit = Object.entries(tally).filter(([id, [w, l]]) => w + l >= 60 && (playById(id)!.pistol || playById(id)!.antiSave)).map(([id, [w, l]]) => ({ id, r: w / (w + l) }));
  console.log(`situational plays (pistol, anti-save): ${sit.length}, ${pct(Math.min(...sit.map((x) => x.r)))}..${pct(Math.max(...sit.map((x) => x.r)))}`);
  const rows = Object.entries(tally).filter(([id, [w, l]]) => w + l >= 60 && !playById(id)!.pistol && !playById(id)!.antiSave).map(([id, [w, l]]) => ({ id, n: w + l, r: w / (w + l) })).sort((a, b) => b.r - a.r);
  const name = (id: string) => `${playById(id)!.name} (${id.split('.')[0]}, ${playById(id)!.side})`;
  console.log(`plays with 60+ rounds: ${rows.length}; best ${name(rows[0].id)} ${pct(rows[0].r)} of ${rows[0].n}; worst ${name(rows[rows.length - 1].id)} ${pct(rows[rows.length - 1].r)} of ${rows[rows.length - 1].n}`);
  console.log(`above 60%: ${rows.filter((x) => x.r > 0.6).map((x) => `${name(x.id)} ${pct(x.r)}`).join('; ') || 'none'}`);
  console.log(`below 35%: ${rows.filter((x) => x.r < 0.35).map((x) => `${name(x.id)} ${pct(x.r)}`).join('; ') || 'none'}`);
  const atk = rows.filter((x) => playById(x.id)!.side === 'atk'), def = rows.filter((x) => playById(x.id)!.side === 'def');
  console.log(`attack plays ${pct(atk[atk.length - 1].r)}..${pct(atk[0].r)}, defence plays ${pct(def[def.length - 1].r)}..${pct(def[0].r)}`);
} else if (check === 'depth') {
  for (const lvl of [40, 55, 70]) {
    let win = 0;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(`dp${lvl}:${i}`);
      const base = roster(rng, lvl);
      const A = side(copy(base, 'a'), 'A', bookOfK(rng, 6, 0.8)), B = side(copy(base, 'b'), 'B', bookOfK(rng, 2, 0.8));
      const r = playMap(MAP_IDS[i % MAP_IDS.length], A, B, ctxOf(`dp${lvl}:${i}`), rng.fork(1), (i % 2) as 0 | 1);
      if (r.winner === 0) win++;
    }
    console.log(`level ${lvl}: six familiar plays against two win ${pct(win / N)} of maps`);
  }
} else if (check === 'pool') {
  for (const bo of [3, 5] as const) {
    let win = 0;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(`po${bo}:${i}`);
      const base = roster(rng, 58);
      const pool = START_POOL;
      // A: good on four maps (four plays a side at 75%), weak on the fifth; B: excellent on one (six at 95%), thin elsewhere (two at 25%)
      const bookA = bookOfK(rng, 4, 0.75), bookB = bookOfK(rng, 2, 0.25);
      const weakA = pool[i % pool.length], bestB = pool[(i + 2) % pool.length];
      const thin = bookOfK(rng, 1, 0.25, [weakA]); bookA.active[weakA] = thin.active[weakA]; Object.assign(bookA.fam, thin.fam);
      const star = bookOfK(rng, 6, 0.95, [bestB]); bookB.active[bestB] = star.active[bestB]; Object.assign(bookB.fam, star.fam);
      const expA: Record<string, number> = {}, expB: Record<string, number> = {};
      for (const m of pool) { expA[m] = m === weakA ? 0.1 : 0.8; expB[m] = m === bestB ? 1 : 0.2; }
      const A = side(copy(base, 'a'), 'A', bookA, expA), B = side(copy(base, 'b'), 'B', bookB, expB);
      const r = playMatch(A, B, ctxOf(`po${bo}:${i}`, bo));
      if (r.winner === 0) win++;
    }
    console.log(`bo${bo}: strong on four maps beats excellent on one in ${pct(win / N)} of series`);
  }
} else if (check === 'book1') {
  // one map: a practised four-play book against a thin, barely known two-play book (no veto)
  let win = 0;
  for (let i = 0; i < N; i++) {
    const rng = new Rng(`b1:${i}`);
    const base = roster(rng, 58);
    const A = side(copy(base, 'a'), 'A', bookOfK(rng, 4, 0.75)), B = side(copy(base, 'b'), 'B', bookOfK(rng, 2, 0.25));
    if (playMap(START_POOL[i % START_POOL.length], A, B, ctxOf(`b1:${i}`), rng.fork(1), (i % 2) as 0 | 1).winner === 0) win++;
  }
  console.log(`one map: four plays at 75% against two at 25% wins ${pct(win / N)}`);
} else if (check === 'rest') {
  for (const lvl of [45, 60]) {
    let win = 0;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(`rs${lvl}:${i}`);
      const base = roster(rng, lvl);
      const book = bookOfK(rng, 4, 0.6);
      const A = side(copy(base, 'a', (p) => { p.fatigue = 10; }), 'A', book), B = side(copy(base, 'b', (p) => { p.fatigue = 70; }), 'B', book);
      if (playMap(MAP_IDS[i % MAP_IDS.length], A, B, ctxOf(`rs${lvl}:${i}`), rng.fork(1), (i % 2) as 0 | 1).winner === 0) win++;
    }
    console.log(`level ${lvl}: rested five (fatigue 10) against the same five tired (70) wins ${pct(win / N)} of maps`);
  }
  // a lower-bracket run (round 5, in days): both finalists start at fatigue 30. The lower-bracket team plays two extra
  // bo3s on the two days before the final (3 maps, then 2); everyone sleeps each night (nightRecovery); then the rest
  // day before the final. The upper-bracket team only sleeps.
  const fake = (f: number) => ({ fatigue: f, traits: [] } as unknown as Player);
  const night = (f: number) => { const p = fake(f); nightRecovery(p); return p.fatigue; };
  let lb = 30, ub = 30;
  lb = night(lb + 3 * PACING_FATIGUE); ub = night(ub);
  lb = night(lb + 2 * PACING_FATIGUE); ub = night(ub);
  lb = night(lb); ub = night(ub);   // the rest day
  let win = 0;
  for (let i = 0; i < N; i++) {
    const rng = new Rng(`lb:${i}`);
    const base = roster(rng, 62);
    const book = bookOfK(rng, 5, 0.7);
    const A = side(copy(base, 'a', (p) => { p.fatigue = lb; }), 'A', book), B = side(copy(base, 'b', (p) => { p.fatigue = ub; }), 'B', book);
    if (playMatch(A, B, ctxOf(`lb:${i}`, 3)).winner === 0) win++;
  }
  console.log(`lower-bracket run: fatigue ${lb.toFixed(1)} against ${ub.toFixed(1)} going into the final (after the rest day); the lower-bracket team wins ${pct(win / N)} of bo3 finals at equal skill`);
} else if (check === 'copy') {
  // first find a strong and a weaker execute on Kiln from the field, then: strong play copied (15%) against weaker play practised (90%)
  const lib = libraryOf('kiln').filter((p) => p.side === 'atk' && (p.kind === 'exec' || p.kind === 'rush' || p.kind === 'split'));
  const rate = (id: string, fam: number, seed: string) => {
    let w = 0, n = 0;
    for (let i = 0; i < N; i++) {
      const rng = new Rng(seed + i);
      const base = roster(rng, 58);
      const bookA: Book = { owned: [id], active: { kiln: { atk: [id], def: [] } }, fam: { [id]: fam } };
      const bookB = bookOfK(rng, 4, 0.6, ['kiln']);
      const A = side(copy(base, 'a'), 'A', bookA), B = side(copy(base, 'b'), 'B', bookB);
      const r = playMap('kiln', A, B, ctxOf(seed + i), rng.fork(1), 0);
      const rec = r.playRecs![0][id] ?? [0, 0]; w += rec[0]; n += rec[0] + rec[1];
    }
    return w / n;
  };
  const scored = lib.map((p) => ({ id: p.id, r: rate(p.id, 0.9, 'cs') })).sort((a, b) => b.r - a.r);
  const strong = scored[0], weak = scored[scored.length - 1];
  const copied = rate(strong.id, 0.15, 'cc');
  console.log(`Kiln attack plays at 90%: best ${playById(strong.id)!.name} ${pct(strong.r)}, weakest ${playById(weak.id)!.name} ${pct(weak.r)} of attack rounds`);
  console.log(`${playById(strong.id)!.name} copied at 15% familiarity: ${pct(copied)}; the weaker play practised (90%): ${pct(weak.r)}`);
}
void clamp;
