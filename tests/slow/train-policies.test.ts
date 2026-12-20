import { describe, it, expect } from 'vitest';
import { runTrain } from '../../scripts/train-policies';

// Round 5, part 3b: from aim 50 and the rest 34, ninety days of solo queue (four drill blocks a day, then ranked).
describe('training policies against the rank-dependent level', () => {
  const N = 6;
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  const aim = Array.from({ length: N }, (_, i) => runTrain('aim-only', `s${i}`, 90));
  const round = Array.from({ length: N }, (_, i) => runTrain('rounded', `s${i}`, 90));
  it('an aim-only trainer stalls around Platinum (below Diamond 2); a rounded one climbs clearly past it', () => {
    const a = mean(aim.map((r) => r[r.length - 1].rr)), b = mean(round.map((r) => r[r.length - 1].rr));
    expect(a).toBeLessThan(1600);
    expect(b - a).toBeGreaterThan(120);
  });
  it('the aim-only trainer has stopped climbing; the rounded one has not', () => {
    const da = mean(aim.map((r) => r[2].rr - r[1].rr)), db = mean(round.map((r) => r[2].rr - r[1].rr));
    expect(da).toBeLessThan(db);
  });
});
