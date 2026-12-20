// Competition formats: round-robin leagues and N-life elimination brackets.
import type { Rng } from './rng';

export type CompKind = 'ladder' | 'challengers' | 'qualifier' | 'kickoff' | 'cup' | 'masters' | 'champions' | 'online' | 'mixed' | 'invitational' | 'ranked' | 'lcq';

export interface MatchRec {
  id: string;
  compId: string;
  label: string;
  week: number;
  at: number;
  a: string | null;
  b: string | null;
  bo: 1 | 3 | 5;
  map?: string;
  key: boolean;
  played: boolean;
  winner?: string;
  mapScores?: [number, number][];
  score?: [number, number];
  detail?: string;     // id of stored detail (user matches)
  heldSince?: number;
  round?: number;      // bracket round
  pool?: number;       // losses before this match (bracket lane)
}

export interface TableRow { org: string; p: number; w: number; l: number; mw: number; ml: number; rw: number; rl: number; pts: number }

export interface Competition {
  id: string;
  name: string;
  kind: CompKind;
  tier: string;
  season: number;
  teams: string[];
  format: 'league' | 'elim';
  // league
  legs?: number;
  table?: Record<string, TableRow>;
  playoffTop?: number;
  playoffIds?: string[];     // id of the playoff elim comp
  // elim
  lives?: number;
  stopAt?: number;           // stop when this many teams remain
  losses?: Record<string, number>;
  outOrder?: string[];       // eliminated in order (first out first)
  rounds?: string[][];       // match ids per round
  finalBo?: 1 | 3 | 5;
  bo: 1 | 3 | 5;
  startWeek: number;
  weekStep: number;          // weeks between rounds/matchdays
  matchIds: string[];
  done: boolean;
  placements: string[];
  prizes: number[];
  points: number[];
  stage: number;             // pressure 0..1
  lan: boolean;
  parent?: string;
  group?: number;            // ladder division index
  qualifiedOut?: string[];   // qualifier output
}

export function newTable(teams: string[]): Record<string, TableRow> {
  return Object.fromEntries(teams.map((t) => [t, { org: t, p: 0, w: 0, l: 0, mw: 0, ml: 0, rw: 0, rl: 0, pts: 0 }]));
}

export function sortTable(rows: TableRow[]): TableRow[] {
  return [...rows].sort((a, b) => b.pts - a.pts || (b.mw - b.ml) - (a.mw - a.ml) || (b.rw - b.rl) - (a.rw - a.rl) || a.org.localeCompare(b.org));
}

/** Circle-method round robin. Returns matchdays of pairs. */
export function roundRobin(teams: string[], legs = 1): [string, string][][] {
  const t = [...teams];
  if (t.length % 2) t.push('__bye');
  const n = t.length;
  const days: [string, string][][] = [];
  const arr = [...t];
  for (let r = 0; r < n - 1; r++) {
    const day: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i], b = arr[n - 1 - i];
      if (a !== '__bye' && b !== '__bye') day.push(r % 2 ? [b, a] : [a, b]);
    }
    days.push(day);
    arr.splice(1, 0, arr.pop()!);
  }
  const out = [...days];
  for (let l = 1; l < legs; l++) out.push(...days.map((d) => d.map(([a, b]) => [b, a] as [string, string])));
  return out;
}

/** Next round of an N-life elimination: pair teams within each loss pool by seed. */
export function nextElimRound(c: Competition, seedOrder: string[], rng: Rng): [string, string, number][] {
  const lives = c.lives ?? 1;
  const alive = c.teams.filter((t) => (c.losses![t] ?? 0) < lives);
  if (alive.length <= (c.stopAt ?? 1)) return [];
  if (alive.length === 2) return [[alive[0], alive[1], Math.min(c.losses![alive[0]], c.losses![alive[1]])]];
  const pools = new Map<number, string[]>();
  for (const t of alive) { const l = c.losses![t] ?? 0; if (!pools.has(l)) pools.set(l, []); pools.get(l)!.push(t); }
  const pairs: [string, string, number][] = [];
  const carry: string[] = [];
  for (const l of [...pools.keys()].sort((a, b) => a - b)) {
    const pool = [...carry, ...pools.get(l)!].sort((a, b) => seedOrder.indexOf(a) - seedOrder.indexOf(b));
    carry.length = 0;
    // don't let the round eliminate more teams than needed when close to the stop point
    while (pool.length >= 2) {
      const a = pool.shift()!, b = pool.pop()!;
      pairs.push([a, b, l]);
    }
    if (pool.length === 1) {
      // odd one out: plays down into the next pool if there is one, else gets a bye
      const lower = [...pools.keys()].filter((x) => x > l);
      if (lower.length) carry.push(pool[0]);
    }
  }
  void rng;
  // never knock out more teams in one round than the stop point allows
  const maxElim = alive.length - (c.stopAt ?? 1);
  let elim = 0;
  return pairs.filter(([a, b, l]) => {
    const lastLife = Math.max(c.losses![a] ?? 0, c.losses![b] ?? 0) >= lives - 1 || l >= lives - 1;
    if (!lastLife) return true;
    if (elim < maxElim) { elim++; return true; }
    return false;
  });
}

export function elimFinished(c: Competition): boolean {
  const lives = c.lives ?? 1;
  const alive = c.teams.filter((t) => (c.losses![t] ?? 0) < lives);
  return alive.length <= (c.stopAt ?? 1);
}

/** Final placements of an elimination: survivors first (by fewest losses), then reverse elimination order. */
export function elimPlacements(c: Competition): string[] {
  const lives = c.lives ?? 1;
  const alive = c.teams.filter((t) => (c.losses![t] ?? 0) < lives).sort((a, b) => (c.losses![a] ?? 0) - (c.losses![b] ?? 0));
  return [...alive, ...[...(c.outOrder ?? [])].reverse()];
}
