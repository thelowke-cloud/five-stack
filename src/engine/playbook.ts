// The playbook in the world: each org's style state, the records of what teams played, what a
// review of those records shows, and the preparation slots before a match.
import { Rng, clamp } from './rng';
import type { World } from './world';
import type { Org, Player } from './types';
import type { MatchSide, MapResult } from './match';
import type { StyleIn } from './round';
import { PACING, TIER_KEYS } from './pacing';
import { starterBook, botBook, weeklyFade, practiseBook, useFam, encodePl, samplePl, freshPlay, learnPlay, playById, BOOK, type Book } from './plays';
import { feed } from './game';
import { isOpen } from './unlocks';
import {
  initPlay, teamFit, styleInput, styleQ, pushRec, sampleRec, practise, driftProfile, mainStyle, estimate, adaptiveTier,
  type PlayState, type PlayRec, type StyleBlend, type StyleId, type Estimate, STYLE_IDS,
} from './style';

export function startersOf(w: World, org: Org): Player[] { return org.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean); }

/** Every org has a playbook; saves from before round 2 get one on first use. */
export function playOf(w: World, org: Org): PlayState {
  if (!org.play) {
    org.play = initPlay(org, startersOf(w, org), new Rng(`play:${w.seed}:${org.id}`), w.week);
    if (org.isUser) org.play.adapt = false;
    org.play.rk = rosterKey(w, org);
  }
  return org.play;
}
function rosterKey(w: World, org: Org): string { return org.roster.slice(0, 5).slice().sort().join(','); }

export function analystOf(w: World, org: Org): number {
  return org.isUser ? clamp((w.staff.find((s) => s.role === 'analyst')?.skill ?? 0) / 100 + w.facilities.analysis * 0.08, 0, 1) : clamp((org.rep - 30) / 80, 0, 0.8);
}

/** What the sim gets for this org: its blend, fit times familiarity, who lurks. */
export function sideStyle(w: World, org: Org, st: Player[]): { style: StyleIn; fit: StyleBlend; q: StyleBlend } {
  const ps = playOf(w, org);
  const fit = teamFit(st, org.igl);
  return { style: styleInput(ps.blend, fit, ps.fam), fit, q: styleQ(fit, ps.fam) };
}

// ------------------------------------------------------------------------------- the book (plays.ts)
const botBooks = new Map<string, { key: string; book: Book }>();
/** How many plays a side can keep active on a map: four, then more through the unlock track (bots: by tier). */
export function bookCap(w: World, org: Org): number {
  if (org.isUser) return BOOK.startCap + (isOpen(w, 'book5') ? 1 : 0) + (isOpen(w, 'book6') ? 1 : 0) + (isOpen(w, 'book7') ? 1 : 0);
  return Math.min(BOOK.maxCap, BOOK.startCap + Math.floor(Math.max(0, TIER_KEYS.indexOf(org.tier as typeof TIER_KEYS[number])) / 2));
}
/** A team's playbook. Yours is stored and grows; a bot's is derived from its style, familiarity and tier, and changes
 *  only when its version moves (slowly, or when it changes its style), so it costs nothing in the save. */
export function bookOf(w: World, org: Org): Book {
  if (org.isUser) return (org.book ??= starterBook(BOOK.startFam, w.pool));
  const ps = playOf(w, org);
  const cap = bookCap(w, org);
  const key = `${org.bookV ?? 0}:${cap}:${Math.floor(w.week / 4)}:${STYLE_IDS.map((k) => Math.round(ps.blend[k] * 10) + '/' + Math.round(ps.fam[k] * 10)).join(',')}`;
  const hit = botBooks.get(org.id);
  if (hit && hit.key === key) return hit.book;
  const book = botBook(ps.blend, ps.fam, cap, new Rng(`book:${w.seed}:${org.id}:${org.bookV ?? 0}`));
  // a map new to the pool: every team's plays there start thin and grow over the season (top tiers learn faster)
  for (const [m, since] of Object.entries(w.mapSince ?? {})) {
    const age = clamp((w.week - since) / (adaptiveTier(org.tier) ? 24 : 40), 0, 1);
    if (age >= 1) continue;
    for (const side of ['atk', 'def'] as const) for (const id of book.active[m]?.[side] ?? []) book.fam[id] = book.fam[id] * (0.3 + 0.7 * age);
  }
  botBooks.set(org.id, { key, book });
  return book;
}

/** A new play for your book (coach, analyst, promotion): owned, unfamiliar, and a feed line. */
export function gainPlay(w: World, org: Org, who: string, rng: Rng): string | null {
  const book = bookOf(w, org);
  const p = freshPlay(book, playOf(w, org).blend, rng);
  if (!p || !learnPlay(book, p.id, 0.3)) return null;
  feed(w, 'playLearned', { who, play: `${p.name} (${p.map[0].toUpperCase() + p.map.slice(1)})` }, { important: true });
  return p.id;
}

/** A team's strength on a map (round 4: no separate number any more). Depth: how many plays it runs there and how
 *  well it knows them (both sides). Experience: how much it has played the map lately. In the sim, depth acts through
 *  the plays themselves and experience through knowing the map's usual spots (match.ts). */
export function mapStrength(w: World, org: Org, map: string): { depth: number; exp: number; total: number } {
  const b = bookOf(w, org);
  const side = (s: 'atk' | 'def') => {
    const ids = (b.active[map]?.[s] ?? []).filter((id) => !playById(id)?.pistol);
    if (!ids.length) return 0;
    return Math.min(1, ids.length / 4) * ids.reduce((a, id) => a + (b.fam[id] ?? 0), 0) / ids.length;
  };
  const depth = (side('atk') + side('def')) / 2;
  const exp = Math.min(1, playOf(w, org).recs.filter((r) => r.m === map && !r.sc).length / 6);
  return { depth, exp, total: clamp(0.65 * depth + 0.35 * exp, 0, 1) };
}

// ------------------------------------------------------------------------------- reviews
export const recKey = (r: PlayRec) => `${r.id}|${r.m}`;
/** Records of an opponent the user's team has reviewed. */
export function reviewedRecs(w: World, oppId: string): PlayRec[] {
  const o = w.orgs[oppId]; if (!o) return [];
  const seen = new Set(w.reviews?.[oppId] ?? []);
  return playOf(w, o).recs.filter((r) => seen.has(recKey(r)));
}
export function unreviewed(w: World, oppId: string): PlayRec[] {
  const o = w.orgs[oppId]; if (!o) return [];
  const seen = new Set(w.reviews?.[oppId] ?? []);
  return playOf(w, o).recs.filter((r) => !seen.has(recKey(r))).sort((a, b) => b.w - a.w);
}
/** Games reviewed per prep slot: two, three with a good analyst, four with the analysis room too. */
export function reviewRate(w: World): number { const a = w.userOrgId ? analystOf(w, w.orgs[w.userOrgId]) : 0; return 2 + (a >= 0.45 ? 1 : 0) + (a >= 0.8 ? 1 : 0); }
export function reviewMore(w: World, oppId: string, n = reviewRate(w)): number {
  w.reviews ??= {};
  const list = unreviewed(w, oppId).slice(0, n);
  w.reviews[oppId] = [...(w.reviews[oppId] ?? []), ...list.map(recKey)].slice(-40);
  return list.length;
}
export function userEstimate(w: World, oppId: string): Estimate | null {
  const recs = reviewedRecs(w, oppId);
  if (!recs.length) return null;
  return estimate(recs, w.week, w.userOrgId ? analystOf(w, w.orgs[w.userOrgId]) : 0);
}

/** A side's read of its opponent. The user's comes from what they reviewed; a bot studies the
 *  opponent's latest games in proportion to its analyst (top tiers study you properly). */
export function readOf(w: World, org: Org, oppId: string | null): MatchSide['read'] {
  if (!oppId || !w.orgs[oppId]) return undefined;
  let recs: PlayRec[];
  if (org.isUser) recs = reviewedRecs(w, oppId);
  else {
    const k = Math.round(analystOf(w, org) * (adaptiveTier(org.tier) ? 8 : 3));
    recs = [...playOf(w, w.orgs[oppId]).recs].sort((a, b) => b.w - a.w).slice(0, k);
  }
  if (!recs.length) return undefined;
  const e = estimate(recs, w.week, analystOf(w, org));
  const siteA: Record<string, number> = {}, fav: Record<string, 'A' | 'B'> = {};
  for (const [m, r] of Object.entries(e.siteAByMap)) { siteA[m] = r.mid; if (r.lo > 0.5) fav[m] = 'A'; else if (r.hi < 0.5) fav[m] = 'B'; }
  const pw = e.pistolA.hi - e.pistolA.lo;
  return { siteA, pistolA: e.pistolA.mid, pistolConf: e.pistolA.lo > 0.5 || e.pistolA.hi < 0.5 ? clamp(1 - pw, 0, 1) : 0, fav, conf: clamp(recs.length / 6, 0, 1) };
}
/** Preparation as the fast model sees it: how much a side knows about the opponent, 0..1. */
export function prepLevel(w: World, org: Org, oppId: string | null): number {
  const r = readOf(w, org, oppId);
  return r ? r.conf * (0.5 + analystOf(w, org) * 0.5) : 0;
}

// ------------------------------------------------------------------------------- records
function recFromMap(mr: MapResult, ti: 0 | 1, id: string, week: number, opp: string, scrim: boolean): PlayRec {
  const atk = mr.rounds.filter((r) => r.atkTeam === ti);
  const st: [number, number, number] = [0, 0, 0];
  let a = 0, h = 0, e = 0, x = 0, xn = 0, p: 0 | 1 | 2 = 0;
  for (const r of atk) {
    const s = r.st?.[ti];
    if (s) st[STYLE_IDS.indexOf(s)]++;
    if (r.site) { h++; if (r.site === 'A') a++; }
    if (r.buy[ti] === 'eco') e++;
    if (r.fc !== undefined && r.fc >= 0) { x += r.fc; xn++; }
    if ((r.n === 1 || r.n === 13) && r.site && !p) p = r.site === 'A' ? 1 : 2;
  }
  const counts: Record<string, number> = {};
  for (const r of mr.rounds) { const id = r.plays?.[ti]; if (id) counts[id] = (counts[id] ?? 0) + 1; }
  const pl = encodePl(mr.map, counts);
  return { id, w: week, o: opp, m: mr.map, r: atk.length, st, a, h, p, e, x: xn ? Math.round(x / xn * 10) / 10 : 0, ...(scrim ? { sc: true } : {}), ...(pl ? { pl } : {}) };
}

/** After every match: records for both teams, playbook familiarity, and the drift trigger. */
export function recordMatch(w: World, matchId: string, aId: string, bId: string, winner: 0 | 1, maps: { map: string; score: [number, number]; full?: MapResult }[], rng: Rng, scrim = false) {
  const orgs = [w.orgs[aId], w.orgs[bId]];
  for (const ti of [0, 1] as const) {
    const org = orgs[ti], opp = orgs[1 - ti];
    if (!org || !opp) continue;
    const ps = playOf(w, org);
    for (const mp of maps) {
      const rec = mp.full ? recFromMap(mp.full, ti, matchId, w.week, opp.id, scrim)
        : sampleRec(ps.prof, matchId, w.week, opp.id, mp.map, Math.round((mp.score[0] + mp.score[1]) / 2), rng);
      if (scrim) rec.sc = true;
      if (!mp.full) { const n = Math.round((mp.score[0] + mp.score[1]) / 2); const pl = samplePl(bookOf(w, org), mp.map, n, n, rng); if (pl) rec.pl = pl; }
      pushRec(ps, rec);
      // your plays: every round run makes the team a little more familiar with it
      if (org.isUser && mp.full?.playRecs) for (const [id, [a, b]] of Object.entries(mp.full.playRecs[ti])) useFam(bookOf(w, org), id, a + b);
    }
    // playing the book is practising it
    practise(ps, ps.blend, (scrim ? 0.03 : 0.015) * maps.length);
    if (!scrim && !org.isUser) {
      const won = winner === ti;
      const oppMain = mainStyle(playOf(w, opp).blend);
      if (won) for (const k of STYLE_IDS) ps.lossesTo[k] *= 0.7;
      else ps.lossesTo[oppMain] += 1;
      // a third loss to the same counter: the team changes its book
      if (ps.lossesTo[oppMain] >= 3 && rng.chance(0.5)) {
        driftProfile(ps, rng, w.week, 'counter', startersOf(w, org));
        org.bookV = (org.bookV ?? 0) + 1;
      }
    }
  }
}

// ------------------------------------------------------------------------------- upkeep
/** Weekly: a changed starting five plays differently; teams that move up learn to adapt. */
export function weeklyPlaybook(w: World, rng: Rng) {
  for (const org of Object.values(w.orgs)) {
    if (!org.roster.length) continue;
    const ps = playOf(w, org);
    const rk = rosterKey(w, org);
    if (ps.rk && ps.rk !== rk) {
      const before = new Set(ps.rk.split(','));
      const changed = rk.split(',').filter((id) => !before.has(id)).length;
      if (changed >= 2) driftProfile(ps, rng, w.week, 'roster', startersOf(w, org));
    }
    ps.rk = rk;
    if (!org.isUser) ps.adapt = adaptiveTier(org.tier);
    // a playbook nobody runs fades a little
    for (const k of STYLE_IDS) ps.fam[k] = clamp(ps.fam[k] - 0.003, 0.1, 1);
    // plays: a bot swaps part of its book now and then; yours fades where you did not use it
    if (!org.isUser && rng.chance(0.02)) org.bookV = (org.bookV ?? 0) + 1;
    if (org.isUser && org.book) {
      weeklyFade(org.book);
      // your coach and your analyst bring a new play now and then (better staff, more often)
      for (const role of ['coach', 'analyst'] as const) {
        const sk = (w.staff.find((s) => s.role === role)?.skill ?? 0) / 100;
        if (sk > 0 && rng.chance(sk * (role === 'coach' ? 0.14 : 0.09))) gainPlay(w, org, role === 'coach' ? 'Your coach' : 'Your analyst', rng);
      }
    }
  }
}
/** A new patch: every team's habits move. */
export function patchDrift(w: World, rng: Rng) {
  for (const org of Object.values(w.orgs)) if (org.roster.length) driftProfile(playOf(w, org), rng, w.week, 'patch', startersOf(w, org));
}

// ------------------------------------------------------------------------------- prep slots
export type PrepAction = 'practice' | 'review' | 'scrim' | 'rest' | 'answer';
export const PREP_SLOTS = 2;
export const PREP_LABEL: Record<PrepAction, string> = { practice: 'Practise our book', review: 'Review their games', scrim: 'Scrim', rest: 'Rest', answer: 'Set an answer' };
export function prepState(w: World, matchId: string): { used: PrepAction[]; left: number } {
  if (!w.prep || w.prep.key !== matchId) return { used: [], left: PREP_SLOTS };
  return { used: w.prep.used as PrepAction[], left: Math.max(0, PREP_SLOTS - w.prep.used.length) };
}
/** Spend one prep slot. Returns a short result line, or null if there is no slot left. */
export function usePrep(w: World, matchId: string, oppId: string, action: PrepAction): string | null {
  const st = prepState(w, matchId);
  if (st.left <= 0 || !w.userOrgId) return null;
  const org = w.orgs[w.userOrgId];
  const ps = playOf(w, org);
  let line = '';
  if (action === 'practice') {
    const before = ps.fam[mainStyle(ps.blend)];
    practise(ps, ps.blend, 0.06 + analystOf(w, org) * 0.02);
    practiseBook(bookOf(w, org), BOOK.practice + analystOf(w, org) * 0.02);
    line = `Playbook ${Math.round(before * 100)} → ${Math.round(ps.fam[mainStyle(ps.blend)] * 100)}`;
  } else if (action === 'review') {
    const n = reviewMore(w, oppId);
    line = n ? `Reviewed ${n} more ${n === 1 ? 'map' : 'maps'}` : 'Nothing new to review';
  } else if (action === 'rest') {
    for (const p of startersOf(w, org)) p.fatigue = clamp(p.fatigue - 12, 0, 100);
    line = 'Starters rested';
  } else if (action === 'answer') line = 'Answer set';
  else line = 'Scrim played';
  w.prep = { key: matchId, used: [...st.used, action], ...(w.prep?.key === matchId && w.prep.answer ? { answer: w.prep.answer } : {}) };
  return line;
}
void PACING;
export type { StyleId };
