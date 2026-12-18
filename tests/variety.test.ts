import { describe, it, expect } from 'vitest';
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { simulateRound } from '../src/engine/round';
import { quickTeam } from '../src/engine/dev';
import { Rng } from '../src/engine/rng';
import { buildTimeline } from '../src/viewer/timeline';

describe('round variety', () => {
  for (const id of MAP_IDS) {
    it(`${id}: 100 rounds use 4+ openings, varied length, varied routes`, () => {
      const m = getMap(id);
      const rng = new Rng(`var:${id}`);
      const openings = new Set<string>();
      const lens: number[] = [];
      const shown: number[] = [];
      const firstLegs = new Set<string>();
      for (let r = 0; r < 100; r++) {
        const res = simulateRound({ map: m, atk: quickTeam(60, rng), def: quickTeam(60, rng, 5), rng: rng.fork(r), log: true });
        openings.add(res.opening);
        lens.push(res.duration);
        const tl = buildTimeline(m, res.events);
        shown.push(tl.displayLen);
        // the route of the first attacker leg
        const leg = tl.players[0].legs[0];
        if (leg) firstLegs.add(leg.nodes.join('-'));
      }
      expect(openings.size).toBeGreaterThanOrEqual(4);
      const mean = lens.reduce((a, b) => a + b, 0) / lens.length;
      const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length);
      expect(sd).toBeGreaterThan(8);
      expect(Math.min(...lens)).toBeLessThan(mean * 0.7);
      expect(Math.max(...lens)).toBeGreaterThan(mean * 1.25);
      // shown at 1x: 8 to 12 seconds
      for (const d of shown) { expect(d).toBeGreaterThanOrEqual(7.9); expect(d).toBeLessThanOrEqual(12.5); }
      expect(firstLegs.size).toBeGreaterThan(10);
    });
  }
});
