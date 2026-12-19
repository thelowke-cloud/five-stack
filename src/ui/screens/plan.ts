// Before a ranked game: agent, map, warm-up, queue alone or with a contact, lobby manner, and the match
// plan on one screen, then Autopilot or Play it. Also the reaction drill and the post-game review.
import type { App, Screen } from '../app';
import { esc, icon, toast, off } from '../dom';
import { userPlayer } from '../../engine/game';
import { prepareRanked, finishRanked, currentPlan, warmUp, reactionResult, reviewOptions, applyReview, type RankedOpts } from '../../engine/solo';
import { JOB_NAME, JOB_HOW, RISK_NAME, PRIORITY_NAME, MONEY_NAME, JOBS_FOR_ROLE, focusOf, focusWord, planLabel, type MatchPlan, type Job } from '../../engine/plan';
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
interface Draft { plan: MatchPlan; map: string; agent: string; duo: string; presetName?: string }
let draft: Draft | null = null;
function getDraft(app: App): Draft {
  if (!draft) {
    const w = app.w!;
    draft = { plan: { ...currentPlan(w) }, map: '', agent: w.solo.agentPick ?? '', duo: '' };
  }
  return draft;
}
export function resetDraft() { draft = null; }

/** One row of choices. Locked rows say what opens them. */
function seg(label: string, key: string, opts: { v: string; name: string }[], cur: string, lockId?: string, app?: App, sub = ''): string {
  const locked = lockId && app && !isOpen(app.w!, lockId);
  return `<div class="plan-row${locked ? ' locked' : ''}"><div class="pr-head"><span>${esc(label)}</span>${locked ? `<span class="dim">${icon('lock', 'ic s')}</span>` : ''}</div>
    ${locked ? `<div class="why-off">${esc(lockReason(app!.w!, lockId!))}</div>` : `<div class="seg wrap">${opts.map((o) => `<button class="${o.v === cur ? 'on' : ''}" data-act="planSet" data-arg="${key}|${o.v}" data-testid="plan-${key}-${o.v || 'any'}">${esc(o.name)}</button>`).join('')}</div>${sub ? `<div class="pr-sub">${sub}</div>` : ''}`}</div>`;
}

/** The plan rows (also used in the half-time sheet). */
export function planRows(app: App, p: MatchPlan, prefix = 'plan'): string {
  const me = userPlayer(app.w!);
  const jobs: Job[] = isOpen(app.w!, 'jobs') ? ['entry', 'trade', 'anchor', 'lurker', 'support'] : JOBS_FOR_ROLE[me.role];
  const k = (x: string) => (prefix === 'plan' ? x : `${prefix}.${x}`);
  return seg('Job', k('job'), jobs.map((j) => ({ v: j, name: JOB_NAME[j] })), p.job, undefined, app, esc(JOB_HOW[p.job]))
    + seg('Risk', k('risk'), (['safe', 'normal', 'aggressive'] as const).map((r) => ({ v: r, name: RISK_NAME[r] })), p.risk, 'risk', app)
    + seg('Priority', k('priority'), (['kills', 'round', 'team'] as const).map((r) => ({ v: r, name: PRIORITY_NAME[r] })), p.priority, 'priority', app)
    + seg('Money', k('money'), (['follow', 'force', 'save'] as const).map((r) => ({ v: r, name: MONEY_NAME[r] })), p.money, 'money', app)
    + seg('Attack: where', k('siteAtk'), [{ v: '', name: 'Team call' }, { v: 'A', name: 'A' }, { v: 'B', name: 'B' }], p.siteAtk ?? '', 'where', app)
    + seg('Defence: where', k('siteDef'), [{ v: '', name: 'Team call' }, { v: 'A', name: 'A' }, { v: 'B', name: 'B' }], p.siteDef ?? '', 'where', app);
}

export function setPlanField(p: MatchPlan, field: string, v: string) {
  const x = p as unknown as Record<string, string | null>;
  x[field] = (field === 'siteAtk' || field === 'siteDef') && !v ? null : v;
}

// ---------------------------------------------------------------- the page: a summary, a grid of tiles, a bar
/** One option the player can set. Only unlocked options are shown, so a new player sees two or three. */
interface Opt { key: string; label: string; value: string; choices: { v: string; name: string; sub?: string }[]; cur: string; lock?: string }
function options(app: App, d: Draft): Opt[] {
  const w = app.w!; const me = userPlayer(w); const s = w.solo;
  const contacts = s.contacts.map((id) => w.players[id]).filter((p) => p && !p.retired);
  const myAgents = [...new Set([...me.agents.map((a) => a.agent), ...agentsForRole(me.role).map((a) => a.id)])].slice(0, 5);
  const jobs: Job[] = isOpen(w, 'jobs') ? ['entry', 'trade', 'anchor', 'lurker', 'support'] : JOBS_FOR_ROLE[me.role];
  const p = d.plan;
  const site = (x: 'A' | 'B' | null) => x ?? 'Team call';
  const all: Opt[] = [
    { key: 'job', label: 'Job', value: JOB_NAME[p.job], cur: p.job, choices: jobs.map((j) => ({ v: j, name: JOB_NAME[j], sub: JOB_HOW[j] })) },
    { key: 'risk', label: 'Risk', value: RISK_NAME[p.risk], cur: p.risk, lock: 'risk', choices: (['safe', 'normal', 'aggressive'] as const).map((r) => ({ v: r, name: RISK_NAME[r], sub: RISK_HOW[r] })) },
    { key: 'priority', label: 'Priority', value: PRIORITY_NAME[p.priority], cur: p.priority, lock: 'priority', choices: (['kills', 'round', 'team'] as const).map((r) => ({ v: r, name: PRIORITY_NAME[r] })) },
    { key: 'money', label: 'Money', value: MONEY_NAME[p.money], cur: p.money, lock: 'money', choices: (['follow', 'force', 'save'] as const).map((r) => ({ v: r, name: MONEY_NAME[r] })) },
    { key: 'sites', label: 'Sites', value: !p.siteAtk && !p.siteDef ? 'Team call' : [p.siteAtk ? `Hit ${p.siteAtk}` : '', p.siteDef ? `Hold ${p.siteDef}` : ''].filter(Boolean).join(' · '), cur: `siteAtk:${p.siteAtk ?? ''},siteDef:${p.siteDef ?? ''}`, lock: 'where',
      choices: [{ v: 'siteAtk:', name: 'Attack: the team calls it' }, { v: 'siteAtk:A', name: 'Attack: prefer A' }, { v: 'siteAtk:B', name: 'Attack: prefer B' }, { v: 'siteDef:', name: 'Defence: the team calls it' }, { v: 'siteDef:A', name: 'Defence: hold A' }, { v: 'siteDef:B', name: 'Defence: hold B' }] },
    { key: 'map', label: 'Map', value: d.map ? cap(d.map) : 'Any', cur: d.map, lock: 'mapPick', choices: [{ v: '', name: 'Any' }, ...MAP_IDS.map((m) => ({ v: m, name: cap(m), sub: mapRecord(app, m) }))] },
    { key: 'agent', label: 'Agent', value: d.agent ? AGENTS.find((x) => x.id === d.agent)?.name ?? d.agent : 'Best for me', cur: d.agent, lock: 'agentPick', choices: [{ v: '', name: 'Best for me' }, ...myAgents.map((a) => ({ v: a, name: AGENTS.find((x) => x.id === a)?.name ?? a }))] },
    { key: 'duo', label: 'Queue', value: d.duo ? w.players[d.duo]?.handle ?? 'Alone' : 'Alone', cur: d.duo, lock: 'duo', choices: [{ v: '', name: 'Alone' }, ...contacts.slice(0, 5).map((c) => ({ v: c.id, name: c.handle }))] },
    { key: 'lobby', label: 'In the lobby', value: ({ quiet: 'Carry quietly', call: 'Call shots', flame: 'Flame' } as const)[s.lobby ?? 'quiet'], cur: s.lobby ?? 'quiet', lock: 'lobby', choices: [{ v: 'quiet', name: 'Carry quietly' }, { v: 'call', name: 'Call shots', sub: 'Talkers and teams notice you' }, { v: 'flame', name: 'Flame', sub: 'Only fraggers add you' }] },
    { key: 'warm', label: 'Warm-up', value: (s.warmup ?? 0) > 0 ? `Ready (+${s.warmup})` : 'None', cur: '', lock: 'warmup', choices: [{ v: 'warm', name: 'Warm up', sub: 'Costs 2 focus' }, { v: 'drill', name: 'Reaction test', sub: 'A fast result gives a better start' }] },
  ];
  return all.filter((o) => !o.lock || isOpen(w, o.lock));
}
const RISK_HOW: Record<string, string> = { safe: 'Hold angles, wait for them', normal: 'Take the fights that come', aggressive: 'Take the first duel' };
function mapRecord(app: App, m: string): string {
  const h = app.w!.solo.history.filter((x) => x.map === m);
  return h.length ? `Your last ${Math.min(10, h.length)}: ${h.slice(-10).filter((x) => x.win).length}-${h.slice(-10).filter((x) => !x.win).length}` : '';
}
let sheetFor: string | null = null;

const planView: Screen = {
  render(app) {
    const w = app.w!; const s = w.solo; const d = getDraft(app);
    const f = Math.round(focusOf(w, app.now()));
    const presets = s.presets ?? [];
    const opts = options(app, d);
    const next = nextUnlocks(w, 4).find((u) => ['risk', 'priority', 'money', 'where', 'mapPick', 'agentPick', 'duo', 'lobby', 'warmup', 'jobs'].includes(u.item.id));
    const open = sheetFor ? opts.find((o) => o.key === sheetFor) : null;
    return `${pageHead('Ranked game')}
      <div class="plan-summary" data-testid="plan-summary">
        <div class="ps-line"><b>${esc(planLabel(d.plan))}</b><span class="dim"> · focus ${f}</span></div>
        <div class="chips">${s.plan ? '<button class="chip" data-act="planLast" data-testid="plan-last">Same as last time</button>' : ''}${isOpen(w, 'presets') ? presets.map((p, i) => `<button class="chip" data-act="planPreset" data-arg="${i}">${esc(planLabel(p))}</button>`).join('') + `<button class="chip ghost" data-act="planSave" ${off(presets.length >= 4, 'Four presets at most')}>Save preset</button>` : ''}</div>
        ${f < 50 ? '<div class="why-off">Low focus: you play worse and may start tilted.</div>' : ''}
      </div>
      <div class="opt-grid" data-testid="plan-options">${opts.map((o) => `<button class="opt" data-act="planOpen" data-arg="${o.key}" data-testid="opt-${o.key}"><span class="opt-l">${esc(o.label)}</span><span class="opt-v">${esc(o.value)}</span></button>`).join('')}
        ${next ? `<div class="opt locked" aria-disabled="true"><span class="opt-l">${icon('lock', 'ic s')} ${esc(next.item.name)}</span><span class="opt-v dim">${esc(next.reason.replace(/^Opens in /, 'in '))}</span></div>` : ''}</div>
      <div class="go-bar" data-testid="go-bar">
        <button class="btn big" data-act="queue" data-arg="auto" data-testid="q-auto">Autopilot<span class="bsub">Result now</span></button>
        <button class="btn big primary" data-act="queue" data-arg="play" data-testid="q-play">Play it<span class="bsub">Watch · 1.5x growth</span></button>
      </div>
      ${open ? `<div class="sheet" data-testid="opt-sheet" data-act="planClose"><div class="card opt-sheet" data-act="none"><div class="row between"><b>${esc(open.label)}</b><button class="back" data-act="planClose" aria-label="Close">${icon('x', 'ic s')}</button></div>
        <div class="opt-choices">${open.choices.map((c) => `<button class="choice${open.cur.split(',').includes(c.v) ? ' on' : ''}" data-act="planSet" data-arg="${open.key}|${c.v}" data-testid="plan-${open.key}-${(c.v || 'any').replace(':', '-')}"><span class="lbl">${esc(c.name)}</span>${c.sub ? `<span class="dim">${esc(c.sub)}</span>` : ''}</button>`).join('')}</div></div></div>` : ''}`;
  },
  onBack: (app) => { if (sheetFor) { sheetFor = null; app.render(); return true; } return false; },
  unmount() { sheetFor = null; },
  actions: {
    planOpen: (app, k) => { sheetFor = k; app.render(); },
    planClose: (app) => { sheetFor = null; app.render(); },
    none: () => {},
    planSet: (app, arg) => {
      const [k, v] = arg.split('|'); const d = getDraft(app); const w = app.w!;
      sheetFor = null;
      if (k === 'map') d.map = v; else if (k === 'agent') d.agent = v; else if (k === 'duo') d.duo = v;
      else if (k === 'lobby') w.solo.lobby = v as 'quiet' | 'call' | 'flame';
      else if (k === 'sites') { const [f, x] = v.split(':'); setPlanField(d.plan, f, x); }
      else if (k === 'warm') {
        if (v === 'drill') { app.push('reaction'); return; }
        if (warmUp(w, app.now())) { feedback('confirm'); toast('Warmed up. A better start next game.'); } else toast('Already warmed up.');
      } else setPlanField(d.plan, k, v);
      app.render();
    },
    planLast: (app) => { const s = app.w!.solo; if (s.plan) { getDraft(app).plan = { ...s.plan }; toast('The plan from last time.'); app.render(); } },
    planPreset: (app, i) => { const p = app.w!.solo.presets?.[Number(i)]; if (p) { getDraft(app).plan = { ...p }; toast(`Loaded: ${planLabel(p)}.`); app.render(); } },
    planSave: (app) => { const s = app.w!.solo; s.presets = [...(s.presets ?? []), { ...getDraft(app).plan }].slice(-4); app.save(); toast('Preset saved.'); app.render(); },
    warmUp: (app) => { if (warmUp(app.w!, app.now())) { feedback('confirm'); toast('Warmed up. A better start next game.'); } app.render(); },
    queue: async (app, mode) => {
      const d = getDraft(app);
      await queueRanked(app, { plan: { ...d.plan }, played: mode === 'play', map: d.map || undefined, agent: d.agent || undefined, duo: d.duo || undefined });
    },
  },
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
interface Rx { trial: number; ms: number[]; state: 'idle' | 'wait' | 'go' | 'early' | 'done'; goAt: number; timer: number }
let rx: Rx | null = null;
const TRIALS = 5;
const reactionView: Screen = {
  render(app) {
    rx ??= { trial: 0, ms: [], state: 'idle', goAt: 0, timer: 0 };
    const avg = rx.ms.length ? Math.round(rx.ms.reduce((a, b) => a + b, 0) / rx.ms.length) : 0;
    const msg = { idle: 'Tap to start. Tap again the moment the pad turns lime.', wait: 'Wait for it.', go: 'Now.', early: 'Too early. Tap to try that one again.', done: `Average ${avg} ms.` }[rx.state];
    const bonus = app.w!.solo.warmup ?? 0;
    return `${pageHead('Reaction drill')}
      <div class="panel"><div class="dim" style="font-size:13px">${TRIALS} taps. Under 400 ms on average gives a better start next game; under 290 ms a bit more.</div></div>
      <button class="rx-pad ${rx.state}" data-act="rxTap" data-testid="rx-pad"><span>${esc(msg)}</span><span class="dim">${rx.ms.map((m) => `${m}`).join(' · ')}</span></button>
      ${rx.state === 'done' ? `<div class="panel"><div>${bonus > 0 ? `<span class="lime">Start bonus ${bonus}</span> for the next ranked game.` : 'No bonus this time.'}</div><div class="btns mt"><button class="btn" data-act="rxAgain">Again</button><button class="btn primary" data-act="back">Done</button></div></div>` : ''}`;
  },
  unmount() { if (rx) clearTimeout(rx.timer); },
  actions: {
    rxTap: (app, _a, el) => {
      if (!rx) return;
      const pad = el.closest('.rx-pad') as HTMLElement | null;
      const set = (st: Rx['state']) => { rx!.state = st; app.render(); };
      if (rx.state === 'idle' || rx.state === 'early') {
        set('wait');
        clearTimeout(rx.timer);
        rx.timer = window.setTimeout(() => { if (!rx || rx.state !== 'wait') return; rx.goAt = performance.now(); rx.state = 'go'; const p = app.root.querySelector('.rx-pad'); p?.classList.remove('wait'); p?.classList.add('go'); const t = p?.querySelector('span'); if (t) t.textContent = 'Now.'; }, 900 + Math.random() * 1600);
      } else if (rx.state === 'wait') { clearTimeout(rx.timer); set('early'); }
      else if (rx.state === 'go') {
        rx.ms.push(Math.round(performance.now() - rx.goAt)); rx.trial++;
        if (rx.trial >= TRIALS) { const avg = rx.ms.reduce((a, b) => a + b, 0) / rx.ms.length; const b = reactionResult(app.w!, avg); if (b > 0) feedback('reward'); app.save(); set('done'); }
        else set('idle');
      }
      void pad;
    },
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

export const VIEWS: Record<string, Screen> = { plan: planView, reaction: reactionView, review: reviewView };
