import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/rng';
import { newProfile, sampleRec, estimate, matchupEdge, pushRec, driftProfile, initPlay, norm, pure, matchupLine, RECS_MATCHES, STYLE_IDS, type Profile, type PlayRec, type StyleBlend } from '../src/engine/style';
import { MAP_IDS } from '../src/engine/maps/maps';
import { createWorld, advance, pruneWorld } from '../src/engine/game';
import { playOf } from '../src/engine/playbook';
import { HOUR } from '../src/engine/clock';

const players = () => [];
function recs(prof: Profile, n: number, rng: Rng, start = 0): PlayRec[] {
  return Array.from({ length: n }, (_, i) => sampleRec(prof, `m${start + i}`, start + i, 'x', MAP_IDS[(start + i) % MAP_IDS.length], 12, rng));
}
const inside = (v: number, r: { lo: number; hi: number }) => v >= r.lo && v <= r.hi;
const randBlend = (rng: Rng): StyleBlend => norm({ tempo: rng.next() + 0.05, structure: rng.next() + 0.05, reads: rng.next() + 0.05 });

describe('VOD review', () => {
  it('after 5 games the true tendency is inside the range at least 80% of the time, and narrower than after 1', () => {
    const rng = new Rng('vod');
    let hit = 0, total = 0, w1 = 0, w5 = 0;
    for (let t = 0; t < 400; t++) {
      const prof = newProfile(randBlend(rng), rng, players(), 0);
      const r5 = recs(prof, 5, rng);
      const e5 = estimate(r5, 5), e1 = estimate(r5.slice(-1), 5);
      for (const s of STYLE_IDS) { total++; if (inside(prof.blend[s], e5.style[s])) hit++; w5 += e5.style[s].hi - e5.style[s].lo; w1 += e1.style[s].hi - e1.style[s].lo; }
      // site habit on a map with games reviewed
      for (const [m, r] of Object.entries(e5.siteAByMap)) { total++; if (inside(prof.siteA[m], r)) hit++; }
      total++; if (inside(prof.pistolA, e5.pistolA)) hit++;
    }
    expect(hit / total).toBeGreaterThanOrEqual(0.8);
    expect(w5).toBeLessThan(w1);
  });

  it('more games narrow the ranges further', () => {
    const rng = new Rng('vod2');
    let w5 = 0, w10 = 0;
    for (let t = 0; t < 100; t++) {
      const prof = newProfile(randBlend(rng), rng, players(), 0);
      const r = recs(prof, 10, rng);
      const e5 = estimate(r.slice(-5), 10), e10 = estimate(r, 10);
      for (const s of STYLE_IDS) { w5 += e5.style[s].hi - e5.style[s].lo; w10 += e10.style[s].hi - e10.style[s].lo; }
    }
    expect(w10).toBeLessThan(w5);
  });

  it('a team that changed its profile is misread at first, then read correctly after new reviews', () => {
    const rng = new Rng('drift');
    let wrongFirst = 0, rightLater = 0, n = 0;
    for (let t = 0; t < 200; t++) {
      // ten games of a Tempo team, then it becomes a Reads team
      const before = newProfile(pure('tempo'), rng, players(), 0);
      const old = recs(before, 10, rng, 0);
      const after: Profile = { ...before, blend: pure('reads') };
      const eOld = estimate(old, 10);
      if (!inside(after.blend.reads, eOld.style.reads)) wrongFirst++;
      const fresh = recs(after, 5, rng, 10);
      const eNew = estimate([...old, ...fresh].slice(-10), 15);
      if (inside(after.blend.reads, eNew.style.reads) || eNew.style.reads.mid > 0.5) rightLater++;
      n++;
    }
    expect(wrongFirst / n).toBeGreaterThan(0.95);
    expect(rightLater / n).toBeGreaterThanOrEqual(0.8);
  });
});

describe('style triangle', () => {
  it('each style has the edge over its prey and none over itself', () => {
    const q = { tempo: 0.9, structure: 0.9, reads: 0.9 };
    expect(matchupEdge(pure('structure'), q, pure('tempo'), q)).toBeGreaterThan(0.5);
    expect(matchupEdge(pure('tempo'), q, pure('reads'), q)).toBeGreaterThan(0.5);
    expect(matchupEdge(pure('reads'), q, pure('structure'), q)).toBeGreaterThan(0.5);
    expect(matchupEdge(pure('tempo'), q, pure('structure'), q)).toBeLessThan(-0.5);
    expect(matchupEdge(pure('reads'), q, pure('reads'), q)).toBe(0);
    const third = norm({ tempo: 1, structure: 1, reads: 1 });
    for (const s of STYLE_IDS) expect(Math.abs(matchupEdge(third, q, pure(s), q))).toBeLessThan(1e-9);
  });
  it('a roster that does not fit executes a style worse', () => {
    const low = { tempo: 0.2, structure: 0.2, reads: 0.2 }, high = { tempo: 0.9, structure: 0.9, reads: 0.9 };
    expect(matchupEdge(pure('structure'), low, pure('tempo'), high)).toBeLessThan(matchupEdge(pure('structure'), high, pure('tempo'), high));
  });
  it('the pre-match line names the counter', () => {
    expect(matchupLine(pure('structure'), pure('tempo'), true)).toBe('They play Tempo. Your Structure counters it.');
    expect(matchupLine(pure('tempo'), pure('structure'), true)).toBe('They play Structure. It counters your Tempo.');
    expect(matchupLine(pure('tempo'), pure('tempo'), false)).toContain('unknown');
  });
  it('profiles drift after a patch and after repeated losses to the same counter', () => {
    const rng = new Rng('d');
    const ps = initPlay({ tier: 'elite' } as never, [], rng, 0);
    const before = JSON.stringify(ps.prof.siteA);
    driftProfile(ps, rng, 5, 'patch', []);
    expect(JSON.stringify(ps.prof.siteA)).not.toBe(before);
    ps.blend = pure('tempo'); ps.lossesTo = { tempo: 0, structure: 3, reads: 0 };
    driftProfile(ps, rng, 6, 'counter', []);
    expect(ps.blend.reads).toBeGreaterThan(0.2); // toward what beats Structure
  });
});

describe('match records', () => {
  it('keep each team\'s last 10 matches', () => {
    const rng = new Rng('r');
    const ps = initPlay({ tier: 'open' } as never, [], rng, 0);
    for (let i = 0; i < 30; i++) for (let k = 0; k < (i % 3) + 1; k++) pushRec(ps, sampleRec(ps.prof, `m${i}`, i, 'o', MAP_IDS[k], 12, rng));
    const ids = new Set(ps.recs.map((r) => r.id));
    expect(ids.size).toBe(RECS_MATCHES);
    expect(ids.has('m29')).toBe(true);
    expect(ids.has('m19')).toBe(false);
  });
  it('survive pruneWorld for at least each team\'s last 10 matches, within the save budget', () => {
    let now = 1_700_000_000_000;
    const w = createWorld('recs', now, 'tester');
    for (let h = 0; h < 24 * 12; h += 6) { now += 6 * HOUR; advance(w, now, { present: false }); }
    pruneWorld(w);
    const active = Object.values(w.orgs).filter((o) => o.tier !== 'amateur' && o.roster.length);
    const withTen = active.filter((o) => new Set(playOf(w, o).recs.map((r) => r.id)).size >= 10);
    expect(withTen.length).toBeGreaterThan(active.length * 0.5);
    const bytes = Object.values(w.orgs).reduce((a, o) => a + JSON.stringify(o.play ?? {}).length, 0);
    expect(bytes).toBeLessThan(200 * 1024); // budget: playbooks under 200 KB in total (160 before per-play records, round 4)
  }, 120000);
});
