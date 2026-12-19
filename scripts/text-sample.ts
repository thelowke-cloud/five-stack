// Dump lines the text system produced in bot careers (feed, drama cards) and in matches (captions, headlines).
process.env.BALANCE_MAIN = '0';
import { writeFileSync } from 'node:fs';
const { runCareer } = await import('./balance');
import { Rng } from '../src/engine/rng';
import { genPlayer } from '../src/engine/player';
import { playMatch, DEFAULT_ORDERS, type MatchSide } from '../src/engine/match';
import { makePatch } from '../src/engine/agents';
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { buildCaptions } from '../src/engine/text/captions';
import { newMemory } from '../src/engine/text/lines';
const out: string[] = [];
for (const seed of ['t1', 't2']) {
  runCareer('stars', seed, 30, false);
  const w = (globalThis as any).__W;
  for (const f of w.feed) out.push(`FEED ${f.key}: ${f.text}`);
  for (const c of w.cardLog) out.push(`CARD ${c.key}: ${c.text} [${c.choice}]`);
}
const rng = new Rng('ts'); const taken = new Set<string>(); const patch = makePatch(1, 1);
const mk = (name: string): MatchSide => { const ps = (['fragger', 'support', 'caller', 'anchor', 'flex'] as const).map((a) => genPlayer(rng, { level: 60, age: 21, week: 0, archetype: a, taken })); ps[1].traits = ['pistol_tilt']; return { orgId: name, name, tag: name.slice(0, 3).toUpperCase(), players: ps, bench: [], iglId: ps[2].id, mapSkill: Object.fromEntries(MAP_IDS.map((m) => [m, 0.5])), tendency: {}, prep: 0, orders: DEFAULT_ORDERS, skinBonus: 0, chemistry: 0, analyst: 0, coach: 0 }; };
const me = mk('Home'); const mem = newMemory(20000);
for (let i = 0; i < 6; i++) {
  const opp = mk(`Copper ${i}`);
  const res = playMatch(me, opp, { bo: 1, stage: 0.2, lan: false, patch, seed: `ts${i}`, log: true, week: 0 });
  const facts = { firstKills: {}, pistolLosses: {}, streak: [0, 0] as [number, number] };
  const traits: Record<string, string[]> = {}; for (const p of [...me.players, ...opp.players]) traits[p.id] = p.traits;
  for (const mp of res.maps) mp.rounds.forEach((r, ri) => { for (const c of buildCaptions(r, { me: 0, map: getMap(mp.map), mapResult: mp, roundIdx: ri, traits, oppTag: opp.tag, facts }, mem, new Rng(`x${i}${ri}`))) out.push(`CAP: ${c.line}`); });
}
writeFileSync('scratch/text-sample.txt', out.join('\n'));
console.log(out.length);
