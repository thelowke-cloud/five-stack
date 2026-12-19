// Home: solo-queue dashboard in stage 1, the org dashboard after that.
import type { App, Screen } from '../app';
import { esc, icon, money, num, dur, ago, mono, sparkline, toast } from '../dom';
import { userOrg, userPlayer, nextUserMatch, tierLabel, involvesUser } from '../../engine/game';
import { rankName, IMMORTAL3_RR, overall } from '../../engine/player';
import { playRanked, playPug, startTraining, DRILLS, canFormTeam, FORM_RR, attendTryout, nextEnergyAt, regenEnergy, formTeam } from '../../engine/solo';
import { PACING } from '../../engine/pacing';
import { sortTable } from '../../engine/comps';
import { studyOpponent } from '../../engine/roster';
import { statBars, winChance, weekLabel, orgTier, oppOf, cap } from '../helpers';
import type { StatKey } from '../../engine/types';

export function feedHtml(app: App, n = 3): string {
  const w = app.w!;
  const relevant = w.feed.filter((f) => f.important || ['rankedWin', 'rankedLoss', 'trainDone', 'contactAdded', 'scoutFound', 'rivalWin', 'rivalLoss', 'rivalSigns', 'rivalWatching', 'pugPlayed', 'patch', 'transfer'].includes(f.key));
  const items = relevant.slice(-n).reverse();
  const away = app.lastAway > 20 * 60_000;
  const since = items.filter((f) => f.at >= app.awayFrom).length;
  return `<div class="panel feed"><h2><span>${away ? 'While you were away' : 'Latest'}</span>${away && since ? `<span class="pill">${since} new</span>` : ''}</h2><div class="list">${items.map((f) => `<div class="li"><span class="when">${ago(app.now() - f.at)}</span><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('') || '<div class="dim">Nothing yet.</div>'}</div>${relevant.length > n ? `<button class="btn ghost small wide mt" data-act="open" data-arg="feed">All news</button>` : ''}</div>`;
}

function rrBar(rr: number): string {
  const into = rr % 100;
  return `<div class="bar" style="margin-top:6px"><i style="width:${rr >= 2400 ? 100 : into}%"></i></div>`;
}

function soloHome(app: App): string {
  const w = app.w!; const me = userPlayer(w); const s = w.solo; const now = app.now();
  regenEnergy(w, now);
  const training = s.trainingStat && s.trainingUntil > now;
  const contactsOk = s.contacts.filter((id) => w.players[id] && !w.players[id].contract).length;
  const last = s.lastMatchId ? w.details[s.lastMatchId] : null;
  const lastH = s.history[s.history.length - 1];
  return `<div class="top"><div><h1>${esc(me.handle)}</h1><div class="sub">Solo queue · ${weekLabel(w)}</div></div><div class="money"><div class="rank">${esc(s.placementsLeft > 0 ? 'Unranked' : rankName(me.rr))}</div><div class="fans">${s.placementsLeft > 0 ? `${s.placementsLeft} placement${s.placementsLeft > 1 ? 's' : ''} left` : `${me.rr % 100} RR`}</div></div></div>
  <div class="screen">
    <div class="panel"><div class="row between"><div class="row">${mono(me.handle, '#C8F250', true)}<div><div style="font-weight:600">${esc(me.handle)}</div><div class="dim" style="font-size:12px">Peak ${esc(rankName(me.peakRr))} · ${Math.round(overall(me.stats))} overall</div></div></div>${sparkline(me.formHistory.slice(-10), 80, 26, '#C8F250', 1)}</div>
      ${rrBar(me.rr)}
      <div style="margin-top:8px">${statBars(me, { gains: (app as App & { gains?: Partial<Record<StatKey, number>> }).gains })}</div>
    </div>
    <div class="panel"><h2><span>Energy</span><span class="dim">${s.energy >= PACING.energyMax ? 'full' : `+1 in ${dur(nextEnergyAt(w) - now)}`}</span></h2>
      <div class="energy">${Array.from({ length: PACING.energyMax }, (_, i) => `<i class="${i < s.energy ? 'on' : ''}"></i>`).join('')}</div>
      <div class="btns mt"><button class="btn primary" data-act="ranked" ${s.energy < 1 ? 'disabled' : ''}>${icon('play', 'ic s')}Play ranked</button><button class="btn" data-act="pug" ${s.energy < 1 ? 'disabled' : ''}>Pick-up game</button></div>
      ${lastH ? `<div class="row between mt"><span class="dim" style="font-size:13px">Last: <span class="${lastH.win ? 'lime' : 'coral'}">${lastH.win ? 'Win' : 'Loss'}</span> on ${esc(cap(lastH.map))}, ${lastH.k}/${lastH.d}/${lastH.a}, ${lastH.rrDelta >= 0 ? '+' : '\u2212'}${Math.abs(lastH.rrDelta)} RR</span>${last ? `<button class="btn small" data-act="watchDetail" data-arg="${s.lastMatchId}">${icon('film', 'ic s')}Watch</button>` : ''}</div>` : ''}
    </div>
    <div class="panel"><h2><span>Training</span>${training ? `<span class="dim">${dur(s.trainingUntil - now)} left</span>` : ''}</h2>
      ${training ? `<div class="row">${icon('dumbbell')}<div><div>${esc(DRILLS[s.trainingStat!].name)}</div><div class="dim" style="font-size:12px">${esc(DRILLS[s.trainingStat!].note)}</div></div></div>` :
        `<div class="grid2">${(Object.keys(DRILLS) as StatKey[]).map((k) => `<button class="btn small" data-act="train" data-arg="${k}">${esc(DRILLS[k].name)}</button>`).join('')}</div>`}
    </div>
    ${s.tryoutOffers.length ? `<div class="panel"><h2><span>Tryout</span></h2>${s.tryoutOffers.map((id) => `<div class="row between"><div class="row">${mono(w.orgs[id].name, w.orgs[id].color)}<div><div>${esc(w.orgs[id].name)}</div><div class="dim" style="font-size:12px">${esc(tierLabel(w.orgs[id].tier))} ladder team</div></div></div><button class="btn small primary" data-act="tryout" data-arg="${id}">Go</button></div>`).join('')}</div>` : ''}
    <div class="panel"><h2><span>Form a team</span><span class="dim">${contactsOk}/${PACING.contactsToForm} contacts</span></h2>
      <div class="prog">${icon('users', 'ic s')} Meet people in ranked, pick-up games and tryouts.</div>
      <div class="prog mt">${icon('star', 'ic s')} Reach ${rankName(FORM_RR)} to register a team${me.peakRr >= FORM_RR ? ' <span class="lime">· done</span>' : ''}.</div>
      <div class="prog mt">${icon('bolt', 'ic s')} Immortal 3 unlocks Contender and Invite${me.peakRr >= IMMORTAL3_RR ? ' <span class="lime">· done</span>' : ''}.</div>
      <button class="btn ${canFormTeam(w) ? 'primary' : ''} wide mt" data-act="open" data-arg="formTeam" ${canFormTeam(w) ? '' : 'disabled'}>Form your team</button>
    </div>
    ${feedHtml(app)}
  </div>`;
}

function teamHome(app: App): string {
  const w = app.w!; const o = userOrg(w)!; const now = app.now();
  const m = nextUserMatch(w);
  let next = `<div class="panel"><h2><span>Next match</span></h2><div class="dim">No fixture yet. The next split starts soon.</div></div>`;
  if (m) {
    const oppId = oppOf(w, m); const opp = w.orgs[oppId]; const c = w.comps[m.compId];
    const pc = winChance(w, m, o.id);
    const ready = m.at <= now;
    const studied = w.studied[m.id] ?? 0;
    next = `<div class="panel next" data-testid="next-match"><h2><span>${esc(c?.name ?? '')} · ${esc(m.label)}</span><span class="dim">bo${m.bo}${m.map ? ` · ${esc(cap(m.map))}` : ''}</span></h2>
      <div class="vs"><div class="team">${mono(o.name, '#C8F250')}<span>${esc(o.tag)}</span></div><div class="countdown">${ready ? (m.key ? 'Ready' : 'Live') : dur(m.at - now)}</div><div class="team">${esc(opp?.tag ?? '?')}${opp ? mono(opp.name, opp.color) : ''}</div></div>
      <div><div class="row between dim" style="font-size:12px;margin-bottom:4px"><span>Win chance ${Math.round(pc * 100)}%</span><span>${esc(opp?.name ?? '')}${opp?.isRival ? ' · rival' : ''}</span></div><div class="wcbar"><i style="width:${pc * 100}%"></i><i style="width:${(1 - pc) * 100}%"></i></div></div>
      ${ready && m.key ? `<div class="btns"><button class="btn primary" data-act="watchMatch" data-arg="${m.id}">${icon('play', 'ic s')}Watch live</button><button class="btn" data-act="instantMatch" data-arg="${m.id}">Result only</button></div>` :
        `<div class="btns"><button class="btn" data-act="tab" data-arg="squad">Set lineup</button><button class="btn" data-act="study" data-arg="${m.id}">${studied ? `Studied ${Math.round(studied * 100)}%` : 'Study them'}</button></div>`}
      ${m.key && !ready ? `<div class="dim" style="font-size:12px">${icon('clock', 'ic s')} Playoff match: it waits up to 12 h for you to watch.</div>` : ''}
    </div>`;
  }
  // division table: five rows around you, promotion line drawn
  const comp = Object.values(w.comps).filter((c) => !c.done && c.format === 'league' && c.teams.includes(o.id)).sort((a, b) => b.startWeek - a.startWeek)[0];
  let table = '';
  if (comp?.table) {
    const rows = sortTable(Object.values(comp.table));
    const me = rows.findIndex((r) => r.org === o.id);
    const lo = Math.max(0, Math.min(rows.length - 5, me - 2));
    const line = comp.kind === 'ladder' ? 4 : 3;
    table = `<div class="panel"><h2><span>${esc(comp.name)}</span><button class="btn ghost small" data-act="open" data-arg="comp|${comp.id}">Full</button></h2><table class="table"><tr><th>#</th><th>Team</th><th class="n">P</th><th class="n">W</th><th class="n">Pts</th></tr>${rows.slice(lo, lo + 5).map((r, i) => `<tr class="${r.org === o.id ? 'me' : ''} ${w.orgs[r.org]?.isRival ? 'rival' : ''} ${lo + i === line - 1 ? 'promo' : ''}"><td class="num">${lo + i + 1}</td><td>${esc(w.orgs[r.org]?.name ?? '?')}</td><td class="n">${r.p}</td><td class="n">${r.w}</td><td class="n">${r.pts}</td></tr>`).join('')}</table><div class="lane-label">${comp.kind === 'ladder' ? 'Top four make the playoff. Only the playoff winner goes up.' : 'Top three earn qualifier spots. Bottom two go down.'}</div></div>`;
  }
  const me = userPlayer(w);
  const captain = w.stage === 'captain' ? `<div class="panel"><h2><span>Your ranked</span><span class="rank">${esc(rankName(me.rr))}</span></h2>${me.peakRr < IMMORTAL3_RR ? `<div class="dim" style="font-size:12px">Contender needs Immortal 3 or a top Elite finish.</div>` : ''}<div class="row between mt"><div class="energy">${Array.from({ length: PACING.energyMax }, (_, i) => `<i class="${i < w.solo.energy ? 'on' : ''}"></i>`).join('')}</div><button class="btn small" data-act="ranked" ${w.solo.energy < 1 ? 'disabled' : ''}>Play ranked</button></div></div>` : '';
  const held = Object.values(w.matches).filter((x) => !x.played && involvesUser(w, x) && x.key && x.at <= now && x.id !== m?.id);
  const lastM = Object.values(w.matches).filter((x) => x.played && involvesUser(w, x) && x.detail && w.details[x.detail]).sort((a, b) => b.at - a.at)[0];
  const lastHtml = lastM ? (() => { const d = w.details[lastM.detail!]; const won = d.winner === 0; const opp = w.orgs[d.vs]; return `<div class="panel" data-testid="last-match"><h2><span>Last match</span><span class="${won ? 'lime' : 'coral'}">${won ? 'Win' : 'Loss'} ${d.mapScore.join('-')}</span></h2><div class="row between"><span class="dim" style="font-size:13px">${esc(opp?.name ?? '')} · ${esc(d.compName)}</span><div class="row"><button class="btn small" data-act="watchDetail" data-arg="${lastM.detail}">${icon('film', 'ic s')}Replay</button><button class="btn small" data-act="open" data-arg="result|${lastM.detail}">Result</button></div></div></div>`; })() : '';
  return `<div class="top"><div><h1>${esc(o.name)}</h1><div class="sub">${esc(orgTier(w, o.id))} · ${weekLabel(w)}</div></div><div class="money"><div>${money(o.money)}</div><div class="fans">${num(o.fans)} fans</div></div></div>
  <div class="screen">${next}${lastHtml}${held.map((x) => `<div class="panel"><div class="row between"><span>${esc(w.comps[x.compId]?.name ?? '')} · ${esc(x.label)} is waiting</span><button class="btn small primary" data-act="watchMatch" data-arg="${x.id}">Watch</button></div></div>`).join('')}${table}${captain}${feedHtml(app)}</div>`;
}

export function render(app: App): string { return app.w!.stage === 'solo' ? soloHome(app) : teamHome(app); }

export const actions: Screen['actions'] = {
  ranked: (app) => {
    const r = playRanked(app.w!, app.now());
    if (!r) { toast('Out of energy.'); return; }
    app.render();
    app.push('live', `detail:${r.matchId}`);
  },
  pug: (app) => { const r = playPug(app.w!, app.now()); if (!r) { toast('Out of energy.'); return; } toast(`PUG ${r.win ? 'won' : 'lost'}${r.contact ? `. ${app.w!.players[r.contact].handle} added you.` : '.'}`); app.render(); },
  train: (app, k) => { if (startTraining(app.w!, k as StatKey, app.now())) toast(`${DRILLS[k as StatKey].name}: back in ${dur(PACING.trainingMs)}.`); app.render(); },
  tryout: (app, id) => { const pid = attendTryout(app.w!, id, app.now()); toast(pid ? `${app.w!.players[pid].handle} has your number now.` : 'Nobody to meet.'); app.render(); },
  study: (app, id) => { const v = studyOpponent(app.w!, id); toast(`Studied: ${Math.round(v * 100)}%. Their habits are in the playbook.`); app.render(); },
  watchDetail: (app, id) => app.push('live', `detail:${id}`),
  watchMatch: (app, id) => app.push('live', `match:${id}`),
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
      <button class="btn primary wide" data-act="confirmTeam" ${picks.length === 4 ? '' : 'disabled'}>Register in Open</button>`;
  },
  actions: {
    pickContact: (app, id) => { const a = app as App & { teamPicks?: string[] }; const p = a.teamPicks ?? []; a.teamPicks = p.includes(id) ? p.filter((x) => x !== id) : p.length < 4 ? [...p, id] : p; app.render(); },
    confirmTeam: (app) => {
      const a = app as App & { teamPicks?: string[] };
      const name = (app.root.querySelector('#orgName') as HTMLInputElement)?.value ?? '';
      const tag = (app.root.querySelector('#orgTag') as HTMLInputElement)?.value ?? '';
      const o = formTeam(app.w!, name, tag, a.teamPicks ?? [], app.now());
      if (o) { a.teamPicks = []; app.stack = []; app.tab = 'home'; app.render(); }
    },
  },
};
const feedView: Screen = {
  render(app) {
    const w = app.w!;
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>News</h1></div><div class="panel feed"><div class="list">${w.feed.slice(-80).reverse().map((f) => `<div class="li"><span class="when">${ago(app.now() - f.at)}</span><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('')}</div></div>`;
  },
};
export const VIEWS: Record<string, Screen> = { formTeam: formTeamView, feed: feedView };
