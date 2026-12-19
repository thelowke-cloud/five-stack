// Stage 1: solo queue. One player, you. Ranked, drills, pick-up games, tryouts, then forming a team.
import { Rng, clamp } from './rng';
import type { World } from './world';
import type { Player, StatKey } from './types';
import { PACING } from './pacing';
import { overall, rankName, rankTier, IMMORTAL3_RR, levelForRR, wageAsk } from './player';
import { playMatch, DEFAULT_ORDERS, type MatchSide, type MatchResult, type MatchCtx } from './match';
import { MAP_IDS } from './maps/maps';
import { feed, moment, nid, rngOf, saveRng, pickIgl, weekStart, quickWeights } from './game';
import { traitNum } from './traits';
import { makeOrgName } from './names';
import type { Org } from './types';

export function regenEnergy(w: World, now: number) {
  const s = w.solo;
  if (s.energy >= PACING.energyMax) { s.energyAt = now; return; }
  const n = Math.floor((now - s.energyAt) / PACING.energyRegenMs);
  if (n > 0) { s.energy = Math.min(PACING.energyMax, s.energy + n); s.energyAt += n * PACING.energyRegenMs; }
  if (s.energy >= PACING.energyMax) s.energyAt = now;
}

export function nextEnergyAt(w: World): number { return w.solo.energyAt + PACING.energyRegenMs; }

function rankedPool(w: World, rr: number, exclude: Set<string>, rng: Rng, n: number): Player[] {
  const pool = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && !exclude.has(p.id));
  const near = pool.sort((a, b) => Math.abs(a.rr - rr) - Math.abs(b.rr - rr)).slice(0, n * 4);
  return rng.shuffle(near).slice(0, n);
}

function soloSide(name: string, players: Player[]): MatchSide {
  const igl = [...players].sort((a, b) => b.stats.comms - a.stats.comms)[0];
  return { orgId: name, name, tag: name.slice(0, 3).toUpperCase(), players, bench: [], iglId: igl.id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.3])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: -2, analyst: 0, coach: 0 };
}

export interface RankedOutcome { matchId: string; win: boolean; rrDelta: number; rating: number; rankBefore: string; rankAfter: string; rankUp: boolean; rankDown: boolean; contact?: string; detail: MatchResult }

export function playRanked(w: World, now: number): RankedOutcome | null {
  const prep = prepareRanked(w, now);
  if (!prep) return null;
  return prep.finish(w.flags.quickSim ? prep.quick() : playMatch(prep.A, prep.B, prep.ctx));
}

/** A ranked game in two halves, so the match itself can be simulated elsewhere (a worker) in between. */
export interface RankedPrep { A: MatchSide; B: MatchSide; ctx: MatchCtx; quick: () => MatchResult; finish: (res: MatchResult) => RankedOutcome }
export function prepareRanked(w: World, now: number): RankedPrep | null {
  regenEnergy(w, now);
  if (w.solo.energy < PACING.rankedEnergy) return null;
  w.solo.energy -= PACING.rankedEnergy;
  const rng = rngOf(w);
  const me = w.players[w.userPlayerId];
  // ranked lobbies pull from the whole player base, including players on ladder teams
  const used = new Set<string>([me.id]);
  const mates = rankedPool(w, me.rr, used, rng, 4); mates.forEach((p) => used.add(p.id));
  const foes = rankedPool(w, me.rr + rng.gauss(0, 40), used, rng, 5);
  if (mates.length < 4 || foes.length < 5) return null;
  // a lobby's level follows the rank: top up stats of pool players drawn far from their own level
  const A = soloSide('Your team', [me, ...mates]), B = soloSide('Enemy team', foes);
  const map = rng.pick(MAP_IDS);
  const id = nid(w, 'rk');
  const ctx: MatchCtx = { bo: 1, stage: 0, lan: false, fixedMap: map, patch: w.patch, seed: `${w.seed}:${id}`, log: true, week: w.week };
  return { A, B, ctx, quick: () => quickRankedResult(w, [me, ...mates], foes, rng), finish: (res) => finishRanked(w, now, res, { rng, me, mates, map, id }) };
}

function finishRanked(w: World, now: number, res: MatchResult, s: { rng: Rng; me: Player; mates: Player[]; map: string; id: string }): RankedOutcome {
  const { rng, me, mates, map, id } = s;
  const win = res.winner === 0;
  const line = res.lines.find((l) => l.id === me.id)!;
  // RR: win or lose, performance moves it, placements swing harder
  const perf = clamp((line.rating - 1) * 22, -12, 14);
  const gainMult = traitNum(me.traits, 'rankedGain');
  const place = w.solo.placementsLeft > 0 ? 2.6 : 1;
  let delta = win ? (21 + perf) * gainMult : -(19 - perf * 0.8);
  // the skill gap pulls rating toward where the player belongs
  const belong = (overall(me.stats) - 14) / 62 * 2400;
  delta += clamp((belong - me.rr) / 40, -8, 8);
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
  // light growth from playing
  for (const k of ['aim', 'sense', 'util', 'clutch', 'comms', 'cons'] as StatKey[]) me.stats[k] = clamp(me.stats[k] + rng.range(0, 0.35) * traitNum(me.traits, 'growth') * (me.potential > overall(me.stats) ? 1 : 0.2), 1, 99);
  const rankBefore = rankName(before), rankAfter = rankName(me.rr);
  const rankUp = rankTier(me.rr) > rankTier(before) || (me.rr >= IMMORTAL3_RR && before < IMMORTAL3_RR);
  const rankDown = rankTier(me.rr) < rankTier(before);
  w.solo.history.push({ at: now, win, rrDelta: delta, rating: line.rating, k: line.k, d: line.d, a: line.a, map });
  if (w.solo.history.length > 60) w.solo.history.shift();
  if (!w.flags.quickSim) w.details[id] = { ...res, at: now, vs: 'ranked', compName: 'Ranked' };
  const keys = Object.keys(w.details); if (keys.length > 30) for (const k of keys.slice(0, keys.length - 30)) delete w.details[k];
  w.solo.lastMatchId = id;
  w.solo.playTimeSec += 95;
  feed(w, win ? 'rankedWin' : 'rankedLoss', { rr: Math.abs(delta), rank: rankAfter, k: line.k, d: line.d, a: line.a, map: map[0].toUpperCase() + map.slice(1) }, { at: now });
  if (w.solo.placementsLeft === 0 && w.solo.rankedGames === PACING.placementGames) { feed(w, 'placementDone', { rank: rankAfter }, { important: true, at: now }); moment(w, 'rankup', rankAfter, 'Placed.'); }
  else if (rankUp) { feed(w, 'rankUp', { rank: rankAfter }, { important: true, at: now }); moment(w, 'rankup', rankAfter, me.rr >= IMMORTAL3_RR && before < IMMORTAL3_RR ? 'Top divisions unlocked.' : 'Ranked up.'); }
  else if (rankDown) feed(w, 'rankDown', { rank: rankAfter }, { at: now });
  if (me.rr >= IMMORTAL3_RR && before < IMMORTAL3_RR) feed(w, 'immortal3', {}, { important: true, at: now });
  // meeting people: a good teammate after a win adds you
  let contact: string | undefined;
  if (win && w.stage === 'solo') {
    const best = res.lines.filter((l) => mates.some((m) => m.id === l.id) && !w.solo.contacts.includes(l.id)).sort((a, b) => b.rating - a.rating)[0];
    if (best && best.rating > 0.95 && rng.chance(0.4 + (line.rating - 1) * 0.6)) { w.solo.contacts.push(best.id); contact = best.id; feed(w, 'contactAdded', { player: w.players[best.id].handle }, { at: now }); }
  }
  saveRng(w, rng);
  return { matchId: id, win, rrDelta: delta, rating: line.rating, rankBefore, rankAfter, rankUp, rankDown, contact, detail: res };
}

/** Balance-bot fast path: the fitted round model instead of the spatial sim. Same RR rules afterwards. */
function quickRankedResult(w: World, mine: Player[], foes: Player[], rng: Rng): MatchResult {
  const f = (ps: Player[]) => ['aim', 'sense', 'util', 'clutch', 'cons', 'comms'].map((k) => ps.reduce((s, p) => s + (p.stats as unknown as Record<string, number>)[k], 0) / ps.length);
  const fa = [...f(mine), Math.max(...mine.map((p) => (p.stats.comms + p.stats.sense) / 2)), 0], fb = [...f(foes), Math.max(...foes.map((p) => (p.stats.comms + p.stats.sense) / 2)), 0];
  const wt = quickWeights((fa[0] + fb[0]) / 2);
  let z = rng.gauss(0, 0.2); for (let i = 0; i < wt.length; i++) z += wt[i] * (fa[i] - fb[i]);
  const p = 1 / (1 + Math.exp(-z));
  let a = 0, b = 0; while (a < 13 && b < 13) { if (rng.chance(p)) a++; else b++; }
  const me = mine[0];
  const lobby = [...mine, ...foes].reduce((s, x) => s + overall(x.stats), 0) / 10;
  const rating = clamp(1 + rng.gauss(0, 0.25) + (overall(me.stats) - lobby) / 35 + (a > b ? 0.06 : -0.06), 0.3, 2.2);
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

export function startTraining(w: World, stat: StatKey, now: number): boolean {
  if (w.solo.trainingUntil > now) return false;
  w.solo.trainingUntil = now + PACING.trainingMs;
  w.solo.trainingStat = stat;
  w.solo.playTimeSec += 20;
  return true;
}

/** Finish a drill if its time is up. Returns the gain for the stat-card animation. */
export function finishTraining(w: World, now: number): { stat: StatKey; gain: number } | null {
  const s = w.solo;
  if (!s.trainingStat || s.trainingUntil > now) return null;
  const me = w.players[w.userPlayerId];
  const rng = rngOf(w);
  const k = s.trainingStat;
  const room = clamp((me.potential - me.stats[k]) / 30, 0.15, 1.2);
  const gain = +(rng.range(0.8, 1.7) * room * traitNum(me.traits, 'growth')).toFixed(1);
  me.stats[k] = clamp(me.stats[k] + gain, 1, 99);
  feed(w, 'trainDone', { stat: DRILLS[k].name, gain }, { at: s.trainingUntil });
  s.trainingStat = null;
  saveRng(w, rng);
  return { stat: k, gain };
}

export function playPug(w: World, now: number): { contact?: string; win: boolean } | null {
  regenEnergy(w, now);
  if (w.solo.energy < PACING.pugEnergy) return null;
  w.solo.energy -= PACING.pugEnergy;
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
  w.solo.playTimeSec += 40;
  saveRng(w, rng);
  return { contact, win };
}

/** Tryouts: from Gold up, low ladder teams invite you. Going gets you a contact from their bench. */
export function maybeTryoutOffer(w: World, rng: Rng) {
  const me = w.players[w.userPlayerId];
  if (w.stage !== 'solo' || me.rr < 900 || w.solo.tryoutOffers.length >= 1 || !rng.chance(0.35)) return;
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
    roster: [me.id, ...chosen.map((p) => p.id)], igl: null, money: 600, fans: 40, rep: 4, tier: 'open', partner: false, circuitPoints: 0, pointsCore: [],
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
  saveRng(w, rng);
  void weekStart; void levelForRR;
  return org;
}
