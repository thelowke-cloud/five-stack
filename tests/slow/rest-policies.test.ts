import { describe, it, expect } from 'vitest';
import { runRest } from '../../scripts/rest-policies';
import type { Rest } from '../../scripts/bot-solo';

// Round 5: how a player ends the day. Thirty days of solo queue per policy on the game calendar.
describe('rest policies', () => {
  const N = 10, DAYS = 30;
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const run = (r: Rest) => Array.from({ length: N }, (_, i) => runRest(r, `t${i}`, DAYS));
  const res = Object.fromEntries((['cautious', 'balanced', 'grinder', 'queue'] as Rest[]).map((r) => [r, run(r)])) as Record<Rest, ReturnType<typeof run>>;
  const rr = (r: Rest) => mean(res[r].map((x) => x.rr));
  it('keeps queueing ends clearly below rested', () => {
    expect(rr('balanced') - rr('queue')).toBeGreaterThan(100);
  });
  it('keeps queueing is never more than 150 RR below its level for long', () => {
    expect(Math.max(...res.queue.map((x) => x.longest150))).toBeLessThanOrEqual(4);
    expect(mean(res.queue.map((x) => x.under150))).toBeLessThan(0.1);
  });
  it('none of cautious, balanced and grinder dominates', () => {
    const v = [rr('cautious'), rr('balanced'), rr('grinder')];
    expect(Math.max(...v) - Math.min(...v)).toBeLessThan(150);
  });
  it('going to bed far below the tired line costs the next morning', () => {
    expect(mean(res.queue.map((x) => x.wakeFocus))).toBeLessThan(90);
    expect(mean(res.balanced.map((x) => x.wakeFocus))).toBe(100);
  });
});
