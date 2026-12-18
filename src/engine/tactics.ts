// Tactical reading of a compiled map: lanes into each site, holding angles, peeks,
// mid positions, smoke targets, post-plant spots. Derived from geometry, cached per map.
import type { CompiledMap } from './maps/geometry';
import { pathBetween } from './maps/geometry';

export interface Lane { id: string; label: string; site: 'A' | 'B'; door: number; stage: number; stageSpots: number[]; plant: number; path: number[]; score: number; exposed: number }
export interface Hold { node: number; watch: number; score: number }

export interface MapTactics {
  inSite: { A: Uint8Array; B: Uint8Array };
  distToSite: { A: Float32Array; B: Float32Array };
  distA: Float32Array; distD: Float32Array;
  siteCenter: { A: number; B: number };
  doors: { A: number[]; B: number[] };      // attacker-facing doors
  ctDoors: { A: number[]; B: number[] };    // defender-side doors
  lanes: { A: Lane[]; B: Lane[] };
  holds: { A: Hold[]; B: Hold[] };
  peeks: { A: Hold[]; B: Hold[] };
  midHolds: Hold[];
  smokeSpots: { A: number[]; B: number[] };
  smokePoint: (holdNode: number, door: number) => [number, number];
  siteEntryHolds: { A: number[]; B: number[] };
  retakeHolds: { A: Hold[]; B: Hold[] };
  postPlant: (plantNode: number) => number[];
}

const cache = new WeakMap<CompiledMap, MapTactics>();

export function mapTactics(m: CompiledMap): MapTactics {
  const hit = cache.get(m);
  if (hit) return hit;
  const n = m.nodes.length;
  const D = (a: number, b: number) => m.dist[a * n + b];
  const S = (a: number, b: number) => m.sight[a * n + b] === 1;
  const inSite = { A: new Uint8Array(n), B: new Uint8Array(n) };
  for (const i of m.site.A) inSite.A[i] = 1;
  for (const i of m.site.B) inSite.B[i] = 1;
  const minDist = (set: number[]) => { const out = new Float32Array(n); for (let i = 0; i < n; i++) { let b = Infinity; for (const j of set) b = Math.min(b, D(i, j)); out[i] = b; } return out; };
  const distToSite = { A: minDist(m.site.A), B: minDist(m.site.B) };
  const distA = minDist(m.spawnA), distD = minDist(m.spawnD);
  const centerOf = (ids: number[]) => {
    const cx = ids.reduce((s, i) => s + m.nodes[i].x, 0) / ids.length, cy = ids.reduce((s, i) => s + m.nodes[i].y, 0) / ids.length;
    return ids.reduce((b, i) => (Math.hypot(m.nodes[i].x - cx, m.nodes[i].y - cy) < Math.hypot(m.nodes[b].x - cx, m.nodes[b].y - cy) ? i : b), ids[0]);
  };
  const siteCenter = { A: centerOf(m.site.A), B: centerOf(m.site.B) };
  // how much a node hugs a wall (0..1): standing against cover reads better than standing in the open
  const wallness = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let c = 0; const nd = m.nodes[i];
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; const x = nd.x + Math.cos(a) * 1.8, y = nd.y + Math.sin(a) * 1.8; const cx = Math.floor(x * 4), cy = Math.floor(y * 4); if (cx < 0 || cy < 0 || cx >= m.rw || cy >= m.rh || !m.raster[cy * m.rw + cx]) c++; }
    wallness[i] = c / 16;
  }
  const siteRoomName = { A: m.def.rooms.find((r) => r.kind === 'siteA')!.name, B: m.def.rooms.find((r) => r.kind === 'siteB')!.name };
  const doors = { A: [] as number[], B: [] as number[] };
  const ctDoors = { A: [] as number[], B: [] as number[] };
  for (const s of ['A', 'B'] as const) {
    for (const i of m.site[s]) {
      const nd = m.nodes[i];
      if (!nd.door || nd.zone === siteRoomName[s]) continue;
      // which side of the map feeds this door?
      if (distD[i] < distA[i] * 0.4) ctDoors[s].push(i); else doors[s].push(i);
    }
    if (!doors[s].length) {
      // fallback: site nodes closest to attacker spawn
      doors[s] = [...m.site[s]].sort((a, b) => distA[a] - distA[b]).slice(0, 1);
    }
  }
  const spawnCenter = centerOf(m.spawnA);
  const lanes = { A: [] as Lane[], B: [] as Lane[] };
  for (const s of ['A', 'B'] as const) {
    const other = s === 'A' ? 'B' : 'A';
    for (const d of doors[s]) {
      const path = pathBetween(m, spawnCenter, d);
      if (path.some((x) => inSite[other][x] || m.nodes[x].kind === 'spawnD')) continue;
      if (path.slice(0, -1).some((x) => inSite[s][x])) continue;
      // staging spot: walking back from the door, first node out of sight of the site and 5+ units back
      let stage = path[0];
      for (let k = path.length - 2; k >= 0; k--) {
        const x = path[k];
        if (D(x, d) < 5) continue;
        const seesSite = m.site[s].some((y) => S(x, y));
        if (!seesSite) { stage = x; break; }
      }
      const plant = m.plant[s].reduce((b, x) => (D(d, x) < D(d, b) ? x : b), m.plant[s][0]);
      const label = m.nodes[d].zone;
      // nearby spots that also stay out of the site's view, so a group doesn't stack on one node
      const stageSpots = [stage];
      for (let x = 0; x < n; x++) {
        if (x === stage || D(x, stage) > 7 || D(x, d) < 4 || m.site[s].some((y) => S(x, y))) continue;
        if (D(x, d) > D(stage, d) + 5) continue;
        stageSpots.push(x);
      }
      stageSpots.sort((a, b) => (D(a, stage) - wallness[a] * 8) - (D(b, stage) - wallness[b] * 8));
      lanes[s].push({ id: `${s}${lanes[s].length}`, label, site: s, door: d, stage, stageSpots: stageSpots.slice(0, 5), plant, path, score: 1, exposed: -1 });
    }
    // dedupe lanes that share the same staging point and label
    const seen = new Set<string>();
    lanes[s] = lanes[s].filter((l) => { const k = l.label; if (seen.has(k)) return false; seen.add(k); return true; });
    lanes[s].forEach((l, i) => { l.id = `${s}${i}`; });
    const minLen = Math.min(...lanes[s].map((l) => D(spawnCenter, l.door)));
    for (const l of lanes[s]) l.score = Math.max(0.35, minLen / D(spawnCenter, l.door));
  }
  // defender holds: on or near the site, on the defender side, watching an attacker door
  const holds = { A: [] as Hold[], B: [] as Hold[] };
  const retakeHolds = { A: [] as Hold[], B: [] as Hold[] };
  for (const s of ['A', 'B'] as const) {
    for (let i = 0; i < n; i++) {
      const nd = m.nodes[i];
      const near = inSite[s][i] || (distToSite[s][i] <= 5 && distD[i] < distA[i]);
      if (!near || nd.door) continue;
      const seen = doors[s].filter((d) => S(i, d));
      if (!seen.length) continue;
      const dd = Math.min(...seen.map((d) => Math.hypot(m.nodes[d].x - nd.x, m.nodes[d].y - nd.y)));
      const distScore = dd < 3 ? -2 : dd > 16 ? -1 : 1;
      const watch = seen.reduce((b, d) => (D(i, d) < D(i, b) ? d : b), seen[0]);
      holds[s].push({ node: i, watch, score: seen.length * 2 + (nd.cover ? 1.5 : 0) + distScore + wallness[i] * 3 });
    }
    holds[s].sort((a, b) => b.score - a.score);
    if (!holds[s].length) holds[s] = m.site[s].map((i) => ({ node: i, watch: doors[s][0], score: 0 }));
    // retake gather points: defender side, near but not in the site
    for (let i = 0; i < n; i++) {
      if (inSite[s][i] || m.nodes[i].kind !== 'area' && m.nodes[i].kind !== 'spawnD') continue;
      const d = distToSite[s][i];
      if (d < 3 || d > 14 || distD[i] > distA[i]) continue;
      retakeHolds[s].push({ node: i, watch: siteCenter[s], score: -d });
    }
    retakeHolds[s].sort((a, b) => b.score - a.score);
    if (!retakeHolds[s].length) retakeHolds[s] = holds[s].slice(0, 4);
  }
  // peeks: aggressive spots just outside an attacker door, watching the lane
  const peeks = { A: [] as Hold[], B: [] as Hold[] };
  for (const s of ['A', 'B'] as const) for (const l of lanes[s]) {
    const k = l.path.indexOf(l.door);
    for (let j = k - 1; j >= 0; j--) {
      const x = l.path[j];
      const dd = D(x, l.door);
      if (dd < 3) continue;
      if (dd > 9) break;
      const watch = l.path[Math.max(0, j - 2)];
      peeks[s].push({ node: x, watch, score: 0 });
    }
  }
  // mid: contested ground between the two sites
  const midHolds: Hold[] = [];
  const laneNodes = new Set<number>();
  for (const l of [...lanes.A, ...lanes.B]) for (const x of l.path) laneNodes.add(x);
  for (let i = 0; i < n; i++) {
    if (inSite.A[i] || inSite.B[i] || m.nodes[i].kind !== 'area') continue;
    const a = distToSite.A[i], b = distToSite.B[i];
    if (Math.abs(a - b) > (a + b) * 0.35) continue;
    if (distD[i] > distA[i] * 1.05) continue;
    let seen = 0, watch = -1, wd = Infinity;
    for (const x of laneNodes) if (S(i, x) && distA[x] < distA[i]) { seen++; const d = D(i, x); if (d < wd && d > 4) { wd = d; watch = x; } }
    if (seen === 0 || watch < 0) continue;
    midHolds.push({ node: i, watch, score: seen + (m.nodes[i].cover ? 2 : 0) });
  }
  midHolds.sort((a, b) => b.score - a.score);
  for (const l of [...lanes.A, ...lanes.B]) {
    for (const x of l.path) {
      if (distA[x] < 6) continue;
      const long = midHolds.slice(0, 4).find((h) => S(h.node, x) && D(h.node, x) > 12);
      if (long) {
        // smoke the line about a third of the way from the watcher toward the lane
        const a = m.nodes[long.node], b = m.nodes[x];
        let best = x, bd = Infinity;
        const tx = a.x + (b.x - a.x) * 0.45, ty = a.y + (b.y - a.y) * 0.45;
        for (const nd of m.nodes) { const dd = Math.hypot(nd.x - tx, nd.y - ty); if (dd < bd && S(long.node, nd.i)) { bd = dd; best = nd.i; } }
        l.exposed = best;
        break;
      }
    }
  }
  if (!midHolds.length) midHolds.push(...holds.A.slice(0, 2), ...holds.B.slice(0, 2));
  const smokeSpots = {
    A: [...holds.A.slice(0, 2).map((h) => h.node), ...ctDoors.A.slice(0, 1)],
    B: [...holds.B.slice(0, 2).map((h) => h.node), ...ctDoors.B.slice(0, 1)],
  };
  const smokePoint = (holdNode: number, door: number): [number, number] => {
    const a = m.nodes[holdNode], b = m.nodes[door];
    return [a.x + (b.x - a.x) * 0.35, a.y + (b.y - a.y) * 0.35];
  };
  const siteEntryHolds = {
    A: m.site.A.filter((i) => !m.nodes[i].door),
    B: m.site.B.filter((i) => !m.nodes[i].door),
  };
  const ppCache = new Map<number, number[]>();
  const postPlant = (pn: number) => {
    const c = ppCache.get(pn);
    if (c) return c;
    const out: { i: number; s: number }[] = [];
    for (let i = 0; i < n; i++) {
      if (i === pn || !S(i, pn)) continue;
      const d = D(i, pn);
      if (d < 4 || d > 16) continue;
      out.push({ i, s: (m.nodes[i].cover ? 3 : 0) + wallness[i] * 3 + (distA[i] < distA[pn] ? 2 : 0) - Math.abs(d - 9) * 0.2 });
    }
    out.sort((a, b) => b.s - a.s);
    const r = out.slice(0, 6).map((o) => o.i);
    ppCache.set(pn, r);
    return r;
  };
  const t: MapTactics = { inSite, distToSite, distA, distD, siteCenter, doors, ctDoors, lanes, holds, peeks, midHolds, smokeSpots, smokePoint, siteEntryHolds, retakeHolds, postPlant };
  cache.set(m, t);
  return t;
}
