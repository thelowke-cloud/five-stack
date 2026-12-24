// Money: wages, sponsors, merch, partner stipend, staff and facilities. Weekly.
import type { Rng } from './rng';
import { clamp } from './rng';
import type { World, Sponsor } from './world';
import { feed, nid, PARTNER_STIPEND_PER_WEEK, tierIndex, moment } from './game';
import { pushCard } from './drama';
import { unlocked } from './ladder';
import { streamFans, bizOf, CONTENT } from './business';
export const SPONSOR_SCALE = 0.4;

export const FACILITY_COST = { bootcamp: [0, 300, 700, 1400], gaming: [0, 200, 500, 1100], analysis: [0, 250, 600, 1200] };
export const FACILITY_BUILD = { bootcamp: [0, 3000, 9000, 25000], gaming: [0, 2000, 7000, 20000], analysis: [0, 2500, 8000, 22000] };

const SPONSOR_NAMES = ['Kettle Energy', 'Fulcrum Chairs', 'Lowlight Monitors', 'Brisket Bros', 'Northpaw Mice', 'Tidal Fibre', 'Copperline Bank', 'Ostrich Headsets', 'Halfmoon Noodles', 'Gridlock Insurance', 'Pebble Phones', 'Static Socks'];

/** What your team costs per week: wages, staff, facility upkeep. */
export function weeklyCosts(w: World): { wages: number; staff: number; fac: number } {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!o) return { wages: 0, staff: 0, fac: 0 };
  const wages = o.roster.reduce((s, id) => s + (w.players[id]?.contract?.wage ?? 0), 0);
  const staff = w.staff.reduce((s, x) => s + x.wage, 0) + w.scouts.reduce((s, x) => s + x.wage, 0) * (w.stage === 'owner' ? 1 : 0.2);
  const fac = FACILITY_COST.bootcamp[w.facilities.bootcamp] + FACILITY_COST.gaming[w.facilities.gaming] + FACILITY_COST.analysis[w.facilities.analysis];
  return { wages, staff, fac };
}
/** Each morning in the team stage: a seventh of the week's wages, staff and upkeep. Idle days are not free. */
export function econDay(w: World) {
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!o) return;
  const c = weeklyCosts(w);
  const L = w.ledger, S = w.ledgerSeason;
  const add = (k: keyof typeof L, v: number) => { L[k] += v; S[k] += v; w.stats.incomeBySource[k] += v; };
  const wd = Math.round(c.wages / 7), sd = Math.round(c.staff / 7), fd = Math.round(c.fac / 7);
  o.money -= wd + sd + fd;
  add('wages', -wd); add('staff', -sd); add('facilities', -fd);
}
export function econWeek(w: World, rng: Rng) {
  for (const o of Object.values(w.orgs)) {
    if (o.isUser) continue;
    // bot orgs: rough income and wages
    const wages = o.roster.reduce((s, id) => s + (w.players[id]?.contract?.wage ?? 0), 0);
    const income = o.fans * 0.03 + (o.partner ? PARTNER_STIPEND_PER_WEEK : 0) + o.rep * 4;
    o.money = Math.round(o.money + income - wages * 0.6);
    o.fans = Math.round(o.fans * (1 + 0.002 + o.rep / 40000));
  }
  const o = w.userOrgId ? w.orgs[w.userOrgId] : null;
  if (!o) return;
  const L = w.ledger, S = w.ledgerSeason;
  const add = (k: keyof typeof L, v: number) => { L[k] += v; S[k] += v; w.stats.incomeBySource[k] += v; };
  // wages, staff and upkeep are paid daily (econDay, round 5)
  // merch scales with fans; streamers bring more
  const streamers = streamFans(w);   // round 6: by how much each one streams
  const merch = Math.round(o.fans * 0.022 * Math.min(2, streamers));
  o.money += merch; add('merch', merch);
  if (o.partner) { o.money += PARTNER_STIPEND_PER_WEEK; add('stipend', PARTNER_STIPEND_PER_WEEK); }
  // fans grow slowly on their own, faster with reputation and drama
  o.fans = Math.round(o.fans * (1 + 0.003 + o.rep / 30000 + CONTENT.fans[bizOf(w).content]) * Math.min(1.02, streamers ** 0.1));
  // sponsors
  for (const sp of w.sponsors) {
    if (sp.failed || w.week > sp.endWeek) continue;
    o.money += sp.perWeek; add('sponsor', sp.perWeek);
    if (!sp.met && checkTarget(w, sp)) { sp.met = true; o.money += sp.bonus; add('sponsor', sp.bonus); feed(w, 'sponsorMet', { sponsor: sp.name, bonus: sp.bonus }, { important: true }); }
    if (!sp.met && w.week > sp.target.byWeek) { sp.failed = true; feed(w, 'sponsorFailed', { sponsor: sp.name }, { important: true }); o.rep = clamp(o.rep - 2, 0, 100); }
  }
  w.sponsors = w.sponsors.filter((s) => w.week <= s.endWeek + 4);
  // sponsor offers once the org has some following
  if (w.stage !== 'solo' && w.sponsors.filter((s) => !s.failed && w.week <= s.endWeek).length < 2 + Math.floor(o.rep / 35) + (unlocked(w, 'sponsors') ? 1 : 0) && rng.chance(0.12 + o.rep / 400) && !w.cards.some((c) => c.key === 'sponsorOffer')) {
    const name = rng.pick(SPONSOR_NAMES.filter((n) => !w.sponsors.some((s) => s.name === n)));
    if (name) {
      const ti = tierIndex(o.tier);
      // sponsors are a steady part of income, not most of it: wins and prizes should be (BALANCE.md)
      const per = Math.round((40 + o.fans * 0.01 + ti * ti * 40) * SPONSOR_SCALE / 10) * 10;
      const kinds: Sponsor['target']['kind'][] = ['wins', 'fans', 'tier'];
      const kind = rng.pick(kinds);
      const n = kind === 'wins' ? rng.int(3, 6) : kind === 'fans' ? Math.round(o.fans * 1.25) : ti + 1;
      const label = kind === 'wins' ? `Win ${n} matches` : kind === 'fans' ? `Reach ${n} fans` : `Reach the next tier`;
      const sp: Sponsor = { id: nid(w, 'sp'), name, perWeek: per, target: { kind, n, byWeek: w.week + 24, label }, bonus: per * 10, startWeek: w.week, endWeek: w.week + 40 };
      w.flags[`offer:${sp.id}`] = 1;
      (w as World & { pendingSponsor?: Sponsor }).pendingSponsor = sp;
      pushCard(w, 'sponsorOffer', name, '#F2C14E', `${name} offers $${per} a week. Target: ${label.toLowerCase()} in 24 weeks.`, [
        { label: 'Sign', effects: [{ k: 'money', v: per, label: `+$${per}/wk` }, { k: 'rep', v: -1, label: 'rep -1 if missed' }], action: 'signSponsor', arg: sp.id },
        { label: 'Pass', effects: [], action: 'none' },
      ], { sponsor: sp.id });
      w.flags[`sp:${sp.id}`] = 1;
      (w as unknown as { sponsorOffers: Record<string, Sponsor> }).sponsorOffers ??= {};
      (w as unknown as { sponsorOffers: Record<string, Sponsor> }).sponsorOffers[sp.id] = sp;
    }
  }
  if (o.money < -5000 && !w.failed && w.stage !== 'solo') {
    if (!w.flags.broke) { w.flags.broke = w.week; feed(w, 'broke', { money: o.money }, { important: true }); }
    else if (w.week - w.flags.broke > 24) { w.failed = { at: w.now, reason: 'The org ran out of money.' }; moment(w, 'relegation', 'Out of money', 'The org folds.'); }
  } else if (o.money >= 0) delete w.flags.broke;
}

function checkTarget(w: World, sp: Sponsor): boolean {
  const o = w.orgs[w.userOrgId!];
  if (sp.target.kind === 'fans') return o.fans >= sp.target.n;
  if (sp.target.kind === 'tier') return tierIndex(o.tier) >= sp.target.n;
  if (sp.target.kind === 'wins') {
    const wins = Object.values(w.matches).filter((m) => m.played && m.winner === o.id && m.week >= sp.startWeek).length;
    return wins >= sp.target.n;
  }
  return false;
}
