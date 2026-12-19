// Positioning without a new stat: every node of every map gets properties the round sim and the stats use.
//   exposure  how many nodes within 30 units can see it (how many angles it has to watch)
//   cover     the map marks it as cover
//   common    a spot players are known to hold: site holds, mid holds, peeks, smoke spots. Pre-aimed by good players.
//   off       an off-angle: not common, little exposure, but it sees a door. It surprises, and it is hard to trade.
//   open      a lot of exposure and no cover: being caught here while moving is punished.
import type { CompiledMap } from './maps/geometry';
import { mapTactics } from './tactics';

export interface Spots { exposure: Uint16Array; common: Uint8Array; off: Uint8Array; open: Uint8Array; commonList: number[] }
const cache = new WeakMap<CompiledMap, Spots>();

export function spotsOf(m: CompiledMap): Spots {
  const hit = cache.get(m); if (hit) return hit;
  const n = m.nodes.length;
  const tac = mapTactics(m);
  const exposure = new Uint16Array(n);
  for (let a = 0; a < n; a++) {
    let c = 0;
    for (let b = 0; b < n; b++) if (a !== b && m.sight[a * n + b] && Math.hypot(m.nodes[a].x - m.nodes[b].x, m.nodes[a].y - m.nodes[b].y) < 30) c++;
    exposure[a] = c;
  }
  const common = new Uint8Array(n);
  const mark = (x: number) => { if (x >= 0 && x < n) common[x] = 1; };
  for (const s of ['A', 'B'] as const) {
    for (const h of tac.holds[s]) mark(h.node);
    for (const h of tac.peeks[s]) mark(h.node);
    for (const x of tac.smokeSpots[s]) mark(x);
  }
  for (const h of tac.midHolds) mark(h.node);
  const sorted = [...exposure].sort((a, b) => a - b);
  const q25 = sorted[Math.floor(n * 0.25)], q75 = sorted[Math.floor(n * 0.75)];
  const doors = [...tac.doors.A, ...tac.doors.B];
  const off = new Uint8Array(n), open = new Uint8Array(n);
  for (let a = 0; a < n; a++) {
    if (!common[a] && exposure[a] <= q25 && doors.some((d) => m.sight[a * n + d] && Math.hypot(m.nodes[a].x - m.nodes[d].x, m.nodes[a].y - m.nodes[d].y) < 25)) off[a] = 1;
    if (exposure[a] >= q75 && !m.nodes[a].cover) open[a] = 1;
  }
  const commonList = [...Array(n).keys()].filter((i) => common[i]);
  const s: Spots = { exposure, common, off, open, commonList };
  cache.set(m, s);
  return s;
}
