// The ladder as something to climb: what is needed next, what the next division unlocks, the
// money a win brings, what a close loss teaches, milestones, and the career timeline.
import { DAY_MS } from './days';
import { Rng, clamp } from './rng';
import type { World } from './world';
import type { MatchRec, Competition } from './comps';
import { sortTable } from './comps';
import { feed, tierIndex, tierLabel, userOrg, teamPowerQuick, LADDER, nextUserMatch, involvesUser, TOP_TWO_FROM } from './game';
import { STAT_KEYS, type StatKey } from './types';
import { reviewedRecs } from './playbook';
import { takePrize } from './business';

// ------------------------------------------------------------------------------- unlocks
export interface Unlock { tier: string; key: string; name: string; what: string }
/** One unlock per division. Reaching the division unlocks it for good. */
export const UNLOCKS: Unlock[] = [
  { tier: 'open', key: 'playbook', name: 'Playbook and prep', what: 'Tactics triangle and two prep slots before every match.' },
  { tier: 'intermediate', key: 'scrims', name: 'Scrims', what: 'Ask other teams for practice matches.' },
  { tier: 'advanced', key: 'analyst', name: 'Analyst', what: 'Hire an analyst: more maps per review, tighter reads.' },
  { tier: 'elite', key: 'halftime', name: 'Half-time call', what: 'Change the team\u2019s style at half-time in a live match.' },
  { tier: 'contender', key: 'bootcamp', name: 'Bootcamp', what: 'Build the bootcamp: faster growth for the whole roster.' },
  { tier: 'invite', key: 'sponsors', name: 'Bigger sponsors', what: 'One more sponsor slot.' },
  { tier: 'challengers', key: 'circuit', name: 'Circuit qualifiers', what: 'The top five of Challengers go to the open qualifiers.' },
];
export function peakTier(w: World): number {
  const o = userOrg(w);
  const now = o ? tierIndex(o.tier === 'amateur' ? 'open' : o.tier) : -1;
  if (now > (w.flags.peakTier ?? -1)) w.flags.peakTier = now;
  return w.flags.peakTier ?? now;
}
export function unlocked(w: World, key: string): boolean {
  const u = UNLOCKS.find((x) => x.key === key);
  if (!u) return true;
  return peakTier(w) >= tierIndex(u.tier);
}
export function nextUnlock(w: World): Unlock | null { const p = peakTier(w); return UNLOCKS.find((u) => tierIndex(u.tier) > p) ?? null; }

// ------------------------------------------------------------------------------- the track
export interface Track {
  division: string;          // "Intermediate"
  place: number | null;      // table position
  of: number;
  points: number;
  left: number;              // league matches left
  need: string;              // exactly what is needed next
  stepsToChallengers: number;
  next: Unlock | null;
}
/** How many more wins guarantee a top-`line` finish, whatever everyone else does (null: cannot). */
export function winsToClinch(c: Competition, w: World, orgId: string, line: number): number | null {
  if (!c.table) return null;
  const rows = Object.values(c.table);
  const remaining = (id: string) => c.matchIds.map((m) => w.matches[m]).filter((m) => !m.played && (m.a === id || m.b === id)).length;
  const me = c.table[orgId]; if (!me) return null;
  const myLeft = remaining(orgId);
  for (let k = 0; k <= myLeft; k++) {
    const mine = me.pts + 3 * k;
    // teams that could still finish level or above (ties count against us)
    const above = rows.filter((r) => r.org !== orgId && r.pts + 3 * remaining(r.org) >= mine).length;
    if (above < line) return k;
  }
  return null;
}
export function promotionTrack(w: World): Track | null {
  const o = userOrg(w); if (!o) return null;
  const tier = o.tier === 'amateur' ? 'open' : o.tier;
  const d = LADDER.indexOf(tier as typeof LADDER[number]);
  const steps = d >= 0 ? LADDER.length - d : 0;
  const twoUp = d >= TOP_TWO_FROM;
  const goUp = twoUp ? 'reach the final to go up' : 'win the playoff to go up';
  const base: Track = { division: tierLabel(tier), place: null, of: 0, points: 0, left: 0, need: '', stepsToChallengers: steps, next: nextUnlock(w) };
  // only this division's competitions (an Invite winner waiting for Challengers still plays Invite)
  const comps = Object.values(w.comps).filter((c) => !c.done && c.teams.includes(o.id) && (c.tier === tier || c.kind === 'challengers'));
  const po = comps.find((c) => c.kind === 'ladder' && c.parent);
  const lg = comps.find((c) => c.kind === 'ladder' && !c.parent) ?? comps.find((c) => c.kind === 'challengers');
  if (po) {
    const alive = po.teams.filter((t) => (po.losses?.[t] ?? 0) < (po.lives ?? 1));
    const out = (po.losses?.[o.id] ?? 0) >= (po.lives ?? 1);
    base.need = out ? 'Out of the playoff. The next split starts soon.' : alive.length <= 2 ? (twoUp ? 'In the final: you are already going up. Win it for the trophy.' : 'Win the final to go up.') : (twoUp ? 'Win the semi-final to go up.' : 'Win the semi-final and the final to go up.');
    return base;
  }
  if (lg?.table) {
    const rows = sortTable(Object.values(lg.table));
    const i = rows.findIndex((r) => r.org === o.id);
    base.place = i + 1; base.of = rows.length; base.points = rows[i]?.pts ?? 0;
    base.left = lg.matchIds.map((id) => w.matches[id]).filter((m) => !m.played && (m.a === o.id || m.b === o.id)).length;
    if (lg.kind === 'challengers') {
      const k = winsToClinch(lg, w, o.id, 5);
      base.need = k === null ? 'Top five go to the qualifiers. It is out of your hands now.' : k === 0 ? 'Top five is safe. The qualifiers are next.' : `Win ${k} of your last ${base.left} to be sure of the top five.`;
      return base;
    }
    const k = winsToClinch(lg, w, o.id, lg.playoffTop ?? 4);
    if (k === 0) base.need = `Playoff place is safe. Then ${goUp}.`;
    else if (k === null) base.need = base.left ? `Win out and hope: the top four make the playoff, then ${goUp}.` : `Out of the playoff this split.`;
    else base.need = `Win ${k} of your last ${base.left} to be sure of the playoff, then ${goUp}.`;
    return base;
  }
  base.need = d >= 0 ? `The next split starts soon. ${twoUp ? 'Top two' : 'The playoff winner'} goes up.` : tier === 'challengers' ? 'The next Challengers split starts soon.' : 'Qualifiers and circuit events.';
  return base;
}

// ------------------------------------------------------------------------------- money for wins
/** Win bonus by tier (paid by the league for every match won), plus a streak bonus from three in a row. */
export const WIN_BONUS = [150, 220, 320, 450, 600, 800, 1300, 2500];
export interface MatchPay { win: number; streak: number; streakLen: number; cut?: number; shares?: number }
export function payForResult(w: World, m: MatchRec, won: boolean): MatchPay | null {
  const o = userOrg(w); if (!o || !involvesUser(w, m)) return null;
  if (!won) { w.flags.winStreak = 0; return null; }
  const c = w.comps[m.compId];
  w.flags.winStreak = (w.flags.winStreak ?? 0) + 1;
  // the league pays for league and circuit wins; cups pay their own prizes
  if (!c || c.tier === 'third') return null;
  const tier = c.tier;
  const ti = clamp(tierIndex(tier), 0, WIN_BONUS.length - 1);
  const win = Math.round(WIN_BONUS[ti] * (m.bo === 1 ? 1 : 1.5) / 10) * 10;
  const len = w.flags.winStreak;
  const streak = len >= 3 ? Math.round(win * Math.min(0.5, 0.15 * (len - 2)) / 10) * 10 : 0;
  const total = win + streak;
  const { cut, shares } = takePrize(w, total);   // round 6: the backer's cut and the players' share come off
  return { win, streak, streakLen: len, cut, shares };
}

// ------------------------------------------------------------------------------- losses teach
export interface Lesson { id: string; stat: StatKey; gain: number }
/** A close loss to a better team teaches more than a win: each starter grows a little in their weakest area. */
export function lessonFromLoss(w: World, m: MatchRec, maps: [number, number][], userIsA: boolean): Lesson[] {
  const o = userOrg(w); if (!o) return [];
  const opp = userIsA ? m.b! : m.a!;
  const better = teamPowerQuick(w, opp) - teamPowerQuick(w, o.id);
  const myMaps = maps.map((s) => (userIsA ? s : [s[1], s[0]] as [number, number]));
  const won = myMaps.filter((s) => s[0] > s[1]).length, lost = myMaps.length - won;
  if (won >= lost) return [];
  const last = myMaps[myMaps.length - 1];
  const close = (last[1] - last[0] <= 3) || (myMaps.length >= 3 && won >= 1);
  if (!close || better < 1) return [];
  const gain = clamp(0.15 + better * 0.04, 0.15, 0.6);
  const out: Lesson[] = [];
  for (const id of o.roster.slice(0, 5)) {
    const p = w.players[id]; if (!p || p.retired) continue;
    const stat = (['aim', 'sense', 'util', 'comms'] as StatKey[]).reduce((a, k) => (p.stats[k] < p.stats[a] ? k : a), 'aim' as StatKey);
    if (p.potential <= p.stats[stat] + 2) continue;
    p.stats[stat] = clamp(p.stats[stat] + gain, 1, 99);
    out.push({ id, stat, gain: +gain.toFixed(2) });
  }
  return out;
}

// ------------------------------------------------------------------------------- milestones
export interface Milestone { id: string; name: string; reward: string; check: (w: World) => boolean; give: (w: World) => void }
const cash = (n: number) => (w: World) => { const o = userOrg(w); if (o) { o.money += n; w.ledger.prize += n; w.ledgerSeason.prize += n; w.stats.incomeBySource.prize += n; } };
const fans = (n: number) => (w: World) => { const o = userOrg(w); if (o) o.fans += n; };
const userWins = (w: World) => Object.values(w.matches).filter((m) => m.played && m.winner === w.userOrgId).length;
export const MILESTONES: Milestone[] = [
  { id: 'first_win', name: 'First team win', reward: '+$250', check: (w) => userWins(w) >= 1, give: cash(250) },
  { id: 'ten_wins', name: 'Ten wins', reward: '+$600, +60 fans', check: (w) => userWins(w) >= 10, give: (w) => { cash(600)(w); fans(60)(w); } },
  { id: 'streak5', name: 'Five in a row', reward: '+$500, better chemistry', check: (w) => (w.flags.winStreak ?? 0) >= 5, give: (w) => { cash(500)(w); w.flags.chemBonus = clamp((w.flags.chemBonus ?? 0) + 0.5, -10, 10); } },
  { id: 'first_playoff', name: 'First playoff', reward: '+$400', check: (w) => Object.values(w.comps).some((c) => c.kind === 'ladder' && !!c.parent && c.teams.includes(w.userOrgId ?? '')), give: cash(400) },
  { id: 'first_trophy', name: 'First trophy', reward: '+200 fans', check: (w) => w.trophies.length >= 1, give: fans(200) },
  { id: 'first_promo', name: 'First promotion', reward: '+$800', check: (w) => peakTier(w) >= 1, give: cash(800) },
  { id: 'reach_elite', name: 'Elite', reward: '+$1,500', check: (w) => peakTier(w) >= 3, give: cash(1500) },
  { id: 'reach_invite', name: 'Invite', reward: '+$3,000', check: (w) => peakTier(w) >= 5, give: cash(3000) },
  { id: 'reach_challengers', name: 'Challengers', reward: '+$6,000, +500 fans', check: (w) => peakTier(w) >= 6, give: (w) => { cash(6000)(w); fans(500)(w); } },
  { id: 'first_scrim', name: 'First scrim', reward: 'playbook familiarity', check: (w) => (w.scrims?.length ?? 0) >= 1, give: (w) => { const o = userOrg(w); if (o?.play) for (const k of ['tempo', 'structure', 'reads'] as const) o.play.fam[k] = clamp(o.play.fam[k] + 0.02, 0.1, 1); } },
  { id: 'tape10', name: 'Ten maps reviewed', reward: '+$200', check: (w) => Object.keys(w.reviews ?? {}).reduce((a, k) => a + (w.reviews![k]?.length ?? 0), 0) >= 10, give: cash(200) },
  { id: 'fifty_wins', name: 'Fifty wins', reward: '+$2,500, +300 fans', check: (w) => userWins(w) >= 50, give: (w) => { cash(2500)(w); fans(300)(w); } },
];
export function checkMilestones(w: World): Milestone[] {
  if (!w.userOrgId) return [];
  w.milestones ??= {};
  const got: Milestone[] = [];
  for (const m of MILESTONES) {
    if (w.milestones[m.id]) continue;
    if (!m.check(w)) continue;
    w.milestones[m.id] = w.now;
    m.give(w);
    got.push(m);
    feed(w, 'milestone', { name: m.name, reward: m.reward }, { important: true });
    timeline(w, `${m.name}. ${m.reward}.`, 'milestone');
  }
  return got;
}

// ------------------------------------------------------------------------------- timeline
export function timeline(w: World, text: string, kind: string) {
  w.timeline ??= [];
  w.timeline.push({ at: w.now, week: w.week, season: w.season, text, kind });
  if (w.timeline.length > 120) w.timeline.shift();
}

/** The new division's teams to watch: the strongest two, and the rival if it is there. */
export function rivalsIn(w: World, tier: string): string[] {
  const o = userOrg(w);
  const teams = Object.values(w.orgs).filter((x) => x.tier === tier && !x.isUser && x.roster.length >= 5);
  const strong = [...teams].sort((a, b) => teamPowerQuick(w, b.id) - teamPowerQuick(w, a.id)).slice(0, 2).map((x) => x.name);
  const rival = teams.find((x) => x.isRival);
  if (rival && !strong.includes(rival.name)) strong.unshift(rival.name);
  void o;
  return strong.slice(0, 3);
}

/** Nothing on today or tomorrow: the player can enter a quick cup (or ask for a scrim). Round 5: in days. */
export function idleOffer(w: World, now: number): boolean {
  if (!w.userOrgId || w.stage === 'solo') return false;
  // round 5: a filler for a real gap: nothing of yours in the next three days, and no quick cup in the last week
  // (two idle days alone came up between almost every pair of ladder matchdays)
  if (now - (w.flags.quickCupAt ?? -Infinity) < 7 * DAY_MS) return false;
  const soon = Object.values(w.matches).some((m) => !m.played && involvesUser(w, m) && m.at <= now + 3 * DAY_MS);
  return !soon;
}
void Rng; void STAT_KEYS; void reviewedRecs; void nextUserMatch;
