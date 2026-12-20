import { describe, it, expect } from 'vitest';
import { genPlayer, reactOf, reactAge, reactFromAim, marketValue, developWeek } from '../src/engine/player';
import { createWorld } from '../src/engine/game';
import { reactionResult, REACT_TEST } from '../src/engine/solo';
import { migrate } from '../src/ui/store';
import { Rng } from '../src/engine/rng';
import { PACING } from '../src/engine/pacing';

describe('reaction time', () => {
  it('runs from about 140 to 260 ms, faster at higher levels, mostly talent', () => {
    const rng = new Rng('react');
    const at = (lvl: number) => Array.from({ length: 300 }, () => reactOf(genPlayer(rng, { level: lvl, age: 20, week: 0, taken: new Set() })));
    const lo = at(30), hi = at(85);
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(Math.min(...hi)).toBeGreaterThanOrEqual(135);
    expect(Math.max(...lo)).toBeLessThanOrEqual(280);
    expect(mean(lo)).toBeGreaterThan(mean(hi) + 60);
    // talent: at one level the spread is real
    expect(Math.max(...hi) - Math.min(...hi)).toBeGreaterThan(25);
  });
  it('peaks young, slows from 23, faster after 26; aim holds longer', () => {
    expect(reactAge(20)).toBe(0);
    expect(reactAge(25)).toBeCloseTo(6);
    expect(reactAge(28) - reactAge(27)).toBeGreaterThan(reactAge(25) - reactAge(24));
    const rng = new Rng('age');
    const p = genPlayer(rng, { level: 70, age: 27.5, week: 0, taken: new Set() });
    p.potential = 0;
    const r0 = reactOf(p, 0), aim0 = p.stats.aim;
    for (let wk = 0; wk < PACING.weeksPerSeason; wk++) developWeek(p, rng, { week: wk, facility: 0, mentor: false, playedMaps: 2, coach: 0 });
    expect(p.react! - r0).toBeGreaterThan(4);           // about 8 ms a year at 27-28
    expect(aim0 - p.stats.aim).toBeLessThan(6);
  });
  // round 5: value is the rank-dependent level (level.ts), so reaction is priced by what the sim says it is worth at
  // the player's level, the same for every role (it used to be a role-based edge on top)
  it('wages price it in, by what it is worth at the player level', () => {
    const rng = new Rng('mv');
    const p = genPlayer(rng, { level: 60, age: 21, week: 0, taken: new Set() });
    p.role = 'duelist'; p.react = reactFromAim(p.stats.aim) - 20;
    const fast = marketValue(p.stats, p);
    p.role = 'controller'; const fastCtrl = marketValue(p.stats, p);
    p.react = reactFromAim(p.stats.aim) + 20; p.role = 'duelist';
    expect(fast).toBeGreaterThan(marketValue(p.stats, p) + 3);
    expect(fast).toBeCloseTo(fastCtrl, 6);
  });
  it('the reaction test: best of five sets a capped bonus, false starts cost it, the best is kept', () => {
    const w = createWorld('rt', 1_700_000_000_000, 'tester');
    const me = w.players[w.userPlayerId];
    expect(reactionResult(w, REACT_TEST.two - 10)).toBe(2);
    expect(me.reactBest).toBe(REACT_TEST.two - 10);
    w.solo.warmup = 0;
    expect(reactionResult(w, REACT_TEST.two - 10, 2)).toBe(1);
    expect(reactionResult(w, 400)).toBe(0);
    expect(me.reactBest).toBe(REACT_TEST.two - 10);
    expect(me.react).toBeGreaterThanOrEqual(me.reactFloor!);
  });
  it('an old save gets reaction from aim and age', () => {
    const w = createWorld('mig', 1_700_000_000_000, 'tester');
    const raw = JSON.parse(JSON.stringify(w));
    raw.version = 4;
    for (const p of Object.values(raw.players) as { react?: number; reactFloor?: number }[]) { delete p.react; delete p.reactFloor; }
    const m = migrate(raw);
    for (const p of Object.values(m.players)) { expect(p.react).toBeGreaterThanOrEqual(135); expect(p.react).toBeLessThanOrEqual(280); }
  });
});
