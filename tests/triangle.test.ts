import { describe, it, expect } from 'vitest';
import { layoutTriangle, type Box } from '../src/ui/screens/tactics';
import { Rng } from '../src/engine/rng';

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
describe('style triangle labels', () => {
  it('player names never overlap dots, other names, arrows, reasons, corner labels or the team marks', () => {
    const rng = new Rng('tri');
    const names = ['vexa', 'orrin', 'tallowmere', 'kip', 'zed9', 'marlowe', 'ash', 'quintessa'];
    let bad = 0; const examples: string[] = [];
    for (let i = 0; i < 300; i++) {
      // often several players who fit the same corner (the crowded case)
      const corner = rng.int(0, 2);
      const players = Array.from({ length: 5 }, (_, k) => {
        const f = [rng.range(0.2, 0.6), rng.range(0.2, 0.6), rng.range(0.2, 0.6)]; if (rng.chance(0.6)) f[corner] += 0.3;
        return { name: rng.pick(names) + (k ? '' : ''), fit: { tempo: f[0], structure: f[1], reads: f[2] } };
      });
      const b = { tempo: rng.range(0, 1), structure: rng.range(0, 1), reads: rng.range(0, 1) };
      const opp = rng.chance(0.5) ? { tempo: rng.range(0, 1), structure: rng.range(0, 1), reads: rng.range(0, 1) } : null;
      const lay = layoutTriangle(b, players, opp);
      const dotBoxes = lay.dots.map((d) => ({ x: d.x - 3.5, y: d.y - 3.5, w: 7, h: 7, kind: 'dot' }));
      lay.dots.forEach((d, j) => {
        const others = [...lay.fixed, ...dotBoxes, ...lay.dots.filter((_, k) => k !== j).map((x) => x.box)];
        const hit = others.find((o) => overlap(d.box, o));
        if (hit) { bad++; if (examples.length < 3) examples.push(`${d.name} on ${hit.kind}`); }
      });
    }
    expect(examples).toEqual([]);
    expect(bad).toBe(0);
  });
});
