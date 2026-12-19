import { describe, it, expect } from 'vitest';
import { pair, PURE, BLEND } from '../scripts/style-loop';
import { roundTap, SKILL, serverStats, gapFeature } from '../src/engine/match';
import { genPlayer, wageAsk, starChemistry, overall } from '../src/engine/player';
import { Rng } from '../src/engine/rng';
import type { Stats } from '../src/engine/types';

describe('utility that wins rounds without a duel', () => {
  it('all five mechanisms fire in ordinary maps, and better utility syncs more executes', () => {
    const count = (delta: number) => {
      const c = { sync: 0, noSync: 0, plantStall: 0, postDeny: 0, sightSmoke: 0, corner: 0 };
      const prev = roundTap.fn;
      // pair() sets its own tap; wrap it
      const orig = roundTap;
      const out = { c };
      Object.defineProperty(orig, 'fn', { configurable: true, get: () => (r: { sc: { util5: typeof c } }) => { for (const k of Object.keys(c) as (keyof typeof c)[]) c[k] += r.sc.util5[k]; }, set: () => {} });
      pair(BLEND, BLEND, 30, 'util5:' + delta, { delta, stat: 'util', lvl: 60 });
      Object.defineProperty(orig, 'fn', { configurable: true, writable: true, value: prev });
      return out.c;
    };
    const base = count(0), better = count(20);
    for (const k of ['sync', 'noSync', 'plantStall', 'postDeny', 'sightSmoke', 'corner'] as const) expect(base[k] + better[k], k).toBeGreaterThan(0);
    // team A has +20 utility in "better": its share of synced executes goes up (both teams attack, so compare totals)
    expect(better.sync / (better.sync + better.noSync)).toBeGreaterThan(base.sync / (base.sync + base.noSync));
  }, 60000);
});

describe('skill gaps and stars', () => {
  it('a team gap shrinks more when small, a role gap keeps most of itself, the level does not move', () => {
    const ref = { aim: 60, sense: 60, util: 60, clutch: 60, cons: 60, comms: 60 } as Stats;
    const team = { ...ref, aim: 64 } as Stats;
    const p = { stats: { ...ref, aim: 70 } } as Parameters<typeof serverStats>[0];
    const s = serverStats(p, ref, team);
    // team gap 4 keeps 0.33 + 0.036 * 4; the player's own +6 keeps 0.75
    expect(s.aim).toBeCloseTo(60 + 4 * (SKILL.gap + SKILL.curve * 4) + 6 * SKILL.indiv, 5);
    expect(s.sense).toBe(60);
    expect(gapFeature(4) / 4).toBeLessThan(gapFeature(16) / 16);
  });
  it('stars cost more than their stats, and a second star costs chemistry', () => {
    const rng = new Rng('stars');
    const mid = genPlayer(rng, { level: 55, age: 22, week: 0, taken: new Set() });
    const star = genPlayer(rng, { level: 80, age: 22, week: 0, taken: new Set() });
    star.potential = mid.potential = 0; star.fame = mid.fame = 0; star.traits = []; mid.traits = [];
    expect(wageAsk(star, 0) / wageAsk(mid, 0)).toBeGreaterThan(3);
    const lineup = (n: number) => [...Array.from({ length: n }, () => star), ...Array.from({ length: 5 - n }, () => mid)];
    expect(starChemistry(lineup(1))).toBe(0);
    expect(starChemistry(lineup(2))).toBeLessThan(0);
    expect(overall(star.stats)).toBeGreaterThan(overall(mid.stats));
  });
});
void PURE;
