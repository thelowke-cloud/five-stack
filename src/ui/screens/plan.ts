// Before a ranked game: agent, map, warm-up, queue alone or with a contact, lobby manner, and the match
// plan on one screen, then Autopilot or Play it. Also the reaction drill and the post-game review.
import type { App, Screen } from '../app';
import { esc, icon, toast, off } from '../dom';
import { userPlayer } from '../../engine/game';
import { prepareRanked, finishRanked, currentPlan, warmUp, reactionResult, reviewOptions, applyReview, type RankedOpts } from '../../engine/solo';
import { JOB_NAME, JOB_HOW, RISK_NAME, PRIORITY_NAME, MONEY_NAME, JOBS_FOR_ROLE, focusOf, focusWord, planLabel, type MatchPlan, type Job } from '../../engine/plan';
import { AGENTS, agentsForRole } from '../../engine/agents';
import { MAP_IDS } from '../../engine/maps/maps';
import { isOpen, lockReason } from '../../engine/unlocks';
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

const planView: Screen = {
  render(app) {
    const w = app.w!; const me = userPlayer(w); const s = w.solo; const d = getDraft(app);
    const f = Math.round(focusOf(w, app.now()));
    const contacts = s.contacts.map((id) => w.players[id]).filter((p) => p && !p.retired);
    const myAgents = [...new Set([...me.agents.map((a) => a.agent), ...agentsForRole(me.role).map((a) => a.id)])].slice(0, 5);
    const presets = s.presets ?? [];
    const warm = (s.warmup ?? 0) > 0;
    return `${pageHead('Ranked game')}
      <div class="panel"><div class="row between"><span>Focus <b class="num">${f}</b> <span class="dim">${esc(focusWord(f))}</span></span>${s.endedOnWin ? '<span class="pill lime">Last session ended on a win</span>' : ''}</div>
        <div class="bar mt"><i class="${f < 50 ? 'coral' : ''}" style="width:${f}%"></i></div>
        ${f < 50 ? '<div class="why-off">Low focus: you play worse and may start tilted. A break or a drill helps.</div>' : ''}</div>
      <div class="panel"><h2><span>The game</span></h2>
        ${seg('Map', 'map', [{ v: '', name: 'Any' }, ...MAP_IDS.map((m) => ({ v: m, name: cap(m) }))], d.map, 'mapPick', app)}
        ${seg('Agent', 'agent', [{ v: '', name: 'Best for me' }, ...myAgents.map((a) => ({ v: a, name: AGENTS.find((x) => x.id === a)?.name ?? a }))], d.agent, 'agentPick', app)}
        ${seg('Queue', 'duo', [{ v: '', name: 'Alone' }, ...contacts.slice(0, 4).map((p) => ({ v: p.id, name: p.handle }))], d.duo, 'duo', app)}
        ${seg('In the lobby', 'lobby', [{ v: 'quiet', name: 'Carry quietly' }, { v: 'call', name: 'Call shots' }, { v: 'flame', name: 'Flame' }], s.lobby ?? 'quiet', 'lobby', app, 'Callers get noticed by talkers and teams; flamers only by fraggers.')}
        ${isOpen(w, 'warmup') ? `<div class="btns mt"><button class="btn small ${warm ? 'on' : ''}" data-act="warmUp" ${off(warm, 'Warmed up for the next game')} data-testid="warmup">${icon('bolt', 'ic s')}${warm ? 'Warmed up' : 'Warm up · 2 focus'}</button><button class="btn small" data-act="open" data-arg="reaction" data-testid="reaction">Reaction drill</button></div>` : `<div class="why-off">${icon('lock', 'ic s')} Warm-up: ${esc(lockReason(w, 'warmup'))}</div>`}
      </div>
      <div class="panel"><h2><span>Your plan</span><span class="dim">${esc(planLabel(d.plan))}</span></h2>
        ${isOpen(w, 'presets') ? `<div class="btns">${presets.map((p, i) => `<button class="btn small" data-act="planPreset" data-arg="${i}">${esc(planLabel(p))}</button>`).join('')}<button class="btn small ghost" data-act="planSave" ${off(presets.length >= 4, 'Four presets at most')}>Save as preset</button></div>` : ''}
        ${planRows(app, d.plan)}
        <div class="dim" style="font-size:12px;margin-top:6px">The plan drives your dot every round. Your stats decide how well it goes; the other team decides whether it was the right plan. You can change it at half-time.</div>
      </div>
      <div class="go-row">
        <button class="btn big" data-act="queue" data-arg="auto" data-testid="q-auto">Autopilot<span class="bsub">Result now · normal growth</span></button>
        <button class="btn big primary" data-act="queue" data-arg="play" data-testid="q-play">Play it<span class="bsub">Watch, adjust, clutch cards · 1.5x growth</span></button>
      </div>`;
  },
  actions: {
    planSet: (app, arg) => {
      const [k, v] = arg.split('|'); const d = getDraft(app); const w = app.w!;
      if (k === 'map') d.map = v; else if (k === 'agent') d.agent = v; else if (k === 'duo') d.duo = v;
      else if (k === 'lobby') w.solo.lobby = v as 'quiet' | 'call' | 'flame';
      else setPlanField(d.plan, k, v);
      app.render();
    },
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
