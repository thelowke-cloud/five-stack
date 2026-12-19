import { describe, it, expect } from 'vitest';
import { pairAsync as pair, PURE } from '../../scripts/style-loop';

// Part 1 verification, full spatial sim at equal skill (identical rosters, styles at q 0.9).
// 1,500 maps per pairing keeps the standard error near 1.3 points.
describe('style loop (full sim): each style beats its prey in 60-66% of maps', () => {
  const rows: [string, keyof typeof PURE, keyof typeof PURE][] = [
    ['Structure beats Tempo', 'structure', 'tempo'],
    ['Tempo beats Reads', 'tempo', 'reads'],
    ['Reads beat Structure', 'reads', 'structure'],
  ];
  for (const [name, a, b] of rows) it(name, async () => {
    const r = await pair(PURE[a], PURE[b], 1500, 'test-prey:' + a);
    expect(r.win).toBeGreaterThanOrEqual(0.6);
    expect(r.win).toBeLessThanOrEqual(0.66);
  }, 300000);
});
