// App shell: a title screen, then a main menu, then pages pushed on a stack. One back path for the
// on-screen arrow, Android's hardware back and the browser's back. Clock, autosave, transitions.
import { HOUR } from '../engine/clock';
/** Day 0 of every career's calendar (the engine's epoch; any fixed number would do). */
export const GAME_EPOCH = 1_767_600_000_000;
import { createWorld, advance, userOrg } from '../engine/game';
import type { World } from '../engine/world';
import { focusOf } from '../engine/plan';
import { saveWorld, loadWorld, clearSave, lastMigration } from './store';
import { esc, toast } from './dom';
import * as Squad from './screens/squad';
import * as Scout from './screens/scout';
import * as Compete from './screens/compete';
import * as OrgS from './screens/org';
import * as Live from './screens/live';
import * as Home from './screens/home';
import * as Overlays from './screens/overlays';
import * as Tactics from './screens/tactics';
import * as Menu from './screens/menu';
import * as PlanS from './screens/plan';
import * as HistS from './screens/history';
import * as PbS from './screens/playbook';
import * as VetoS from './screens/veto';
import * as LineupS from './screens/lineup';
import * as DayS from './screens/day';
import * as BizS from './screens/business';
import { animateCountups } from './screens/climb';
import { installPress, afterRender, captureRows, feedback, applySettings, initNative, isNative } from './feel';

export type Tab = 'home' | 'squad' | 'scout' | 'compete' | 'org';
export interface View { kind: string; arg?: string; scroll?: number }

export interface Screen {
  render(app: App, arg?: string): string;
  mount?(app: App, el: HTMLElement, arg?: string): void;
  unmount?(app: App): void;
  /** Return true when the view handled the back itself (a live match plays out first). */
  onBack?(app: App): boolean;
  actions?: Record<string, (app: App, arg: string, el: HTMLElement) => void | Promise<void>>;
}

/** The old tab screens, now pages with a title and a back arrow. */
function asPage(title: string, s: { render(app: App): string; mount?: Screen['mount']; actions?: Screen['actions'] }): Screen {
  return { render: (app) => `${Menu.pageHead(title)}<div class="as-page">${s.render(app)}</div>`, mount: s.mount, actions: s.actions };
}

export class App {
  w: World | null = null;
  /** Round 5: no real-time clock. The game's time is the world's own calendar, moved only by sleeping. */
  stack: View[] = [];
  root: HTMLElement;
  views: Record<string, Screen> = {};
  titleMode = true;           // every cold start opens on the title screen
  confirm: { text: string; yes: string; no: string; act: string } | null = null;
  catching: { done: number; total: number } | null = null;
  private saveTimer = 0;
  private tickTimer = 0;
  private mounted: Screen | null = null;
  lastAway = 0;          // ms the player was away at the last open
  awayFrom = 0;          // timestamp the feed "while you were away" starts from
  busy = false;
  hasSave = false;
  migratedFrom: number | null = null;   // round 5: the save version an update moved this save from

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('change', (e) => this.onChange(e));
    installPress(root);
    this.views.squad = asPage('Squad', Squad);
    this.views.scout = asPage('Scout', Scout);
    this.views.compete = asPage('Compete', Compete);
    this.views.org = asPage('Org', OrgS);
    Object.assign(this.views, Squad.VIEWS, Scout.VIEWS, Compete.VIEWS, OrgS.VIEWS, Live.VIEWS, Home.VIEWS, Tactics.VIEWS, Menu.VIEWS, PlanS.VIEWS, HistS.VIEWS, PbS.VIEWS, VetoS.VIEWS, LineupS.VIEWS, DayS.VIEWS, BizS.VIEWS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.titleMode) this.onOpen(); else this.flushSave(); });
    applySettings();
  }

  now(): number { return this.w?.now ?? GAME_EPOCH; }

  async boot() {
    await initNative();
    this.w = await loadWorld();
    this.hasSave = !!this.w;
    this.migratedFrom = this.w ? lastMigration() : null;
    this.titleMode = true;
    this.render();
    void this.tickTimer;
    // one back path: Android's hardware back, and the browser's back (kept as a guard entry)
    if (isNative()) {
      const { App: CapApp } = await import('@capacitor/app');
      void CapApp.addListener('backButton', () => this.back());
    } else {
      history.replaceState({ fs: 'base' }, '');
      history.pushState({ fs: 'guard' }, '');
      window.addEventListener('popstate', () => { this.back(); history.pushState({ fs: 'guard' }, ''); });
    }
  }

  async newGame(handle: string) {
    // a fresh seed for every career (randomness, not time); the calendar starts on day 0 of the game epoch
    const seed = Array.from(crypto.getRandomValues(new Uint32Array(2))).map((x) => x.toString(36)).join('');
    this.w = createWorld(`${seed}:${handle}`, GAME_EPOCH, handle);
    const now = this.w.now;
    this.hasSave = true;
    this.awayFrom = now;
    this.lastAway = 0;
    this.titleMode = false;
    this.stack = [];
    this.save(true);
    feedback('reward');
    this.render('push');
  }

  /** Continue from the title screen: catch up on the time away, then the menu (and the summary once). */
  async continueGame() {
    if (!this.w) return;
    this.titleMode = false;
    this.stack = [];
    // nothing happened while the app was closed: the world is exactly as it was left
    this.render('push');
  }

  /** Coming back to the app: nothing to compute, the calendar only moves when you sleep. */
  async onOpen() { if (!this.w) return; this.save(); this.render(); }

  /** Kept for old call sites: the calendar moves only by sleeping (engine/sleep.ts). */
  tick(_force = false) { /* round 5: no real-time ticking */ }

  save(immediate = false) {
    if (!this.w) return;
    clearTimeout(this.saveTimer);
    if (immediate) { void saveWorld(this.w); return; }
    this.saveTimer = window.setTimeout(() => { if (this.w) void saveWorld(this.w); }, 400);
  }
  flushSave() { if (this.w && !this.titleMode) void saveWorld(this.w); }

  async reset() { await clearSave(); this.w = null; this.hasSave = false; this.stack = []; this.titleMode = true; this.render('pop'); }

  // ---------------------------------------------------------------- navigation
  /** Kept for old call sites: "go to a tab" now means opening that page from the menu. */
  setTab(t: Tab) { this.stack = []; if (t !== 'home') this.stack.push({ kind: t }); this.render(t === 'home' ? 'pop' : 'push'); }
  push(kind: string, arg?: string) {
    const top = this.stack[this.stack.length - 1];
    if (top) top.scroll = window.scrollY; else this.rootScroll = window.scrollY;
    this.stack.push({ kind, arg });
    this.render('push');
  }
  rootScroll = 0;
  pop() {
    const v = this.stack.pop();
    if (v && this.views[v.kind]?.unmount) this.views[v.kind].unmount!(this);
    this.render('pop');
  }
  replaceTop(kind: string, arg?: string) { this.stack.pop(); this.push(kind, arg); }
  goMenu() { this.stack = []; this.render('pop'); }

  /** The one back: arrow, hardware button and browser back all come here. */
  back() {
    feedback('back');
    if (this.confirm) { this.confirm = null; this.render(); return; }
    if (this.catching) return;
    const m = this.w?.moments.find((x) => !x.seen);
    if (m && !this.stack.some((v) => v.kind === 'live')) { m.seen = true; this.render(); return; }
    const top = this.stack[this.stack.length - 1];
    if (top) {
      const v = this.views[top.kind];
      if (v?.onBack?.(this)) return;
      this.pop();
      return;
    }
    if (this.titleMode) return;
    // from the main menu: ask before leaving
    this.confirm = { text: 'Leave Five Stack? Your career is saved.', yes: 'Leave', no: 'Stay', act: 'leaveApp' };
    this.render();
  }

  async leaveApp() {
    this.confirm = null;
    this.flushSave();
    if (isNative()) { const { App: CapApp } = await import('@capacitor/app'); await CapApp.exitApp(); return; }
    this.titleMode = true; this.stack = []; this.render('pop');
  }

  render(dir: 'push' | 'pop' | 'none' = 'none') {
    if (this.mounted?.unmount && dir === 'none') this.mounted.unmount(this);
    this.mounted = null;
    const w = this.w;
    const top = this.stack[this.stack.length - 1];
    const kind = top ? top.kind : this.titleMode || !w ? 'title' : 'menu';
    const v = this.views[kind];
    let body = '';
    try { body = v ? v.render(this, top?.arg) : ''; } catch (err) { console.error(err); body = `${Menu.pageHead('Something broke')}<div class="panel dim">${esc(String(err))}</div>`; }
    const old = this.root.querySelector<HTMLElement>('.page.top-page');
    if (dir === 'none') captureRows(this.root);
    const pageHtml = `<div class="page top-page" data-view="${esc(kind)}"><div class="inner">${body}</div></div>`;
    const layer = this.catching ? Menu.catchingHtml(this) : this.confirm ? Menu.confirmHtml(this.confirm) : (w && !this.titleMode ? Overlays.layer(this) : '');
    const scrollY = window.scrollY;
    if (old && dir !== 'none') {
      old.remove();
      // re-inserting restarts CSS animations: the old page's entry animations must not replay
      old.querySelectorAll('.enter, .pop, .pulse').forEach((e) => e.classList.remove('enter', 'pop', 'pulse'));
      // pinned where it was on screen while it slides
      const inner = old.firstElementChild as HTMLElement | null;
      if (inner) inner.style.marginTop = `${-scrollY}px`;
    }
    this.root.innerHTML = pageHtml + layer;
    const page = this.root.querySelector<HTMLElement>('.page.top-page')!;
    // where to scroll: a page we come back to keeps its place, a new page starts at the top
    window.scrollTo(0, dir === 'pop' ? (top ? top.scroll ?? 0 : this.rootScroll) : dir === 'push' ? 0 : scrollY);
    if (old && dir !== 'none') {
      // the old page stays a moment for the transition, never in the way of input
      old.classList.remove('top-page');
      old.classList.add(dir === 'push' ? 'under' : 'leaving');
      old.setAttribute('aria-hidden', 'true');
      if (dir === 'push') { this.root.insertBefore(old, page); page.classList.add('slide-in'); }
      else { this.root.insertBefore(old, page.nextSibling); page.classList.add('reveal'); }
      const done = () => old.remove();
      old.addEventListener('animationend', done, { once: true });
      window.setTimeout(done, 400);
    }
    if (v?.mount) { v.mount(this, this.root, top?.arg); this.mounted = v; }
    afterRender(this.root, { entered: dir === 'push' });
    animateCountups(this.root);
  }

  async onClick(e: Event) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el) return;
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') { feedback('back'); const why = el.dataset.why; if (why) toast(why); return; }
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

  /** Every action answers at once: a tick, then the element shows it is working before any heavy work. */
  async act(act: string, arg: string, el: HTMLElement) {
    feedback(act === 'back' ? 'back' : 'tap');
    switch (act) {
      case 'tab': if (arg === 'home') this.goMenu(); else { this.stack = []; this.push(arg); } return;
      case 'back': this.back(); performance.mark('tap-response'); return;
      case 'menu': this.goMenu(); performance.mark('tap-response'); return;
      case 'open': { const [k, a] = arg.split('|'); this.push(k, a); performance.mark('tap-response'); return; }
      case 'confirmYes': { const c = this.confirm; this.confirm = null; if (c?.act === 'leaveApp') { void this.leaveApp(); return; } if (c) await this.act(c.act, '', el); return; }
      case 'confirmNo': this.confirm = null; this.render(); return;
      default: break;
    }
    // buttons show they are working; full-screen layers (moments, cards) just go
    const showBusy = el.matches('button, .menu-item, .li') && !el.closest('.moment, .sheet');
    if (showBusy) el.classList.add('busy');
    performance.mark('tap-response');
    // let the busy state paint before the work
    await nextPaint();
    const top = this.stack[this.stack.length - 1];
    const handlers = [Overlays.actions, top ? this.views[top.kind]?.actions : undefined, DayS.actions, HistS.actions, Menu.actions, Home.actions, Squad.actions, Scout.actions, OrgS.actions, ...Object.values(this.views).map((v) => v.actions)];
    try {
      for (const h of handlers) if (h && h[act]) { await h[act](this, arg, el); this.save(); return; }
      console.warn('no handler for', act);
    } finally { if (showBusy) el.classList.remove('busy'); }
  }

  /** Test hook: move the calendar on by engine time, playing your matches on Autopilot (as if you had slept through). */
  // tests only: key matches wait to be watched, the rest play
  devAdvance(ms: number) { if (!this.w) return; advance(this.w, this.w.now + ms, { present: true, holdKeyOnly: true }); this.save(true); this.render(); }
}

/** After the next paint; a timer backs up the frame so an action can never hang on a frame that does not come. */
export function nextPaint(): Promise<void> {
  return new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 50); });
}

export function hoursAway(_app: App): number { return 0; }
export function org(app: App) { return app.w ? userOrg(app.w) : null; }
