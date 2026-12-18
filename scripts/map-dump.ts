// Dump compiled maps as JSON for a quick visual check page.
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('scratch', { recursive: true });
const out: any[] = [];
for (const id of MAP_IDS) {
  const t = Date.now();
  const m = getMap(id);
  const n = m.nodes.length;
  let we = 0, se = 0;
  for (let i = 0; i < n; i++) { we += m.walk[i].length; for (let j = i + 1; j < n; j++) se += m.sight[i * n + j]; }
  console.log(id, 'nodes', n, 'walkEdges', we / 2, 'sight', se, 'plantA', m.plant.A, 'plantB', m.plant.B, 'ms', Date.now() - t);
  out.push({ id, w: m.w, h: m.h, rooms: m.def.rooms, boxes: m.def.boxes, nodes: m.nodes, walk: m.walk, plant: m.plant });
}
writeFileSync('scratch/maps.json', JSON.stringify(out));
