// Canvas renderer for the top-down round viewer. Draws only what the timeline says.
import type { CompiledMap } from '../engine/maps/geometry';
import {
  type Timeline, posAt, facingAt, aliveAt, simToDisplay, spikeAt, viewAt, teamSees, teamHears, lastSeen,
} from './timeline';
import { VIS } from '../engine/round';
import { PLANT_TIME, DEFUSE_TIME } from '../engine/events';

export const COLORS = {
  ground: '#0D1014', floor: '#1A1F27', floorSite: '#1E241D', edge: '#2A303B', box: '#0F1217',
  text: '#F1F3F5', dim: '#A3ACB8', mine: '#C8F250', theirs: '#FF7A66', gold: '#F2C14E',
  smoke: '163,172,184', molly: '224,122,58',
};

export interface DrawOpts {
  mine: 'atk' | 'def';
  names: string[];          // 10 names (0-4 atk, 5-9 def)
  roundNo?: number;
  showLabels?: boolean;
  dpr?: number;
  cones?: 'off' | 'tap' | 'mine' | 'all';   // tap (default): only the tapped player's cone
  selected?: number;                        // the tapped player, -1 none
  view?: 'caster' | 'team';                 // team: only what your team knows
  rings?: 'changed' | 'all';                // all: every sound, footsteps included
}
/** What the team view drew at t (for the invariant test): enemies shown live, and ghosts. */
export interface TeamDrawn { live: number[]; ghosts: number[] }

export class MapRenderer {
  ctx: CanvasRenderingContext2D;
  scale = 1; ox = 0; oy = 0; w = 0; h = 0; dpr = 1;
  private bg: HTMLCanvasElement | null = null;
  constructor(public canvas: HTMLCanvasElement, public map: CompiledMap) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(cssW: number, cssH: number, dpr = (globalThis.devicePixelRatio || 1)) {
    this.dpr = dpr; this.w = cssW; this.h = cssH;
    this.canvas.width = Math.round(cssW * dpr); this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.width = `${cssW}px`; this.canvas.style.height = `${cssH}px`;
    const pad = 6, top = 22;
    this.scale = Math.min((cssW - pad * 2) / this.map.w, (cssH - pad - top) / this.map.h);
    this.ox = (cssW - this.map.w * this.scale) / 2; this.oy = top + (cssH - top - pad - this.map.h * this.scale) / 2;
    this.bg = null;
  }

  X(x: number) { return this.ox + x * this.scale; }
  Y(y: number) { return this.oy + y * this.scale; }

  private drawBackground() {
    const c = document.createElement('canvas');
    c.width = this.canvas.width; c.height = this.canvas.height;
    const g = c.getContext('2d')!;
    g.scale(this.dpr, this.dpr);
    g.fillStyle = COLORS.ground; g.fillRect(0, 0, this.w, this.h);
    const s = this.scale;
    const def = this.map.def;
    // room outlines first (as a slightly larger rect), then fills, so shared walls read as one shape
    g.fillStyle = COLORS.edge;
    for (const r of def.rooms) g.fillRect(this.X(r.x) - 1, this.Y(r.y) - 1, r.w * s + 2, r.h * s + 2);
    for (const r of def.rooms) {
      g.fillStyle = r.kind === 'siteA' || r.kind === 'siteB' ? COLORS.floorSite : COLORS.floor;
      g.fillRect(this.X(r.x), this.Y(r.y), r.w * s, r.h * s);
    }
    // re-fill overlaps so no inner outlines remain
    for (const r of def.rooms) if (r.kind === 'siteA' || r.kind === 'siteB') { g.fillStyle = COLORS.floorSite; g.fillRect(this.X(r.x), this.Y(r.y), r.w * s, r.h * s); }
    for (const b of def.boxes) {
      g.fillStyle = COLORS.edge; g.fillRect(this.X(b[0]) - 1, this.Y(b[1]) - 1, b[2] * s + 2, b[3] * s + 2);
      g.fillStyle = COLORS.box; g.fillRect(this.X(b[0]), this.Y(b[1]), b[2] * s, b[3] * s);
    }
    // site letters
    g.font = `600 ${Math.round(s * 5)}px "Space Grotesk", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(163,172,184,0.13)';
    for (const r of def.rooms) if (r.kind === 'siteA' || r.kind === 'siteB') g.fillText(r.kind === 'siteA' ? 'A' : 'B', this.X(r.x + r.w / 2), this.Y(r.y + r.h / 2));
    this.bg = c;
  }

  draw(tl: Timeline, t: number, o: DrawOpts) {
    const g = this.ctx;
    if (!this.bg) this.drawBackground();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(this.bg!, 0, 0);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const s = this.scale;
    const dNow = simToDisplay(tl, t);
    const mineIdx = (i: number) => (o.mine === 'atk' ? i < 5 : i >= 5);
    const col = (i: number) => (mineIdx(i) ? COLORS.mine : COLORS.theirs);
    const R = Math.max(3.6, Math.min(7, s * 0.72));

    // utilities
    for (const u of tl.utils) {
      if (t < u.t0 || t > u.t1) continue;
      const age = t - u.t0, left = u.t1 - t;
      if (u.u === 'smoke') {
        const a = Math.min(1, age / 0.5) * Math.min(1, left / 1.0);
        const grd = g.createRadialGradient(this.X(u.x), this.Y(u.y), 0, this.X(u.x), this.Y(u.y), u.r * s);
        grd.addColorStop(0, `rgba(${COLORS.smoke},${0.62 * a})`); grd.addColorStop(0.75, `rgba(${COLORS.smoke},${0.45 * a})`); grd.addColorStop(1, `rgba(${COLORS.smoke},0)`);
        g.fillStyle = grd; g.beginPath(); g.arc(this.X(u.x), this.Y(u.y), u.r * s, 0, Math.PI * 2); g.fill();
      } else if (u.u === 'molly') {
        const a = Math.min(1, age / 0.3) * Math.min(1, left / 0.6);
        const flick = 0.85 + 0.15 * Math.sin(t * 23 + u.id);
        g.fillStyle = `rgba(${COLORS.molly},${0.32 * a * flick})`;
        g.beginPath(); g.arc(this.X(u.x), this.Y(u.y), u.r * s, 0, Math.PI * 2); g.fill();
        g.strokeStyle = `rgba(${COLORS.molly},${0.6 * a})`; g.lineWidth = 1; g.stroke();
      } else if (u.u === 'wall') {
        const a = Math.min(1, age / 0.4) * Math.min(1, left / 0.8);
        g.strokeStyle = `rgba(${COLORS.smoke},${0.85 * a})`; g.lineWidth = Math.max(2, s * 0.45); g.lineCap = 'round';
        g.beginPath(); g.moveTo(this.X(u.x), this.Y(u.y)); g.lineTo(this.X(u.x2 ?? u.x), this.Y(u.y2 ?? u.y)); g.stroke();
      } else if (u.u === 'trap') {
        const a = Math.min(1, age / 0.5);
        g.strokeStyle = mineIdx(u.p) ? `rgba(200,242,80,${0.55 * a})` : `rgba(255,122,102,${0.55 * a})`;
        g.lineWidth = 1.5; g.setLineDash([2, 2]);
        g.beginPath(); g.moveTo(this.X(u.x - 1.4), this.Y(u.y)); g.lineTo(this.X(u.x + 1.4), this.Y(u.y)); g.stroke();
        g.setLineDash([]);
      } else if (u.u === 'flash') {
        const k = age / Math.max(0.05, u.t1 - u.t0);
        const a = 1 - k;
        const grd = g.createRadialGradient(this.X(u.x), this.Y(u.y), 0, this.X(u.x), this.Y(u.y), (2 + 5 * k) * s);
        grd.addColorStop(0, `rgba(255,255,255,${0.9 * a})`); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(this.X(u.x), this.Y(u.y), (2 + 5 * k) * s, 0, Math.PI * 2); g.fill();
      } else if (u.u === 'recon') {
        const k = age / Math.max(0.05, u.t1 - u.t0);
        g.strokeStyle = mineIdx(u.p) ? `rgba(200,242,80,${0.6 * (1 - k)})` : `rgba(255,122,102,${0.6 * (1 - k)})`;
        g.lineWidth = 1.2;
        g.beginPath(); g.arc(this.X(u.x), this.Y(u.y), u.r * s * (0.3 + 0.7 * k), 0, Math.PI * 2); g.stroke();
      }
    }

    // cones: the tapped player, mine or all by setting; and on its own when a kill came from outside the victim's view
    const cm = o.cones ?? 'tap';
    for (let i = 0; i < tl.players.length; i++) {
      if (!aliveAt(tl, i, t)) continue;
      const show = cm === 'all' || (cm === 'mine' && mineIdx(i)) || (cm !== 'off' && o.selected === i);
      if (show && (o.view !== 'team' || mineIdx(i))) this.cone(tl, i, t, mineIdx(i) ? '200,242,80' : '255,122,102', 1);
    }
    if (cm !== 'off') for (const bk of tl.blindKills) {
      if (t < bk.aimT - 0.05 || t > bk.t + 0.6) continue;
      if (o.view === 'team' && !mineIdx(bk.v)) continue;
      const a = t > bk.t ? 1 - (t - bk.t) / 0.6 : 1;
      this.cone(tl, bk.v, Math.min(t, bk.t - 1e-3), '255,122,102', a * 1.6);
    }
    // sound rings: by default only the ones that changed something
    const ringsHere = o.rings === 'all' ? tl.sounds.map((x) => ({ ...x, why: x.s })) : tl.rings;
    for (const rg of ringsHere) {
      const age = t - rg.t;
      if (age < 0 || age > 1.1) continue;
      if (o.view === 'team' && !teamHears(tl, o.mine, rg)) continue;
      const k = Math.min(1, age / 0.7);
      const src = (rg as { p: number }).p;
      g.strokeStyle = src < 0 ? `rgba(241,243,245,${0.5 * (1 - age / 1.1)})` : mineIdx(src) ? `rgba(200,242,80,${0.5 * (1 - age / 1.1)})` : `rgba(255,122,102,${0.5 * (1 - age / 1.1)})`;
      g.lineWidth = 1.2;
      g.beginPath(); g.arc(this.X(rg.x), this.Y(rg.y), rg.r * s * k, 0, Math.PI * 2); g.stroke();
    }

    // kill sight lines (fade over ~0.7 display seconds)
    for (const k of tl.kills) {
      if (k.t > t || k.util) continue;
      const dd = dNow - simToDisplay(tl, k.t);
      if (dd > 0.7) continue;
      const a = 1 - dd / 0.7;
      const kp = posAt(tl.players[k.p], k.t), vp = posAt(tl.players[k.v], k.t);
      g.strokeStyle = mineIdx(k.p) ? `rgba(200,242,80,${a})` : `rgba(255,122,102,${a})`;
      g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(this.X(kp[0]), this.Y(kp[1])); g.lineTo(this.X(vp[0]), this.Y(vp[1])); g.stroke();
    }

    // spike
    const sp = spikeAt(tl, t);
    if (sp && sp.carrier < 0) {
      const [x, y] = sp.pos;
      const r = R * 1.2;
      g.fillStyle = COLORS.gold; g.strokeStyle = COLORS.ground; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(this.X(x), this.Y(y) - r); g.lineTo(this.X(x) + r, this.Y(y)); g.lineTo(this.X(x), this.Y(y) + r); g.lineTo(this.X(x) - r, this.Y(y)); g.closePath(); g.fill(); g.stroke();
      if (sp.planted) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 6);
        g.strokeStyle = `rgba(242,193,78,${0.25 + 0.35 * pulse})`; g.lineWidth = 1;
        g.beginPath(); g.arc(this.X(x), this.Y(y), r * 2.2, 0, Math.PI * 2); g.stroke();
      }
    }

    // dead rings
    for (let i = 0; i < tl.players.length; i++) {
      const p = tl.players[i];
      if (aliveAt(tl, i, t) || !p.deathPos) continue;
      g.strokeStyle = mineIdx(i) ? 'rgba(200,242,80,0.55)' : 'rgba(255,122,102,0.55)';
      g.lineWidth = 1.4;
      g.beginPath(); g.arc(this.X(p.deathPos[0]), this.Y(p.deathPos[1]), R * 0.85, 0, Math.PI * 2); g.stroke();
    }

    // living dots
    const dots: { x: number; y: number; i: number }[] = [];
    const team: TeamDrawn = { live: [], ghosts: [] };
    for (let i = 0; i < tl.players.length; i++) {
      if (!aliveAt(tl, i, t)) continue;
      const p = tl.players[i];
      if (o.view === 'team' && !mineIdx(i)) {
        if (!teamSees(tl, o.mine, i, t)) {
          // a faded ghost where your team last saw them (up to 8 seconds back)
          const last = lastSeen(tl, o.mine, i, t);
          if (last) { team.ghosts.push(i); g.globalAlpha = 0.28; g.fillStyle = col(i); g.beginPath(); g.arc(this.X(last[0]), this.Y(last[1]), R * 0.9, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
          continue;
        }
        team.live.push(i);
      }
      const [px, py] = posAt(p, t);
      const x = this.X(px), y = this.Y(py);
      dots.push({ x, y, i });
      const blind = p.blinds.some((b) => t >= b.t0 && t <= b.t1);
      if (blind) {
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x, y, R * 1.9, 0, Math.PI * 2); g.fill();
      }
      const ang = facingAt(tl, i, t);
      g.strokeStyle = col(i); g.lineWidth = 1.6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x + Math.cos(ang) * R * 0.9, y + Math.sin(ang) * R * 0.9); g.lineTo(x + Math.cos(ang) * (R + 5), y + Math.sin(ang) * (R + 5)); g.stroke();
      g.fillStyle = col(i);
      g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = COLORS.ground; g.lineWidth = 1; g.stroke();
      if (sp && sp.carrier === i) { g.fillStyle = COLORS.gold; g.beginPath(); g.arc(x, y, R * 0.42, 0, Math.PI * 2); g.fill(); }
      // noticed: a small tick when a player turns to a sound or a call, or is caught from behind
      const nt = p.notices.find((n) => t >= n.t && t - n.t < 0.9 && n.why !== 'flank');
      if (nt) { g.strokeStyle = nt.why === 'shot' ? 'rgba(255,122,102,0.9)' : 'rgba(241,243,245,0.85)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y - R - 7); g.lineTo(x, y - R - 3); g.stroke(); g.beginPath(); g.arc(x, y - R - 1.2, 0.9, 0, Math.PI * 2); g.stroke(); }
      // plant / defuse progress rings
      for (const ps of tl.plantStarts) if (ps.p === i && t >= ps.t0 && t <= ps.t1) this.ring(x, y, R + 3, (t - ps.t0) / PLANT_TIME, COLORS.gold);
      for (const ds of tl.defuseStarts) if (ds.p === i && t >= ds.t0 && t <= ds.t1) this.ring(x, y, R + 3, (t - ds.t0) / DEFUSE_TIME, col(i));
    }

    this.lastTeam = team;
    // labels for my five, never on top of a dot or another label
    if (o.showLabels !== false) {
      g.font = `500 10px Inter, sans-serif`;
      g.textBaseline = 'middle'; g.textAlign = 'left';
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const hits = (bx: { x: number; y: number; w: number; h: number }) =>
        bx.x < 0 || bx.y < 0 || bx.x + bx.w > this.w || bx.y + bx.h > this.h ||
        placed.some((p) => bx.x < p.x + p.w && bx.x + bx.w > p.x && bx.y < p.y + p.h && bx.y + bx.h > p.y) ||
        dots.some((d) => d.x + R + 1 > bx.x && d.x - R - 1 < bx.x + bx.w && d.y + R + 1 > bx.y && d.y - R - 1 < bx.y + bx.h);
      for (const d of dots) {
        if (!mineIdx(d.i)) continue;
        const name = o.names[d.i] ?? '';
        const w = g.measureText(name).width + 4, h = 12;
        const cands = [
          { x: d.x - w / 2, y: d.y - R - h - 2 }, { x: d.x - w / 2, y: d.y + R + 2 },
          { x: d.x + R + 3, y: d.y - h / 2 }, { x: d.x - R - 3 - w, y: d.y - h / 2 },
          { x: d.x + R + 2, y: d.y - R - h }, { x: d.x - R - 2 - w, y: d.y - R - h },
          { x: d.x + R + 2, y: d.y + R }, { x: d.x - R - 2 - w, y: d.y + R },
          { x: d.x - w / 2, y: d.y - R - 2 * h - 2 }, { x: d.x - w / 2, y: d.y + R + h + 2 },
        ];
        const box = cands.map((c) => ({ ...c, w, h })).find((b) => !hits(b));
        if (!box) continue; // no free spot: skip the label rather than cover a dot
        placed.push(box);
        g.fillStyle = 'rgba(13,16,20,0.72)'; g.fillRect(box.x, box.y, box.w, box.h);
        g.fillStyle = COLORS.text; g.fillText(name, box.x + 2, box.y + h / 2 + 0.5);
      }
    }

    // kill feed rows (top right), killer and victim only
    const recent = tl.kills.filter((k) => k.t <= t && dNow - simToDisplay(tl, k.t) < 3.2).slice(-4);
    g.font = `500 10px Inter, sans-serif`; g.textBaseline = 'middle';
    let ky = 6;
    for (const k of recent) {
      const a = Math.min(1, (3.2 - (dNow - simToDisplay(tl, k.t))) / 0.5);
      const kn = o.names[k.p] ?? '', vn = o.names[k.v] ?? '';
      const kw = g.measureText(kn).width, vw = g.measureText(vn).width;
      const total = kw + vw + 18;
      const x0 = this.w - total - 6;
      g.globalAlpha = a;
      g.fillStyle = 'rgba(22,26,33,0.85)'; g.fillRect(x0 - 4, ky, total + 8, 13);
      g.fillStyle = col(k.p); g.textAlign = 'left'; g.fillText(kn, x0, ky + 7);
      g.fillStyle = COLORS.dim; g.fillText('›', x0 + kw + 5, ky + 7);
      g.fillStyle = col(k.v); g.fillText(vn, x0 + kw + 14, ky + 7);
      g.globalAlpha = 1;
      ky += 15;
    }
  }

  lastTeam: TeamDrawn = { live: [], ghosts: [] };
  /** A player's view: the clear cone, the peripheral band, and a glance if one is on. */
  cone(tl: Timeline, i: number, t: number, rgb: string, a: number) {
    const g = this.ctx; const s = this.scale;
    const [px, py] = posAt(tl.players[i], t);
    const v = viewAt(tl, i, t);
    const len = 16 * s, x = this.X(px), y = this.Y(py);
    const wedge = (ang: number, half: number, alpha: number) => { g.fillStyle = `rgba(${rgb},${alpha})`; g.beginPath(); g.moveTo(x, y); g.arc(x, y, len, ang - half, ang + half); g.closePath(); g.fill(); };
    wedge(v.face, VIS.peri, 0.05 * a);
    wedge(v.face, VIS.clear, 0.12 * a);
    if (v.check !== null) { g.strokeStyle = `rgba(${rgb},${0.35 * a})`; g.setLineDash([3, 3]); g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.arc(x, y, len * 0.8, v.check - VIS.peri, v.check + VIS.peri); g.closePath(); g.stroke(); g.setLineDash([]); }
  }
  ring(x: number, y: number, r: number, f: number, color: string) {
    const g = this.ctx;
    g.strokeStyle = 'rgba(241,243,245,0.18)'; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = color; g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, Math.max(0, f))); g.stroke();
  }
}
