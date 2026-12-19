import { describe, it, expect } from 'vitest';
import { pairAsync as pair, PURE } from '../../scripts/style-loop';

// Mirrors need many maps: at 2,000 maps one standard error is about 1.1 points.
describe('style loop (full sim): mirror matchups are 48-52%', () => {
  for (const s of ['tempo', 'structure', 'reads'] as const) it(`${s} mirror`, async () => {
    const r = await pair(PURE[s], PURE[s], 2000, 'test-mirror:' + s);
    expect(r.win).toBeGreaterThanOrEqual(0.48);
    expect(r.win).toBeLessThanOrEqual(0.52);
  }, 300000);
});
