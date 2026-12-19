// World history in a save budget: world rankings (Elo, with last week's places for the arrows), your team's
// maps in compact form (the stats hub), heatmaps, team stat snapshots (the radar), season awards, the
// records book, pinned replays, and light rivals (head-to-head, former players).
//
// Save budget (tested in tests/history.test.ts): everything here except pins stays under 80 KB after a long
// career; each pinned round is one round's event log (about 10 to 25 KB), and the number of pins is capped by
// the unlock track (3 at the start, 38 at most), so pins stay under about 1 MB at the very end of a career.
import type { World } from './world';
import type { MatchRec } from './comps';
import type { MatchResult, RoundSummary } from './match';
import { STYLE_IDS, mainStyle, type StyleId } from './style';
import { overall, ageOf } from './player';
import { STAT_KEYS, type StatKey } from './types';
import { getMap } from './maps/maps';
import { buildTimeline, posAt } from '../viewer/timeline';
import { TIER_LEVEL, PACING, type TierKey } from './pacing';
import { pinSlots } from './unlocks';

export const HIST_CAP = { maps: 300, snaps: 60, awards: 12, recordsLog: 40 };
const GRID = 12;

export interface MapRow { w: number; m: string; won: 1 | 0; os: StyleId | null; opp: string; pw: number; pc: number; ew: number; en: number; r: [number, number] }
export interface Award { season: number; key: string; title: string; who: string; whoId: string; org?: string; value: string; you: boolean }
export interface RecordEntry { key: string; title: string; value: number; label: string; holder: string; holderId: string; you: boolean; at: number }
export interface Pin { id: string; label: string; map: string; at: number; round: RoundSummary; vs: string }
export interface History {
  elo: Record<string, number>;
  rank: { week: number; now: Record<string, number>; prev: Record<string, number> };
  maps: MapRow[];
  heat: Record<string, { k: number[]; d: number[] }>;
  snaps: { w: number; s: Record<StatKey, number> }[];
  awards: Award[];
  records: Record<string, RecordEntry>;
  recordsLog: { at: number; text: string }[];
  streak: Record<string, number>;
  seasonWins: Record<string, number>;
  pins: Pin[];
  former: Record<string, number>;          // player id -> week they left your team
  h2h: Record<string, [number, number]>;   // opponent org -> [your wins, their wins]
  prank?: { week: number; now: Record<string, number>; prev: Record<string, number> };  // player ranking places
  auto?: Pin[];                            // finals and milestone matches, stored on their own (AUTO_CAP rounds)
  perc?: { maps: number; mine: Record<string, number>; theirs: Record<string, number> };   // positioning totals over your maps
}
/** Finals and milestones keep their key rounds on their own, without using pin slots. */
export const AUTO_CAP = 12;

export function histOf(w: World): History {
  w.hist ??= { elo: {}, rank: { week: -1, now: {}, prev: {} }, maps: [], heat: {}, snaps: [], awards: [], records: {}, recordsLog: [], streak: {}, seasonWins: {}, pins: [], former: {}, h2h: {} };
  return w.hist;
}

// ------------------------------------------------------------------------------- rankings
function eloOf(w: World, orgId: string): number {
  const h = histOf(w);
  if (h.elo[orgId] === undefined) {
    const o = w.orgs[orgId];
    const lvl = o ? (TIER_LEVEL[(o.tier === 'amateur' ? 'open' : o.tier) as TierKey] ?? 35) : 35;
    h.elo[orgId] = 1000 + (lvl - 38) * 12;
  }
  return h.elo[orgId];
}
/** Every played match moves both teams' rating: more for bigger stages and for upsets. */
export function onMatchPlayed(w: World, m: MatchRec) {
  if (!m.a || !m.b || !m.winner) return;
  const h = histOf(w);
  const ra = eloOf(w, m.a), rb = eloOf(w, m.b);
  const ea = 1 / (1 + Math.pow(10, (rb - ra) / 400));
  const sa = m.winner === m.a ? 1 : 0;
  const c = w.comps[m.compId];
  const k = 20 * (1 + (c?.stage ?? 0)) * (m.bo >= 3 ? 1.2 : 1);
  h.elo[m.a] = ra + k * (sa - ea); h.elo[m.b] = rb - k * (sa - ea);
  // streaks, season wins and the records they set
  const loser = m.winner === m.a ? m.b : m.a;
  h.streak[m.winner] = (h.streak[m.winner] ?? 0) + 1; h.streak[loser] = 0;
  h.seasonWins[m.winner] = (h.seasonWins[m.winner] ?? 0) + 1;
  const wo = w.orgs[m.winner];
  if (wo) {
    tryRecord(w, 'streak', 'Longest win streak', h.streak[m.winner], `${h.streak[m.winner]} straight wins`, wo.name, wo.id, !!wo.isUser);
    tryRecord(w, 'seasonWins', 'Most wins in a season', h.seasonWins[m.winner], `${h.seasonWins[m.winner]} wins`, wo.name, wo.id, !!wo.isUser);
    tryRecord(w, 'rating', 'Highest world rating', Math.round(h.elo[m.winner]), `${Math.round(h.elo[m.winner])} points`, wo.name, wo.id, !!wo.isUser);
  }
  // head to head with your team
  if (w.userOrgId && (m.a === w.userOrgId || m.b === w.userOrgId)) {
    const opp = m.a === w.userOrgId ? m.b : m.a;
    const t = h.h2h[opp] ?? [0, 0];
    if (m.winner === w.userOrgId) t[0]++; else t[1]++;
    h.h2h[opp] = t;
    const fm = formerIn(w, opp).map((id) => w.players[id]?.handle).filter(Boolean);
    if (fm.length && w.orgs[opp]) w.feed.push({ id: w.feedSeq++, key: m.winner === opp ? 'formerWin' : 'formerLoss', at: w.now, week: w.week, slots: {}, important: m.winner === opp,
      text: m.winner === opp ? `${fm.join(' and ')} beat${fm.length > 1 ? '' : 's'} the team that let ${fm.length > 1 ? 'them' : 'them'} go. ${w.orgs[opp].name} take it.` : `${fm.join(' and ')} wanted this one. ${w.orgs[opp].name} lose it anyway.` });
  }
}

/** A new record. If it takes one of yours away, the feed says so. */
function tryRecord(w: World, key: string, title: string, value: number, label: string, holder: string, holderId: string, you: boolean) {
  const h = histOf(w);
  const cur = h.records[key];
  if (cur && value <= cur.value) return;
  if (cur && cur.holderId === holderId) { Object.assign(cur, { value, label, at: w.now }); return; }
  const broke = cur?.you && !you;
  h.records[key] = { key, title, value, label, holder, holderId, you, at: w.now };
  if (cur) {
    h.recordsLog.push({ at: w.now, text: `${holder}: ${title.toLowerCase()}, ${label}${cur ? ` (was ${cur.holder}, ${cur.label})` : ''}.` });
    if (h.recordsLog.length > HIST_CAP.recordsLog) h.recordsLog.shift();
    if (broke) w.feed.push({ id: w.feedSeq++, key: 'recordBroken', at: w.now, week: w.week, slots: {}, important: true, text: `${holder} take your record: ${title.toLowerCase()}, now ${label}.` });
    else if (you) w.feed.push({ id: w.feedSeq++, key: 'recordSet', at: w.now, week: w.week, slots: {}, important: true, text: `A new record: ${title.toLowerCase()}, ${label}.` });
  }
}

/** The world ranking: everyone with a rating, best first, with last week's place. */
export function rankings(w: World): { id: string; name: string; tag: string; color: string; tier: string; pts: number; place: number; prev: number | null; you: boolean }[] {
  const h = histOf(w);
  const ids = Object.keys(w.orgs).filter((id) => !w.orgs[id].isUser || w.stage !== 'solo');
  for (const id of ids) eloOf(w, id);
  const sorted = ids.sort((a, b) => h.elo[b] - h.elo[a]);
  return sorted.map((id, i) => { const o = w.orgs[id]; return { id, name: o.name, tag: o.tag, color: o.color, tier: o.partner ? 'partner' : o.tier, pts: Math.round(h.elo[id]), place: i + 1, prev: h.rank.prev[id] ?? null, you: !!o.isUser }; });
}

/** The player ranking: recent match ratings, weighted by the strength of the team they play for (a 1.2 in
 *  Open is not a 1.2 on the circuit). Players need 5 rated matches. */
export function playerRankings(w: World): { id: string; handle: string; org: string; color: string; pts: number; place: number; prev: number | null; you: boolean; mine: boolean }[] {
  const h = histOf(w);
  const ps = Object.values(w.players).filter((p) => !p.retired && p.contract && p.formHistory.length >= 5);
  const scored = ps.map((p) => {
    const form = p.formHistory.reduce((a, x) => a + x, 0) / p.formHistory.length;
    const team = eloOf(w, p.contract!.orgId);
    return { p, pts: Math.round(team * 0.7 + form * 450 + overall(p.stats) * 2) };
  }).sort((a, b) => b.pts - a.pts);
  return scored.map((x, i) => { const o = w.orgs[x.p.contract!.orgId]; return { id: x.p.id, handle: x.p.handle, org: o?.tag ?? '', color: o?.color ?? '#A3ACB8', pts: x.pts, place: i + 1, prev: h.prank?.prev[x.p.id] ?? null, you: !!x.p.isUser, mine: !!o?.isUser }; });
}

// ------------------------------------------------------------------------------- your maps
export function onUserDetail(w: World, d: MatchResult, oppId: string) {
  const h = histOf(w);
  for (const [mi, mp] of d.maps.entries()) {
    const os = mp.blends?.[1] ? mainStyle(mp.blends[1]) : null;
    let pw = 0, pc = 0, ew = 0, en = 0;
    mp.rounds.forEach((r, i) => {
      if (r.n === 1 || r.n === 13) { if (r.winner === 0) { pw++; if (mp.rounds[i + 1]?.winner === 0) pc++; } }
      else if (r.buy[0] === 'eco' || r.buy[0] === 'force') { en++; if (r.winner === 0) ew++; }
      if (r.events) heatRound(w, mp.map, r);
    });
    if (mp.perc) {
      const pt = (h.perc ??= { maps: 0, mine: {}, theirs: {} }); pt.maps++;
      for (const [k, v] of Object.entries(mp.perc[0])) pt.mine[k] = (pt.mine[k] ?? 0) + v;
      for (const [k, v] of Object.entries(mp.perc[1])) pt.theirs[k] = (pt.theirs[k] ?? 0) + v;
    }
    h.maps.push({ w: w.week, m: mp.map, won: mp.winner === 0 ? 1 : 0, os, opp: oppId, pw, pc, ew, en, r: [mp.score[0], mp.score[1]] });
    void mi;
  }
  if (h.maps.length > HIST_CAP.maps) h.maps.splice(0, h.maps.length - HIST_CAP.maps);
  // your best rating in a match
  const me = d.lines.find((l) => l.id === w.userPlayerId);
  if (me && me.rounds >= 13) tryRecord(w, 'myRating', 'Your best match rating', +me.rating.toFixed(2), me.rating.toFixed(2), w.players[w.userPlayerId]?.handle ?? 'you', w.userPlayerId, true);
}

/** Where your team gets its kills and where it dies, binned on the map. */
function heatRound(w: World, map: string, r: RoundSummary) {
  const h = histOf(w);
  const cm = getMap(map);
  let tl;
  try { tl = buildTimeline(cm, r.events!); } catch { return; }
  const cell = (x: number, y: number) => Math.min(GRID - 1, Math.max(0, Math.floor((x / cm.w) * GRID))) + GRID * Math.min(GRID - 1, Math.max(0, Math.floor((y / cm.h) * GRID)));
  const hm = (h.heat[map] ??= { k: new Array(GRID * GRID).fill(0), d: new Array(GRID * GRID).fill(0) });
  const mine = (i: number) => (i < 5) === (r.atkTeam === 0);
  for (const k of tl.kills) {
    const tr = tl.players[k.v]; if (!tr) continue;
    const [x, y] = posAt(tr, k.t);
    if (mine(k.v)) hm.d[cell(x, y)]++;
    else if (mine(k.p)) hm.k[cell(x, y)]++;
  }
}
export const HEAT_GRID = GRID;

// ------------------------------------------------------------------------------- weekly: snapshots, awards
export function weeklyHistory(w: World) {
  const h = histOf(w);
  // rankings: keep this week's and last week's places
  const r = rankings(w);
  h.rank = { week: w.week, prev: h.rank.now, now: Object.fromEntries(r.map((x) => [x.id, x.place])) };
  const pr = playerRankings(w).slice(0, 400);
  h.prank = { week: w.week, prev: h.prank?.now ?? {}, now: Object.fromEntries(pr.map((x) => [x.id, x.place])) };
  // your five's stats, for the radar over time
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (o) {
    const st = o.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean);
    if (st.length) {
      h.snaps.push({ w: w.week, s: Object.fromEntries(STAT_KEYS.map((k) => [k, Math.round(st.reduce((a, p) => a + p.stats[k], 0) / st.length * 10) / 10])) as Record<StatKey, number> });
      if (h.snaps.length > HIST_CAP.snaps) h.snaps.shift();
    }
  }
  // a new season: hand out the awards for the one that ended
  if (w.week > 0 && w.week % PACING.weeksPerSeason === 0) seasonAwards(w, Math.floor(w.week / PACING.weeksPerSeason));
}

function seasonAwards(w: World, season: number) {
  const h = histOf(w);
  if (h.awards.some((a) => a.season === season)) return;
  const youOrg = w.userOrgId;
  const add = (key: string, title: string, who: string, whoId: string, value: string, you: boolean, org?: string) => h.awards.push({ season, key, title, who, whoId, value, you, org });
  // team of the season: most wins
  const best = Object.entries(h.seasonWins).sort((a, b) => b[1] - a[1])[0];
  if (best && w.orgs[best[0]]) add('team', 'Team of the season', w.orgs[best[0]].name, best[0], `${best[1]} wins`, best[0] === youOrg);
  // climber: the biggest rise in the ranking since the start of the season
  const r = rankings(w);
  // player of the season and rookie: recent form among players with a full season of matches
  const players = Object.values(w.players).filter((p) => !p.retired && p.contract && p.formHistory.length >= 8);
  const formOf = (p: typeof players[number]) => p.formHistory.reduce((a, x) => a + x, 0) / p.formHistory.length + overall(p.stats) / 400;
  const mvp = [...players].sort((a, b) => formOf(b) - formOf(a))[0];
  if (mvp) add('player', 'Player of the season', mvp.handle, mvp.id, `${formOf(mvp).toFixed(2)} form`, !!mvp.isUser || w.orgs[mvp.contract!.orgId]?.isUser === true, w.orgs[mvp.contract!.orgId]?.name);
  const rookie = players.filter((p) => ageOf(p, w.week) < 19.5).sort((a, b) => formOf(b) - formOf(a))[0];
  if (rookie) add('rookie', 'Rookie of the season', rookie.handle, rookie.id, `${formOf(rookie).toFixed(2)} form at ${Math.floor(ageOf(rookie, w.week))}`, !!rookie.isUser || w.orgs[rookie.contract!.orgId]?.isUser === true, w.orgs[rookie.contract!.orgId]?.name);
  const top = r[0];
  if (top) add('top', 'World number one', top.name, top.id, `${top.pts} points`, top.you);
  // best shot-caller: the caller whose team won the most this season, weighed by how well they call
  const callers = Object.entries(h.seasonWins).map(([oid, wins]) => ({ o: w.orgs[oid], wins })).filter((x) => x.o?.igl && w.players[x.o.igl])
    .map((x) => { const p = w.players[x.o.igl!]; return { x, p, score: x.wins * (0.5 + (p.stats.comms + p.stats.sense) / 200) }; }).sort((a, b) => b.score - a.score);
  const igl = callers[0];
  if (igl) add('caller', 'Best shot-caller', igl.p.handle, igl.p.id, `${igl.x.wins} wins calling for ${igl.x.o.name}`, !!igl.p.isUser || !!igl.x.o.isUser, igl.x.o.name);
  if (h.awards.length > HIST_CAP.awards * 4) h.awards.splice(0, h.awards.length - HIST_CAP.awards * 4);
  const mine = h.awards.filter((a) => a.season === season && a.you);
  w.feed.push({ id: w.feedSeq++, key: 'awards', at: w.now, week: w.week, slots: {}, important: true, text: mine.length ? `Season ${season} awards: ${mine.map((a) => a.title.toLowerCase()).join(', ')} for you.` : `Season ${season} awards are out. ${h.awards.find((a) => a.season === season && a.key === 'team')?.who ?? 'Someone'} are team of the season.` });
  h.seasonWins = {};
}

// ------------------------------------------------------------------------------- pins and rivals
export function pinRound(w: World, detailId: string, mi: number, ri: number): Pin | null {
  const h = histOf(w);
  const d = w.details[detailId]; const r = d?.maps[mi]?.rounds[ri];
  if (!d || !r?.events) return null;
  if (h.pins.length >= pinSlots(w)) return null;
  const id = `${detailId}:${mi}:${ri}`;
  if (h.pins.some((p) => p.id === id)) return null;
  const vs = d.vs === 'ranked' ? 'Ranked' : w.orgs[d.vs]?.name ?? '?';
  const pin: Pin = { id, label: `R${r.n} on ${d.maps[mi].map}`, map: d.maps[mi].map, at: d.at, round: JSON.parse(JSON.stringify(r)), vs };
  h.pins.push(pin);
  return pin;
}
/** Finals and milestone matches keep their key rounds in the archive on their own (oldest go first past AUTO_CAP). */
export function autoArchive(w: World, detailId: string, why: string) {
  const h = histOf(w); h.auto ??= [];
  const d = w.details[detailId]; if (!d) return;
  const vs = d.vs === 'ranked' ? 'Ranked' : w.orgs[d.vs]?.name ?? '?';
  d.maps.forEach((mp, mi) => {
    const ri = mp.keyRounds.find((k) => mp.rounds[k]?.events) ?? mp.rounds.findIndex((r) => r.events);
    const r = mp.rounds[ri];
    if (!r?.events || h.auto!.some((p) => p.id === `${detailId}:${mi}:${ri}`)) return;
    h.auto!.push({ id: `${detailId}:${mi}:${ri}`, label: `${why}: R${r.n} on ${mp.map}`, map: mp.map, at: d.at, round: JSON.parse(JSON.stringify(r)), vs });
  });
  if (h.auto.length > AUTO_CAP) h.auto.splice(0, h.auto.length - AUTO_CAP);
}
export function unpin(w: World, id: string) { const h = histOf(w); h.pins = h.pins.filter((p) => p.id !== id); }

/** A player leaves your team: from now on, they are a former player. */
export function markFormer(w: World, playerId: string) { histOf(w).former[playerId] = w.week; }
/** Former players in this team, who want to prove you wrong (a small, shown form bonus against you). */
export function formerIn(w: World, orgId: string): string[] {
  const h = histOf(w); const o = w.orgs[orgId];
  return o ? o.roster.slice(0, 5).filter((id) => h.former[id] !== undefined) : [];
}
export const FORMER_FORM = 1.5;

/** Per-map win rates, win rate against each style, pistol and eco conversion, from your maps. */
export function statsHub(w: World) {
  const h = histOf(w);
  const byMap: Record<string, { n: number; w: number }> = {};
  const byStyle: Record<string, { n: number; w: number }> = Object.fromEntries(STYLE_IDS.map((s) => [s, { n: 0, w: 0 }]));
  let pw = 0, pc = 0, pn = 0, ew = 0, en = 0;
  for (const r of h.maps) {
    (byMap[r.m] ??= { n: 0, w: 0 }).n++; byMap[r.m].w += r.won;
    if (r.os) { byStyle[r.os].n++; byStyle[r.os].w += r.won; }
    pn += 2; pw += r.pw; pc += r.pc; ew += r.ew; en += r.en;
  }
  return { byMap, byStyle, pistol: { won: pw, of: pn, converted: pc }, eco: { won: ew, of: en }, maps: h.maps.length };
}
