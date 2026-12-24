// Round 6: careers and the business.
import { describe, it, expect } from 'vitest';
import { createWorld, userOrg, orgSide, ensureFive, teamFeatures, feed } from '../src/engine/game';
import { formTeam } from '../src/engine/solo';
import { resolveCard } from '../src/engine/drama';
import { askingWage, offerContract, bidForPlayer, releaseFromUser } from '../src/engine/roster';
import { transferWeek } from '../src/engine/transfers';
import { overall, ageOf } from '../src/engine/player';
import { REGIONS } from '../src/engine/names';
import { mainStyle } from '../src/engine/style';
import { playOf } from '../src/engine/playbook';
import { regionOf, homeRegion, leanBlend } from '../src/engine/regions';
import { PACING } from '../src/engine/pacing';
import { SAVE_VERSION, type World } from '../src/engine/world';
import { today } from '../src/engine/sleep';
import { migrate } from '../src/ui/store';
import { Rng } from '../src/engine/rng';
import {
  bizOf, bizWeek, BACKER, stipendOf, wageCap, wageBill, leaveBacker, leaveCost, makeGoal, goalMet, takePrize, windowOpen, windowChange, WINDOWS, rosterLock,
  tooYoung, agentOf, DEAL, termsMult, winBonusOf, payWinBonuses, startDrop, dropBlocked, dropUnits, DROP, streamFans, type Terms,
} from '../src/engine/business';

const T0 = 1_767_600_000_000;
function team(seed = 'r6'): World {
  const w = createWorld(seed, T0, 'tester');
  const me = w.players[w.userPlayerId]; me.peakRr = me.rr = 1300;
  formTeam(w, 'Test Five', 'TST', free(w).sort((a, b) => b.rr - a.rr).slice(10, 14).map((p) => p.id), T0);
  userOrg(w)!.money = 1e6;
  return w;
}
const free = (w: World) => Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser);
/** Run business weeks until the offer card is up. */
function offered(w: World): string {
  userOrg(w)!.tier = 'advanced'; w.week = Math.max(w.week, 10);
  for (let i = 0; i < 80; i++) { w.week++; bizWeek(w); const c = w.cards.find((x) => x.key === 'backerOffer'); if (c) return c.id; }
  throw new Error('no offer');
}
function backed(seed?: string): World { const w = team(seed); resolveCard(w, offered(w), 0); return w; }

describe('getting signed', () => {
  it('nobody calls a brand new team; results bring an offer; signing pays the bonus on the card, then weekly', () => {
    const w = team(); const o = userOrg(w)!;
    for (; w.week < 5; w.week++) bizWeek(w);
    expect(w.cards.some((c) => c.key === 'backerOffer')).toBe(false);
    const id = offered(w);
    const card = w.cards.find((c) => c.id === id)!; const bonus = card.choices[0].effects.find((e) => e.k === 'money')!.v;
    const before = o.money;
    resolveCard(w, id, 0);
    const b = bizOf(w).backer!;
    expect(o.money - before).toBe(bonus);
    expect(bonus).toBe(stipendOf(o, b.kind) * BACKER.bonusWeeks);
    expect(w.ledger.backer).toBe(bonus);
    const m = o.money; w.week++; bizWeek(w);
    expect(o.money - m).toBe(stipendOf(o, b.kind));
  });
  it('staying independent keeps every prize and the phone goes quiet for a while', () => {
    const w = team(); resolveCard(w, offered(w), 1);
    expect(bizOf(w).backer).toBeNull();
    for (let i = 0; i < BACKER.again - 1; i++) { w.week++; bizWeek(w); }
    expect(w.cards.some((c) => c.key === 'backerOffer')).toBe(false);
    bizOf(w).share = 0;
    expect(takePrize(w, 1000)).toEqual({ net: 1000, cut: 0, shares: 0 });
  });
  it('less control: a cut of the prizes and a cap on the wage bill', () => {
    const w = backed(); const b = bizOf(w); b.share = 20;
    const cut = Math.round(1000 * BACKER[b.backer!.kind].cut);
    const r = takePrize(w, 1000);
    expect(r).toEqual({ cut, shares: Math.round((1000 - cut) * 0.2), net: 1000 - cut - Math.round((1000 - cut) * 0.2) });
    const cap = wageCap(w)!;
    const p = free(w)[0];
    const res = offerContract(w, p.id, cap + 1);
    expect(res.ok).toBe(false); expect(res.reason).toContain('cap the wage bill');
    expect(wageBill(w)).toBeLessThanOrEqual(cap);
  });
  it('a target met pays and builds trust; two misses in a row end the deal, and the career goes on', () => {
    const w = backed(); const o = userOrg(w)!; const b = bizOf(w).backer!; const t0 = b.trust;
    expect(b.goal.label).toBe('Reach Elite');
    o.tier = 'elite'; w.week++; bizWeek(w);
    expect(b.met).toBe(1); expect(b.trust).toBe(t0 + BACKER.met); expect(b.goal.label).toBe('Reach Contender');
    b.trust = BACKER[b.kind].trust;
    for (let i = 0; i < 2; i++) { w.week = b.goal.byWeek; bizWeek(w); }
    expect(b.missed).toBe(2); expect(bizOf(w).backer).toBeNull(); expect(w.failed).toBeUndefined();
  });
  it('the deadline is on the agenda, and asking for time works once', () => {
    const w = backed(); const g = bizOf(w).backer!.goal, by = g.byWeek, trust = bizOf(w).backer!.trust;
    w.week = by - 4; bizWeek(w);
    expect(today(w).some((a) => a.kind === 'deadline' && a.text.startsWith(g.label))).toBe(true);
    const c = w.cards.find((x) => x.key === 'backerDeadline')!;
    expect(c.choices[0].action).toBe('goalTime'); resolveCard(w, c.id, 0);
    expect(g.byWeek).toBe(by + BACKER.extraWeeks); expect(bizOf(w).backer!.trust).toBe(trust + BACKER.extraTrust);
    w.week = g.byWeek - 4; bizWeek(w);
    expect(w.cards.find((x) => x.key === 'backerDeadline')!.choices.some((x) => x.action === 'goalTime')).toBe(false);
  });
  it('leaving early costs what the page says; a deal that runs out comes back as an offer', () => {
    const w = backed(); const o = userOrg(w)!, cost = leaveCost(w), m = o.money;
    expect(leaveBacker(w)).toBe(true); expect(m - o.money).toBe(cost); expect(bizOf(w).backer).toBeNull();
    const v = backed('r6b'); const b = bizOf(v).backer!; b.goal.byWeek = b.untilWeek + 50; b.goal.warned = true; v.week = b.untilWeek; bizWeek(v);
    const c = v.cards.find((x) => x.key === 'backerOffer')!; expect(c.choices[1].label).toBe('Go independent');
    resolveCard(v, c.id, 1); expect(bizOf(v).backer).toBeNull();
  });
  it('above the ladder the target is the circuit', () => {
    const w = team(); const o = userOrg(w)!; o.tier = 'challengers';
    const g = makeGoal(w, 'patient'); expect(g.kind).toBe('circuit'); expect(goalMet(w, g)).toBe(false);
    w.comps.k = { id: 'k', name: 'Kickoff', kind: 'kickoff', tier: 'circuit', season: 1, teams: [o.id], format: 'elim', bo: 3, startWeek: w.week, weekStep: 1, matchIds: [], done: true, placements: [o.id], prizes: [], points: [], stage: 0.5, lan: true };
    expect(goalMet(w, g)).toBe(true);
    expect(makeGoal(w, 'patient').kind).toBe('top4');
  });
});

describe('transfer windows and the roster lock', () => {
  it('windows open and shut on their weeks, and the count to the change is right', () => {
    for (let ws = 0; ws < PACING.weeksPerSeason; ws++) {
      expect(windowOpen(ws)).toBe(WINDOWS.some(([a, b]) => ws >= a && ws <= b));
      const n = windowChange(ws); expect(windowOpen(ws + n)).toBe(!windowOpen(ws)); expect(windowOpen(ws + n - 1)).toBe(windowOpen(ws));
    }
  });
  it('outside a window nobody moves between orgs; free agents still sign', () => {
    const w = team(); w.week = 10;
    const seller = Object.values(w.orgs).find((x) => !x.isUser && x.tier === 'open')!; const p = w.players[seller.roster[0]];
    const r = bidForPlayer(w, p.id, 1e5, 1e4); expect(r.ok).toBe(false); expect(r.reason).toContain('window');
    for (const x of Object.values(w.players)) x.formHistory = [1.5, 1.5, 1.5, 1.5];
    const home = () => JSON.stringify(Object.values(w.orgs).map((x) => x.roster));
    for (const x of Object.values(w.players)) if (x.contract) x.contract.untilWeek = 999;
    for (const x of Object.values(w.players)) x.birthWeek = w.week - 21 * PACING.weeksPerSeason;
    const before = home(); transferWeek(w, new Rng('t')); expect(home()).toBe(before);
    w.week = 24; for (let i = 0; i < 4; i++) transferWeek(w, new Rng(`t${i}`)); expect(home()).not.toBe(before);
    w.week = 10; const fa = free(w)[3]; expect(offerContract(w, fa.id, askingWage(w, fa.id)).ok).toBe(true);
  });
  it('the roster locks while you are alive in a playoff, and only then', () => {
    const w = team(); const o = userOrg(w)!;
    w.comps.po = { id: 'po', name: 'Open Ladder Playoffs', kind: 'ladder', tier: 'open', parent: 'x', season: 1, teams: [o.id], format: 'elim', lives: 1, losses: { [o.id]: 0 }, bo: 3, startWeek: 0, weekStep: 1, matchIds: [], done: false, placements: [], prizes: [], points: [], stage: 0, lan: false };
    expect(rosterLock(w)).toContain('Open Ladder Playoffs');
    const fa = free(w)[0]; expect(offerContract(w, fa.id, 1e4).reason).toContain('Roster lock');
    expect(releaseFromUser(w, o.roster[1])).toBe(false);
    w.comps.po.losses![o.id] = 1; expect(rosterLock(w)).toBeNull();
  });
});

describe('the age limit', () => {
  it('a 17-year-old sits out the circuit, plays the ladder, and is in from their birthday', () => {
    const w = team(); const o = userOrg(w)!; w.week = 10;
    for (const id of o.roster) w.players[id].birthWeek = w.week - 21 * PACING.weeksPerSeason;
    const kid = w.players[o.roster[2]]; kid.birthWeek = w.week - 17 * PACING.weeksPerSeason;
    const mk = (tier: string) => { w.comps.c = { id: 'c', name: 'C', kind: tier === 'circuit' ? 'cup' : 'ladder', tier, season: 1, teams: [], format: 'elim', bo: 3, startWeek: 0, weekStep: 1, matchIds: [], done: false, placements: [], prizes: [], points: [], stage: 0, lan: false }; w.matches.m = { id: 'm', compId: 'c', label: 'x', week: 10, at: w.now, a: o.id, b: w.rivalOrgId, bo: 3, key: false, played: false }; };
    expect(tooYoung(kid, w.week)).toBe(true);
    mk('open'); ensureFive(w, o, false); expect(o.roster.length).toBe(5);
    expect(orgSide(w, o, null, 'm').players.some((p) => p.id === kid.id)).toBe(true);
    mk('circuit'); ensureFive(w, o, true); expect(o.roster.length).toBe(6);
    const side = orgSide(w, o, null, 'm');
    expect(side.players.length).toBe(5); expect(side.players.concat(side.bench).every((p) => !tooYoung(p, w.week))).toBe(true);
    expect(teamFeatures(w, o.id, undefined, true)).not.toEqual(teamFeatures(w, o.id));
    kid.birthWeek -= PACING.weeksPerSeason; expect(orgSide(w, o, null, 'm').players.some((p) => p.id === kid.id)).toBe(true);
  });
  it('no circuit team starts a career with someone under age', () => {
    const w = createWorld('ages', T0, 't');
    for (const o of Object.values(w.orgs)) if (o.tier === 'circuit') for (const id of o.roster) expect(ageOf(w.players[id], 0)).toBeGreaterThanOrEqual(18);
  });
});

describe('agents and clauses', () => {
  it('every free agent accepts the exact price on the button, for every deal', () => {
    const w = team();
    const bad: string[] = [];
    const list = free(w).map((p) => p.id);
    for (const [i, id] of list.entries()) for (const clause of ['none', 'release', 'winBonus', 'starter'] as const) {
      const t: Terms = { weeks: [40, 80, 120][i % 3], clause }; const wage = askingWage(w, id, t);
      const keep = { roster: [...userOrg(w)!.roster], money: userOrg(w)!.money, contract: w.players[id].contract };
      const r = offerContract(w, id, wage, t);
      if (!r.ok) bad.push(`${id} ${clause} ${wage}: ${r.reason}`);
      Object.assign(userOrg(w)!, { roster: keep.roster, money: keep.money }); w.players[id].contract = null;
    }
    expect(bad).toEqual([]);
  });
  it('good players have agents: the fee is paid, and leaving out what the agent wants costs more', () => {
    const w = team(); const p = free(w).find((x) => overall(x.stats) >= 60 && agentOf(x)!.wants === 'release')!;
    expect(termsMult(p, { weeks: 80, clause: 'none' })).toBeCloseTo(DEAL.snub);
    expect(termsMult(p, { weeks: 80, clause: 'release' })).toBeCloseTo(DEAL.clause.release);
    const t: Terms = { weeks: 80, clause: 'release' }, wage = askingWage(w, p.id, t), o = userOrg(w)!, m = o.money;
    expect(offerContract(w, p.id, wage, t).ok).toBe(true);
    expect(m - o.money).toBe(wage * DEAL.signingFee); expect(p.contract).toMatchObject({ clause: 'release', buyout: wage * DEAL.releaseFee });
    expect(agentOf(free(w).find((x) => overall(x.stats) < 50 && !x.traits.includes('mercenary'))!)).toBeNull();
  });
  it('a release clause: a bigger org takes the player in a window, and never outside one; matching drops the clause', () => {
    const w = team(); const o = userOrg(w)!; const p = free(w).sort((a, b) => overall(b.stats) - overall(a.stats))[0];
    offerContract(w, p.id, askingWage(w, p.id, { weeks: 120, clause: 'release' }), { weeks: 120, clause: 'release' });
    for (const x of Object.values(w.orgs)) if (!x.isUser) x.roster = x.roster.slice(0, 5);
    bizOf(w).nextOfferWeek = 999;
    for (w.week = 5; w.week < 23; w.week++) bizWeek(w);
    expect(w.cards.some((c) => c.key === 'clauseMet')).toBe(false);
    for (let y = 0; y < 6 && !w.cards.some((c) => c.key === 'clauseMet'); y++) for (w.week = 56 * y + 23; w.week < 56 * y + 27; w.week++) bizWeek(w);
    const c = w.cards.find((x) => x.key === 'clauseMet')!; expect(c).toBeTruthy();
    const sold = structuredClone(w); resolveCard(sold, sold.cards.find((x) => x.key === 'clauseMet')!.id, 1);
    expect(sold.orgs[o.id].roster).not.toContain(p.id); expect(sold.orgs[o.id].money - o.money).toBe(p.contract!.buyout);
    const wage = p.contract!.wage; resolveCard(w, c.id, 0);
    expect(p.contract!.clause).toBeUndefined(); expect(p.contract!.wage).toBeGreaterThan(wage); expect(o.roster).toContain(p.id);
  });
  it('a promised starter walks after six weeks on the bench; win bonuses are paid', () => {
    const w = team(); const o = userOrg(w)!; bizOf(w).nextOfferWeek = 999; const [p, q] = free(w).slice(5, 7);
    offerContract(w, p.id, 1000, { weeks: 80, clause: 'starter' });
    expect(o.roster.indexOf(p.id)).toBe(5);
    p.benchWeeks = 5; bizWeek(w); expect(o.roster).toContain(p.id);
    p.benchWeeks = 6; w.week++; bizWeek(w); expect(o.roster).not.toContain(p.id); expect(p.contract).toBeNull();
    offerContract(w, q.id, 1000, { weeks: 80, clause: 'winBonus' }); const m = o.money; payWinBonuses(w); expect(m - o.money).toBe(winBonusOf(1000));
  });
});

describe('prize split, streams, jersey drops', () => {
  it('the split moves morale by what the players expect, and nothing at a fifth', () => {
    for (const [share, sign] of [[0, -1], [20, 0], [40, 1]] as const) {
      const w = team(); const o = userOrg(w)!; bizOf(w).share = share; const p = w.players[o.roster[1]], m = p.morale;
      takePrize(w, 1000); expect(Math.sign(p.morale - m)).toBe(sign); expect(w.ledger.prize + w.ledger.shares).toBe(1000 - share * 10);
    }
  });
  it('a streamer brings fans and money, tires when it is a lot, and sulks when it is off', () => {
    const w = team(); const o = userOrg(w)!; o.fans = 10000; bizOf(w).nextOfferWeek = 999; const p = w.players[o.roster[1]];
    for (const id of o.roster) w.players[id].traits = w.players[id].traits.filter((t) => t !== 'streamer'); expect(streamFans(w)).toBe(1); p.traits.push('streamer');
    const run = (lv: 0 | 1 | 2) => { const c = structuredClone(w); bizOf(c).streams[p.id] = lv; const x = c.players[p.id], m = userOrg(c)!.money, f = x.fatigue, mo = x.morale; bizWeek(c); return { inc: userOrg(c)!.money - m, fat: x.fatigue - f, mor: x.morale - mo, fans: streamFans(c) }; };
    const [off, some, lots] = [run(0), run(1), run(2)];
    expect(off.inc).toBe(0); expect(off.mor).toBeLessThan(0); expect(some.inc).toBeGreaterThan(0); expect(some.fat).toBe(0);
    expect(lots.inc).toBe(some.inc * 2); expect(lots.fat).toBeGreaterThan(0); expect(lots.fans).toBeGreaterThan(some.fans); expect(off.fans).toBe(1);
  });
  it('a jersey drop is a bet: the money goes out, shirts sell for six weeks, winners sell more', () => {
    const w = team(); const o = userOrg(w)!; bizOf(w).nextOfferWeek = 999; expect(dropBlocked(w)).toContain('fans'); o.fans = 20000;
    const run = (win: boolean, size: string) => {
      const c = structuredClone(w), oo = userOrg(c)!, m = oo.money, units = dropUnits(c, size);
      for (let i = 0; i < 8; i++) c.matches[`x${i}`] = { id: `x${i}`, compId: 'none', label: '', week: 0, at: i, a: oo.id, b: c.rivalOrgId, bo: 1, key: false, played: true, winner: win ? oo.id : c.rivalOrgId };
      expect(startDrop(c, size).ok).toBe(true); expect(m - oo.money).toBe(units * DROP.cost); expect(startDrop(c, size).ok).toBe(false);
      for (let i = 0; i < DROP.weeks; i++) { c.week++; bizWeek(c); }
      expect(bizOf(c).drop).toBeNull(); return c.ledger.merch;
    };
    expect(run(true, 'large')).toBeGreaterThan(run(false, 'large'));
    expect(run(false, 'large')).toBeLessThan(run(false, 'small'));   // printing big and losing is a mistake
    expect(run(true, 'large')).toBeGreaterThan(run(true, 'small'));  // printing small and winning leaves money on the table
  });
});

describe('regions', () => {
  it('the ladder is mostly home, the circuit is not, and teams share a language', () => {
    let lad = 0, ladN = 0, cir = 0, cirN = 0, own = 0, n = 0;
    for (let s = 0; s < 6; s++) {
      const w = createWorld(`reg${s}`, T0, 't'), h = homeRegion(w);
      for (const o of Object.values(w.orgs)) {
        const r = regionOf(w, o);
        if (o.tier === 'circuit') { cirN++; if (r === h) cir++; } else { ladN++; if (r === h) lad++; }
        for (const id of o.roster) { n++; if (w.players[id].region === r) own++; }
      }
    }
    expect(lad / ladN).toBeGreaterThan(0.5); expect(cir / cirN).toBeLessThan(0.3); expect(own / n).toBeGreaterThan(0.55);
  });
  it('a region leans the way its teams play without fixing it', () => {
    for (const r of REGIONS) { const b = leanBlend({ tempo: 1 / 3, structure: 1 / 3, reads: 1 / 3 }, r.id, 'circuit'); expect(mainStyle(b)).toBe(r.lean); expect(b[r.lean]).toBeLessThan(0.7); }
    const w = createWorld('styles', T0, 't'); const top = new Set(Object.values(w.orgs).filter((o) => o.tier === 'circuit').map((o) => mainStyle(playOf(w, o).blend)));
    expect(top.size).toBe(3);
  });
});

describe('save migration (v9)', () => {
  it('a v8 save gets the business and home regions, and plays on', () => {
    const w = team('mig9'); const raw = JSON.parse(JSON.stringify(w)); raw.version = 8; delete raw.biz;
    for (const l of [raw.ledger, raw.ledgerSeason, raw.stats.incomeBySource]) for (const k of ['backer', 'cut', 'shares', 'content']) delete l[k];
    for (const o of Object.values(raw.orgs) as { region?: string }[]) delete o.region;
    const m = migrate(raw); expect(m.version).toBe(SAVE_VERSION); expect(m.ledger.backer).toBe(0); expect(bizOf(m).backer).toBeNull();
    m.week++; bizWeek(m); takePrize(m, 500); expect(Number.isFinite(m.ledger.shares)).toBe(true);
    expect(REGIONS.some((r) => r.id === regionOf(m, Object.values(m.orgs)[0]))).toBe(true); void feed;
  });
});
