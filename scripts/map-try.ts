// Try a geometry variant of one map: MAP=quarry ADD='[[x,y,w,h],...]' DEL='[idx,...]' ROOMS='{"Name":{"x":..}}'
import { MAP_DEFS } from '../src/engine/maps/maps';
import { compileMap } from '../src/engine/maps/geometry';
import { simulateRound } from '../src/engine/round';
import { quickTeam } from '../src/engine/dev';
import { Rng } from '../src/engine/rng';
const id = process.env.MAP!; const N = +(process.env.N ?? 800);
const base = MAP_DEFS.find((d) => d.id === id)!;
const def = JSON.parse(JSON.stringify(base));
const del: number[] = JSON.parse(process.env.DEL ?? '[]');
def.boxes = def.boxes.filter((_: unknown, i: number) => !del.includes(i)).concat(JSON.parse(process.env.ADD ?? '[]'));
const rooms = JSON.parse(process.env.ROOMS ?? '{}');
for (const r of def.rooms) if (rooms[r.name]) Object.assign(r, rooms[r.name]);
for (const nr of JSON.parse(process.env.NEWROOMS ?? '[]')) def.rooms.push(nr);
const m = compileMap(def);
const out: string[] = [];
for (const lvl of [45, 60, 75]) {
  const rng = new Rng('side' + id + lvl);
  let w = 0, pl = 0, pw = 0;
  for (let r = 0; r < N; r++) {
    const res = simulateRound({ map: m, atk: quickTeam(lvl, rng), def: quickTeam(lvl, rng, 5), rng: rng.fork(r), log: false });
    if (res.winner === 'atk') w++; if (res.planted) { pl++; if (res.winner === 'atk') pw++; }
  }
  out.push(`L${lvl} ${(100 * w / N).toFixed(1)}% pl ${(100 * pl / N).toFixed(0)} pw ${(100 * pw / Math.max(1, pl)).toFixed(0)}`);
}
console.log(id, out.join(' | '), 'nodes', m.nodes.length);
