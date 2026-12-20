// The day (round 5): the agenda at the top of the menu, the Sleep button, sleeping until the next match, and the
// overnight screen. Nothing in the game moves without these.
import type { App, Screen } from '../app';
import { esc, icon, toast } from '../dom';
import { sleep, sleepUntil, today, ageLine, pendingToday, bringToMatch, type Overnight } from '../../engine/sleep';
import { playMatchRec } from '../../engine/game';
import { focusOf, FOCUS } from '../../engine/plan';
import { gamesLeft } from '../../engine/days';
import { pageHead } from './menu';
import { feedback } from '../feel';

let last: Overnight | null = null;

/** The day strip on the menu: age and season day, today's agenda (short), focus left, and Sleep. */
export function dayStrip(app: App): string {
  const w = app.w!;
  const items = today(w).filter((a) => a.kind !== 'ranked' || w.stage !== 'owner').slice(0, 3);
  const f = Math.round(focusOf(w));
  const left = gamesLeft(f);
  const pend = pendingToday(w);
  return `<div class="day-strip" data-testid="day-strip">
    <div class="ds-top"><span class="dim" data-testid="age-line">${esc(ageLine(w))}</span></div>
    <div class="ds-items">${items.map((a) => `<div class="ds-item ${a.urgent ? 'urgent' : ''}">${esc(a.text)}</div>`).join('') || '<div class="ds-item dim">Nothing on today.</div>'}</div>
    <div class="ds-bar"><span class="dim">Focus ${f}${left ? ` · about ${left} game${left === 1 ? '' : 's'} or drill block${left === 1 ? '' : 's'} left` : ' · past the tired line'}</span>
      <span class="ds-btns"><button class="btn small" data-act="sleepUntil" data-testid="sleep-until" ${pend ? 'disabled data-why="Play today\u2019s match first"' : ''}>${icon('skip', 'ic s')}To next match</button><button class="btn small primary" data-act="sleep" data-testid="sleep">${icon('moon', 'ic s')}Sleep</button></span></div>
  </div>`;
}

/** Sleep from anywhere (also the tests' hook): a match waiting today is played on Autopilot first. */
export function sleepNights(app: App): Overnight | null {
  const w = app.w!;
  // every match of yours today, in order (a later round can only be drawn once the earlier one is played)
  for (let p = pendingToday(w), n = 0; p && n < 8; p = pendingToday(w), n++) { bringToMatch(w, p); playMatchRec(w, p, {}); }
  const r = sleep(w);
  return 'blocked' in r ? null : r;
}

const overnightView: Screen = {
  render(app) {
    const r = last;
    if (!r) return `${pageHead('Overnight')}<div class="panel dim">Nothing yet.</div>`;
    const w = app.w!;
    return `${pageHead(r.nights > 1 ? `${r.nights} nights` : 'Overnight')}
      <div class="panel" data-testid="overnight"><div class="dim" style="font-size:12px">${esc(ageLine(w))}</div>
        <div class="row between mt"><span>You wake with</span><b class="num ${r.focus < FOCUS.max ? 'coral' : 'lime'}">${r.focus} focus</b></div>
        ${r.shortNight ? '<div class="why-off">You went to bed far past the tired line: a short night.</div>' : ''}
        ${r.stopped ? `<div class="pill mt">${esc(r.stopped)}</div>` : ''}
        ${r.moves.map((m) => `<div class="mt" style="font-size:13px">${esc(m)}</div>`).join('')}</div>
      ${r.news.length ? `<div class="panel"><h2><span>Overnight</span></h2><div class="list">${r.news.map((f) => `<div class="li"><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('')}</div></div>` : ''}
      <div class="panel"><h2><span>Today</span></h2>${r.today.map((a) => `<div class="ds-item ${a.urgent ? 'urgent' : ''}">${esc(a.text)}</div>`).join('') || '<div class="dim">Nothing on today.</div>'}</div>
      <button class="btn primary wide" data-act="menu" data-testid="overnight-done">To the day</button>`;
  },
};

export const actions: Screen['actions'] = {
  sleep: (app) => {
    const w = app.w!;
    const p = pendingToday(w);
    if (p) { app.confirm = { text: 'You have a match today. Play it on Autopilot, then sleep?', yes: 'Autopilot, then sleep', no: 'Not yet', act: 'sleepAfterMatch' }; app.render(); return; }
    const r = sleep(w);
    if ('blocked' in r) return;
    last = r; feedback('confirm'); app.save(true); app.stack = [{ kind: 'overnight' }]; app.render('push');
  },
  sleepAfterMatch: (app) => { const r = sleepNights(app); if (!r) return; last = r; app.save(true); app.stack = [{ kind: 'overnight' }]; app.render('push'); },
  sleepUntil: (app) => {
    const w = app.w!;
    const r = sleepUntil(w, 'match');
    if ('blocked' in r) { toast('Play today\u2019s match first.'); return; }
    last = r; feedback('confirm'); app.save(true); app.stack = [{ kind: 'overnight' }]; app.render('push');
  },
};
export const VIEWS: Record<string, Screen> = { overnight: { ...overnightView, actions } };
