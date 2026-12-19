// Which roster type wins at each tier? Full spatial sim, each tier in its own format.
// Types are built on the same wage budget. See BALANCE.md.
import { Rng, clamp } from '../src/engine/rng';
import { genPlayer, overall, wageAsk, absenceChance, starChemistry } from '../src/engine/player';
import { playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS } from '../src/engine/maps/maps';
import type { Player } from '../src/engine/types';
import { PACING } from '../src/engine/pacing';
import { styleInput, teamFit, pure, norm, STYLE_IDS, type StyleBlend, type StyleId } from '../src/engine/style';

// Each roster type plays the book that suits it (as the style-aware balance policies do); the
// tier's field plays the tier's typical style: Tempo at the bottom, Structure in the middle, a mix on top.
const BOOK: Record<string, StyleBlend | 'fit'> = { aim: pure('tempo'), balanced: pure('reads'), deep: pure('structure'), stars: 'fit', field: 'fit' };
function bookFor(type: string, ps: Player[], tierBlend: StyleBlend): MatchSide['style'] {
  if (process.env.NO_STYLE) return undefined;
  const st = ps.slice(0, 5);
  const igl = [...st].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  const fit = teamFit(st, igl.id);
  let b: StyleBlend;
  if (type === 'field') b = tierBlend;
  else { const want = BOOK[type]; b = want === 'fit' ? pure(STYLE_IDS.reduce((a, k) => (fit[k] > fit[a] ? k : a), 'tempo' as StyleId)) : want; }
  const fam = { tempo: 0.4 + 0.45 * b.tempo, structure: 0.4 + 0.45 * b.structure, reads: 0.4 + 0.45 * b.reads };
  return styleInput(b, fit, fam);
}

export type RType = 'aim' | 'balanced' | 'deep' | 'stars';
const patch = makePatch(1, 1);

/** Build a roster type at the same weekly wage budget as a balanced six at this level. */
export function buildRoster(type: RType, lvl: number, rng: Rng, taken: Set<string>): Player[] {
  const seed = rng.nextU32();
  const target = cost(buildRaw('balanced', lvl, new Rng(seed), new Set()));
  let lo = lvl - 15, hi = lvl + 10;
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (cost(buildRaw(type, mid, new Rng(seed), new Set())) > target) hi = mid; else lo = mid; }
  return buildRaw(type, lo, new Rng(seed), taken);
}

export function buildRaw(type: RType, lvl: number, rng: Rng, taken: Set<string>): Player[] {
  const g = (a: Parameters<typeof genPlayer>[1]['archetype'], l: number, cons = 0) => { const p = genPlayer(rng, { level: l, age: 21, week: 0, archetype: a, taken, spread: 4 }); p.traits = []; p.stats.cons = clamp(p.stats.cons + cons, 1, 99); return p; };
  if (type === 'aim') return [g('fragger', lvl + 1), g('fragger', lvl + 1), g('fragger', lvl + 1), g('fragger', lvl + 1), g('fragger', lvl + 1), g('fragger', lvl - 6)];
  if (type === 'balanced') return [g('fragger', lvl), g('support', lvl), g('caller', lvl), g('anchor', lvl), g('flex', lvl), g('flex', lvl - 6)];
  if (type === 'deep') return [g('fragger', lvl, 9), g('support', lvl, 9), g('caller', lvl, 9), g('anchor', lvl, 9), g('support', lvl, 9), g('anchor', lvl - 1, 9), g('flex', lvl - 1, 9)];
  // stars: two expensive players with stage traits, three cheap ones
  const s1 = g('fragger', lvl + 9); s1.traits = ['fearless', 'nerves_of_lan']; s1.stats.clutch = clamp(s1.stats.clutch + 6, 1, 99);
  const s2 = g('flex', lvl + 8); s2.traits = ['fearless', 'ice_veins']; s2.stats.clutch = clamp(s2.stats.clutch + 6, 1, 99);
  return [s1, s2, g('caller', lvl - 5), g('support', lvl - 6), g('anchor', lvl - 6), g('flex', lvl - 9)];
}

export function cost(ps: Player[]): number { return ps.reduce((s, p) => s + wageAsk(p, 0), 0); }

function side(name: string, ps: Player[], mapSkill: Record<string, number>, prep: number, rng?: Rng, lvl = 50): MatchSide {
  // illness and burnout: tired players miss matches; the bench (or a stand-in) plays
  let avail = ps.filter((p) => !rng || !rng.chance(absenceChance(p)));
  while (avail.length < 5 && rng) { const sub = genPlayer(rng, { level: lvl - 12, age: 20, week: 0, taken: new Set(), archetype: 'flex' }); sub.traits = []; avail.push(sub); }
  // rotate: tired starters sit if a bench player is close enough
  const sorted = [...avail];
  const st = sorted.slice(0, 5), bench = sorted.slice(5);
  for (let i = 0; i < st.length; i++) {
    const b = bench.findIndex((x) => overall(x.stats) >= overall(st[i].stats) - 6 && st[i].fatigue > 45 && x.fatigue < st[i].fatigue - 25);
    if (b >= 0) { const t = st[i]; st[i] = bench[b]; bench[b] = t; }
  }
  const igl = [...st].sort((a, b) => b.stats.comms + b.stats.sense - a.stats.comms - a.stats.sense)[0];
  return { orgId: name, name, tag: name, players: st, bench, iglId: igl.id, mapSkill, tendency: {}, prep, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: starChemistry(st), analyst: prep, coach: 0 };
}

export interface TierSpec { blend?: StyleBlend; name: string; lvl: number; bo: 1 | 3 | 5; stage: number; matchesPerWeek: number; games: number; prep: number; lan: boolean; knockout: boolean }
export const TIERS: TierSpec[] = [
  { blend: norm({ tempo: 0.8, structure: 0.1, reads: 0.1 }), name: 'bottom (Open-Advanced ladder, bo1 league)', lvl: 42, bo: 1, stage: 0, matchesPerWeek: 1.5, games: 10, prep: 0, lan: false, knockout: false },
  { blend: norm({ tempo: 0.15, structure: 0.7, reads: 0.15 }), name: 'middle (Elite-Challengers, bo3 league, busy schedule)', lvl: +(process.env.MID_LVL ?? 66), bo: 3, stage: 0.25, matchesPerWeek: 1.2, games: +(process.env.MID_GAMES ?? 20), prep: 0.2, lan: false, knockout: false },
  { blend: norm({ tempo: 0.34, structure: 0.33, reads: 0.33 }), name: 'top (circuit knockouts, bo3/bo5 on stage)', lvl: 79, bo: 3, stage: 0.85, matchesPerWeek: 1.5, games: 6, prep: 0.7, lan: true, knockout: true },
];

export function runTier(spec: TierSpec, seasons: number, seed: string): Record<RType, { w: number; n: number }> {
  const types: (RType | 'field')[] = ['aim', 'balanced', 'deep', 'stars', 'field', 'field'];
  const res = Object.fromEntries(types.map((t) => [t, { w: 0, n: 0 }])) as Record<RType | 'field', { w: number; n: number }>;
  for (let s = 0; s < seasons; s++) {
    const rng = new Rng(`${seed}:${spec.lvl}:${s}`); const taken = new Set<string>();
    const teams = types.map((t) => ({ t, ps: buildRoster(t === 'field' ? 'balanced' : t, spec.lvl, rng, taken), maps: Object.fromEntries(MAP_IDS.map((m) => [m, clamp(0.35 + spec.lvl / 200 + rng.gauss(0, 0.08), 0.1, 0.95)])) }));
    // a run of matches: every pair meets, fatigue carries between matchdays
    for (let g = 0; g < spec.games; g++) {
      const order = rng.shuffle([...teams]);
      for (let i = 0; i < order.length; i += 2) {
        const A = order[i], B = order[i + 1];
        const sa = side(A.t, A.ps, A.maps, spec.prep, rng, spec.lvl), sb = side(B.t, B.ps, B.maps, spec.prep, rng, spec.lvl);
        const tb = spec.blend ?? norm({ tempo: 1, structure: 1, reads: 1 });
        sa.style = bookFor(A.t, sa.players, tb); sb.style = bookFor(B.t, sb.players, tb);
        const bo = spec.knockout && g === spec.games - 1 ? 5 : spec.bo;
        const r = playMatch(sa, sb, { bo, stage: spec.stage, lan: spec.lan, patch, seed: `${seed}${s}:${g}:${i}`, log: false, week: 0, fixedMap: bo === 1 ? MAP_IDS[g % 5] : undefined });
        res[A.t].n++; res[B.t].n++;
        if (r.winner === 0) res[A.t].w++; else res[B.t].w++;
        // fatigue from maps played, morale from results
        for (const [side_, ok] of [[sa, r.winner === 0], [sb, r.winner === 1]] as const) {
          for (const p of side_.players) { p.fatigue = clamp(p.fatigue + PACING.fatiguePerMap * r.maps.length, 0, 100); p.morale = clamp(p.morale + (ok ? 3 : -3), 0, 100); }
        }
      }
      // recovery between matchdays
      for (const tm of teams) for (const p of tm.ps) p.fatigue = clamp(p.fatigue - PACING.fatigueRecoverPerWeek / spec.matchesPerWeek, 0, 100);
    }
    if (process.env.RT_DEBUG && s === 0) for (const tm of teams) console.log(tm.t, tm.ps.map((p) => `${Math.round(p.fatigue)}/${Math.round(overall(p.stats))}`).join(' '));
  }
  return res;
}

if (process.env.RT_MAIN) {
  const seasons = +(process.argv[2] ?? 6);
  const rng = new Rng('cost');
  for (const t of ['aim', 'balanced', 'deep', 'stars'] as RType[]) console.log(t, 'weekly wage at L60:', cost(buildRoster(t, 60, rng, new Set())));
  for (const spec of TIERS) {
    const t0 = Date.now();
    const r = runTier(spec, seasons, 'rt');
    console.log(spec.name, Object.entries(r).map(([k, v]) => `${k} ${(v.w / v.n * 100).toFixed(0)}%`).join('  '), `${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
}
