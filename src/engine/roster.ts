// User roster operations: offers, releases, lineup, shot-caller, buying players from other orgs.
import { clamp } from './rng';
import { markFormer } from './history';
import type { World } from './world';
import type { Player } from './types';
import { wageAsk, overall, ageOf } from './player';
import { feed, tierIndex, pickIgl } from './game';
import { signPlayer, releasePlayer } from './transfers';
import { traitNum } from './traits';
import { rosterLock, windowOpen, windowChange, wageCap, wageBill, termsMult, signingFee, book, DEFAULT_TERMS, type Terms } from './business';

export interface OfferResult { ok: boolean; reason?: string }

/** Would this player join the user's org for this wage? */
export function offerContract(w: World, playerId: string, wage: number, terms: Terms = DEFAULT_TERMS): OfferResult {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const p = w.players[playerId];
  if (!o || !p || p.retired || p.isUser) return { ok: false, reason: 'Not available.' };
  if (p.contract && p.contract.orgId !== o.id) return { ok: false, reason: 'Under contract. Make a bid.' };
  if (o.roster.length >= 8 && !o.roster.includes(p.id)) return { ok: false, reason: 'Roster full (8).' };
  const lock = rosterLock(w); if (lock) return { ok: false, reason: lock };
  const ask = wageAsk(p, w.week) * termsMult(p, terms);
  // players want a tier that matches them
  const levelGap = overall(p.stats) - (40 + tierIndex(o.tier) * 6);
  const pull = clamp(1 + levelGap / 40, 0.6, 1.6) / (1 + o.rep / 300);
  if (wage < ask * pull * 0.95) return { ok: false, reason: `Wants $${Math.round(ask * pull)} a week.` };
  const cap = wageCap(w), had = o.roster.includes(p.id) ? p.contract?.wage ?? 0 : 0;
  if (cap !== null && wage > had && wageBill(w) - had + wage > cap) return { ok: false, reason: `${w.biz!.backer!.name} cap the wage bill at $${cap}.` };
  const fee = signingFee(p, wage);
  if (o.money < wage * 4 + fee) return { ok: false, reason: 'Cannot cover a month of wages.' };
  if (fee) { o.money -= fee; book(w, 'transfers', -fee); }
  signPlayer(w, o, p, wage, terms.weeks, terms.clause);
  w.prospects.forEach((x) => { if (x.playerId === p.id) x.status = 'signed'; });
  p.revealed = [...new Set([...p.revealed, ...p.traits])]; // hidden traits show once signed
  feed(w, 'signed', { player: p.handle, wage }, { important: true });
  return { ok: true };
}

export function askingWage(w: World, playerId: string, terms: Terms = DEFAULT_TERMS): number {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const p = w.players[playerId];
  if (!p) return 0;
  const ask = wageAsk(p, w.week) * termsMult(p, terms);
  if (!o) return ask;
  const levelGap = overall(p.stats) - (40 + tierIndex(o.tier) * 6);
  const pull = clamp(1 + levelGap / 40, 0.6, 1.6) / (1 + o.rep / 300);
  return Math.ceil((ask * pull) / 10) * 10;   // up, not down: the price on the button must be one they accept
}

export function releaseFromUser(w: World, playerId: string): boolean {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const p = w.players[playerId];
  if (!o || !p || p.isUser || !o.roster.includes(p.id) || rosterLock(w)) return false;
  markFormer(w, p.id);
  // pay out a quarter of what is left on the deal
  const left = p.contract ? Math.max(0, p.contract.untilWeek - w.week) * p.contract.wage * 0.25 : 0;
  o.money -= Math.round(left);
  releasePlayer(w, o, p);
  feed(w, 'released', { player: p.handle }, {});
  return true;
}

/** Buy a player out of another org's contract. */
export function bidForPlayer(w: World, playerId: string, fee: number, wage: number, terms: Terms = DEFAULT_TERMS): OfferResult {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  const p = w.players[playerId];
  if (!o || !p?.contract || p.contract.orgId === o.id) return { ok: false, reason: 'Not available.' };
  if (!windowOpen(w.week)) { const n = windowChange(w.week); return { ok: false, reason: `Transfer window shut for ${n} more week${n === 1 ? '' : 's'}.` }; }
  const seller = w.orgs[p.contract.orgId], old = p.contract;
  if (!seller) return { ok: false, reason: 'Not available.' };
  if (tierIndex(seller.tier) > tierIndex(o.tier) + 1 && !traitNum(p.traits, 'poachable')) return { ok: false, reason: 'They will not drop down that far.' };
  if (fee < p.contract.buyout * (seller.isRival ? 1.5 : 1)) return { ok: false, reason: `Buyout is $${Math.round(p.contract.buyout * (seller.isRival ? 1.5 : 1))}.` };
  if (o.money < fee + wage * 4) return { ok: false, reason: 'Not enough money.' };
  const r = offerContract(w, p.id, wage, terms);
  if (!r.ok && r.reason?.startsWith('Under contract')) {
    // pay the fee, then sign
    o.money -= fee; seller.money += fee; w.ledger.transfers -= fee; w.ledgerSeason.transfers -= fee;
    releasePlayer(w, seller, p);
    const r2 = offerContract(w, p.id, wage, terms);
    if (!r2.ok) { o.money += fee; seller.money -= fee; signPlayer(w, seller, p, old.wage); p.contract = old; return r2; }
    return r2;
  }
  return r;
}

export function setLineup(w: World, order: string[]) {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!o) return;
  const valid = order.filter((id) => o.roster.includes(id));
  const rest = o.roster.filter((id) => !valid.includes(id));
  o.roster = [...valid, ...rest];
  if (!o.igl || !o.roster.slice(0, 5).includes(o.igl)) o.igl = pickIgl(w, o);
}

export function setIgl(w: World, id: string) {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (o && o.roster.slice(0, 5).includes(id)) o.igl = id;
}

export function studyOpponent(w: World, matchId: string): number {
  const analyst = (w.staff.find((s) => s.role === 'analyst')?.skill ?? 0) / 100;
  const facility = w.facilities.analysis / 3;
  const cur = w.studied[matchId] ?? 0;
  const next = clamp(cur + 0.35 + analyst * 0.3 + facility * 0.2, 0, 1);
  w.studied[matchId] = next;
  return next;
}

export function contractYears(w: World, p: Player): number { return p.contract ? Math.max(0, p.contract.untilWeek - w.week) : 0; }
export { ageOf };
