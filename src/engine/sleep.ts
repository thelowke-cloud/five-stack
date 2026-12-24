// Sleep (round 5): the only thing that moves the calendar. One night, or several in a row up to the next thing that
// needs you, with a short overnight report: what happened, what moved, what is on today.
import { advance, involvesUser, userOrg, userPlayer, tierLabel } from './game';
import { dayOf, morningOf, agenda, seasonDay, type AgendaItem } from './days';
import { focusOf } from './plan';
import { sortTable } from './comps';
import type { World, FeedItem } from './world';
import type { MatchRec } from './comps';
import { PACING } from './pacing';
import { goalLeft } from './business';

export interface Overnight {
  nights: number;
  day: number;                 // the new day (index)
  focus: number;               // focus you wake with
  shortNight: boolean;         // you went to bed far below the tired line
  news: FeedItem[];            // what happened (important first)
  moves: string[];             // what moved: ladder, table, money
  today: AgendaItem[];
  stopped?: string;            // why a skip stopped early
}

/** A match of yours that is due today and not played yet: play it before you sleep. */
export function pendingToday(w: World): MatchRec | null {
  const to = morningOf(w, dayOf(w) + 1);
  return Object.values(w.matches).filter((m) => !m.played && m.a && m.b && involvesUser(w, m) && m.at < to).sort((a, b) => a.at - b.at)[0] ?? null;
}

export function matchLabel(w: World, m: MatchRec): string {
  const c = w.comps[m.compId]; const me = w.userOrgId;
  const opp = w.orgs[m.a === me ? m.b! : m.a!];
  return `${c?.name ?? 'Match'} · ${m.label} vs ${opp?.name ?? '?'}`;
}
export function today(w: World): AgendaItem[] {
  const out = agenda(w, (m) => involvesUser(w, m), (m) => matchLabel(w, m));
  // round 6: the backer's date, once it is close
  const g = w.biz?.backer?.goal;
  if (g && g.byWeek - w.week <= 4) out.splice(out.filter((a) => a.kind === 'match').length, 0, { kind: 'deadline', text: `${g.label}: ${goalLeft(w, g)}` });
  return out.slice(0, 5);
}

interface Snap { seq: number; ladderPos: number; table?: { comp: string; pos: number }; money: number; cards: number; prospects: number; offers: number; moments: number }
function snap(w: World): Snap {
  const me = userPlayer(w);
  const ladderPos = Object.values(w.players).filter((p) => !p.retired && !p.isUser && p.rr > me.rr).length + 1;
  const o = userOrg(w);
  let table: Snap['table'];
  const lg = o ? Object.values(w.comps).find((c) => !c.done && c.format === 'league' && c.table && c.teams.includes(o.id)) : undefined;
  if (lg && o) table = { comp: lg.id, pos: sortTable(Object.values(lg.table!)).findIndex((r) => r.org === o.id) + 1 };
  return { seq: w.feedSeq, ladderPos, table, money: o ? o.money : w.solo.cash ?? 0, cards: w.cards.length, prospects: w.prospects.length, offers: w.solo.tryoutOffers.length, moments: w.moments.filter((m) => !m.seen).length };
}

/** One night. Refused (returns the match) while a match of yours is waiting today. */
export function sleep(w: World): Overnight | { blocked: MatchRec } {
  const p = pendingToday(w);
  if (p) return { blocked: p };
  return nights(w, 1);
}

/** Several nights in a row, on standing orders, up to the next match (or event), stopping early on anything that needs
 *  a decision: an offer, a drama card, a scout report, an injury, a moment, a deadline. At most a month. */
export function sleepUntil(w: World, until: 'match' | 'event' = 'match'): Overnight | { blocked: MatchRec } {
  const p = pendingToday(w);
  if (p) return { blocked: p };
  let total: Overnight | null = null;
  for (let n = 0; n < 30; n++) {
    const r = nights(w, 1);
    total = total ? { ...r, nights: total.nights + 1, news: [...total.news, ...r.news], moves: r.moves } : r;
    const stop = r.stopped ?? (r.today.some((a) => a.kind === 'match') ? 'A match today' : until === 'event' && r.today.some((a) => a.kind === 'event' || a.kind === 'scout') ? 'Something on today' : undefined);
    if (stop) { total.stopped = stop; break; }
  }
  total!.news = total!.news.sort((a, b) => Number(!!b.important) - Number(!!a.important)).slice(0, 8);
  return total!;
}

function nights(w: World, n: number): Overnight {
  const before = snap(w);
  const target = morningOf(w, dayOf(w) + n);
  advance(w, target, { present: true });
  w.now = Math.max(w.now, target);
  const after = snap(w);
  const news = w.feed.filter((f) => f.id >= before.seq).sort((a, b) => Number(!!b.important) - Number(!!a.important)).slice(0, 6);
  const moves: string[] = [];
  const dl = before.ladderPos - after.ladderPos;
  if (w.stage !== 'owner' && dl) moves.push(dl > 0 ? `You moved up ${dl} place${dl === 1 ? '' : 's'} on the ranked ladder overnight.` : `${-dl} player${dl === -1 ? '' : 's'} passed you on the ranked ladder overnight.`);
  if (before.table && after.table && before.table.comp === after.table.comp && before.table.pos !== after.table.pos) {
    const c = w.comps[after.table.comp];
    moves.push(`${c ? tierLabel(c.tier) : 'League'} table: ${ordinal(before.table.pos)} → ${ordinal(after.table.pos)}.`);
  }
  const dm = Math.round(after.money - before.money);
  if (dm) moves.push(w.stage === 'solo' ? `Living costs: ${dm} (savings ${Math.round(after.money)}).` : `Money ${dm > 0 ? '+' : ''}${dm} overnight.`);
  let stopped: string | undefined;
  if (after.cards > before.cards) stopped = 'A decision is waiting';
  else if (after.offers > before.offers) stopped = 'A tryout offer';
  else if (after.prospects > before.prospects) stopped = 'A scout report';
  else if (after.moments > before.moments) stopped = 'Something happened';
  else if (news.some((f) => f.key === 'loadWrist' || f.key === 'loadBurnout' || f.key === 'absent')) stopped = 'An injury';
  return { nights: n, day: dayOf(w), focus: Math.round(focusOf(w)), shortNight: w.solo.lastNight === 'short', news, moves, today: today(w), stopped };
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

/** Age in years and days (a season is one year of age), and the season day: what sleeping costs, on the menu. */
export function ageLine(w: World): string {
  const me = userPlayer(w);
  const daysPerYear = PACING.weeksPerSeason * 7;
  const totalDays = Math.max(0, Math.floor((dayOf(w) - me.birthWeek * 7)));
  const y = Math.floor(totalDays / daysPerYear), d = totalDays % daysPerYear;
  const sd = seasonDay(w);
  return `Age ${y}, day ${d} · season ${w.season}, day ${sd.day} of ${sd.of}`;
}

/** Before a match of yours is played (Play it or Autopilot): the day runs up to its start, so the other results of the
 *  day that come before it are in. Your matches are held, so nothing of yours is played on the way. */
export function bringToMatch(w: World, m: MatchRec): void {
  if (m.at > w.now && dayOf(w, m.at) <= dayOf(w)) { advance(w, m.at, { present: true }); w.now = Math.max(w.now, m.at); }
}
