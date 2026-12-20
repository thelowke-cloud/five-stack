// Round 5, part 3b: the rank-dependent level. What a stat is worth depends on the rank you play at, and that curve
// is measured in the full sim (scripts/rank-curve.ts: +10 in one stat for a whole team in a lobby at the rank's
// level, map win-rate points over the same lobby without it). Low ranks reward aim and reaction above all; by
// Platinum the other stats weigh as much; from Ascendant up they weigh clearly more.
//
// A player's level is the lobby level at which their stats, weighted the way that rank weighs them, equal the
// lobby's: the fixed point of  sum_k worth_k(L) * stat_k / sum_k worth_k(L) = L.  belongRr is the RR of that lobby.
// Nothing here is a modifier: it only says where the sim's results will take a player, so the rank pull, the ranked
// ladder's drift, market value and wages all follow the same curve the matches do.
import type { Player, Stats, StatKey } from './types';
import { reactOf, REACT } from './player';
import { clamp } from './rng';

export type WorthKey = StatKey | 'react';
export const WORTH_KEYS: WorthKey[] = ['aim', 'react', 'sense', 'util', 'comms', 'cons', 'clutch'];
/** Measured worth (map win-rate points for +10, team-wide) at each rank's lobby level. Negative or tiny readings are
 *  floored at 0.5: no stat is worth nothing. Between levels the table is interpolated; outside it, held flat. */
export const STAT_WORTH: { level: number; rank: string; w: Record<WorthKey, number> }[] = [
  // 600 maps a cell (BALANCE.md), each rank averaged with its neighbours (1-2-1): one cell's noise is about 3 points
  { level: 18, rank: 'Iron', w: { aim: 15.9, react: 37.8, sense: 6.5, util: 0.9, comms: 1.4, cons: 4.8, clutch: 2.1 } },
  { level: 26, rank: 'Bronze', w: { aim: 15.8, react: 33.4, sense: 9.2, util: 1.6, comms: 3, cons: 5.3, clutch: 2 } },
  { level: 33, rank: 'Silver', w: { aim: 12.6, react: 26.2, sense: 10.9, util: 1.5, comms: 3.1, cons: 5.2, clutch: 2 } },
  { level: 41, rank: 'Gold', w: { aim: 9.5, react: 18.1, sense: 11, util: 1.3, comms: 1.9, cons: 5.5, clutch: 2.7 } },
  { level: 49, rank: 'Platinum', w: { aim: 7.8, react: 11.1, sense: 11.1, util: 3.3, comms: 1.2, cons: 6.2, clutch: 2.3 } },
  { level: 56, rank: 'Diamond', w: { aim: 6.6, react: 7.2, sense: 11.4, util: 5.1, comms: 1.1, cons: 6.7, clutch: 1.5 } },
  { level: 64, rank: 'Ascendant', w: { aim: 6.1, react: 5, sense: 12, util: 3.3, comms: 0.8, cons: 7.2, clutch: 2.4 } },
  { level: 72, rank: 'Immortal', w: { aim: 6.5, react: 3.1, sense: 13.9, util: 1, comms: 0.5, cons: 7.9, clutch: 4.4 } },
];
/** The lobby level of an RR (the same line players are generated on) and its inverse. */
export function levelAtRr(rr: number): number { return 14 + (rr / 2400) * 62; }
export function rrAtLevel(level: number): number { return ((level - 14) / 62) * 2400; }

export function worthAt(level: number): Record<WorthKey, number> {
  const T = STAT_WORTH;
  if (level <= T[0].level) return { ...T[0].w };
  if (level >= T[T.length - 1].level) return { ...T[T.length - 1].w };
  let i = 0; while (level > T[i + 1].level) i++;
  const t = (level - T[i].level) / (T[i + 1].level - T[i].level);
  const out = {} as Record<WorthKey, number>;
  for (const k of WORTH_KEYS) out[k] = Math.max(0.5, T[i].w[k] + (T[i + 1].w[k] - T[i].w[k]) * t);
  return out;
}
/** Reaction time as the aim it would come with (inverse of reactFromAim), on the stat scale. */
export function reactAsStat(ms: number): number {
  const x = (ms - REACT.floor) / REACT.span;
  return clamp(x > 0 ? -REACT.scale * Math.log(x) : 99, 1, 99);
}
function weighted(s: Stats, react: number, level: number): number {
  const wt = worthAt(level);
  let num = 0, den = 0;
  for (const k of WORTH_KEYS) { const v = k === 'react' ? react : s[k]; num += wt[k] * v; den += wt[k]; }
  return num / den;
}
/** The level a set of stats plays at: the fixed point of the rank-weighted mean. */
export function levelOfStats(s: Stats, reactMs: number): number {
  const r = reactAsStat(reactMs);
  // f(L) = weighted(L) - L falls as L rises (the lobby gets better faster than any weighting can follow): bisect
  let lo = 1, hi = 99;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (weighted(s, r, mid) > mid) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export function levelOf(p: Player): number { return levelOfStats(p.stats, reactOf(p)); }
/** Where a player belongs on the ranked ladder. */
export function belongRrOf(p: Player): number { return rrAtLevel(levelOf(p)); }
/** The share of a rank's worth that aim and reaction carry (the "What wins at your rank" panel). */
export function mechShare(level: number): number { const w = worthAt(level); const tot = WORTH_KEYS.reduce((t, k) => t + w[k], 0); return (w.aim + w.react) / tot; }
