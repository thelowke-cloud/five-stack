// Business (round 6): who backs you and what they want, how prize money is shared, streams and content, jersey drops.
import type { App, Screen } from '../app';
import { esc, icon, money, mono, toast } from '../dom';
import { userOrg } from '../../engine/game';
import {
  bizOf, BACKER, PRIZE, CONTENT, DROP, STREAM, stipendOf, wageCap, wageBill, goalLeft, leaveCost, leaveBacker, windowLine, rosterLock,
  streamers, streamLevel, dropBlocked, dropUnits, startDrop, type StreamLevel, type ContentLevel,
} from '../../engine/business';

const seg = (act: string, items: [string, string][], on: string) => `<div class="seg">${items.map(([v, l]) => `<button class="${v === on ? 'on' : ''}" data-act="${act}" data-arg="${v}" data-testid="${act}-${v.replace('|', '-')}">${esc(l)}</button>`).join('')}</div>`;
const small = (t: string) => `<div class="dim" style="font-size:12px;margin-top:6px">${esc(t)}</div>`;

function backerPanel(app: App): string {
  const w = app.w!, o = userOrg(w)!, b = bizOf(w).backer;
  if (!b) return `<div class="panel" data-testid="backer-none"><h2><span>Independent</span></h2><div class="dim" style="font-size:13px">Every prize is yours, and so is every bill. Orgs call once results bring your name up.</div></div>`;
  const cap = wageCap(w)!, cost = leaveCost(w);
  return `<div class="panel" data-testid="backer"><div class="row" style="margin-bottom:8px">${mono(b.name, b.color)}<div><div>${esc(b.name)}</div><div class="dim" style="font-size:12px">${esc(b.owner)}, ${esc(BACKER[b.kind].word)}</div></div></div>
    <div class="kv"><span>They want<div class="dim" style="font-size:12px" data-testid="backer-goal">${esc(b.goal.label)}</div></span><span class="n ${b.goal.byWeek - w.week <= 4 ? 'coral' : ''}">${esc(goalLeft(w, b.goal))}</span></div>
    <div class="kv"><span>Trust</span><span class="row" style="width:50%"><div class="bar" style="flex:1"><i class="${b.trust + BACKER.missed <= 0 ? 'coral' : ''}" style="width:${b.trust}%"></i></div><span class="num">${b.trust}</span></span></div>
    ${b.trust + BACKER.missed <= 0 ? '<div class="why-off">Miss this one and they pull out.</div>' : ''}
    <div class="kv"><span>They pay</span><span class="n lime">${money(stipendOf(o, b.kind))}/wk</span></div>
    <div class="kv"><span>They keep</span><span class="n coral">${Math.round(BACKER[b.kind].cut * 100)}% of prizes</span></div>
    <div class="kv"><span>Wage bill</span><span class="n ${wageBill(w) > cap ? 'coral' : ''}">${money(wageBill(w))} of ${money(cap)}</span></div>
    <div class="kv"><span>Deal ends</span><span class="n">${Math.max(0, b.untilWeek - w.week)} wks</span></div>
    <button class="btn small ghost mt" data-act="leaveAsk" data-testid="leave-backer" ${o.money < cost ? `aria-disabled="true" data-why="Leaving costs ${money(cost)}."` : ''}>Buy yourself out · ${money(cost)}</button></div>`;
}
function dropPanel(app: App): string {
  const w = app.w!, b = bizOf(w), why = dropBlocked(w);
  const body = b.drop ? `<div class="kv"><span>${b.drop.units - b.drop.left} of ${b.drop.units} sold</span><span class="n ${b.drop.revenue >= b.drop.cost ? 'lime' : 'coral'}">${money(b.drop.revenue - b.drop.cost)}</span></div><div class="bar"><i style="width:${((b.drop.units - b.drop.left) / b.drop.units) * 100}%"></i></div>`
    : why ? `<div class="dim" style="font-size:13px">${esc(why)}</div>`
      : `<div class="btns">${Object.keys(DROP.sizes).map((s) => { const n = dropUnits(w, s); return `<button class="btn small" data-act="jerseyDrop" data-arg="${s}" data-testid="drop-${s}">${n} shirts<span class="bsub">${money(n * DROP.cost)}</span></button>`; }).join('')}</div>${small(`Each costs $${DROP.cost} and sells for $${DROP.price}, for ${DROP.weeks} weeks. Winning sells more; what is left over is lost.`)}`;
  return `<div class="panel" data-testid="drop"><h2><span>Jersey drop</span></h2>${body}</div>`;
}

const businessView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w);
    const head = `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Business</h1></div>`;
    if (!o) return `${head}<div class="panel dim">With a team.</div>`;
    const b = bizOf(w), st = streamers(w);
    return `${head}
      ${backerPanel(app)}
      <div class="dim" style="font-size:12px;margin:0 4px 8px" data-testid="biz-window">${esc(rosterLock(w) ?? windowLine(w))}</div>
      <div class="panel" data-testid="split"><h2><span>The players\u2019 share of prizes</span></h2>${seg('prizeShare', PRIZE.steps.map((n) => [String(n), `${n}%`]), String(b.share))}${small(b.share === PRIZE.fair ? 'A fifth is what they expect.' : b.share > PRIZE.fair ? 'More than they expect: every payout lifts morale.' : 'Less than they expect: every payout costs morale.')}</div>
      <div class="panel" data-testid="content"><h2><span>Team content</span></h2>${seg('contentLevel', CONTENT.name.map((n, i) => [String(i), n]), String(b.content))}${small(b.content ? `Fans grow ${(CONTENT.fans[b.content] * 100).toFixed(1)}% a week faster. Every starter gets ${CONTENT.fatigue[b.content]} fatigue a week.` : 'Cameras bring fans and cost rest.')}</div>
      ${st.length ? `<div class="panel" data-testid="streams"><h2><span>Streams</span></h2>${st.map((p) => `<div class="row between" style="margin-bottom:6px"><span>${esc(p.handle)}</span><span style="width:190px">${seg('streamLevel', [[`${p.id}|0`, 'Off'], [`${p.id}|1`, 'Some'], [`${p.id}|2`, 'Lots']], `${p.id}|${streamLevel(w, p.id)}`)}</span></div>`).join('')}${small(`Pays ${money(Math.round(o.fans * STREAM.perFan))} a week each, double for lots, which also costs ${STREAM.fatigue[2]} fatigue. Off, they sulk.`)}</div>` : ''}
      ${dropPanel(app)}`;
  },
  actions: {
    prizeShare: (app, n) => { bizOf(app.w!).share = Number(n); app.render(); },
    contentLevel: (app, n) => { bizOf(app.w!).content = Number(n) as ContentLevel; app.render(); },
    streamLevel: (app, a) => { const [id, n] = a.split('|'); bizOf(app.w!).streams[id] = Number(n) as StreamLevel; app.render(); },
    jerseyDrop: (app, s) => { const r = startDrop(app.w!, s); toast(r.ok ? 'Printed. On sale from next week.' : r.reason ?? 'No.'); app.render(); },
    leaveAsk: (app) => { const w = app.w!; app.confirm = { text: `Pay ${money(leaveCost(w))} and leave ${bizOf(w).backer?.name ?? 'them'}?`, yes: 'Pay and leave', no: 'Stay', act: 'leaveBacker' }; app.render(); },
    leaveBacker: (app) => { toast(leaveBacker(app.w!) ? 'Independent again.' : 'Not enough money.'); app.render(); },
  },
};
export const VIEWS: Record<string, Screen> = { business: businessView };
