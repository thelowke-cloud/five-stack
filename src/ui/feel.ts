// How the app feels: pressed states, haptics, interface sounds, settings, and the motion helpers
// (page transitions, staggered lists, counting numbers, filling bars, rows sliding to new places).
// Motion uses transform and opacity only.

// ------------------------------------------------------------------------------- settings
export interface Settings { haptics: boolean; sound: boolean; reduceMotion: boolean; clutchCards: boolean; cones: 'off' | 'tap' | 'mine' | 'all'; rings: 'changed' | 'all' }
const KEY = 'fs.settings';
export function settings(): Settings {
  try { return { haptics: true, sound: true, reduceMotion: false, clutchCards: true, cones: 'tap', rings: 'changed', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { haptics: true, sound: true, reduceMotion: false, clutchCards: true, cones: 'tap', rings: 'changed' }; }
}
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  const s = { ...settings(), [k]: v };
  localStorage.setItem(KEY, JSON.stringify(s));
  applySettings();
}
export function reducedMotion(): boolean {
  return settings().reduceMotion || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}
export function applySettings() { document.documentElement.classList.toggle('reduce-motion', reducedMotion()); }

// ------------------------------------------------------------------------------- haptics
type HapticsMod = typeof import('@capacitor/haptics');
let hapticsMod: HapticsMod | null = null;
let native = false;
export async function initNative() {
  try {
    const { Capacitor } = await import('@capacitor/core');
    native = Capacitor.isNativePlatform();
    if (native) hapticsMod = await import('@capacitor/haptics');
  } catch { native = false; }
}
export function isNative() { return native; }
/** tick: every tap. confirm: a decision went through. reward: something good landed. */
export function haptic(kind: 'tick' | 'confirm' | 'reward' = 'tick') {
  if (!settings().haptics) return;
  if (hapticsMod) {
    const { Haptics, ImpactStyle, NotificationType } = hapticsMod;
    if (kind === 'tick') void Haptics.impact({ style: ImpactStyle.Light });
    else if (kind === 'confirm') void Haptics.impact({ style: ImpactStyle.Medium });
    else void Haptics.notification({ type: NotificationType.Success });
    return;
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try { navigator.vibrate(kind === 'tick' ? 8 : kind === 'confirm' ? 18 : [16, 40, 28]); } catch { /* not allowed */ }
  }
}

// ------------------------------------------------------------------------------- sounds
let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (!settings().sound) return null;
  try { ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return null; }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, glide = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(freq * glide, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
/** Short synthesised interface sounds. Quiet by design. */
export function sound(kind: 'tap' | 'confirm' | 'back' | 'reward') {
  if (kind === 'tap') tone(1800, 0.035, 'triangle', 0.035);
  else if (kind === 'back') tone(900, 0.07, 'triangle', 0.04, 0, 0.6);
  else if (kind === 'confirm') { tone(660, 0.07, 'sine', 0.06); tone(990, 0.09, 'sine', 0.05, 0.05); }
  else { tone(523, 0.1, 'sine', 0.06); tone(659, 0.1, 'sine', 0.06, 0.08); tone(784, 0.18, 'sine', 0.07, 0.16); }
}
export function feedback(kind: 'tap' | 'confirm' | 'back' | 'reward') {
  sound(kind);
  haptic(kind === 'tap' || kind === 'back' ? 'tick' : kind === 'confirm' ? 'confirm' : 'reward');
}

// ------------------------------------------------------------------------------- pressed state
export const TAPPABLE = '[data-act], button, a[href], label.btn, select, input[type="checkbox"], [data-change], .tri';
/** A pressed look within a frame of touch-down, on every tappable element. */
export function installPress(root: HTMLElement) {
  let pressed: HTMLElement | null = null;
  const release = () => { if (pressed) { pressed.classList.remove('pressed'); pressed = null; } };
  root.addEventListener('pointerdown', (e) => {
    const el = (e.target as HTMLElement).closest(TAPPABLE) as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled) return;
    release();
    pressed = el; el.classList.add('pressed');
    // only this element leaving releases it (a page sliding under a resting pointer must not)
    el.addEventListener('pointerleave', () => releaseLater(el), { once: true, passive: true });
    performance.mark('tap-down');
  }, { passive: true });
  // a release is for the element it was scheduled for, never for whatever is pressed by then
  const releaseLater = (target: HTMLElement | null) => window.setTimeout(() => { if (pressed === target) release(); else target?.classList.remove('pressed'); }, 60);
  for (const ev of ['pointerup', 'pointercancel', 'dragstart']) root.addEventListener(ev, () => releaseLater(pressed), { passive: true });
}

// ------------------------------------------------------------------------------- motion
/** Remember the values shown last time so numbers count from where they were. */
const lastValue = new Map<string, number>();
/** Remember where rows were so a reordered table slides into place. */
let rowRects = new Map<string, DOMRect>();
export function captureRows(root: HTMLElement) {
  rowRects = new Map();
  root.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => rowRects.set(el.dataset.flip!, el.getBoundingClientRect()));
}

function fmtNum(v: number, fmt: string | undefined): string {
  if (fmt === 'money') { const r = Math.round(v); const a = Math.abs(r); const s = a >= 10000 ? `${(a / 1000).toFixed(a >= 100000 ? 0 : 1)}k` : a.toLocaleString('en-US'); return `${r < 0 ? '\u2212' : ''}$${s}`; }
  if (fmt === 'int') return Math.round(v).toLocaleString('en-US');
  if (fmt === 'r2') return v.toFixed(2);
  if (fmt === 'r1') return v.toFixed(1);
  return String(Math.round(v));
}

/** After every render: count numbers, fill bars, slide rows, stagger a freshly opened page. */
export function afterRender(root: HTMLElement, opts: { entered: boolean }) {
  const still = reducedMotion();
  // numbers: <span data-count="key" data-v="123" data-fmt="money">
  root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
    const key = el.dataset.count!, to = Number(el.dataset.v);
    if (!Number.isFinite(to)) return;
    const from = lastValue.has(key) ? lastValue.get(key)! : (el.dataset.from !== undefined ? Number(el.dataset.from) : to);
    lastValue.set(key, to);
    if (from === to || still) { el.textContent = fmtNum(to, el.dataset.fmt); return; }
    el.textContent = fmtNum(from, el.dataset.fmt);
    const t0 = performance.now(), dur = Math.min(1100, 450 + Math.abs(to - from) * 2);
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmtNum(from + (to - from) * e, el.dataset.fmt);
      if (k < 1) requestAnimationFrame(step);
      else if (to > from && el.dataset.pop !== '0') { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    };
    requestAnimationFrame(step);
  });
  // bars: fill with a transform (width stays 100%), from their last value
  root.querySelectorAll<HTMLElement>('.bar > i').forEach((el, idx) => {
    const w = el.style.width; if (!w.endsWith('%')) return;
    const f = Math.max(0, Math.min(1, parseFloat(w) / 100));
    const key = el.dataset.bar ?? `${el.closest('[data-view]')?.getAttribute('data-view') ?? ''}:${idx}`;
    const prev = lastValue.has('bar:' + key) ? lastValue.get('bar:' + key)! : (opts.entered ? 0 : f);
    lastValue.set('bar:' + key, f);
    el.style.width = '100%';
    el.style.transformOrigin = 'left center';
    el.style.transform = `scaleX(${still ? f : prev})`;
    if (!still && prev !== f) requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = `scaleX(${f})`; }));
  });
  // rows that moved since the last render slide to their new place (FLIP)
  if (!still && rowRects.size) {
    root.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
      const old = rowRects.get(el.dataset.flip!); if (!old) return;
      const now = el.getBoundingClientRect(); const dy = old.top - now.top;
      if (Math.abs(dy) < 2) return;
      el.style.transform = `translateY(${dy}px)`; el.style.transition = 'none';
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = 'transform 420ms cubic-bezier(.2,.8,.2,1)'; el.style.transform = ''; }));
    });
  }
  rowRects = new Map();
  // disabled buttons say why, in one line under them
  root.querySelectorAll<HTMLElement>('button[disabled][data-why], [aria-disabled="true"][data-why]').forEach((b) => {
    if (b.closest('.menu, .calls, .title-buttons')) return;
    const host = b.closest('.btns, .grid2, .grid3') ?? b;
    const next = host.nextElementSibling;
    if (next?.classList.contains('why-off') && next.textContent === b.dataset.why) return;
    if (next?.classList.contains('why-off')) return;
    const line = document.createElement('div'); line.className = 'why-off'; line.textContent = b.dataset.why!;
    host.insertAdjacentElement('afterend', line);
  });
  // a freshly opened page: its panels and list rows come in one after another
  if (opts.entered && !still) {
    let i = 0;
    root.querySelectorAll<HTMLElement>('.page.top-page .panel, .page.top-page .menu-item, .page.top-page .list > .li').forEach((el) => {
      if (i > 14) return;
      const d = 30 + i * 28;
      el.style.setProperty('--d', `${d}ms`); el.classList.add('enter'); i++;
      // if the animation never runs (a paused webview), the row must still show
      setTimeout(() => el.classList.remove('enter'), d + 600);
    });
  }
}
export function rememberValue(key: string, v: number) { lastValue.set(key, v); }
