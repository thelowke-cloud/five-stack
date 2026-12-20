// Home: solo-queue dashboard in stage 1, the org dashboard after that.
import { bringToMatch } from '../../engine/sleep';
import type { App, Screen } from '../app';
import { esc, icon, money, num, dur, ago, mono, sparkline, toast, off } from '../dom';
import { userOrg, userPlayer, nextUserMatch, tierLabel, involvesUser } from '../../engine/game';
import { rankName, IMMORTAL3_RR, overall } from '../../engine/player';
import { playPug, drill, DRILLS, attendTryout, formTeam, currentPlan } from '../../engine/solo';
import { takeBreak } from '../../engine/plan';
import { queueRanked, resetDraft } from './plan';
import { STAT_LABEL } from '../../engine/types';
import { PACING } from '../../engine/pacing';
import { sortTable } from '../../engine/comps';
import { statBars, winChance, weekLabel, orgTier, oppOf, cap } from '../helpers';
import type { StatKey } from '../../engine/types';
import { runMatch } from '../simClient';
import { preloadMatch } from './live';
import { userMatchArgs, playMatchRec } from '../../engine/game';
import type { World } from '../../engine/world';
import { prepPanel, prepActions } from './tactics';
import { feedback } from '../feel';
import { trackPanel, idlePanel, climbActions } from './climb';

/** Feed items worth a player's attention (what News counts as unread). */
export function relevantFeed(w: World) { return w.feed.filter((f) => f.important || ['rankedWin', 'rankedLoss', 'trainDone', 'contactAdded', 'scoutFound', 'rivalWin', 'rivalLoss', 'rivalSigns', 'rivalWatching', 'pugPlayed', 'patch', 'transfer', 'recordBroken', 'recordSet', 'awards', 'formerWin', 'formerLoss'].includes(f.key)); }

export function feedHtml(app: App, n = 3): string {
  const w = app.w!;
  const relevant = relevantFeed(w);
  const items = relevant.slice(-n).reverse();
  const away = app.lastAway > 20 * 60_000;
  const since = items.filter((f) => f.at >= app.awayFrom).length;
  return `<div class="panel feed"><h2><span>${away ? 'While you were away' : 'Latest'}</span>${away && since ? `<span class="pill">${since} new</span>` : ''}</h2><div class="list">${items.map((f) => `<div class="li"><span class="when">${ago(app.now() - f.at)}</span><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('') || '<div class="dim">Nothing yet.</div>'}</div>${relevant.length > n ? `<button class="btn ghost small wide mt" data-act="open" data-arg="feed">All news</button>` : ''}</div>`;
}

export const actions: Screen['actions'] = {
  ranked: (app) => { resetDraft(); app.push('plan'); },
  /** One tap: the same plan, map and mode as last time. */
  rankedAgain: async (app) => {
    const s = app.w!.solo;
    // round 5b: the style used last (a custom card plays its saved plan); the agent is picked for you
    const style = s.style && s.style !== 'custom' ? s.style : undefined;
    await queueRanked(app, { style, plan: style ? undefined : { ...(s.custom?.plan ?? currentPlan(app.w!)) }, played: s.autoplay === false });
  },
  takeBreak: (app) => { const n = takeBreak(app.w!, app.now()); toast(n >= 4 ? `A break. Focus +${n}.` : `Another break. Only +${n} this time: only sleep really brings focus back.`); app.render(); },
  weekFocus: (app, k) => { app.w!.solo.weekFocus = k as StatKey; toast(`${STAT_LABEL[k as StatKey]} is this week\u2019s focus.`); app.render(); },
  instantMatch: async (app, id) => {
    const w = app.w!; const m = w.matches[id];
    if (!m || m.played) return;
    bringToMatch(w, m);
    const { sa, sb, ctx } = userMatchArgs(w, m);
    const res = await runMatch(sa, sb, ctx);
    playMatchRec(w, m, { result: res });
    app.save(true);
    if (m.detail) app.push('result', m.detail); else app.render();
  },
  pug: (app) => { const r = playPug(app.w!, app.now()); if (!r) return; toast(`PUG ${r.win ? 'won' : 'lost'}${r.contact ? `. ${app.w!.players[r.contact].handle} added you.` : '.'}`); app.render(); },
  train: (app, k) => {
    const r = drill(app.w!, k as StatKey, app.now());
    const a = app as App & { gains?: Partial<Record<StatKey, number>> };
    a.gains = { [r.stat]: r.gain };
    feedback(r.gain >= 0.3 ? 'reward' : 'confirm');
    toast(`${DRILLS[r.stat].name}: ${STAT_LABEL[r.stat]} +${r.gain.toFixed(2)}${r.why ? ` (${r.why})` : ''}${r.focus ? `. Focus +${r.focus}` : ''}.`);
    app.save(); app.render();
  },
  tryout: (app, id) => { const pid = attendTryout(app.w!, id, app.now()); toast(pid ? `${app.w!.players[pid].handle} has your number now.` : 'Nobody to meet.'); app.render(); },
  ...prepActions,
  ...climbActions,
  watchDetail: (app, id) => app.push('live', `detail:${id}`),
  watchMatch: async (app, id) => { const m = app.w!.matches[id]; if (m) bringToMatch(app.w!, m); await preloadMatch(app, id); app.push('live', `match:${id}`); },
};

// ---------------------------------------------------------------- form a team, feed
const formTeamView: Screen = {
  render(app) {
    const w = app.w!;
    const picks: string[] = (app as App & { teamPicks?: string[] }).teamPicks ?? [];
    const contacts = w.solo.contacts.map((id) => w.players[id]).filter((p) => p && !p.contract && !p.retired);
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Form your team</h1></div>
      <div class="panel"><input id="orgName" class="text" maxlength="20" placeholder="Team name" /><input id="orgTag" class="text mt" maxlength="4" placeholder="Tag (2 to 4 letters)" /></div>
      <div class="panel"><h2><span>Pick four</span><span class="dim">${picks.length}/4</span></h2><div class="list">${contacts.map((p) => `<div class="li" data-act="pickContact" data-arg="${p.id}">${mono(p.handle, picks.includes(p.id) ? '#C8F250' : '#3A4250')}<div class="main"><div class="t">${esc(p.handle)}</div><div class="s">${cap(p.role)} · ${esc(rankName(p.rr))} · aim ${Math.round(p.stats.aim)} · comms ${Math.round(p.stats.comms)}</div></div><span class="num">${Math.round(overall(p.stats))}</span></div>`).join('')}</div></div>
      <button class="btn primary wide" data-act="confirmTeam" ${off(picks.length !== 4, `Pick ${4 - picks.length} more`)}>Register in Open</button>`;
  },
  actions: {
    pickContact: (app, id) => { const a = app as App & { teamPicks?: string[] }; const p = a.teamPicks ?? []; a.teamPicks = p.includes(id) ? p.filter((x) => x !== id) : p.length < 4 ? [...p, id] : p; app.render(); },
    confirmTeam: (app) => {
      const a = app as App & { teamPicks?: string[] };
      const name = (app.root.querySelector('#orgName') as HTMLInputElement)?.value ?? '';
      const tag = (app.root.querySelector('#orgTag') as HTMLInputElement)?.value ?? '';
      const o = formTeam(app.w!, name, tag, a.teamPicks ?? [], app.now());
      if (o) { a.teamPicks = []; app.stack = []; feedback('reward'); app.render('push'); }
    },
  },
};
export const VIEWS: Record<string, Screen> = { formTeam: formTeamView };
