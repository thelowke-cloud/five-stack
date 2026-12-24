// Squad: roster and lineup, player pages, the free-agent market.
import type { App, Screen } from '../app';
import { feedback } from '../feel';
import { playOf } from '../../engine/playbook';
import { blendName } from '../../engine/style';
import { capList, esc, icon, money, mono, sparkline, toast } from '../dom';
import { userOrg, userPlayer, tierLabel } from '../../engine/game';
import { overall, ageOf, formWord, rankName, wageAsk, reactOf } from '../../engine/player';
import { setLineup, setIgl, offerContract, releaseFromUser, askingWage, bidForPlayer } from '../../engine/roster';
import { statBars, traitChips, cap, playerRow } from '../helpers';
import { AGENT_BY_ID } from '../../engine/agents';
import type { Player } from '../../engine/types';
import { coloursOpen, isOpen } from '../../engine/unlocks';
import { agentOf, clauseLine, CLAUSE_NAME, DEFAULT_TERMS, TERM_WEEKS, signingFee, windowOpen, windowLine, rosterLock, tooYoung, daysToCircuitAge, wageCap, wageBill, type Clause, type Terms } from '../../engine/business';
import { REGION_BY_ID } from '../../engine/names';
import { worthAt, levelAtRr, levelOf, rrAtLevel, mechShare, WORTH_KEYS, type WorthKey } from '../../engine/level';

/** Round 5: what each stat is worth at the rank you play at (measured in the sim), and where the curve bends. */
const WORTH_LABEL: Record<WorthKey, string> = { aim: 'Aim', react: 'Reaction', sense: 'Game sense', util: 'Utility', comms: 'Comms', cons: 'Consistency', clutch: 'Clutch' };
function whatWins(p: Player): string {
  const L = levelAtRr(p.rr);
  const wt = worthAt(L);
  const tot = WORTH_KEYS.reduce((t, k) => t + wt[k], 0);
  const rows = [...WORTH_KEYS].sort((a, b) => wt[b] - wt[a]);
  const mech = Math.round(mechShare(L) * 100);
  // the bends: Gold into Platinum (aim stops carrying), Diamond into Ascendant (the rest carries)
  const bend = p.rr >= 700 && p.rr < 1300 ? 'From Platinum up, aim and reaction carry less with every rank, and game sense and consistency more. An aim-only player levels off there.'
    : p.rr >= 1300 && p.rr < 1900 ? 'From Ascendant up, the other stats together count for about twice what aim and reaction do.'
    : p.rr < 700 ? 'Down here, aim and reaction win most games. It changes from Gold.' : 'At the top, aim and reaction are a third of it at most.';
  const lvl = levelOf(p);
  return `<div class="panel" data-testid="what-wins"><h2><span>What wins at your rank</span><span class="dim">${esc(rankName(p.rr))}</span></h2>
    <div class="why" data-testid="curve-bend">${esc(bend)}</div>
    <details class="more"><summary>Each stat</summary>${rows.map((k) => `<div class="growth-row"><span>${esc(WORTH_LABEL[k])}</span><div class="bar"><i style="width:${Math.round((wt[k] / wt[rows[0]]) * 100)}%"></i></div><span class="num dim">${Math.round((wt[k] / tot) * 100)}%</span></div>`).join('')}</details>
    <div class="dim" style="font-size:12px;margin-top:6px">Aim and reaction: ${mech}% of what wins here. Your stats play at about ${esc(rankName(rrAtLevel(lvl)))}.</div></div>`;
}

export function render(app: App): string {
  const w = app.w!;
  const o = userOrg(w);
  if (!o) {
    const me = userPlayer(w);
    return `<div class="top"><div><h1>Squad</h1><div class="sub">Solo queue: it is just you.</div></div></div><div class="screen"><div class="panel">${playerRow(w, me)}</div>
      <div class="panel"><h2><span>Contacts</span><span class="dim">${w.solo.contacts.length}</span></h2><div class="list">${w.solo.contacts.map((id) => w.players[id]).filter(Boolean).map((p) => playerRow(w, p, `${cap(p.role)} · ${rankName(p.rr)}${p.contract ? ` · signed by ${w.orgs[p.contract.orgId]?.name ?? '?'}` : ''}`)).join('') || '<div class="dim">Nobody yet. Win ranked games with people.</div>'}</div></div></div>`;
  }
  const ps = o.roster.map((id) => w.players[id]).filter(Boolean);
  const row = (p: Player, i: number) => {
    const fw = formWord(p);
    return `<div class="li" data-testid="roster-row">${mono(p.handle, p.isUser ? '#C8F250' : p.id === o.igl ? '#F2C14E' : '#A3ACB8')}<div class="main" data-act="open" data-arg="player|${p.id}"><div class="t">${esc(p.handle)}${p.id === o.igl ? ' <span class="pill">IGL</span>' : ''}</div><div class="s">${cap(p.role)} · <span class="fw ${fw}">${fw}</span> · fatigue ${Math.round(p.fatigue)} · morale ${Math.round(p.morale)}</div></div>${sparkline(p.formHistory.slice(-8), 46, 20, fw === 'tilted' ? '#FF7A66' : '#C8F250', 1)}<span class="num" style="width:24px;text-align:right">${Math.round(overall(p.stats))}</span><div style="display:flex;flex-direction:column"><button class="btn small ghost" style="min-height:22px;padding:0 6px" data-act="moveUp" data-arg="${i}" aria-label="up">${icon('up', 'ic s')}</button><button class="btn small ghost" style="min-height:22px;padding:0 6px" data-act="moveDown" data-arg="${i}" aria-label="down">${icon('down', 'ic s')}</button></div></div>`;
  };
  const wages = ps.reduce((s, p) => s + (p.contract?.wage ?? 0), 0);
  return `<div class="top"><div><h1>Squad</h1><div class="sub">${ps.length}/8 players · wages ${money(wages)}/wk</div></div><div class="money"><div>${money(o.money)}</div></div></div>
  <div class="screen">
    <div class="panel"><div class="row between"><div><div>Playbook: ${esc(blendName(playOf(w, o).blend))}</div><div class="dim" style="font-size:12px">How the team plays, and who fits it</div></div><button class="btn small" data-act="open" data-arg="tactics" data-testid="open-tactics">Tactics</button></div></div>
    <div class="panel"><h2><span>Starting five</span><span class="dim">order = lineup</span></h2><div class="list">${ps.slice(0, 5).map(row).join('')}</div></div>
    <div class="panel"><h2><span>Bench</span></h2><div class="list">${ps.slice(5).map((p, i) => row(p, i + 5)).join('') || '<div class="dim">Empty. Busy schedules wear starters down.</div>'}</div></div>
    <div class="panel"><div class="row between"><div><div>Rotate tired starters</div><div class="dim" style="font-size:12px">Bench a starter over 60 fatigue if someone fresh is close</div></div><button class="btn small" data-act="toggleRotate">${w.orders.rotateTired !== false ? 'On' : 'Off'}</button></div></div>
    <button class="btn wide" data-act="open" data-arg="market">${icon('users', 'ic s')}Free agents</button>
  </div>`;
}

export const actions: Screen['actions'] = {
  setLobby: (app, v) => { app.w!.solo.lobby = v as 'quiet' | 'call' | 'flame'; app.save(); app.render(); },
  moveUp: (app, i) => { const o = userOrg(app.w!)!; const k = Number(i); if (k <= 0) return; const r = [...o.roster]; [r[k - 1], r[k]] = [r[k], r[k - 1]]; setLineup(app.w!, r); app.render(); },
  moveDown: (app, i) => { const o = userOrg(app.w!)!; const k = Number(i); if (k >= o.roster.length - 1) return; const r = [...o.roster]; [r[k + 1], r[k]] = [r[k], r[k + 1]]; setLineup(app.w!, r); app.render(); },
  toggleRotate: (app) => { app.w!.orders.rotateTired = app.w!.orders.rotateTired === false; app.render(); },
};

const playerView: Screen = {
  render(app, id) {
    const w = app.w!; const p = w.players[id!]; const o = userOrg(w);
    if (!p) return '';
    const mine = !!o && o.roster.includes(p.id);
    const known = mine || p.isUser ? null : p.revealed;
    const org = p.contract ? w.orgs[p.contract.orgId] : null;
    const ask = askingWage(w, p.id);
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>${esc(p.handle)}</h1></div>
      <div class="panel"><div class="row between"><div class="row">${mono(p.handle, p.isUser ? (w.solo.cardColour ?? '#C8F250') : '#A3ACB8', true)}<div><div style="font-weight:600">${esc(p.handle)}</div><div class="dim" style="font-size:12px">${cap(p.role)} · ${Math.floor(ageOf(p, w.week))} · ${esc(rankName(p.peakRr))} peak</div><div class="dim" style="font-size:12px">${org ? esc(org.name) : 'Free agent'} · ${esc(REGION_BY_ID[p.region]?.name ?? '')} · ${Math.round(overall(p.stats))} overall</div></div></div><div class="center">${sparkline(p.formHistory.slice(-12), 90, 30, '#C8F250', 1)}<div class="dim" style="font-size:11px">form</div></div></div>
      ${p.isUser ? '<div class="dim" style="font-size:12px" data-testid="rank-made-of">Rank follows results, and results follow all six stats, not aim alone.</div>' : ''}
      <div class="react-line" data-testid="player-react"><span class="dim">Reaction</span>${mine || p.isUser ? `<b class="num">${Math.round(reactOf(p, w.week))} ms</b>${p.isUser && p.reactBest ? `<span class="dim">best test ${p.reactBest} ms</span>` : ''}` : `<b class="num">${Math.round(reactOf(p, w.week) / 10 - 2) * 10}–${Math.round(reactOf(p, w.week) / 10 + 2) * 10} ms</b><span class="dim">scout for more</span>`}</div>
      <div class="mt">${statBars(p)}</div><div class="mt">${traitChips(p, known)}</div></div>
      ${p.isUser ? whatWins(p) : ''}
      ${p.isUser && w.stage !== 'owner' && isOpen(w, 'lobby') ? `<div class="panel" data-testid="lobby-manner"><h2><span>In ranked lobbies</span></h2><div class="seg">${(['quiet', 'call', 'flame'] as const).map((v) => `<button class="${(w.solo.lobby ?? 'quiet') === v ? 'on' : ''}" data-act="setLobby" data-arg="${v}" data-testid="lobby-${v}">${({ quiet: 'Carry quietly', call: 'Call shots', flame: 'Flame' } as const)[v]}</button>`).join('')}</div><div class="dim" style="font-size:12px;margin-top:6px">${esc(({ quiet: 'Nobody minds you; nobody remembers you.', call: 'Talkers and teams notice you, and the five play a little better together.', flame: 'Only fraggers add you, and the five play a little worse together.' } as const)[w.solo.lobby ?? 'quiet'])}</div></div>` : ''}
      ${p.isUser && w.stage === 'solo' && coloursOpen(w).length > 1 ? `<div class="panel"><h2><span>Card colour</span><span class="dim">${coloursOpen(w).length} open</span></h2><div class="swatches">${coloursOpen(w).map((c) => `<button class="swatch ${c === (w.solo.cardColour ?? '#C8F250') ? 'on' : ''}" style="background:${c}" data-act="cardColour" data-arg="${c}" aria-label="colour ${c}"></button>`).join('')}</div></div>` : ''}
      <div class="panel"><h2><span>Agents</span>${mine ? `<span class="dim">${(w as typeof w & { agentPicks?: Record<string, string> }).agentPicks?.[p.id] ? 'chosen' : 'auto'}</span>` : ''}</h2>${p.agents.map((a) => { const chosen = (w as typeof w & { agentPicks?: Record<string, string> }).agentPicks?.[p.id] === a.agent; return `<div class="kv"><span>${esc(AGENT_BY_ID[a.agent]?.name ?? a.agent)} <span class="dim">${esc(AGENT_BY_ID[a.agent]?.role ?? '')}</span></span><span class="row"><span class="n">${Math.round(a.prof * 100)}%</span>${mine ? `<button class="btn small ${chosen ? 'primary' : ''}" data-act="pickAgent" data-arg="${p.id}|${a.agent}">${chosen ? 'Playing' : 'Play'}</button>` : ''}</span></div>`; }).join('')}</div>
      <div class="panel"><div class="kv"><span>Matches</span><span class="n">${p.matches}</span></div><div class="kv"><span>K / D</span><span class="n">${p.kills} / ${p.deaths}</span></div><div class="kv"><span>Morale</span><span class="n">${Math.round(p.morale)}</span></div><div class="kv"><span>Fatigue</span><span class="n">${Math.round(p.fatigue)}</span></div>${p.contract ? `<div class="kv"><span>Wage</span><span class="n">${money(p.contract.wage)}/wk</span></div><div class="kv"><span>Contract</span><span class="n">${Math.max(0, p.contract.untilWeek - w.week)} wks</span></div><div class="kv"><span>Buyout</span><span class="n">${money(p.contract.buyout)}</span></div>${p.contract.clause ? `<div class="kv"><span>${esc(CLAUSE_NAME[p.contract.clause])} clause<div class="dim" style="font-size:12px">${esc(clauseLine(p.contract.clause, p.contract.wage))}</div></span></div>` : ''}` : ''}${agentOf(p) ? `<div class="kv" data-testid="player-agent"><span>Agent</span><span class="n">${esc(agentOf(p)!.name)}</span></div>` : ''}${tooYoung(p, w.week) ? `<div class="kv" data-testid="age-limit"><span>Old enough for the circuit</span><span class="n coral">in ${daysToCircuitAge(p, w.week)} days</span></div>` : ''}</div>
      ${mine && !p.isUser ? `<div class="btns"><button class="btn" data-act="makeIgl" data-arg="${p.id}">Make IGL</button><button class="btn" data-act="release" data-arg="${p.id}">Release</button></div>` : ''}
      ${!mine && !p.isUser && o ? `<button class="btn primary wide" data-act="open" data-arg="deal|${p.id}" data-testid="open-deal">${p.contract ? `Bid ${money(p.contract.buyout)} + ${money(ask)}/wk` : `Offer ${money(ask)}/wk`}</button>` : ''}`;
  },
  actions: {
    cardColour: (app, c) => { app.w!.solo.cardColour = c; app.render(); },
    makeIgl: (app, id) => { setIgl(app.w!, id); toast('New shot-caller.'); app.render(); },
    pickAgent: (app, arg) => { const [pid, ag] = arg.split('|'); const w = app.w! as typeof app.w & { agentPicks?: Record<string, string> }; w.agentPicks ??= {}; if (w.agentPicks[pid] === ag) delete w.agentPicks[pid]; else w.agentPicks[pid] = ag; app.render(); },
    release: (app, id) => { if (releaseFromUser(app.w!, id)) { toast('Released.'); app.pop(); } else toast(rosterLock(app.w!) ?? 'Cannot release them.'); },
  },
};

/** Round 6: the terms before you sign someone. The plain deal is preselected, so one tap still signs. */
const deal: { pid: string; terms: Terms } = { pid: '', terms: { ...DEFAULT_TERMS } };
const dealView: Screen = {
  render(app, id) {
    const w = app.w!; const p = w.players[id!]; const o = userOrg(w);
    const head = `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>${esc(p?.handle ?? 'Deal')}</h1></div>`;
    if (!p || !o || p.contract?.orgId === o.id) return `${head}<div class="panel dim">No deal to make.</div>`;
    if (deal.pid !== p.id) { deal.pid = p.id; deal.terms = { ...DEFAULT_TERMS }; }
    const t = deal.terms, wage = askingWage(w, p.id, t), a = agentOf(p), fee = signingFee(p, wage), cap = wageCap(w), bill = wageBill(w) + wage;
    const buyout = p.contract ? p.contract.buyout * (w.orgs[p.contract.orgId]?.isRival ? 1.5 : 1) : 0;
    const why = rosterLock(w) ?? (p.contract && !windowOpen(w.week) ? windowLine(w) : cap !== null && bill > cap ? `${w.biz!.backer!.name} cap the wage bill at ${money(cap)}. This makes it ${money(bill)}.` : o.money < buyout + fee + wage * 4 ? 'You need the fees and a month of wages in the bank.' : '');
    return `${head}
      ${a ? `<div class="panel" data-testid="deal-agent"><div class="row">${mono(a.name, a.color)}<div><div>${esc(a.name)}</div><div class="dim" style="font-size:12px">${esc(a.line)}${a.wants !== t.clause ? ' Asks 8% more without it.' : ''}</div></div></div></div>` : ''}
      <div class="panel"><h2><span>Length</span><span class="dim">weeks</span></h2><div class="seg">${TERM_WEEKS.map((n) => `<button class="${t.weeks === n ? 'on' : ''}" data-act="dealWeeks" data-arg="${n}">${n}</button>`).join('')}</div></div>
      <div class="panel"><h2><span>Clause</span></h2><div class="seg wrap">${(['none', 'release', 'winBonus', 'starter'] as Clause[]).map((c) => `<button class="${t.clause === c ? 'on' : ''}" data-act="dealClause" data-arg="${c}" data-testid="clause-${c}">${esc(CLAUSE_NAME[c])}</button>`).join('')}</div><div class="dim" style="font-size:12px;margin-top:6px" data-testid="clause-line">${esc(clauseLine(t.clause, wage))}</div></div>
      <div class="panel"><div class="kv"><span>Wage</span><span class="n" data-testid="deal-wage">${money(wage)}/wk</span></div>${buyout ? `<div class="kv"><span>Buyout to ${esc(w.orgs[p.contract!.orgId]?.name ?? '')}</span><span class="n">${money(buyout)}</span></div>` : ''}${fee ? `<div class="kv"><span>Agent's fee</span><span class="n">${money(fee)}</span></div>` : ''}<div class="kv"><span>Your bank</span><span class="n">${money(o.money)}</span></div>${cap !== null ? `<div class="kv"><span>Wage bill with them</span><span class="n ${bill > cap ? 'coral' : ''}">${money(bill)} of ${money(cap)}</span></div>` : ''}</div>
      ${why ? `<div class="why-off" data-testid="deal-why">${esc(why)}</div>` : ''}
      <button class="btn primary wide mt" data-act="dealSign" data-arg="${p.id}" data-testid="deal-sign" ${why ? `aria-disabled="true" data-why="${esc(why)}"` : ''}>${p.contract ? 'Pay and sign' : 'Sign'}</button>`;
  },
  actions: {
    dealWeeks: (app, n) => { deal.terms.weeks = Number(n); app.render(); },
    dealClause: (app, c) => { deal.terms.clause = c as Clause; app.render(); },
    dealSign: (app, id) => {
      const w = app.w!, p = w.players[id], t = { ...deal.terms }, wage = askingWage(w, id, t);
      const r = p.contract ? bidForPlayer(w, id, Math.ceil(p.contract.buyout * (w.orgs[p.contract.orgId]?.isRival ? 1.5 : 1)), wage, t) : offerContract(w, id, wage, t);
      if (r.ok) { feedback('reward'); deal.pid = ''; }
      toast(r.ok ? `${p.handle} signs.` : r.reason ?? 'No.');
      if (r.ok) app.pop(); else app.render();
    },
  },
};

const marketView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w);
    const role = (app as App & { mRole?: string }).mRole ?? 'all';
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser && (role === 'all' || p.role === role)).sort((a, b) => overall(b.stats) - overall(a.stats)).slice(0, 40);
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Free agents</h1></div>
      <div class="dim" style="font-size:12px;margin:0 4px 8px" data-testid="window-line">${esc(rosterLock(w) ?? windowLine(w))} Free agents sign at any time.</div>
      <div class="seg">${['all', 'duelist', 'initiator', 'controller', 'sentinel'].map((r) => `<button class="${role === r ? 'on' : ''}" data-act="mRole" data-arg="${r}">${r === 'all' ? 'All' : cap(r).slice(0, 4)}</button>`).join('')}</div>
      <div class="panel"><div class="list">${capList(fa.map((p) => playerRow(w, p, `${cap(p.role)} · ${Math.floor(ageOf(p, w.week))} · aim ${Math.round(p.stats.aim)} · ${money(o ? askingWage(w, p.id) : wageAsk(p, w.week))}/wk`)), 10, 'free agents', 'market-all')}</div></div>`;
  },
  actions: { mRole: (app, r) => { (app as App & { mRole?: string }).mRole = r; app.render(); } },
};

export const VIEWS: Record<string, Screen> = { player: playerView, market: marketView, deal: dealView };
void tierLabel;
