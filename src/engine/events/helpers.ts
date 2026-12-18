// Query helpers for drama triggers and text.
import type { World, CardChoice, CareerStage } from '../world';
import type { Player, Org } from '../types';
import type { MatchRec } from '../comps';
import type { Rng } from '../rng';

export interface DramaCtx { data: Record<string, string | number>; p?: Player; q?: Player; org?: Org; m?: MatchRec; n?: number }
export interface DramaBuilt { who: string; color: string; text: string; choices: CardChoice[]; data?: Record<string, string | number> }
export interface DramaDef {
  key: string;
  stages?: CareerStage[];
  cooldown?: number;  // weeks before it can fire again
  ttl?: number;       // weeks before it auto-resolves on its last option
  trigger: (w: World, rng: Rng) => DramaCtx | null;
  build: (w: World, ctx: DramaCtx, rng: Rng) => DramaBuilt | null;
}

const MINUS = '\u2212';
/** Effect chip: chip('morale', -4) -> "morale −4"; money/wage get a $ sign. */
export function chip(k: string, v: number, label?: string): { k: string; v: number; label: string } {
  const name = label ?? ({ morale: 'morale', teamMorale: 'team morale', chem: 'chemistry', money: 'money', wage: 'wage', fans: 'fans', rep: 'rep', fame: 'fame', form: 'form', fatigue: 'fatigue', energy: 'energy', rr: 'RR', stat: 'stat' } as Record<string, string>)[k] ?? k;
  const sign = v >= 0 ? '+' : MINUS;
  const abs = Math.abs(Math.round(v));
  const val = k === 'money' || k === 'wage' ? `$${abs}` : `${abs}`;
  return { k, v, label: `${name} ${sign}${val}` };
}

export const me = (w: World): Player => w.players[w.userPlayerId];
export const userOrg = (w: World): Org | null => (w.userOrgId ? w.orgs[w.userOrgId] : null);
export const starters = (w: World): Player[] => { const o = userOrg(w); return o ? o.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean) : []; };
export const bench = (w: World): Player[] => { const o = userOrg(w); return o ? o.roster.slice(5).map((id) => w.players[id]).filter(Boolean) : []; };
export const roster = (w: World): Player[] => [...starters(w), ...bench(w)];
export function userMatches(w: World, n = 5): MatchRec[] {
  if (!w.userOrgId) return [];
  return Object.values(w.matches).filter((m) => m.played && (m.a === w.userOrgId || m.b === w.userOrgId)).sort((a, b) => b.at - a.at).slice(0, n);
}
export function userWon(w: World, m: MatchRec): boolean { return m.winner === w.userOrgId; }
export function lostStreak(w: World): number { let n = 0; for (const m of userMatches(w, 10)) { if (userWon(w, m)) break; n++; } return n; }
export function winStreak(w: World): number { let n = 0; for (const m of userMatches(w, 10)) { if (!userWon(w, m)) break; n++; } return n; }
export function lastDetail(w: World) { const m = userMatches(w, 1)[0]; return m?.detail ? w.details[m.detail] : null; }
export function avgForm(p: Player, n = 4): number { const h = p.formHistory.slice(-n); return h.length ? h.reduce((a, b) => a + b, 0) / h.length : 1; }
export function pick<T>(rng: Rng, arr: T[]): T | undefined { return arr.length ? arr[Math.floor(rng.next() * arr.length)] : undefined; }
export function opp(w: World, m: MatchRec): Org | null { const id = m.a === w.userOrgId ? m.b : m.a; return id ? w.orgs[id] : null; }
