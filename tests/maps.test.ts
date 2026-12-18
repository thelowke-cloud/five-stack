import { describe, it, expect } from 'vitest';
import { MAP_DEFS, getMap } from '../src/engine/maps/maps';
import { segmentClear, WALK_CLEARANCE, walkableAt, pathBetween } from '../src/engine/maps/geometry';
import { mapTactics } from '../src/engine/tactics';
import { RUN_SPEED } from '../src/engine/events';

describe('map validator', () => {
  it('has at least five maps with distinct shapes', () => {
    expect(MAP_DEFS.length).toBeGreaterThanOrEqual(5);
    const shapes = MAP_DEFS.map((d) => d.shape);
    expect(shapes.filter((s) => s === 'three-lane').length).toBeGreaterThanOrEqual(2);
    for (const s of ['long-rotate', 'tight', 'open']) expect(shapes).toContain(s);
  });
  for (const def of MAP_DEFS) {
    describe(def.name, () => {
      const m = getMap(def.id);
      const n = m.nodes.length;
      it('every node sits in walkable space', () => {
        for (const nd of m.nodes) expect(walkableAt(m, nd.x, nd.y), `node ${nd.i}`).toBe(true);
      });
      it('every node is reachable from every other', () => {
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) expect(Number.isFinite(m.dist[i * n + j]), `${i}->${j}`).toBe(true);
      });
      it('no walk edge crosses a wall (with body clearance)', () => {
        for (let i = 0; i < n; i++) for (const j of m.walk[i]) {
          const a = m.nodes[i], b = m.nodes[j];
          expect(segmentClear(m, a.x, a.y, b.x, b.y, WALK_CLEARANCE * 0.95, 0.04), `${i}-${j}`).toBe(true);
        }
      });
      it('every sight edge is clear of walls', () => {
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          if (!m.sight[i * n + j]) continue;
          const a = m.nodes[i], b = m.nodes[j];
          expect(segmentClear(m, a.x, a.y, b.x, b.y, 0, 0.03), `${i}-${j}`).toBe(true);
        }
      });
      it('both sites are reachable from both spawns within sane times', () => {
        for (const sp of [m.spawnA, m.spawnD]) for (const site of [m.site.A, m.site.B]) {
          const d = Math.min(...sp.flatMap((a) => site.map((b) => m.dist[a * n + b])));
          const secs = d / RUN_SPEED;
          expect(secs).toBeGreaterThan(2);
          expect(secs).toBeLessThan(40);
        }
      });
      it('has two sites, plant spots, spawns, chokepoints and at least two attacker lanes', () => {
        expect(m.site.A.length).toBeGreaterThan(3); expect(m.site.B.length).toBeGreaterThan(3);
        expect(m.plant.A.length).toBeGreaterThan(0); expect(m.plant.B.length).toBeGreaterThan(0);
        expect(m.spawnA.length).toBeGreaterThanOrEqual(5); expect(m.spawnD.length).toBeGreaterThanOrEqual(5);
        expect(m.nodes.filter((x) => x.door).length).toBeGreaterThan(4);
        const t = mapTactics(m);
        expect(t.lanes.A.length + t.lanes.B.length).toBeGreaterThanOrEqual(2);
        expect(t.holds.A.length).toBeGreaterThan(2); expect(t.holds.B.length).toBeGreaterThan(2);
      });
      it('paths follow walk edges', () => {
        const p = pathBetween(m, m.spawnA[0], m.plant.A[0]);
        for (let k = 1; k < p.length; k++) expect(m.walk[p[k - 1]]).toContain(p[k]);
      });
    });
  }
});

describe('spawn exposure', () => {
  for (const def of MAP_DEFS) {
    it(`${def.name}: spawns cannot see each other and attackers cannot see a site from spawn`, () => {
      const m = getMap(def.id); const n = m.nodes.length;
      for (const a of m.spawnA) {
        for (const d of m.spawnD) expect(m.sight[a * n + d], `spawn ${a}-${d}`).toBe(0);
        for (const s of [...m.site.A, ...m.site.B]) expect(m.sight[a * n + s], `site ${a}-${s}`).toBe(0);
      }
    });
  }
});
