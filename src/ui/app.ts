// App shell: state, clock, tab routing, overlays, actions, autosave.
import { SystemClock, HOUR } from '../engine/clock';
import { createWorld, advance, userOrg } from '../engine/game';
import type { World } from '../engine/world';
import { regenEnergy } from '../engine/solo';
import { saveWorld, loadWorld, clearSave } from './store';
import { esc, icon, toast } from './dom';
import * as Home from './screens/home';
import * as Squad from './screens/squad';
import * as Scout from './screens/scout';
import * as Compete from './screens/compete';
import * as OrgS from './screens/org';
import * as Live from './screens/live';
import * as Overlays from './screens/overlays';
import * as Tactics from './screens/tactics';
import { animateCountups } from './screens/climb';

export type Tab = 'home' | 'squad' | 'scout' | 'compete' | 'org';
export interface View { kind: string; arg?: string }

export interface Screen {
  render(app: App, arg?: string): string;
  mount?(app: App, el: HTMLElement, arg?: string): void;
  unmount?(app: App): void;
  actions?: Record<string, (app: App, arg: string, el: HTMLElement) => void | Promise<void>>;
}

const TABS: { id: Tab; label: string; screen: Screen }[] = [
  { id: 'home', label: 'Home', screen: Home },
  { id: 'squad', label: 'Squad', screen: Squad },
  { id: 'scout', label: 'Scout', screen: Scout },
  { id: 'compete', label: 'Compete', screen: Compete },
  { id: 'org', label: 'Org', screen: OrgS },
];

export class App {
  w: World | null = null;
  clock = new SystemClock(Number(localStorage.getItem('fs.clockOffset') ?? 0));
  tab: Tab = 'home';
  stack: View[] = [];
  root: HTMLElement;
  views: Record<string, Screen> = {};
  private saveTimer = 0;
  private tickTimer = 0;
  private mounted: Screen | null = null;
  lastAway = 0;          // ms the player was away at the last open
  awayFrom = 0;          // timestamp the feed "while you were away" starts from
  busy = false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('change', (e) => this.onChange(e));
    for (const t of TABS) this.views[`tab:${t.id}`] = t.screen;
    Object.assign(this.views, Squad.VIEWS, Scout.VIEWS, Compete.VIEWS, OrgS.VIEWS, Live.VIEWS, Home.VIEWS, Tactics.VIEWS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.onOpen(); else this.flushSave(); });
  }

  now(): number { return this.clock.now(); }

  async boot() {
    this.w = await loadWorld();
    if (this.w) this.onOpen(); else this.render();
    this.tickTimer = window.setInterval(() => this.tick(), 20_000);
  }

  async newGame(handle: string) {
    const now = this.now();
    this.w = createWorld(`${now}:${handle}`, now, handle);
    this.awayFrom = now;
    this.lastAway = 0;
    this.tab = 'home';
    this.stack = [];
    this.save(true);
    this.render();
  }

  /** Coming back to the app: compute everything that happened since it was closed. */
  onOpen() {
    if (!this.w) return;
    const now = this.now();
    const lastSeen = Number(localStorage.getItem('fs.lastSeen') ?? this.w.now);
    this.lastAway = now - lastSeen;
    this.awayFrom = this.lastAway > 20 * 60_000 ? lastSeen : this.awayFrom || lastSeen;
    this.tick(true);
  }

  tick(force = false) {
    const w = this.w;
    if (!w || (this.busy && !force)) return;
    if (this.stack.some((v) => v.kind === 'live')) return; // the world waits while a match is watched
    const now = this.now();
    try {
      advance(w, now, { present: true });
      regenEnergy(w, now);
    } catch (err) { console.warn('advance failed', err); }
    localStorage.setItem('fs.lastSeen', String(now));
    this.save();
    this.render();
  }

  save(immediate = false) {
    if (!this.w) return;
    clearTimeout(this.saveTimer);
    if (immediate) { void saveWorld(this.w); return; }
    this.saveTimer = window.setTimeout(() => { if (this.w) void saveWorld(this.w); }, 400);
  }
  flushSave() { if (this.w) { localStorage.setItem('fs.lastSeen', String(this.now())); void saveWorld(this.w); } }

  async reset() { await clearSave(); this.w = null; this.stack = []; this.render(); }

  setTab(t: Tab) { this.tab = t; this.stack = []; this.render(); window.scrollTo(0, 0); }
  push(kind: string, arg?: string) { this.stack.push({ kind, arg }); this.render(); const o = this.root.querySelector('.overlay'); if (o) o.scrollTop = 0; }
  pop() { const v = this.stack.pop(); if (v && this.views[v.kind]?.unmount) this.views[v.kind].unmount!(this); this.render(); }
  replaceTop(kind: string, arg?: string) { this.stack.pop(); this.push(kind, arg); }

  render() {
    if (this.mounted?.unmount) this.mounted.unmount(this);
    this.mounted = null;
    const w = this.w;
    if (!w) { this.root.innerHTML = Overlays.welcome(); return; }
    const top = this.stack[this.stack.length - 1];
    const tabScreen = TABS.find((t) => t.id === this.tab)!.screen;
    let html = '';
    if (!top) {
      html = `<div class="screen-wrap">${tabScreen.render(this)}</div>${this.tabsHtml()}`;
    } else {
      const v = this.views[top.kind];
      html = `<div class="overlay" data-view="${esc(top.kind)}"><div class="inner">${v ? v.render(this, top.arg) : ''}</div></div>`;
    }
    html += Overlays.layer(this);
    this.root.innerHTML = html;
    const target = top ? this.views[top.kind] : tabScreen;
    if (target?.mount) { target.mount(this, this.root, top?.arg); this.mounted = target; }
    animateCountups(this.root);
  }

  tabsHtml(): string {
    return `<nav class="tabs"><div class="inner">${TABS.map((t) => `<button class="tab${this.tab === t.id ? ' on' : ''}" data-act="tab" data-arg="${t.id}" aria-label="${t.label}">${icon(t.id)}<span>${t.label}</span></button>`).join('')}</div></nav>`;
  }

  async onClick(e: Event) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el) return;
    const act = el.dataset.act!, arg = el.dataset.arg ?? '';
    e.preventDefault();
    await this.act(act, arg, el);
  }
  onChange(e: Event) {
    const el = e.target as HTMLElement;
    const act = el.dataset.change;
    if (!act) return;
    void this.act(act, (el as HTMLInputElement).value, el);
  }

  async act(act: string, arg: string, el: HTMLElement) {
    switch (act) {
      case 'tab': this.setTab(arg as Tab); return;
      case 'back': this.pop(); return;
      case 'open': { const [k, a] = arg.split('|'); this.push(k, a); return; }
      case 'start': { const v = (this.root.querySelector('#handle') as HTMLInputElement)?.value ?? ''; if (!v.trim()) { toast('Pick a handle.'); return; } await this.newGame(v); return; }
      default: break;
    }
    // overlays first, then the active view, then all tabs
    const top = this.stack[this.stack.length - 1];
    const handlers = [Overlays.actions, top ? this.views[top.kind]?.actions : undefined, TABS.find((t) => t.id === this.tab)!.screen.actions, ...TABS.map((t) => t.screen.actions), ...Object.values(this.views).map((v) => v.actions)];
    for (const h of handlers) if (h && h[act]) { await h[act](this, arg, el); this.save(); return; }
    console.warn('no handler for', act);
  }

  // dev/test hooks: move the clock (simulates time away)
  shiftClock(ms: number) { const off = Number(localStorage.getItem('fs.clockOffset') ?? 0) + ms; localStorage.setItem('fs.clockOffset', String(off)); this.clock.setOffset(off); }
}

export function hoursAway(app: App): number { return app.lastAway / HOUR; }
export function org(app: App) { return app.w ? userOrg(app.w) : null; }
