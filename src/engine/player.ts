// Player generation, development and ageing.
import { levelOfStats } from './level';
import { Rng, clamp } from './rng';
import type { Player, Role, Stats, StatKey } from './types';
import { STAT_KEYS } from './types';
import { TRAITS, TRAIT_BY_ID, traitNum } from './traits';
import { agentsForRole } from './agents';
import { makeHandle, REGIONS, REGION_BY_ID } from './names';
import { PACING } from './pacing';

export type Archetype = 'fragger' | 'support' | 'caller' | 'anchor' | 'flex' | 'oddgem' | 'generational';

const ARCH: Record<Archetype, Partial<Stats>> = {
  fragger: { aim: 10, util: -8, comms: -5, clutch: 3, cons: -3 },
  support: { util: 10, comms: 5, aim: -5, sense: 2 },
  caller: { comms: 13, sense: 8, aim: -8, util: 2 },
  anchor: { sense: 6, cons: 9, clutch: 3, aim: -2 },
  flex: {},
  oddgem: {},
  generational: { aim: 8, sense: 6, clutch: 6, cons: 4 },
};
const ROLE_FOR: Record<Archetype, Role[]> = {
  fragger: ['duelist'], support: ['initiator', 'controller'], caller: ['controller', 'initiator'], anchor: ['sentinel'],
  flex: ['duelist', 'initiator', 'controller', 'sentinel'], oddgem: ['controller', 'initiator', 'duelist'], generational: ['duelist', 'initiator'],
};
const CLASH: [string, string][] = [['fearless', 'nervous'], ['metronome', 'streaky'], ['loyal', 'mercenary'], ['early_peak', 'late_bloomer'], ['ice_veins', 'hot_head'], ['clutch_gene', 'choker'], ['leader', 'info_hoarder'], ['entry_king', 'baiter'], ['nerves_of_lan', 'homesick']];

export function overall(s: Stats): number {
  return (s.aim * 1.3 + s.sense * 1.1 + s.util * 0.9 + s.clutch * 0.7 + s.comms * 0.8 + s.cons * 0.8) / 5.6;
}

export function rollTraits(rng: Rng, n: number, exclude: string[] = []): string[] {
  const out: string[] = [];
  for (let k = 0; k < n * 4 && out.length < n; k++) {
    const t = rng.weighted(TRAITS, TRAITS.map((x) => x.rarity));
    if (out.includes(t.id) || exclude.includes(t.id)) continue;
    if (CLASH.some(([a, b]) => (a === t.id && out.includes(b)) || (b === t.id && out.includes(a)))) continue;
    out.push(t.id);
  }
  return out;
}

/** Round 6: what a region is known for. Two points up, two down: a flavour, not a better player. */
export const REGION_LEAN: Record<'tempo' | 'structure' | 'reads', Partial<Stats>> = { tempo: { aim: 2, util: -3 }, structure: { util: 3, clutch: -3 }, reads: { sense: 2, aim: -2 } };

export interface GenOpts { level: number; age: number; week: number; region?: string; archetype?: Archetype; taken: Set<string>; spread?: number; lean?: boolean }   // lean: round 6, the region's own strengths

// ------------------------------------------------------------------ reaction time
/** Reaction time, mostly talent. Before this stat existed the duel derived reaction from aim with this curve, so
 *  generation (and old saves) start from it: the average player at a level reacts as before. */
export const REACT = { floor: 140, span: 550, scale: 22, min: 135, max: 280, sd: 11, peakTo: 21, slowFrom: 23, fastFrom: 26, slowPerYear: 3, fastPerYear: 8 };
export function reactFromAim(aim: number): number { return REACT.floor + REACT.span * Math.exp(-aim / REACT.scale); }
/** Extra milliseconds from age: nothing up to 23, then slowly, then faster after 26. */
export function reactAge(age: number): number {
  return Math.max(0, Math.min(age, REACT.fastFrom) - REACT.slowFrom) * REACT.slowPerYear + Math.max(0, age - REACT.fastFrom) * REACT.fastPerYear;
}
/** A player's reaction time in ms. Old saves derive it from aim and age the first time it is asked. */
export function reactOf(p: Player, week?: number): number {
  if (p.react === undefined) {
    const age = week === undefined ? 21 : ageOf(p, week);
    p.react = clamp(Math.round(reactFromAim(p.stats.aim) + reactAge(age)), REACT.min, REACT.max);
    p.reactFloor = Math.max(REACT.min, p.react - 12);
  }
  return p.react;
}

export function genPlayer(rng: Rng, o: GenOpts): Player {
  const region = o.region ? REGION_BY_ID[o.region] : rng.weighted(REGIONS, REGIONS.map((r) => r.depth));
  let arch: Archetype = o.archetype ?? rng.weighted<Archetype>(['fragger', 'support', 'caller', 'anchor', 'flex'], [3, 2.2, 1.2, 1.6, 2]);
  const sd = o.spread ?? 6;
  const stats = {} as Stats;
  const off = ARCH[arch];
  for (const k of STAT_KEYS) stats[k] = clamp(rng.gauss(o.level + (off[k] ?? 0), sd), 3, 97);
  if (arch === 'oddgem') {
    if (rng.chance(0.5)) { stats.aim = clamp(o.level - 26 + rng.gauss(0, 4), 3, 97); stats.comms = clamp(o.level + 22, 3, 99); stats.sense = clamp(o.level + 16, 3, 99); }
    else { stats.aim = clamp(o.level + 22, 3, 99); stats.util = clamp(o.level - 28, 3, 97); stats.comms = clamp(o.level - 20, 3, 97); }
  }
  if (o.lean) for (const [k, v] of Object.entries(REGION_LEAN[region.lean])) stats[k as StatKey] = clamp(stats[k as StatKey] + v, 3, 97);
  const role = rng.pick(ROLE_FOR[arch]);
  const ov = overall(stats);
  let potential: number;
  if (arch === 'generational') potential = rng.range(95, 99.5);
  else {
    const youth = o.age < 19 ? rng.range(6, 22) : o.age < 21 ? rng.range(2, 14) : o.age < 23 ? rng.range(0, 7) : rng.range(-2, 3);
    potential = clamp(ov + youth * region.talent + (rng.chance(0.03) ? rng.range(5, 12) : 0), 10, 96);
  }
  const traits = rollTraits(rng, rng.weighted([0, 1, 2, 3], [1, 4, 4, 1.5]));
  if (arch === 'caller' && !traits.includes('leader') && rng.chance(0.4)) traits.push('leader');
  const pool = agentsForRole(role);
  const agents = rng.shuffle([...pool]).slice(0, rng.int(1, 3)).map((a) => ({ agent: a.id, prof: clamp(rng.range(0.45, 0.95), 0, 1) }));
  const offRole = rng.pick(agentsForRole(rng.pick(['duelist', 'initiator', 'controller', 'sentinel'] as Role[]).valueOf() as Role));
  if (!agents.some((a) => a.agent === offRole.id) && rng.chance(0.5)) agents.push({ agent: offRole.id, prof: rng.range(0.2, 0.5) });
  const id = `p${rng.nextU32().toString(36)}${o.taken.size.toString(36)}`;
  const birthWeek = Math.round(o.week - o.age * PACING.weeksPerSeason);
  const rr = rrForLevel(o.level) + rng.gauss(0, 60);
  // reaction: what aim used to imply, plus talent noise and age; entry players skew a little faster
  const react = clamp(Math.round(reactFromAim(stats.aim) + rng.gauss(role === 'duelist' ? -4 : 0, REACT.sd) + reactAge(o.age)), REACT.min, REACT.max);
  const reactFloor = Math.max(REACT.min, react - Math.round(rng.range(4, 18)));
  return {
    id, handle: makeHandle(rng, o.taken), lang: region.lang, region: region.id, birthWeek, stats, react, reactFloor, potential, role, agents, traits, revealed: [],
    form: 0, formHistory: [], morale: 60, fatigue: 0, contract: null, rr, peakRr: rr, peakDiv: -1, fame: 0, friends: [], matches: 0, kills: 0, deaths: 0,
    joinedWeek: o.week, benchWeeks: 0, bestMap: traits.includes('map_specialist') ? rng.pick(['saltworks', 'kiln', 'longreach', 'bellhouse', 'quarry']) : undefined,
  };
}

export function ageOf(p: Player, week: number): number { return (week - p.birthWeek) / PACING.weeksPerSeason; }

// ------------------------------------------------------------------ ranked rating
// RR scale: 100 per division. Iron 1 = 0 ... Immortal 3 = 2300, Apex 2400+.
export const RANKS = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ascendant', 'Immortal'] as const;
export function rankName(rr: number): string {
  if (rr >= 2400) return 'Apex';
  const idx = Math.max(0, Math.floor(rr / 300));
  const name = RANKS[Math.min(RANKS.length - 1, idx)];
  const div = Math.min(3, Math.floor((rr - idx * 300) / 100) + 1);
  return `${name} ${Math.max(1, div)}`;
}
export function rankTier(rr: number): number { return Math.max(0, Math.min(8, Math.floor(rr / 300))); }
export const IMMORTAL3_RR = 2300;
/** Typical stat level at a ranked rating. */
export function levelForRR(rr: number): number { return clamp(14 + (rr / 2400) * 62, 8, 82); }
export function rrForLevel(level: number): number { return clamp(((level - 14) / 62) * 2400, 0, 2600); }

// ------------------------------------------------------------------ development
export interface DevInput { week: number; focus?: StatKey | null; facility: number; mentor: boolean; playedMaps: number; coach: number }

/** One game week of development or decline. Returns the stat deltas applied. */
export function developWeek(p: Player, rng: Rng, d: DevInput): Partial<Stats> {
  const age = ageOf(p, d.week);
  const shift = p.traits.reduce((s, t) => s + (TRAIT_BY_ID[t]?.ageShift ?? 0), 0);
  const a = age - shift;
  const ov = overall(p.stats);
  const gap = p.potential - ov;
  const out: Partial<Stats> = {};
  const W = PACING.weeksPerSeason;
  // growth toward potential, faster when young and when playing
  const youth = a < 19 ? 1.25 : a < 21 ? 1 : a < 23 ? 0.7 : a < 25 ? 0.35 : 0.1;
  const growth = traitNum(p.traits, 'growth') * (1 + d.facility * 0.25 + d.coach * 0.2 + (d.mentor ? 0.15 : 0)) * (0.7 + Math.min(1, d.playedMaps / 2) * 0.5);
  if (gap > 0) {
    const per = (PACING.growthPerSeason / W) * youth * growth * Math.min(1, gap / 8);
    for (const k of STAT_KEYS) {
      let g = per * rng.range(0.3, 1.5);
      if (d.focus === k) g *= 2.2;
      out[k] = (out[k] ?? 0) + g;
    }
  }
  // reaction goes first: a young player sharpens toward their floor, then it slows from 23, faster after 26
  const r = reactOf(p, d.week);
  if (a <= REACT.peakTo) p.react = Math.max(p.reactFloor ?? REACT.min, r - 1.5 / W);
  else p.react = Math.min(REACT.max, r + ((a > REACT.fastFrom ? REACT.fastPerYear : a > REACT.slowFrom ? REACT.slowPerYear : 0) / W) * rng.range(0.6, 1.4));
  // aim holds longer; game sense keeps growing
  if (a > PACING.declineStartAge) {
    const yrs = a - PACING.declineStartAge;
    const dec = (PACING.declinePerSeason / W) * (1 + yrs * 0.6);
    out.aim = (out.aim ?? 0) - dec * 0.5 * rng.range(0.7, 1.3);
    out.clutch = (out.clutch ?? 0) - dec * 0.3;
    out.cons = (out.cons ?? 0) - dec * 0.15;
    out.sense = (out.sense ?? 0) + dec * 0.2;
  }
  for (const k of STAT_KEYS) if (out[k]) p.stats[k] = clamp(p.stats[k] + out[k]!, 1, 99);
  return out;
}

/** Round 5: fatigue in days. The first `fresh` points are match rhythm and cost nothing; above that it costs aim,
 *  consistency, sense and reaction (match.ts). It recovers every night: a seventh of the old weekly amount, plus a
 *  share of what sits above match fitness (`above`), so a hard tournament weekend mostly sleeps off with a rest day. */
export const FATIGUE = { fresh: 20, above: 25, drain: 0.5 };
export function fatigueLoad(p: { fatigue: number }): number { return Math.max(0, p.fatigue - FATIGUE.fresh); }
export function nightRecovery(p: Player): void {
  p.fatigue = clamp(p.fatigue - PACING.fatigueRecoverPerWeek / 7 - FATIGUE.drain * Math.max(0, p.fatigue - FATIGUE.above), 0, 100);
}
export function weeklyRecovery(p: Player): void {
  p.morale += (60 - p.morale) * 0.08;
}

export function formWord(p: Player, tilt = 0): 'hot' | 'wild' | 'ok' | 'tilted' {
  if (tilt > 35) return 'tilted';
  const h = p.formHistory.slice(-5);
  if (!h.length) return 'ok';
  const mean = h.reduce((a, b) => a + b, 0) / h.length;
  const sd = Math.sqrt(h.reduce((a, b) => a + (b - mean) ** 2, 0) / h.length);
  if (sd > 0.32) return 'wild';
  if (mean > 1.12) return 'hot';
  if (mean < 0.82) return 'tilted';
  return 'ok';
}

/** What the market pays for: weighted toward what wins rounds (aim and game sense). */
/** Round 5: value is the player's level (level.ts): their stats weighed the way the rank they play at weighs them,
 *  reaction included. Wages and scouting value follow the same curve the matches do. */
export function marketValue(s: Stats, p?: Player): number {
  return levelOfStats(s, p ? reactOf(p) : reactFromAim(s.aim));
}

export const STAR_WAGE = { from: 65, perPoint: 0.02 };
/** Stars in one lineup: every star after the first costs chemistry (egos, who gets the entry, who calls).
 *  A star is a starter at least 7 overall above the lineup's average. */
export const STAR_EGO = { gap: 7, chem: 2 };
export function starChemistry(starters: Player[]): number {
  if (!starters.length) return 0;
  const avg = starters.reduce((a, p) => a + overall(p.stats), 0) / starters.length;
  const stars = starters.filter((p) => overall(p.stats) >= avg + STAR_EGO.gap).length;
  const extra = Math.max(0, stars - 1);
  return extra ? -STAR_EGO.chem * extra : 0;
}

export function wageAsk(p: Player, week: number): number {
  const ov = marketValue(p.stats, p);
  const age = ageOf(p, week);
  // stars cost more than their stats: 2% more per point of market value above 65 (round 3)
  const star = 1 + Math.max(0, ov - STAR_WAGE.from) * STAR_WAGE.perPoint;
  const base = Math.pow(Math.max(0, ov - 30), 2.1) * PACING.wageScale * star + Math.max(0, p.potential - ov) * (age < 21 ? 2 : 0.5) + p.fame * 1.5;
  return Math.round(Math.max(20, base * traitNum(p.traits, 'wageMult')) / 10) * 10;
}

/** Chance a player misses a match: illness and burnout, driven by fatigue. */
export function absenceChance(p: Player): number {
  const f = Math.max(0, p.fatigue - 35) / 65;
  return clamp(0.012 + f * f * 0.45 * (p.traits.includes('glass') ? 1.5 : 1), 0, 0.6);
}
