import { agentFor, styleOfPlan, styleToPlan, PLAY_STYLES, type PlayStyleId } from './styles';
import { belongRrOf } from './level';
// Stage 1: solo queue. One player, you. Ranked, drills, pick-up games, tryouts, then forming a team.
import { Rng, clamp } from './rng';
import type { World } from './world';
import type { Player, StatKey } from './types';
import { PACING } from './pacing';
import { overall, rankName, rankTier, IMMORTAL3_RR, levelForRR, wageAsk, reactOf } from './player';
import { gapFeature, playMatch, DEFAULT_ORDERS, type MatchSide, type MatchResult, type MatchCtx } from './match';
import { MAP_IDS } from './maps/maps';
import { feed, moment, nid, rngOf, saveRng, pickIgl, weekStart, quickWeights, MAP_NOISE, poolOf } from './game';
import { DAY_MS, SOLO_DAILY } from './days';
import { traitNum } from './traits';
import { addTrack, TRACK_POINTS, isOpen, lockReason } from './unlocks';
import { defaultPlan, focusOf, spendFocus, tiltChance, planGrowth, focusEdge, planRatingEdge, applyGains, planLines, learnRep, styleEdge, newTally, planEdge, FOCUS, type MatchPlan, type Gain, type PlanTally } from './plan';
import { makeOrgName } from './names';
import type { Org } from './types';

// There is no energy timer: you can always play. Focus (plan.ts) wears down over a session instead.

function rankedPool(w: World, rr: number, exclude: Set<string>, rng: Rng, n: number): Player[] {
  const pool = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && !exclude.has(p.id));
  const near = pool.sort((a, b) => Math.abs(a.rr - rr) - Math.abs(b.rr - rr)).slice(0, n * 4);
  return rng.shuffle(near).slice(0, n);
}

function soloSide(name: string, players: Player[], chemistry = -2): MatchSide {
  const igl = [...players].sort((a, b) => b.stats.comms - a.stats.comms)[0];
  return { chemistry, orgId: name, name, tag: name.slice(0, 3).toUpperCase(), players, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.3])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, analyst: 0, coach: 0 };
}

export interface RankedOutcome {
  matchId: string; win: boolean; rrDelta: number; rating: number; rankBefore: string; rankAfter: string; rankUp: boolean; rankDown: boolean; contact?: string; detail: MatchResult;
  plan: MatchPlan; played: boolean; gains: Gain[]; planLines: string[]; focusBefore: number; focusAfter: number; tilted: boolean; warmup: number;
}

/** What you choose before a ranked game. Everything is optional: the last plan and a random map otherwise. */
export interface RankedOpts { plan?: MatchPlan; played?: boolean; map?: string; agent?: string; duo?: string; foeShift?: number; style?: PlayStyleId }

/** Ranked lobbies pull from the whole free player base near your RR; the enemy five a little either side. */
function drawLobby(w: World, rng: Rng, foeShift = 0): { mates: string[]; foes: string[] } | null {
  const me = w.players[w.userPlayerId];
  const used = new Set<string>([me.id]);
  const mates = rankedPool(w, me.rr, used, rng, 5); mates.forEach((p) => used.add(p.id));
  const foes = rankedPool(w, me.rr + foeShift + rng.gauss(0, 40), used, rng, 5);
  if (mates.length < 4 || foes.length < 5) return null;
  return { mates: mates.map((p) => p.id), foes: foes.map((p) => p.id) };
}
/** The next lobby: drawn once and kept until you play, so what the plan page shows is what you get. */
export function nextLobby(w: World): { mates: string[]; foes: string[]; map?: string } | null {
  const ok = (id: string) => { const p = w.players[id]; return !!p && !p.retired && !p.contract; };
  const n = w.solo.next;
  if (n && n.mates.length >= 4 && n.foes.length >= 5 && [...n.mates, ...n.foes].every(ok)) return n;
  const rng = rngOf(w);
  const lob = drawLobby(w, rng);
  // round 5b: the map comes with the lobby, as in real ranked (random from the pool, shown before you queue)
  if (lob) w.solo.next = { ...lob, map: rng.pick(poolOf(w)) };
  saveRng(w, rng);
  return w.solo.next ?? null;
}
/** What the plan page shows about the next lobby: its average rank, and how the enemy five compare with you. */
export interface LobbyInfo { avgRr: number; myRr: number; foeRr: number; rank: string; aimGap: number; map?: string }
export function lobbyInfo(w: World): LobbyInfo | null {
  const lob = nextLobby(w);
  if (!lob) return null;
  const me = w.players[w.userPlayerId];
  const all = [...lob.mates, ...lob.foes].map((id) => w.players[id]);
  const foes = lob.foes.map((id) => w.players[id]);
  const avgRr = Math.round(all.reduce((s, p) => s + p.rr, 0) / all.length);
  const foeRr = Math.round(foes.reduce((s, p) => s + p.rr, 0) / foes.length);
  const aimGap = Math.round(foes.reduce((s, p) => s + p.stats.aim, 0) / foes.length - me.stats.aim);
  return { avgRr, myRr: me.rr, foeRr, rank: rankName(avgRr), aimGap, map: lob.map };
}

/** Where a player's stats belong on the ranked ladder (RR). */
/** Where a player's stats belong on the ladder (round 5: the rank-dependent level, level.ts). */
export function belongRr(p: Player): number { return belongRrOf(p); }
/** The pull toward that level, per game: gentle near it, strong far from it. */
export function rankPull(gap: number): number { return clamp(gap / 30 + Math.sign(gap) * Math.max(0, Math.abs(gap) - 80) / 8, -40, 40); }
export function playRanked(w: World, now: number, opts: RankedOpts = {}): RankedOutcome | null {
  const prep = prepareRanked(w, now, opts);
  if (!prep) return null;
  return prep.finish(w.flags.quickSim ? prep.quick() : playMatch(prep.A, prep.B, prep.ctx));
}

/** The plan you would play now: the saved one, else the default for your role. */
export function currentPlan(w: World): MatchPlan {
  const me = w.players[w.userPlayerId];
  return w.solo.plan ?? defaultPlan(me.role);
}

/** A warm-up before queueing: a little focus for a better start. */
export function warmUp(w: World, now: number): boolean {
  if ((w.solo.warmup ?? 0) >= 1) return false;
  spendFocus(w, now, FOCUS.warmup);
  w.solo.warmup = 1;
  w.solo.playTimeSec += 30;
  return true;
}
/** The quick reaction drill: a fast average gives a start bonus for the next game. */
/** The reaction test: your real best of five taps. A fast best gives a small start bonus for the next game (capped
 *  at 2, and at 1 after two false starts); every test also sharpens your player's reaction a little, never past their
 *  hidden floor, less each time in one session. Returns the bonus. */
export const REACT_TEST = { two: 230, one: 300, trainMs: 0.3 };
export function reactionResult(w: World, bestMs: number, falseStarts = 0): number {
  let b = bestMs < REACT_TEST.two ? 2 : bestMs < REACT_TEST.one ? 1 : 0;
  if (falseStarts >= 2) b = Math.min(b, 1);
  w.solo.warmup = Math.max(w.solo.warmup ?? 0, b);
  const me = w.players[w.userPlayerId];
  if (me) {
    me.reactBest = Math.min(me.reactBest ?? 9999, Math.round(bestMs));
    const n = w.solo.reactTests ?? 0;
    me.react = Math.max(me.reactFloor ?? 135, reactOf(me, w.week) - REACT_TEST.trainMs / (1 + n * 0.5));
    w.solo.reactTests = n + 1;
  }
  return b;
}

/** A ranked game in two halves, so the match itself can be simulated elsewhere (a worker) in between. */
export interface RankedPrep { A: MatchSide; B: MatchSide; ctx: MatchCtx; quick: () => MatchResult; finish: (res: MatchResult) => RankedOutcome }
export function prepareRanked(w: World, now: number, opts: RankedOpts = {}): RankedPrep | null {
  const pre = opts.foeShift === undefined ? nextLobby(w) : null;
  const rng = rngOf(w);
  const me = w.players[w.userPlayerId];
  // round 5b: the warm-up is done for you before the first game of the day (at its normal focus cost)
  if (isOpen(w, 'warmup') && (w.solo.dayGames ?? 0) === 0 && (w.solo.warmup ?? 0) < 1 && !w.solo.warmedDay) { warmUp(w, now); w.solo.warmedDay = true; }
  const focus = focusOf(w, now);
  const pool = poolOf(w);
  const map = opts.map && pool.includes(opts.map) ? opts.map : pre?.map && pool.includes(pre.map) ? pre.map : rng.pick(pool);
  // a play style fills the plan, with the sites this map suggests for it (styles.ts)
  const plan = opts.style ? styleToPlan(opts.style, { map }) : opts.plan ?? currentPlan(w);
  w.solo.plan = plan;
  const played = !!opts.played;
  // the lobby drawn ahead (what the plan page showed); a duo partner takes the place of one random mate
  const duo = opts.duo && w.solo.contacts.includes(opts.duo) && w.players[opts.duo] && !w.players[opts.duo].retired ? w.players[opts.duo] : null;
  const lob = pre ?? (opts.foeShift !== undefined ? drawLobby(w, rng, opts.foeShift) : null);
  w.solo.next = undefined;
  if (!lob) return null;
  const foes = lob.foes.map((id) => w.players[id]).filter((p) => p && p.id !== duo?.id);
  const mates = [...(duo ? [duo] : []), ...lob.mates.map((id) => w.players[id]).filter((p) => p && p.id !== duo?.id)].slice(0, 4);
  if (mates.length < 4 || foes.length < 5) return null;
  // how you behave in lobbies changes how a random five plays together; a duo partner helps a little
  const lobby = w.solo.lobby ?? 'quiet';
  const chem = -2 + (duo ? 1 : 0) + (lobby === 'call' ? 1 : lobby === 'flame' ? -1 : 0);
  const A = soloSide('Your team', [me, ...mates], chem), B = soloSide('Enemy team', foes);
  // round 5b: your agent is picked for you (the best fit for your job and the team's comp) unless you chose one
  opts = { ...opts, agent: opts.agent ?? agentFor(me, plan.job, mates).id };
  // a warm-up, the reaction drill, or ending the last session on a win: a better start; low focus can start tilted
  const warm = Math.min(2, (w.solo.warmup ?? 0) + (w.solo.endedOnWin ? 1 : 0));
  const tilted = rng.chance(tiltChance(focus));
  A.plan = { playerId: me.id, plan, focus, warmup: warm, tiltStart: tilted };
  const id = nid(w, 'rk');
  const ctx: MatchCtx = { bo: 1, stage: 0, lan: false, fixedMap: map, patch: w.patch, seed: `${w.seed}:${id}`, log: true, week: w.week, ...(opts.agent ? { forcedAgents: { [me.id]: opts.agent } } : {}) };
  return { A, B, ctx, quick: () => quickRankedResult(w, [me, ...mates], foes, rng, A.plan!, map), finish: (res) => finishRanked(w, now, res, { rng, me, mates, map, id, plan, played, focus, tilted, warm }) };
}

interface FinishCtx { rng: Rng; me: Player; mates: Player[]; map: string; id: string; plan: MatchPlan; played: boolean; focus: number; tilted: boolean; warm: number }
export function finishRanked(w: World, now: number, res: MatchResult, s: FinishCtx): RankedOutcome {
  const { rng, me, mates, map, id, plan, played } = s;
  const win = res.winner === 0;
  const line = res.lines.find((l) => l.id === me.id)!;
  // RR: win or lose, performance moves it, placements swing harder
  const perf = clamp((line.rating - 1) * 22, -12, 14);
  const gainMult = traitNum(me.traits, 'rankedGain');
  const place = w.solo.placementsLeft > 0 ? 2.6 : 1;
  let delta = win ? (21 + perf) * gainMult : -(19 - perf * 0.8);
  // the skill gap pulls rating toward where the player belongs, harder the further off it is (round 5: one tired
  // streak must not bury a player; 300 RR under their level, they climb back within about ten decent games)
  delta += rankPull(belongRr(me) - me.rr);
  delta = Math.round(delta * place);
  const before = me.rr;
  me.rr = Math.max(0, me.rr + delta);
  me.peakRr = Math.max(me.peakRr, me.rr);
  if (w.solo.placementsLeft > 0) w.solo.placementsLeft--;
  w.solo.rankedGames++; if (win) w.solo.wins++;
  me.matches++; me.kills += line.k; me.deaths += line.d;
  me.formHistory.push(+line.rating.toFixed(2)); if (me.formHistory.length > 12) me.formHistory.shift();
  me.form = clamp(me.form * 0.75 + (line.rating - 1) * 8, -10, 10);
  me.fatigue = clamp(me.fatigue + 4, 0, 100);
  void rng;
  // growth follows what the plan had you do; playing it yourself is worth 1.5x
  const tally = res.maps[0]?.planTally ?? quickTally(line, plan, rng);
  const learn = learnRep(w, s.focus);
  const gains = planGrowth(me, plan, tally, played, traitNum(me.traits, 'growth') * (me.potential > overall(me.stats) ? 1 : 0.2) * learn);
  applyGains(me, gains);
  const stId = w.solo.style && w.solo.style !== 'custom' ? w.solo.style : styleOfPlan(plan);
  const lines = planLines(plan, tally, stId ? PLAY_STYLES[stId].name : w.solo.style === 'custom' ? w.solo.custom?.name : undefined);
  spendFocus(w, now, played ? FOCUS.played : FOCUS.ranked);
  w.solo.dayGames = (w.solo.dayGames ?? 0) + 1;
  w.solo.lastWin = win; w.solo.endedOnWin = false; w.solo.warmup = 0; w.solo.autoplay = !played;
  if (played) w.solo.reviewFor = id;
  const lobby = w.solo.lobby ?? 'quiet';
  w.solo.lobbyRep ??= { quiet: 0, call: 0, flame: 0 };
  w.solo.lobbyRep[lobby]++;
  const rankBefore = rankName(before), rankAfter = rankName(me.rr);
  const rankUp = rankTier(me.rr) > rankTier(before) || (me.rr >= IMMORTAL3_RR && before < IMMORTAL3_RR);
  const rankDown = rankTier(me.rr) < rankTier(before);
  w.solo.history.push({ at: now, win, rrDelta: delta, rating: line.rating, k: line.k, d: line.d, a: line.a, map });
  if (w.solo.history.length > 60) w.solo.history.shift();
  if (!w.flags.quickSim) w.details[id] = { ...res, at: now, vs: 'ranked', compName: 'Ranked', growth: { style: stId ?? 'custom', tally, gains, lines, plan, played, focus: [Math.round(s.focus), Math.round(w.solo.focus ?? 0)], tilted: s.tilted, warm: s.warm } };
  const keys = Object.keys(w.details); if (keys.length > 30) for (const k of keys.slice(0, keys.length - 30)) delete w.details[k];
  w.solo.lastMatchId = id;
  w.solo.playTimeSec += played ? PACING.estSec.rankedPlayed : PACING.estSec.rankedAuto;
  feed(w, win ? 'rankedWin' : 'rankedLoss', { rr: Math.abs(delta), rank: rankAfter, k: line.k, d: line.d, a: line.a, map: map[0].toUpperCase() + map.slice(1) }, { at: now });
  if (w.solo.placementsLeft === 0 && w.solo.rankedGames === PACING.placementGames) { feed(w, 'placementDone', { rank: rankAfter }, { important: true, at: now }); moment(w, 'rankup', rankAfter, 'Placed.'); }
  else if (rankUp) { feed(w, 'rankUp', { rank: rankAfter }, { important: true, at: now }); moment(w, 'rankup', rankAfter, me.rr >= IMMORTAL3_RR && before < IMMORTAL3_RR ? 'Top divisions unlocked.' : 'Ranked up.'); }
  else if (rankDown) feed(w, 'rankDown', { rank: rankAfter }, { at: now });
  if (me.rr >= IMMORTAL3_RR && before < IMMORTAL3_RR) feed(w, 'immortal3', {}, { important: true, at: now });
  // meeting people: a good teammate after a win adds you
  let contact: string | undefined;
  if (win && w.stage === 'solo') {
    // who notices you depends on how you behave in lobbies: callers get added by talkers, flamers only by fraggers
    const pool = res.lines.filter((l) => mates.some((m) => m.id === l.id) && !w.solo.contacts.includes(l.id));
    const best = lobby === 'call' ? pool.sort((a, b) => w.players[b.id].stats.comms - w.players[a.id].stats.comms)[0] : pool.sort((a, b) => b.rating - a.rating)[0];
    const chance = 0.4 + (line.rating - 1) * 0.6 + (lobby === 'call' ? 0.15 : lobby === 'flame' ? -0.25 : 0);
    if (best && (lobby !== 'flame' || best.rating > 1.15) && best.rating > 0.95 && rng.chance(chance)) { w.solo.contacts.push(best.id); contact = best.id; feed(w, 'contactAdded', { player: w.players[best.id].handle }, { at: now }); }
  }
  saveRng(w, rng);
  // round 5b: the play styles you have played a game with (Details opens after all four)
  { const st = styleOfPlan(plan); if (st && !(w.solo.stylesSeen ??= []).includes(st)) w.solo.stylesSeen.push(st); }
  addTrack(w, (played ? TRACK_POINTS.rankedPlayed : TRACK_POINTS.ranked) + (win ? TRACK_POINTS.rankedWin : 0) + (rankUp ? TRACK_POINTS.rankUp : 0) + (w.solo.placementsLeft === 0 && w.solo.rankedGames === PACING.placementGames ? TRACK_POINTS.placed : 0), played ? PACING.estSec.rankedPlayed : PACING.estSec.rankedAuto, now);
  return { matchId: id, win, rrDelta: delta, rating: line.rating, rankBefore, rankAfter, rankUp, rankDown, contact, detail: res, plan, played, gains, planLines: lines, focusBefore: Math.round(s.focus), focusAfter: Math.round(w.solo.focus ?? 0), tilted: s.tilted, warmup: s.warm };
}

/** The fast path has no rounds to count: an estimate of the plan tally from the line. */
function quickTally(line: { k: number; d: number; rounds: number; rating: number }, plan: MatchPlan, rng: Rng): PlanTally {
  const t = newTally();
  t.rounds = line.rounds; t.kills = line.k; t.deaths = line.d;
  t.firstKills = Math.round(line.rounds * (plan.job === 'entry' ? 0.16 : 0.08) * line.rating);
  t.firstDeaths = Math.round(line.rounds * (plan.job === 'entry' ? 0.15 : 0.07) / line.rating);
  t.lurkPicks = plan.job === 'lurker' ? Math.round(line.k * 0.3) : 0;
  t.lateLosses = plan.job === 'lurker' ? rng.int(0, 3) : 0;
  t.trades = Math.round(line.k * (plan.job === 'trade' ? 0.3 : 0.15));
  t.utilThrown = line.rounds * 2; t.utilUseful = Math.round(line.rounds * (plan.job === 'support' ? 0.8 : 0.5));
  t.clutchWon = rng.chance(0.3 * line.rating) ? 1 : 0; t.clutchLost = rng.chance(0.4) ? 1 : 0;
  t.plants = plan.priority === 'round' ? rng.int(1, 4) : rng.int(0, 2); t.saves = plan.priority === 'round' ? rng.int(0, 3) : 0;
  t.anchorHolds = plan.job === 'anchor' ? rng.int(1, 5) : 0;
  return t;
}

/** Balance-bot fast path: the fitted round model instead of the spatial sim. Same RR rules afterwards. */
function quickRankedResult(w: World, mine: Player[], foes: Player[], rng: Rng, pl: NonNullable<MatchSide['plan']>, map?: string): MatchResult {
  // focus and the plan: the shifts measured in the full sim (plan.ts PLAN_EDGE), on the logit and on your rating
  const f = (ps: Player[]) => ['aim', 'sense', 'util', 'clutch', 'cons', 'comms'].map((k) => ps.reduce((s, p) => s + (p.stats as unknown as Record<string, number>)[k], 0) / ps.length);
  const quick = (ps: Player[]) => ps.reduce((s, p) => s + (250 - reactOf(p, w.week)) / 2, 0) / ps.length;
  const fa = [...f(mine), Math.max(...mine.map((p) => (p.stats.comms + p.stats.sense) / 2)), 0, quick(mine), 0, 0], fb = [...f(foes), Math.max(...foes.map((p) => (p.stats.comms + p.stats.sense) / 2)), 0, quick(foes), 0, 0];
  const wt = quickWeights((fa[0] + fb[0]) / 2);
  const lobbyD = (foes.reduce((s, p) => s + p.rr, 0) / foes.length - mine[0].rr) / 150;
  // round 5b: a play style uses its measured edge (by the enemy's aim against yours, and the map); custom plans the old one
  const st = styleOfPlan(pl.plan);
  const aimGap = foes.reduce((s, p) => s + p.stats.aim, 0) / foes.length - mine[0].stats.aim;
  let z = rng.gauss(0, MAP_NOISE) + (st ? styleEdge(st, aimGap, map) : planEdge(mine[0], pl.plan, lobbyD)) + focusEdge(pl.focus);
  for (let i = 0; i < wt.length; i++) z += wt[i] * gapFeature(fa[i] - fb[i]);
  const p = 1 / (1 + Math.exp(-z));
  let a = 0, b = 0; while (a < 13 && b < 13) { if (rng.chance(p)) a++; else b++; }
  const me = mine[0];
  const lobby = [...mine, ...foes].reduce((s, x) => s + overall(x.stats), 0) / 10;
  const rating = clamp(1 + rng.gauss(0, 0.25) + (overall(me.stats) - lobby) / 35 + (a > b ? 0.06 : -0.06) + planRatingEdge(pl.plan, pl.focus, pl.warmup), 0.3, 2.2);
  const rounds = a + b;
  const k = Math.round(rounds * 0.72 * rating), d = Math.round(rounds * 0.72 / Math.max(0.6, rating));
  const line = { id: me.id, k, d, a: Math.round(rounds * 0.25), fk: 0, fd: 0, clutches: 0, plants: 0, rating, rounds, utilThrown: 0, utilUseful: 0, multi: 0, tiltPeak: 0, agent: '' };
  return { winner: a > b ? 0 : 1, maps: [], mapScore: [a > b ? 1 : 0, a > b ? 0 : 1], veto: [], mvp: me.id, lines: [line, ...mine.slice(1).map((x) => ({ ...line, id: x.id, rating: clamp(1 + rng.gauss(0, 0.25), 0.3, 2), k: 0, d: 0 }))] };
}

export const DRILLS: Record<StatKey, { name: string; note: string }> = {
  aim: { name: 'Aim trainer', note: 'Flicks and tracking' },
  sense: { name: 'VOD review', note: 'Watching your own deaths' },
  util: { name: 'Lineups', note: 'Custom games, one smoke at a time' },
  clutch: { name: 'Retake drills', note: '1v2s until it stops hurting' },
  comms: { name: 'Calling practice', note: 'Saying less, sooner' },
  cons: { name: 'Routine', note: 'Sleep, warm-up, same time daily' },
};

/** A drill, done now. No timer. It is a change of pace: the first few in a session give a little focus back.
 *  Each drill in one session is worth less than the last; the week's focus stat drills 30% better. */
/** The track id of a stat's drill (aim and game sense are open from the start). */
export function drillId(stat: StatKey): string { return `drill-${stat}`; }
export function drillOpen(w: World, stat: StatKey): boolean { return isOpen(w, drillId(stat)); }
export function drill(w: World, stat: StatKey, now: number): { stat: StatKey; gain: number; focus: number; why: string } {
  const s = w.solo;
  if (!drillOpen(w, stat)) return { stat, gain: 0, focus: 0, why: lockReason(w, drillId(stat)) };
  focusOf(w, now);
  const n = s.drills ?? 0;
  const me = w.players[w.userPlayerId];
  const rng = rngOf(w);
  const room = clamp((me.potential - me.stats[stat]) / 30, 0.15, 1.2);
  const weekly = s.weekFocus === stat ? 1.3 : 1;
  // a drill block costs the same focus as a ranked game; a day of them grows clearly more than a day of ranked,
  // and a day given over to training (no ranked game yet today) gets a little more from each block
  const dedicated = (s.dayGames ?? 0) === 0 ? DRILL_DAY.dedicated : 1;
  const tiredNow = (s.focus ?? 100) < FOCUS.sharpAbove;
  const learn = learnRep(w, s.focus ?? 100);
  const gain = +(rng.range(DRILL_DAY.lo, DRILL_DAY.hi) * room * weekly * dedicated * learn * traitNum(me.traits, 'growth') / (1 + n * DRILL_DAY.fade)).toFixed(2);
  me.stats[stat] = clamp(me.stats[stat] + gain, 1, 99);
  spendFocus(w, now, FOCUS.drill);
  const back = 0;
  s.drills = n + 1; s.dayDrills = (s.dayDrills ?? 0) + 1;
  s.trainingStat = stat; s.trainingUntil = now + DAY_MS;   // "still at the range" for drama cards: the rest of the day
  s.playTimeSec += PACING.estSec.drill;
  feed(w, 'trainDone', { stat: DRILLS[stat].name, gain: +gain.toFixed(1) }, { at: now });
  saveRng(w, rng);
  addTrack(w, TRACK_POINTS.drill, PACING.estSec.drill, now);
  const why = [weekly > 1 ? 'weekly focus' : '', dedicated > 1 ? 'training day' : '', tiredNow ? 'tired, so less sticks' : '', n ? `block ${n + 1} today` : '', room < 0.5 ? 'near your ceiling' : ''].filter(Boolean).join(', ');
  return { stat, gain, focus: back, why };
}
/** Compatibility for the balance scripts: a drill is instant now. */
/** Drill blocks (round 5): sized so a full day of training (eight blocks) is a real alternative to a day of ranked. */
export const DRILL_DAY = { lo: 0.45, hi: 0.75, fade: 0.15, dedicated: 1.15 };
export function startTraining(w: World, stat: StatKey, now: number): boolean { drill(w, stat, now); return true; }

export function playPug(w: World, now: number): { contact?: string; win: boolean } | null {
  spendFocus(w, now, FOCUS.pug);
  const rng = rngOf(w);
  const me = w.players[w.userPlayerId];
  const used = new Set<string>([me.id, ...w.solo.contacts]);
  const others = rankedPool(w, me.rr + 150, used, rng, 9);
  const mean = others.reduce((s, p) => s + overall(p.stats), 0) / Math.max(1, others.length);
  const win = rng.chance(clamp(0.5 + (overall(me.stats) - mean) / 40, 0.2, 0.8));
  let contact: string | undefined;
  // PUGs are where you meet people: the one who talked most adds you
  const talker = others.slice(0, 4).sort((a, b) => b.stats.comms - a.stats.comms)[0];
  if (talker && rng.chance(0.55)) { w.solo.contacts.push(talker.id); contact = talker.id; feed(w, 'contactAdded', { player: talker.handle }, { at: now }); }
  feed(w, 'pugPlayed', { player: talker?.handle ?? 'someone', result: win ? 'won' : 'lost' }, { at: now });
  me.stats.comms = clamp(me.stats.comms + rng.range(0.1, 0.5), 1, 99);
  w.solo.playTimeSec += PACING.estSec.pug;
  addTrack(w, TRACK_POINTS.pug, PACING.estSec.pug, now);
  saveRng(w, rng);
  return { contact, win };
}

/** Tryouts: from Gold up, low ladder teams invite you. Going gets you a contact from their bench. */
export function maybeTryoutOffer(w: World, rng: Rng) {
  const me = w.players[w.userPlayerId];
  const rep = w.solo.lobbyRep; const callers = rep ? rep.call / Math.max(1, rep.call + rep.quiet + rep.flame) : 0;
  const flamers = rep ? rep.flame / Math.max(1, rep.call + rep.quiet + rep.flame) : 0;
  // teams notice shot-callers and steer clear of flamers
  if (w.stage !== 'solo' || me.rr < 900 || w.solo.tryoutOffers.length >= 1 || !rng.chance(0.35 * (1 + callers * 0.5 - flamers * 0.6))) return;
  const orgs = Object.values(w.orgs).filter((o) => ['open', 'intermediate', 'advanced', 'amateur'].includes(o.tier) && !o.isRival);
  const o = rng.pick(orgs);
  if (o) w.solo.tryoutOffers.push(o.id);
}

export function attendTryout(w: World, orgId: string, now: number): string | null {
  const o = w.orgs[orgId];
  w.solo.tryoutOffers = w.solo.tryoutOffers.filter((x) => x !== orgId);
  if (!o) return null;
  const rng = rngOf(w);
  // you don't get the spot, but their sixth man wants out and has your number now
  const benchP = o.roster.slice(5).map((id) => w.players[id]).find(Boolean);
  let pid: string | null = null;
  if (benchP) {
    o.roster = o.roster.filter((x) => x !== benchP.id); benchP.contract = null; pid = benchP.id;
  } else {
    const fa = rankedPool(w, w.players[w.userPlayerId].rr, new Set(w.solo.contacts), rng, 1)[0];
    pid = fa?.id ?? null;
  }
  if (pid && !w.solo.contacts.includes(pid)) w.solo.contacts.push(pid);
  feed(w, 'tryoutDone', { org: o.name, player: pid ? w.players[pid].handle : 'nobody' }, { at: now, important: true });
  w.solo.playTimeSec += 60;
  saveRng(w, rng);
  addTrack(w, TRACK_POINTS.tryout, 60, now);
  return pid;
}

export const FORM_RR = 1200; // Platinum 1
export function canFormTeam(w: World): boolean {
  return w.stage === 'solo' && w.players[w.userPlayerId].peakRr >= FORM_RR && w.solo.contacts.filter((id) => { const p = w.players[id]; return p && !p.contract && !p.retired; }).length >= PACING.contactsToForm;
}

/** Form your own team with four contacts. You become player-captain; the team enters the Open ladder. */
export function formTeam(w: World, name: string, tag: string, picks: string[], now: number): Org | null {
  const chosen = picks.map((id) => w.players[id]).filter((p) => p && !p.contract && !p.retired).slice(0, 4);
  if (chosen.length < 4 || w.stage !== 'solo') return null;
  const rng = rngOf(w);
  const taken = new Set(w.takenOrgNames);
  const auto = makeOrgName(rng, taken);
  const id = nid(w, 'o');
  const me = w.players[w.userPlayerId];
  const org: Org = {
    id, name: name.trim() || auto.name, tag: (tag.trim() || auto.tag).toUpperCase().slice(0, 4), color: '#C8F250', isUser: true, owner: me.handle,
    roster: [me.id, ...chosen.map((p) => p.id)], igl: null, money: 600 + Math.max(0, Math.round(w.solo.cash ?? SOLO_DAILY.start)), fans: 40, rep: 4, tier: 'open', partner: false, circuitPoints: 0, pointsCore: [],
    style: 'balanced', wageBudget: 0, history: [], trophies: [], mapPrefs: Object.fromEntries(MAP_IDS.map((m) => [m, 0.3])), staff: [], facilities: {},
  };
  taken.add(org.name); w.takenOrgNames = [...taken];
  w.orgs[id] = org;
  for (const p of [me, ...chosen]) {
    p.contract = { orgId: id, wage: p.isUser ? 0 : 0, untilWeek: w.week + 70, buyout: Math.round(wageAsk(p, w.week) * 4) };
    p.joinedWeek = w.week;
    for (const q of [me, ...chosen]) if (q !== p && !p.friends.includes(q.id)) p.friends.push(q.id);
  }
  org.igl = pickIgl(w, org);
  w.userOrgId = id;
  w.stage = 'captain';
  w.solo.formedAt = now;
  // straight into Open: the weakest Open team drops to the unranked pool; the rival comes in too
  const open = Object.values(w.orgs).filter((o) => o.tier === 'open' && !o.isUser);
  const rival = w.orgs[w.rivalOrgId];
  const drop = open.filter((o) => !o.isRival).sort((a, b) => a.rep - b.rep).slice(0, rival && rival.tier === 'amateur' ? 2 : 1);
  for (const o of drop) o.tier = 'amateur';
  if (rival && rival.tier === 'amateur') rival.tier = 'open';
  // join the running split if it is still in week one, otherwise wait for the next one
  const split = Object.values(w.comps).find((c) => c.kind === 'ladder' && c.tier === 'open' && !c.parent && !c.done);
  if (split && w.week === split.startWeek && drop[0] && split.table?.[drop[0].id] && split.matchIds.every((mid) => !w.matches[mid].played)) {
    // swap the dropped team's fixtures to the user
    for (const mid of split.matchIds) { const m = w.matches[mid]; if (m.a === drop[0].id) m.a = id; if (m.b === drop[0].id) m.b = id; }
    split.teams = split.teams.map((t) => (t === drop[0].id ? id : t));
    split.table[id] = { ...split.table[drop[0].id], org: id };
    delete split.table[drop[0].id];
  }
  feed(w, 'teamFormed', { org: org.name }, { important: true, at: now });
  moment(w, 'stage', org.name, 'Player-captain. The ladder starts at Open.');
  addTrack(w, TRACK_POINTS.teamFormed, 0, now);
  saveRng(w, rng);
  void weekStart; void levelForRR;
  return org;
}

// ------------------------------------------------------------------------------- post-game review
export interface ReviewPick { kind: 'death' | 'clutch' | 'call'; ri: number; label: string; stat: StatKey; why: string }
/** What you can review after a game you played: a death, a lost clutch, or a round your side's call worked. */
export function reviewOptions(w: World, id: string): ReviewPick[] {
  const d = w.details[id]; const me = w.userPlayerId;
  const mp = d?.maps[0]; if (!mp) return [];
  const out: ReviewPick[] = [];
  const name = (pid: string) => w.players[pid]?.handle ?? 'someone';
  mp.rounds.forEach((r, ri) => {
    const death = r.kills.find((k) => k.victim === me);
    if (death && out.filter((x) => x.kind === 'death').length < 3) out.push({ kind: 'death', ri, label: `R${r.n}: ${death.first ? 'first death' : 'died'} to ${name(death.killer)}`, stat: 'sense', why: `Where ${name(death.killer)} was holding` });
    if (r.clutch?.id === me && !r.clutch.won) out.push({ kind: 'clutch', ri, label: `R${r.n}: lost a 1v${r.clutch.vs}`, stat: 'clutch', why: `The 1v${r.clutch.vs} in round ${r.n}` });
    if (r.atkTeam === 0 && r.winner === 0 && r.site && out.filter((x) => x.kind === 'call').length < 2) out.push({ kind: 'call', ri, label: `R${r.n}: the ${r.site} hit worked`, stat: 'comms', why: `Why the ${r.site} call worked` });
  });
  return out.slice(0, 7);
}
export function applyReview(w: World, id: string, pick: ReviewPick, now: number): Gain | null {
  if (w.solo.reviewFor !== id) return null;
  const me = w.players[w.userPlayerId];
  const room = clamp((me.potential - me.stats[pick.stat]) / 30, 0.15, 1.2);
  const gain = +((pick.kind === 'clutch' ? 0.4 : pick.kind === 'death' ? 0.3 : 0.25) * room * traitNum(me.traits, 'growth')).toFixed(2);
  me.stats[pick.stat] = clamp(me.stats[pick.stat] + gain, 1, 99);
  w.solo.reviewFor = undefined;
  w.solo.playTimeSec += PACING.estSec.review;
  addTrack(w, TRACK_POINTS.review, PACING.estSec.review, now);
  return { stat: pick.stat, gain, why: pick.why };
}
