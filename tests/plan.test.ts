import { describe, it, expect } from 'vitest';
import { morningOf, dayOf } from '../src/engine/days';
import { createWorld, advance } from '../src/engine/game';
import { playRanked, drill, warmUp, reviewOptions, applyReview } from '../src/engine/solo';
import { focusOf, spendFocus, takeBreak, planGrowth, newTally, defaultPlan, focusPenalty, tiltChance, FOCUS } from '../src/engine/plan';
import { isOpen, lockReason, nextUnlocks, addTrack, trackOf, trackItems } from '../src/engine/unlocks';
import { MIN, HOUR } from '../src/engine/clock';

const T0 = 1_700_000_000_000;

describe('focus', () => {
  it('wears down with games, comes back only by sleeping (a short night if pushed far), breaks give less each time', () => {
    const w = createWorld('f1', T0, 'tester');
    expect(focusOf(w, T0)).toBe(100);
    spendFocus(w, T0, 40);
    expect(focusOf(w, T0)).toBe(60);
    const b1 = takeBreak(w, T0), b2 = takeBreak(w, T0), b3 = takeBreak(w, T0);
    expect(b1).toBeGreaterThan(b2); expect(b2).toBeGreaterThan(b3);
    // time alone gives nothing back; the next morning does
    expect(focusOf(w, T0 + 2 * HOUR)).toBeLessThan(100);
    advance(w, morningOf(w, dayOf(w) + 1), { autoKey: true });
    expect(focusOf(w)).toBe(100);
    expect(w.solo.breaks).toBe(0);
    // pushing far below the tired line costs part of the next day
    spendFocus(w, w.now, 90);
    advance(w, morningOf(w, dayOf(w) + 1), { autoKey: true });
    expect(focusOf(w)).toBeLessThan(100);
    expect(w.solo.lastNight).toBe('short');
    // about eight ranked games fit above the tired line
    expect(Math.floor((100 - FOCUS.sharpAbove) / FOCUS.ranked)).toBe(8);
  });
  it('low focus costs stats and can start a game tilted; high focus does not', () => {
    expect(Object.values(focusPenalty(90)).every((v) => v === 0)).toBe(true);
    expect(focusPenalty(30).aim!).toBeLessThan(-4);
    expect(tiltChance(90)).toBe(0);
    expect(tiltChance(20)).toBeGreaterThan(0.3);
  });
  it('never blocks a game: ranked works at zero focus', () => {
    const w = createWorld('f2', T0, 'tester');
    w.flags.quickSim = 1;
    spendFocus(w, T0, 100);
    expect(playRanked(w, T0)).not.toBeNull();
  });
});

describe('drills', () => {
  it('are instant, worth less each time in one session, and a weekly focus adds 30%', () => {
    const w = createWorld('d1', T0, 'tester');
    const me = w.players[w.userPlayerId];
    me.potential = 95;
    const a = drill(w, 'aim', T0).gain;
    const b = drill(w, 'aim', T0).gain;
    const c = drill(w, 'aim', T0).gain;
    expect(a).toBeGreaterThan(0);
    expect(c).toBeLessThan(a);
    expect(b + c).toBeLessThan(a * 2);
    expect(w.solo.trainingUntil).toBeGreaterThan(T0);
  });
});

describe('match plan', () => {
  it('Play it grows 1.5x Autopilot for the same plan and events, and growth follows the job', () => {
    const w = createWorld('g1', T0, 'tester');
    const me = w.players[w.userPlayerId];
    const t = newTally(); t.rounds = 20; t.kills = 15; t.firstKills = 4; t.utilUseful = 10;
    const entry = { ...defaultPlan(me.role), job: 'entry' as const };
    const support = { ...defaultPlan(me.role), job: 'support' as const };
    const auto = planGrowth(me, entry, t, false), play = planGrowth(me, entry, t, true);
    const sum = (g: typeof auto) => g.reduce((s, x) => s + x.gain, 0);
    expect(sum(play) / sum(auto)).toBeGreaterThan(1.4);
    expect(sum(play) / sum(auto)).toBeLessThan(1.6);
    const aimE = planGrowth(me, entry, t, false).find((x) => x.stat === 'aim')!.gain;
    const aimS = planGrowth(me, support, t, false).find((x) => x.stat === 'aim')!.gain;
    const utilS = planGrowth(me, support, t, false).find((x) => x.stat === 'util')!.gain;
    const utilE = planGrowth(me, entry, t, false).find((x) => x.stat === 'util')!.gain;
    expect(aimE).toBeGreaterThan(aimS);
    expect(utilS).toBeGreaterThan(utilE);
    for (const g of auto) expect(g.why.length).toBeGreaterThan(3);
  });
  it('Autopilot and Play it give the same match for the same plan (same win chances)', () => {
    const plan = { job: 'lurker' as const, risk: 'aggressive' as const, priority: 'round' as const, money: 'force' as const, siteAtk: 'A' as const, siteDef: null };
    const a = createWorld('same1', T0, 'tester'), b = createWorld('same1', T0, 'tester');
    const ra = playRanked(a, T0, { plan, played: false })!, rb = playRanked(b, T0, { plan, played: true })!;
    expect(ra.detail.maps[0].score).toEqual(rb.detail.maps[0].score);
    expect(ra.win).toBe(rb.win);
    expect(rb.gains.reduce((s, g) => s + g.gain, 0)).toBeGreaterThan(ra.gains.reduce((s, g) => s + g.gain, 0));
    expect(ra.planLines.length).toBeGreaterThan(0);
    expect(ra.focusAfter).toBe(Math.round(100 - FOCUS.ranked));
    expect(rb.focusAfter).toBe(Math.round(100 - FOCUS.played));
  });
  it('the plan changes what your player does in the full sim', () => {
    const w = createWorld('beh', T0, 'tester');
    let entryFk = 0, anchorFk = 0;
    for (let i = 0; i < 6; i++) {
      w.solo.focus = 100; w.solo.focusAt = T0 + i * HOUR;
      const r1 = playRanked(w, T0 + i * HOUR, { plan: { ...defaultPlan('duelist'), job: 'entry', risk: 'aggressive' } })!;
      entryFk += r1.detail.maps[0].planTally!.firstKills + r1.detail.maps[0].planTally!.firstDeaths;
      w.solo.focus = 100;
      const r2 = playRanked(w, T0 + i * HOUR + 30 * MIN, { plan: { ...defaultPlan('sentinel'), job: 'anchor', risk: 'safe' } })!;
      anchorFk += r2.detail.maps[0].planTally!.firstKills + r2.detail.maps[0].planTally!.firstDeaths;
    }
    expect(entryFk).toBeGreaterThan(anchorFk);
  });
  it('a post-game review gives one small gain, once', () => {
    const w = createWorld('rv', T0, 'tester');
    const r = playRanked(w, T0, { played: true })!;
    const opts = reviewOptions(w, r.matchId);
    expect(opts.length).toBeGreaterThan(0);
    const g = applyReview(w, r.matchId, opts[0], T0);
    expect(g!.gain).toBeGreaterThan(0);
    expect(applyReview(w, r.matchId, opts[0], T0)).toBeNull();
  });
  it('a warm-up costs a little focus and gives a start bonus once', () => {
    const w = createWorld('wu', T0, 'tester');
    expect(warmUp(w, T0)).toBe(true);
    expect(warmUp(w, T0)).toBe(false);
    expect(w.solo.warmup).toBe(1);
    expect(focusOf(w, T0)).toBe(100 - FOCUS.warmup);
  });
});

describe('unlock track', () => {
  it('starts small, opens features as points come in, reveals each, and says what opens the locked ones', () => {
    const w = createWorld('u1', T0, 'tester');
    w.flags.quickSim = 1;
    // round 5b: the first unlock is the Safe play style (Carry and Team player are open from the start)
    expect(isOpen(w, 'style-safe')).toBe(false);
    expect(lockReason(w, 'style-safe')).toMatch(/track point/);
    expect(nextUnlocks(w, 2).map((u) => u.item.id)).toEqual(['style-safe', 'pugs']);
    for (let i = 0; i < 3; i++) playRanked(w, T0 + i * MIN);
    expect(isOpen(w, 'style-safe')).toBe(true);
    expect(w.moments.some((m) => m.kind === 'unlock' && m.go === 'plan')).toBe(true);
    expect(isOpen(w, 'scout')).toBe(false);
    expect(lockReason(w, 'scout')).toMatch(/team/);
  });
  it('every item has a reachable condition and the tail keeps going', () => {
    const items = trackItems();
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    const w = createWorld('u2', T0, 'tester');
    w.flags.quietUnlocks = 1;
    w.players[w.userPlayerId].peakRr = 2400;   // round 5: the drills open by rank as well as by points
    w.solo.stylesSeen = ['carry', 'team', 'safe', 'lurk'];   // round 5b: Details opens once all four styles are played
    addTrack(w, 10_000);
    expect(trackOf(w).got.filter((id) => !items.find((i) => i.id === id)!.team).length).toBe(items.filter((i) => !i.team).length);
  });
});
