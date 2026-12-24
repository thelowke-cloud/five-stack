// Balance bot: plays whole careers headless, day by day on the game calendar, with four recruiting policies.
// Usage: npm run balance -- [careersPerPolicy] [gameDays] [full]   (a season is 392 days)
//   BOT_SOLO=1: solo choice and mode policies; BOT_REST=1: the four rest policies (cautious, balanced, grinder, queue)
//   full = use the spatial sim for the user's own matches (slow; used for a validation sample)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createWorld, advance, playMatchRec, userOrg, tierIndex, involvesUser, nextUserMatch, startQuickCup } from '../src/engine/game';
import { idleOffer } from '../src/engine/ladder';
import { canFormTeam, formTeam, FORM_RR } from '../src/engine/solo';
import { soloSession, type Choice, type Mode, type Rest, RESTS } from './bot-solo';
import { dayOf, morningOf } from '../src/engine/days';
import { pendingToday } from '../src/engine/sleep';
import { PACING } from '../src/engine/pacing';
import { belongRr } from '../src/engine/solo';
import { trackOf } from '../src/engine/unlocks';
import { resolveCard } from '../src/engine/drama';
import { overall, marketValue, rankName, ageOf } from '../src/engine/player';
import { offerContract, askingWage, releaseFromUser, setLineup } from '../src/engine/roster';
import { playOf, sideStyle, userEstimate, unreviewed, reviewedRecs, usePrep, prepState, startersOf } from '../src/engine/playbook';
import { estBlend, mainStyle, pure, setBlend, BEATEN_BY, STYLE_IDS, type StyleBlend } from '../src/engine/style';
import { bizOf, wageBill, rosterLock, dropBlocked, startDrop } from '../src/engine/business';
import { sendScout } from '../src/engine/scouting';
import { REGIONS } from '../src/engine/names';
import { retire } from '../src/engine/career';
import { HOUR, MIN } from '../src/engine/clock';
import { Rng } from '../src/engine/rng';
import type { World } from '../src/engine/world';
import type { Player, Role } from '../src/engine/types';

export type Policy = 'aim' | 'balanced' | 'deep' | 'stars';
export const POLICIES: Policy[] = ['aim', 'balanced', 'deep', 'stars'];
export const TIERS = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit', 'partner'] as const;

export interface CareerResult {
  policy: Policy; seed: string;
  soloPlayMin: number; soloRealH: number; rankedGames: number;
  reachedDay: Record<string, number>;     // tier -> day first reached
  finalTier: string; failed: boolean; stuckAt: string | null;
  money: number[];                       // money at each day
  income: Record<string, number>;
  retiredDay: number | null;
  peakRank: string;
  wonAt: Record<string, number>;         // matches won per tier
  playedAt: Record<string, number>;
  maxGapH: number;                       // round 5: longest gap in days between own matches (team stage)
  gapsOver4: number; gaps: number;       // gaps over 4 days
  rest: Rest;
  rrDay: number[]; gapDay: number[];     // RR and (level - RR) at the end of each day
  ageAt: Record<string, number>;         // age when each tier was first reached
  playMinAt: Record<string, number>;     // active play minutes when each tier was first reached
  optMinAt: Record<string, number>;      // of which optional ranked by the captain
  activeDays: number; quietDays: number;
  dayMin: number[]; dayKind: string[];  // minutes of play each day, and the day's kind (s solo, m own match, q quiet)
  quickCups: number;
  biz: { signed: number; met: number; missed: number; dropped: number; backedWeeks: number; weeks: number; drops: number; locked: number };   // round 6
  choice: Choice; mode: Mode;
  unlockPlayMin: number[];               // active play minutes at each unlock
  totalPlayMin: number;
  soloGrowthPerGame: number;             // own overall gained per ranked game in solo queue
  soloDays: number | null;
  plat: { games: number; playMin: number; days: number } | null;   // first reached the rank that lets you form a team
}

function score(p: Player, policy: Policy): number {
  const s = p.stats;
  switch (policy) {
    case 'aim': return s.aim * 2 + s.clutch * 0.3;
    case 'balanced': return overall(s) + (s.comms + s.sense) * 0.08;
    case 'deep': return overall(s) + s.cons * 0.25 - 0; // reliable, valued per dollar below
    case 'stars': return marketValue(s) + (p.potential - overall(s)) * 0.2;
  }
}

/** Weekly wage the org can sustain: recent income plus a slice of the bank. */
function wageBudget(w: World): number {
  const o = userOrg(w)!;
  const weeks = Math.max(8, w.week - Math.floor(((w.solo.formedAt ?? w.now) - w.epoch) / (3 * HOUR)));
  const inc = w.stats.incomeBySource;
  const income = (inc.prize + inc.sponsor + inc.merch + inc.stipend + inc.backer + inc.cut + inc.shares + inc.content) / weeks;
  return Math.max(0, income * 0.7 + o.money / 60);
}

/** One check-in of roster work for a policy. */
function manage(w: World, policy: Policy, rng: Rng, now: number) {
  const o = userOrg(w); if (!o) return;
  const budget = wageBudget(w);
  const roster = () => o.roster.map((id) => w.players[id]).filter(Boolean);
  const wages = () => roster().reduce((s, p) => s + (p.contract?.wage ?? 0), 0);
  const target = policy === 'deep' ? 8 : 6;
  const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser);
  const ask = (p: Player) => askingWage(w, p.id);
  const roles = (ps: Player[]) => new Set(ps.slice(0, 5).map((x) => x.role));
  const v = (p: Player): number => {
    const s = p.stats;
    switch (policy) {
      case 'aim': return s.aim;
      case 'balanced': return overall(s) + (roles(roster()).has(p.role) ? 0 : 6) + Math.max(0, (s.comms + s.sense) / 2 - 60) * 0.3;
      case 'deep': return overall(s) + s.cons * 0.25 - 3 * Math.log(Math.max(20, ask(p)));
      case 'stars': return marketValue(s);
    }
  };
  // stars: the top two get most of the budget, the rest are cheap
  const capFor = (p: Player, slotIsStar: boolean) => policy === 'stars' ? (slotIsStar ? budget * 0.35 : budget * 0.08) : policy === 'deep' ? budget / 8 : budget / 6;
  const cands = fa.map((p) => ({ p, v: v(p), a: ask(p) })).sort((a, b) => b.v - a.v).slice(0, 60);
  for (let step = 0; step < 2; step++) {
    const ps = roster().filter((x) => !x.isUser);
    const ranked = [...ps].sort((a, b) => v(b) - v(a));
    const stars = new Set(policy === 'stars' ? ranked.slice(0, 2).map((x) => x.id) : []);
    const weakest = [...ps].sort((a, b) => v(a) - v(b))[0];
    for (const c of cands) {
      if (c.p.contract) continue;
      const starSlot = policy === 'stars' && (stars.size < 2 || (weakest && stars.has(weakest.id)) || c.v > Math.min(...ranked.slice(0, 2).map(v)));
      if (c.a > capFor(c.p, starSlot) * 1.15) continue;
      if (o.roster.length < target) {
        if (wages() + c.a <= budget && offerContract(w, c.p.id, c.a).ok) break;
        continue;
      }
      const releaseCost = weakest?.contract ? Math.max(0, weakest.contract.untilWeek - w.week) * weakest.contract.wage * 0.25 : 0;
      const eligibleOk = tierIndex(o.tier) < 3 || c.p.peakRr >= 2300 || c.p.peakDiv >= 3;
      if (weakest && eligibleOk && c.v > v(weakest) + 3 && o.money > releaseCost + c.a * 10 && wages() - (weakest.contract?.wage ?? 0) + c.a <= budget) {
        if (offerContract(w, c.p.id, c.a).ok) { releaseFromUser(w, weakest.id); break; }
      }
    }
  }
  // in the red: swap the highest-paid non-user starter for the cheapest decent free agent
  if (o.money < roster().reduce((t, p) => t + (p.contract?.wage ?? 0), 0) * 3) {
    const dear = roster().filter((x) => !x.isUser).sort((a, b) => (b.contract?.wage ?? 0) - (a.contract?.wage ?? 0))[0];
    const cheap = fa.filter((p) => ask(p) < (dear?.contract?.wage ?? 0) * 0.4).sort((a, b) => overall(b.stats) - overall(a.stats))[0];
    if (dear && cheap && offerContract(w, cheap.id, ask(cheap)).ok) releaseFromUser(w, dear.id);
  }
  // over budget: let the most expensive bench player go
  while (wages() > budget * 1.3 && o.roster.length > 5) {
    const bench = roster().slice(5).filter((x) => !x.isUser).sort((a, b) => (b.contract?.wage ?? 0) - (a.contract?.wage ?? 0))[0];
    if (!bench) break; releaseFromUser(w, bench.id);
  }
  // lineup: best five by the policy's measure, tired players rest (deep rotates hardest)
  const order = roster().sort((a, b) => (b.isUser ? 1e6 : v(b) * 10 - b.fatigue * (policy === 'deep' ? 0.4 : 0.05)) - (a.isUser ? 1e6 : v(a) * 10 - a.fatigue * (policy === 'deep' ? 0.4 : 0.05)));
  setLineup(w, order.map((p) => p.id));
  playbook(w, policy);
  const usable = w.stage === 'owner' ? w.scouts : w.scouts.slice(0, 1);
  for (const s of usable) if (!s.trip) sendScout(w, s.id, rng.pick(REGIONS).id, now);
  for (const pr of w.prospects.filter((x) => x.status === 'open')) {
    const p = w.players[pr.playerId];
    if (!p || p.contract || o.roster.length >= 8) continue;
    if ((pr.potHi >= 4 || v(p) > Math.min(...roster().map(v))) && wages() + pr.askWage <= budget) offerContract(w, p.id, pr.askWage);
  }
}

/** Style-aware play: each policy keeps a book that suits how it recruits, reviews the next opponent
 *  and spends the rest of its prep slots practising or resting. Balanced and stars counter-pick when
 *  a review shows the opponent clearly. */
const POLICY_STYLE: Record<Policy, StyleBlend | 'fit'> = { aim: pure('tempo'), deep: pure('structure'), balanced: pure('reads'), stars: 'fit' };
function playbook(w: World, policy: Policy) {
  const o = userOrg(w); if (!o) return;
  const ps = playOf(w, o);
  const nm = nextUserMatch(w);
  const oppId = nm ? (nm.a === o.id ? nm.b : nm.a) : null;
  // prep slots: review first (up to six maps), then practise, rest when tired
  if (nm && oppId) {
    for (let guard = 0; guard < 2 && prepState(w, nm.id).left > 0; guard++) {
      const tired = startersOf(w, o).some((p) => p.fatigue > 55);
      const a = unreviewed(w, oppId).length && reviewedRecs(w, oppId).length < 6 ? 'review' : tired ? 'rest' : 'practice';
      usePrep(w, nm.id, oppId, a);
    }
  }
  const want = POLICY_STYLE[policy];
  let target: StyleBlend;
  if (want === 'fit') {
    const { q } = sideStyle(w, o, startersOf(w, o));
    target = pure(STYLE_IDS.reduce((a, k) => (q[k] > q[a] ? k : a), 'tempo' as keyof StyleBlend));
    const e = oppId ? userEstimate(w, oppId) : null;
    if (e && e.games >= 3) { const eb = estBlend(e); const m = mainStyle(eb); if (eb[m] >= 0.55) target = pure(BEATEN_BY[m]); }
  } else target = want;
  if (STYLE_IDS.some((k) => Math.abs(target[k] - ps.blend[k]) > 0.05)) setBlend(ps, target);
}

/** Round 6: the business side of a check-in, once a week. */
const SHARE = process.env.BOT_SHARE ? +process.env.BOT_SHARE : null, CONTENT_LV = +(process.env.BOT_CONTENT ?? 0);
let bizSeen = -1, lastBacker: import('../src/engine/business').Backer | null = null;
function business(w: World, res: CareerResult) {
  const o = userOrg(w); if (!o || bizSeen === w.week) return;
  bizSeen = w.week;
  const b = bizOf(w), r = res.biz;
  r.weeks++;
  if (SHARE !== null) b.share = SHARE;
  b.content = CONTENT_LV as 0;
  if (rosterLock(w)) r.locked++;
  if (lastBacker && b.backer !== lastBacker) { r.met += lastBacker.met; r.missed += lastBacker.missed; if (lastBacker.trust <= 0) r.dropped++; }
  lastBacker = b.backer;
  if (b.backer) r.backedWeeks++;
  if (!dropBlocked(w) && o.money > 2000 && startDrop(w, 'medium').ok) r.drops++;
}

export function runCareer(policy: Policy, seed: string, days: number, full: boolean, choice: Choice = 'sensible', mode: Mode = 'auto', rest: Rest = 'balanced'): CareerResult {
  // Round 5: the bot lives in game days. Each day it plays (a solo session on the day's focus, or a team-stage check-in),
  // plays every match of its own that falls today, then sleeps to the next morning. Nothing reads real time.
  const t0 = 1_700_000_000_000;
  const w = createWorld(seed, t0, 'bot');
  (globalThis as any).__W = w;
  if (!full) w.flags.quickSim = 1;
  const rng = new Rng(`bot:${seed}`);
  const start = w.now;
  bizSeen = -1; lastBacker = null;
  const res: CareerResult = { policy, seed, soloPlayMin: 0, soloRealH: 0, rankedGames: 0, reachedDay: {}, finalTier: 'solo', failed: false, stuckAt: null, money: [], income: {}, retiredDay: null, peakRank: '', wonAt: {}, playedAt: {}, maxGapH: 0, gapsOver4: 0, gaps: 0, quickCups: 0, biz: { signed: 0, met: 0, missed: 0, dropped: 0, backedWeeks: 0, weeks: 0, drops: 0, locked: 0 }, choice, mode, unlockPlayMin: [], totalPlayMin: 0, soloGrowthPerGame: 0, soloDays: null, plat: null, rest, rrDay: [], gapDay: [], ageAt: {}, playMinAt: {}, activeDays: 0, quietDays: 0, dayMin: [], dayKind: [], optMinAt: {} };
  const day = () => dayOf(w) - dayOf(w, start);
  const me = w.players[w.userPlayerId];
  const mark = (t: string) => { if (res.reachedDay[t] === undefined) { res.reachedDay[t] = day(); res.ageAt[t] = +ageOf(me, w.week).toFixed(2); res.playMinAt[t] = +(trackOf(w).playSec / 60).toFixed(1); res.optMinAt[t] = +(optSec / 60).toFixed(1); } };
  const ovr0 = overall(me.stats);
  let optSec = 0;   // optional ranked the captain queues on days without a match (counted apart from team play)
  while (day() < days) {
    const play0 = trackOf(w).playSec, opt0 = optSec;
    if (w.stage === 'solo') {
      const s = soloSession(w, w.now, rng, choice, mode, { rest });
      if (!res.plat && me.peakRr >= FORM_RR) res.plat = { games: w.solo.rankedGames, playMin: +(w.solo.playTimeSec / 60).toFixed(1), days: day() };
      if (canFormTeam(w)) {
        const picks = w.solo.contacts.map((id) => w.players[id]).filter((p) => p && !p.contract).sort((a, b) => score(b, policy) - score(a, policy)).slice(0, 4).map((p) => p.id);
        if (formTeam(w, `Bot ${policy}`, 'BOT', picks, w.now)) { res.soloPlayMin = w.solo.playTimeSec / 60; res.soloRealH = 0; res.rankedGames = w.solo.rankedGames; res.soloGrowthPerGame = (overall(me.stats) - ovr0) / Math.max(1, w.solo.rankedGames); res.soloDays = day(); mark('open'); }
      }
      void s;
    } else {
      // the captain still queues a few games on a day with no match of their own
      if (w.stage === 'captain' && me.peakRr < 2300 && !pendingToday(w)) { const p0 = trackOf(w).playSec; soloSession(w, w.now, rng, choice, mode, { captain: true, rest }); optSec += trackOf(w).playSec - p0; }
      manage(w, policy, rng, w.now);
      trackOf(w).playSec += PACING.estSec.checkIn;     // a team-stage check-in: agenda, lineup, cards, news
      if (idleOffer(w, w.now) && startQuickCup(w, w.now)) res.quickCups++;
    }
    business(w, res);
    for (const c of [...w.cards]) {
      // round 6: BOT_BACKER=never|always|poor (default: sign when there is less than ten weeks of wages in the bank)
      if (c.key === 'backerOffer') {
        const how = process.env.BOT_BACKER ?? 'poor', oo = userOrg(w)!;
        const sign = how === 'always' || (how === 'poor' && oo.money < Math.max(3000, wageBill(w) * 10));
        if (sign) res.biz.signed++;
        resolveCard(w, c.id, sign ? 0 : 1); continue;
      }
      if (c.key === 'retire') { retire(w, true); w.cards = w.cards.filter((x) => x !== c); continue; }
      // a sensible default: take the option with the best morale effect and no money loss we cannot afford
      const best = c.choices.map((ch, i) => ({ i, s: ch.effects.reduce((s, e) => s + (e.k === 'money' && (userOrg(w)?.money ?? 0) + e.v < 0 ? -50 : e.k.includes('orale') || e.k === 'chem' ? e.v : e.k === 'wage' ? -e.v / 20 : 0), 0) + (ch.action === 'sell' ? -5 : 0) })).sort((a, b) => b.s - a.s)[0];
      resolveCard(w, c.id, best?.i ?? 0);
    }
    // today's own matches: played (Autopilot, or watched in Play-it mode), then sleep to the next morning
    const next = morningOf(w, dayOf(w) + 1);
    for (let guard = 0; guard < 20; guard++) {
      const r = advance(w, next, {});
      for (const m of r.held) { const big = m.key && /^(grand |upper |lower )?final$/i.test(m.label); playMatchRec(w, m); trackOf(w).playSec += (mode === 'play' || big) ? PACING.estSec.matchPlayed : PACING.estSec.matchAuto; }   // key matches (finals) are watched
      if (!r.held.length) break;
    }
    w.now = Math.max(w.now, next);
    const dayPlay = trackOf(w).playSec - play0;
    const dayOpt = optSec - opt0;
    if (dayPlay > 120) res.activeDays++; else res.quietDays++;
    res.dayMin.push(+((dayPlay - dayOpt) / 60).toFixed(2)); res.dayKind.push(w.stage === 'solo' ? 's' : Object.values(w.matches).some((m) => m.played && involvesUser(w, m) && dayOf(w, m.at) === dayOf(w) - 1) ? 'm' : 'q');
    res.rrDay.push(Math.round(me.rr)); res.gapDay.push(Math.round(belongRr(me) - me.rr));
    const o = userOrg(w);
    if (o) {
      if (o.partner) mark('partner');
      const t = o.tier === 'amateur' ? 'open' : o.tier;
      mark(t);
      if (t === 'circuit' || Object.values(w.comps).some((c) => ['kickoff', 'cup', 'masters', 'champions'].includes(c.kind) && c.teams.includes(o.id))) mark('circuit');
    }
    res.money.push(o ? Math.round(o.money) : Math.round(w.solo.cash ?? 0));
    if (w.failed) { res.failed = true; break; }
  }
  const lb = lastBacker as import('../src/engine/business').Backer | null;
  if (lb) { res.biz.met += lb.met; res.biz.missed += lb.missed; }
  const o = userOrg(w);
  res.finalTier = o ? (o.partner ? 'partner' : o.tier) : 'solo';
  res.income = { ...w.stats.incomeBySource };
  res.retiredDay = w.retiredAt ? dayOf(w, w.retiredAt) - dayOf(w, start) : null;
  res.peakRank = rankName(me.peakRr);
  const tr = trackOf(w);
  res.unlockPlayMin = tr.log.map((l) => +(l.play / 60).toFixed(1));
  res.totalPlayMin = +(tr.playSec / 60).toFixed(1);
  // stuck: no new tier in the last 7 days
  const lastTierDay = Math.max(0, ...Object.values(res.reachedDay));
  if (!res.reachedDay.partner && day() - lastTierDay > 7) res.stuckAt = res.finalTier;
  for (const m of Object.values(w.matches)) if (m.played && involvesUser(w, m)) {
    const c = w.comps[m.compId]; const t = c?.tier ?? '?';
    res.playedAt[t] = (res.playedAt[t] ?? 0) + 1; if (m.winner === w.userOrgId) res.wonAt[t] = (res.wonAt[t] ?? 0) + 1;
  }
  // gaps between the player's matches, in days (team stage)
  const times = Object.values(w.matches).filter((m) => m.played && involvesUser(w, m)).map((m) => dayOf(w, m.at)).sort((a, b) => a - b);
  for (let i = 1; i < times.length; i++) { const g = times[i] - times[i - 1]; res.gaps++; if (g > 4) res.gapsOver4++; res.maxGapH = Math.max(res.maxGapH, g); }
  void tierIndex; void ageOf; void MIN;
  return res;
}

// ------------------------------------------------------------------ parallel driver
if (!isMainThread) {
  const { jobs, days, full } = workerData as { jobs: { policy: Policy; seed: string; choice?: Choice; mode?: Mode; rest?: Rest }[]; days: number; full: boolean };
  for (const j of jobs) {
    try { parentPort!.postMessage({ ok: runCareer(j.policy, j.seed, days, full, j.choice, j.mode, j.rest) }); }
    catch (e) { parentPort!.postMessage({ err: `${j.policy}/${j.seed}: ${(e as Error).stack}` }); }
  }
} else if (process.env.BALANCE_MAIN !== '0') {
  const n = +(process.argv[2] ?? 50);
  const days = +(process.argv[3] ?? 392 * 3);
  const full = process.argv[4] === 'full';
  const out = process.argv[5] ?? `scratch/balance-${full ? 'full' : 'quick'}-${n}.json`;
  // BOT_SOLO=1: every solo-choice policy and mode with the balanced recruiter, instead of the four recruiters
  const jobs: { policy: Policy; seed: string; choice?: Choice; mode?: Mode; rest?: Rest }[] = process.env.BOT_REST
    ? RESTS.flatMap((rest) => Array.from({ length: n }, (_, i) => ({ policy: 'balanced' as Policy, seed: `c${i}`, choice: 'sensible' as Choice, mode: 'auto' as Mode, rest })))
    : process.env.BOT_SOLO
    ? (['random', 'sensible', 'expert'] as Choice[]).flatMap((choice) => (['auto', 'play'] as Mode[]).flatMap((mode) => Array.from({ length: n }, (_, i) => ({ policy: 'balanced' as Policy, seed: `c${i}`, choice, mode }))))
    : POLICIES.flatMap((policy) => Array.from({ length: n }, (_, i) => ({ policy, seed: `c${i}` })));
  const nw = Math.max(1, Math.min(cpus().length, +(process.env.BALANCE_WORKERS ?? 4)));
  const chunks: typeof jobs[] = Array.from({ length: nw }, () => []);
  jobs.forEach((j, i) => chunks[i % nw].push(j));
  const results: CareerResult[] = [];
  const t0 = Date.now();
  let done = 0;
  await Promise.all(chunks.map((chunk) => new Promise<void>((resolve) => {
    const wk = new Worker(new URL(import.meta.url), { workerData: { jobs: chunk, days, full } });
    wk.on('message', (m: { ok?: CareerResult; err?: string }) => {
      done++;
      if (m.ok) { results.push(m.ok); mkdirSync('scratch', { recursive: true }); writeFileSync(out + '.partial', JSON.stringify(results)); } else console.error(m.err);
      if (done % (full ? 5 : 50) === 0) console.log(`${done}/${jobs.length} careers, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    });
    wk.on('exit', () => resolve());
    wk.on('error', (e) => { console.error(e); resolve(); });
  })));
  mkdirSync('scratch', { recursive: true });
  writeFileSync(out, JSON.stringify(results));
  console.log(`done: ${results.length} careers in ${((Date.now() - t0) / 1000).toFixed(0)}s -> ${out}`);
}
