// Org: money, fans, sponsors, staff, facilities, skins, standing orders, saves.
import { coloursOpen } from '../../engine/unlocks';
import type { App, Screen } from '../app';
import { capList, esc, icon, money, num, mono, sparkline, toast } from '../dom';
import { userOrg, tierLabel, poolOf } from '../../engine/game';
import { staffMarket, hireStaff, buildFacility, skinTotal, SKIN_CAP } from '../../engine/career';
import { FACILITY_BUILD } from '../../engine/economy';
import { exportSave } from '../store';
import { isNative } from '../feel';
import type { StatKey } from '../../engine/types';
import { STAT_LABEL, STAT_KEYS } from '../../engine/types';
import { MAP_IDS } from '../../engine/maps/maps';
import { shelfHtml } from './climb';
import { unlocked } from '../../engine/ladder';
import { goalLeft } from '../../engine/business';

const LEDGER: Record<string, string> = { prize: 'Prizes and win bonuses', wages: 'Wages', sponsor: 'Sponsors', merch: 'Merch', staff: 'Staff', facilities: 'Facilities', transfers: 'Transfers and agents', stipend: 'Partner stipend', skins: 'Skins', backer: 'Backer', cut: 'Backer\u2019s cut', shares: 'Players\u2019 share', content: 'Streams' };

export function render(app: App): string {
  const w = app.w!; const o = userOrg(w);
  const orders = w.orders;
  const ledger = w.ledgerSeason;
  const entries = Object.entries(ledger).filter(([, v]) => v !== 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const skinPct = skinTotal(w);
  return `<div class="top"><div><h1>${esc(o?.name ?? 'Org')}</h1><div class="sub">${o ? `${esc(o.partner ? 'Partner org' : tierLabel(o.tier))} · rep ${Math.round(o.rep)}` : 'No org yet'}</div></div>${o ? `<div class="money"><div data-count="money" data-v="${Math.round(o.money)}" data-fmt="money">${money(o.money)}</div><div class="fans"><span data-count="fans" data-v="${o.fans}" data-fmt="int">${num(o.fans)}</span> fans</div></div>` : ''}</div>
  <div class="screen">
    ${o ? `<button class="panel li" style="width:100%;text-align:left" data-act="open" data-arg="business" data-testid="open-business"><div class="main"><div class="t">Business</div><div class="s">${w.biz?.backer ? `${esc(w.biz.backer.name)}: ${esc(w.biz.backer.goal.label.toLowerCase())}, ${goalLeft(w, w.biz.backer.goal)}` : 'Independent · prize split, streams, jerseys'}</div></div>${icon('chevron', 'ic s')}</button>` : ''}
    ${shelfHtml(app)}
    ${o ? `<div class="panel"><h2><span>Money</span>${sparkline(w.moneyHistory.slice(-30), 100, 26, '#C8F250')}</h2>${capList(entries.map(([k, v]) => `<div class="kv"><span>${esc(LEDGER[k] ?? k)}</span><span class="n ${v < 0 ? 'coral' : 'lime'}">${money(v)}</span></div>`), 4, 'lines', 'ledger-all') || '<div class="dim">No money moved this season.</div>'}</div>
    ${o && coloursOpen(w).length > 1 ? `<div class="panel"><h2><span>Team colour</span><span class="dim">${coloursOpen(w).length} open</span></h2><div class="swatches">${coloursOpen(w).map((c) => `<button class="swatch ${c === o.color ? 'on' : ''}" style="background:${c}" data-act="teamColour" data-arg="${c}" aria-label="colour ${c}"></button>`).join('')}</div></div>` : ''}
    <div class="dim" style="font-size:12px;margin:0 4px 8px">Fans grow with wins, stage, trophies and streamers; merch pays per fan. ${sparkline(w.fanHistory.slice(-30), 100, 18, '#F2C14E')}</div>
    <div class="panel"><h2><span>Sponsors</span></h2>${w.sponsors.filter((s) => !s.failed).map((s) => `<div class="kv"><span>${esc(s.name)}<div class="dim" style="font-size:12px">${esc(s.target.label)} by week ${s.target.byWeek % 56 + 1}${s.met ? ' · met' : ''}</div></span><span class="n">${money(s.perWeek)}/wk</span></div>`).join('') || '<div class="dim">None yet. Offers come with fans and results.</div>'}</div>
    <div class="panel"><h2><span>Staff</span><button class="btn small ghost" data-act="open" data-arg="staffMarket">Hire</button></h2>${w.staff.map((s) => `<div class="kv"><span class="row">${mono(s.name, s.color)}<span>${esc(s.name)}<div class="dim" style="font-size:12px">${esc(s.role)}${s.formerPlayer ? ' · your old self' : ''}</div></span></span><span class="n">${s.skill}</span></div>`).join('') || '<div class="dim">No coach, analyst or psychologist.</div>'}</div>
    <details class="panel" data-testid="org-facilities"><summary>Facilities</summary>${(['bootcamp', 'gaming', 'analysis'] as const).map((k) => { const lvl = w.facilities[k]; const next = FACILITY_BUILD[k][lvl + 1]; return `<div class="kv"><span>${esc({ bootcamp: 'Boot camp house', gaming: 'Gaming house', analysis: 'Analysis room' }[k])}<div class="dim" style="font-size:12px">level ${lvl}/3</div></span>${k === 'bootcamp' && !unlocked(w, 'bootcamp') ? '<span class="pill">Contender</span>' : next ? `<button class="btn small" data-act="build" data-arg="${k}">${money(next)}</button>` : '<span class="pill">max</span>'}</div>`; }).join('')}</details>
    <details class="panel" data-testid="org-skins"><summary>Skins <span class="dim">${(skinPct * 100).toFixed(1)}% / ${(SKIN_CAP * 100).toFixed(0)}% cap</span></summary><div class="bar"><i style="width:${(skinPct / SKIN_CAP) * 100}%"></i></div><div class="mt">${w.skins.slice(-12).map((s) => `<button class="chip ${s.equipped ? 'good' : ''} ${s.rarity === 'mythic' ? 'gold' : ''}" data-act="equip" data-arg="${s.id}">${esc(s.name)}</button>`).join('') || '<span class="dim">Skins drop from wins and sponsors.</span>'}</div></details>` : ''}
    <details class="panel" data-testid="org-orders"><summary>Standing orders</summary>
      <div class="dim" style="font-size:12px;margin-bottom:6px">Matches played while the app is closed follow these.</div>
      <div class="kv"><span>Pace</span><span class="seg" style="width:180px">${[-1, 0, 1].map((p) => `<button class="${orders.pace === p ? 'on' : ''}" data-act="pace" data-arg="${p}">${['Slow', 'Normal', 'Fast'][p + 1]}</button>`).join('')}</span></div>
      <div class="kv"><span>Auto timeouts</span><button class="btn small" data-act="autoTimeout">${orders.autoTimeout ? 'On' : 'Off'}</button></div>
      <div class="kv"><span>Eco discipline</span><span class="seg" style="width:180px">${[0.3, 0.6, 0.9].map((p) => `<button class="${Math.abs(orders.ecoDiscipline - p) < 0.05 ? 'on' : ''}" data-act="eco" data-arg="${p}">${p < 0.5 ? 'Loose' : p < 0.8 ? 'Normal' : 'Strict'}</button>`).join('')}</span></div>
      <div class="kv"><span>Third-party cups</span><button class="btn small" data-act="cups">${w.flags.skipCups === 1 ? 'Skip' : 'Enter'}</button></div>
      <div class="kv"><span>Map veto</span><button class="btn small" data-act="vetoAuto">${orders.vetoAuto ? 'Auto' : 'Mine'}</button></div>
      ${orders.vetoAuto ? '' : poolOf(w).map((m) => { const pick = orders.mapPicks?.[0] === m, ban = orders.mapBans?.[0] === m; return `<div class="kv"><span>${esc(m[0].toUpperCase() + m.slice(1))}</span><span class="seg" style="width:180px"><button class="${pick ? 'on' : ''}" data-act="mapPref" data-arg="pick|${m}">Pick</button><button class="${!pick && !ban ? 'on' : ''}" data-act="mapPref" data-arg="none|${m}">–</button><button class="${ban ? 'on' : ''}" data-act="mapPref" data-arg="ban|${m}">Ban</button></span></div>`; }).join('')}
      <div class="kv"><span>Training focus</span><select class="text" style="width:160px;min-height:36px" data-change="focus"><option value="">Balanced</option>${STAT_KEYS.map((k) => `<option value="${k}" ${w.trainingFocus === k ? 'selected' : ''}>${STAT_LABEL[k]}</option>`).join('')}</select></div>
    </details>
    <details class="panel" data-testid="org-save"><summary>Save</summary><div class="btns"><button class="btn" data-act="export">${icon('save', 'ic s')}Export</button><label class="btn" for="imp">Import<input id="imp" type="file" accept="application/json" style="display:none" data-change="importSave"></label></div><button class="btn ghost wide mt" data-act="resetGame">Start over</button></details>
  </div>`;
}

export const actions: Screen['actions'] = {
  teamColour: (app, c) => { const o = userOrg(app.w!); if (o) o.color = c; app.render(); },
  pace: (app, v) => { app.w!.orders.pace = Number(v); app.render(); },
  vetoAuto: (app) => { const o = app.w!.orders; o.vetoAuto = !o.vetoAuto; o.mapBans ??= []; o.mapPicks ??= []; app.render(); },
  mapPref: (app, arg) => {
    const [kind, m] = arg.split('|'); const o = app.w!.orders;
    o.mapBans = (o.mapBans ?? []).filter((x) => x !== m); o.mapPicks = (o.mapPicks ?? []).filter((x) => x !== m);
    if (kind === 'ban') o.mapBans.unshift(m); if (kind === 'pick') o.mapPicks.unshift(m);
    app.render();
  },
  autoTimeout: (app) => { app.w!.orders.autoTimeout = !app.w!.orders.autoTimeout; app.render(); },
  eco: (app, v) => { app.w!.orders.ecoDiscipline = Number(v); app.render(); },
  cups: (app) => { if (app.w!.flags.skipCups === 1) delete app.w!.flags.skipCups; else app.w!.flags.skipCups = 1; app.render(); },
  focus: (app, v) => { app.w!.trainingFocus = (v || null) as StatKey | null; app.render(); },
  build: (app, k) => { if (buildFacility(app.w!, k as 'bootcamp')) toast('Built.'); else toast('Not enough money.'); app.render(); },
  equip: (app, id) => {
    const s = app.w!.skins.find((x) => x.id === id); if (!s) return;
    s.equipped = !s.equipped;
    if (s.equipped && app.w!.skins.filter((x) => x.equipped).length > 5) { s.equipped = false; toast('Five equipped at most.'); }
    app.render();
  },
  export: async (app) => {
    const w = app.w!; const name = `five-stack-s${w.season}-day${w.day ?? 0}.json`;
    const b = exportSave(w);
    if (isNative()) {
      // round 5: on Android a download link does nothing; write the file and hand it to the share sheet
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const r = await Filesystem.writeFile({ path: name, data: await b.text(), directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: 'Five Stack save', files: [r.uri] });
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  resetGame: async (app) => { if (confirm('Delete this save and start over?')) await app.reset(); },
};

const staffView: Screen = {
  render(app) {
    const w = app.w!;
    const market = staffMarket(w);
    return `<div class="ohead"><button class="back" data-act="back">${icon('back')}</button><h1>Hire staff</h1></div><div class="panel"><div class="list">${market.map((s, i) => `<div class="li">${mono(s.name, s.color)}<div class="main"><div class="t">${esc(s.name)}</div><div class="s">${esc(s.role)} · skill ${s.skill} · ${money(s.wage)}/wk</div></div><button class="btn small" data-act="hire" data-arg="${i}">Hire</button></div>`).join('')}</div></div>`;
  },
  actions: { hire: (app, i) => { const s = staffMarket(app.w!)[Number(i)]; if (s && hireStaff(app.w!, s)) toast(`${s.name} starts Monday.`); else if (s?.role === 'analyst') toast('Analysts unlock in Advanced.'); app.pop(); } },
};
export const VIEWS: Record<string, Screen> = { staffMarket: staffView };
