// Scrims: full matches off the books. Both teams learn each other's habits, both practise their
// book, players get a little sharper and a little more tired. A team can hide its playbook.
import { Rng, clamp } from './rng';
import type { World } from './world';
import { orgSide, ensureFive, nid, feed, poolOf } from './game';
import { playMatch, type MatchResult } from './match';
import { playOf, recordMatch, recKey, startersOf } from './playbook';
import { STAT_KEYS } from './types';
import { norm } from './style';
import { MAP_IDS } from './maps/maps';
import { unlocked } from './ladder';

export interface ScrimAnswer { ok: boolean; why: string }

/** Will they scrim? Teams well above you say no; a bad relationship says no; the rival never does.
 *  Decided once per opponent per week so asking again does not re-roll it. */
export function scrimAnswer(w: World, oppId: string): ScrimAnswer {
  const me = w.userOrgId ? w.orgs[w.userOrgId] : null, opp = w.orgs[oppId];
  if (!me || !opp) return { ok: false, why: 'No team to ask.' };
  if (!unlocked(w, 'scrims')) return { ok: false, why: 'Scrims unlock in Intermediate.' };
  if (opp.isRival) return { ok: false, why: `${opp.name} do not scrim with you. They never will.` };
  if ((w.scrims ?? []).some((s) => s.week === w.week && s.opp === oppId)) return { ok: false, why: 'You already scrimmed them this week.' };
  const gap = opp.rep - me.rep;
  const rel = w.relations?.[oppId] ?? 0;
  const p = clamp(0.85 - Math.max(0, gap) / 30 + rel * 0.04, 0.05, 0.95);
  const yes = new Rng(`scrim:${w.seed}:${w.week}:${oppId}`).chance(p);
  if (yes) return { ok: true, why: `${opp.name} said yes.` };
  return { ok: false, why: gap > 12 ? `${opp.name} said they are busy. They are not busy.` : rel < 0 ? `${opp.name} have not forgotten last time.` : `${opp.name} passed this week.` };
}

export function scrimChance(w: World, oppId: string): number {
  const me = w.userOrgId ? w.orgs[w.userOrgId] : null, opp = w.orgs[oppId];
  if (!me || !opp || opp.isRival) return 0;
  return clamp(0.85 - Math.max(0, opp.rep - me.rep) / 30 + (w.relations?.[oppId] ?? 0) * 0.04, 0.05, 0.95);
}

/** Play a scrim. Hidden: the user's team runs generic calls (leaks little, teaches the team little). */
export function playScrim(w: World, oppId: string, hide: boolean, now: number): { detailId: string; res: MatchResult } | null {
  if (!w.userOrgId) return null;
  const me = w.orgs[w.userOrgId], opp = w.orgs[oppId];
  ensureFive(w, me); ensureFive(w, opp);
  const sa = orgSide(w, me, oppId), sb = orgSide(w, opp, me.id);
  if (hide && sa.style) sa.style = { blend: norm({ tempo: 1, structure: 1, reads: 1 }), q: sa.style.q * 0.8, qBy: { tempo: 0.4, structure: 0.4, reads: 0.4 } };
  const id = nid(w, 's');
  const rng = new Rng(`scrimplay:${w.seed}:${id}`);
  const map = rng.pick(poolOf(w));
  const res = playMatch(sa, sb, { bo: 1, stage: 0, lan: false, fixedMap: map, patch: w.patch, seed: `${w.seed}:${id}`, log: true, week: w.week, practice: true });
  // records for both: they see what you showed them, you see what they showed you
  const ps = playOf(w, me);
  const famBefore = { ...ps.fam };
  recordMatch(w, id, me.id, oppId, res.winner, res.maps.map((mp) => ({ map: mp.map, score: mp.score, full: mp })), rng, true);
  if (hide) {
    // generic calls: they learnt little about you, and your book got less practice
    for (const k of Object.keys(ps.fam) as (keyof typeof ps.fam)[]) ps.fam[k] = famBefore[k] + (ps.fam[k] - famBefore[k]) * 0.35;
    const mine = ps.recs.filter((r) => r.id === id);
    for (const r of mine) r.st = [Math.round(r.r / 3), Math.round(r.r / 3), r.r - 2 * Math.round(r.r / 3)];
  }
  // you watched it: their scrim maps count as reviewed
  w.reviews ??= {};
  const theirs = playOf(w, opp).recs.filter((r) => r.id === id).map(recKey);
  w.reviews[oppId] = [...(w.reviews[oppId] ?? []), ...theirs].slice(-40);
  // a little growth, more fatigue, and time together
  for (const p of startersOf(w, me)) {
    const k = rng.pick(STAT_KEYS);
    p.stats[k] = clamp(p.stats[k] + 0.25, 1, 99);
    p.fatigue = clamp(p.fatigue + 7, 0, 100);
  }
  w.flags.chemBonus = clamp((w.flags.chemBonus ?? 0) + 0.4, -10, 10);
  w.relations ??= {};
  w.relations[oppId] = clamp((w.relations[oppId] ?? 0) + (res.winner === 0 ? 0.5 : 1), -10, 10);
  w.details[id] = { ...res, at: now, vs: oppId, compName: 'Scrim', scrim: true } as World['details'][string];
  w.scrims ??= [];
  w.scrims.push({ at: now, week: w.week, opp: oppId, won: res.winner === 0, score: res.maps[0].score.join('-'), hidden: hide, detail: id });
  if (w.scrims.length > 20) w.scrims.shift();
  feed(w, 'scrim', { opp: opp.name, score: res.maps[0].score.join('-'), won: res.winner === 0 ? 'won' : 'lost' }, { important: false });
  return { detailId: id, res };
}
