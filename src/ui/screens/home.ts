// Home: solo-queue dashboard in stage 1, the org dashboard after that.
import type { App, Screen } from '../app';
import { esc, icon, money, num, dur, ago, mono, sparkline, toast, off } from '../dom';
import { userOrg, userPlayer, nextUserMatch, tierLabel, involvesUser } from '../../engine/game';
import { rankName, IMMORTAL3_RR, overall } from '../../engine/player';
import { playRanked, playPug, startTraining, DRILLS, canFormTeam, FORM_RR, attendTryout, nextEnergyAt, regenEnergy, formTeam } from '../../engine/solo';
import { PACING } from '../../engine/pacing';
import { sortTable } from '../../engine/comps';
import { statBars, winChance, weekLabel, orgTier, oppOf, cap } from '../helpers';
import type { StatKey } from '../../engine/types';
import { runMatch } from '../simClient';
import { preloadMatch } from './live';
import { prepareRanked } from '../../engine/solo';
import { userMatchArgs, playMatchRec } from '../../engine/game';
import type { World } from '../../engine/world';
import { prepPanel, prepActions } from './tactics';
import { feedback } from '../feel';
import { trackPanel, idlePanel, climbActions } from './climb';

/** Feed items worth a player's attention (what News counts as unread). */
export function relevantFeed(w: World) { return w.feed.filter((f) => f.important || ['rankedWin', 'rankedLoss', 'trainDone', 'contactAdded', 'scoutFound', 'rivalWin', 'rivalLoss', 'rivalSigns', 'rivalWatching', 'pugPlayed', 'patch', 'transfer'].includes(f.key)); }

export function feedHtml(app: App, n = 3): string {
  const w = app.w!;
  const relevant = relevantFeed(w);
  const items = relevant.slice(-n).reverse();
  const away = app.lastAway > 20 * 60_000;
  const since = items.filter((f) => f.at >= app.awayFrom).length;
  return `<div class="panel feed"><h2><span>${away ? 'While you were away' : 'Latest'}</span>${away && since ? `<span class="pill">${since} new</span>` : ''}</h2><div class="list">${items.map((f) => `<div class="li"><span class="when">${ago(app.now() - f.at)}</span><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('') || '<div class="dim">Nothing yet.</div>'}</div>${relevant.length > n ? `<button class="btn ghost small wide mt" data-act="open" data-arg="feed">All news</button>` : ''}</div>`;
}

export const actions: Screen['actions'] = {
  ranked: async (app) => {
    // set up the lobby here, simulate the match in the worker, apply the result here
    const prep = prepareRanked(app.w!, app.now());
    if (!prep) { toast('Out of energy.'); return; }
    const res = await runMatch(prep.A, prep.B, prep.ctx);
    const r = prep.finish(res);
    app.save();
    app.push('live', `detail:${r.matchId}`);
  },
  instantMatch: async (app, id) => {
    const w = app.w!; const m = w.matches[id];
    if (!m || m.played) return;
    const { sa, sb, ctx } = userMatchArgs(w, m);
    const res = await runMatch(sa, sb, ctx);
    playMatchRec(w, m, { result: res });
    app.save(true);
    if (m.detail) app.push('result', m.detail); else app.render();
  },
  pug: (app) => { const r = playPug(app.w!, app.now()); if (!r) { toast('Out of energy.'); return; } toast(`PUG ${r.win ? 'won' : 'lost'}${r.contact ? `. ${app.w!.players[r.contact].handle} added you.` : '.'}`); app.render(); },
  train: (app, k) => { if (startTraining(app.w!, k as StatKey, app.now())) toast(`${DRILLS[k as StatKey].name}: back in ${dur(PACING.trainingMs)}.`); app.render(); },
  tryout: (app, id) => { const pid = attendTryout(app.w!, id, app.now()); toast(pid ? `${app.w!.players[pid].handle} has your number now.` : 'Nobody to meet.'); app.render(); },
  ...prepActions,
  ...climbActions,
  watchDetail: (app, id) => app.push('live', `detail:${id}`),
  watchMatch: async (app, id) => { await preloadMatch(app, id); app.push('live', `match:${id}`); },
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
