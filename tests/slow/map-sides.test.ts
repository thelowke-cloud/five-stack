import { describe, it, expect } from 'vitest';
import { MAP_IDS, getMap } from '../../src/engine/maps/maps';
import { simulateRound } from '../../src/engine/round';
import { quickTeam } from '../../src/engine/dev';
import { Rng } from '../../src/engine/rng';

// Part 3 fix 1: at equal skill every map gives attackers 42-58% of rounds.
describe('map side balance', () => {
  for (const id of MAP_IDS) {
    it(`${id}: attack wins 42-58% at equal skill`, () => {
      const m = getMap(id);
      const rng = new Rng('mapside' + id);
      const N = 1500;
      let w = 0;
      for (let r = 0; r < N; r++) {
        const res = simulateRound({ map: m, atk: quickTeam(60, rng), def: quickTeam(60, rng, 5), rng: rng.fork(r), log: false });
        if (res.winner === 'atk') w++;
      }
      const pct = 100 * w / N;
      expect(pct).toBeGreaterThanOrEqual(42);
      expect(pct).toBeLessThanOrEqual(58);
    }, 60000);
  }
});
