// Playback controller: owns display time, speed and the animation loop.
import { buildTimeline, displayToSim, simToDisplay, type Timeline } from './timeline';
import { MapRenderer, type DrawOpts } from './renderer';
import type { CompiledMap } from '../engine/maps/geometry';
import type { RoundEvent } from '../engine/events';

export class RoundPlayer {
  tl: Timeline;
  renderer: MapRenderer;
  d = 0;            // display time (seconds)
  speed = 1;        // 0 paused, 1, 2
  instant = false;
  private raf = 0;
  private last = 0;
  onFrame?: (t: number, d: number) => void;
  onEnd?: () => void;
  ended = false;
  constructor(canvas: HTMLCanvasElement, public map: CompiledMap, events: RoundEvent[], public opts: DrawOpts) {
    this.tl = buildTimeline(map, events);
    this.renderer = new MapRenderer(canvas, map);
  }
  get t() { return displayToSim(this.tl, this.d); }
  resize(w: number, h: number) { this.renderer.resize(w, h); this.render(); }
  render() { this.renderer.draw(this.tl, this.t, this.opts); this.onFrame?.(this.t, this.d); }
  play(speed = this.speed || 1) {
    this.speed = speed;
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.speed > 0) this.d = Math.min(this.tl.displayLen, this.d + dt * this.speed);
      this.render();
      if (this.d >= this.tl.displayLen) {
        this.raf = 0;
        if (!this.ended) { this.ended = true; this.onEnd?.(); }
        return;
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  pause() { this.speed = 0; }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
  seekDisplay(d: number) { this.d = Math.max(0, Math.min(this.tl.displayLen, d)); if (this.d < this.tl.displayLen) this.ended = false; this.render(); }
  seekSim(t: number) { this.seekDisplay(simToDisplay(this.tl, t)); }
  skipToNextKill() {
    const t = this.t;
    const k = this.tl.kills.find((x) => x.t > t + 0.05);
    this.seekSim(k ? Math.max(0, k.t - 0.6) : this.tl.endT);
  }
  finish() { this.seekDisplay(this.tl.displayLen); }
}
