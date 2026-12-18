// Map geometry: floor rects (rooms/corridors) carved from solid, minus boxes (cover).
// Nodes are generated from the layout and named by the room they sit in.
// Walk edges and sight edges are derived from geometry and checked by the validator.

export type RectKind = 'spawnA' | 'spawnD' | 'siteA' | 'siteB' | 'area';
export interface RoomDef { name: string; x: number; y: number; w: number; h: number; kind?: RectKind; }
export interface MapDef {
  id: string; name: string; w: number; h: number;
  shape: string; // descriptive: 'three-lane' | 'long-rotate' | 'tight' | 'open'
  rooms: RoomDef[];
  boxes: [number, number, number, number][];
  /** extra hand-placed nodes [x, y] (optional) */
  extraNodes?: [number, number][];
}

export interface MapNode {
  i: number; x: number; y: number; room: number; zone: string;
  kind: RectKind; door: boolean; cover: boolean;
}

export const RASTER = 4; // cells per unit
export const WALK_CLEARANCE = 0.6;
export const MAX_WALK_EDGE = 7.5;

export interface CompiledMap {
  def: MapDef;
  id: string; name: string; w: number; h: number;
  nodes: MapNode[];
  walk: number[][];            // adjacency lists
  walkLen: Float32Array;       // n*n edge length (0 if none)
  sight: Uint8Array;           // n*n 1 if clear sight
  dist: Float32Array;          // n*n shortest walk distance
  next: Int16Array;            // n*n next hop
  raster: Uint8Array;          // walkable raster (RASTER per unit)
  rw: number; rh: number;
  spawnA: number[]; spawnD: number[];
  site: { A: number[]; B: number[] };
  plant: { A: number[]; B: number[] };
  wallRects: [number, number, number, number][]; // for rendering: boxes
}

export function inRect(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

function buildRaster(def: MapDef): { raster: Uint8Array; rw: number; rh: number } {
  const rw = def.w * RASTER, rh = def.h * RASTER;
  const raster = new Uint8Array(rw * rh);
  for (let cy = 0; cy < rh; cy++) for (let cx = 0; cx < rw; cx++) {
    const x = (cx + 0.5) / RASTER, y = (cy + 0.5) / RASTER;
    let ok = false;
    for (const r of def.rooms) if (inRect(x, y, r)) { ok = true; break; }
    if (ok) for (const b of def.boxes) if (x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3]) { ok = false; break; }
    raster[cy * rw + cx] = ok ? 1 : 0;
  }
  return { raster, rw, rh };
}

export function walkableAt(m: { raster: Uint8Array; rw: number; rh: number }, x: number, y: number): boolean {
  const cx = Math.floor(x * RASTER), cy = Math.floor(y * RASTER);
  if (cx < 0 || cy < 0 || cx >= m.rw || cy >= m.rh) return false;
  return m.raster[cy * m.rw + cx] === 1;
}

const DISC: [number, number][] = [];
for (let k = 0; k < 8; k++) DISC.push([Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);

export function clearWithRadius(m: { raster: Uint8Array; rw: number; rh: number }, x: number, y: number, r: number): boolean {
  if (!walkableAt(m, x, y)) return false;
  if (r <= 0) return true;
  for (const [dx, dy] of DISC) if (!walkableAt(m, x + dx * r, y + dy * r)) return false;
  return true;
}

export function segmentClear(m: { raster: Uint8Array; rw: number; rh: number }, x1: number, y1: number, x2: number, y2: number, r: number, step = 0.1): boolean {
  const d = Math.hypot(x2 - x1, y2 - y1);
  const n = Math.max(1, Math.ceil(d / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (!clearWithRadius(m, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, r)) return false;
  }
  return true;
}

/** Exact raster traversal (Amanatides-Woo): true if every raster cell the segment touches is walkable. */
export function segmentClearExact(m: { raster: Uint8Array; rw: number; rh: number }, x1: number, y1: number, x2: number, y2: number): boolean {
  const ax = x1 * RASTER, ay = y1 * RASTER, bx = x2 * RASTER, by = y2 * RASTER;
  let cx = Math.floor(ax), cy = Math.floor(ay);
  const ex = Math.floor(bx), ey = Math.floor(by);
  const dx = bx - ax, dy = by - ay;
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tmx = dx !== 0 ? (dx > 0 ? (cx + 1 - ax) : (ax - cx)) * tdx : Infinity;
  let tmy = dy !== 0 ? (dy > 0 ? (cy + 1 - ay) : (ay - cy)) * tdy : Infinity;
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < m.rw && y < m.rh && m.raster[y * m.rw + x] === 1;
  let guard = 0;
  for (;;) {
    if (!ok(cx, cy)) return false;
    if (cx === ex && cy === ey) return true;
    if (guard++ > 100000) return false;
    if (Math.abs(tmx - tmy) < 1e-12) {
      // passing exactly through a corner: both neighbours must be open
      if (!ok(cx + sx, cy) || !ok(cx, cy + sy)) return false;
      cx += sx; cy += sy; tmx += tdx; tmy += tdy;
    } else if (tmx < tmy) { cx += sx; tmx += tdx; } else { cy += sy; tmy += tdy; }
    if (tmx > 1 + 1e-9 && tmy > 1 + 1e-9 && !(cx === ex && cy === ey)) { if (!ok(cx, cy)) return false; return ok(ex, ey); }
  }
}

function overlap(a: RoomDef, b: RoomDef): [number, number, number, number] | null {
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  if (x2 - x1 <= 0 || y2 - y1 <= 0) return null;
  return [x1, y1, x2, y2];
}

function lattice(lo: number, len: number, spacing: number): number[] {
  const inset = 1.6;
  const span = len - 2 * inset;
  if (span <= 0.5) return [lo + len / 2];
  const n = Math.max(1, Math.round(span / spacing) + 1);
  if (n === 1) return [lo + len / 2];
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(lo + inset + (span * i) / (n - 1));
  return out;
}

export function compileMap(def: MapDef): CompiledMap {
  const { raster, rw, rh } = buildRaster(def);
  const R = { raster, rw, rh };
  const pts: { x: number; y: number; door: boolean; cover: boolean }[] = [];
  const push = (x: number, y: number, door = false, cover = false) => {
    if (!clearWithRadius(R, x, y, WALK_CLEARANCE + 0.1)) return;
    for (const p of pts) if (Math.hypot(p.x - x, p.y - y) < (door || p.door ? 1.6 : 2.2)) {
      if (door && !p.door) { p.x = x; p.y = y; p.door = true; }
      return;
    }
    pts.push({ x, y, door, cover });
  };
  // doorways first (chokepoints)
  for (let i = 0; i < def.rooms.length; i++) for (let j = i + 1; j < def.rooms.length; j++) {
    const o = overlap(def.rooms[i], def.rooms[j]);
    if (o) push((o[0] + o[2]) / 2, (o[1] + o[3]) / 2, true);
  }
  // cover nodes at box corners
  for (const b of def.boxes) {
    const off = 1.1;
    const corners: [number, number][] = [[b[0] - off, b[1] - off], [b[0] + b[2] + off, b[1] - off], [b[0] - off, b[1] + b[3] + off], [b[0] + b[2] + off, b[1] + b[3] + off]];
    for (const [x, y] of corners) push(x, y, false, true);
  }
  for (const [x, y] of def.extraNodes ?? []) push(x, y);
  // lattice nodes inside rooms
  for (const r of def.rooms) {
    const sp = r.kind === 'spawnA' || r.kind === 'spawnD' ? 3.2 : 4.2;
    for (const y of lattice(r.y, r.h, sp)) for (const x of lattice(r.x, r.w, sp)) push(x, y);
  }
  const roomOf = (x: number, y: number) => {
    // prefer the smallest containing room (doors/links are small)
    let best = -1, area = Infinity;
    def.rooms.forEach((r, i) => { if (inRect(x, y, r) && r.w * r.h < area) { best = i; area = r.w * r.h; } });
    return best;
  };
  const nodes: MapNode[] = pts.map((p, i) => {
    const room = roomOf(p.x, p.y);
    const rd = def.rooms[room];
    return { i, x: p.x, y: p.y, room, zone: rd.name, kind: rd.kind ?? 'area', door: p.door, cover: p.cover };
  });
  // site membership: a node is in site X if it sits inside any siteX room (even if a smaller room also contains it)
  const inKind = (n: MapNode, k: RectKind) => def.rooms.some((r) => r.kind === k && inRect(n.x, n.y, r));
  const n = nodes.length;
  const walk: number[][] = nodes.map(() => []);
  const walkLen = new Float32Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = nodes[i], b = nodes[j];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d > MAX_WALK_EDGE) continue;
    if (!segmentClear(R, a.x, a.y, b.x, b.y, WALK_CLEARANCE)) continue;
    // prune long hops that pass right by another node
    let skip = false;
    for (let k = 0; k < n && !skip; k++) {
      if (k === i || k === j) continue;
      const c = nodes[k];
      const t = ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / (d * d);
      if (t <= 0.12 || t >= 0.88) continue;
      const px = a.x + t * (b.x - a.x), py = a.y + t * (b.y - a.y);
      if (Math.hypot(c.x - px, c.y - py) < 1.0) skip = true;
    }
    if (skip) continue;
    walk[i].push(j); walk[j].push(i);
    walkLen[i * n + j] = walkLen[j * n + i] = d;
  }
  const sight = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) { sight[i * n + i] = 1; for (let j = i + 1; j < n; j++) {
    const a = nodes[i], b = nodes[j];
    if (Math.hypot(a.x - b.x, a.y - b.y) > 48) continue;
    if (segmentClearExact(R, a.x, a.y, b.x, b.y)) sight[i * n + j] = sight[j * n + i] = 1;
  } }
  // all pairs shortest paths
  const dist = new Float32Array(n * n).fill(Infinity);
  const next = new Int16Array(n * n).fill(-1);
  for (let i = 0; i < n; i++) { dist[i * n + i] = 0; next[i * n + i] = i; for (const j of walk[i]) { dist[i * n + j] = walkLen[i * n + j]; next[i * n + j] = j; } }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const dik = dist[i * n + k]; if (dik === Infinity) continue;
    for (let j = 0; j < n; j++) {
      const v = dik + dist[k * n + j];
      if (v < dist[i * n + j]) { dist[i * n + j] = v; next[i * n + j] = next[i * n + k]; }
    }
  }
  const site = { A: nodes.filter((x) => inKind(x, 'siteA')).map((x) => x.i), B: nodes.filter((x) => inKind(x, 'siteB')).map((x) => x.i) };
  const plantFor = (ids: number[]) => {
    // plant spots: site nodes away from the site's doorways (interior), up to 3
    const scored = ids.map((i) => {
      const nd = nodes[i];
      const doorD = Math.min(...nodes.filter((d) => d.door).map((d) => Math.hypot(d.x - nd.x, d.y - nd.y)));
      return { i, s: doorD + (nd.cover ? 2 : 0) };
    }).sort((a, b) => b.s - a.s);
    return scored.slice(0, 3).map((s) => s.i);
  };
  return {
    def, id: def.id, name: def.name, w: def.w, h: def.h, nodes, walk, walkLen, sight, dist, next, raster, rw, rh,
    spawnA: nodes.filter((x) => x.kind === 'spawnA').map((x) => x.i),
    spawnD: nodes.filter((x) => x.kind === 'spawnD').map((x) => x.i),
    site, plant: { A: plantFor(site.A), B: plantFor(site.B) },
    wallRects: def.boxes,
  };
}

export function pathBetween(m: CompiledMap, a: number, b: number): number[] {
  const n = m.nodes.length;
  if (m.next[a * n + b] < 0) return [a];
  const out = [a];
  let c = a;
  let guard = 0;
  while (c !== b && guard++ < 500) { c = m.next[c * n + b]; out.push(c); }
  return out;
}

/** Dijkstra with per-call edge weight multipliers (for route variety). Binary heap. */
export function pathWeighted(m: CompiledMap, a: number, b: number, weight: (i: number, j: number) => number): number[] {
  const n = m.nodes.length;
  const d = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  const hk: number[] = [], hv: number[] = [];
  const push = (key: number, v: number) => {
    let i = hk.length; hk.push(key); hv.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= hk[i]) break; [hk[p], hk[i]] = [hk[i], hk[p]]; [hv[p], hv[i]] = [hv[i], hv[p]]; i = p; }
  };
  const pop = (): number => {
    const top = hv[0]; const lk = hk.pop()!, lv = hv.pop()!;
    if (hk.length) { hk[0] = lk; hv[0] = lv; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let s = i; if (l < hk.length && hk[l] < hk[s]) s = l; if (r < hk.length && hk[r] < hk[s]) s = r; if (s === i) break; [hk[s], hk[i]] = [hk[i], hk[s]]; [hv[s], hv[i]] = [hv[i], hv[s]]; i = s; } }
    return top;
  };
  d[a] = 0; push(0, a);
  while (hk.length) {
    const u = pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === b) break;
    for (const v of m.walk[u]) {
      const nd = d[u] + m.walkLen[u * n + v] * weight(u, v);
      if (nd < d[v]) { d[v] = nd; prev[v] = u; push(nd, v); }
    }
  }
  if (d[b] === Infinity) return [a];
  const out: number[] = [];
  for (let c = b; c >= 0; c = prev[c]) out.push(c);
  return out.reverse();
}
