// Attack-side round win per map at equal skill (Part 3 target: 42-58%).
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { simulateRound } from '../src/engine/round';
import { quickTeam } from '../src/engine/dev';
import { Rng } from '../src/engine/rng';
import { VIS, ST } from '../src/engine/round';
if (process.env.VISX) Object.assign(VIS, JSON.parse(process.env.VISX));
if (process.env.ST) Object.assign(ST, JSON.parse(process.env.ST));
import { SND, PREP, T } from '../src/engine/round';
if (process.env.SNDX) Object.assign(SND, JSON.parse(process.env.SNDX));
if (process.env.TX) Object.assign(T, JSON.parse(process.env.TX));
const N = +(process.argv[2] ?? 1500);
const lvls = (process.argv[3] ?? '45,60,75').split(',').map(Number);
for (const id of (process.argv[4]?.split(',') ?? MAP_IDS)) {
  const m = getMap(id);
  const out: string[] = [];
  for (const lvl of lvls) {
    const rng = new Rng('side' + id + lvl);
    let w = 0, planted = 0, pw = 0;
    for (let r = 0; r < N; r++) {
      const res = simulateRound({ map: m, atk: quickTeam(lvl, rng), def: quickTeam(lvl, rng, 5), rng: rng.fork(r), log: false });
      if (res.winner === 'atk') w++;
      if (res.planted) { planted++; if (res.winner === 'atk') pw++; }
    }
    out.push(`L${lvl} atk ${(100 * w / N).toFixed(1)}% plant ${(100 * planted / N).toFixed(0)}% pw ${(100 * pw / Math.max(1, planted)).toFixed(0)}%`);
  }
  console.log(id.padEnd(10), out.join(' | '));
}
