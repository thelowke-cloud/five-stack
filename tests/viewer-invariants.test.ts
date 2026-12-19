import { describe, it, expect } from 'vitest';
import { MAP_IDS, getMap } from '../src/engine/maps/maps';
import { simulateRound } from '../src/engine/round';
import { quickTeam } from '../src/engine/dev';
import { Rng } from '../src/engine/rng';
import { buildTimeline, posAt, legPeakSpeed, aliveCount, inViewAt, facingAt, teamSees, nodeAt } from '../src/viewer/timeline';
import { walkableAt } from '../src/engine/maps/geometry';
import { MAX_SPEED } from '../src/engine/events';

const ROUNDS = +(process.env.INVARIANT_ROUNDS ?? 2000);

function segCircle(x1: number, y1: number, x2: number, y2: number, cx: number, cy: number, r: number) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((cx - x1) * dx + (cy - y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const px = x1 + t * dx - cx, py = y1 + t * dy - cy; return px * px + py * py < r * r;
}
function segSeg(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}

describe('viewer invariants', () => {
  for (const id of MAP_IDS) {
    it(`${id}: ${ROUNDS} rounds obey movement, sight, ordering and perception invariants`, () => {
      const m = getMap(id);
      const n = m.nodes.length;
      const rng = new Rng(`inv:${id}`);
      const problems: string[] = [];
      const fail = (s: string) => { if (problems.length < 20) problems.push(s); };
      for (let r = 0; r < ROUNDS; r++) {
        const lvl = 25 + (r % 7) * 10;
        const res = simulateRound({ map: m, atk: quickTeam(lvl, rng), def: quickTeam(lvl, rng, 5), rng: rng.fork(r), log: true });
        const ev = res.events;
        // strictly ordered event times
        for (let k = 1; k < ev.length; k++) if (!(ev[k].t > ev[k - 1].t)) fail(`r${r} order ${k}`);
        const tl = buildTimeline(m, ev);
        // dead players never move, aim or shoot
        for (const e of ev) {
          if (e.k === 'kill' && e.util) continue; // a molly keeps burning after its thrower dies
          if ((e.k === 'move' || e.k === 'aim' || e.k === 'kill' || e.k === 'plantStart' || e.k === 'defuseStart') && e.t > tl.players[e.p].deathT + 1e-9) fail(`r${r} dead ${e.k} p${e.p}`);
          if (e.k === 'util' && e.t > tl.players[e.p].deathT + 1e-9) fail(`r${r} dead util p${e.p}`);
        }
        // movement: walkable, max speed
        for (let i = 0; i < 10; i++) {
          const p = tl.players[i];
          for (const leg of p.legs) {
            const avg = leg.len / Math.max(1e-6, leg.t1 - leg.t0);
            if (avg > MAX_SPEED * 1.0005) fail(`r${r} p${i} avg speed ${avg.toFixed(2)}`);
            if (legPeakSpeed(leg) > MAX_SPEED * 1.5 * 1.001) fail(`r${r} p${i} peak speed`);
            for (let k = 1; k < leg.nodes.length; k++) if (!m.walk[leg.nodes[k - 1]].includes(leg.nodes[k])) fail(`r${r} p${i} non-edge move`);
          }
          let prev: [number, number] | null = null;
          for (let t = 0; t <= tl.endT; t += 0.05) {
            const pos = posAt(p, t);
            if (t < p.deathT && !walkableAt(m, pos[0], pos[1])) fail(`r${r} p${i} off-map t=${t.toFixed(2)}`);
            if (prev) {
              const v = Math.hypot(pos[0] - prev[0], pos[1] - prev[1]) / 0.05;
              if (v > MAX_SPEED * 1.5 + 0.05) fail(`r${r} p${i} sampled speed ${v.toFixed(2)}`);
              if (t > p.deathT + 0.05 && v > 0) fail(`r${r} p${i} moved after death`);
            }
            prev = pos;
          }
        }
        // kills only along clear sight edges at that moment
        for (const k of tl.kills) {
          if (k.util) continue;
          const a = posAt(tl.players[k.p], k.t), b = posAt(tl.players[k.v], k.t);
          const na = m.nodes.find((x) => Math.abs(x.x - a[0]) < 1e-6 && Math.abs(x.y - a[1]) < 1e-6);
          const nb = m.nodes.find((x) => Math.abs(x.x - b[0]) < 1e-6 && Math.abs(x.y - b[1]) < 1e-6);
          if (!na || !nb) { fail(`r${r} kill off-node`); continue; }
          if (!m.sight[na.i * n + nb.i]) fail(`r${r} kill without sight edge ${na.i}-${nb.i}`);
          for (const u of tl.utils) {
            if (k.t < u.t0 || k.t >= u.t1) continue;
            if (u.u === 'smoke' && segCircle(a[0], a[1], b[0], b[1], u.x, u.y, u.r)) fail(`r${r} kill through smoke`);
            if (u.u === 'wall' && segSeg(a[0], a[1], b[0], b[1], u.x, u.y, u.x2!, u.y2!)) fail(`r${r} kill through wall`);
          }
          if (tl.players[k.p].blinds.some((bl) => k.t > bl.t0 && k.t < bl.t1 - 1e-6)) fail(`r${r} blind kill`);
        }
        // perception: nobody starts shooting at an enemy outside their view without first turning
        for (const e of ev) {
          if (e.k !== 'aim') continue;
          const q = posAt(tl.players[e.target], e.t);
          if (!inViewAt(tl, e.p, q[0], q[1], e.t - 5e-7)) fail(`r${r} p${e.p} aimed at p${e.target} outside their view at ${e.t.toFixed(2)}`);
        }
        // nobody reacts to a sound they were outside the radius of
        for (const h of tl.heard) {
          const [x, y] = posAt(tl.players[h.p], h.t);
          if (Math.hypot(x - h.sx, y - h.sy) > h.r + 0.6) fail(`r${r} p${h.p} heard a sound ${Math.hypot(x - h.sx, y - h.sy).toFixed(1)} away (radius ${h.r})`);
        }
        // every cone and ring the viewer draws comes from the log: facings match the face events, rings match sounds
        for (const e of ev) {
          if (e.k !== 'face' || e.why === 'check') continue;
          const moving = tl.players[e.p].legs.some((l) => e.t > l.t0 + 1e-6 && e.t < l.t1 - 1e-6);
          if (moving || e.t >= tl.players[e.p].deathT) continue;
          const later = ev.some((x) => (x.k === 'face' || x.k === 'aim' || x.k === 'move') && x.p === e.p && x.t > e.t && x.t <= e.t + 0.011 && x !== e);
          if (later) continue;
          const f = facingAt(tl, e.p, e.t + 0.01);
          if (Math.abs(Math.atan2(Math.sin(f - e.ang), Math.cos(f - e.ang))) > 0.02) fail(`r${r} p${e.p} cone ${f.toFixed(2)} vs sim ${e.ang}`);
        }
        for (const rg of tl.rings) {
          const src = rg.why === 'heard' ? tl.heard.find((h) => h.sx === rg.x && h.sy === rg.y) : tl.sounds.find((s0) => s0.x === rg.x && s0.y === rg.y && Math.abs(s0.t - rg.t) < 1e-6);
          if (!src) fail(`r${r} ring with no sound in the log`);
        }
        // team view never shows an enemy the team has not seen, nor a ring nobody could hear
        for (let t = 0.5; t < tl.endT; t += 1.5) for (const mine of ['atk', 'def'] as const) for (let j = mine === 'atk' ? 5 : 0, e2 = j + 5; j < e2; j++) {
          if (!teamSees(tl, mine, j, t)) continue;
          const [jx, jy] = posAt(tl.players[j], t);
          const seer = [0, 1, 2, 3, 4].map((k) => (mine === 'atk' ? k : k + 5)).find((i) => t < tl.players[i].deathT && m.sight[nodeAt(tl, i, t) * n + nodeAt(tl, j, t)] && inViewAt(tl, i, jx, jy, t));
          if (seer === undefined) fail(`r${r} team view shows p${j} at ${t} with nobody seeing`);
        }
        // alive count on screen matches the sim
        const aAlive = aliveCount(tl, 'atk', tl.endT + 1), dAlive = aliveCount(tl, 'def', tl.endT + 1);
        const sa = res.survivors.filter((x) => x < 5).length, sd = res.survivors.filter((x) => x >= 5).length;
        if (aAlive !== sa || dAlive !== sd) fail(`r${r} alive mismatch ${aAlive}v${dAlive} vs ${sa}v${sd}`);
        if (tl.kills.length !== res.kills.length) fail(`r${r} kill count mismatch`);
        let a = 5, d = 5;
        res.kills.forEach((k, idx) => {
          if (k.victim < 5) a--; else d--;
          const tk = tl.kills[idx];
          if (!tk || tk.v !== k.victim) { fail(`r${r} kill order mismatch`); return; }
          if (aliveCount(tl, 'atk', tk.t + 1e-9) !== a || aliveCount(tl, 'def', tk.t + 1e-9) !== d) fail(`r${r} alive drift at ${tk.t}`);
        });
      }
      expect(problems).toEqual([]);
    });
  }
});
