// Round 6: careers and the business. A backer and what they expect, transfer windows and the roster lock, the circuit's
// age limit, player agents and contract clauses, the prize split, streams and content, jersey drops.
// One rule for everything here: it moves money, morale, fatigue, fans or who may play. Nothing changes a round directly.
import { Rng, clamp } from './rng';
import type { World } from './world';
import type { Org, Player } from './types';
import type { Competition, MatchRec } from './comps';
import { feed, tierIndex, tierLabel, weekInSeason, LADDER, pickIgl } from './game';
import { timeline } from './ladder';
import { makeOrgName, makePersonName } from './names';
import { overall, ageOf } from './player';
import { PACING, TIER_LEVEL, type TierKey } from './pacing';
import { pushCard } from './drama';
import { chip } from './events/helpers';
import { CHARACTERS } from './events/characters';

// ------------------------------------------------------------------------------- state
export type GoalKind = 'tier' | 'circuit' | 'top4';
export interface Goal { kind: GoalKind; n: number; from: number; byWeek: number; label: string; asked?: boolean; warned?: boolean }
export interface BackerOffer { name: string; owner: string; color: string; kind: 'patient' | 'ambitious' }
export interface Backer extends BackerOffer { signedWeek: number; untilWeek: number; trust: number; goal: Goal; met: number; missed: number }
export interface Drop { units: number; left: number; revenue: number; cost: number; startWeek: number; endWeek: number }
export type StreamLevel = 0 | 1 | 2;
export type ContentLevel = 0 | 1 | 2;
export interface Biz {
  backer: Backer | null;
  offer: BackerOffer | null;          // on the table (the card shows it)
  nextOfferWeek: number;              // no new offers before this week
  share: number;                      // % of prize money paid to the players
  content: ContentLevel;
  streams: Record<string, StreamLevel>;   // streamer player id -> how much they stream (default 1)
  drop: Drop | null;
  dropWeek: number;                   // week of the last jersey drop
}
export function newBiz(): Biz { return { backer: null, offer: null, nextOfferWeek: 0, share: PRIZE.fair, content: 0, streams: {}, drop: null, dropWeek: -99 }; }
export function bizOf(w: World): Biz { return (w.biz ??= newBiz()); }
const mine = (w: World): Org | null => (w.userOrgId ? w.orgs[w.userOrgId] : null);
type LedgerKey = keyof World['ledger'];
export function book(w: World, k: LedgerKey, v: number) { for (const L of [w.ledger, w.ledgerSeason, w.stats.incomeBySource]) L[k] = (L[k] ?? 0) + v; }

// ------------------------------------------------------------------------------- transfer windows
/** Weeks of the season (0-based, inclusive) in which players may move between orgs. The season break runs into the new
 *  season; the mid-season window sits between Masters 1 and the third qualifier. Free agents can sign at any time. */
export const WINDOWS: [number, number][] = [[0, 4], [23, 26], [44, PACING.weeksPerSeason - 1]];
export const WINDOW_SHARE = WINDOWS.reduce((s, [a, b]) => s + b - a + 1, 0) / PACING.weeksPerSeason;
export function windowOpen(week: number): boolean { const ws = weekInSeason(week); return WINDOWS.some(([a, b]) => ws >= a && ws <= b); }
/** Weeks until the window next changes (opens or closes). */
export function windowChange(week: number): number { const now = windowOpen(week); let n = 1; while (windowOpen(week + n) === now) n++; return n; }
export function windowLine(w: World): string {
  const n = windowChange(w.week); const t = `${n} week${n === 1 ? '' : 's'}`;
  return windowOpen(w.week) ? `Transfer window open: closes in ${t}.` : `Transfer window shut: opens in ${t}.`;
}

/** The roster lock: while your team is alive in a playoff or a circuit event, nobody signs and nobody leaves. */
export function rosterLock(w: World): string | null {
  const o = mine(w); if (!o || o.roster.length < 5) return null;
  const c = Object.values(w.comps).find((x) => !x.done && x.format === 'elim' && x.teams.includes(o.id) && ((x.kind === 'ladder' && !!x.parent) || x.tier === 'circuit') && (x.losses?.[o.id] ?? 0) < (x.lives ?? 1));
  return c ? `Roster lock until your ${c.name} run ends.` : null;
}

// ------------------------------------------------------------------------------- the circuit's age limit
export const CIRCUIT_AGE = 18;
export function tooYoung(p: Player, week: number): boolean { return ageOf(p, week) < CIRCUIT_AGE; }
export function daysToCircuitAge(p: Player, week: number): number { return Math.max(0, Math.ceil((CIRCUIT_AGE - ageOf(p, week)) * PACING.weeksPerSeason * 7)); }
export function ageLimited(c: Competition | undefined): boolean { return c?.tier === 'circuit'; }
/** The five who take the field, before illness and rest: at a circuit event, only those old enough. */
export function fieldFive(w: World, o: Org, limited: boolean): Player[] {
  const all = o.roster.map((id) => w.players[id]).filter((p) => p && !p.retired);
  const ok = limited ? all.filter((p) => !tooYoung(p, w.week)) : all;
  return (ok.length >= 5 ? ok : all).slice(0, 5);
}

// ------------------------------------------------------------------------------- agents and contract terms
export type Clause = 'none' | 'release' | 'winBonus' | 'starter';
export interface Terms { weeks: number; clause: Clause }
export const DEFAULT_TERMS: Terms = { weeks: 80, clause: 'none' };
export const TERM_WEEKS = [40, 80, 120];
export const CLAUSE_NAME: Record<Clause, string> = { none: 'None', release: 'Release', winBonus: 'Win bonus', starter: 'Starter' };
export const DEAL = {
  weeks: { 40: 1.06, 80: 1, 120: 0.95 } as Record<number, number>,
  clause: { none: 1, release: 0.88, winBonus: 0.88, starter: 0.92 } as Record<Clause, number>,
  releaseFee: 8,          // weeks of wages: the price at which a bigger org can take them, no questions asked
  winShare: 0.15,         // share of the weekly wage paid for each match won
  snub: 1.08,             // an agent whose favourite clause is missing asks this much more
  signingFee: 3,          // weeks of wages to the agent on signing
  benchWeeks: 6,          // a starter clause ends the deal after this many weeks on the bench
};
export function clauseLine(c: Clause, wage: number): string {
  return c === 'release' ? `Any bigger org can take them for $${Math.round(wage * DEAL.releaseFee)} while a window is open.`
    : c === 'winBonus' ? `$${winBonusOf(wage)} for every match the team wins.`
      : c === 'starter' ? `${DEAL.benchWeeks} weeks on the bench and they walk for free.` : 'A plain deal.';
}
export function winBonusOf(wage: number): number { return Math.max(5, Math.round((wage * DEAL.winShare) / 5) * 5); }
export interface Agent { name: string; color: string; wants: Clause; line: string }
export const AGENTS: Agent[] = [
  { name: CHARACTERS.agent.name, color: CHARACTERS.agent.color, wants: 'release', line: 'Wants a way out in writing.' },
  { name: 'Dorian Vell', color: '#F2A65A', wants: 'winBonus', line: 'Wants a piece of every win.' },
  { name: 'Noor Achterberg', color: '#8FA2FF', wants: 'starter', line: 'Wants a promise about the bench.' },
];
/** Good players have an agent, and mercenaries always do. Derived from the player, so nothing is stored. */
export function agentOf(p: Player): Agent | null {
  if (p.isUser || (overall(p.stats) < 58 && !p.traits.includes('mercenary'))) return null;
  let h = 0; for (const ch of p.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AGENTS[h % AGENTS.length];
}
/** What the terms do to the wage a player asks for. */
export function termsMult(p: Player, t: Terms): number {
  const a = agentOf(p);
  return (DEAL.weeks[t.weeks] ?? 1) * DEAL.clause[t.clause] * (a && a.wants !== t.clause ? DEAL.snub : 1);
}
export function signingFee(p: Player, wage: number): number { return agentOf(p) ? wage * DEAL.signingFee : 0; }

/** A release clause met in an open window: you can only match it with a raise. At most one such card at a time. */
function clauseCalls(w: World, o: Org, rng: Rng) {
  if (!windowOpen(w.week) || rosterLock(w) || w.cards.some((c) => c.key === 'clauseMet')) return;
  for (const id of o.roster) {
    const p = w.players[id];
    if (!p?.contract || p.isUser || p.contract.clause !== 'release' || !rng.chance(0.12)) continue;
    const ov = overall(p.stats);
    const buyers = Object.values(w.orgs).filter((x) => !x.isUser && x.roster.length < 8 && tierIndex(x.tier) > tierIndex(o.tier) && ov > (TIER_LEVEL[x.tier as TierKey] ?? 99) - 5);
    if (!buyers.length) continue;
    const buyer = rng.pick(buyers), fee = p.contract.buyout, raise = Math.max(20, Math.round((p.contract.wage * 0.4) / 10) * 10);
    pushCard(w, 'clauseMet', buyer.name, buyer.color, `${buyer.name} pays ${p.handle}'s release clause.`, [
      { label: 'Match it', effects: [chip('wage', raise), chip('morale', 4)], action: 'dropClause', arg: p.id },
      { label: 'Let them go', effects: [chip('money', fee), chip('chem', -3)], action: 'sell', arg: `${p.id}:${buyer.id}:${fee}` },
    ], { player: p.id });
    return;
  }
}

/** A promised starter left on the bench loses patience, then leaves for nothing. */
function starterPromises(w: World, o: Org) {
  for (const id of o.roster.slice(5)) {
    const p = w.players[id];
    if (p?.contract?.clause !== 'starter' || p.isUser) continue;
    p.morale = clamp(p.morale - 5, 0, 100);
    if (p.benchWeeks < DEAL.benchWeeks || rosterLock(w)) continue;
    o.roster = o.roster.filter((x) => x !== id);
    if (o.igl === id) o.igl = pickIgl(w, o);
    p.contract = null;
    feed(w, 'starterWalks', { player: p.handle }, { important: true });
  }
}
export function payWinBonuses(w: World) {
  const o = mine(w); if (!o) return;
  let t = 0;
  for (const id of o.roster) { const c = w.players[id]?.contract; if (c?.clause === 'winBonus') t += winBonusOf(c.wage); }
  if (t) { o.money -= t; book(w, 'wages', -t); }
}

// ------------------------------------------------------------------------------- prize money: the backer's cut, the split
export const PRIZE = { fair: 20, steps: [0, 10, 20, 30, 40], moralePer: 0.1 };
export interface PrizeNet { net: number; cut: number; shares: number }
/** Prize money and win bonuses, as they arrive: the backer's cut comes off the top, the players' share off the rest.
 *  The players compare their share to a fifth: every payout moves the starters' morale by a tenth of the difference. */
export function takePrize(w: World, gross: number): PrizeNet {
  const o = mine(w); if (!o || gross <= 0) return { net: 0, cut: 0, shares: 0 };
  const b = bizOf(w);
  const cut = b.backer ? Math.round(gross * BACKER[b.backer.kind].cut) : 0;
  const shares = Math.round(((gross - cut) * b.share) / 100);
  const net = gross - cut - shares;
  o.money += net;
  book(w, 'prize', gross);
  if (cut) book(w, 'cut', -cut);
  if (shares) book(w, 'shares', -shares);
  const m = (b.share - PRIZE.fair) * PRIZE.moralePer;
  if (m) for (const id of o.roster.slice(0, 5)) { const p = w.players[id]; if (p) p.morale = clamp(p.morale + m, 0, 100); }
  return { net, cut, shares };
}

// ------------------------------------------------------------------------------- the backer
/** Weekly money by division: about what it costs to pay a five of that level two thirds of its asking wages. */
export const STIPEND = [80, 110, 200, 330, 460, 580, 850, 1900];
export const BACKER = {
  patient: { pay: 0.85, cut: 0.2, goalWeeks: 34, trust: 60, word: 'patient' },
  ambitious: { pay: 1.25, cut: 0.3, goalWeeks: 22, trust: 50, word: 'in a hurry' },
  capMult: 2.6,           // the wage bill they allow, in stipends
  bonusWeeks: 6,          // signing bonus, in stipends; also paid when a target is met
  met: 25, missed: -35,   // trust
  extraWeeks: 8, extraTrust: -10,
  termWeeks: 80, leaveWeeks: 12,
  firstAfter: 6,          // weeks as a team before anyone calls
  again: 20, afterDrop: 30,
};
const tierNow = (o: Org) => (o.tier === 'amateur' ? 'open' : o.tier);
export function stipendOf(o: Org, kind: BackerOffer['kind']): number { return Math.round((STIPEND[clamp(tierIndex(tierNow(o)), 0, STIPEND.length - 1)] * BACKER[kind].pay) / 10) * 10; }
export function wageCap(w: World): number | null { const o = mine(w), b = w.biz?.backer; return o && b ? Math.round((stipendOf(o, b.kind) * BACKER.capMult) / 10) * 10 : null; }
export function wageBill(w: World): number { const o = mine(w); return o ? o.roster.reduce((s, id) => s + (w.players[id]?.contract?.wage ?? 0), 0) : 0; }

const EVENTS = new Set(['kickoff', 'cup', 'masters', 'champions']);
export function makeGoal(w: World, kind: BackerOffer['kind']): Goal {
  const o = mine(w)!; const ti = tierIndex(tierNow(o)); const wk = BACKER[kind].goalWeeks;
  if (ti < LADDER.length) { const t = [...LADDER, 'challengers'][ti + 1]; return { kind: 'tier', n: ti + 1, from: w.week, byWeek: w.week + wk, label: `Reach ${tierLabel(t)}` }; }
  const played = Object.values(w.comps).some((c) => EVENTS.has(c.kind) && c.teams.includes(o.id));
  return played || o.partner ? { kind: 'top4', n: 4, from: w.week, byWeek: w.week + wk + 10, label: 'Top four at a circuit event' }
    : { kind: 'circuit', n: 1, from: w.week, byWeek: w.week + wk + 10, label: 'Qualify for a circuit event' };
}
export function goalMet(w: World, g: Goal): boolean {
  const o = mine(w); if (!o) return false;
  if (g.kind === 'tier') return tierIndex(tierNow(o)) >= g.n;
  const evs = Object.values(w.comps).filter((c) => EVENTS.has(c.kind) && c.startWeek >= g.from && c.teams.includes(o.id));
  return g.kind === 'circuit' ? evs.length > 0 : evs.some((c) => c.done && c.placements.indexOf(o.id) >= 0 && c.placements.indexOf(o.id) < 4);
}
export function goalLeft(w: World, g: Goal): string { const n = g.byWeek - w.week; return n <= 0 ? 'this week' : `${n} week${n === 1 ? '' : 's'} left`; }

function pushOffer(w: World, off: BackerOffer, renew: boolean) {
  const o = mine(w)!; const b = BACKER[off.kind]; const pay = stipendOf(o, off.kind), goal = makeGoal(w, off.kind);
  const text = renew ? `${off.owner} of ${off.name} wants another ${BACKER.termWeeks} weeks: ${goal.label.toLowerCase()} within ${goal.byWeek - w.week}.`
    : `${off.name} would back you, and ${off.owner} is ${b.word}: ${goal.label.toLowerCase()} within ${goal.byWeek - w.week} weeks.`;
  pushCard(w, 'backerOffer', off.owner, off.color, text, [
    { label: renew ? 'Sign again' : 'Sign with them', effects: [chip('money', pay * BACKER.bonusWeeks), { k: 'terms', v: 1, label: `$${pay} every week` }, { k: 'terms', v: -1, label: `they keep ${Math.round(b.cut * 100)}% of prizes` }, { k: 'terms', v: -1, label: `wages capped at $${Math.round((pay * BACKER.capMult) / 10) * 10}` }], action: 'backerSign' },
    { label: renew ? 'Go independent' : 'Stay independent', effects: [], action: 'backerDecline' },
  ], {}, 2);
  bizOf(w).offer = off;
}
function endBacker(w: World, why: 'dropped' | 'left' | 'ended') {
  const b = bizOf(w); const x = b.backer; if (!x) return;
  b.backer = null;
  b.nextOfferWeek = w.week + (why === 'dropped' ? BACKER.afterDrop : BACKER.again);
  const o = mine(w);
  if (why === 'dropped' && o) { o.rep = clamp(o.rep - 5, 0, 100); feed(w, 'backerDrops', { name: x.name }, { important: true }); }
  timeline(w, why === 'dropped' ? `${x.name} pulled out.` : `Independent again, without ${x.name}.`, 'backer');
}
export function leaveCost(w: World): number { const o = mine(w), b = w.biz?.backer; return o && b ? stipendOf(o, b.kind) * BACKER.leaveWeeks : 0; }
export function leaveBacker(w: World): boolean {
  const o = mine(w), cost = leaveCost(w); if (!o || !w.biz?.backer || o.money < cost) return false;
  o.money -= cost; book(w, 'backer', -cost); endBacker(w, 'left');
  w.cards = w.cards.filter((c) => c.key !== 'backerDeadline');
  return true;
}

function backerWeek(w: World, o: Org, rng: Rng) {
  const b = bizOf(w), x = b.backer;
  if (!x) {
    const since = w.solo.formedAt === undefined ? 99 : w.week - Math.floor((w.solo.formedAt - w.epoch) / PACING.weekMs);
    if (o.partner || b.offer || w.week < b.nextOfferWeek || since < BACKER.firstAfter || w.cards.length >= 4) return;
    // results bring the call: a promotion, or a name that people have started to hear
    if (tierIndex(tierNow(o)) < 1 && o.rep < 8) return;
    if (!rng.chance(0.2)) return;
    const nm = makeOrgName(rng, new Set(w.takenOrgNames));
    pushOffer(w, { name: nm.name, owner: makePersonName(rng), color: nm.color, kind: rng.chance(0.5) ? 'patient' : 'ambitious' }, false);
    return;
  }
  const pay = stipendOf(o, x.kind);
  o.money += pay; book(w, 'backer', pay);
  const g = x.goal;
  if (goalMet(w, g)) {
    x.met++; x.trust = clamp(x.trust + BACKER.met, 0, 100);
    const bonus = pay * BACKER.bonusWeeks; o.money += bonus; book(w, 'backer', bonus);
    feed(w, 'backerMet', { name: x.name, pay: bonus }, { important: true });
    timeline(w, `${g.label}: ${x.name} paid the bonus.`, 'backer');
    w.cards = w.cards.filter((c) => c.key !== 'backerDeadline');
    x.goal = makeGoal(w, x.kind);
  } else if (w.week >= g.byWeek) {
    x.missed++; x.trust = clamp(x.trust + BACKER.missed, 0, 100);
    w.cards = w.cards.filter((c) => c.key !== 'backerDeadline');
    if (x.trust <= 0) { endBacker(w, 'dropped'); return; }
    feed(w, 'backerMissed', { name: x.name }, { important: true });
    x.goal = makeGoal(w, x.kind);
  } else if (!g.warned && g.byWeek - w.week <= 4) {
    g.warned = true;
    pushCard(w, 'backerDeadline', x.owner, x.color, `${x.owner} counts ${g.byWeek - w.week} weeks to "${g.label.toLowerCase()}"${x.trust + BACKER.missed <= 0 ? ', and says a miss is the end' : ''}.`, [
      ...(g.asked ? [] : [{ label: `Ask for ${BACKER.extraWeeks} weeks`, effects: [{ k: 'terms', v: -1, label: `trust \u2212${-BACKER.extraTrust}` }], action: 'goalTime' }]),
      { label: 'Push the team', effects: [chip('form', 2), chip('fatigue', 10)], action: 'none' },
      { label: 'We will make it', effects: [], action: 'none' },
    ], { scope: 'team' }, 2);
  }
  if (w.week >= x.untilWeek && !b.offer) pushOffer(w, { name: x.name, owner: x.owner, color: x.color, kind: x.kind }, true);
}

/** Card buttons that belong to the business. */
export function bizAction(w: World, action: string, arg: string): boolean {
  const b = bizOf(w), o = mine(w);
  switch (action) {
    case 'backerSign': {
      const off = b.offer; b.offer = null; if (!off || !o) return true;
      const again = b.backer?.name === off.name ? b.backer : null;
      book(w, 'backer', stipendOf(o, off.kind) * BACKER.bonusWeeks);   // the money chip paid it
      b.backer = { ...off, signedWeek: w.week, untilWeek: w.week + BACKER.termWeeks, trust: again?.trust ?? BACKER[off.kind].trust, goal: makeGoal(w, off.kind), met: again?.met ?? 0, missed: again?.missed ?? 0 };
      if (again) return true;
      w.takenOrgNames.push(off.name);
      feed(w, 'backerSigned', { org: o.name, name: off.name }, { important: true });
      timeline(w, `Signed: ${off.name} backs the team.`, 'backer');
      return true;
    }
    case 'backerDecline':
      b.offer = null;
      if (b.backer && w.week >= b.backer.untilWeek) endBacker(w, 'ended'); else b.nextOfferWeek = w.week + BACKER.again;
      return true;
    case 'goalTime': { const g = b.backer?.goal; if (g && !g.asked) { g.asked = true; g.warned = false; g.byWeek += BACKER.extraWeeks; b.backer!.trust = clamp(b.backer!.trust + BACKER.extraTrust, 0, 100); } return true; }
    case 'dropClause': { const c = w.players[arg]?.contract; if (c) { c.clause = undefined; c.buyout = c.wage * 16; } return true; }
    default: return false;
  }
}

// ------------------------------------------------------------------------------- streams, content, jersey drops
export const STREAM = { perFan: 0.006, fatigue: [0, 0, 5], fans: [1, 1.6, 2], sulk: 2 };
export const CONTENT = { fans: [0, 0.002, 0.005], fatigue: [0, 3, 8], name: ['None', 'Vlog', 'Series'] };
export const DROP = { minFans: 1000, cost: 16, price: 30, weekly: 0.0018, weeks: 6, cooldown: 16, sizes: { small: 0.6, medium: 1, large: 1.6 } as Record<string, number> };
export function streamers(w: World): Player[] { const o = mine(w); return o ? o.roster.map((id) => w.players[id]).filter((p) => p && p.traits.includes('streamer')) : []; }
export function streamLevel(w: World, id: string): StreamLevel { return bizOf(w).streams[id] ?? 1; }
/** How much your starters' streams multiply fans and shirt sales. */
export function streamFans(w: World): number { const o = mine(w); return o ? streamers(w).filter((p) => o.roster.indexOf(p.id) < 5).reduce((s, p) => s * STREAM.fans[streamLevel(w, p.id)], 1) : 1; }
/** Shirts sell on results: from 0.6 of the usual when losing to 1.4 when winning, more with streamers. */
export function dropHeat(w: World): number {
  const ms = Object.values(w.matches).filter((m: MatchRec) => m.played && (m.a === w.userOrgId || m.b === w.userOrgId)).sort((a, b) => b.at - a.at).slice(0, 8);
  const wr = ms.length ? ms.filter((m) => m.winner === w.userOrgId).length / ms.length : 0.5;
  return (0.6 + 0.8 * wr) * Math.min(1.5, streamFans(w) ** 0.5);
}
export function dropUnits(w: World, size: string): number { const o = mine(w)!; return Math.max(5, Math.round(o.fans * DROP.weekly * DROP.weeks * DROP.sizes[size])); }
export function dropBlocked(w: World): string | null {
  const o = mine(w), b = bizOf(w);
  if (!o || o.fans < DROP.minFans) return `Needs ${DROP.minFans} fans.`;
  if (b.drop) return 'One drop at a time.';
  const n = b.dropWeek + DROP.cooldown - w.week;
  return n > 0 ? `Next drop in ${n} week${n === 1 ? '' : 's'}.` : null;
}
export function startDrop(w: World, size: string): { ok: boolean; reason?: string } {
  const why = dropBlocked(w); if (why || !DROP.sizes[size]) return { ok: false, reason: why ?? 'No such size.' };
  const o = mine(w)!, units = dropUnits(w, size), cost = units * DROP.cost;
  if (o.money < cost) return { ok: false, reason: 'Not enough money.' };
  o.money -= cost; book(w, 'merch', -cost);
  const b = bizOf(w); b.dropWeek = w.week; b.drop = { units, left: units, revenue: 0, cost, startWeek: w.week, endWeek: w.week + DROP.weeks };
  return { ok: true };
}
function mediaWeek(w: World, o: Org) {
  const b = bizOf(w);
  for (const p of streamers(w)) {
    const lv = streamLevel(w, p.id);
    if (!lv) { p.morale = clamp(p.morale - STREAM.sulk, 0, 100); continue; }
    const inc = Math.round(o.fans * STREAM.perFan * lv);
    o.money += inc; book(w, 'content', inc);
    p.fatigue = clamp(p.fatigue + STREAM.fatigue[lv], 0, 100);
  }
  if (b.content) for (const id of o.roster.slice(0, 5)) { const p = w.players[id]; if (p) p.fatigue = clamp(p.fatigue + CONTENT.fatigue[b.content], 0, 100); }
  const d = b.drop;
  if (!d || d.startWeek === w.week) return;
  const sold = Math.min(d.left, Math.round(o.fans * DROP.weekly * dropHeat(w)));
  d.left -= sold; d.revenue += sold * DROP.price;
  o.money += sold * DROP.price; book(w, 'merch', sold * DROP.price);
  if (d.left <= 0 || w.week >= d.endWeek) {
    feed(w, d.left <= 0 ? 'dropSoldOut' : 'dropLeft', { n: d.left <= 0 ? d.units : d.left, bonus: d.revenue - d.cost }, { important: true });
    b.drop = null;
  }
}

// ------------------------------------------------------------------------------- the week
export function bizWeek(w: World) {
  const o = mine(w); if (!o || w.stage === 'solo') return;
  const rng = new Rng(`biz:${w.seed}:${w.week}`);
  if (windowOpen(w.week) !== windowOpen(w.week - 1)) feed(w, windowOpen(w.week) ? 'windowOpens' : 'windowShuts', { n: windowChange(w.week) }, { important: true });
  backerWeek(w, o, rng);
  clauseCalls(w, o, rng);
  starterPromises(w, o);
  mediaWeek(w, o);
}
