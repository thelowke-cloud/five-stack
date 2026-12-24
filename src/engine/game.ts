import { styleToPlan } from './styles';
// The game loop: world creation, the season calendar, competitions, matches and weekly upkeep.
// Everything is driven by an injected clock value passed in as `now`.
import { Rng, clamp } from './rng';
import { PACING, TIER_LEVEL, type TierKey } from './pacing';
import { starChemistry, genPlayer, overall, developWeek, weeklyRecovery, fatigueLoad, ageOf, wageAsk, IMMORTAL3_RR, rankTier, rankName, absenceChance, marketValue, reactOf } from './player';
import { makeOrgName, makePersonName, REGIONS } from './names';
import { makePatch, AGENT_BY_ID } from './agents';
import { MAP_IDS, START_POOL } from './maps/maps';
import { injured, weeklyLoad, growthStopped } from './load';
import { dayOf, morningOf, dayTick, SOLO_DAILY } from './days';
import type { Book } from './plays';
import { gapFeature, playMatch, DEFAULT_ORDERS, pickComp, profOn, ONLINE, type MatchSide, type MatchResult, type LiveHook, type MatchCtx } from './match';
import { newTable, sortTable, roundRobin, nextElimRound, elimFinished, elimPlacements, type Competition, type MatchRec, type CompKind } from './comps';
import { emptyLedger, SAVE_VERSION, type World, type FeedItem, type Moment } from './world';
import type { Org, Player, OrgStyle } from './types';
import { traitNum } from './traits';
import { onWeekDrama } from './drama';
import { scoutingWeek } from './scouting';
import { transferWeek, ensureRosters } from './transfers';
import { econWeek, econDay } from './economy';
import { renderFeed } from './text/feed';
import QUICKFIT from './quickfit.json';
import { retirementCheck, dropSkin } from './career';
import { maybeTryoutOffer, belongRr } from './solo';
import { scoutingTick } from './scouting';
import { playOf, sideStyle, readOf, recordMatch, weeklyPlaybook, patchDrift, prepLevel, bookOf, gainPlay, mapStrength } from './playbook';
import { matchupEdge, styleQ, teamFit } from './style';
import { payForResult, lessonFromLoss, checkMilestones, peakTier, timeline, rivalsIn, UNLOCKS } from './ladder';
import { trialsWeek } from './trials';
import { addTrack, TRACK_POINTS, newTrack, isOpen } from './unlocks';
import { bizWeek, takePrize, payWinBonuses, fieldFive, ageLimited, tooYoung, daysToCircuitAge } from './business';
import { HOME, homeRegion, regionOf } from './regions';
import { onMatchPlayed, onUserDetail, weeklyHistory, formerIn, FORMER_FORM, autoArchive } from './history';

export const LADDER: TierKey[] = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite'];
/** Divisions from this index up promote both finalists. Round 3: every division (a flatter skill curve made
 *  one place a split too slow a climb; BALANCE.md). */
export const TOP_TWO_FROM = 0;
export const STAGE_OF: Record<CompKind, number> = { ladder: 0, ranked: 0, online: 0.05, mixed: 0.2, challengers: 0.25, qualifier: 0.35, invitational: 0.4, cup: 0.5, kickoff: 0.55, masters: 0.75, champions: 0.95, lcq: 0.45 };

export function rngOf(w: World): Rng { return new Rng(w.rngState); }
export function saveRng(w: World, r: Rng) { w.rngState = r.state(); }
export function nid(w: World, p: string) { return `${p}${(w.idSeq++).toString(36)}`; }
export function weekStart(w: World, week: number) { return w.epoch + week * PACING.weekMs; }
export function seasonOf(week: number) { return Math.floor(week / PACING.weeksPerSeason) + 1; }
export function weekInSeason(week: number) { return week % PACING.weeksPerSeason; }

export function feed(w: World, key: string, slots: Record<string, string | number>, opts: { important?: boolean; tag?: string; at?: number } = {}): FeedItem {
  const it: FeedItem = { id: w.feedSeq++, at: opts.at ?? w.now, week: w.week, key, slots, important: opts.important, tag: opts.tag };
  it.text = renderFeed(w, it);
  w.feed.push(it);
  if (w.feed.length > 400) w.feed.splice(0, w.feed.length - 400);
  return it;
}
export function moment(w: World, kind: Moment['kind'], title: string, sub: string, extra: Partial<Pick<Moment, 'prize' | 'fans' | 'rivals' | 'unlock' | 'go'>> = {}) {
  w.moments.push({ id: nid(w, 'mo'), kind, title, sub, at: w.now, seen: false, ...extra });
  // promotions and trophies are big steps on the unlock track
  if (kind === 'promotion' || kind === 'partner') addTrack(w, TRACK_POINTS.promotion);
  else if (kind === 'trophy') addTrack(w, TRACK_POINTS.trophy);
}

// ------------------------------------------------------------------------------- creation

function makeOrg(w: World, rng: Rng, tier: TierKey, style?: OrgStyle, region?: string): Org {
  const taken = new Set(w.takenOrgNames);
  const nm = makeOrgName(rng, taken);
  w.takenOrgNames = [...taken];
  const id = nid(w, 'o');
  const lvl = TIER_LEVEL[tier];
  const org: Org = {
    id, name: nm.name, tag: nm.tag, color: nm.color, owner: makePersonName(rng), roster: [], igl: null,
    money: Math.round(Math.pow(lvl / 30, 4) * 900), fans: Math.round(Math.pow(lvl / 20, 4) * 80), rep: clamp((lvl - 30) * 1.6, 1, 100),
    tier, partner: false, circuitPoints: 0, pointsCore: [], style: style ?? rng.weighted<OrgStyle>(['aim', 'balanced', 'deep', 'stars', 'youth'], [2, 3, 1.5, 1.2, 1]),
    wageBudget: Math.round(Math.pow(lvl / 25, 3.2) * 40), history: [], trophies: [],
    mapPrefs: Object.fromEntries(MAP_IDS.map((m) => [m, clamp(rng.range(0.15, 0.55) + (lvl - 50) / 120, 0.05, 0.95)])), staff: [], facilities: {},
    // round 6: the ladder is mostly your home region; the circuit passes a region of its own
    region: region ?? (rng.chance(HOME.ladder) ? homeRegion(w) : rng.weighted(REGIONS, REGIONS.map((r) => r.depth)).id),
  };
  w.orgs[id] = org;
  return org;
}

export function addPlayer(w: World, p: Player) { w.players[p.id] = p; }

function rosterFor(w: World, rng: Rng, org: Org, level: number, n = 6) {
  const taken = new Set(w.takenHandles);
  const archs = org.style === 'aim' ? ['fragger', 'fragger', 'fragger', 'flex', 'fragger', 'flex']
    : org.style === 'stars' ? ['fragger', 'generational', 'caller', 'support', 'anchor', 'flex']
      : org.style === 'deep' ? ['fragger', 'support', 'caller', 'anchor', 'flex', 'flex', 'support']
        : ['fragger', 'support', 'caller', 'anchor', 'flex', 'fragger'];
  const count = org.style === 'deep' ? 7 : n;
  const tier18 = org.tier === 'circuit';   // round 6: the circuit's age limit
  for (let i = 0; i < count; i++) {
    let arch = archs[i % archs.length] as Parameters<typeof genPlayer>[1]['archetype'];
    let lv = level;
    if (arch === 'generational') { arch = 'fragger'; lv += 6; }
    if (org.style === 'deep') lv -= 2;
    if (org.style === 'stars' && i < 2) lv += 4;
    const age = org.style === 'youth' ? rng.range(17, 20) : rng.range(18, 26);
    const p = genPlayer(rng, { level: lv, age: tier18 ? Math.max(18.2, age) : age, week: w.week, taken, archetype: arch, region: rng.chance(HOME.players) ? regionOf(w, org) : undefined, lean: true });
    p.peakDiv = Math.max(p.peakDiv, LADDER.indexOf(org.tier as TierKey));
    p.contract = { orgId: org.id, wage: wageAsk(p, w.week), untilWeek: w.week + rng.int(30, 110), buyout: Math.round(wageAsk(p, w.week) * 14) };
    addPlayer(w, p);
    org.roster.push(p.id);
  }
  w.takenHandles = [...taken];
  org.igl = pickIgl(w, org);
}

export function pickIgl(w: World, org: Org): string | null {
  const st = org.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean);
  if (!st.length) return null;
  const best = st.sort((a, b) => (b.stats.comms + b.stats.sense + (b.traits.includes('leader') ? 15 : 0)) - (a.stats.comms + a.stats.sense + (a.traits.includes('leader') ? 15 : 0)))[0];
  return best.id;
}

export function createWorld(seed: string, now: number, handle: string): World {
  const rng = new Rng(`world:${seed}`);
  const w: World = {
    version: SAVE_VERSION, seed, epoch: now, now, week: 0, season: 1, patch: makePatch(1, rng.nextU32()),
    players: {}, orgs: {}, comps: {}, matches: {}, details: {}, userPlayerId: '', userOrgId: null, rivalOrgId: '', stage: 'solo',
    solo: { focus: 100, cash: SOLO_DAILY.start, trainingUntil: 0, trainingStat: null, rankedGames: 0, wins: 0, placementsLeft: PACING.placementGames, contacts: [], history: [], tryoutOffers: [], playTimeSec: 0 },
    track: newTrack(),
    feed: [], feedSeq: 1, cards: [], cardLog: [], scouts: [], prospects: [], staff: [], sponsors: [], skins: [], facilities: { bootcamp: 0, gaming: 0, analysis: 0 },
    orders: { ...DEFAULT_ORDERS }, studied: {}, moments: [], ledger: emptyLedger(), ledgerSeason: emptyLedger(), trophies: [], ladderMap: MAP_IDS[0],
    takenHandles: [], takenOrgNames: [], rngState: rng.state(), idSeq: 1, flags: {}, fanHistory: [], moneyHistory: [], stats: { incomeBySource: emptyLedger(), gamesPlayed: 0 },
    practiceFocus: Object.fromEntries(MAP_IDS.map((m) => [m, 1])), trainingFocus: null,
  };
  // the user: an ordinary seventeen-year-old in solo queue
  const taken = new Set<string>();
  const me = genPlayer(rng, { level: 34, age: PACING.startAge, week: 0, archetype: 'flex', taken, spread: 4 });
  me.handle = handle.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 14) || 'you';
  taken.add(me.handle);
  me.isUser = true;
  me.potential = 88;
  me.traits = ['grinder'];
  me.revealed = [...me.traits];
  me.rr = 720; me.peakRr = 720;
  w.takenHandles = [...taken];
  addPlayer(w, me);
  w.userPlayerId = me.id;
  // the ladder: six divisions of six
  for (const tier of LADDER) for (let i = 0; i < PACING.ladderGroupSize; i++) { const o = makeOrg(w, rng, tier); rosterFor(w, rng, o, TIER_LEVEL[tier]); }
  // an amateur pool waiting to get into Open
  for (let i = 0; i < 6; i++) { const o = makeOrg(w, rng, 'open'); o.tier = 'amateur'; rosterFor(w, rng, o, TIER_LEVEL.open - 4); }
  for (let i = 0; i < PACING.challengersTeams; i++) { const o = makeOrg(w, rng, 'challengers'); rosterFor(w, rng, o, TIER_LEVEL.challengers); }
  // the circuit draws from every region (round 6)
  const world = rng.shuffle(REGIONS.map((r) => r.id));
  // the circuit: eight partner orgs plus a handful of open circuit-level teams
  for (let i = 0; i < 8; i++) { const o = makeOrg(w, rng, 'circuit', undefined, world[i % world.length]); o.partner = true; o.rep = clamp(o.rep + 20, 1, 100); rosterFor(w, rng, o, TIER_LEVEL.circuit + rng.range(-2, 3)); }
  for (let i = 0; i < 6; i++) { const o = makeOrg(w, rng, 'circuit', undefined, world[(i + 8) % world.length]); o.tier = 'circuit'; rosterFor(w, rng, o, TIER_LEVEL.circuit - 4); }
  // the rival starts in the amateur pool and climbs with the user
  const rival = makeOrg(w, rng, 'open', 'balanced');
  rival.tier = 'amateur'; rival.isRival = true; rival.owner = 'Ilse Brandt';
  rosterFor(w, rng, rival, TIER_LEVEL.open);
  w.rivalOrgId = rival.id;
  // free agents across levels
  const fa = new Set(w.takenHandles);
  for (let i = 0; i < 160; i++) {
    const lvl = rng.range(28, 74);
    const p = genPlayer(rng, { level: lvl, age: rng.range(16, 27), week: 0, taken: fa, region: rng.chance(0.35) ? homeRegion(w) : undefined, lean: true });
    addPlayer(w, p);
  }
  w.takenHandles = [...fa];
  // three scouts
  const scoutVoices = ['blunt', 'romantic', 'numbers', 'gossip'] as const;
  const sc = [['Mara Quist', '#F2C14E'], ['Joris Holm', '#7FB3FF'], ['Selin Aydin', '#E6A1FF']] as const;
  sc.forEach(([name, color], i) => w.scouts.push({ id: `s${i}`, name, color, skill: [42, 55, 63][i], region: REGIONS[i * 3].id, personality: scoutVoices[i], wage: [40, 70, 110][i], busyUntil: 0 }));
  saveRng(w, rng);
  // first season
  setupSeason(w, 1);
  w.ladderMap = START_POOL[0];
  w.pool = [...START_POOL];
  for (const o of Object.values(w.orgs)) playOf(w, o);
  return w;
}

// ------------------------------------------------------------------------------- calendar

export const CIRCUIT_SCHEDULE: { kind: CompKind; name: string; week: number; teams: number; lives: number; stopAt: number; bo: 1 | 3 | 5; finalBo: 1 | 3 | 5; lan: boolean }[] = [
  { kind: 'qualifier', name: 'Open Qualifier 1', week: 6, teams: 12, lives: 2, stopAt: 4, bo: 3, finalBo: 3, lan: false },
  { kind: 'kickoff', name: 'Kickoff', week: 8, teams: 12, lives: 3, stopAt: 1, bo: 3, finalBo: 5, lan: true },
  { kind: 'qualifier', name: 'Open Qualifier 2', week: 15, teams: 12, lives: 2, stopAt: 4, bo: 3, finalBo: 3, lan: false },
  { kind: 'cup', name: 'Cup 1', week: 17, teams: 12, lives: 2, stopAt: 1, bo: 3, finalBo: 5, lan: true },
  { kind: 'masters', name: 'Masters 1', week: 22, teams: 8, lives: 2, stopAt: 1, bo: 3, finalBo: 5, lan: true },
  { kind: 'qualifier', name: 'Open Qualifier 3', week: 27, teams: 12, lives: 2, stopAt: 4, bo: 3, finalBo: 3, lan: false },
  { kind: 'cup', name: 'Cup 2', week: 29, teams: 12, lives: 2, stopAt: 1, bo: 3, finalBo: 5, lan: true },
  { kind: 'masters', name: 'Masters 2', week: 34, teams: 8, lives: 2, stopAt: 1, bo: 3, finalBo: 5, lan: true },
  { kind: 'lcq', name: 'Last Chance Qualifier', week: 37, teams: 8, lives: 2, stopAt: 2, bo: 3, finalBo: 3, lan: false },
  { kind: 'champions', name: 'Champions', week: 40, teams: 8, lives: 2, stopAt: 1, bo: 3, finalBo: 5, lan: true },
];
// fixed payouts for open (non-partner) teams on qualifying
export const OPEN_PAYOUT: Partial<Record<CompKind, number>> = { kickoff: 25000, cup: 25000, masters: 60000, champions: 140000 };
export const PARTNER_STIPEND_PER_WEEK = 2600;

export function setupSeason(w: World, season: number) {
  w.season = season;
  const rng = rngOf(w);
  if (season > 1) {
    w.patch = makePatch(season, rng.nextU32());
    feed(w, 'patch', { season, buffs: w.patch.notes.filter((n) => n.delta > 0).map((n) => AGENT_BY_ID[n.agent].name).join(', '), nerfs: w.patch.notes.filter((n) => n.delta < 0).map((n) => AGENT_BY_ID[n.agent].name).join(', ') }, { important: true });
    for (const o of Object.values(w.orgs)) { o.circuitPoints = 0; o.pointsCore = []; }
    patchDrift(w, rng);
  }
  saveRng(w, rng);
}

/** The maps in play this season. */
export function poolOf(w: World): string[] { return w.pool ?? START_POOL; }
/** The pool rotates at the season break: announced in week 48, applied at the start of the next season. One map
 *  leaves (not the newest), one comes in (one that has never been in the pool first, else the one out longest). */
export function rotatePool(w: World, ws: number, rng: Rng) {
  const pool = poolOf(w);
  if (ws === 48 && !w.poolNext) {
    const since = w.mapSince ?? {};
    const outs = pool.filter((m) => (since[m] ?? -1) < w.week - 40);
    const out = rng.pick(outs.length ? outs : pool);
    const ins = MAP_IDS.filter((m) => !pool.includes(m));
    const fresh = ins.filter((m) => since[m] === undefined);
    const inn = fresh.length ? fresh[0] : ins.sort((a, b) => (since[a] ?? 0) - (since[b] ?? 0))[0];
    if (!inn) return;
    w.poolNext = { out, in: inn };
    feed(w, 'poolNext', { oldmap: cap1(out), newmap: cap1(inn) }, { important: true });
  }
  if (ws === 0 && w.poolNext && w.week > 0) {
    const { out, in: inn } = w.poolNext;
    w.pool = pool.filter((m) => m !== out).concat(inn);
    (w.mapSince ??= {})[inn] = w.week;
    w.poolNext = undefined;
    feed(w, 'poolNow', { oldmap: cap1(out), newmap: cap1(inn) }, { important: true });
  }
}
const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);
/** Champions: the top six by circuit points go straight in; the Last Chance Qualifier sends two more. */
export const CHAMPIONS_DIRECT = 6;
function byPoints(w: World): string[] { return Object.values(w.orgs).filter((o) => o.circuitPoints > 0 || o.partner).sort((a, b) => b.circuitPoints - a.circuitPoints).map((o) => o.id); }

/** Called once at the start of every game week. Creates competitions that begin this week. */
function calendarWeek(w: World, rng: Rng) {
  const ws = weekInSeason(w.week);
  const base = weekStart(w, w.week);
  const pool = poolOf(w);
  w.ladderMap = pool[w.week % pool.length];
  rotatePool(w, ws, rng);
  // ladder splits roll continuously
  if (w.week % PACING.ladderSplitWeeks === 0) startLadderSplit(w, rng);
  // challengers splits
  if (w.week % PACING.challengersSplitWeeks === 0) startChallengersSplit(w, rng);
  // circuit events
  for (const ev of CIRCUIT_SCHEDULE) if (ev.week === ws) startCircuitEvent(w, rng, ev);
  if (ws === 46) partnerReview(w);
  // third-party events
  if (w.week % 2 === 1) startCup(w, rng, 'online', `Night Owl Cup #${Math.floor(w.week / 2) + 1}`, ['open', 'intermediate', 'advanced', 'elite'], 8, 1, [900, 400, 150, 150], 0.05);
  if (w.week % 8 === 4) startCup(w, rng, 'mixed', `Crossfire Open ${Math.floor(w.week / 8) + 1}`, ['elite', 'contender', 'invite', 'challengers'], 8, 3, [6000, 2500, 900, 900], 0.2);
  if (ws === 44 || ws === 52) startInvitational(w, rng, ws === 44 ? 'Harbour Invitational' : 'Winter Showdown');
  void base;
}

function compBase(w: World, kind: CompKind, name: string, tier: string, teams: string[], bo: 1 | 3 | 5): Competition {
  return {
    id: nid(w, 'c'), name, kind, tier, season: w.season, teams, format: 'league', bo, startWeek: w.week, weekStep: 1, matchIds: [], done: false, placements: [],
    prizes: [], points: [], stage: STAGE_OF[kind], lan: false,
  };
}

function addMatch(w: World, c: Competition, a: string | null, b: string | null, week: number, label: string, bo: 1 | 3 | 5, opts: { map?: string; key?: boolean; offsetH?: number; round?: number; pool?: number } = {}): MatchRec {
  const off = (opts.offsetH ?? 1.5) * 3600_000;
  const m: MatchRec = { id: nid(w, 'm'), compId: c.id, label, week, at: weekStart(w, week) + off, a, b, bo, map: opts.map, key: !!opts.key, played: false, round: opts.round, pool: opts.pool };
  w.matches[m.id] = m;
  c.matchIds.push(m.id);
  return m;
}

function ladderTeams(w: World, tier: string): string[] { return Object.values(w.orgs).filter((o) => o.tier === tier).map((o) => o.id); }

/** Keep every division at exactly six teams: extras drop a division, gaps are filled from below. */
function rebalanceLadder(w: World) {
  const tiers = ['amateur', ...LADDER];
  const size = PACING.ladderGroupSize;
  const strength = (id: string) => teamPowerQuick(w, id) + (w.orgs[id].isUser ? 1000 : 0);
  for (let d = tiers.length - 1; d >= 1; d--) {
    let teams = ladderTeams(w, tiers[d]);
    while (teams.length > size) {
      const weakest = teams.filter((id) => !w.orgs[id].isUser && !(w.flags[`promo:${id}`] > 0)).sort((a, b) => strength(a) - strength(b))[0] ?? teams.filter((id) => !w.orgs[id].isUser).sort((a, b) => strength(a) - strength(b))[0];
      if (!weakest) break;
      w.orgs[weakest].tier = tiers[d - 1];
      teams = ladderTeams(w, tiers[d]);
    }
    while (teams.length < size) {
      const below = ladderTeams(w, tiers[d - 1]).filter((id) => w.orgs[id].roster.length >= 5).sort((a, b) => strength(b) - strength(a))[0];
      if (!below) break;
      w.orgs[below].tier = tiers[d];
      teams = ladderTeams(w, tiers[d]);
    }
  }
}

function startLadderSplit(w: World, rng: Rng) {
  rebalanceLadder(w);
  for (let d = 0; d < LADDER.length; d++) {
    const tier = LADDER[d];
    const teams = ladderTeams(w, tier).slice(0, PACING.ladderGroupSize);
    if (teams.length < 4) continue;
    const c = compBase(w, 'ladder', `${tierLabel(tier)} Ladder`, tier, teams, 1);
    c.group = d; c.table = newTable(teams); c.legs = 1; c.playoffTop = 4;
    c.prizes = [700 + 500 * d * d, 300 + 200 * d * d, 120 + 80 * d * d, 120 + 80 * d * d];
    // the lower divisions play part of the round robin: fewer matches between you and the next division
    const days = roundRobin(rng.shuffle([...teams]), 1).slice(0, d < PACING.ladderLowDivs ? PACING.ladderLowDays : undefined);
    days.forEach((day, i) => day.forEach(([a, b]) => addMatch(w, c, a, b, w.week + Math.floor(i / PACING.ladderMatchdaysPerWeek), `Matchday ${i + 1}`, 1, { map: poolOf(w)[(w.week + i) % poolOf(w).length], offsetH: 0.5 + (i % PACING.ladderMatchdaysPerWeek) * 0.9 })));
    w.comps[c.id] = c;
  }
}

export function tierLabel(t: string): string {
  const m: Record<string, string> = { open: 'Open', intermediate: 'Intermediate', advanced: 'Advanced', elite: 'Elite', contender: 'Contender', invite: 'Invite', challengers: 'Challengers', circuit: 'Circuit', amateur: 'Unranked', third: 'Third-party' };
  return m[t] ?? t;
}

function startChallengersSplit(w: World, rng: Rng) {
  const teams = ladderTeams(w, 'challengers');
  if (teams.length < 4) return;
  const c = compBase(w, 'challengers', `Challengers Split ${Math.floor(weekInSeason(w.week) / PACING.challengersSplitWeeks) + 1}`, 'challengers', teams, 3);
  c.table = newTable(teams); c.legs = 1;
  c.prizes = [14000, 8000, 5000, 3500, 2500, 2000, 1500, 1500];
  const days = roundRobin(rng.shuffle([...teams]), 1);
  days.forEach((day, i) => day.forEach(([a, b]) => addMatch(w, c, a, b, w.week + Math.floor(i / PACING.challengersMatchdaysPerWeek), `Matchday ${i + 1}`, 3, { offsetH: 0.6 + (i % PACING.challengersMatchdaysPerWeek) * 0.9 })));
  w.comps[c.id] = c;
}

function seeded(w: World, ids: string[]): string[] {
  return [...ids].sort((a, b) => teamPowerQuick(w, b) - teamPowerQuick(w, a));
}

function startElim(w: World, c: Competition, rng: Rng) {
  c.format = 'elim'; c.losses = Object.fromEntries(c.teams.map((t) => [t, 0])); c.outOrder = []; c.rounds = [];
  scheduleElimRound(w, c, rng);
}

function scheduleElimRound(w: World, c: Competition, rng: Rng) {
  const seeds = seeded(w, c.teams);
  const pairs = nextElimRound(c, seeds, rng);
  if (!pairs.length) return;
  const r = c.rounds!.length;
  const week = c.startWeek + Math.floor(r * c.weekStep);
  const ids: string[] = [];
  const alive = c.teams.filter((t) => (c.losses![t] ?? 0) < (c.lives ?? 1)).length;
  const final = alive === 2;
  pairs.forEach(([a, b, pool], i) => {
    const label = final ? 'Grand final' : alive <= 4 && (c.stopAt ?? 1) === 1 ? 'Semi-final' : `Round ${r + 1}`;
    const bo = final ? (c.finalBo ?? c.bo) : c.bo;
    // round 5: a rest day before an event's grand final (both finalists sleep on it; the lower-bracket side most of all)
    const m = addMatch(w, c, a, b, Math.max(week, w.week), label, bo, { key: final || alive <= 4 || c.kind !== 'online', offsetH: 0.6 + i * 0.25 + (r % 2) * 1.4 + (final && c.kind !== 'online' && c.kind !== 'ladder' ? 3 / 7 : 0), round: r, pool });
    ids.push(m.id);
  });
  c.rounds!.push(ids);
}

/** Open teams keep their circuit points only if three of the five starters who earned them remain. */
export function applyThreeOfFive(w: World, teams: string[]) {
  for (const t of teams) {
    const o = w.orgs[t];
    if (!o || o.partner || !o.pointsCore.length) continue;
    const kept = o.roster.slice(0, 5).filter((id) => o.pointsCore.includes(id)).length;
    if (kept < 3 && o.circuitPoints > 0) { feed(w, 'pointsLost', { org: o.name, pts: o.circuitPoints }, { important: !!o.isUser }); o.circuitPoints = 0; o.pointsCore = []; }
  }
}

function startCircuitEvent(w: World, rng: Rng, ev: (typeof CIRCUIT_SCHEDULE)[number]) {
  let teams: string[] = [];
  const partners = Object.values(w.orgs).filter((o) => o.partner).map((o) => o.id);
  const sinceQ = Object.values(w.comps).filter((c) => c.kind === 'qualifier' && c.season === w.season && c.done).sort((a, b) => b.startWeek - a.startWeek)[0];
  if (ev.kind === 'qualifier') {
    // Challengers top three of the last finished split, then the best non-partner teams
    const lastSplit = Object.values(w.comps).filter((c) => c.kind === 'challengers' && c.done).sort((a, b) => b.startWeek - a.startWeek)[0];
    const fromCh = lastSplit ? lastSplit.placements.slice(0, 5) : ladderTeams(w, 'challengers').slice(0, 5);
    const pool = Object.values(w.orgs).filter((o) => !o.partner && (o.tier === 'circuit' || o.tier === 'challengers') && !fromCh.includes(o.id)).map((o) => o.id);
    const rest = pool.sort((a, b) => w.orgs[b].circuitPoints - w.orgs[a].circuitPoints || teamPowerQuick(w, b) - teamPowerQuick(w, a));
    teams = [...fromCh, ...rest].slice(0, ev.teams);
  } else if (ev.kind === 'kickoff' || ev.kind === 'cup') {
    teams = [...partners, ...(sinceQ?.qualifiedOut ?? [])].slice(0, ev.teams);
  } else if (ev.kind === 'masters') {
    const prev = Object.values(w.comps).filter((c) => (c.kind === 'kickoff' || c.kind === 'cup') && c.season === w.season && c.done).sort((a, b) => b.startWeek - a.startWeek)[0];
    const top3 = prev ? prev.placements.slice(0, 3) : [];
    const others = Object.values(w.orgs).filter((o) => (o.partner || o.circuitPoints > 0) && !top3.includes(o.id)).sort((a, b) => b.circuitPoints - a.circuitPoints).map((o) => o.id);
    teams = [...top3, ...others].slice(0, ev.teams);
  } else if (ev.kind === 'lcq') {
    // the last chance: the best teams by circuit points that are not already in, for the last two places
    teams = byPoints(w).slice(CHAMPIONS_DIRECT, CHAMPIONS_DIRECT + ev.teams);
  } else if (ev.kind === 'champions') {
    const lcq = Object.values(w.comps).filter((c) => c.kind === 'lcq' && c.season === w.season && c.done).sort((a, b) => b.startWeek - a.startWeek)[0];
    const direct = byPoints(w).slice(0, CHAMPIONS_DIRECT);
    teams = [...direct, ...(lcq?.qualifiedOut ?? []).filter((t) => !direct.includes(t))];
    for (const t of byPoints(w)) { if (teams.length >= ev.teams) break; if (!teams.includes(t)) teams.push(t); }
    teams = teams.slice(0, ev.teams);
  }
  if (teams.length < 4) return;
  const c = compBase(w, ev.kind, ev.name, 'circuit', teams, ev.bo);
  c.lives = ev.lives; c.stopAt = ev.stopAt; c.finalBo = ev.finalBo; c.lan = ev.lan; c.weekStep = 0.5;
  const pool = ev.kind === 'champions' ? 600000 : ev.kind === 'masters' ? 250000 : ev.kind === 'qualifier' ? 0 : ev.kind === 'lcq' ? 30000 : 90000;
  c.prizes = pool ? [0.35, 0.2, 0.12, 0.1, 0.06, 0.06, 0.04, 0.04, 0.01, 0.01, 0.005, 0.005].slice(0, teams.length).map((f) => Math.round(f * pool)) : [];
  c.points = ev.kind === 'champions' || ev.kind === 'lcq' ? [] : ev.kind === 'masters' ? [8, 6, 4, 3, 2, 2, 1, 1] : ev.kind === 'qualifier' ? [] : [5, 4, 3, 2, 1, 1, 1, 1, 0, 0, 0, 0];
  // fixed payouts for open teams on qualifying
  const pay = OPEN_PAYOUT[ev.kind];
  if (pay) for (const t of teams) { const o = w.orgs[t]; if (!o.partner) { if (o.isUser) takePrize(w, pay); else o.money += pay; feed(w, 'qualified', { org: o.name, event: ev.name, pay }, { important: !!o.isUser }); } }
  applyThreeOfFive(w, teams);
  // round 6: under-18s sit the circuit out; say so when your team is in
  if (w.userOrgId && teams.includes(w.userOrgId)) for (const p of w.orgs[w.userOrgId].roster.map((id) => w.players[id])) if (p && tooYoung(p, w.week)) feed(w, 'tooYoung', { player: p.handle, event: ev.name, n: daysToCircuitAge(p, w.week) }, { important: true });
  // open teams that qualify keep their Challengers place: they play the league and the circuit
  w.comps[c.id] = c;
  startElim(w, c, rng);
  feed(w, 'eventStart', { event: ev.name, teams: teams.length }, {});
}

function startCup(w: World, rng: Rng, kind: CompKind, name: string, tiers: string[], n: number, bo: 1 | 3, prizes: number[], stage: number) {
  const pool = Object.values(w.orgs).filter((o) => tiers.includes(o.tier) && o.roster.length >= 5 && !busyThisWeek(w, o.id));
  const user = pool.find((o) => o.isUser);
  const picks = rng.shuffle(pool.filter((o) => !o.isUser)).slice(0, n - (user && w.flags.skipCups !== 1 ? 1 : 0)).map((o) => o.id);
  if (user && w.flags.skipCups !== 1) picks.unshift(user.id);
  if (picks.length < 4) return;
  const c = compBase(w, kind, name, 'third', picks.slice(0, n), bo);
  c.lives = 1; c.stopAt = 1; c.finalBo = bo; c.prizes = prizes; c.stage = stage; c.weekStep = 0.34;
  w.comps[c.id] = c;
  startElim(w, c, rng);
}

/** A quick cup for the player's team when nothing else is due: four teams from its tier, bo1, now. */
export function startQuickCup(w: World, now: number): Competition | null {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!o) return null;
  const rng = rngOf(w);
  const tier = o.tier === 'amateur' ? 'open' : o.tier;
  const ti = Math.max(0, tierIndex(tier));
  const near = Object.values(w.orgs).filter((x) => !x.isUser && x.roster.length >= 5 && Math.abs(tierIndex(x.tier === 'amateur' ? 'open' : x.tier) - ti) <= 1);
  const picks = [o.id, ...rng.shuffle(near).slice(0, 3).map((x) => x.id)];
  if (picks.length < 4) { saveRng(w, rng); return null; }
  w.flags.quickCups = (w.flags.quickCups ?? 0) + 1;
  w.flags.quickCupAt = now;
  const c = compBase(w, 'online', `Quick Cup #${w.flags.quickCups}`, 'third', picks, 1);
  c.lives = 1; c.stopAt = 1; c.finalBo = 1; c.stage = 0.05; c.weekStep = 0;
  c.prizes = [Math.round((100 + 40 * ti * ti) / 10) * 10, Math.round((40 + 15 * ti * ti) / 10) * 10, 0, 0];
  w.comps[c.id] = c;
  startElim(w, c, rng);
  // the first round is later today
  const at = now + 10 * 60_000;   // a few engine minutes: still today
  for (const id of c.rounds![0]) w.matches[id].at = at;
  saveRng(w, rng);
  return c;
}

function busyThisWeek(w: World, orgId: string): boolean {
  return Object.values(w.matches).some((m) => !m.played && m.week === w.week && (m.a === orgId || m.b === orgId) && w.comps[m.compId]?.kind !== 'ladder');
}

function startInvitational(w: World, rng: Rng, name: string) {
  const invited = Object.values(w.orgs).filter((o) => o.roster.length >= 5).sort((a, b) => b.rep - a.rep).slice(0, 8).map((o) => o.id);
  const c = compBase(w, 'invitational', name, 'third', invited, 3);
  c.lives = 2; c.stopAt = 1; c.finalBo = 5; c.prizes = [60000, 30000, 15000, 10000, 5000, 5000, 2500, 2500]; c.lan = true; c.weekStep = 0.5;
  w.comps[c.id] = c;
  startElim(w, c, rng);
  for (const t of invited) if (w.orgs[t].isUser) feed(w, 'invited', { event: name }, { important: true });
}

function partnerReview(w: World) {
  const partners = Object.values(w.orgs).filter((o) => o.partner).sort((a, b) => a.circuitPoints - b.circuitPoints);
  const open = Object.values(w.orgs).filter((o) => !o.partner && o.circuitPoints > 0).sort((a, b) => b.circuitPoints - a.circuitPoints);
  const n = Math.min(2, open.length);
  for (let i = 0; i < n; i++) {
    const down = partners[i], up = open[i];
    if (!down || !up || up.circuitPoints <= down.circuitPoints) continue;
    down.partner = false; up.partner = true; up.tier = 'circuit';
    feed(w, 'partnerLost', { org: down.name }, { important: !!down.isUser });
    feed(w, 'partnerGained', { org: up.name }, { important: !!up.isUser });
    if (up.isUser) moment(w, 'partner', 'Partner org', `${up.name} signs the partnership.`);
    if (down.isUser) moment(w, 'relegation', 'Partnership lost', `${down.name} goes back to open qualifiers.`);
  }
}

// ------------------------------------------------------------------------------- comp progression

function finishLeague(w: World, c: Competition, rng: Rng) {
  const rows = sortTable(Object.values(c.table!));
  if (c.kind === 'ladder' && !c.playoffIds) {
    // playoff: top four, single elimination, bo3
    const top = rows.slice(0, c.playoffTop ?? 4).map((r) => r.org);
    const po = compBase(w, 'ladder', `${c.name} Playoffs`, c.tier, top, 3);
    po.parent = c.id; po.lives = 1; po.stopAt = 1; po.finalBo = 3; po.group = c.group; po.prizes = c.prizes; po.weekStep = 1;
    po.startWeek = w.week;
    w.comps[po.id] = po;
    c.playoffIds = [po.id];
    startElim(w, po, rng);
    c.placements = rows.map((r) => r.org);
    return;
  }
  c.done = true;
  c.placements = rows.map((r) => r.org);
  if (c.kind === 'challengers') {
    payPrizes(w, c);
    // relegate the bottom two; Invite winners waiting take their places
    const waiting = Object.values(w.orgs).filter((o) => o.tier === 'invite' && (w.flags[`promo:${o.id}`] ?? 0) > 0).sort((a, b) => w.flags[`promo:${b.id}`] - w.flags[`promo:${a.id}`]);
    const down = c.placements.slice(-2);
    for (let i = 0; i < down.length; i++) {
      const up = waiting[i];
      if (!up) break;
      w.orgs[down[i]].tier = 'invite';
      up.tier = 'challengers';
      delete w.flags[`promo:${up.id}`];
      feed(w, 'relegated', { org: w.orgs[down[i]].name, tier: 'Invite' }, { important: !!w.orgs[down[i]].isUser });
      feed(w, 'promoted', { org: up.name, tier: 'Challengers' }, { important: !!up.isUser });
      if (up.isUser) moment(w, 'promotion', 'Challengers', `${up.name} is in the regional league.`);
      if (w.orgs[down[i]].isUser) moment(w, 'relegation', 'Relegated', `Back to Invite.`);
    }
    // winners who did not get a place have to win Invite again
    for (const o of waiting) delete w.flags[`promo:${o.id}`];
    for (const t of c.placements.slice(0, 3)) feed(w, 'chQualified', { org: w.orgs[t].name }, { important: !!w.orgs[t].isUser });
  }
}

function payPrizes(w: World, c: Competition) {
  c.placements.forEach((t, i) => {
    const o = w.orgs[t]; if (!o) return;
    const prize = c.prizes[i] ?? 0;
    if (prize) { if (o.isUser) takePrize(w, prize); else o.money += prize; }
    const pts = c.points[i] ?? 0;
    if (pts) { o.circuitPoints += pts; if (!o.partner) o.pointsCore = o.roster.slice(0, 5); }
    if (i === 0 && c.kind !== 'qualifier') {
      o.trophies.push({ name: c.name, season: c.season, tier: c.tier, place: 1, week: w.week });
      o.rep = clamp(o.rep + (c.stage * 12 + 2), 0, 100);
      if (o.isUser) { w.trophies.push({ name: c.name, season: c.season, week: w.week, place: 1 }); moment(w, 'trophy', c.name, `${o.name} lifts it.`, { prize }); timeline(w, `Won ${c.name}.`, 'trophy'); }
    }
    o.history.push({ season: c.season, tier: c.kind === 'ladder' ? c.tier : c.name, place: i + 1 });
  });
}

function finishElim(w: World, c: Competition) {
  c.done = true;
  c.placements = elimPlacements(c);
  if (c.kind === 'qualifier' || c.kind === 'lcq') {
    c.qualifiedOut = c.placements.slice(0, c.kind === 'lcq' ? 2 : 4);
    for (const t of c.qualifiedOut) feed(w, 'qualifierWon', { org: w.orgs[t].name, event: c.name }, { important: !!w.orgs[t].isUser });
    return;
  }
  payPrizes(w, c);
  const champ = w.orgs[c.placements[0]];
  if (champ) feed(w, 'champion', { org: champ.name, event: c.name }, { important: !!champ.isUser || c.stage >= 0.5 });
  if (c.kind === 'ladder' && c.parent) {
    // promotion: the playoff winner moves up, the bottom of the division above moves down
    const d = c.group ?? 0;
    const parent = w.comps[c.parent];
    if (parent) { parent.done = true; }
    // both finalists go up (from TOP_TWO_FROM); below it only the playoff winner
    const ups = pickEligiblePromotion(w, c, d + 1, d >= TOP_TWO_FROM ? 2 : 1);
    // a team that topped the regular season goes up too, even if the playoff went against it
    const top = parent?.placements[0];
    if (top && !ups.includes(top) && (d + 1 < 4 || eligibleTop(w, top))) ups.push(top);
    for (const [k, winner] of ups.entries()) promote(w, c, d, winner, k);
    // the bottom team of Open drops to the amateur pool, an amateur team takes its place
    if (d === 0) refreshOpen(w);
  }
}

function promote(w: World, c: Competition, d: number, winner: string, k: number) {
    const o = w.orgs[winner];
    const prize = c.prizes[c.placements.indexOf(winner)] ?? 0;
    if (d + 1 < LADDER.length) {
      const upTier = LADDER[d + 1];
      const above = Object.values(w.comps).filter((x) => x.kind === 'ladder' && x.tier === upTier && !x.parent).sort((a, b) => b.startWeek - a.startWeek)[0];
      const bottom = above?.table ? sortTable(Object.values(above.table)).slice(-1)[0]?.org : ladderTeams(w, upTier).slice(-1)[0];
      o.tier = upTier;
      if (bottom && w.orgs[bottom] && w.orgs[bottom].tier === upTier) { w.orgs[bottom].tier = LADDER[d]; feed(w, 'relegated', { org: w.orgs[bottom].name, tier: tierLabel(LADDER[d]) }, { important: !!w.orgs[bottom].isUser }); if (w.orgs[bottom].isUser) moment(w, 'relegation', 'Relegated', `Down to ${tierLabel(LADDER[d])}.`); }
      for (const id of o.roster) { const p = w.players[id]; if (p) p.peakDiv = Math.max(p.peakDiv, d + 1); }
      feed(w, 'promoted', { org: o.name, tier: tierLabel(upTier) }, { important: !!o.isUser });
      if (o.isUser) {
        // a promotion brings two new plays
        for (let k = 0; k < 2; k++) gainPlay(w, o, 'The step up', new Rng(`promo-play:${w.seed}:${w.week}:${k}`));
        const fans = Math.round(40 * (d + 2) * (d + 2));
        o.fans += fans;
        const un = UNLOCKS.find((u) => u.tier === upTier);
        peakTier(w);
        moment(w, 'promotion', tierLabel(upTier), `${o.name} goes up.`, { prize, fans, rivals: rivalsIn(w, upTier), unlock: un?.name });
        timeline(w, `Promoted to ${tierLabel(upTier)}.`, 'promotion');
      }
    } else {
      // Invite: waits for the end of the Challengers split, which runs in step with the ladder
      w.flags[`promo:${o.id}`] = w.week + 1 + (k === 0 ? 0.5 : 0);
      feed(w, 'inviteWon', { org: o.name }, { important: !!o.isUser });
      if (o.isUser) {
        const fans = Math.round(40 * 8 * 8);
        o.fans += fans;
        moment(w, 'promotion', 'Challengers next', `${o.name} goes up at the end of this Challengers split.`, { prize, fans, rivals: rivalsIn(w, 'challengers'), unlock: UNLOCKS.find((u) => u.tier === 'challengers')?.name });
        timeline(w, 'Out of Invite: Challengers next split.', 'promotion');
      }
    }
}

function pickEligiblePromotion(w: World, c: Competition, toDiv: number, n = 1): string[] {
  const out: string[] = [];
  for (const t of c.placements.slice(0, n + 1)) {
    if (out.length >= n) break;
    if (toDiv >= 4 && !eligibleTop(w, t)) { if (w.orgs[t].isUser) feed(w, 'notEligible', { org: w.orgs[t].name }, { important: true }); continue; }
    out.push(t);
  }
  return out;
}

/** Contender and Invite only accept players who peaked Immortal 3 or played at the top of Elite. */
export function eligibleTop(w: World, orgId: string): boolean {
  const o = w.orgs[orgId];
  return o.roster.slice(0, 5).every((id) => { const p = w.players[id]; return p && (p.peakRr >= IMMORTAL3_RR || p.peakDiv >= 3); });
}

function refreshOpen(w: World) {
  const open = ladderTeams(w, 'open');
  if (open.length <= PACING.ladderGroupSize) {
    // pull an amateur team (the user's or the rival's first, if waiting)
    const am = Object.values(w.orgs).filter((o) => o.tier === 'amateur' && o.roster.length >= 5).sort((a, b) => (b.isUser ? 2 : b.isRival ? 1 : 0) - (a.isUser ? 2 : a.isRival ? 1 : 0));
    if (am[0] && open.length < PACING.ladderGroupSize + 1) { am[0].tier = 'open'; }
  }
  const nowOpen = ladderTeams(w, 'open');
  if (nowOpen.length > PACING.ladderGroupSize) {
    const last = Object.values(w.comps).filter((x) => x.kind === 'ladder' && x.tier === 'open' && !x.parent).sort((a, b) => b.startWeek - a.startWeek)[0];
    const bottom = last?.table ? sortTable(Object.values(last.table)).map((r) => r.org).filter((id) => w.orgs[id]?.tier === 'open' && !w.orgs[id].isUser && !w.orgs[id].isRival).slice(-1)[0] : undefined;
    if (bottom) w.orgs[bottom].tier = 'amateur';
  }
}

function progressComps(w: World, rng: Rng) {
  for (const c of Object.values(w.comps)) {
    if (c.done) continue;
    if (c.format === 'league') {
      const ms = c.matchIds.map((id) => w.matches[id]);
      if (ms.every((m) => m.played) && (!c.playoffIds || c.playoffIds.every((id) => w.comps[id]?.done))) finishLeague(w, c, rng);
    } else {
      const last = c.rounds![c.rounds!.length - 1] ?? [];
      if (last.every((id) => w.matches[id].played)) {
        if (elimFinished(c)) finishElim(w, c);
        else scheduleElimRound(w, c, rng);
      }
    }
  }
}

// ------------------------------------------------------------------------------- match sides

/** Shared language, friendships, egos and time together. */
export function teamChemistry(w: World, org: Org, starters: Player[]): number {
  const langs = new Map<string, number>();
  for (const p of starters) langs.set(p.lang, (langs.get(p.lang) ?? 0) + 1);
  const shared = Math.max(...langs.values(), 0);
  let chem = (shared - 2.5) * 1.6;
  const egos = starters.filter((p) => p.traits.includes('ego')).length;
  if (egos >= 2) chem -= 4 * (egos - 1);
  chem += starChemistry(starters);
  for (const p of starters) for (const q of starters) if (p !== q && p.friends.includes(q.id)) chem += 0.35;
  chem += Math.min(3, starters.reduce((s, p) => s + Math.min(1, (w.week - p.joinedWeek) / 40), 0) * 0.6);
  if (org.isUser) chem += w.flags.chemBonus ?? 0;
  return clamp(chem, -10, 10);
}

export function orgSide(w: World, org: Org, oppId: string | null, matchId?: string): MatchSide {
  let all = org.roster.map((id) => w.players[id]).filter((p) => p && !p.retired);
  // round 6: a circuit event takes nobody under 18 (ensureFive has found stand-ins if that leaves fewer than five)
  if (matchId && ageLimited(w.comps[w.matches[matchId]?.compId ?? ''])) { const ok = all.filter((p) => !tooYoung(p, w.week)); if (ok.length >= 5) all = ok; }
  // illness and burnout: tired players can miss a match; the bench covers
  const ar = new Rng(`abs:${matchId ?? w.week}:${org.id}`);
  const out = all.slice(0, 5).filter((p) => !p.isUser && (injured(p, w.week) || ar.chance(absenceChance(p))));
  // your lineup for this match: starters you chose to rest sit out
  const lu = org.isUser && matchId && w.lineupFor?.matchId === matchId ? w.lineupFor : null;
  if (lu) for (const id of lu.rest) { const p = all.find((x) => x.id === id); if (p && !out.includes(p) && !p.isUser) out.push(p); }
  let ps = all.filter((p) => !out.includes(p));
  if (ps.length < 5) ps = all; // nobody to cover: they play through it
  else if (org.isUser && matchId && out.length) for (const p of out) feed(w, 'absent', { player: p.handle }, { important: true });
  // rotate tired starters when a fresh bench player is close enough
  const rotate = org.isUser ? w.orders.rotateTired !== false && !lu : true;
  const st0 = ps.slice(0, 5), bn0 = ps.slice(5);
  if (rotate) for (let i = 0; i < st0.length; i++) {
    if (st0[i].isUser) continue;
    const b = bn0.findIndex((x) => st0[i].fatigue > 60 && x.fatigue < st0[i].fatigue - 25 && overall(x.stats) >= overall(st0[i].stats) - 6);
    if (b >= 0) { const t = st0[i]; st0[i] = bn0[b]; bn0[b] = t; }
  }
  const starters = st0;
  const bench = bn0;
  const chem = teamChemistry(w, org, starters);
  const analyst = org.isUser ? (w.staff.find((s) => s.role === 'analyst')?.skill ?? 0) / 100 : clamp((org.rep - 30) / 80, 0, 0.8);
  const coach = org.isUser ? (w.staff.find((s) => s.role === 'coach')?.skill ?? 0) / 100 : clamp((org.rep - 30) / 90, 0, 0.7);
  // the playbook: style, real habits (what the sim plays from) and what prep says about the opponent
  const book = playOf(w, org);
  const { style } = sideStyle(w, org, starters);
  const read = readOf(w, org, oppId);
  const prep = read ? read.conf : 0;
  const tendency: MatchSide['tendency'] = {};
  for (const m of MAP_IDS) tendency[m] = { siteA: book.prof.siteA[m] ?? 0.5, stackA: 0.5 };
  const botOrders = { ...DEFAULT_ORDERS, pace: clamp(Math.round(book.prof.pace * 1.4) / 2, -1, 1), ecoDiscipline: book.prof.save };
  const skinBonus = org.isUser ? Math.min(0.05, w.skins.filter((s) => s.equipped).reduce((s, k) => s + k.bonus, 0) + skinSetBonus(w)) : 0;
  // map strength is derived from the playbook and experience (round 4); the sim uses its own pieces of it
  const mapSkill: Record<string, number> = {}, mapExp: Record<string, number> = {};
  for (const mp of MAP_IDS) { const s = mapStrength(w, org, mp); mapSkill[mp] = s.total; mapExp[mp] = s.exp; }
  return {
    orgId: org.id, name: org.name, tag: org.tag, players: starters, bench, iglId: org.igl, mapSkill, tendency, prep, orders: org.isUser ? w.orders : botOrders, skinBonus, chemistry: chem, analyst, coach,
    forcedAgents: org.isUser ? (w as World & { agentPicks?: Record<string, string> }).agentPicks ?? {} : undefined,
    style, lurker: book.prof.lurker, adapt: !org.isUser && book.adapt, read, fav: book.prof.fav,
    book: newcomerBook(w, org, starters), mapExp, ...(lu && Object.keys(lu.subs).length ? { mapSubs: lu.subs } : {}), ...(org.isUser && matchId && w.prep?.key === matchId && w.prep.answer ? { answer: w.prep.answer } : {}),
  };
}

/** A stand-in or a fresh signing knows none of the team's plays: each one in the five takes 12% off every
 *  play's familiarity for the match. */
function newcomerBook(w: World, org: Org, starters: Player[]): Book {
  const b = bookOf(w, org);
  const n = starters.filter((p) => p.joinedWeek !== undefined && w.week - p.joinedWeek < 2).length;
  if (!n) return b;
  const k = Math.max(0.4, 1 - 0.12 * n);
  return { ...b, fam: Object.fromEntries(Object.entries(b.fam).map(([id, f]) => [id, f * k])) };
}

export function skinSetBonus(w: World): number {
  const eq = w.skins.filter((s) => s.equipped);
  const sets = new Map<string, number>();
  for (const s of eq) sets.set(s.set, (sets.get(s.set) ?? 0) + 1);
  let b = 0;
  for (const n of sets.values()) if (n >= 3) b += 0.01;
  return b;
}

/** Team features for the fast model: the same effective-stat adjustments the full sim applies. */
export function teamFeatures(w: World, orgId: string, map?: string, limited = false): number[] {
  const o = w.orgs[orgId];
  const st = o ? (limited ? fieldFive(w, o, true) : o.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean)) : [];
  if (!st.length) return [30, 30, 30, 30, 30, 30, 30, 0, 0, 0, 0];
  // the same agent-proficiency cost the full sim applies (off-role agents hurt utility, aim and sense)
  const comp = pickComp(st, w.patch, o!.isUser ? (w as World & { agentPicks?: Record<string, string> }).agentPicks ?? {} : {});
  const prof = new Map(st.map((p, i) => [p.id, profOn(p, comp[i])]));
  const adj = (p: Player, k: keyof Player['stats']) => {
    const pr = prof.get(p.id) ?? 0.5;
    let v = p.stats[k] + p.form * 0.6 + (p.morale - 50) / 10 * (k === 'aim' ? 0.6 : k === 'cons' ? 0.8 : 0.3);
    v -= (1 - pr) * (({ util: 26, aim: 6, sense: 6 } as Record<string, number>)[k] ?? 0);
    v -= p.fatigue * ({ aim: 0.12, cons: 0.15, sense: 0.08, comms: 0.06, util: 0.06, clutch: 0 } as Record<string, number>)[k];
    return v;
  };
  const keys = ['aim', 'sense', 'util', 'clutch', 'cons', 'comms'] as const;
  const f: number[] = keys.map((k) => st.reduce((s, p) => s + adj(p, k), 0) / st.length);
  // chemistry, as the full sim applies it (comms +0.8, sense +0.25 per point)
  const chem = teamChemistry(w, o!, st);
  f[1] += chem * 0.25; f[5] += chem * 0.8;
  const igl = st.find((p) => p.id === o!.igl);
  f.push(igl ? (igl.stats.comms + igl.stats.sense) / 2 : 30);
  const mv = st.map((p) => marketValue(p.stats)).sort((a, b) => b - a);
  f.push(mv.length >= 2 ? (mv[0] + mv[1]) / 2 - mv.reduce((a, b) => a + b, 0) / mv.length : 0);
  // reaction, in stat-point units (2 ms faster is about one point); tiredness slows it as in the full sim
  f.push(st.reduce((s, p) => s + (250 - reactOf(p, w.week) - fatigueLoad(p) * 0.35) / 2, 0) / st.length);
  // the playbook on this map (or the pool's average) and experience there, in points (round 4)
  const maps = map ? [map] : poolOf(w);
  const ms = maps.map((m) => mapStrength(w, o!, m));
  f.push(ms.reduce((a, x) => a + x.depth, 0) / ms.length * 100, ms.reduce((a, x) => a + x.exp, 0) / ms.length * 100);
  return f;
}

/** Fitted per-band round-win weights (scripts/fit-quick.ts), interpolated by level. */
/** Spread of a map's round chance around the model's estimate. 0.5 reproduces the full sim's map wins from its
 *  round wins (BALANCE.md, round 3: rounds 58% -> maps 69%, 60.5% -> 75%, 70% -> 91%). */
export const MAP_NOISE = 0.5;
/** Expected map win for a round logit z, over the map noise (7-point quadrature). */
export function mapWinOf(z: number): number {
  const X = [-2.652, -1.674, -0.816, 0, 0.816, 1.674, 2.652], W = [0.000548, 0.0308, 0.2401, 0.4571, 0.2401, 0.0308, 0.000548];
  let a = 0; for (let i = 0; i < X.length; i++) a += W[i] * mapWinP(1 / (1 + Math.exp(-(z + MAP_NOISE * X[i]))));
  return a / W.reduce((x, y) => x + y, 0);
}
function mapWinP(p: number): number {
  const memo = new Map<number, number>();
  const f = (x: number, y: number): number => {
    if (x === 13) return 1; if (y === 13) return 0;
    if (x === 12 && y === 12) return (p * p) / (p * p + (1 - p) * (1 - p));
    const k = x * 32 + y; const c = memo.get(k); if (c !== undefined) return c;
    const v = p * f(x + 1, y) + (1 - p) * f(x, y + 1); memo.set(k, v); return v;
  };
  return f(0, 0);
}

export function quickWeights(level: number): number[] {
  const bands = (QUICKFIT as { bands: { level: number; w: Record<string, number> }[] }).bands;
  const keys = ['aim', 'sense', 'util', 'clutch', 'cons', 'comms', 'igl', 'star', 'react', 'book', 'exp'];
  const calib = (QUICKFIT as { calib?: number }).calib ?? 1;
  const vec = (b: { w: Record<string, number> }) => keys.map((k) => (b.w[k] ?? 0) * calib);
  if (level <= bands[0].level) return vec(bands[0]);
  for (let i = 1; i < bands.length; i++) if (level <= bands[i].level) {
    const t = (level - bands[i - 1].level) / (bands[i].level - bands[i - 1].level);
    const a = vec(bands[i - 1]), b = vec(bands[i]);
    return a.map((x, j) => x + (b[j] - x) * t);
  }
  return vec(bands[bands.length - 1]);
}

/** Strength for seeding: features weighted at the team's own level, in rough stat points. */
export function teamPowerQuick(w: World, orgId: string, map?: string): number {
  const f = teamFeatures(w, orgId, map);
  const lvl = (f[0] + f[1] + f[2]) / 3;
  const wt = quickWeights(lvl);
  const norm = wt.reduce((s, x) => s + Math.max(0, x), 0) || 1;
  return f.reduce((s, x, i) => s + x * Math.max(0, wt[i]), 0) / norm;
}

/** Style and preparation in the fast model: the matchup edge of the two playbooks as they would be
 *  executed (fit x familiarity), and how much each side knows about the other. Weights from fit-quick. */
export function styleTerm(w: World, aId: string, bId: string): number {
  const A = w.orgs[aId], B = w.orgs[bId];
  if (!A || !B) return 0;
  const sa = A.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean), sb = B.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean);
  const pa = playOf(w, A), pb = playOf(w, B);
  const qa = styleQ(teamFit(sa, A.igl), pa.fam), qb = styleQ(teamFit(sb, B.igl), pb.fam);
  const lvl = (sa.concat(sb).reduce((s, p) => s + p.stats.aim + p.stats.sense + p.stats.util, 0)) / Math.max(1, 3 * (sa.length + sb.length));
  const [ws, wp] = quickStyleWeights(lvl);
  return ws * matchupEdge(pa.blend, qa, pb.blend, qb) + wp * (prepLevel(w, A, bId) - prepLevel(w, B, aId));
}
/** Fitted style-matchup and preparation weights for a skill level. */
export function quickStyleWeights(level: number): [number, number] {
  const bands = (QUICKFIT as { bands: { level: number; w: Record<string, number> }[] }).bands;
  const v = (b: { w: Record<string, number> }): [number, number] => [b.w.style ?? 0, b.w.prep ?? 0];
  if (level <= bands[0].level) return v(bands[0]);
  for (let i = 1; i < bands.length; i++) if (level <= bands[i].level) {
    const t = (level - bands[i - 1].level) / (bands[i].level - bands[i - 1].level);
    const a = v(bands[i - 1]), b = v(bands[i]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  return v(bands[bands.length - 1]);
}

/** Fast match model for bot-vs-bot games: per-round logistic on fitted feature weights. */
export function quickMatch(w: World, m: MatchRec, rng: Rng): { winner: 0 | 1; maps: [number, number][]; names: string[] } {
  const need = Math.ceil(m.bo / 2);
  const won: [number, number] = [0, 0];
  const limited = ageLimited(w.comps[m.compId]);
  const maps: [number, number][] = [];
  const names: string[] = [];
  const pool = m.map ? [m.map] : rng.shuffle([...poolOf(w)]);
  let k = 0;
  while (won[0] < need && won[1] < need) {
    const map = pool[k++ % pool.length];
    const fa = teamFeatures(w, m.a!, map, limited), fb = teamFeatures(w, m.b!, map, limited);
    const lvl = (fa[0] + fb[0] + fa[1] + fb[1]) / 4;
    const wt = quickWeights(lvl);
    let z = 0;
    for (let i = 0; i < wt.length; i++) z += wt[i] * gapFeature(fa[i] - fb[i]);
    z += styleTerm(w, m.a!, m.b!);
    z += rng.gauss(0, MAP_NOISE); // today's form, sides, economy: what makes a map less certain than its rounds
    const p = 1 / (1 + Math.exp(-z));
    const sc: [number, number] = [0, 0];
    let n = 0;
    while (true) {
      n++;
      if (rng.chance(p)) sc[0]++; else sc[1]++;
      if (n <= 24 && (sc[0] === 13 || sc[1] === 13)) break;
      if (n > 24 && Math.abs(sc[0] - sc[1]) >= 2 && n % 2 === 0) break;
      if (n > 60) break;
    }
    maps.push(sc); names.push(map);
    won[sc[0] > sc[1] ? 0 : 1]++;
  }
  return { winner: won[0] > won[1] ? 0 : 1, maps, names };
}

// ------------------------------------------------------------------------------- playing matches

export function involvesUser(w: World, m: MatchRec): boolean { return !!w.userOrgId && (m.a === w.userOrgId || m.b === w.userOrgId); }

export interface PlayOpts { full?: boolean; hook?: LiveHook; log?: boolean; result?: MatchResult }

/** Simulate a user match with the user's team as team 0 (what the live viewer and result screen show). */
export function simulateUserMatch(w: World, m: MatchRec, hook?: LiveHook): MatchResult {
  const { sa, sb, ctx } = userMatchArgs(w, m);
  return playMatch(sa, sb, ctx, hook);
}
/** Everything a user match needs, so it can be simulated elsewhere (the UI runs it in a worker). */
export function userMatchArgs(w: World, m: MatchRec): { sa: MatchSide; sb: MatchSide; ctx: MatchCtx } {
  const c = w.comps[m.compId];
  const meId = w.userOrgId!;
  const oppId = m.a === meId ? m.b! : m.a!;
  const A = w.orgs[meId], B = w.orgs[oppId];
  ensureFive(w, A, ageLimited(c)); ensureFive(w, B, ageLimited(c));
  const sa = orgSide(w, A, B.id, m.id), sb = orgSide(w, B, A.id, m.id);
  const stage = clamp((c?.stage ?? 0) + (m.label === 'Grand final' ? 0.15 : m.key ? 0.05 : 0), 0, 1);
  const fm = formerIn(w, oppId);
  if (fm.length) sb.formBonus = Object.fromEntries(fm.map((id) => [id, FORMER_FORM]));
  // your own plan carries on in the team stage while you are in the five (focus is a solo-queue thing: team matches use fatigue)
  const meP = w.players[w.userPlayerId];
  // round 5b: a play style chosen for team matches fills it, with the job your role in the team's play allows
  const teamPlan = w.solo.teamStyle ? styleToPlan(w.solo.teamStyle, { role: meP?.role, teamRole: true, map: m.map }) : w.solo.plan;
  if (teamPlan && meP && !meP.retired && isOpen(w, 'teamPlan') && sa.players.some((p) => p.id === meP.id)) sa.plan = { playerId: meP.id, plan: teamPlan, focus: 100, warmup: 0, tiltStart: false };
  const vetoPlan = w.vetoPlan?.matchId === m.id ? w.vetoPlan.veto : undefined;
  return { sa, sb, ctx: { bo: m.bo, stage, lan: !!c?.lan, fixedMap: m.map, patch: w.patch, seed: `${w.seed}:${m.id}`, log: true, week: w.week, pool: poolOf(w), ...(vetoPlan ? { vetoPlan } : {}), ...onlineOf(w, m, !!c?.lan, [sa, sb]) } };
}

export function playMatchRec(w: World, m: MatchRec, opts: PlayOpts = {}): MatchResult | null {
  if (m.played || !m.a || !m.b) return null;
  const c = w.comps[m.compId];
  const rng = rngOf(w);
  const A = w.orgs[m.a], B = w.orgs[m.b];
  ensureFive(w, A, ageLimited(c)); ensureFive(w, B, ageLimited(c));
  const user = involvesUser(w, m);
  // the first time your team plays on stage is a moment of its own (and a real composure test in the sim)
  if (user && c?.lan && !w.flags.firstStage) {
    w.flags.firstStage = w.week;
    const me = m.a === w.userOrgId ? A : B;
    const fresh = me.roster.slice(0, 5).map((id) => w.players[id]).filter((p) => p && !(p.stageMaps ?? 0)).map((p) => p!.handle);
    moment(w, 'stage', 'First time on stage', `${me.name} walk out at ${c.name}.${fresh.length ? ` A first stage for ${fresh.join(', ')}.` : ''}`);
  }
  let detail: MatchResult | null = null;
  let winner: 0 | 1;
  let maps: [number, number][];
  let fullMaps: MatchResult['maps'] | null = null;
  let quickMapNames: string[] = [];
  if (user && w.flags.quickSim && !opts.result) {
    const q = quickMatch(w, m, rng);
    winner = q.winner; maps = q.maps; quickMapNames = q.names;
    for (const o of [A, B]) for (const p of fieldFive(w, o, ageLimited(c))) { p.fatigue = clamp(p.fatigue + PACING.fatiguePerMap * maps.length * traitNum(p.traits, 'fatigueGain'), 0, 100); p.matches++; const rating = clamp(1 + rng.gauss(0, 0.2) + ((o === A) === (winner === 0) ? 0.08 : -0.08), 0.3, 2); p.formHistory.push(+rating.toFixed(2)); if (p.formHistory.length > 12) p.formHistory.shift(); p.form = clamp(p.form * 0.8 + (rating - 1) * 8, -10, 10); }
  } else if (user) {
    // the user's team is always team 0 in the stored detail
    detail = opts.result ?? simulateUserMatch(w, m, opts.hook);
    const flip = m.b === w.userOrgId;
    winner = (flip ? 1 - detail.winner : detail.winner) as 0 | 1;
    maps = detail.maps.map((x) => (flip ? [x.score[1], x.score[0]] : [x.score[0], x.score[1]]) as [number, number]);
    applyPlayerLines(w, detail, [A, B]);
  } else if (opts.full) {
    const sa = orgSide(w, A, B.id, m.id), sb = orgSide(w, B, A.id, m.id);
    const stage = clamp((c?.stage ?? 0) + (m.label === 'Grand final' ? 0.15 : m.key ? 0.05 : 0), 0, 1);
    const d = playMatch(sa, sb, { bo: m.bo, stage, lan: !!c?.lan, fixedMap: m.map, patch: w.patch, seed: `${w.seed}:${m.id}`, log: false, week: w.week, pool: poolOf(w), ...onlineOf(w, m, !!c?.lan, [sa, sb]) });
    winner = d.winner;
    maps = d.maps.map((x) => x.score);
    fullMaps = d.maps;
    applyPlayerLines(w, d, [A, B]);
  } else {
    const q = quickMatch(w, m, rng);
    winner = q.winner; maps = q.maps; quickMapNames = q.names;
    // fatigue and form drift for bot players
    for (const o of [A, B]) for (const p of fieldFive(w, o, ageLimited(c))) {
      p.fatigue = clamp(p.fatigue + PACING.fatiguePerMap * maps.length * traitNum(p.traits, 'fatigueGain') * 0.8, 0, 100);
      p.matches++;
      const rating = clamp(1 + rng.gauss(0, 0.18) + ((o === A) === (winner === 0) ? 0.08 : -0.08), 0.3, 2);
      p.formHistory.push(+rating.toFixed(2)); if (p.formHistory.length > 12) p.formHistory.shift();
      p.form = clamp(p.form * 0.8 + (rating - 1) * 8, -10, 10);
    }
  }
  // what each team played goes into its records (full-sim maps exactly, fast-model maps sampled from the profile)
  if (detail) {
    const flip = m.b === w.userOrgId;
    recordMatch(w, m.id, flip ? m.b : m.a, flip ? m.a : m.b, detail.winner, detail.maps.map((mp) => ({ map: mp.map, score: mp.score, full: mp })), rng);
  } else if (fullMaps) recordMatch(w, m.id, m.a, m.b, winner, fullMaps.map((mp) => ({ map: mp.map, score: mp.score, full: mp })), rng);
  else recordMatch(w, m.id, m.a, m.b, winner, maps.map((sc, i) => ({ map: quickMapNames[i] ?? m.map ?? poolOf(w)[i % poolOf(w).length], score: sc })), rng);
  saveRng(w, rng);
  m.played = true;
  m.winner = winner === 0 ? m.a : m.b;
  if (user) addTrack(w, TRACK_POINTS.teamMatch + (m.winner === w.userOrgId ? TRACK_POINTS.teamWin : 0));
  // stage experience: every map on stage counts (composure on stage grows with it)
  if (c?.lan) for (const o of [A, B]) for (const id of o.roster.slice(0, 5)) { const p = w.players[id]; if (p) p.stageMaps = (p.stageMaps ?? 0) + maps.length; }
  onMatchPlayed(w, m);
  if (user && detail) onUserDetail(w, m.b === w.userOrgId ? detail : detail, m.a === w.userOrgId ? m.b! : m.a!);
  m.mapScores = maps;
  m.score = [maps.filter((s) => s[0] > s[1]).length, maps.filter((s) => s[1] > s[0]).length];
  const wo = w.orgs[m.winner!], lo = w.orgs[m.winner === m.a ? m.b : m.a];
  // playing ladder matches in a division counts as having played there (Contender eligibility)
  if (c?.kind === 'ladder') { const d = LADDER.indexOf(c.tier as TierKey); if (d >= 0) for (const o of [A, B]) for (const id of o.roster.slice(0, 5)) { const p = w.players[id]; if (p) p.peakDiv = Math.max(p.peakDiv, d); } }
  // tables and brackets
  if (c?.format === 'league' && c.table) {
    const ra = c.table[m.a], rb = c.table[m.b];
    if (ra && rb) {
      ra.p++; rb.p++;
      const [mw, ml] = m.score;
      ra.mw += mw; ra.ml += ml; rb.mw += ml; rb.ml += mw;
      for (const s of maps) { ra.rw += s[0]; ra.rl += s[1]; rb.rw += s[1]; rb.rl += s[0]; }
      if (winner === 0) { ra.w++; rb.l++; ra.pts += 3; } else { rb.w++; ra.l++; rb.pts += 3; }
    }
  } else if (c?.format === 'elim') {
    const loser = winner === 0 ? m.b : m.a;
    c.losses![loser] = (c.losses![loser] ?? 0) + 1;
    if (c.losses![loser] >= (c.lives ?? 1)) c.outOrder!.push(loser);
  }
  // reputation, fans, morale
  wo.rep = clamp(wo.rep + 0.15 + (c?.stage ?? 0) * 0.6, 0, 100);
  lo.rep = clamp(lo.rep - 0.08, 0, 100);
  const fanGain = Math.round((5 + wo.rep * 0.6) * (1 + (c?.stage ?? 0) * 3));
  wo.fans += fanGain;
  for (const id of wo.roster.slice(0, 5)) { const p = w.players[id]; if (p) p.morale = clamp(p.morale + 3 * traitNum(p.traits, 'moraleSwing'), 0, 100); }
  for (const id of lo.roster.slice(0, 5)) { const p = w.players[id]; if (p) p.morale = clamp(p.morale - 3 * traitNum(p.traits, 'moraleSwing'), 0, 100); }
  if (detail) {
    const did = nid(w, 'd');
    // keep event logs only for the newest user match plus key rounds of older ones
    for (const d of Object.values(w.details)) for (const mp of d.maps) mp.rounds.forEach((r, i) => { if (!mp.keyRounds.includes(i)) { delete r.events; } });
    w.details[did] = { ...detail, at: w.now, vs: (m.a === w.userOrgId ? B : A).id, compName: c?.name ?? '', matchId: m.id } as World['details'][string];
    m.detail = did;
    const keys = Object.keys(w.details);
    if (keys.length > 30) for (const k of keys.slice(0, keys.length - 30)) delete w.details[k];
    if (user) w.stats.gamesPlayed++;
  }
  if (user) {
    const won = m.winner === w.userOrgId;
    // wins pay, close losses to better teams teach, milestones
    const pay = payForResult(w, m, won);
    if (won) payWinBonuses(w);
    const lessons = won ? [] : lessonFromLoss(w, m, maps, m.a === w.userOrgId);
    if (detail && m.detail && w.details[m.detail]) Object.assign(w.details[m.detail], { pay, lessons });
    // finals and milestones go to the replay archive by themselves
    if (user && m.detail && w.details[m.detail]) {
      const firstEver = Object.values(w.matches).filter((x) => x.played && involvesUser(w, x)).length === 1;
      const why = m.label === 'Grand final' ? 'Final' : firstEver ? 'First match' : (m.key && m.winner === w.userOrgId && /Semi/.test(m.label)) ? 'Semi-final won' : '';
      if (why) autoArchive(w, m.detail, why);
    }
    // the sixth player: a specialist who wins the map they came in for gains a lot; one who loses it, a little less
    const lu = w.lineupFor?.matchId === m.id ? w.lineupFor : null;
    if (lu && detail) for (const mp of detail.maps) {
      const sb = lu.subs[mp.map]; const sp = sb ? w.players[sb.inId] : null;
      if (!sp) continue;
      const wonMap = mp.winner === 0;
      sp.morale = clamp(sp.morale + (wonMap ? 14 : 3), 0, 100); sp.benchWeeks = 0;
    }
    if (lu) w.lineupFor = undefined;
    if (w.vetoPlan?.matchId === m.id) w.vetoPlan = undefined;
    peakTier(w);
    if (won && rng.chance(0.18 + (c?.stage ?? 0) * 0.3)) dropSkin(w, 'win');
    const opp = won ? lo : wo;
    feed(w, won ? 'userWin' : 'userLoss', { opp: opp.name, score: `${m.score[won ? (m.a === w.userOrgId ? 0 : 1) : (m.a === w.userOrgId ? 0 : 1)]}-${m.score[m.a === w.userOrgId ? 1 : 0]}`, comp: c?.name ?? '', maps: maps.map((s) => (m.a === w.userOrgId ? `${s[0]}-${s[1]}` : `${s[1]}-${s[0]}`)).join(', ') }, { important: true, tag: m.id });
  } else if (wo.isRival || lo.isRival) {
    feed(w, wo.isRival ? 'rivalWin' : 'rivalLoss', { rival: (wo.isRival ? wo : lo).name, opp: (wo.isRival ? lo : wo).name, comp: c?.name ?? '' }, {});
  }
  progressComps(w, rngOf(w));
  if (user) checkMilestones(w);
  return detail;
}

/** Online matches: technical pauses now and then, and in the lowest divisions a cheap setup can give one player a
 *  bad connection for the match (14 ms slower). Stage matches have neither. */
function onlineOf(w: World, m: MatchRec, lan: boolean, sides: MatchSide[]): { online?: MatchCtx['online'] } {
  if (lan) return {};
  const r = new Rng(`online:${w.seed}:${m.id}`);
  const lag: string[] = [];
  for (const s of sides) { const o = w.orgs[s.orgId]; const k = o ? ONLINE.lagByTier[o.tier] ?? 0 : 0; if (k && r.chance(k)) lag.push(r.pick(s.players).id); }
  return { online: { pause: ONLINE.pause, lag } };
}

/** Dev and test hook (screenshots, Playwright): a stage invitational starting now with your team and seven strong teams,
 *  double elimination, bo3. Not reachable from the game's own screens. */
export function devStageEvent(w: World): string | null {
  if (!w.userOrgId) return null;
  const others = Object.values(w.orgs).filter((o) => !o.isUser && o.roster.length >= 5 && (o.tier === 'circuit' || o.tier === 'challengers')).sort((a, b) => b.rep - a.rep).slice(0, 7).map((o) => o.id);
  const c = compBase(w, 'invitational', 'Harbour Invitational', 'third', [w.userOrgId, ...others], 3);
  c.lives = 2; c.stopAt = 1; c.finalBo = 3; c.lan = true; c.weekStep = 0.5; c.stage = STAGE_OF.invitational;
  c.prizes = [20000, 10000, 5000, 3000];
  w.comps[c.id] = c;
  startElim(w, c, rngOf(w));
  return c.id;
}

/** A team short of five plays with a stand-in from the free-agent pool. */
export function ensureFive(w: World, o: Org, limited = false) {
  o.roster = o.roster.filter((id) => w.players[id] && !w.players[id].retired);
  let guard = 0;
  const able = () => (limited ? o.roster.filter((id) => !tooYoung(w.players[id], w.week)).length : o.roster.length);
  while (able() < 5 && guard++ < 5) {
    const lvl = TIER_LEVEL[(o.tier === 'amateur' ? 'open' : o.tier) as TierKey] ?? 40;
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && !(limited && tooYoung(p, w.week))).sort((a, b) => Math.abs(overall(a.stats) - lvl + 3) - Math.abs(overall(b.stats) - lvl + 3))[0];
    if (!fa) break;
    const wage = o.isUser ? Math.round(wageAsk(fa, w.week) * 0.5) : wageAsk(fa, w.week);
    fa.contract = { orgId: o.id, wage, untilWeek: w.week + 20, buyout: wage * 6 };
    fa.joinedWeek = w.week;
    o.roster.push(fa.id);
    if (o.isUser) feed(w, 'signed', { player: fa.handle, wage }, { important: true });
  }
  if (!o.igl || !o.roster.slice(0, 5).includes(o.igl)) o.igl = pickIgl(w, o);
}

function applyPlayerLines(w: World, d: MatchResult, orgs: Org[]) {
  const maps = d.maps.length;
  for (const l of d.lines) {
    const p = w.players[l.id]; if (!p) continue;
    p.matches++; p.kills += l.k; p.deaths += l.d;
    p.formHistory.push(+l.rating.toFixed(2)); if (p.formHistory.length > 12) p.formHistory.shift();
    p.form = clamp(p.form * 0.75 + (l.rating - 1) * 9, -10, 10);
    p.fatigue = clamp(p.fatigue + PACING.fatiguePerMap * maps * traitNum(p.traits, 'fatigueGain'), 0, 100);
    p.fame += l.rating > 1.25 ? 1 : 0;
    if (l.tiltPeak > 50) p.morale = clamp(p.morale - 2, 0, 100);
  }
  void orgs;
}

// ------------------------------------------------------------------------------- weekly upkeep

/** Keep the save small and the loop fast: forget old bot results and finished competitions. */
/** Save budget (PACING.md): your last DETAIL_FULL (3) stored matches keep every round log they have; the next
 *  DETAIL_KEY keep one key round per map (so it still replays); older ones keep rounds, scores and lines only.
 *  Pinned rounds are copied out first (history.ts), so pruning never takes a pin. */
export const DETAIL_FULL = 3, DETAIL_KEY = 10;
export function pruneDetails(w: World) {
  const ds = Object.entries(w.details).sort((a, b) => b[1].at - a[1].at);
  ds.slice(DETAIL_FULL).forEach(([, d], i) => {
    for (const mp of d.maps) {
      const keep = i < DETAIL_KEY ? mp.keyRounds[0] : -1;
      mp.rounds.forEach((r, ri) => {
        if (ri === keep) return;
        // a round that no longer replays keeps what the result screen draws: who won it, the score, the buys
        mp.rounds[ri] = { n: r.n, winner: r.winner, atkTeam: r.atkTeam, reason: r.reason, opening: r.opening, kills: [], planted: r.planted, buy: r.buy, clutch: null, timeout: r.timeout, score: r.score, calls: [] };
      });
    }
  });
}
export function pruneWorld(w: World) {
  pruneDetails(w);
  const userMs = Object.values(w.matches).filter((m) => m.played && involvesUser(w, m)).sort((a, b) => b.at - a.at);
  const keepUser = new Set(userMs.slice(0, 80).map((m) => m.id));
  for (const m of Object.values(w.matches)) {
    if (!m.played) continue;
    const c = w.comps[m.compId];
    if (keepUser.has(m.id)) continue;
    if (involvesUser(w, m) || (c && !c.done) || m.week >= w.week - 4) continue;
    delete w.matches[m.id];
  }
  for (const c of Object.values(w.comps)) {
    if (!c.done || c.startWeek >= w.week - 30) continue;
    if (c.teams.includes(w.userOrgId ?? '') && c.startWeek >= w.week - 120) continue;
    c.matchIds = c.matchIds.filter((id) => w.matches[id]);
    if (!c.matchIds.length) delete w.comps[c.id];
  }
  // retired players nobody references any more
  if (w.week % 8 === 0) {
    const ref = new Set<string>([w.userPlayerId, ...w.solo.contacts, ...w.prospects.map((p) => p.playerId)]);
    for (const o of Object.values(w.orgs)) for (const id of o.roster) ref.add(id);
    for (const d of Object.values(w.details)) for (const l of d.lines) ref.add(l.id);
    for (const p of Object.values(w.players)) if (p.retired && !ref.has(p.id)) delete w.players[p.id];
    // the free-agent pool cannot grow without bound: old, weak free agents leave the game
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && !ref.has(p.id));
    if (fa.length > 260) for (const p of fa.sort((a, b) => overall(a.stats) - overall(b.stats)).slice(0, fa.length - 260)) delete w.players[p.id];
  }
}

function weekly(w: World, rng: Rng) {
  pruneWorld(w);
  weeklyHistory(w);
  calendarWeek(w, rng);
  const userOrg = w.userOrgId ? w.orgs[w.userOrgId] : null;
  for (const p of Object.values(w.players)) {
    if (p.retired) continue;
    const org = p.contract ? w.orgs[p.contract.orgId] : null;
    const isUserTeam = !!org?.isUser;
    const facility = isUserTeam ? (w.facilities.gaming + w.facilities.bootcamp * 0.5) / 4 : org ? clamp(org.rep / 120, 0, 0.6) : 0;
    const coach = isUserTeam ? (w.staff.find((s) => s.role === 'coach')?.skill ?? 0) / 100 : 0;
    const mentor = !!org && org.roster.slice(0, 5).some((id) => id !== p.id && w.players[id]?.traits.includes('mentor')) && ageOf(p, w.week) < 22;
    const focus = p.isUser ? w.trainingFocus : isUserTeam ? w.trainingFocus : null;
    // load: burnout and wrist strain from this week's fatigue (a psychologist slows burnout on your team)
    const psych = isUserTeam ? (w.staff.find((s) => s.role === 'psych')?.skill ?? 0) / 100 : org ? clamp(org.rep / 150, 0, 0.5) : 0;
    for (const ev of weeklyLoad(p, w, rng, { psych })) if (isUserTeam) {
      const key = { ask: 'loadAsk', burnout: 'loadBurnout', wristWarn: 'loadWristWarn', wrist: 'loadWrist', back: 'loadBack' }[ev.kind];
      feed(w, key, { player: p.handle, n: ev.weeks ?? 0 }, { important: ev.kind !== 'back' });
    }
    const before = growthStopped(p) ? { ...p.stats } : null;
    developWeek(p, rng, { week: w.week, focus, facility, mentor, playedMaps: org ? 2 : 0, coach });
    if (before) for (const k of Object.keys(before) as (keyof typeof before)[]) p.stats[k] = Math.min(p.stats[k], before[k]);   // burnt out: no growth
    weeklyRecovery(p);
    // bench players lose morale
    if (org && org.roster.indexOf(p.id) >= 5) { p.benchWeeks++; p.morale = clamp(p.morale - 1.2, 0, 100); } else p.benchWeeks = 0;
  }
  // bot orgs: money, rosters, poaching
  transferWeek(w, rng);
  ensureRosters(w, rng);
  scoutingWeek(w, rng);
  trialsWeek(w, rng);
  econWeek(w, rng);
  bizWeek(w);
  onWeekDrama(w, rng);
  weeklyPlaybook(w, rng);
  retirementCheck(w);
  maybeTryoutOffer(w, rng);
  if (userOrg) { w.fanHistory.push(userOrg.fans); w.moneyHistory.push(userOrg.money); if (w.fanHistory.length > 60) w.fanHistory.shift(); if (w.moneyHistory.length > 60) w.moneyHistory.shift(); }
  // the rival keeps pace: it recruits toward the user's level when it falls behind
  rivalWeek(w, rng);
}

function rivalWeek(w: World, rng: Rng) {
  const rival = w.orgs[w.rivalOrgId];
  if (!rival) return;
  const userTierIdx = w.userOrgId ? tierIndex(w.orgs[w.userOrgId].tier) : 0;
  const rivalIdx = tierIndex(rival.tier);
  const targetLvl = TIER_LEVEL[(LADDER.concat(['challengers', 'circuit'] as TierKey[]))[Math.min(7, Math.max(0, Math.max(userTierIdx, rivalIdx) + (rivalIdx < userTierIdx ? 1 : 0)))]] ?? 40;
  const st = rival.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean);
  const avg = st.reduce((s, p) => s + overall(p.stats), 0) / Math.max(1, st.length);
  if (avg < targetLvl - 3 && w.week % 3 === 0) {
    // replace the weakest starter with a free agent near the target level
    const weakest = [...st].sort((a, b) => overall(a.stats) - overall(b.stats))[0];
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && Math.abs(overall(p.stats) - targetLvl) < 6).sort((a, b) => overall(b.stats) - overall(a.stats))[0];
    if (weakest && fa) {
      weakest.contract = null;
      rival.roster = rival.roster.map((id) => (id === weakest.id ? fa.id : id));
      fa.contract = { orgId: rival.id, wage: wageAsk(fa, w.week), untilWeek: w.week + 80, buyout: wageAsk(fa, w.week) * 12 };
      fa.joinedWeek = w.week;
      feed(w, 'rivalSigns', { rival: rival.name, player: fa.handle, out: weakest.handle }, {});
    }
  }
  void rng;
}

export function tierIndex(t: string): number {
  const order = ['amateur', ...LADDER, 'challengers', 'circuit'];
  return Math.max(0, order.indexOf(t) - 1);
}

// ------------------------------------------------------------------------------- advancing time

export interface AdvanceOpts { present?: boolean; maxSteps?: number; full?: boolean; autoKey?: boolean; holdKeyOnly?: boolean }   // holdKeyOnly: the tests' time hook

/** Next time something happens: the next week boundary or the next due match. */
export function nextUserMatch(w: World): MatchRec | null {
  if (!w.userOrgId) return null;
  return Object.values(w.matches).filter((m) => !m.played && (m.a === w.userOrgId || m.b === w.userOrgId) && m.a && m.b).sort((a, b) => a.at - b.at)[0] ?? null;
}

/** Process everything due up to `now`. Key user matches wait up to 12 h for the player to watch. */
export function advance(w: World, now: number, opts: AdvanceOpts = {}): { played: string[]; held: MatchRec[]; more: boolean } {
  const played: string[] = [];
  const held: MatchRec[] = [];
  let guard = 0;
  const max = opts.maxSteps ?? 100000;
  w.day ??= dayOf(w);
  while (guard++ < max) {
    const nextWeekAt = weekStart(w, w.week + 1);
    const nextDayAt = morningOf(w, w.day + 1);
    const due = Object.values(w.matches).filter((m) => !m.played && m.a && m.b && m.at <= now && m.at < nextWeekAt).sort((a, b) => a.at - b.at);
    let progressed = false;
    held.length = 0;
    for (const m of due) {
      const user = involvesUser(w, m);
      // round 5: your matches wait until you play them (Autopilot or Play it); nothing is missed
      if (user && !opts.autoKey && (!opts.holdKeyOnly || m.key)) { m.heldSince = m.heldSince ?? m.at; held.push(m); continue; }
      if (m.at >= nextDayAt && nextDayAt <= now) break;   // the morning comes first
      w.now = Math.max(w.now, m.at);
      playMatchRec(w, m, { full: opts.full });
      played.push(m.id);
      progressed = true;
      break;
    }
    if (progressed) continue;
    // a held user match only holds its own bracket; the rest of the world keeps moving
    if (nextDayAt <= now && nextDayAt < nextWeekAt) {
      w.day++; w.now = Math.max(w.now, nextDayAt);
      const rng = rngOf(w);
      dayTick(w, rng, { belong: belongRr, dailyCosts: econDay });
      saveRng(w, rng);
      continue;
    }
    if (nextWeekAt <= now) {
      w.week++;
      w.now = nextWeekAt;
      const rng = rngOf(w);
      if (weekInSeason(w.week) === 0) setupSeason(w, seasonOf(w.week));
      weekly(w, rng);
      saveRng(w, rng);
      progressComps(w, rngOf(w));
      // the week's first morning
      if (morningOf(w, w.day + 1) <= w.now) { w.day++; const r2 = rngOf(w); dayTick(w, r2, { belong: belongRr, dailyCosts: econDay }); saveRng(w, r2); }
      continue;
    }
    break;
  }
  w.now = Math.max(w.now, now);
  scoutingTick(w, now);
  return { played, held, more: guard > max };
}

export function userOrg(w: World): Org | null { return w.userOrgId ? w.orgs[w.userOrgId] : null; }
export function userPlayer(w: World): Player { return w.players[w.userPlayerId]; }
export { rankName, rankTier };
