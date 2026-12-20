import { describe, it, expect } from 'vitest';
import { createWorld, orgSide, poolOf, rotatePool, userMatchArgs, CHAMPIONS_DIRECT } from '../src/engine/game';
import { advance } from '../src/engine/game';
import { veto, vetoSeq, vetoChoice, playMatch, liveRead, lightRead } from '../src/engine/match';
import { mapStrength, bookOf } from '../src/engine/playbook';
import { MAP_IDS, START_POOL } from '../src/engine/maps/maps';
import { weeklyLoad, growthStopped, injured, LOAD, tiredCost } from '../src/engine/load';
import { newMemory } from '../src/engine/round';
import { Rng } from '../src/engine/rng';
import { HOUR } from '../src/engine/clock';
import { PACING } from '../src/engine/pacing';

const T0 = 1_700_000_000_000;

describe('map strength and veto', () => {
  it('map strength comes from the playbook and experience, and a deeper, better-known book is stronger', () => {
    const w = createWorld('ms', T0, 'tester');
    const o = Object.values(w.orgs).find((x) => x.tier === 'elite')!;
    const s0 = mapStrength(w, o, 'kiln');
    expect(s0.total).toBeGreaterThan(0); expect(s0.total).toBeLessThanOrEqual(1);
    const b = bookOf(w, o);
    for (const id of [...b.active.kiln.atk, ...b.active.kiln.def]) b.fam[id] = 1;
    expect(mapStrength(w, o, 'kiln').depth).toBeGreaterThan(s0.depth);
    const side = orgSide(w, o, null);
    expect(side.mapSkill.kiln).toBeCloseTo(mapStrength(w, o, 'kiln').total, 5);
  });
  it('a veto uses only the pool, never repeats a map, and the step rule matches the one-shot veto', () => {
    const w = createWorld('vt', T0, 'tester');
    const [a, b] = Object.values(w.orgs).filter((x) => x.tier === 'invite');
    const sa = orgSide(w, a, b.id), sb = orgSide(w, b, a.id);
    for (const bo of [1, 3, 5] as const) {
      const v = veto(sa, sb, bo, new Rng('v' + bo), START_POOL);
      expect(v.length).toBe(vetoSeq(bo).length + 1);
      expect(new Set(v.map((x) => x.map)).size).toBe(v.length);
      for (const x of v) expect(START_POOL).toContain(x.map);
    }
    // stepping: each team's choice is one of the remaining maps
    const pool = [...START_POOL];
    for (const [i, act] of vetoSeq(3).entries()) { const c = vetoChoice(i % 2 ? sb : sa, i % 2 ? sa : sb, act, pool, new Rng('s' + i)); expect(pool).toContain(c); pool.splice(pool.indexOf(c), 1); }
    expect(pool.length).toBe(1);
  });
  it('your interactive veto is the one the match plays', () => {
    const w = createWorld('vp', T0, 'tester');
    const [a, b] = Object.values(w.orgs).filter((x) => x.tier === 'invite');
    const sa = orgSide(w, a, b.id), sb = orgSide(w, b, a.id);
    const plan = [{ team: 0 as const, action: 'ban' as const, map: 'kiln' }, { team: 1 as const, action: 'ban' as const, map: 'quarry' }, { team: 0 as const, action: 'pick' as const, map: 'bellhouse' }, { team: 1 as const, action: 'pick' as const, map: 'saltworks' }, { team: null, action: 'decider' as const, map: 'longreach' }];
    const r = playMatch(sa, sb, { bo: 3, stage: 0, lan: false, patch: w.patch, seed: 'vp', log: false, week: 0, vetoPlan: plan });
    expect(r.maps[0].map).toBe('bellhouse'); expect(r.maps[1].map).toBe('saltworks');
    void userMatchArgs;
  });
});

describe('the map pool', () => {
  it('has five of seven maps; the change is announced in week 48 and applied at the next season start; a new map starts thin', () => {
    const w = createWorld('pool', T0, 'tester');
    expect(poolOf(w)).toEqual(START_POOL);
    expect(MAP_IDS.length).toBe(7);
    const rng = new Rng('rot');
    w.week = 48; rotatePool(w, 48, rng);
    expect(w.poolNext).toBeTruthy();
    const { out, in: inn } = w.poolNext!;
    expect(START_POOL).toContain(out); expect(START_POOL).not.toContain(inn);
    w.week = 56; rotatePool(w, 0, rng);
    expect(poolOf(w)).toContain(inn); expect(poolOf(w)).not.toContain(out); expect(poolOf(w).length).toBe(5);
    expect(w.mapSince?.[inn]).toBe(56);
    const bot = Object.values(w.orgs).find((x) => x.tier === 'challengers')!;
    const fam = (id: string) => bookOf(w, bot).fam[id];
    const ids = bookOf(w, bot).active[inn].atk;
    const thin = ids.map(fam);
    w.week = 56 + 60;
    const later = bookOf(w, bot).active[inn].atk.map(fam);
    expect(Math.max(...thin)).toBeLessThan(Math.max(...later) + 1e-9);
  });
});

describe('the last chance and the live reads', () => {
  it('Champions takes the top six by points and two from the Last Chance Qualifier', () => {
    expect(CHAMPIONS_DIRECT).toBe(6);
    let now = T0;
    const w = createWorld('lcq', now, 'tester');
    // run to week 41 (the qualifier is week 37, Champions week 40)
    const end = T0 + 41 * PACING.weekMs;
    while (now < end) { now += 3 * HOUR; advance(w, now, { present: false, autoKey: true }); }
    const lcq = Object.values(w.comps).find((c) => c.kind === 'lcq');
    const ch = Object.values(w.comps).find((c) => c.kind === 'champions');
    expect(lcq).toBeTruthy(); expect(ch).toBeTruthy();
    if (lcq!.done && lcq!.qualifiedOut) for (const t of lcq!.qualifiedOut) expect(ch!.teams).toContain(t);
  }, 240000);
  it('a defence caller reads a one-sided attack; an attack caller hits the side they leave light', () => {
    const m = newMemory();
    expect(liveRead(m, 60)).toBeUndefined();
    m.oppSiteHits = { A: 3, B: 0 };
    expect(liveRead(m, 60)).toBe('A');
    m.oppStack = { A: 2, B: 0 };
    expect(lightRead(m, 60)).toBe('B');
  });
});

describe('load: burnout, wrist, rest', () => {
  const p0 = () => ({ fatigue: 0, form: 0, burnout: 0, wrist: 0 } as unknown as import('../src/engine/types').Player);
  const w = { week: 10 } as import('../src/engine/world').World;
  it('weeks of high load build burnout: form slips, growth stops, the player asks for a break, then is out', () => {
    const p = p0(); p.fatigue = 80;
    const evs: string[] = [];
    for (let k = 0; k < 12; k++) { for (const e of weeklyLoad(p, { ...w, week: 10 + k }, new Rng('b' + k), { psych: 0 })) evs.push(e.kind); if (injured(p, 10 + k)) break; }
    expect(evs).toContain('ask');
    expect(evs.includes('burnout') || evs.includes('wrist')).toBe(true);
    const q = p0(); q.fatigue = 80; q.burnout = LOAD.burnForm; expect(growthStopped(q)).toBe(true);
    // a psychologist slows it
    const a = p0(), b = p0(); a.fatigue = b.fatigue = 70;
    weeklyLoad(a, w, new Rng('x'), { psych: 0 }); weeklyLoad(b, w, new Rng('x'), { psych: 1 });
    expect(b.burnout!).toBeLessThan(a.burnout!);
  });
  it('the wrist warns before it goes; rest takes the strain away; a normal load never hurts it', () => {
    const p = p0(); p.fatigue = 90;
    const evs: string[] = [];
    for (let k = 0; k < 12 && !injured(p, 10 + k); k++) for (const e of weeklyLoad(p, { ...w, week: 10 + k }, new Rng('w' + k), { psych: 0 })) evs.push(e.kind);
    expect(evs.indexOf('wristWarn')).toBeGreaterThanOrEqual(0);
    if (evs.includes('wrist')) expect(evs.indexOf('wristWarn')).toBeLessThan(evs.indexOf('wrist'));
    const r = p0(); r.wrist = 50; r.fatigue = 20; weeklyLoad(r, w, new Rng('r'), { psych: 0 }); expect(r.wrist!).toBeLessThan(50);
    const n = p0(); n.fatigue = 50; for (let k = 0; k < 30; k++) weeklyLoad(n, { ...w, week: 10 + k }, new Rng('n' + k), { psych: 0 });
    expect(n.wrist ?? 0).toBe(0); expect(injured(n, 40)).toBe(false);
    expect(tiredCost({ ...p0(), fatigue: 50 } as never).aim).toBe(6);
  });
  it('a rested starter sits out and a map specialist plays only their map', () => {
    const w2 = createWorld('lu', T0, 'tester');
    const o = Object.values(w2.orgs).find((x) => x.roster.length >= 6 && !x.isUser)!;
    o.isUser = true; w2.userOrgId = o.id;
    const starters = o.roster.slice(0, 5), benchId = o.roster[5];
    w2.lineupFor = { matchId: 'mX', rest: [starters[1]], subs: {} };
    const side = orgSide(w2, o, null, 'mX');
    expect(side.players.map((p) => p.id)).not.toContain(starters[1]);
    w2.lineupFor = { matchId: 'mY', rest: [], subs: { kiln: { inId: benchId, outId: starters[2] } } };
    const sY = orgSide(w2, o, null, 'mY');
    const opp = orgSide(w2, Object.values(w2.orgs).find((x) => x.id !== o.id && x.roster.length >= 5)!, null);
    const plan = [{ team: 0 as const, action: 'ban' as const, map: 'quarry' }, { team: 1 as const, action: 'ban' as const, map: 'saltworks' }, { team: 0 as const, action: 'pick' as const, map: 'kiln' }, { team: 1 as const, action: 'pick' as const, map: 'bellhouse' }, { team: null, action: 'decider' as const, map: 'longreach' }];
    const r = playMatch(sY, opp, { bo: 3, stage: 0, lan: false, patch: w2.patch, seed: 'lu', log: false, week: 0, vetoPlan: plan });
    const ids = (mi: number) => r.maps[mi].lines.map((l) => l.id);
    expect(ids(0)).toContain(benchId); expect(ids(0)).not.toContain(starters[2]);
    expect(ids(1)).not.toContain(benchId); expect(ids(1)).toContain(starters[2]);
  });
});

describe('online and stage', () => {
  it('technical pauses happen only online; stage experience steadies a player on stage', () => {
    const w = createWorld('st', T0, 'tester');
    const [a, b] = Object.values(w.orgs).filter((x) => x.tier === 'open');
    const sa = orgSide(w, a, b.id), sb = orgSide(w, b, a.id);
    const on = playMatch(sa, sb, { bo: 3, stage: 0, lan: false, patch: w.patch, seed: 'on', log: false, week: 0, online: { pause: 0.5, lag: [] } });
    const lan = playMatch(sa, sb, { bo: 3, stage: 0.9, lan: true, patch: w.patch, seed: 'on', log: false, week: 0, online: { pause: 0.5, lag: [] } });
    expect(on.maps.flatMap((m) => m.rounds).some((r) => r.pause === 'tech')).toBe(true);
    expect(lan.maps.flatMap((m) => m.rounds).some((r) => r.pause === 'tech')).toBe(false);
  });
});

describe('save migration (v6)', () => {
  it('an old save gets the five-map pool and a starter book, and drops stale per-match plans', async () => {
    const { migrate } = await import('../src/ui/store');
    const w = createWorld('mig6', T0, 'tester');
    const o = Object.values(w.orgs).find((x) => x.tier === 'open')!; o.isUser = true; w.userOrgId = o.id;
    const raw = JSON.parse(JSON.stringify(w));
    raw.version = 5; delete raw.pool; for (const x of Object.values(raw.orgs) as { book?: unknown }[]) delete x.book;
    raw.vetoPlan = { matchId: 'gone', veto: [] };
    const m = migrate(raw);
    expect(m.version).toBeGreaterThanOrEqual(6);
    expect(m.pool).toEqual(START_POOL);
    expect(m.orgs[o.id].book?.active.kiln.atk.length).toBe(4);
    expect(m.vetoPlan).toBeUndefined();
  });
});
