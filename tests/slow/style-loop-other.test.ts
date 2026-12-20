import { describe, it, expect } from 'vitest';
import { pairAsync as pair, PURE, BLEND } from '../../scripts/style-loop';

describe('style loop (full sim): blends, skill, preparation, viewer metrics', () => {
  // 1,000 maps (round 4): at 400 one standard error is 2.5 points, too wide for a 45-55 band
  for (const s of ['tempo', 'structure', 'reads'] as const) it(`an even blend is 45-55% against pure ${s}`, async () => {
    const r = await pair(BLEND, PURE[s], 1000, 'test-blend:' + s);
    expect(r.win).toBeGreaterThanOrEqual(0.45);
    expect(r.win).toBeLessThanOrEqual(0.55);
  }, 300000);
  const into: [keyof typeof PURE, keyof typeof PURE][] = [['tempo', 'structure'], ['reads', 'tempo'], ['structure', 'reads']];
  // round 3: 62-72% is the target; 300 maps carry about 2.7 points of noise, so the test allows 58-77
  for (const [a, b] of into) it(`skill against style: 8 points better ${a} into its predator ${b} wins about 62-72%`, async () => {
    const r = await pair(PURE[a], PURE[b], 300, 'test-skill:' + a, { delta: 8 });
    expect(r.win).toBeGreaterThanOrEqual(0.58);
    expect(r.win).toBeLessThanOrEqual(0.77);
  }, 300000);
  it('all preparation together is worth at most 5 points of map win rate', async () => {
    // ten reviewed games of the opponent, a good analyst, and practised playbook (familiarity up)
    const r = await pair(BLEND, BLEND, 1500, 'test-prep', { prepGames: 10, analyst: 0.8, q: 0.9 * 1.03, qb: 0.9 });
    expect(r.win).toBeLessThanOrEqual(0.55);
  }, 300000);
  it('viewer metrics differ by style: time to first contact and utility before it', async () => {
    const r = await pair(BLEND, BLEND, 300, 'test-metrics');
    const m = (k: string, s: string) => (r.sc[`${k}:${s}`] ?? 0) / Math.max(1, r.sc[`${k}n:${s}`] ?? 0);
    // tempo makes contact first; structure and reads take their time
    expect(m('fc', 'tempo')).toBeLessThan(m('fc', 'structure') - 3);
    expect(m('fc', 'reads')).toBeGreaterThanOrEqual(m('fc', 'structure') - 0.5);
    // reads attack with the least utility before the first fight (they look first) ...
    expect(m('pre', 'reads')).toBeLessThan(m('pre', 'structure') - 0.5);
    expect(m('pre', 'reads')).toBeLessThan(m('pre', 'tempo') - 0.5);
    // ... and defend with the most (utility onto a grouped execute)
    expect(m('dpre', 'reads')).toBeGreaterThan(m('dpre', 'tempo'));
  }, 300000);
});
