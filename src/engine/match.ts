// Match simulation: veto, agent comps, economy, rounds (spatial sim), timeouts, tilt and momentum.
import { Rng, clamp } from './rng';
import { getMap, MAP_IDS } from './maps/maps';
import { mapTactics } from './tactics';
import { activeOn, pickPlay, playById, type Book } from './plays';
import { simulateRound, newMemory, STYLE_IDS, PREP, type SimPlayerIn, type TeamIn, type TeamMemory, type RoundResult, type StyleIn, type StyleId, type StyleBlend } from './round';
import { AGENT_BY_ID, agentsForRole, type Patch, type AbilityKind } from './agents';
import type { Player, Stats, StatDelta, Side } from './types';
import { STAT_KEYS } from './types';
import { reactOf, fatigueLoad } from './player';
import { traitMods, TRAIT_BY_ID, traitNum, traitBehaviour } from './traits';
import type { RoundEvent } from './events';
import { focusPenalty, newTally as newPlanTally, type MatchPlan, type ClutchMode, type PlanTally } from './plan';

export type BuyType = 'pistol' | 'eco' | 'force' | 'full' | 'bonus';
export const BUY_LABEL: Record<BuyType, string> = { pistol: 'Pistol', eco: 'Eco', force: 'Force', full: 'Full buy', bonus: 'Bonus' };

export interface StandingOrders {
  pace: number;              // -1 slow, 0 normal, 1 fast
  autoTimeout: boolean;
  ecoDiscipline: number;     // 0 loose (force often) .. 1 strict
  vetoAuto: boolean;
  mapBans?: string[];        // user-preferred bans, in order
  mapPicks?: string[];
  rotateTired?: boolean;     // bench tired starters when a fresh player is close enough
}
export const DEFAULT_ORDERS: StandingOrders = { pace: 0, autoTimeout: true, ecoDiscipline: 0.6, vetoAuto: true };

export interface MatchSide {
  orgId: string;
  name: string;
  tag: string;
  players: Player[];          // 5 starters
  bench: Player[];
  iglId: string | null;
  mapSkill: Record<string, number>;   // 0..1 practice per map
  tendency: Record<string, { siteA: number; stackA: number }>; // playbook habits per map
  prep: number;               // 0..1 how well they studied this opponent
  orders: StandingOrders;
  skinBonus: number;          // 0..0.05 confidence bonus (hard capped)
  chemistry: number;          // -10..10
  analyst: number;            // 0..1 staff quality that sharpens prep
  coach: number;              // 0..1 improves timeouts and economy calls
  forcedAgents?: Record<string, string>; // player id -> agent the player chose (else auto)
  style?: StyleIn;            // playstyle blend and execution quality (fit x familiarity)
  lurker?: string | null;     // who takes the lurks (tendency profile)
  move?: import('./plan').Movement;  // team-wide movement call (balance checks)
  book?: Book;                // the team's playbook: active plays per map and side, familiarity per play (plays.ts)
  answer?: Record<string, string>;   // preparation: per map, the defence play set as the answer to what they run
  mapExp?: Record<string, number>;   // 0..1 how much the team has played each map lately (knows its usual spots)
  mapSubs?: Record<string, { inId: string; outId: string }>;  // the sixth player: a map specialist in for one map
  adapt?: boolean;            // changes style between maps toward what beats the opponent
  /** What this side's preparation says about the opponent (from reviewed records, never the truth). */
  read?: { siteA: Record<string, number>; pistolA: number; pistolConf: number; fav: Record<string, 'A' | 'B'>; conf: number };
  fav?: Record<string, 'A' | 'B'>;   // own favourite execute site per map (tendency profile)
  formBonus?: Record<string, number>; // per player today's-form bonus (a former player against their old team)
  /** Your own player's match plan, and what you bring into this match (focus, warm-up, tilt). */
  plan?: { playerId: string; plan: MatchPlan; focus: number; warmup: number; tiltStart: boolean };
}

export interface MatchCtx {
  practice?: boolean; // a scrim: off the books, practice traits apply instead of stage traits
  bo: 1 | 3 | 5;
  stage: number;     // 0..1 pressure
  lan: boolean;
  fixedMap?: string; // ladder rotating map
  pool?: string[];   // the season's map pool (round 4); all maps when not given
  vetoPlan?: MatchResult['veto'];   // a veto already made (your interactive veto)
  online?: { pause: number; lag: string[] };   // online texture: chance of a technical pause per round; players with a bad connection
  patch: Patch;
  seed: string;
  log: boolean;      // keep round event logs
  week: number;
}

export interface PlayerLine {
  id: string; k: number; d: number; a: number; fk: number; fd: number; clutches: number; plants: number; rating: number;
  rounds: number; utilThrown: number; utilUseful: number; multi: number; tiltPeak: number; agent: string;
}

export interface RoundSummary {
  n: number;            // 1-based round number in map
  winner: 0 | 1;        // team index
  atkTeam: 0 | 1;
  reason: RoundResult['reason'];
  opening: string;
  kills: { t: number; killer: string; victim: string; trade: boolean; first: boolean }[];
  planted: boolean;
  buy: [BuyType, BuyType];
  clutch: { id: string; vs: number; won: boolean } | null;
  timeout: 0 | 1 | null;
  plays?: [string | null, string | null];   // the play each team ran this round (by team index)
  pause?: 'tech';       // a technical pause before this round (online)
  events?: RoundEvent[];
  names?: string[];     // 10 names in sim index order
  ids?: string[];
  seed?: string;
  score: [number, number];
  calls: string[];
  st?: [StyleId | null, StyleId | null]; // style each team played this round [team0, team1]
  site?: 'A' | 'B' | null;               // where the attack went
  fc?: number;                           // time of first contact
  clutchT?: number;                      // your own player became the last alive here (a clutch card moment)
  clutchMode?: ClutchMode;
}

/** Per-team style counters over a map (what the result screen's "why" line is built from). */
export interface StyleTally {
  rounds: Record<StyleId, number>; won: Record<StyleId, number>;   // rounds played and won in each style
  stall: number; stallHits: number; baited: number; peekKills: number; peekDeaths: number;
  lurkKills: number; antiExec: number; known: number; reads: number; rushes: number; rushStopped: number;
  sync?: number; noSync?: number; syncWon?: number; plantStall?: number; postDeny?: number; denyWon?: number; sightSmoke?: number; corner?: number; retakeWon?: number;
}
export function newTally(): StyleTally {
  return { rounds: { tempo: 0, structure: 0, reads: 0 }, won: { tempo: 0, structure: 0, reads: 0 }, stall: 0, stallHits: 0, baited: 0, peekKills: 0, peekDeaths: 0, lurkKills: 0, antiExec: 0, known: 0, reads: 0, rushes: 0, rushStopped: 0 };
}

/** Positioning counts for one team on one map (from the round sim's perception counts). */
export interface PercTeam { untraded: number; outCone: number; offAngle: number; crossfire: number; caughtOpen: number; flank: number; soundTurns: number; doubles: number; deaths: number; kills: number }
export const newPercTeam = (): PercTeam => ({ untraded: 0, outCone: 0, offAngle: 0, crossfire: 0, caughtOpen: 0, flank: 0, soundTurns: 0, doubles: 0, deaths: 0, kills: 0 });
export interface MapResult {
  map: string;
  pickedBy: 0 | 1 | null;
  score: [number, number];
  winner: 0 | 1;
  rounds: RoundSummary[];
  lines: PlayerLine[];       // both teams
  keyRounds: number[];       // indices into rounds
  comps: [string[], string[]];
  firstAtk: 0 | 1;
  tally?: [StyleTally, StyleTally];
  planTally?: PlanTally;        // what your own plan did on this map
  perc?: [PercTeam, PercTeam];  // positioning and perception counts per team (index 0 = team A)
  playRecs?: [Record<string, [number, number]>, Record<string, [number, number]>];  // round record per play, per team
  blends?: [StyleBlend | null, StyleBlend | null]; // style each team set out with on this map
}

export interface MatchResult {
  winner: 0 | 1;
  maps: MapResult[];
  mapScore: [number, number];
  veto: { team: 0 | 1 | null; action: 'ban' | 'pick' | 'decider'; map: string }[];
  mvp: string;
  lines: PlayerLine[];       // aggregated over maps
}

// ---------------------------------------------------------------------------- live control
export interface LiveCalls {
  timeout?: boolean;
  pace?: number;
  style?: StyleBlend;   // a half-time adjustment: takes effect from the next half, at a familiarity cost
  plan?: MatchPlan;     // your own plan, changed at half-time: from the next half
  clutch?: ClutchMode;  // a clutch card: what your player does if they end up alone this round
  sub?: { out: string; in: string };
}
export type LiveHook = (state: { map: number; round: number; score: [number, number] }) => LiveCalls | undefined;

// ---------------------------------------------------------------------------- helpers

export function ageAt(p: Player, week: number, weeksPerYear: number): number { return (week - p.birthWeek) / weeksPerYear; }

function addDelta(s: Stats, d: StatDelta, mult = 1): void { for (const k of STAT_KEYS) if (d[k]) s[k] += d[k]! * mult; }

/** Map veto. Teams value maps by practice minus what they know of the opponent. */
/** The veto order for a series: bo1 bans down to one map, bo3 bans two and picks two, bo5 picks four. Team 0 starts. */
/** The defence caller's read of this map so far: if their hits lean clearly to one site, stack or cross it. A good
 *  caller reads it sooner. A team with few plays gets read; one with many does not. */
export function liveRead(mem: TeamMemory, igl: number): 'A' | 'B' | undefined {
  const d = mem.oppSiteHits.A - mem.oppSiteHits.B;
  const need = 2.6 - igl / 50;
  return d >= need ? 'A' : d <= -need ? 'B' : undefined;
}
/** The attack caller's read: the site they have been leaving light (from how many defenders it has met there). */
export function lightRead(mem: TeamMemory, igl: number): 'A' | 'B' | undefined {
  const d = mem.oppStack.A - mem.oppStack.B;
  const need = 1.4 - igl / 120;
  return d >= need ? 'B' : d <= -need ? 'A' : undefined;
}
/** Online texture (round 4): never more than a nuisance. */
export const ONLINE = { pause: 0.012, lagMs: 14, lagByTier: { open: 0.07, intermediate: 0.05, advanced: 0.03 } as Record<string, number> };
export function vetoSeq(bo: 1 | 3 | 5): ('ban' | 'pick')[] { return bo === 1 ? ['ban', 'ban', 'ban', 'ban'] : bo === 3 ? ['ban', 'ban', 'pick', 'pick'] : ['pick', 'pick', 'pick', 'pick']; }
/** One team's ban or pick: its standing orders if it has them, else its strongest map against theirs (a pick) or
 *  their strongest against its own (a ban), as far as its preparation lets it judge the opponent. */
export function vetoChoice(t: MatchSide, o: MatchSide, act: 'ban' | 'pick', pool: string[], rng: Rng): string {
  const prefs = act === 'ban' ? t.orders.mapBans : t.orders.mapPicks;
  if (!t.orders.vetoAuto && prefs) { const c = prefs.find((m) => pool.includes(m)); if (c) return c; }
  const val = (m: string) => (t.mapSkill[m] ?? 0.3) - (o.mapSkill[m] ?? 0.3) * (0.4 + 0.6 * t.prep) + rng.range(-0.04, 0.04);
  const sorted = [...pool].sort((x, y) => val(y) - val(x));
  return act === 'ban' ? sorted[sorted.length - 1] : sorted[0];
}
export function veto(a: MatchSide, b: MatchSide, bo: 1 | 3 | 5, rng: Rng, mapPool: string[] = MAP_IDS): MatchResult['veto'] {
  const pool = [...mapPool];
  const out: MatchResult['veto'] = [];
  vetoSeq(bo).forEach((act, i) => {
    const ti = (i % 2) as 0 | 1;
    const choice = vetoChoice(ti === 0 ? a : b, ti === 0 ? b : a, act, pool, rng);
    pool.splice(pool.indexOf(choice), 1);
    out.push({ team: ti, action: act, map: choice });
  });
  out.push({ team: null, action: 'decider', map: pool[0] });
  return out;
}

/** Choose agents: each player's best agent for their role on this patch; guarantee smokes. */
/** Agent comp. A playbook can ask for a kit (a structured team wants mollies to hold its chokes). */
export function pickComp(players: Player[], patch: Patch, forced: Record<string, string> = {}, kitPref?: AbilityKind): string[] {
  const used = new Set<string>();
  const comp: string[] = [];
  for (const p of players) {
    const f = forced[p.id];
    if (f && AGENT_BY_ID[f] && !used.has(f)) { used.add(f); comp.push(f); continue; }
    const opts = p.agents.length ? p.agents : agentsForRole(p.role).map((a) => ({ agent: a.id, prof: 0.4 }));
    const val = (o: { agent: string; prof: number }) => o.prof * (patch.potency[o.agent] ?? 1) * (kitPref && (AGENT_BY_ID[o.agent]?.kit[kitPref] ?? 0) > 0 ? 1.35 : 1);
    const best = [...opts].filter((o) => !used.has(o.agent)).sort((x, y) => val(y) - val(x))[0];
    const ag = best?.agent ?? agentsForRole(p.role).find((a) => !used.has(a.id))?.id ?? 'vesper';
    used.add(ag); comp.push(ag);
  }
  if (!comp.some((id) => (AGENT_BY_ID[id].kit.smoke ?? 0) >= 2)) {
    // someone flexes onto a controller: the player with the weakest pick
    const ctrl = agentsForRole('controller').find((a) => !used.has(a.id))!;
    let worst = comp.length - 1, wv = Infinity;
    comp.forEach((id, i) => { if (players[i].role === 'duelist') return; const pr = players[i].agents.find((x) => x.agent === id)?.prof ?? 0.3; if (pr < wv) { wv = pr; worst = i; } });
    comp[worst] = ctrl.id;
  }
  return comp;
}

export function profOn(p: Player, agent: string): number {
  const own = p.agents.find((a) => a.agent === agent)?.prof;
  if (own !== undefined) return own;
  return AGENT_BY_ID[agent]?.role === p.role ? 0.35 : 0.15;
}

interface Live { tilt: number; conf: number; credits: number; loadout: 0 | 1 | 2 | 3; armor: number; kept: boolean; }

/** Effective stats for a player for one round. */
/** How much a gap in base stats counts in a match. 1 = every point counts in full. Each player's base stats
 *  are pulled toward the average of the ten players on the server before form, fatigue, prep and the rest
 *  are added: the level of the match stays where it is, the gaps between players count for less, so style
 *  and preparation can beat a few points of skill (BALANCE.md, round 3). */
export const SKILL = { gap: 0.29, curve: 0.05, indiv: 0.75 };
/** The same shrink on a difference between two teams' averages (each team sits half the gap from the server
 *  average). The fast model applies it to its features, so it sees gaps as the full sim plays them. */
export function gapFeature(d: number): number { return d * Math.min(1, SKILL.gap + SKILL.curve * Math.abs(d) / 2); }
/** A player's base stats as they count on this server: the team's gap to the server average shrinks
 *  (less for big gaps), and the player's own gap to the team average shrinks by its own factor (roles keep
 *  their shape: the support's utility, the fragger's aim). */
export function serverStats(p: Player, ref: Stats, team: Stats): Stats {
  const s: Stats = { ...p.stats };
  if (SKILL.gap === 1 && !SKILL.curve) return s;
  for (const k of STAT_KEYS) {
    const dt = team[k] - ref[k], di = s[k] - team[k];
    s[k] = ref[k] + dt * Math.min(1, SKILL.gap + SKILL.curve * Math.abs(dt)) + di * SKILL.indiv;
  }
  return s;
}
function effStats(p: Player, side: MatchSide, ctx: MatchCtx, live: Live, map: string, sideNow: Side, situ: { pistol: boolean; buy: BuyType; behind: boolean; ahead: boolean; overtime: boolean; matchpoint: boolean; agent: string }, rng: Rng, matchForm: number, base?: Stats): Stats {
  const s: Stats = { ...(base ?? p.stats) };
  // long-term form and today's form
  const f = p.form * 0.6 + matchForm;
  for (const k of STAT_KEYS) s[k] += f * (k === 'aim' || k === 'sense' ? 1 : 0.6);
  // morale (50 neutral)
  const mor = (p.morale - 50) / 10;
  s.aim += mor * 0.6; s.cons += mor * 0.8; s.comms += mor * 0.4;
  // tilt and confidence
  s.aim -= live.tilt * 0.11; s.sense -= live.tilt * 0.09; s.cons -= live.tilt * 0.12; s.comms -= live.tilt * 0.06;
  s.aim += live.conf; s.cons += live.conf;
  // fatigue
  const fl = fatigueLoad(p);   // round 5: match rhythm (the first 20 points) costs nothing
  s.aim -= fl * 0.12; s.cons -= fl * 0.15; s.sense -= fl * 0.08; s.comms -= fl * 0.06; s.util -= fl * 0.06;
  // stage pressure: composure from clutch and big-match experience
  // on stage what counts is stage experience: a first time out there is a real test; online, matches played
  const exp = ctx.lan ? Math.min(1, (p.stageMaps ?? 0) / 20) : Math.min(1, p.matches / 120);
  const composure = clamp(1 - p.stats.clutch / 110 - exp * (ctx.lan ? 0.35 : 0.25), 0, 1);
  s.aim -= ctx.stage * 9 * composure; s.sense -= ctx.stage * 5 * composure; s.cons -= ctx.stage * 6 * composure;
  // agent proficiency
  const pr = profOn(p, situ.agent);
  s.util -= (1 - pr) * 26; s.aim -= (1 - pr) * 6; s.sense -= (1 - pr) * 6;
  // chemistry and skins (capped)
  s.comms += side.chemistry * 0.8; s.sense += side.chemistry * 0.25;
  const skin = Math.min(0.05, side.skinBonus);
  s.aim *= 1 + skin * 0.1; s.cons *= 1 + skin * 0.1;
  // traits
  addDelta(s, traitMods(p.traits, 'always'));
  if (ctx.practice) addDelta(s, traitMods(p.traits, 'practice'));
  else addDelta(s, traitMods(p.traits, 'stage'), ctx.stage);
  if (ctx.lan) addDelta(s, traitMods(p.traits, 'lan'));
  if (situ.pistol) addDelta(s, traitMods(p.traits, 'pistol'));
  if (situ.buy === 'eco') addDelta(s, traitMods(p.traits, 'eco'));
  if (situ.buy === 'force') addDelta(s, traitMods(p.traits, 'force'));
  addDelta(s, traitMods(p.traits, sideNow === 'atk' ? 'attack' : 'defense'));
  if (situ.behind) addDelta(s, traitMods(p.traits, 'behind'));
  if (situ.ahead) addDelta(s, traitMods(p.traits, 'ahead'));
  if (situ.overtime) addDelta(s, traitMods(p.traits, 'overtime'));
  if (situ.matchpoint) addDelta(s, traitMods(p.traits, 'matchpoint'));
  if (p.bestMap) addDelta(s, traitMods(p.traits, p.bestMap === map ? 'bestMap' : 'otherMap'));
  if (ctx.week - p.joinedWeek < 16) addDelta(s, traitMods(p.traits, 'newTeam'));
  for (const k of STAT_KEYS) s[k] = clamp(s[k], 1, 100);
  void rng;
  return s;
}

function shotCaller(side: MatchSide, players: Player[], tiltOf: (id: string) => number): number {
  const igl = players.find((p) => p.id === side.iglId) ?? null;
  if (!igl) {
    // nobody calls: the loudest voice does, badly
    const best = [...players].sort((a, b) => b.stats.comms - a.stats.comms)[0];
    return clamp(best.stats.comms * 0.45 + best.stats.sense * 0.25 - 8, 1, 100);
  }
  const bonus = igl.traits.reduce((s, t) => s + (TRAIT_BY_ID[t]?.igl ?? 0), 0);
  return clamp(igl.stats.comms * 0.5 + igl.stats.sense * 0.5 + bonus - tiltOf(igl.id) * 0.2 + side.coach * 6, 1, 100);
}

// ---------------------------------------------------------------------------- map

const COUNTER: Record<StyleId, StyleId> = { tempo: 'structure', reads: 'tempo', structure: 'reads' };
/** Between maps: an adaptive team shifts a third of its blend toward the counter of what it just faced,
 *  and runs those calls a little worse than its own. */
export function adaptSide(s: MatchSide, opp: StyleTally): MatchSide {
  if (!s.adapt || !s.style) return s;
  const tot = STYLE_IDS.reduce((a, k) => a + opp.rounds[k], 0);
  if (!tot) return s;
  const main = STYLE_IDS.reduce((a, k) => (opp.rounds[k] > opp.rounds[a] ? k : a), 'tempo' as StyleId);
  if (opp.rounds[main] / tot < 0.45) return s;
  const target = COUNTER[main];
  const b = { ...s.style.blend };
  for (const k of STYLE_IDS) b[k] = b[k] * 0.67 + (k === target ? 0.33 : 0);
  const qBy = s.style.qBy ?? { tempo: s.style.q, structure: s.style.q, reads: s.style.q };
  const by = { ...qBy, [target]: qBy[target] * 0.9 } as StyleBlend;
  return { ...s, style: { blend: b, q: STYLE_IDS.reduce((a, k) => a + b[k] * by[k], 0), qBy: by } };
}

/** A team that plays mostly Structure drafts for mollies to hold chokes with. */
export function compPref(s: MatchSide): AbilityKind | undefined { return s.style && s.style.blend.structure >= 0.5 ? 'molly' : undefined; }

/** Diagnostics hook: scripts can watch every simulated round (null in the game). */
export const roundTap: { fn: ((r: RoundResult, atkTeam: 0 | 1) => void) | null } = { fn: null };

/** How regularly a side holds its i-th best spot on a site (what a review of its tape shows): Structure takes the
 *  rehearsed best spot every round, Tempo varies its spots, Reads sits in between. From the style, which is public. */
export function holdHabit(side: MatchSide, i: number): number {
  const b = side.style?.blend, q = side.style?.q ?? 0.5;
  const base = [0.6, 0.45, 0.3][i] ?? 0.25;
  if (!b) return base;
  const st = [1, 0.35, 0.2][i] ?? 0.15, te = 0.3, re = [0.6, 0.45, 0.35][i] ?? 0.3;
  const styled = b.structure * st + b.tempo * te + b.reads * re;
  return base + (styled - base) * q;
}

export function playMap(map: string, A: MatchSide, B: MatchSide, ctx: MatchCtx, rng: Rng, firstAtk: 0 | 1, hook?: LiveHook, mapIndex = 0, pickedBy: 0 | 1 | null = null): MapResult {
  const m = getMap(map);
  const sides = [A, B];
  let starters: Player[][] = [A.players.slice(0, 5), B.players.slice(0, 5)];
  // the server's level: the average base stats of the ten starters (see SKILL)
  const meanOf = (ps: Player[]) => Object.fromEntries(STAT_KEYS.map((k) => [k, ps.reduce((a, p) => a + p.stats[k], 0) / Math.max(1, ps.length)])) as unknown as Stats;
  const ref = meanOf([...starters[0], ...starters[1]]);
  const teamRef = [meanOf(starters[0]), meanOf(starters[1])];
  // reaction gaps shrink the same way (2 ms of reaction is about one point of aim at the middle levels)
  const rMean = (ps: Player[]) => ps.reduce((a, p) => a + reactOf(p, ctx.week), 0) / Math.max(1, ps.length);
  const rRef = rMean([...starters[0], ...starters[1]]), rTeam = [rMean(starters[0]), rMean(starters[1])];
  const serverReact = (p: Player, ti: number) => {
    if (SKILL.gap === 1 && !SKILL.curve) return reactOf(p, ctx.week);
    const dt = rTeam[ti] - rRef, di = reactOf(p, ctx.week) - rTeam[ti];
    return rRef + dt * Math.min(1, SKILL.gap + SKILL.curve * Math.abs(dt) / 2) + di * SKILL.indiv;
  };
  const comps: [string[], string[]] = [pickComp(starters[0], ctx.patch, A.forcedAgents, compPref(A)), pickComp(starters[1], ctx.patch, B.forcedAgents, compPref(B))];
  const live = new Map<string, Live>();
  for (const t of starters) for (const p of t) live.set(p.id, { tilt: 0, conf: 0, credits: 800, loadout: 0, armor: 0, kept: false });
  // your own player: a warm-up or a session that ended on a win starts confident; low focus can start tilted
  const planSide = A.plan ? 0 : B.plan ? 1 : -1;
  const pl = planSide >= 0 ? sides[planSide].plan! : null;
  let planNow: MatchPlan | null = pl?.plan ?? null;
  let pendingPlan: MatchPlan | null = null;
  const planTally = newPlanTally();
  const perc: [PercTeam, PercTeam] = [newPercTeam(), newPercTeam()];
  const playRecs: [Record<string, [number, number]>, Record<string, [number, number]>] = [{}, {}];
  if (pl) { const L = live.get(pl.playerId); if (L) { L.conf = Math.min(3, pl.warmup); if (pl.tiltStart) L.tilt = 25; } }
  // today's form: consistency sets the spread
  const matchForm = new Map<string, number>();
  for (const t of [...starters, A.bench, B.bench]) for (const p of t) {
    const cons = clamp(p.stats.cons + traitMods(p.traits, 'always').cons! || p.stats.cons, 1, 100);
    // off nights cost more than good nights give: an inconsistent player is worse on average over a season
    const spread = 1.2 + (100 - cons) / 11;
    matchForm.set(p.id, rng.gauss(-spread * 0.35, spread));
  }
  // former players facing the team that let them go play a little above themselves (shown before the match)
  for (const sd of [A, B]) for (const [id, v] of Object.entries(sd.formBonus ?? {})) matchForm.set(id, (matchForm.get(id) ?? 0) + v);
  // playbook memory: own habits plus what prep says about the opponent
  const mem: [TeamMemory, TeamMemory] = [newMemory(), newMemory()];
  for (const ti of [0, 1] as const) {
    const me = sides[ti];
    // what preparation says about the opponent: estimates from reviewed games, never their real habits
    const siteA = me.read?.siteA[map] ?? 0.5;
    const k = me.read ? me.read.conf * (0.5 + me.analyst * 0.5) * 6 : 0;
    mem[ti].oppSiteHits = { A: siteA * k, B: (1 - siteA) * k };
    mem[ti].oppStack = { A: 0, B: 0 };
    // experience on the map: the team knows where people usually stand and checks there first (corner checks)
    const exp = me.mapExp?.[map] ?? 0;
    if (exp > 0) { const tac0 = mapTactics(getMap(map)); const sp = (mem[ti].spots ??= {}); for (const s of ['A', 'B'] as const) for (const h of tac0.holds[s].slice(0, 3)) sp[h.node] = Math.max(sp[h.node] ?? 0, exp * 2); }
    // the tape also shows where they hold: their usual spots on each site, as sure as the review
    if (me.read && me.read.conf > 0) {
      const tac = mapTactics(getMap(map)), opp = sides[1 - ti];
      mem[ti].prep = clamp(me.read.conf * (0.5 + me.analyst * 0.5), 0, 1);
      const ps: Record<number, number> = {};
      for (const s of ['A', 'B'] as const) tac.holds[s].slice(0, PREP.spotsPerSite).forEach((h, i) => { ps[h.node] = Math.max(ps[h.node] ?? 0, holdHabit(opp, i)); });
      mem[ti].prepSpots = ps;
    }
    const tMe = me.tendency[map] ?? { siteA: 0.5, stackA: 0.5 };
    // own habits: lean toward the site they always hit
    (mem[ti] as TeamMemory & { lean?: number }).lean = (tMe.siteA - 0.5) * 2;
  }
  const score: [number, number] = [0, 0];
  const lines = new Map<string, PlayerLine>();
  const mkLine = (p: Player, agent: string): PlayerLine => ({ id: p.id, k: 0, d: 0, a: 0, fk: 0, fd: 0, clutches: 0, plants: 0, rating: 0, rounds: 0, utilThrown: 0, utilUseful: 0, multi: 0, tiltPeak: 0, agent });
  starters.forEach((t, ti) => t.forEach((p, i) => lines.set(p.id, mkLine(p, comps[ti][i]))));
  const rounds: RoundSummary[] = [];
  const timeouts = [2, 2];
  const streak = [0, 0];
  const lossStreak = [0, 0];
  const pace = [A.orders.pace, B.orders.pace];
  // styles in play (a half-time adjustment swaps the user's from the next half)
  const styleNow: [StyleIn | undefined, StyleIn | undefined] = [A.style, B.style];
  let pendingStyle: StyleBlend | null = null;
  const tally: [StyleTally, StyleTally] = [newTally(), newTally()];
  let rnd = 0;
  const impact = new Map<string, number>();
  const pendingSub: (LiveCalls['sub'] | null)[] = [null, null];

  while (true) {
    rnd++;
    const half = rnd <= 12 ? 0 : rnd <= 24 ? 1 : 2 + Math.floor((rnd - 25) / 2);
    const ot = rnd > 24;
    const atkTeam: 0 | 1 = (((half % 2 === 0) ? firstAtk : 1 - firstAtk)) as 0 | 1;
    const pistol = rnd === 1 || rnd === 13;
    if (pistol || (ot && (rnd - 25) % 2 === 0)) {
      for (const t of starters) for (const p of t) { const L = live.get(p.id)!; L.credits = ot ? 5000 : 800; L.loadout = 0; L.armor = 0; L.kept = false; }
    }
    // online: now and then a technical pause; it stops whatever momentum either team had
    let techPause = false;
    if (ctx.online && !ctx.lan && rnd > 1 && rng.chance(ctx.online.pause)) {
      techPause = true;
      for (const t of starters) for (const p of t) { const L = live.get(p.id)!; L.tilt *= 0.5; L.conf *= 0.5; }
    }
    // live calls
    const calls = hook?.({ map: mapIndex, round: rnd, score: [...score] as [number, number] });
    let timeoutBy: 0 | 1 | null = null;
    if (calls?.pace !== undefined) pace[0] = calls.pace;
    if (calls?.style) pendingStyle = calls.style;
    if (calls?.plan) pendingPlan = calls.plan;
    if (pendingPlan && (rnd === 1 || rnd === 13 || (rnd > 24 && (rnd - 25) % 2 === 0))) { planNow = pendingPlan; pendingPlan = null; }
    if (pendingStyle && (rnd === 13 || (rnd > 24 && (rnd - 25) % 2 === 0))) {
      // new calls nobody has run in this match yet: executed a little worse than the old ones
      const cur = styleNow[0];
      const qBy = cur?.qBy ?? { tempo: 0.5, structure: 0.5, reads: 0.5 };
      const by = { tempo: qBy.tempo * 0.85, structure: qBy.structure * 0.85, reads: qBy.reads * 0.85 };
      styleNow[0] = { blend: pendingStyle, q: STYLE_IDS.reduce((a, k2) => a + pendingStyle![k2] * by[k2], 0), qBy: by };
      pendingStyle = null;
    }
    if (calls?.sub) pendingSub[0] = calls.sub;
    for (const ti of [0, 1] as const) {
      const sub = pendingSub[ti];
      if (sub) {
        const idx = starters[ti].findIndex((p) => p.id === sub.out);
        const inP = sides[ti].bench.find((p) => p.id === sub.in) ?? sides[ti].players.find((p) => p.id === sub.in);
        if (idx >= 0 && inP && !starters[ti].includes(inP)) {
          const outP = starters[ti][idx];
          starters = starters.map((t, k) => (k === ti ? t.map((x, j) => (j === idx ? inP : x)) : t));
          live.set(inP.id, { ...live.get(outP.id)!, tilt: 0, conf: 0 });
          if (!lines.has(inP.id)) lines.set(inP.id, mkLine(inP, comps[ti][idx]));
        }
        pendingSub[ti] = null;
      }
    }
    const wantsTimeout = (ti: 0 | 1) => {
      if (timeouts[ti] <= 0 || pistol) return false;
      if (ti === 0 && calls?.timeout) return true;
      if (ti === 0 && hook && !sides[0].orders.autoTimeout) return false;
      return sides[ti].orders.autoTimeout && lossStreak[ti] >= 3 && lossStreak[ti] % 3 === 0;
    };
    for (const ti of [0, 1] as const) if (timeoutBy === null && wantsTimeout(ti)) {
      timeouts[ti]--; timeoutBy = ti;
      const damp = starters[ti].reduce((s, p) => s + p.traits.reduce((x, t) => x + (TRAIT_BY_ID[t]?.teamTiltDamp ?? 0), 0), 0);
      for (const p of starters[ti]) { const L = live.get(p.id)!; L.tilt *= clamp(0.62 - damp * 0.3 - sides[ti].coach * 0.15, 0.2, 0.8); }
      for (const p of starters[1 - ti]) { const L = live.get(p.id)!; L.conf *= 0.4; }
      streak[1 - ti] = 0;
    }
    // buys
    const buys: [BuyType, BuyType] = ['pistol', 'pistol'];
    for (const ti of [0, 1] as const) {
      const ps = starters[ti];
      if (pistol) { for (const p of ps) { const L = live.get(p.id)!; L.loadout = 0; L.armor = L.credits >= 800 ? 25 : 0; L.credits -= 400; } buys[ti] = 'pistol'; continue; }
      const avg = ps.reduce((s, p) => s + live.get(p.id)!.credits, 0) / 5;
      const igl = shotCaller(sides[ti], ps, (id) => live.get(id)?.tilt ?? 0);
      const disc = sides[ti].orders.ecoDiscipline * (0.5 + igl / 200) + sides[ti].coach * 0.2;
      const nextIfSave = avg + 1900 + Math.min(1000, lossStreak[ti] * 500);
      const theirScore = score[1 - ti], ourScore = score[ti];
      const mustWin = (theirScore >= 11 && !ot) || rnd === 12 || rnd === 24;
      let buy: BuyType;
      if (avg >= 3900) buy = 'full';
      else if (avg >= 2600 && rounds.length && rounds[rounds.length - 1].winner === ti && (rnd === 2 || rnd === 14)) buy = 'bonus';
      else if (mustWin && avg >= 1800) buy = 'force';
      else if (nextIfSave >= 3900 && rng.chance(disc)) buy = 'eco';
      else buy = avg >= 2000 ? 'force' : 'eco';
      if (ourScore === 12 && !ot && avg >= 1800) buy = avg >= 3900 ? 'full' : 'force';
      buys[ti] = buy;
      for (const p of ps) {
        const L = live.get(p.id)!;
        if (L.kept && L.loadout >= 2 && buy !== 'full') { L.armor = Math.max(L.armor, 25); continue; } // saved rifle
        // your own money habit: force when the team saves, or save when the team forces
        if (planNow && pl && p.id === pl.playerId && planNow.money !== 'follow' && !pistol) {
          if (planNow.money === 'force' && buy === 'eco' && L.credits >= 1600) { const cost = Math.min(L.credits, 2300); L.credits -= cost; L.loadout = cost >= 1600 ? 2 : 1; L.armor = cost >= 2000 ? 25 : 0; continue; }
          if (planNow.money === 'save' && buy === 'force' && L.credits < 3900) { const cost = Math.min(L.credits, 300); L.credits -= cost; L.loadout = 0; L.armor = 0; continue; }
        }
        if (buy === 'full' || (buy === 'force' && L.credits >= 3900)) { const cost = Math.min(L.credits, 3900); L.credits -= cost; L.loadout = cost >= 3900 ? 3 : 2; L.armor = 50; }
        else if (buy === 'force' || buy === 'bonus') { const cost = Math.min(L.credits, 2300); L.credits -= cost; L.loadout = cost >= 1600 ? 2 : 1; L.armor = cost >= 2000 ? 25 : 0; }
        else { const cost = Math.min(L.credits, L.credits >= 3000 ? 600 : 300); L.credits -= cost; L.loadout = cost >= 500 ? 1 : 0; L.armor = 0; if (L.kept) L.loadout = Math.max(L.loadout, 1) as 0 | 1; }
      }
    }
    // build sim input
    const sideOf = (ti: number): Side => (ti === atkTeam ? 'atk' : 'def');
    const mkTeam = (ti: 0 | 1): TeamIn => {
      const me = sides[ti];
      const ps = starters[ti];
      const tiltOf = (id: string) => live.get(id)?.tilt ?? 0;
      const players: SimPlayerIn[] = ps.map((p, i) => {
        const L = live.get(p.id)!;
        const agent = comps[ti][i];
        const situ = { pistol, buy: buys[ti], behind: score[ti] + 4 <= score[1 - ti], ahead: score[ti] >= score[1 - ti] + 4, overtime: ot, matchpoint: score[1 - ti] === 12 || (ot && score[1 - ti] > score[ti]), agent };
        const eff = effStats(p, me, ctx, L, map, sideOf(ti), situ, rng, matchForm.get(p.id) ?? 0, serverStats(p, ref, teamRef[ti]));
        const isPlan = !!pl && ti === planSide && p.id === pl.playerId;
        if (isPlan) for (const [k, d] of Object.entries(focusPenalty(pl!.focus))) (eff as Record<string, number>)[k] = clamp((eff as Record<string, number>)[k] + (d ?? 0), 1, 100);
        // reaction today: tired, tilted or unfocused players are slower; confidence and a warm-up help a little
        const reactMs = serverReact(p, ti) + fatigueLoad(p) * 0.35 + L.tilt * 0.25 - L.conf * 2 + (isPlan ? Math.max(0, 70 - pl!.focus) * 0.5 : 0) + (ctx.online?.lag.includes(p.id) ? ONLINE.lagMs : 0);
        const kit = AGENT_BY_ID[agent].kit;
        const util: Partial<Record<AbilityKind, number>> = {};
        const kinds = Object.keys(kit) as AbilityKind[];
        kinds.forEach((k, idx) => {
          const n = kit[k] ?? 0;
          if (buys[ti] === 'full' || buys[ti] === 'bonus') util[k] = n;
          else if (buys[ti] === 'force') util[k] = Math.max(idx === 0 ? 1 : 0, Math.ceil(n / 2));
          else util[k] = idx === 0 ? Math.min(1, n) : 0;
        });
        return {
          id: p.id, name: p.handle, role: AGENT_BY_ID[agent].role, agent, traits: p.traits, eff, react: clamp(reactMs, 110, 320) / 1000,
          ctx: { clutch: traitMods(p.traits, 'clutch'), postplant: traitMods(p.traits, 'postplant'), retake: traitMods(p.traits, 'retake'), firstDuel: traitMods(p.traits, 'firstDuel') },
          loadout: L.loadout, armor: L.armor, util, potency: ctx.patch.potency[agent] ?? 1, behaviour: traitBehaviour(p.traits) ?? (me.lurker === p.id ? 'lurker' : undefined),
          ...(isPlan && planNow ? { plan: planNow, clutch: calls?.clutch } : {}),
        };
      });
      const tin: TeamIn = { players, igl: shotCaller(me, ps, tiltOf), memory: mem[ti], pace: pace[ti], style: styleNow[ti], ...(me.move ? { move: me.move } : {}) };
      // counters a review unlocks: stack their pistol site, keep a molly back for their favourite execute
      if (sideOf(ti) === 'def' && me.read) {
        if (pistol && me.read.pistolConf >= 0.5) tin.stackFor = me.read.pistolA >= 0.5 ? 'A' : 'B';
        else if (me.read.conf >= 0.5 && me.read.fav[map]) tin.holdFor = me.read.fav[map];
      }
      // the caller picks this round's play from the team's active set (no book: improvised as before)
      const pp = pickPlay(activeOn(me.book, map, sideOf(ti)), { pistol, oppSaving: buys[1 - ti] === 'eco', mem: mem[ti], igl: tin.igl, blend: tin.style?.blend ?? me.style?.blend,
        favSite: sideOf(ti) === 'def' ? (me.read && me.read.conf >= 0.5 ? me.read.fav[map] : undefined) ?? liveRead(mem[ti], tin.igl) : undefined, answer: sideOf(ti) === 'def' ? me.answer?.[map] : undefined,
        lightSite: sideOf(ti) === 'atk' ? lightRead(mem[ti], tin.igl) : undefined, last: (mem[ti] as TeamMemory & { lastPlay?: string }).lastPlay }, rng);
      if (pp) {
        tin.play = pp;
        const d = playById(pp.id)!;
        if (d.atk?.move && !me.move) tin.move = d.atk.move;
        if (d.def?.hold && !tin.holdFor) tin.holdFor = d.def.hold;
      }
      return tin;
    };
    const atkIn = mkTeam(atkTeam), defIn = mkTeam((1 - atkTeam) as 0 | 1);
    // habits: bias the attack toward the side's favourite site via its memory
    const lean = ((mem[atkTeam] as TeamMemory & { lean?: number }).lean ?? 0);
    const seed = `${ctx.seed}:m${mapIndex}:r${rnd}`;
    const rrng = new Rng(seed);
    const res = simulateRound({ map: m, atk: atkIn, def: defIn, rng: rrng, log: ctx.log, leanA: lean });
    roundTap.fn?.(res, atkTeam);
    if (pl && planNow) {
      const ids0 = [...atkIn.players.map((p) => p.id), ...defIn.players.map((p) => p.id)];
      const ui = ids0.indexOf(pl.playerId);
      if (ui >= 0) {
        const t = planTally; const won = (res.winner === 'atk') === (ui < 5);
        t.rounds++;
        for (const k of res.kills) {
          if (k.killer === ui) { t.kills++; if (k.first) t.firstKills++; if (k.trade) t.trades++; if (res.lurkers.includes(ui)) t.lurkPicks++; }
          if (k.victim === ui) { t.deaths++; if (k.first) t.firstDeaths++; }
        }
        t.utilThrown += res.utilThrown[ui]; t.utilUseful += res.utilUseful[ui];
        if (res.clutch && res.clutch.p === ui) { if (res.clutch.won) t.clutchWon++; else t.clutchLost++; }
        if (res.planter === ui) t.plants++;
        const alive = res.survivors.includes(ui);
        if (res.planSave === ui && alive) t.saves++;
        if (res.lurkers.includes(ui) && !won && alive && !res.kills.some((k) => k.killer === ui)) t.lateLosses++;
        if (planNow.job === 'anchor' && ui >= 5 && won && alive) t.anchorHolds++;
      }
    }
    const winTeam: 0 | 1 = res.winner === 'atk' ? atkTeam : ((1 - atkTeam) as 0 | 1);
    // style tallies for the "why" line
    {
      const defTeam = (1 - atkTeam) as 0 | 1;
      const ta = tally[atkTeam], td = tally[defTeam], c = res.sc;
      if (res.styles[0]) { ta.rounds[res.styles[0]]++; if (winTeam === atkTeam) ta.won[res.styles[0]]++; }
      if (res.styles[1]) { td.rounds[res.styles[1]]++; if (winTeam === defTeam) td.won[res.styles[1]]++; }
      td.stall += c.stallThrown; td.stallHits += c.stallHits; ta.baited += c.baited; td.peekKills += c.peekKills; td.peekDeaths += c.peekDeaths;
      ta.lurkKills += c.lurkKills; td.antiExec += c.antiExec; if (res.styles[0] === 'reads') ta.known += c.knownSpot; else td.known += c.knownSpot;
      if (c.readSwitch) ta.reads++;
      if (res.opening.startsWith('rush')) { ta.rushes++; if (winTeam === defTeam && c.stallHits > 0) ta.rushStopped++; }
      // positioning: the sim counts by side, the map by team
      if (res.perc) for (const [side, ti] of [[0, atkTeam], [1, defTeam]] as [0 | 1, 0 | 1][]) {
        const pt = perc[ti];
        for (const k of Object.keys(res.perc) as (keyof typeof res.perc)[]) (pt as unknown as Record<string, number>)[k] += res.perc[k][side];
      }
      for (const k of res.kills) { if (k.util) continue; const kt = (k.killer < 5) === (atkTeam === 0) ? 0 : 1; perc[kt].kills++; perc[1 - kt].deaths++; }
      // utility that won rounds without a duel
      const u5 = c.util5;
      if (u5) {
        const inc = (t: StyleTally, k: keyof StyleTally, n: number) => { (t as unknown as Record<string, number>)[k] = ((t as unknown as Record<string, number>)[k] ?? 0) + n; };
        inc(ta, 'sync', u5.sync); inc(ta, 'noSync', u5.noSync); if (u5.sync && winTeam === atkTeam) inc(ta, 'syncWon', 1);
        inc(td, 'plantStall', u5.plantStall);
        inc(ta, 'postDeny', u5.postDeny); if (u5.postDeny && winTeam === atkTeam) inc(ta, 'denyWon', 1);
        inc(td, 'sightSmoke', u5.sightSmoke); inc(td, 'corner', u5.corner); if ((u5.sightSmoke || u5.corner) && winTeam === defTeam && res.reason === 'defuse') inc(td, 'retakeWon', 1);
      }
    }
    score[winTeam]++;
    // memory updates
    const opening = res.opening;
    const am = mem[atkTeam];
    am.stratScore[opening] = (am.stratScore[opening] ?? 0) * 0.7 + (res.winner === 'atk' ? 1 : -1);
    am.lastStrat = opening;
    // plays: what worked this map, and each team's round record per play
    for (const [k, id] of res.plays.entries()) {
      if (!id) continue;
      const ti = (k === 0 ? atkTeam : 1 - atkTeam) as 0 | 1;
      const won = (res.winner === 'atk') === (k === 0);
      mem[ti].stratScore['play:' + id] = (mem[ti].stratScore['play:' + id] ?? 0) * 0.7 + (won ? 1 : -1);
      (mem[ti] as TeamMemory & { lastPlay?: string }).lastPlay = id;
      const r = (playRecs[ti][id] ??= [0, 0]); r[won ? 0 : 1]++;
    }
    const dm = mem[1 - atkTeam];
    // round 5: the defence has now seen this attack play run at it once more (repetition is readable)
    if (res.plays[0]) { const sp = (dm.seenPlays ??= {}); sp[res.plays[0]] = (sp[res.plays[0]] ?? 0) + 1; }
    if (res.site) dm.oppSiteHits[res.site] = dm.oppSiteHits[res.site] * 0.85 + 1;
    const setupA = +(res.setup.split('-')[0] ?? 2), setupB = +(res.setup.split('-')[2] ?? 2);
    am.oppStack.A = am.oppStack.A * 0.8 + (setupA - 2) * 0.6; am.oppStack.B = am.oppStack.B * 0.8 + (setupB - 2) * 0.6;
    for (const mm of mem) if (mm.spots) for (const k in mm.spots) { mm.spots[k] *= 0.85; if (mm.spots[k] < 0.2) delete mm.spots[k]; }
    // per-player lines, economy, tilt
    const allIds = [...atkIn.players.map((p) => p.id), ...defIn.players.map((p) => p.id)];
    const names = [...atkIn.players.map((p) => p.name), ...defIn.players.map((p) => p.name)];
    const teamOfIdx = (i: number): 0 | 1 => (i < 5 ? atkTeam : ((1 - atkTeam) as 0 | 1));
    const roundKills = new Map<string, number>();
    for (const k of res.kills) {
      const kid = allIds[k.killer], vid = allIds[k.victim];
      const kl = lines.get(kid), vl = lines.get(vid);
      if (kl) { kl.k++; if (k.first) kl.fk++; }
      if (vl) { vl.d++; if (k.first) vl.fd++; }
      for (const a of k.assist) { const al = lines.get(allIds[a]); if (al) al.a++; }
      roundKills.set(kid, (roundKills.get(kid) ?? 0) + 1);
      const KL = live.get(kid); if (KL) KL.credits += 200;
      // tilt: dying hurts, first deaths more; trash talkers needle
      const VL = live.get(vid);
      const vp = starters[teamOfIdx(k.victim)].find((p) => p.id === vid);
      if (VL && vp) {
        const killerP = starters[teamOfIdx(k.killer)].find((p) => p.id === kid);
        const opp = killerP ? killerP.traits.reduce((s, t) => s + (TRAIT_BY_ID[t]?.oppTilt ?? 0), 0) : 0;
        VL.tilt = clamp(VL.tilt + (k.first ? 4 : 2.5) * traitNum(vp.traits, 'tiltGain') + opp, 0, 100);
      }
    }
    for (const [id, n] of roundKills) { if (n >= 3) { const l = lines.get(id); if (l) l.multi++; } impact.set(id, (impact.get(id) ?? 0) + (n >= 2 ? 0.15 * n : 0)); }
    if (res.clutch && res.clutch.won) { const cid = allIds[res.clutch.p]; const l = lines.get(cid); if (l) l.clutches++; impact.set(cid, (impact.get(cid) ?? 0) + 0.4 * res.clutch.vs); }
    if (res.planted && res.planter >= 0) { const l = lines.get(allIds[res.planter]); if (l) l.plants++; }
    allIds.forEach((id, i) => { const l = lines.get(id); if (l) { l.rounds++; l.utilThrown += res.utilThrown[i]; l.utilUseful += res.utilUseful[i]; } });
    for (const ti of [0, 1] as const) {
      const won = winTeam === ti;
      for (const p of starters[ti]) {
        const L = live.get(p.id)!;
        const survived = res.survivors.some((i) => allIds[i] === p.id);
        L.kept = survived;
        if (!survived) { L.loadout = 0; L.armor = 0; }
        if (won) { L.credits += 3000; L.tilt = Math.max(0, L.tilt - 5 * traitNum(p.traits, 'tiltGain') ** 0); L.conf = clamp(L.conf + 0.5, -3, 3); }
        else {
          L.credits += 1900 + Math.min(1000, lossStreak[ti] * 500);
          L.tilt = clamp(L.tilt + 2.5 * traitNum(p.traits, 'tiltGain'), 0, 100);
          L.conf = clamp(L.conf - 0.5, -3, 3);
          if (pistol) { const pt = p.traits.reduce((s, t) => s + (TRAIT_BY_ID[t]?.pistolTilt ?? 0), 0); L.tilt = clamp(L.tilt + pt, 0, 100); }
        }
        if (res.planted && sideOf(ti) === 'atk') L.credits += 300;
        L.credits = Math.min(9000, L.credits);
        const l = lines.get(p.id); if (l) l.tiltPeak = Math.max(l.tiltPeak, L.tilt);
      }
      if (won) { streak[ti]++; lossStreak[ti] = 0; } else { streak[ti] = 0; lossStreak[ti]++; }
    }
    const clutch = res.clutch ? { id: allIds[res.clutch.p], vs: res.clutch.vs, won: res.clutch.won } : null;
    rounds.push({
      n: rnd, winner: winTeam, atkTeam, reason: res.reason, opening: res.opening,
      kills: res.kills.map((k) => ({ t: k.t, killer: allIds[k.killer], victim: allIds[k.victim], trade: k.trade, first: k.first })),
      planted: res.planted, buy: buys, clutch, timeout: timeoutBy, ...(techPause ? { pause: 'tech' as const } : {}), plays: (atkTeam === 0 ? [res.plays[0], res.plays[1]] : [res.plays[1], res.plays[0]]) as [string | null, string | null], score: [...score] as [number, number], calls: res.calls,
      st: (atkTeam === 0 ? [res.styles[0], res.styles[1]] : [res.styles[1], res.styles[0]]) as [StyleId | null, StyleId | null], site: res.site, fc: Math.round(res.firstContactT * 10) / 10,
      ...(res.clutchP >= 0 ? { clutchT: Math.round(res.clutchT * 10) / 10, clutchMode: res.clutchMode ?? undefined } : {}),
      ...(ctx.log ? { events: res.events, names, ids: allIds, seed } : {}),
    });
    // end conditions
    if (!ot && (score[0] === 13 || score[1] === 13)) break;
    if (ot && Math.abs(score[0] - score[1]) >= 2 && (rnd - 24) % 2 === 0) break;
    if (rnd > 60) break;
  }
  // ratings: kills, survival, assists, first kills, impact; average ~1.0
  const R = rounds.length;
  for (const l of lines.values()) {
    if (!l.rounds) continue;
    const kpr = l.k / l.rounds, dpr = l.d / l.rounds, apr = l.a / l.rounds;
    const imp = (impact.get(l.id) ?? 0) / l.rounds;
    l.rating = Math.max(0.1, 0.42 * (kpr / 0.72) + 0.28 * ((1 - dpr) / 0.3) + 0.1 * (apr / 0.25) + 0.1 * ((l.fk - l.fd) / Math.max(1, l.rounds) * 6 + 1) + 0.1 + imp * 2);
  }
  // key rounds: clutches, big swings, the last round
  const keyScore = rounds.map((r, i) => {
    let s = 0;
    if (r.clutch?.won) s += 3 + r.clutch.vs;
    if (r.buy[r.winner] === 'eco' || r.buy[r.winner] === 'pistol' && r.buy[1 - r.winner] !== 'pistol') s += 2.5;
    if (i === R - 1) s += 2;
    if (r.n === 1 || r.n === 13) s += 1;
    if (r.kills.length >= 9) s += 1;
    const swing = Math.abs(r.score[0] - r.score[1]);
    if (swing <= 1 && r.n > 20) s += 1.5;
    return { i, s };
  }).sort((a, b) => b.s - a.s).slice(0, 3).map((x) => x.i).sort((a, b) => a - b);
  return { map, pickedBy, score, winner: score[0] > score[1] ? 0 : 1, rounds, lines: [...lines.values()], keyRounds: keyScore, comps, firstAtk, tally, perc, playRecs, ...(pl ? { planTally } : {}), blends: [A.style?.blend ?? null, B.style?.blend ?? null] };
}

export function playMatch(A: MatchSide, B: MatchSide, ctx: MatchCtx, hook?: LiveHook): MatchResult {
  const rng = new Rng(`match:${ctx.seed}`);
  const v: MatchResult['veto'] = ctx.fixedMap ? [{ team: null, action: 'decider', map: ctx.fixedMap }] : ctx.vetoPlan ?? veto(A, B, ctx.bo, rng, ctx.pool);
  let order: { map: string; by: 0 | 1 | null }[];
  if (ctx.fixedMap) order = [{ map: ctx.fixedMap, by: null }];
  else if (ctx.bo === 1) order = [{ map: v[v.length - 1].map, by: null }];
  else order = v.filter((x) => x.action !== 'ban').map((x) => ({ map: x.map, by: x.team }));
  const need = Math.ceil(ctx.bo / 2);
  const mapScore: [number, number] = [0, 0];
  const maps: MapResult[] = [];
  let curA = A, curB = B;
  for (let i = 0; i < order.length && mapScore[0] < need && mapScore[1] < need; i++) {
    const firstAtk: 0 | 1 = order[i].by === null ? (rng.chance(0.5) ? 0 : 1) : ((1 - order[i].by!) as 0 | 1);
    // a map specialist comes in for this map only; swapping between maps costs nothing
    const sub = (s: MatchSide): MatchSide => { const x = s.mapSubs?.[order[i].map]; const inP = x && s.bench.find((p) => p.id === x.inId); return x && inP && s.players.some((p) => p.id === x.outId) ? { ...s, players: s.players.map((p) => (p.id === x.outId ? inP : p)), bench: s.bench.map((p) => (p.id === x.inId ? s.players.find((q) => q.id === x.outId)! : p)), iglId: s.iglId === x.outId ? inP.id : s.iglId } : s; };
    const r = playMap(order[i].map, sub(curA), sub(curB), ctx, rng.fork(i), firstAtk, hook, i, order[i].by);
    maps.push(r);
    mapScore[r.winner]++;
    // teams that adapt move toward the style that beats what the opponent just played
    if (r.tally) { curA = adaptSide(curA, r.tally[1]); curB = adaptSide(curB, r.tally[0]); }
  }
  const agg = new Map<string, PlayerLine>();
  for (const mp of maps) for (const l of mp.lines) {
    const a = agg.get(l.id);
    if (!a) { agg.set(l.id, { ...l }); continue; }
    const tot = a.rounds + l.rounds;
    a.rating = (a.rating * a.rounds + l.rating * l.rounds) / Math.max(1, tot);
    a.k += l.k; a.d += l.d; a.a += l.a; a.fk += l.fk; a.fd += l.fd; a.clutches += l.clutches; a.plants += l.plants; a.rounds = tot;
    a.utilThrown += l.utilThrown; a.utilUseful += l.utilUseful; a.multi += l.multi; a.tiltPeak = Math.max(a.tiltPeak, l.tiltPeak);
  }
  const winner: 0 | 1 = mapScore[0] > mapScore[1] ? 0 : 1;
  const winIds = new Set((winner === 0 ? A : B).players.map((p) => p.id).concat((winner === 0 ? A : B).bench.map((p) => p.id)));
  const lines = [...agg.values()];
  const mvp = [...lines].filter((l) => winIds.has(l.id)).sort((a, b) => b.rating - a.rating)[0]?.id ?? lines[0]?.id ?? '';
  return { winner, maps, mapScore, veto: v, mvp, lines };
}
