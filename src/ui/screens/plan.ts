// Before a ranked game (round 5b): one choice, a play style, then Autopilot or Play it. The agent, the map, the
// warm-up and the sites are automatic; Details holds the individual options. Also the reaction drill and the review.
import type { App, Screen } from '../app';
import { esc, icon, toast, off } from '../dom';
import { userPlayer } from '../../engine/game';
import { prepareRanked, finishRanked, reactionResult, reviewOptions, applyReview, lobbyInfo, REACT_TEST, type RankedOpts } from '../../engine/solo';
import { PLAY_STYLES, STYLE_ORDER, styleToPlan, styleOpen, suggestStyle, agentFor, type PlayStyleId } from '../../engine/styles';
import { reactOf } from '../../engine/player';
import { JOBS_FOR_ROLE, MOVE_NAME, MOVE_HOW, JOB_NAME, JOB_HOW, RISK_NAME, PRIORITY_NAME, MONEY_NAME, focusOf, focusWord, planLabel, focusPenalty, tiltChance, FOCUS, type MatchPlan, type Job } from '../../engine/plan';
import { AGENTS, agentsForRole } from '../../engine/agents';
import { MAP_IDS } from '../../engine/maps/maps';
import { isOpen, lockReason, nextUnlocks } from '../../engine/unlocks';
import { STAT_LABEL } from '../../engine/types';
import { runMatch } from '../simClient';
import { pageHead } from './menu';
import { startRankedLive } from './live';
import { cap } from '../helpers';
import { feedback } from '../feel';

// ---------------------------------------------------------------- the draft (what the page is set to)
// Round 5b: one choice before a game. The page is the lobby line, the play-style cards, a closed Details row, and the
// two buttons. A style only fills the plan's fields (styles.ts); Details edits them one by one, which makes a Custom card.
type Sel = PlayStyleId | 'custom' | 'edited';
interface Draft { sel: Sel; edit: MatchPlan | null; agent: string }
let draft: Draft | null = null;
let sheet: 'details' | string | null = null;
function suggested(app: App): PlayStyleId {
  const w = app.w!; const L = lobbyInfo(w);
  return suggestStyle(L ? L.aimGap : null, L?.map, (id) => styleOpen(w, id, isOpen));
}
function getDraft(app: App): Draft {
  if (!draft) {
    const w = app.w!; const s = w.solo;
    // the first time, the suggestion is preselected; after that, the style used last
    const last = s.style === 'custom' && s.custom ? 'custom' : s.style && s.style !== 'custom' && styleOpen(w, s.style, isOpen) ? s.style : null;
    draft = { sel: last ?? suggested(app), edit: null, agent: '' };
  }
  return draft;
}
export function resetDraft() { draft = null; sheet = null; }
/** The plan the page is set to now (sites per the lobby's map). */
function draftPlan(app: App, d: Draft): MatchPlan {
  const w = app.w!; const map = lobbyInfo(w)?.map;
  if (d.sel === 'edited' && d.edit) return d.edit;
  if (d.sel === 'custom' && w.solo.custom) return { ...w.solo.custom.plan };
  return styleToPlan(d.sel === 'custom' || d.sel === 'edited' ? 'team' : d.sel, { map });
}

/** One row of choices. Locked rows say what opens them. (The half-time sheet in the live view uses these.) */
function seg(label: string, key: string, opts: { v: string; name: string }[], cur: string, lockId?: string, app?: App, sub = ''): string {
  const locked = lockId && app && !isOpen(app.w!, lockId);
  return `<div class="plan-row${locked ? ' locked' : ''}"><div class="pr-head"><span>${esc(label)}</span>${locked ? `<span class="dim">${icon('lock', 'ic s')}</span>` : ''}</div>
    ${locked ? `<div class="why-off">${esc(lockReason(app!.w!, lockId!))}</div>` : `<div class="seg wrap">${opts.map((o) => `<button class="${o.v === cur ? 'on' : ''}" data-act="planSet" data-arg="${key}|${o.v}" data-testid="plan-${key}-${o.v || 'any'}">${esc(o.name)}</button>`).join('')}</div>${sub ? `<div class="pr-sub">${sub}</div>` : ''}`}</div>`;
}
/** The plan rows (the half-time sheet). */
export function planRows(app: App, p: MatchPlan, prefix = 'plan'): string {
  const jobs: Job[] = ['entry', 'trade', 'anchor', 'lurker', 'support'];
  const k = (x: string) => (prefix === 'plan' ? x : `${prefix}.${x}`);
  return seg('Job', k('job'), jobs.map((j) => ({ v: j, name: JOB_NAME[j] })), p.job, undefined, app, esc(JOB_HOW[p.job]))
    + seg('Risk', k('risk'), (['safe', 'normal', 'aggressive'] as const).map((r) => ({ v: r, name: RISK_NAME[r] })), p.risk, undefined, app)
    + seg('Priority', k('priority'), (['kills', 'round', 'team'] as const).map((r) => ({ v: r, name: PRIORITY_NAME[r] })), p.priority, undefined, app)
    + seg('Money', k('money'), (['follow', 'force', 'save'] as const).map((r) => ({ v: r, name: MONEY_NAME[r] })), p.money, undefined, app);
}
export function setPlanField(p: MatchPlan, field: string, v: string) {
  const x = p as unknown as Record<string, string | null | undefined>;
  if (field === 'move') { if (v) x.move = v; else delete x.move; return; }
  x[field] = (field === 'siteAtk' || field === 'siteDef') && !v ? null : v;
}

// ---------------------------------------------------------------- the cards (also the team-match plan page)
export interface CardOpts { sel: Sel; suggested?: PlayStyleId; agent?: string; act: string; custom?: { name: string; plan: MatchPlan } | null; edited?: MatchPlan | null; open: (id: PlayStyleId) => boolean; jobNote?: (id: PlayStyleId) => string }
const TRAINS_JOB: Record<Job, string> = { entry: 'Trains aim', trade: 'Trains comms', anchor: 'Trains consistency', lurker: 'Trains game sense', support: 'Trains utility' };
export function styleCards(o: CardOpts): string {
  const ids = STYLE_ORDER.filter((id) => o.open(id));
  const card = (id: string, name: string, what: string, trains: string, extra = '') => {
    const on = o.sel === id;
    return `<button class="style-card${on ? ' on' : ''}" data-act="${o.act}" data-arg="${id}" data-testid="style-${id}" aria-pressed="${on}">
      <span class="sc-top"><b>${esc(name)}</b>${o.suggested === id ? '<span class="sc-sug" data-testid="suggested">Suggested</span>' : ''}</span>
      <span class="sc-what">${esc(what)}</span><span class="sc-trains">${esc(trains)}</span>${extra}${on && o.agent ? `<span class="sc-agent" data-testid="card-agent">${esc(o.agent)}</span>` : ''}</button>`;
  };
  const cards = ids.map((id) => { const st = PLAY_STYLES[id]; return card(id, st.name, st.what, st.trains, o.jobNote ? `<span class="sc-note">${esc(o.jobNote(id))}</span>` : ''); });
  if (o.edited) cards.push(card('edited', 'Custom', planLabel(o.edited), TRAINS_JOB[o.edited.job]));
  else if (o.custom) cards.push(card('custom', o.custom.name, planLabel(o.custom.plan), TRAINS_JOB[o.custom.plan.job]));
  return `<div class="style-grid" data-testid="style-cards">${cards.join('')}</div>`;
}

// ---------------------------------------------------------------- the page
const AIM_WORDS = (gap: number) => gap <= -6 ? 'they aim clearly worse than you' : gap <= -2 ? 'they aim a little worse than you' : gap < 2 ? 'they aim like you' : gap < 6 ? 'they aim a little better than you' : 'they aim clearly better than you';
/** The lobby in one line: its average rank, how the enemy aims against you, the map; a duo toggle when you can. */
function lobbyLine(app: App): string {
  const w = app.w!; const L = lobbyInfo(w); const s = w.solo;
  if (!L) return '<div class="lobby-line dim" data-testid="lobby-line">Looking for a lobby.</div>';
  const mate = bestContact(app);
  const duo = mate && isOpen(w, 'duo') ? `<button class="chip duo${s.duoOn ? ' on' : ''}" data-act="duoToggle" data-testid="duo-toggle" aria-pressed="${!!s.duoOn}">${icon('users', 'ic s')}${esc(mate.handle)}</button>` : '';
  return `<div class="lobby-line" data-testid="lobby-line"><span><b>${esc(L.rank)} lobby</b> · ${AIM_WORDS(L.aimGap)}${L.map ? ` · ${esc(cap(L.map))}` : ''}</span>${duo}</div>`;
}
function bestContact(app: App) {
  const w = app.w!;
  return w.solo.contacts.map((id) => w.players[id]).filter((p) => p && !p.retired && !p.contract).sort((a, b) => b.rr - a.rr)[0];
}
/** Round 5: below the sharp line the cost is said in plain numbers before the game, with Sleep right there. */
function tiredLine(f: number): string {
  const p = focusPenalty(f);
  const parts = [`aim ${Math.round(p.aim ?? 0)}`, `consistency ${Math.round(p.cons ?? 0)}`];
  const t = Math.round(tiltChance(f) * 100);
  return `<div class="tired-line" data-testid="tired-line"><span><b>Tired:</b> ${parts.join(', ')}${t ? `, ${t}% chance to start tilted` : ''}</span><button class="btn small" data-act="sleep" data-testid="tired-sleep">${icon('moon', 'ic s')}Sleep</button></div>`;
}
function detailsOpen(w: import('../../engine/world').World): boolean { return isOpen(w, 'planDetails') || !!w.solo.custom; }
/** Details: the individual options, for a player who wants them. Changing one makes the selection Custom. */
interface Opt { key: string; label: string; value: string; choices: { v: string; name: string; sub?: string }[]; cur: string }
function detailOpts(app: App, d: Draft): Opt[] {
  const w = app.w!; const me = userPlayer(w);
  const p = draftPlan(app, d);
  const job = p.job;
  const auto = agentFor(me, job, (lobbyInfo(w) && w.solo.next ? w.solo.next.mates.map((id) => w.players[id]).filter(Boolean) : []));
  const myAgents = [...new Set([auto.id, ...me.agents.map((a) => a.agent), ...agentsForRole(me.role).map((a) => a.id)])].slice(0, 6);
  return [
    { key: 'job', label: 'Job', value: JOB_NAME[p.job], cur: p.job, choices: (['entry', 'trade', 'anchor', 'lurker', 'support'] as Job[]).map((j) => ({ v: j, name: JOB_NAME[j], sub: JOB_HOW[j] })) },
    { key: 'risk', label: 'Risk', value: RISK_NAME[p.risk], cur: p.risk, choices: (['safe', 'normal', 'aggressive'] as const).map((r) => ({ v: r, name: RISK_NAME[r], sub: RISK_HOW[r] })) },
    { key: 'priority', label: 'Priority', value: PRIORITY_NAME[p.priority], cur: p.priority, choices: (['kills', 'round', 'team'] as const).map((r) => ({ v: r, name: PRIORITY_NAME[r] })) },
    { key: 'money', label: 'Money', value: MONEY_NAME[p.money], cur: p.money, choices: (['follow', 'force', 'save'] as const).map((r) => ({ v: r, name: MONEY_NAME[r] })) },
    { key: 'move', label: 'Movement', value: p.move ? MOVE_NAME[p.move] : 'Team pace', cur: p.move ?? '', choices: [{ v: '', name: 'Team pace', sub: 'Move as the team moves' }, ...(['run', 'mixed', 'quiet'] as const).map((m) => ({ v: m, name: MOVE_NAME[m], sub: MOVE_HOW[m] }))] },
    { key: 'sites', label: 'Sites', value: !p.siteAtk && !p.siteDef ? 'Team call' : [p.siteAtk ? `Hit ${p.siteAtk}` : '', p.siteDef ? `Hold ${p.siteDef}` : ''].filter(Boolean).join(' · '), cur: `siteAtk:${p.siteAtk ?? ''},siteDef:${p.siteDef ?? ''}`,
      choices: [{ v: 'siteAtk:', name: 'Attack: the team calls it' }, { v: 'siteAtk:A', name: 'Attack: prefer A' }, { v: 'siteAtk:B', name: 'Attack: prefer B' }, { v: 'siteDef:', name: 'Defence: the team calls it' }, { v: 'siteDef:A', name: 'Defence: hold A' }, { v: 'siteDef:B', name: 'Defence: hold B' }] },
    { key: 'agent', label: 'Agent', value: d.agent ? AGENTS.find((x) => x.id === d.agent)?.name ?? d.agent : `${auto.name} (picked for you)`, cur: d.agent, choices: [{ v: '', name: `Picked for you: ${auto.name}` }, ...myAgents.map((a) => ({ v: a, name: AGENTS.find((x) => x.id === a)?.name ?? a }))] },
  ];
}
const RISK_HOW: Record<string, string> = { safe: 'Hold angles and make them peek you', normal: 'Take the fights that come', aggressive: 'Take the first duel: wins against worse aimers' };

const planView: Screen = {
  render(app) {
    const w = app.w!; const s = w.solo; const d = getDraft(app); const me = userPlayer(w);
    const f = Math.round(focusOf(w, app.now()));
    const plan = draftPlan(app, d);
    const mates = s.next ? s.next.mates.map((id) => w.players[id]).filter(Boolean) : [];
    const agent = d.agent ? AGENTS.find((x) => x.id === d.agent)?.name ?? d.agent : agentFor(me, plan.job, mates).name;
    const sug = suggested(app);
    const opts = sheet && sheet !== 'details' ? detailOpts(app, d).find((o) => o.key === sheet) : null;
    return `${pageHead('Ranked game')}
      ${lobbyLine(app)}
      ${styleCards({ sel: d.sel, suggested: sug, agent: `Agent: ${agent}`, act: 'pickStyle', custom: s.custom ?? null, edited: d.sel === 'edited' ? d.edit : null, open: (id) => styleOpen(w, id, isOpen) })}
      ${detailsOpen(w) ? `<button class="details-row" data-act="planDetails" data-testid="plan-details"><span>Details</span><span class="dim">${d.sel === 'edited' ? 'Custom, not saved' : 'Job, risk, money, movement, sites, agent'}</span>${icon('chevron', 'ic s')}</button>` : ''}
      <div class="go-bar${f < FOCUS.sharpAbove ? ' tired' : ''}" data-testid="go-bar">
        ${f < FOCUS.sharpAbove ? tiredLine(f) : ''}
        <button class="btn big" data-act="queue" data-arg="auto" data-testid="q-auto">Autopilot<span class="bsub">Result now</span></button>
        <button class="btn big primary" data-act="queue" data-arg="play" data-testid="q-play">Play it<span class="bsub">Watch · 1.5x growth</span></button>
      </div>
      ${sheet === 'details' ? `<div class="sheet" data-testid="details-sheet" data-act="planClose"><div class="card opt-sheet" data-act="none"><div class="row between"><b>Details</b><button class="back" data-act="planClose" aria-label="Close">${icon('x', 'ic s')}</button></div>
        <div class="opt-choices">${detailOpts(app, d).map((o) => `<button class="choice" data-act="planOpen" data-arg="${o.key}" data-testid="opt-${o.key}"><span class="lbl">${esc(o.label)}</span><span class="dim">${esc(o.value)}</span></button>`).join('')}</div>
        ${d.sel === 'edited' ? `<div class="row mt" style="gap:8px"><input id="customName" class="text" maxlength="16" placeholder="Name this style" value="${esc(s.custom?.name ?? '')}" /><button class="btn primary" data-act="saveCustom" data-testid="save-custom">Save card</button></div>` : ''}</div></div>` : ''}
      ${opts ? `<div class="sheet" data-testid="opt-sheet" data-act="planClose"><div class="card opt-sheet" data-act="none"><div class="row between"><b>${esc(opts.label)}</b><button class="back" data-act="planClose" aria-label="Close">${icon('x', 'ic s')}</button></div>
        <div class="opt-choices">${opts.choices.map((c) => `<button class="choice${opts.cur.split(',').includes(c.v) ? ' on' : ''}" data-act="planSet" data-arg="${opts.key}|${c.v}" data-testid="plan-${opts.key}-${(c.v || 'any').replace(':', '-')}"><span class="lbl">${esc(c.name)}</span>${c.sub ? `<span class="dim">${esc(c.sub)}</span>` : ''}</button>`).join('')}</div></div></div>` : ''}`;
  },
  onBack: (app) => { if (sheet) { sheet = sheet === 'details' ? null : 'details'; app.render(); return true; } return false; },
  unmount() { sheet = null; },
  actions: {
    pickStyle: (app, id) => { const d = getDraft(app); d.sel = id as Sel; if (id !== 'edited') d.edit = d.sel === 'custom' ? null : null; feedback('tap'); app.render(); },
    planDetails: (app) => { sheet = 'details'; app.render(); },
    planOpen: (app, k) => { sheet = k; app.render(); },
    planClose: (app) => { sheet = null; app.render(); },
    none: () => {},
    planSet: (app, arg) => {
      const [k, v] = arg.split('|'); const d = getDraft(app);
      if (k === 'agent') d.agent = v;
      else {
        const p = { ...draftPlan(app, d) };
        if (k === 'sites') { const [f, x] = v.split(':'); setPlanField(p, f, x); } else setPlanField(p, k, v);
        d.edit = p; d.sel = 'edited';
      }
      sheet = 'details'; app.render();
    },
    saveCustom: (app) => {
      const d = getDraft(app); const s = app.w!.solo; if (!d.edit) return;
      const name = ((app.root.querySelector('#customName') as HTMLInputElement)?.value ?? '').trim().slice(0, 16) || 'Custom';
      s.custom = { name, plan: { ...d.edit } }; s.style = 'custom'; d.sel = 'custom'; d.edit = null; sheet = null;
      app.save(); toast(`${name} is a card now.`); app.render();
    },
    duoToggle: (app) => { const s = app.w!.solo; s.duoOn = !s.duoOn; app.render(); },
    queue: async (app, mode) => {
      const w = app.w!; const d = getDraft(app); const s = w.solo;
      const duo = s.duoOn && isOpen(w, 'duo') ? bestContact(app)?.id : undefined;
      const style = d.sel === 'custom' || d.sel === 'edited' ? undefined : d.sel;
      s.style = style ?? 'custom';
      if (d.sel === 'edited' && d.edit && !s.custom) s.custom = { name: 'Custom', plan: { ...d.edit } };
      await queueRanked(app, { style, plan: style ? undefined : { ...draftPlan(app, d) }, played: mode === 'play', agent: d.agent || undefined, duo });
    },
  },
};

// ---------------------------------------------------------------- your plan in team matches (the same cards)
const teamPlanView: Screen = {
  render(app) {
    const w = app.w!; const me = userPlayer(w); const s = w.solo;
    const jobs = JOBS_FOR_ROLE[me.role];
    const sel: Sel = s.teamStyle ?? 'team';
    return `${pageHead('Your plan in team matches')}
      <div class="lobby-line" data-testid="team-role"><span><b>${esc(cap(me.role))}</b> in the team's play · jobs: ${esc(jobs.map((j) => JOB_NAME[j]).join(', '))}</span></div>
      ${styleCards({ sel, act: 'pickTeamStyle', open: (id) => styleOpen(w, id, isOpen), jobNote: (id) => { const j = styleToPlan(id, { role: me.role, teamRole: true }).job; return j === PLAY_STYLES[id].plan.job ? `As ${JOB_NAME[j]}` : `As ${JOB_NAME[j]}: your role gives no ${JOB_NAME[PLAY_STYLES[id].plan.job]}`; } })}
      <div class="dim" style="font-size:12px;margin-top:8px">Team tactics, the lineup and the veto decide the rest. This is how you play inside them.</div>`;
  },
  actions: { pickTeamStyle: (app, id) => { const s = app.w!.solo; s.teamStyle = id as PlayStyleId; app.save(); feedback('tap'); app.render(); } },
};

/** Queue a ranked game with these options: Autopilot goes straight to the result, Play it opens the live page. */
export async function queueRanked(app: App, opts: RankedOpts) {
  const w = app.w!;
  if (opts.agent) w.solo.agentPick = opts.agent;
  const prep = prepareRanked(w, app.now(), opts);
  if (!prep) { toast('No lobby found. Try again in a moment.'); return; }
  const res = await runMatch(prep.A, prep.B, prep.ctx);
  if (opts.played) {
    startRankedLive(prep, res, opts);
    app.stack = app.stack.filter((v) => v.kind !== 'plan');
    app.push('live', 'ranked:');
    return;
  }
  const r = prep.finish(res);
  app.save();
  app.stack = app.stack.filter((v) => v.kind !== 'plan');
  app.push('result', r.matchId);
}
void finishRanked;

// ---------------------------------------------------------------- the reaction drill
interface Rx { trial: number; ms: number[]; state: 'idle' | 'wait' | 'go' | 'early' | 'done'; goAt: number; timer: number; falseStarts: number; bonus: number }
let rx: Rx | null = null;
const TRIALS = 5;
/** The reaction test: wait for lime, tap. Best of five. A tap before the signal is a false start and does not count;
 *  two of them cap the bonus. Timed on pointer-down, not on click, so the result is your real reaction. */
const reactionView: Screen = {
  render(app) {
    rx ??= { trial: 0, ms: [], state: 'idle', goAt: 0, timer: 0, falseStarts: 0, bonus: 0 };
    const best = rx.ms.length ? Math.min(...rx.ms) : 0;
    const me = userPlayer(app.w!);
    const msg = { idle: rx.trial ? `Tap for try ${rx.trial + 1} of ${TRIALS}.` : 'Tap to start, then tap the moment the pad turns lime.', wait: 'Wait for it.', go: 'Now.', early: 'False start. Tap to try that one again.', done: `Best ${best} ms.` }[rx.state];
    return `${pageHead('Reaction test')}
      <div class="panel"><div class="dim" style="font-size:13px">Best of ${TRIALS}. Under ${REACT_TEST.one} ms: a better start next game; under ${REACT_TEST.two} ms: a bit more. Early taps count against you.</div>
        <div class="row between mt" style="font-size:13px"><span>Your player <b class="num">${Math.round(reactOf(me, app.w!.week))} ms</b></span><span class="dim">${me.reactBest ? `your best test ${me.reactBest} ms` : 'no test yet'}</span></div></div>
      <div class="rx-pad ${rx.state}" data-testid="rx-pad" role="button" tabindex="0"><span>${esc(msg)}</span><span class="dim">${rx.ms.join(' · ')}${rx.falseStarts ? ` · ${rx.falseStarts} false start${rx.falseStarts > 1 ? 's' : ''}` : ''}</span></div>
      ${rx.state === 'done' ? `<div class="panel" data-testid="rx-done"><div>${rx.bonus > 0 ? `<span class="lime">Start bonus ${rx.bonus}</span> for the next ranked game.` : 'No bonus this time.'}</div><div class="btns mt"><button class="btn" data-act="rxAgain">Again</button><button class="btn primary" data-act="back">Done</button></div></div>` : ''}`;
  },
  mount(app) {
    const pad = app.root.querySelector<HTMLElement>('.rx-pad'); if (!pad || !rx) return;
    pad.onpointerdown = (e) => {
      const t = e.timeStamp || performance.now();
      if (!rx) return;
      const show = (st: Rx['state']) => { rx!.state = st; app.render(); };
      if (rx.state === 'idle' || rx.state === 'early') {
        show('wait');
        clearTimeout(rx.timer);
        rx.timer = window.setTimeout(() => {
          if (!rx || rx.state !== 'wait') return;
          rx.state = 'go';
          const p = app.root.querySelector('.rx-pad'); p?.classList.remove('wait'); p?.classList.add('go'); const s0 = p?.querySelector('span'); if (s0) s0.textContent = 'Now.';
          requestAnimationFrame(() => { if (rx) rx.goAt = performance.now(); });   // the frame the lime is painted
        }, 900 + Math.random() * 1600);
      } else if (rx.state === 'wait') { clearTimeout(rx.timer); rx.falseStarts++; show('early'); }
      else if (rx.state === 'go' && rx.goAt) {
        rx.ms.push(Math.max(60, Math.round(t - rx.goAt))); rx.trial++; rx.goAt = 0;
        if (rx.trial >= TRIALS) { rx.bonus = reactionResult(app.w!, Math.min(...rx.ms), rx.falseStarts); if (rx.bonus > 0) feedback('reward'); app.save(); show('done'); }
        else show('idle');
      }
    };
  },
  unmount() { if (rx) clearTimeout(rx.timer); },
  actions: {
    rxAgain: (app) => { rx = null; app.render(); },
  },
};
export function resetReaction() { rx = null; }

// ---------------------------------------------------------------- the post-game review
const reviewView: Screen = {
  render(app, id) {
    const w = app.w!; const opts = id ? reviewOptions(w, id) : [];
    const can = w.solo.reviewFor === id;
    return `${pageHead('Review')}
      <div class="panel"><div class="dim" style="font-size:13px">Pick one moment. Watching it back teaches one specific thing.</div></div>
      <div class="panel"><div class="list">${opts.map((o, i) => `<button class="li" data-act="reviewPick" data-arg="${id}|${i}" ${off(!can, 'Reviewed already')}><div class="main"><div class="t">${esc(o.label)}</div><div class="s">${esc(STAT_LABEL[o.stat])}: ${esc(o.why)}</div></div>${icon('chevron', 'ic s')}</button>`).join('') || '<div class="dim">Nothing to review in this one.</div>'}</div></div>`;
  },
  actions: {
    reviewPick: (app, arg) => {
      const [id, i] = arg.split('|'); const w = app.w!;
      const pick = reviewOptions(w, id)[Number(i)];
      const g = pick ? applyReview(w, id, pick, app.now()) : null;
      if (!g) return;
      feedback('reward');
      toast(`${STAT_LABEL[g.stat]} +${g.gain.toFixed(2)}: ${g.why}.`);
      app.save();
      app.pop();
      app.push('live', `round:${id}:0:${pick.ri}`);
    },
  },
};

export const VIEWS: Record<string, Screen> = { plan: planView, teamPlan: teamPlanView, reaction: reactionView, review: reviewView };
