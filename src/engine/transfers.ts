// Contracts, free agency, poaching, bot roster upkeep, youth intake and retirement.
import { Rng, clamp } from './rng';
import type { World } from './world';
import type { Org, Player } from './types';
import { genPlayer, overall, wageAsk, ageOf } from './player';
import { TIER_LEVEL, PACING, type TierKey } from './pacing';
import { traitNum } from './traits';
import { feed, nid, pickIgl, tierIndex } from './game';
import { pushCard } from './drama';
import { windowOpen, rosterLock, WINDOW_SHARE, CIRCUIT_AGE, DEAL, type Clause } from './business';
import { regionOf } from './regions';

export function freeAgents(w: World): Player[] {
  return Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && !(w.stage === 'solo' && w.solo.contacts.includes(p.id)));
}

export function orgLevel(o: Org): number {
  return TIER_LEVEL[(o.tier === 'amateur' ? 'open' : o.tier) as TierKey] ?? 40;
}

export function signPlayer(w: World, o: Org, p: Player, wage: number, weeks = 80, clause: Clause = 'none') {
  if (p.contract) { const old = w.orgs[p.contract.orgId]; if (old) { old.roster = old.roster.filter((x) => x !== p.id); if (old.igl === p.id) old.igl = pickIgl(w, old); } }
  p.contract = { orgId: o.id, wage, untilWeek: w.week + weeks, buyout: Math.round(wage * (clause === 'release' ? DEAL.releaseFee : 16)), ...(clause !== 'none' ? { clause } : {}) };
  p.joinedWeek = w.week;
  p.morale = clamp(p.morale + 8, 0, 100);
  o.roster.push(p.id);
  if (!o.igl) o.igl = pickIgl(w, o);
}

export function releasePlayer(w: World, o: Org, p: Player) {
  o.roster = o.roster.filter((x) => x !== p.id);
  if (o.igl === p.id) o.igl = pickIgl(w, o);
  p.contract = null;
  p.morale = clamp(p.morale - 10, 0, 100);
}

/** Keep every bot org at five or more players, at its tier's level. Keep the free-agent pool stocked. */
export function ensureRosters(w: World, rng: Rng) {
  const taken = new Set(w.takenHandles);
  // youth intake: new faces every week
  for (let i = 0; i < 3; i++) {
    const lvl = rng.range(24, 62);
    const p = genPlayer(rng, { level: lvl, age: rng.range(16, 19.5), week: w.week, taken, lean: true });
    if (rng.chance(0.001)) { // the one-in-a-thousand
      const g = genPlayer(rng, { level: 58, age: 17, week: w.week, taken, archetype: 'generational' });
      w.players[g.id] = g;
    }
    if (rng.chance(0.012)) { const o2 = genPlayer(rng, { level: rng.range(45, 60), age: rng.range(17, 21), week: w.week, taken, archetype: 'oddgem' }); w.players[o2.id] = o2; }
    w.players[p.id] = p;
  }
  // experienced players come back onto the market every week (released, returning, transferring in)
  for (let i = 0; i < 2; i++) {
    const p = genPlayer(rng, { level: rng.range(50, 74), age: rng.range(20, 26), week: w.week, taken, lean: true });
    p.peakRr = Math.max(p.peakRr, p.rr);
    p.peakDiv = Math.max(p.peakDiv, Math.min(5, Math.floor((overall(p.stats) - 45) / 5)));
    w.players[p.id] = p;
  }
  w.takenHandles = [...taken];
  const fa = freeAgents(w);
  for (const o of Object.values(w.orgs)) {
    if (o.isUser) continue;
    let guard = 0;
    while (o.roster.filter((id) => w.players[id] && !w.players[id].retired).length < 5 && guard++ < 6) {
      const lvl = orgLevel(o);
      // round 6: orgs look at home first (a shared language is worth a few points to them)
      const home = regionOf(w, o), worth = (p: Player) => overall(p.stats) + (p.region === home ? 3 : 0);
      const cands = fa.filter((p) => !p.contract && Math.abs(overall(p.stats) - lvl) < 9 && (o.tier !== 'circuit' || ageOf(p, w.week) >= CIRCUIT_AGE)).sort((a, b) => worth(b) - worth(a));
      const pick = cands[0] ?? fa.find((p) => !p.contract);
      if (!pick) break;
      signPlayer(w, o, pick, wageAsk(pick, w.week), rng.int(40, 100));
    }
    o.roster = o.roster.filter((id) => w.players[id] && !w.players[id].retired);
  }
}

/** Weekly market: expiring deals, poaching from below, retirements. */
export function transferWeek(w: World, rng: Rng) {
  const user = w.userOrgId ? w.orgs[w.userOrgId] : null;
  for (const p of Object.values(w.players)) {
    if (p.retired || p.isUser) continue;
    const age = ageOf(p, w.week);
    // retirement
    if ((age > 30 && rng.chance(0.04)) || (age > 27.5 && overall(p.stats) < 45 && rng.chance(0.03))) {
      if (p.contract) { const o = w.orgs[p.contract.orgId]; if (o) { o.roster = o.roster.filter((x) => x !== p.id); if (o.igl === p.id) o.igl = pickIgl(w, o); if (o.isUser) feed(w, 'playerRetires', { player: p.handle }, { important: true }); } }
      p.retired = true; p.contract = null;
      continue;
    }
    if (!p.contract) continue;
    const o = w.orgs[p.contract.orgId];
    if (!o) { p.contract = null; continue; }
    // expiring contracts
    if (p.contract.untilWeek <= w.week) {
      if (o.isUser) {
        p.contract.untilWeek = w.week + 1; // stays on a rolling week until the player decides via a card
        if (!w.cards.some((c) => c.key === 'contractExpiry' && c.data?.player === p.id)) {
          const ask = Math.round(wageAsk(p, w.week) * (p.morale > 60 ? 1 : 1.2));
          pushCard(w, 'contractExpiry', p.handle, '#A3ACB8', `${p.handle}'s deal is up. Wants $${ask} a week.`, [
            { label: 'Re-sign', effects: [{ k: 'wage', v: ask - p.contract.wage, label: `wage ${ask - p.contract.wage >= 0 ? '+' : ''}$${ask - p.contract.wage}` }, { k: 'morale', v: 6, label: 'morale +6' }], action: 'resign', arg: `${p.id}:${ask}` },
            { label: 'Let go', effects: [{ k: 'chem', v: -2, label: 'chemistry -2' }], action: 'release', arg: p.id },
          ], { player: p.id });
        }
      } else if (overall(p.stats) >= orgLevel(o) - 4 && rng.chance(0.75)) {
        p.contract.untilWeek = w.week + rng.int(40, 100);
        p.contract.wage = wageAsk(p, w.week);
      } else {
        o.roster = o.roster.filter((x) => x !== p.id);
        if (o.igl === p.id) o.igl = pickIgl(w, o);
        p.contract = null;
      }
    }
  }
  // poaching: a stronger org looks one or two tiers down for form players. Round 6: only while a transfer window is
  // open, and as much more often then as the year has fewer weeks for it
  if (!windowOpen(w.week)) return;
  const orgs = Object.values(w.orgs).filter((o) => !o.isUser && o.roster.length >= 5);
  for (const buyer of orgs) {
    if (!rng.chance(0.06 / WINDOW_SHARE)) continue;
    const bi = tierIndex(buyer.tier);
    const targets = Object.values(w.players).filter((p) => {
      if (!p.contract || p.retired || p.isUser) return false;
      const seller = w.orgs[p.contract.orgId];
      if (!seller || seller.id === buyer.id) return false;
      const si = tierIndex(seller.tier);
      if (si >= bi || si < bi - 2) return false;
      const form = p.formHistory.slice(-4).reduce((a, b) => a + b, 0) / Math.max(1, p.formHistory.slice(-4).length);
      return form > 1.12 && (buyer.tier !== 'circuit' || ageOf(p, w.week) >= CIRCUIT_AGE) && overall(p.stats) > orgLevel(buyer) - 6;
    });
    if (!targets.length) continue;
    const t = targets.sort((a, b) => overall(b.stats) - overall(a.stats))[0];
    const seller = w.orgs[t.contract!.orgId];
    const weakest = buyer.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean).sort((a, b) => overall(a.stats) - overall(b.stats))[0];
    if (!weakest || overall(weakest.stats) >= overall(t.stats)) continue;
    const fee = Math.round(t.contract!.buyout * rng.range(0.9, 1.3) / 100) * 100;
    if (seller.isUser) {
      if (rosterLock(w) || w.cards.some((c) => c.key === 'poach' && c.data?.player === t.id)) continue;
      const susceptible = traitNum(t.traits, 'poachable');
      pushCard(w, 'poach', buyer.name, buyer.color, `${buyer.name} wants ${t.handle}. Offering $${fee}.`, [
        { label: 'Sell', effects: [{ k: 'money', v: fee, label: `money +$${fee}` }, { k: 'chem', v: -3, label: 'chemistry -3' }], action: 'sell', arg: `${t.id}:${buyer.id}:${fee}` },
        { label: 'Refuse', effects: [{ k: 'morale', v: -Math.round(6 * susceptible), label: `morale -${Math.round(6 * susceptible)}` }], action: 'refusePoach', arg: t.id },
        { label: 'Raise the wage', effects: [{ k: 'wage', v: Math.round(t.contract!.wage * 0.3), label: `wage +$${Math.round(t.contract!.wage * 0.3)}` }, { k: 'morale', v: 4, label: 'morale +4' }], action: 'raise', arg: t.id },
      ], { player: t.id, buyer: buyer.id, fee });
      continue;
    }
    if (buyer.money < fee * 0.5) continue;
    buyer.money -= fee; seller.money += fee;
    releasePlayer(w, buyer, weakest);
    signPlayer(w, buyer, t, wageAsk(t, w.week));
    if (buyer.isRival || seller.isRival || (user && tierIndex(buyer.tier) - tierIndex(user.tier) <= 1)) feed(w, 'transfer', { player: t.handle, from: seller.name, to: buyer.name, fee }, {});
  }
  void nid; void PACING;
}

export function userStarters(w: World): Player[] {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!o) return [];
  return o.roster.slice(0, 5).map((id) => w.players[id]).filter(Boolean);
}
