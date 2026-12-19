import { defineConfig } from 'vitest/config';
// Fast suite (`npm test`): everything except the heavy full-sim checks in tests/slow/.
// The viewer invariants run 300 rounds per map here and 2,000 in the slow suite.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], exclude: ['tests/slow/**', 'node_modules/**'], env: { INVARIANT_ROUNDS: '300' }, testTimeout: 300_000, hookTimeout: 300_000, pool: 'forks' },
});
