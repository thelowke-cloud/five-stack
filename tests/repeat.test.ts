import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { buildCaptions } from '../src/engine/text/captions';
import { newMemory } from '../src/engine/text/lines';

// The same caption line must never appear twice in 50 consecutive matches.
describe('text repetition', () => {
  it('no caption line repeats across 50 consecutive matches', () => {
    const rng = new Rng('rep');
    const taken = new Set<string>();
    const patch = makePatch(1, 1);
    const mk = (name: string, lvl: number): MatchSide => {
      const players = (['fragger', 'support', 'caller', 'anchor', 'flex'] as const).map((a) => genPlayer(rng, { level: lvl, age: 21, week: 0, archetype: a, taken }));
      players[0].traits = ['pistol_tilt'];
      return { orgId: name, name, tag: name.startsWith('Opp') ? `O${name.slice(3)}` : name.slice(0, 3).toUpperCase(), players, bench: [], iglId: players[2].id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 };
    };
    const me = mk('Home', 60);
    const mem = newMemory(20000);
    const seen = new Map<string, number>();
    const dupes: string[] = [];
    let total = 0;
    for (let i = 0; i < 50; i++) {
      const opp = mk(`Opp${i}`, 55 + (i % 10));
      const res = playMatch(me, opp, { bo: i % 5 === 0 ? 3 : 1, stage: 0.2, lan: false, patch, seed: `rep${i}`, log: true, week: 0 });
      const facts = { firstKills: {}, pistolLosses: {}, streak: [0, 0] as [number, number] };
      res.maps.forEach((mp) => {
        const traits: Record<string, string[]> = {};
        for (const p of [...me.players, ...opp.players]) traits[p.id] = p.traits;
        mp.rounds.forEach((r, ri) => {
          const caps = buildCaptions(r, { me: 0, map: getMap(mp.map), mapResult: mp, roundIdx: ri, traits, oppTag: opp.tag, facts }, mem, new Rng(`c${i}:${ri}`));
          for (const c of caps) {
            total++;
            if (seen.has(c.line)) dupes.push(`match ${i}: "${c.line}" (first in match ${seen.get(c.line)})`);
            else seen.set(c.line, i);
          }
        });
      });
    }
    expect(total).toBeGreaterThan(2000);
    if (dupes.length) console.log("DUPES", dupes.slice(0, 5));
    expect(dupes.slice(0, 10)).toEqual([]);
  });
});
