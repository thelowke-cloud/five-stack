// Scouting: trips, uncertain reports that narrow with each look, rivals watching the same prospects.
import { reactOf } from './player';
import { Rng, clamp } from './rng';
import type { World, Prospect, Scout, StatRange } from './world';
import type { Player, StatKey } from './types';
import { STAT_KEYS } from './types';
import { overall, ageOf, wageAsk } from './player';
import { TRAIT_BY_ID } from './traits';
import { PACING } from './pacing';
import { feed, rngOf, saveRng, tierIndex } from './game';
import { scoutNote } from './text/scoutNotes';
import { signPlayer } from './transfers';
import { REGION_BY_ID } from './names';

export const POT_TILES = ['D', 'C', 'B', 'A', 'S', 'S+'];
export function potTile(pot: number): number { return pot < 55 ? 0 : pot < 63 ? 1 : pot < 71 ? 2 : pot < 79 ? 3 : pot < 87 ? 4 : 5; }

export function sendScout(w: World, scoutId: string, region: string, now: number): boolean {
  const s = w.scouts.find((x) => x.id === scoutId);
  if (!s || (s.trip && s.trip.doneAt > now)) return false;
  const dur = PACING.scoutTripMs * (1.15 - s.skill / 200);
  s.trip = { region, startedAt: now, doneAt: now + dur };
  s.busyUntil = now + dur;
  return true;
}

function rangeFor(true_: number, width: number, rng: Rng): StatRange {
  const c = true_ + rng.gauss(0, width / 5);
  const lo = clamp(Math.round(c - width / 2), 1, 99), hi = clamp(Math.round(c + width / 2), 1, 99);
  return { lo: Math.min(lo, Math.round(true_)), hi: Math.max(hi, Math.round(true_)), seen: true };
}

export function lookWidth(s: Scout, looks: number): number { return Math.max(3, (34 - s.skill * 0.28) / Math.sqrt(looks)); }

function makeReport(w: World, s: Scout, p: Player, rng: Rng, prev?: Prospect): Prospect {
  const looks = (prev?.looks ?? 0) + 1;
  const width = lookWidth(s, looks);
  const ranges = {} as Record<StatKey, StatRange>;
  const unseenN = looks === 1 ? (s.skill < 50 ? 2 : s.skill < 65 ? 1 : 0) : 0;
  const unseen = rng.shuffle([...STAT_KEYS]).slice(0, unseenN);
  for (const k of STAT_KEYS) {
    if (prev && prev.ranges[k].seen) {
      // narrow around the truth, never wider than before
      const r = rangeFor(p.stats[k], width, rng);
      ranges[k] = { lo: Math.max(prev.ranges[k].lo, r.lo), hi: Math.min(prev.ranges[k].hi, r.hi), seen: true };
      if (ranges[k].lo > p.stats[k]) ranges[k].lo = Math.round(p.stats[k]);
      if (ranges[k].hi < p.stats[k]) ranges[k].hi = Math.round(p.stats[k]);
    } else ranges[k] = unseen.includes(k) ? { lo: 0, hi: 0, seen: false } : rangeFor(p.stats[k], width, rng);
  }
  // reaction in ms: about 2.5 ms of range per point of stat width, narrowing with each look
  const rt = reactOf(p, w.week), rw = width * 2.5;
  const rlo = Math.round(rt - rng.range(0.2, 0.8) * rw), rhi = Math.round(rlo + rw);
  const react: StatRange = prev?.react ? { lo: Math.max(prev.react.lo, Math.min(rlo, Math.round(rt))), hi: Math.min(prev.react.hi, Math.max(rhi, Math.round(rt))), seen: true } : { lo: Math.min(rlo, Math.round(rt)), hi: Math.max(rhi, Math.round(rt)), seen: true };
  const t = potTile(p.potential);
  const spread = looks >= 3 ? 0 : looks === 2 ? 1 : s.skill > 60 ? 1 : 2;
  const potLo = clamp(t - rng.int(0, spread), 0, 5), potHi = clamp(t + rng.int(0, spread), 0, 5);
  const shown = p.traits.filter((id) => prev?.shownTraits.includes(id) || !rng.chance((TRAIT_BY_ID[id]?.hidden ?? 0.5) * (1 - s.skill / 160) / looks));
  const rare = p.potential >= 87 || isOddGem(p);
  return {
    playerId: p.id, scoutId: s.id, foundAt: prev?.foundAt ?? w.now, looks, ranges, react, potLo, potHi, shownTraits: shown, hiddenCount: p.traits.length - shown.length,
    note: scoutNote(s, p, w.week, rng, looks), rare, watchers: prev?.watchers ?? [], rescoutAt: 0, status: prev?.status ?? 'open', askWage: wageAsk(p, w.week),
  };
}

export function isOddGem(p: Player): boolean {
  const s = p.stats;
  return (s.aim < 35 && (s.comms > 72 || s.sense > 72)) || (s.aim > 78 && s.util < 35);
}

/** Pick prospects from a region: free agents and players in low-tier orgs, weighted toward youth and potential. */
function findProspects(w: World, s: Scout, region: string, rng: Rng): Player[] {
  const userTier = w.userOrgId ? tierIndex(w.orgs[w.userOrgId].tier) : 0;
  const pool = Object.values(w.players).filter((p) => {
    if (p.retired || p.isUser || p.region !== region) return false;
    if (w.userOrgId && p.contract?.orgId === w.userOrgId) return false;
    if (w.prospects.some((x) => x.playerId === p.id && x.status !== 'lost')) return false;
    if (p.contract) { const o = w.orgs[p.contract.orgId]; if (!o || tierIndex(o.tier) > userTier) return false; }
    return ageOf(p, w.week) < 24;
  });
  const weight = (p: Player) => {
    const pot = p.potential;
    const eye = s.skill / 100; // good scouts find the real talent, bad ones bring back whoever was loud
    return Math.exp((pot - 60) / 10 * eye) * (isOddGem(p) ? 2 : 1) * (p.contract ? 0.5 : 1);
  };
  const out: Player[] = [];
  const n = rng.int(2, 3 + (s.skill > 60 ? 1 : 0));
  const copy = [...pool];
  for (let i = 0; i < n && copy.length; i++) {
    const p = rng.weighted(copy, copy.map(weight));
    out.push(p); copy.splice(copy.indexOf(p), 1);
  }
  return out;
}

/** Real-time scouting: finished trips and re-scouts. Called whenever time advances. */
export function scoutingTick(w: World, now: number) {
  const rng = rngOf(w);
  for (const s of w.scouts) {
    if (s.trip && s.trip.doneAt <= now) {
      const found = findProspects(w, s, s.trip.region, rng);
      for (const p of found) {
        const rep = makeReport(w, s, p, rng);
        w.prospects.push(rep);
        feed(w, rep.rare ? 'scoutRare' : 'scoutFound', { scout: s.name, player: p.handle, region: REGION_BY_ID[s.trip.region]?.name ?? s.trip.region }, { important: rep.rare, at: s.trip.doneAt });
      }
      s.trip = undefined;
    }
  }
  for (const pr of w.prospects) {
    if (pr.rescoutAt && pr.rescoutAt <= now && pr.status === 'open') {
      const p = w.players[pr.playerId];
      const s = w.scouts.find((x) => x.id === pr.scoutId) ?? w.scouts[0];
      if (p && s) { const upd = makeReport(w, s, p, rng, pr); Object.assign(pr, upd, { rescoutAt: 0 }); feed(w, 'scoutAgain', { scout: s.name, player: p.handle }, { at: pr.rescoutAt }); }
      pr.rescoutAt = 0;
    }
  }
  saveRng(w, rng);
}

export function scoutAgain(w: World, playerId: string, now: number): boolean {
  const pr = w.prospects.find((x) => x.playerId === playerId);
  if (!pr || pr.rescoutAt || pr.status !== 'open') return false;
  pr.rescoutAt = now + PACING.rescoutMs;
  return true;
}

/** Weekly: rival orgs notice the same prospects; watched prospects can be signed away. */
export function scoutingWeek(w: World, rng: Rng) {
  const user = w.userOrgId ? w.orgs[w.userOrgId] : null;
  for (const pr of w.prospects) {
    if (pr.status !== 'open' && pr.status !== 'trial') continue;
    const p = w.players[pr.playerId];
    if (!p || p.retired) { pr.status = 'lost'; continue; }
    if (p.contract && user && p.contract.orgId !== user.id && !pr.watchers.includes(p.contract.orgId)) {
      // already signed elsewhere while we waited
    }
    const allure = (p.potential - 55) / 40 + (pr.rare ? 0.3 : 0);
    if (rng.chance(clamp(0.05 + allure * 0.12, 0.02, 0.3))) {
      const cands = Object.values(w.orgs).filter((o) => !o.isUser && !pr.watchers.includes(o.id) && (!user || Math.abs(tierIndex(o.tier) - tierIndex(user.tier)) <= 2));
      if (cands.length) {
        const o = cands.find((x) => x.isRival && rng.chance(0.5)) ?? rng.pick(cands);
        pr.watchers.push(o.id);
        if (pr.watchers.length === 1) feed(w, 'rivalWatching', { org: o.name, player: p.handle }, {});
      }
    }
    if (pr.status === 'open' && pr.watchers.length && rng.chance(0.035 * pr.watchers.length * (1 + allure))) {
      const o = w.orgs[pr.watchers[0]];
      if (o && !p.isUser) {
        signPlayer(w, o, p, wageAsk(p, w.week));
        pr.status = 'lost'; pr.lostTo = o.id;
        feed(w, 'prospectLost', { org: o.name, player: p.handle }, { important: true });
      }
    }
  }
  w.prospects = w.prospects.filter((x) => x.status !== 'lost' || w.week - Math.floor((x.foundAt - w.epoch) / PACING.weekMs) < 30);
  void overall;
}
