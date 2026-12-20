// Trials: a scouted player plays a few off-the-books sessions with the team. Each session narrows
// what the scout report says and can show a hidden trait. Then sign or release. A rival watching
// the same player can sign them while the trial runs.
import { Rng, clamp } from './rng';
import type { World, Prospect } from './world';
import { orgSide, ensureFive, nid, feed, tierIndex, poolOf } from './game';
import { playMatch } from './match';
import { MAP_IDS } from './maps/maps';
import { STAT_KEYS, type Player } from './types';
import { TRAIT_BY_ID } from './traits';
import { offerContract, askingWage } from './roster';
import { wageAsk, overall } from './player';

export const TRIAL_SESSIONS = 3;
export interface TrialState { playerId: string; startedAt: number; sessions: number; ratings: number[]; details: string[] }

export function trialOf(w: World, playerId: string): TrialState | undefined { return (w.trials ?? []).find((t) => t.playerId === playerId); }

export function startTrial(w: World, playerId: string, now: number): { ok: boolean; reason?: string } {
  const pr = w.prospects.find((x) => x.playerId === playerId);
  const p = w.players[playerId];
  if (!pr || !p || !w.userOrgId) return { ok: false, reason: 'Not available.' };
  if (p.contract) return { ok: false, reason: `Signed with ${w.orgs[p.contract.orgId]?.name ?? 'someone'}.` };
  if (pr.status !== 'open') return { ok: false, reason: 'Already on trial.' };
  if ((w.trials ?? []).length >= 2) return { ok: false, reason: 'Two trials at a time is the limit.' };
  pr.status = 'trial';
  w.trials ??= [];
  w.trials.push({ playerId, startedAt: now, sessions: 0, ratings: [], details: [] });
  feed(w, 'trialStart', { player: p.handle }, { important: true });
  return { ok: true };
}

/** Narrow every range toward the truth, and maybe show one hidden trait. */
function learn(pr: Prospect, p: Player, rng: Rng) {
  for (const k of STAT_KEYS) {
    const r = pr.ranges[k];
    const v = p.stats[k];
    if (!r.seen) { pr.ranges[k] = { lo: Math.round(v - 6), hi: Math.round(v + 6), seen: true }; continue; }
    const half = Math.max(1.5, (r.hi - r.lo) / 4);
    const c = v + rng.gauss(0, half * 0.3);
    pr.ranges[k] = { lo: Math.round(clamp(Math.max(r.lo, c - half), 1, v)), hi: Math.round(clamp(Math.min(r.hi, c + half), v, 99)), seen: true };
  }
  const hidden = p.traits.filter((t) => !pr.shownTraits.includes(t));
  if (hidden.length && rng.chance(0.75)) { const t = rng.pick(hidden); pr.shownTraits.push(t); if (!p.revealed.includes(t)) p.revealed.push(t); }
  pr.hiddenCount = p.traits.length - pr.shownTraits.length;
  pr.potLo = Math.max(pr.potLo, Math.min(pr.potHi, pr.potLo + (pr.potHi - pr.potLo > 0 ? 1 : 0)));
}

/** One trial session: a scrim against a team around your level with the trialist in for the weakest starter. */
export function trialSession(w: World, playerId: string, now: number): { detailId: string; rating: number; revealed: string | null } | null {
  const t = trialOf(w, playerId); const pr = w.prospects.find((x) => x.playerId === playerId); const p = w.players[playerId];
  if (!t || !pr || !p || !w.userOrgId || t.sessions >= TRIAL_SESSIONS || p.contract) return null;
  const me = w.orgs[w.userOrgId];
  const rng = new Rng(`trial:${w.seed}:${playerId}:${t.sessions}`);
  const ti = tierIndex(me.tier === 'amateur' ? 'open' : me.tier);
  const opps = Object.values(w.orgs).filter((o) => !o.isUser && !o.isRival && o.roster.length >= 5 && Math.abs(tierIndex(o.tier === 'amateur' ? 'open' : o.tier) - ti) <= 1);
  const opp = rng.pick(opps.length ? opps : Object.values(w.orgs).filter((o) => !o.isUser && o.roster.length >= 5));
  ensureFive(w, me); ensureFive(w, opp);
  const sa = orgSide(w, me, opp.id), sb = orgSide(w, opp, me.id);
  // the trialist plays instead of the weakest starter who is not the user
  const out = sa.players.filter((x) => !x.isUser).sort((a, b) => overall(a.stats) - overall(b.stats))[0];
  if (out) sa.players = sa.players.map((x) => (x === out ? p : x));
  const id = nid(w, 't');
  const res = playMatch(sa, sb, { bo: 1, stage: 0, lan: false, fixedMap: rng.pick(poolOf(w)), patch: w.patch, seed: `${w.seed}:${id}`, log: true, week: w.week, practice: true });
  const line = res.lines.find((l) => l.id === p.id);
  const rating = line ? +line.rating.toFixed(2) : 1;
  const before = new Set(pr.shownTraits);
  learn(pr, p, rng);
  const revealed = pr.shownTraits.find((x) => !before.has(x)) ?? null;
  t.sessions++; t.ratings.push(rating); t.details.push(id);
  w.details[id] = { ...res, at: now, vs: opp.id, compName: `Trial: ${p.handle}`, scrim: true } as World['details'][string];
  p.fatigue = clamp(p.fatigue + 6, 0, 100);
  feed(w, 'trialSession', { player: p.handle, n: t.sessions, rating: rating.toFixed(2), trait: revealed ? TRAIT_BY_ID[revealed]?.name ?? revealed : 'nothing new' }, { important: false });
  return { detailId: id, rating, revealed };
}

export function endTrial(w: World, playerId: string, sign: boolean): { ok: boolean; reason?: string } {
  const pr = w.prospects.find((x) => x.playerId === playerId);
  const p = w.players[playerId];
  if (!pr || !p) return { ok: false, reason: 'Not available.' };
  if (sign) {
    const r = offerContract(w, playerId, Math.max(pr.askWage, askingWage(w, playerId)));
    if (!r.ok) return r;
    pr.status = 'signed';
  } else pr.status = 'open';
  w.trials = (w.trials ?? []).filter((t) => t.playerId !== playerId);
  return { ok: true };
}

/** Weekly: someone watching the same player can sign them mid-trial. */
export function trialsWeek(w: World, rng: Rng) {
  for (const t of [...(w.trials ?? [])]) {
    const pr = w.prospects.find((x) => x.playerId === t.playerId); const p = w.players[t.playerId];
    if (!pr || !p) { w.trials = w.trials!.filter((x) => x !== t); continue; }
    if (!pr.watchers.length) continue;
    const allure = (p.potential - 55) / 40 + (pr.rare ? 0.3 : 0);
    if (rng.chance(clamp(0.06 * pr.watchers.length * (1 + allure), 0.03, 0.4))) {
      const o = w.orgs[pr.watchers[0]];
      if (!o) continue;
      if (p.contract) continue;
      p.contract = { orgId: o.id, wage: wageAsk(p, w.week), untilWeek: w.week + 80, buyout: Math.round(wageAsk(p, w.week) * 16) };
      p.joinedWeek = w.week; o.roster.push(p.id);
      pr.status = 'lost'; pr.lostTo = o.id;
      w.trials = w.trials!.filter((x) => x !== t);
      feed(w, 'trialPoached', { org: o.name, player: p.handle }, { important: true });
    }
  }
}
