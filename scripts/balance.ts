// Balance bot: plays whole careers headless at an accelerated clock with four recruiting policies.
// Usage: npm run balance -- [careersPerPolicy] [days] [full]
//   full = use the spatial sim for the user's own matches (slow; used for a validation sample)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';
import { createWorld, advance, playMatchRec, userOrg, tierIndex, involvesUser, nextUserMatch, startQuickCup } from '../src/engine/game';
import { idleOffer } from '../src/engine/ladder';
import { canFormTeam, formTeam, FORM_RR } from '../src/engine/solo';
import { soloSession, type Choice, type Mode } from './bot-solo';
import { trackOf } from '../src/engine/unlocks';
import { resolveCard } from '../src/engine/drama';
import { overall, marketValue, rankName, ageOf } from '../src/engine/player';
import { offerContract, askingWage, releaseFromUser, setLineup } from '../src/engine/roster';
import { playOf, sideStyle, userEstimate, unreviewed, reviewedRecs, usePrep, prepState, startersOf } from '../src/engine/playbook';
import { estBlend, mainStyle, pure, setBlend, BEATEN_BY, STYLE_IDS, type StyleBlend } from '../src/engine/style';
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
  maxGapH: number;                       // longest waking stretch with nothing to play (team stage)
  gapsOver4: number; gaps: number;
  quickCups: number;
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
  const income = (inc.prize + inc.sponsor + inc.merch + inc.stipend) / weeks;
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

export function runCareer(policy: Policy, seed: string, days: number, full: boolean, choice: Choice = 'sensible', mode: Mode = 'auto'): CareerResult {
  let now = 1_700_000_000_000;
  const w = createWorld(seed, now, 'bot');
  (globalThis as any).__W = w;
  if (!full) w.flags.quickSim = 1;
  const rng = new Rng(`bot:${seed}`);
  const start = now;
  const res: CareerResult = { policy, seed, soloPlayMin: 0, soloRealH: 0, rankedGames: 0, reachedDay: {}, finalTier: 'solo', failed: false, stuckAt: null, money: [], income: {}, retiredDay: null, peakRank: '', wonAt: {}, playedAt: {}, maxGapH: 0, gapsOver4: 0, gaps: 0, quickCups: 0, choice, mode, unlockPlayMin: [], totalPlayMin: 0, soloGrowthPerGame: 0, soloDays: null, plat: null };
  const day = () => (now - start) / (24 * HOUR);
  const mark = (t: string) => { if (res.reachedDay[t] === undefined) res.reachedDay[t] = +day().toFixed(2); };
  const me = w.players[w.userPlayerId];
  const ovr0 = overall(me.stats);
  let lastDay = -1;
  // check-ins every 4 hours while awake (8:00 to 24:00), like a person
  while (day() < days) {
    const hourOfDay = ((now - start) / HOUR) % 24;
    const awake = hourOfDay >= 8;
    if (awake) {
      if (w.stage === 'solo') {
        soloSession(w, now, rng, choice, mode);
        if (!res.plat && me.peakRr >= FORM_RR) res.plat = { games: w.solo.rankedGames, playMin: +(w.solo.playTimeSec / 60).toFixed(1), days: +day().toFixed(2) };
        if (canFormTeam(w)) {
          const picks = w.solo.contacts.map((id) => w.players[id]).filter((p) => p && !p.contract).sort((a, b) => score(b, policy) - score(a, policy)).slice(0, 4).map((p) => p.id);
          if (formTeam(w, `Bot ${policy}`, 'BOT', picks, now)) { res.soloPlayMin = w.solo.playTimeSec / 60; res.soloRealH = (now - start) / HOUR; res.rankedGames = w.solo.rankedGames; res.soloGrowthPerGame = (overall(me.stats) - ovr0) / Math.max(1, w.solo.rankedGames); res.soloDays = +day().toFixed(2); mark('open'); }
        }
      } else {
        if (w.stage === 'captain' && me.peakRr < 2300) soloSession(w, now, rng, choice, mode, { captain: true });
        manage(w, policy, rng, now);
        trackOf(w).playSec += 150;                       // a team-stage check-in: lineup, cards, news
        if (idleOffer(w, now) && startQuickCup(w, now)) res.quickCups++;
      }
      for (const c of [...w.cards]) {
        if (c.key === 'retire') { retire(w, true); w.cards = w.cards.filter((x) => x !== c); continue; }
        // a sensible default: take the option with the best morale effect and no money loss we cannot afford
        const best = c.choices.map((ch, i) => ({ i, s: ch.effects.reduce((s, e) => s + (e.k === 'money' && (userOrg(w)?.money ?? 0) + e.v < 0 ? -50 : e.k.includes('orale') || e.k === 'chem' ? e.v : e.k === 'wage' ? -e.v / 20 : 0), 0) + (ch.action === 'sell' ? -5 : 0) })).sort((a, b) => b.s - a.s)[0];
        resolveCard(w, c.id, best?.i ?? 0);
      }
    }
    now += 4 * HOUR;
    // key matches: the bot watches them (plays them) when they come up during waking hours
    const r = advance(w, now, { autoKey: !awake });
    for (const m of r.held) { playMatchRec(w, m); trackOf(w).playSec += 300; }   // watched
    if (r.held.length) advance(w, now, { autoKey: !awake });
    const o = userOrg(w);
    if (o) {
      if (o.partner) mark('partner');
      const t = o.tier === 'amateur' ? 'open' : o.tier;
      mark(t);
      if (t === 'circuit' || Object.values(w.comps).some((c) => ['kickoff', 'cup', 'masters', 'champions'].includes(c.kind) && c.teams.includes(o.id))) mark('circuit');
    }
    if (Math.floor(day()) !== lastDay) { lastDay = Math.floor(day()); res.money.push(o ? Math.round(o.money) : 0); }
    if (w.failed) { res.failed = true; break; }
  }
  const o = userOrg(w);
  res.finalTier = o ? (o.partner ? 'partner' : o.tier) : 'solo';
  res.income = { ...w.stats.incomeBySource };
  res.retiredDay = w.retiredAt ? +((w.retiredAt - start) / (24 * HOUR)).toFixed(1) : null;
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
  // gaps between the player's matches, counting waking hours only (8:00 to 24:00)
  const times = Object.values(w.matches).filter((m) => m.played && involvesUser(w, m)).map((m) => m.at).sort((a, b) => a - b);
  const awakeH = (a: number, b: number) => { let h = 0; for (let t = a; t < b; t += 0.25 * HOUR) { const hod = ((t - start) / HOUR) % 24; if (hod >= 8) h += 0.25; } return h; };
  for (let i = 1; i < times.length; i++) { const g = awakeH(times[i - 1], times[i]); res.gaps++; if (g > 4) res.gapsOver4++; res.maxGapH = Math.max(res.maxGapH, +g.toFixed(2)); }
  void tierIndex; void ageOf; void MIN;
  return res;
}

// ------------------------------------------------------------------ parallel driver
if (!isMainThread) {
  const { jobs, days, full } = workerData as { jobs: { policy: Policy; seed: string; choice?: Choice; mode?: Mode }[]; days: number; full: boolean };
  for (const j of jobs) {
    try { parentPort!.postMessage({ ok: runCareer(j.policy, j.seed, days, full, j.choice, j.mode) }); }
    catch (e) { parentPort!.postMessage({ err: `${j.policy}/${j.seed}: ${(e as Error).stack}` }); }
  }
} else if (process.env.BALANCE_MAIN !== '0') {
  const n = +(process.argv[2] ?? 50);
  const days = +(process.argv[3] ?? 35);
  const full = process.argv[4] === 'full';
  const out = process.argv[5] ?? `scratch/balance-${full ? 'full' : 'quick'}-${n}.json`;
  // BOT_SOLO=1: every solo-choice policy and mode with the balanced recruiter, instead of the four recruiters
  const jobs = process.env.BOT_SOLO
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
