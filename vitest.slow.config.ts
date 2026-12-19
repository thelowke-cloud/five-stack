import { defineConfig } from 'vitest/config';
// Slow suite (`npm run test:slow`): full-sim style loop, map sides, and the viewer invariants at 2,000 rounds per map.
export default defineConfig({
  test: { include: ['tests/slow/**/*.test.ts', 'tests/viewer-invariants.test.ts'], env: { INVARIANT_ROUNDS: '2000' }, testTimeout: 900_000, hookTimeout: 900_000, pool: 'forks',
    // one file at a time: CPU-bound files in parallel starved the runner's main process on 2-core CI machines
    fileParallelism: false },
});
