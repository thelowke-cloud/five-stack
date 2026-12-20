// Part 3: unit tests for the competition, contract, scouting, money and save systems.
import { describe, it, expect } from 'vitest';
import { DAY_MS } from '../src/engine/days';
import { econDay } from '../src/engine/economy';
import { Rng } from '../src/engine/rng';
import { roundRobin, nextElimRound, elimFinished, elimPlacements, newTable, sortTable, type Competition } from '../src/engine/comps';
import { createWorld, advance, LADDER, applyThreeOfFive, userOrg, tierIndex , TOP_TWO_FROM } from '../src/engine/game';
import { formTeam } from '../src/engine/solo';
import { offerContract, releaseFromUser, bidForPlayer, askingWage } from '../src/engine/roster';
import { sendScout, scoutingTick, scoutAgain, lookWidth } from '../src/engine/scouting';
import { econWeek } from '../src/engine/economy';
import { payForResult, winsToClinch, promotionTrack, idleOffer, WIN_BONUS } from '../src/engine/ladder';
import { migrate } from '../src/ui/store';
import { SAVE_VERSION, type World } from '../src/engine/world';
import { HOUR } from '../src/engine/clock';
import { PACING } from '../src/engine/pacing';
import { REGIONS } from '../src/engine/names';

const T0 = 1_700_000_000_000;
function withTeam(seed = 't1'): World {
  const w = createWorld(seed, T0, 'tester');
  const me = w.players[w.userPlayerId]; me.peakRr = 1300; me.rr = 1300;
  const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).sort((a, b) => b.rr - a.rr).slice(10, 14);
  formTeam(w, 'Test Five', 'TST', fa.map((p) => p.id), T0);
  return w;
}
function elimComp(n: number, lives: number, stopAt = 1): Competition {
  const teams = Array.from({ length: n }, (_, i) => `t${i}`);
  return { id: 'c', name: 'x', kind: 'kickoff', tier: 'circuit', season: 1, teams, format: 'elim', lives, stopAt, losses: Object.fromEntries(teams.map((t) => [t, 0])), outOrder: [], rounds: [], bo: 3, startWeek: 0, weekStep: 1, matchIds: [], done: false, placements: [], prizes: [], points: [], stage: 0.5, lan: true };
}
/** Play an elimination to the end; the better seed (lower number) wins with probability p. */
function playOut(c: Competition, rng: Rng, p = 0.7): number {
  let rounds = 0;
  while (!elimFinished(c) && rounds < 60) {
    const pairs = nextElimRound(c, c.teams, rng);
    expect(pairs.length).toBeGreaterThan(0);
    for (const [a, b] of pairs) {
      const aWins = (c.teams.indexOf(a) < c.teams.indexOf(b)) === rng.chance(p);
      const loser = aWins ? b : a;
      c.losses![loser]++;
      if (c.losses![loser] >= (c.lives ?? 1)) c.outOrder!.push(loser);
    }
    rounds++;
  }
  return rounds;
}

describe('leagues and brackets', () => {
  it('a round robin has every pair exactly once over n-1 matchdays', () => {
    const teams = ['a', 'b', 'c', 'd', 'e', 'f'];
    const days = roundRobin(teams);
    expect(days.length).toBe(5);
    const seen = new Set<string>();
    for (const d of days) { const inDay = new Set<string>(); for (const [x, y] of d) { expect(inDay.has(x) || inDay.has(y)).toBe(false); inDay.add(x); inDay.add(y); seen.add([x, y].sort().join()); } }
    expect(seen.size).toBe(15);
  });
  it('tables sort by points, then map difference, then round difference', () => {
    const t = newTable(['a', 'b', 'c']);
    t.a.pts = 6; t.b.pts = 6; t.b.mw = 2; t.c.pts = 9;
    expect(sortTable(Object.values(t)).map((r) => r.org)).toEqual(['c', 'b', 'a']);
  });
  it('a four-team playoff is two semi-finals and a final with one champion', () => {
    const c = elimComp(4, 1); const rng = new Rng('po');
    const first = nextElimRound(c, c.teams, rng);
    expect(first.map(([a, b]) => [a, b])).toEqual([['t0', 't3'], ['t1', 't2']]); // seeded 1v4, 2v3
    const rounds = playOut(c, rng);
    expect(rounds).toBe(2);
    const pl = elimPlacements(c);
    expect(pl.length).toBe(4);
    expect(c.losses![pl[0]]).toBe(0);
    expect(c.losses![pl[1]]).toBe(1);
  });
  it('the triple-elimination Kickoff ends with one team, every other team out on its third loss', () => {
    for (let s = 0; s < 20; s++) {
      const c = elimComp(12, 3); const rng = new Rng('ko' + s);
      playOut(c, rng);
      const pl = elimPlacements(c);
      expect(pl.length).toBe(12);
      expect(new Set(pl).size).toBe(12);
      expect(c.losses![pl[0]]).toBeLessThan(3);
      for (const t of pl.slice(1)) expect(c.losses![t]).toBe(3);
      // eliminated in order: the last one out finishes second
      expect(pl[1]).toBe(c.outOrder![c.outOrder!.length - 1]);
    }
  });
  it('a qualifier stops at its qualifying places', () => {
    const c = elimComp(12, 2, 4); const rng = new Rng('q');
    playOut(c, rng);
    expect(c.teams.filter((t) => c.losses![t] < 2).length).toBe(4);
  });
});

describe('ladder promotion and relegation', () => {
  it('the playoff finalists go up (from TOP_TWO_FROM; every division since round 3), the bottom of the division above comes down, every division keeps six', () => {
    const w = createWorld('ladder', T0, 'tester');
    const before = new Map(Object.values(w.orgs).map((o) => [o.id, o.tier]));
    let now = T0;
    // the first split starts at week 4; run it to the end of its playoffs (just before the next split)
    const end = T0 + (2 * PACING.ladderSplitWeeks) * PACING.weekMs - HOUR;
    while (now < end) { now += HOUR; advance(w, now, { present: false, autoKey: true }); }
    const playoffs = Object.values(w.comps).filter((c) => c.kind === 'ladder' && c.parent && c.done);
    expect(playoffs.length).toBeGreaterThanOrEqual(5);
    for (const po of playoffs) {
      const d = po.group!;
      const ups = po.placements.slice(0, d >= TOP_TWO_FROM ? 2 : 1);
      for (const id of ups) {
        if (d + 1 < LADDER.length) expect(w.orgs[id].tier === LADDER[d + 1] || before.get(id) !== LADDER[d]).toBe(true);
        else expect((w.flags[`promo:${id}`] ?? 0) > 0 || w.orgs[id].tier === 'challengers').toBe(true);
      }
    }
    // someone came down from every division that received a team
    const down = Object.values(w.orgs).filter((o) => LADDER.includes(before.get(o.id) as typeof LADDER[number]) && tierIndex(o.tier) < tierIndex(before.get(o.id)!));
    expect(down.length).toBeGreaterThan(0);
    // the next split rebalances to six per division
    for (let h = 0; h < 2; h++) { now += HOUR; advance(w, now, { present: false, autoKey: true }); }
    for (const t of LADDER) expect(Object.values(w.orgs).filter((o) => o.tier === t).length).toBe(PACING.ladderGroupSize);
  }, 120000);
  it('the promotion track says exactly how many wins secure the playoff', () => {
    const w = withTeam('track');
    let now = T0;
    for (let h = 0; h < 4; h++) { now += HOUR; advance(w, now, { present: false, autoKey: true }); }
    const t = promotionTrack(w)!;
    expect(t).toBeTruthy();
    expect(t.need.length).toBeGreaterThan(10);
    const lg = Object.values(w.comps).find((c) => c.kind === 'ladder' && !c.parent && c.teams.includes(w.userOrgId!));
    if (lg) {
      const k = winsToClinch(lg, w, w.userOrgId!, 4);
      if (k !== null && k > 0) expect(t.need).toContain(`Win ${k}`);
    }
  });
  it('when nothing is on today or tomorrow there is always something to play (round 5: in days)', () => {
    const w = withTeam('idle');
    for (const m of Object.values(w.matches)) if (m.a === w.userOrgId || m.b === w.userOrgId) m.at = T0 + 10 * DAY_MS;
    const opp = Object.values(w.orgs).find((o) => !o.isUser && o.tier === 'open')!;
    w.matches.fake = { id: 'fake', compId: 'none', label: 'Matchday 1', week: 0, at: T0 + 10 * DAY_MS, a: w.userOrgId, b: opp.id, bo: 1, key: false, played: false };
    expect(idleOffer(w, T0)).toBe(true);
    expect(idleOffer(w, T0 + 8.5 * DAY_MS)).toBe(false);
    // and not again within a week of the last quick cup
    w.flags.quickCupAt = T0 - 3 * DAY_MS;
    expect(idleOffer(w, T0)).toBe(false);
  });
});

describe('circuit points', () => {
  it('open teams keep points only while three of the five who earned them still start', () => {
    const w = withTeam('pts');
    const o = userOrg(w)!;
    o.circuitPoints = 9; o.pointsCore = o.roster.slice(0, 5);
    // two changes: still three of five
    const spare = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).slice(0, 3).map((p) => p.id);
    o.roster = [...o.roster.slice(0, 3), spare[0], spare[1]];
    applyThreeOfFive(w, [o.id]);
    expect(o.circuitPoints).toBe(9);
    o.roster = [o.roster[0], o.roster[1], spare[0], spare[1], spare[2]];
    applyThreeOfFive(w, [o.id]);
    expect(o.circuitPoints).toBe(0);
  });
  it('partner orgs keep their points whatever the roster', () => {
    const w = withTeam('pts2');
    const o = userOrg(w)!; o.partner = true; o.circuitPoints = 5; o.pointsCore = ['x', 'y', 'z'];
    applyThreeOfFive(w, [o.id]);
    expect(o.circuitPoints).toBe(5);
  });
});

describe('contracts and buyouts', () => {
  it('a low offer is refused, a fair one signs, release pays a quarter of what is left', () => {
    const w = withTeam('con');
    const o = userOrg(w)!; o.money = 100000;
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).sort((a, b) => b.rr - a.rr)[20];
    const ask = askingWage(w, fa.id);
    expect(offerContract(w, fa.id, Math.round(ask * 0.5)).ok).toBe(false);
    expect(offerContract(w, fa.id, ask).ok).toBe(true);
    expect(fa.contract?.orgId).toBe(o.id);
    const left = Math.max(0, fa.contract!.untilWeek - w.week) * fa.contract!.wage * 0.25;
    const before = o.money;
    expect(releaseFromUser(w, fa.id)).toBe(true);
    expect(before - o.money).toBe(Math.round(left));
    expect(fa.contract).toBeNull();
  });
  it('a bid below the buyout fails; at the buyout the fee moves and the player signs', () => {
    const w = withTeam('buy');
    const o = userOrg(w)!; o.money = 1e6;
    const seller = Object.values(w.orgs).find((x) => !x.isUser && x.tier === 'open' && !x.isRival)!;
    const p = w.players[seller.roster[0]];
    const fee = p.contract!.buyout;
    expect(bidForPlayer(w, p.id, fee - 1, askingWage(w, p.id) * 2).ok).toBe(false);
    const sellerBefore = seller.money;
    const r = bidForPlayer(w, p.id, fee, askingWage(w, p.id) * 2);
    expect(r.ok).toBe(true);
    expect(p.contract!.orgId).toBe(o.id);
    expect(seller.money - sellerBefore).toBe(fee);
    expect(seller.roster.includes(p.id)).toBe(false);
  });
});

describe('scouting', () => {
  it('ranges narrow with each look and always contain the truth', () => {
    const w = withTeam('sc');
    let now = T0;
    const s = w.scouts[2];
    expect(sendScout(w, s.id, REGIONS[0].id, now)).toBe(true);
    now += PACING.scoutTripMs + 1000; scoutingTick(w, now);
    expect(w.prospects.length).toBeGreaterThan(0);
    const pr = w.prospects[0]; const p = w.players[pr.playerId];
    const width0 = Object.values(pr.ranges).filter((r) => r.seen).reduce((a, r) => a + r.hi - r.lo, 0) / Object.values(pr.ranges).filter((r) => r.seen).length;
    for (let i = 0; i < 2; i++) { expect(scoutAgain(w, p.id, now)).toBe(true); now += PACING.rescoutMs + 1000; scoutingTick(w, now); }
    const pr2 = w.prospects.find((x) => x.playerId === p.id)!;
    const width2 = Object.values(pr2.ranges).reduce((a, r) => a + r.hi - r.lo, 0) / 6;
    expect(width2).toBeLessThan(width0);
    for (const [k, r] of Object.entries(pr2.ranges)) { expect(r.lo).toBeLessThanOrEqual(Math.round((p.stats as Record<string, number>)[k]) + 1); expect(r.hi).toBeGreaterThanOrEqual(Math.round((p.stats as Record<string, number>)[k]) - 1); }
    expect(lookWidth(s, 3)).toBeLessThan(lookWidth(s, 1));
  });
});

describe('income and wages', () => {
  it('a week pays wages and staff and adds merch; wins pay a bonus by tier with a streak bonus', () => {
    const w = withTeam('inc');
    const o = userOrg(w)!; o.money = 5000; o.fans = 1000;
    const wages = o.roster.reduce((s, id) => s + (w.players[id]?.contract?.wage ?? 0), 0);
    const merch = Math.round(o.fans * 0.022);
    const before = o.money;
    econWeek(w, new Rng('e'));
    for (let d = 0; d < 7; d++) econDay(w);   // round 5: wages are paid daily, a seventh each morning
    expect(o.money).toBeLessThanOrEqual(before - wages + merch + 8);
    expect(Math.abs(w.ledger.wages + wages)).toBeLessThanOrEqual(4);
    expect(w.ledger.merch).toBeGreaterThan(0);
    const opp = Object.values(w.orgs).find((x) => !x.isUser && x.tier === 'open')!;
    w.comps.lg = { id: 'lg', name: 'Open Ladder', kind: 'ladder', tier: 'open', season: 1, teams: [o.id, opp.id], format: 'league', bo: 1, startWeek: 0, weekStep: 1, matchIds: ['m1'], done: false, placements: [], prizes: [], points: [], stage: 0, lan: false };
    const m = { id: 'm1', compId: 'lg', label: 'Matchday 1', week: 0, at: T0, a: o.id, b: opp.id, bo: 1 as const, key: false, played: false };
    w.matches.m1 = m;
    w.flags.winStreak = 2;
    const pay = payForResult(w, m, true)!;
    expect(pay.win).toBe(WIN_BONUS[0]);
    expect(pay.streak).toBeGreaterThan(0);
    expect(payForResult(w, m, false)).toBeNull();
    expect(w.flags.winStreak).toBe(0);
  });
});

describe('saves', () => {
  it('a world survives export and import unchanged', () => {
    const w = withTeam('save');
    const json = JSON.stringify({ app: 'five-stack', version: SAVE_VERSION, world: w });
    const back = migrate(JSON.parse(json).world);
    expect(JSON.stringify(back)).toBe(JSON.stringify(w));
  });
  it('an old save migrates to the current version', () => {
    const w = withTeam('old') as World & Record<string, unknown>;
    const raw = JSON.parse(JSON.stringify(w)) as Record<string, unknown>;
    raw.version = 2;
    delete raw.practiceFocus; delete raw.trainingFocus; delete raw.stats; delete raw.reviews; delete raw.scrims; delete raw.relations;
    for (const o of Object.values(raw.orgs as Record<string, Record<string, unknown>>)) delete o.play;
    const m = migrate(raw);
    expect(m.version).toBe(SAVE_VERSION);
    expect(m.stats.incomeBySource).toBeTruthy();
    expect(m.reviews).toEqual({});
    expect(m.scrims).toEqual([]);
    // playbooks come back on first use
    let now = T0;
    for (let h = 0; h < 3; h++) { now += HOUR; advance(m, now, { present: false, autoKey: true }); }
    expect(Object.values(m.orgs).filter((o) => o.roster.length).every((o) => !!o.play)).toBe(true);
  });
});

describe('trials', () => {
  it('sessions narrow the report and can show hidden traits; then sign or release; a watching rival can sign mid-trial', async () => {
    const { startTrial, trialSession, endTrial, trialsWeek, TRIAL_SESSIONS } = await import('../src/engine/trials');
    const w = withTeam('trial');
    const o = userOrg(w)!; o.money = 1e6;
    let now = T0;
    sendScout(w, w.scouts[0].id, REGIONS[1].id, now);
    now += PACING.scoutTripMs + 1000; scoutingTick(w, now);
    const pr = w.prospects.find((x) => !w.players[x.playerId].contract)!;
    expect(pr).toBeTruthy();
    const p = w.players[pr.playerId];
    p.traits = ['nervous', 'grinder']; pr.shownTraits = []; pr.hiddenCount = 2;
    const width = (x: typeof pr) => Object.values(x.ranges).filter((r) => r.seen).reduce((a, r) => a + r.hi - r.lo, 0);
    const w0 = width(pr);
    expect(startTrial(w, p.id, now).ok).toBe(true);
    expect(pr.status).toBe('trial');
    for (let i = 0; i < TRIAL_SESSIONS; i++) expect(trialSession(w, p.id, now)).toBeTruthy();
    expect(trialSession(w, p.id, now)).toBeNull();
    expect(width(pr)).toBeLessThan(w0);
    expect(pr.shownTraits.length).toBeGreaterThan(0);
    for (const [k, r] of Object.entries(pr.ranges)) { const v = (p.stats as Record<string, number>)[k]; expect(r.lo).toBeLessThanOrEqual(Math.ceil(v)); expect(r.hi).toBeGreaterThanOrEqual(Math.floor(v)); }
    expect(endTrial(w, p.id, true).ok).toBe(true);
    expect(p.contract?.orgId).toBe(o.id);
    // a second prospect: released after the trial goes back to the list
    const pr2 = w.prospects.find((x) => x.status === 'open' && !w.players[x.playerId].contract);
    if (pr2) {
      startTrial(w, pr2.playerId, now);
      endTrial(w, pr2.playerId, false);
      expect(pr2.status).toBe('open');
      // a rival watching can sign the player while the trial runs
      startTrial(w, pr2.playerId, now);
      const rival = Object.values(w.orgs).find((x) => x.isRival)!;
      pr2.watchers = [rival.id, rival.id, rival.id, rival.id, rival.id];
      let lost = false;
      for (let k = 0; k < 40 && !lost; k++) { trialsWeek(w, new Rng('tw' + k)); lost = pr2.status === 'lost'; }
      expect(lost).toBe(true);
      expect(w.players[pr2.playerId].contract?.orgId).toBe(rival.id);
    }
  });
});
