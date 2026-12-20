// The front door and the tree: title screen, new career, settings, the main menu of large buttons
// with live status lines, the pages that replaced the dashboard, News, and the away summary.
import type { App, Screen } from '../app';
import { esc, icon, money, ago, mono, toast } from '../dom';
import { userOrg, userPlayer, nextUserMatch, tierLabel, involvesUser } from '../../engine/game';
import { rankName, IMMORTAL3_RR, overall } from '../../engine/player';
import { DRILLS, canFormTeam, FORM_RR, drillOpen, drillId } from '../../engine/solo';
import { focusOf, focusWord, FOCUS, planLabel } from '../../engine/plan';
import { isOpen, lockReason, nextUnlocks } from '../../engine/unlocks';
import { currentPlan } from '../../engine/solo';
import { STAT_LABEL } from '../../engine/types';
import { PACING } from '../../engine/pacing';
import { winChance, oppOf, cap, statBars, SHORT_TIER } from '../helpers';
import { prepPanel } from './tactics';
import { dayStrip } from './day';
import { gamesLeft, dayOf, morningOf, whenDay } from '../../engine/days';
import { belongRr } from '../../engine/solo';
import { trackPanel, idlePanel } from './climb';
import { PLAY_STYLES } from '../../engine/styles';
import { feedHtml, relevantFeed } from './home';
import { promotionTrack, winsToClinch, idleOffer, unlocked } from '../../engine/ladder';
import { playOf, bookOf } from '../../engine/playbook';
import type { World } from '../../engine/world';
import type { Org } from '../../engine/types';
import { blendName, mainStyle } from '../../engine/style';
import { sortTable } from '../../engine/comps';
import { settings, setSetting, feedback } from '../feel';
import { versionLine } from '../version';
import { SAVE_VERSION } from '../../engine/world';
import { histOf, formerIn, FORMER_FORM } from '../../engine/history';
import type { StatKey } from '../../engine/types';

// ---------------------------------------------------------------- shared chrome
export function pageHead(title: string, right = ''): string {
  return `<div class="ohead"><button class="back" data-act="back" aria-label="Back">${icon('back')}</button><h1>${esc(title)}</h1>${right}</div>`;
}
export function confirmHtml(c: { text: string; yes: string; no: string }): string {
  return `<div class="sheet" data-testid="confirm"><div class="card drama"><p>${esc(c.text)}</p><div class="btns"><button class="btn" data-act="confirmNo">${esc(c.no)}</button><button class="btn primary" data-act="confirmYes">${esc(c.yes)}</button></div></div></div>`;
}
export function catchingHtml(app: App): string {
  const c = app.catching!;
  return `<div class="moment catching" data-testid="catching"><div class="kicker">While you were away</div><div class="title" style="font-size:24px">Catching up on ${c.total} weeks</div><div class="bar wide" style="width:220px;margin-top:18px"><i id="catchbar" style="width:100%;transform-origin:left;transform:scaleX(${c.done / Math.max(1, c.total)})"></i></div></div>`;
}

// ---------------------------------------------------------------- title, new career, settings
const titleView: Screen = {
  render(app) {
    const w = app.w;
    const o = w ? userOrg(w) : null;
    const sub = w ? (o ? `${o.name} · ${o.partner ? 'Partner org' : tierLabel(o.tier)}` : `${userPlayer(w).handle} · solo queue`) : 'No career yet';
    return `<div class="title-screen" data-testid="title">
      <div class="kick">A career in five</div>
      <div class="logo">Five Stack</div>
      <div class="dim">One ranked player. Then a team. Then the org.</div>
      <div class="title-buttons">
        <button class="btn big ${w ? 'primary' : 'off'}" data-act="continueGame" ${w ? '' : 'aria-disabled="true" data-why="No career yet: start a new one."'} data-testid="t-continue">Continue<span class="bsub">${esc(sub)}</span></button>
        <button class="btn big ${w ? '' : 'primary'}" data-act="open" data-arg="newCareer" data-testid="t-new">New career</button>
        <button class="btn big" data-act="open" data-arg="settings">Settings</button>
      </div>
      ${updateNote(app)}
      <div class="dim version" data-testid="version">${esc(versionLine())}</div>
    </div>`;
  },
};
/** Round 5: the first run after an update that changed the save says so once, and where the backup is. */
function updateNote(app: App): string {
  if (app.migratedFrom == null || localStorage.getItem('fs.updateNoted') === String(SAVE_VERSION)) return '';
  return `<div class="panel update-note" data-testid="update-note"><div style="font-size:13px">This update moved your save from version ${app.migratedFrom} to ${SAVE_VERSION}. Your career came with it.</div><div class="dim" style="font-size:12px;margin-top:4px">Settings has Export and Import, to keep a copy of the save outside the game.</div><div class="btns"><button class="btn small" data-act="open" data-arg="settings">Settings</button><button class="btn small ghost" data-act="dismissUpdate">Got it</button></div></div>`;
}
const newCareerView: Screen = {
  render(app) {
    return `${pageHead('New career')}
      <div class="panel"><div class="dim" style="font-size:13px;margin-bottom:8px">You start as a seventeen-year-old in solo queue.</div>
        <input id="handle" class="text" maxlength="14" placeholder="Your handle" autocomplete="off" />
        ${app.hasSave ? '<div class="coral mt" style="font-size:12px">This replaces the saved career.</div>' : ''}
        <button class="btn primary wide mt" data-act="start">Start in solo queue</button></div>
      <div class="panel"><label class="btn ghost wide" for="importFile">Import a save<input id="importFile" type="file" accept="application/json" style="display:none" data-change="importSave"></label></div>`;
  },
};
const settingsView: Screen = {
  render(app) {
    const s = settings();
    const row = (k: keyof typeof s, name: string, sub: string) => `<div class="kv toggle-row"><span>${esc(name)}<div class="dim" style="font-size:12px">${esc(sub)}</div></span><button class="btn small ${s[k] ? 'on' : ''}" data-act="toggleSetting" data-arg="${k}" data-testid="set-${k}" role="switch" aria-checked="${s[k]}">${s[k] ? 'On' : 'Off'}</button></div>`;
    return `${pageHead('Settings')}<div class="panel">${row('haptics', 'Haptics', 'A short tick on taps, a stronger one on rewards')}${row('sound', 'Sounds', 'Quiet interface sounds')}${row('reduceMotion', 'Reduce motion', 'No slides, counts or bursts')}${row('clutchCards', 'Clutch cards', 'Off: your plan\u2019s risk decides clutches for you')}</div>
      <div class="panel"><h2><span>Viewer</span></h2>
        <div class="kv toggle-row"><span>Vision cones<div class="dim" style="font-size:12px">When to draw where players look</div></span><span class="seg small-seg">${(['off', 'tap', 'mine', 'all'] as const).map((v) => `<button class="${s.cones === v ? 'on' : ''}" data-act="setChoice" data-arg="cones|${v}" data-testid="set-cones-${v}">${({ off: 'Off', tap: 'On tap', mine: 'Mine', all: 'All' } as const)[v]}</button>`).join('')}</span></div>
        <div class="kv toggle-row"><span>Sound rings<div class="dim" style="font-size:12px">Only the ones that changed something, or every sound</div></span><span class="seg small-seg">${(['changed', 'all'] as const).map((v) => `<button class="${s.rings === v ? 'on' : ''}" data-act="setChoice" data-arg="rings|${v}">${v === 'changed' ? 'Telling' : 'All'}</button>`).join('')}</span></div></div>
      <div class="panel" data-testid="save-panel"><h2><span>Save</span></h2><div class="dim" style="font-size:12px;margin-bottom:8px">A copy of the career as a file. Import replaces the career in the game with the file's.</div>
        <div class="btns">${app.w ? `<button class="btn" data-act="export" data-testid="export-save">${icon('save', 'ic s')}Export</button>` : ''}<label class="btn" for="setImport">Import<input id="setImport" type="file" accept="application/json" style="display:none" data-change="importSave"></label></div></div>
      <div class="dim version" data-testid="settings-version">${esc(versionLine())}</div>`;
  },
};

// ---------------------------------------------------------------- the main menu
interface Item { kind: string; arg?: string; icon: string; name: string; status: string; dot?: boolean; testid: string; locked?: string }
const SHORT = SHORT_TIER;
export { SHORT_TIER };

export function unreadNews(app: App): number {
  const w = app.w!; const seen = Number(localStorage.getItem('fs.newsSeen') ?? 0);
  return relevantFeed(w).filter((f) => f.id > seen).length;
}
function soloItems(app: App): Item[] {
  const w = app.w!, s = w.solo, me = userPlayer(w), now = app.now();
  const f = Math.round(focusOf(w, now));
  const contacts = s.contacts.filter((id) => w.players[id] && !w.players[id].contract).length;
  const lock = (id: string) => (isOpen(w, id) ? undefined : lockReason(w, id));
  const items: Item[] = [
    { kind: 'ranked', icon: 'play', name: 'Play ranked', testid: 'm-ranked', dot: f >= 85, status: s.placementsLeft > 0 ? `${s.placementsLeft} placements left` : `${rankName(me.rr)} · focus ${f}` },
    { kind: 'train', icon: 'dumbbell', name: 'Train', testid: 'm-train', dot: (s.drills ?? 0) === 0, status: s.weekFocus ? `Focus: ${STAT_LABEL[s.weekFocus]}` : (s.drills ?? 0) ? `${s.drills} drill${s.drills === 1 ? '' : 's'} today` : 'Drill blocks' },
    { kind: 'pugs', icon: 'users', name: 'Pick-up games', testid: 'm-pugs', status: `${contacts} of ${PACING.contactsToForm} contacts`, locked: lock('pugs') },
    { kind: 'tryouts', icon: 'eye', name: 'Tryouts', testid: 'm-tryouts', dot: s.tryoutOffers.length > 0, status: s.tryoutOffers.length ? `${s.tryoutOffers.length} offer${s.tryoutOffers.length > 1 ? 's' : ''} waiting` : 'No offers yet', locked: lock('tryouts') },
    { kind: 'player', arg: me.id, icon: 'person', name: 'My player', testid: 'm-player', status: `Overall ${Math.round(overall(me.stats))}` },
  ];
  if (canFormTeam(w)) items.unshift({ kind: 'formTeam', icon: 'star', name: 'Form your team', testid: 'm-form', dot: true, status: 'Register in Open' });
  else if (me.peakRr < FORM_RR) items.push({ kind: 'pugs', icon: 'star', name: 'Form a team', testid: 'm-form', status: `At ${rankName(FORM_RR)}`, locked: `At ${rankName(FORM_RR)}` });
  // what you can use now first, bright; what opens next after it, dim, with its condition
  return [...items.filter((x) => !x.locked), ...items.filter((x) => x.locked)];
}
function teamItems(app: App): Item[] {
  const w = app.w!, o = userOrg(w)!, now = app.now();
  const m = nextUserMatch(w);
  const held = Object.values(w.matches).some((x) => !x.played && involvesUser(w, x) && dayOf(w, x.at) <= dayOf(w));
  let next = 'No fixture yet';
  if (m) { const opp = w.orgs[oppOf(w, m)]; next = dayOf(w, m.at) <= dayOf(w) ? `Today vs ${opp?.tag ?? '?'}: ready` : `vs ${opp?.tag ?? '?'} ${whenDay(w, m.at)}`; }
  else if (idleOffer(w, now)) next = 'Quick cup open';
  const st = o.roster.map((id) => w.players[id]).filter(Boolean);
  const tired = st.slice(0, 5).filter((p) => p.fatigue > 60).length;
  const ps = playOf(w, o);
  const unseen = w.prospects.filter((p) => p.status === 'open' && !p.seen);
  const scout = unseen.length ? (() => { const sc = w.scouts.find((x) => x.id === unseen[unseen.length - 1].scoutId); return `${unseen.length === 1 ? 'One name' : `${unseen.length} names`} back`; })()
    : w.scouts.some((x) => x.trip) ? `${w.scouts.filter((x) => x.trip).length} scout${w.scouts.filter((x) => x.trip).length > 1 ? 's' : ''} out` : 'Scouts at home';
  const t = promotionTrack(w);
  let compete = t?.place ? `${t.place} of ${t.of}` : t?.division ?? '';
  const lg = Object.values(w.comps).find((c) => !c.done && c.kind === 'ladder' && !c.parent && c.teams.includes(o.id));
  if (lg) { const k = winsToClinch(lg, w, o.id, lg.playoffTop ?? 4); if (k !== null && k > 0) compete = `${k} win${k > 1 ? 's' : ''} to playoff`; else if (k === 0) compete = 'Playoff safe'; }
  const sponsors = w.sponsors.filter((s) => !s.failed && w.week <= s.endWeek).length;
  const items: Item[] = [
    { kind: 'next', icon: 'play', name: 'Next match', testid: 'm-next', dot: held || (!!m && m.at <= now), status: next },
    { kind: 'squad', icon: 'squad', name: 'Squad', testid: 'm-squad', dot: tired > 0, status: `${st.length} players${tired ? ` · ${tired} tired` : ''}` },
    { kind: 'tactics', icon: 'triangle', name: 'Tactics', testid: 'm-tactics', status: `${blendName(ps.blend)} · ${Math.round(ps.fam[mainStyle(ps.blend)] * 100)}%` },
    { kind: 'playbook', icon: 'film', name: 'Playbook', testid: 'm-playbook', status: bookStatus(w, o) },
    { kind: 'scout', icon: 'scout', name: 'Scout', testid: 'm-scout', dot: unseen.length > 0, status: scout, locked: isOpen(w, 'scout') ? undefined : lockReason(w, 'scout') },
    { kind: 'compete', icon: 'compete', name: 'Compete', testid: 'm-compete', status: compete },
    { kind: 'org', icon: 'org', name: 'Org', testid: 'm-org', dot: o.money < 0, locked: isOpen(w, 'org') ? undefined : lockReason(w, 'org'), status: `<span data-count="money" data-v="${Math.round(o.money)}" data-fmt="money">${money(o.money)}</span> · ${sponsors} sponsor${sponsors === 1 ? '' : 's'}` },
  ];
  if (w.stage === 'captain') items.splice(1, 0, { kind: 'ranked', icon: 'bolt', name: 'Your ranked', testid: 'm-ranked', status: `${rankName(userPlayer(w).rr)} · focus ${Math.round(focusOf(w, now))}` });
  if (w.stage === 'owner') items.push({ kind: 'staff', icon: 'users', name: 'Staff and scouts', testid: 'm-staff', status: `${w.staff.length} staff · ${w.scouts.length} scouts` });
  return items;
}
/** The playbook in one line: plays active across the pool, and how well they are known on average. */
function bookStatus(w: World, o: Org): string {
  const b = bookOf(w, o);
  const ids = Object.values(b.active).flatMap((x) => [...x.atk, ...x.def]);
  const fam = ids.length ? ids.reduce((a, id) => a + (b.fam[id] ?? 0), 0) / ids.length : 0;
  return `${ids.length} plays · ${Math.round(fam * 100)}% known`;
}
/** Round 5b: a lock reason short enough for a tile ("In about 4 games", "With a team", "In Elite"). */
function shortLock(r: string): string {
  const g = r.match(/about (\d+) games?/); if (g) return `In about ${g[1]} game${g[1] === '1' ? '' : 's'}`;
  if (/about a game/.test(r)) return 'In about a game';
  if (/once you have a team/i.test(r)) return 'With a team';
  const st = r.match(/all four styles \((\d) of 4\)/); if (st) return `Styles played: ${st[1]} of 4`;
  const t = r.match(/^Opens in ([A-Z][a-z]+)\.$/); if (t) return `In ${t[1]}`;
  const k = r.match(/^Opens at (.+?),/); if (k) return `At ${k[1]}`;
  return r;
}
function itemHtml(it: Item): string {
  const lock = it.locked ? ` aria-disabled="true" data-why="${esc(it.locked)}"` : '';
  return `<button class="menu-item${it.locked ? ' locked' : ''}" data-act="open" data-arg="${esc(it.kind)}${it.arg ? `|${esc(it.arg)}` : ''}" data-testid="${it.testid}"${lock}>
    <span class="mi-icon">${icon(it.locked ? 'lock' : it.icon)}</span><span class="mi-text"><span class="mi-name">${esc(it.name)}${it.dot ? '<i class="dot" aria-label="needs attention"></i>' : ''}</span><span class="mi-status">${it.locked ? esc(shortLock(it.locked)) : it.status}</span></span>${icon('chevron', 'ic s mi-chev')}</button>`;
}
function trackStrip(app: App): string {
  const w = app.w!; const t = promotionTrack(w); const o = userOrg(w);
  if (!t || !o) return '';
  const steps = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers'];
  const cur = steps.indexOf(o.tier === 'amateur' ? 'open' : o.tier);
  return `<button class="track-strip" data-act="open" data-arg="compete" data-testid="track-strip"><div class="ts-steps">${steps.map((s, i) => `<i class="${i < cur ? 'done' : i === cur ? 'cur' : ''}" title="${esc(tierLabel(s))}"></i>`).join('')}</div><div class="ts-line"><b>${esc(SHORT[o.tier] ?? tierLabel(o.tier))}</b> ${esc(t.need)}</div></button>`;
}
/** The next two unlocks with progress (menu and result screen). */
export function unlockStrip(app: App): string {
  // round 5: one line on the menu (the menu stays one screen at 360x640)
  const nx = nextUnlocks(app.w!, 1);
  if (!nx.length) return '';
  return `<div class="unlock-strip one" data-testid="unlock-strip">${nx.map((u) => `<div class="us-item">${icon('lock', 'ic s')}<b>${esc(u.item.name)}</b><span class="bar thin"><i style="width:${Math.round(u.progress * 100)}%"></i></span><span class="us-why">${esc(shortLock(u.reason))}</span></div>`).join('')}</div>`;
}
export function unlockCards(app: App): string {
  const nx = nextUnlocks(app.w!, 2);
  if (!nx.length) return '';
  return `<div class="unlock-strip" data-testid="unlock-strip">${nx.map((u) => `<div class="us-item"><div class="us-head">${icon('lock', 'ic s')}<b>${esc(u.item.name)}</b></div><div class="bar thin"><i style="width:${Math.round(u.progress * 100)}%"></i></div><div class="us-why">${esc(u.reason)}</div></div>`).join('')}</div>`;
}
const menuView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w);
    const items = w.stage === 'solo' ? soloItems(app) : teamItems(app);
    const n = unreadNews(app);
    const firstLocked = items.findIndex((x) => x.locked);
    items.splice(firstLocked < 0 ? items.length : firstLocked, 0, { kind: 'news', icon: 'news', name: 'News', testid: 'm-news', dot: n > 0, status: n ? `${n} unread` : 'Nothing new' });
    const head = o ? `<div class="mh-name">${esc(o.name)}</div><div class="mh-sub">${esc(o.partner ? 'Partner org' : tierLabel(o.tier))} · <span data-count="fans" data-v="${o.fans}" data-fmt="int">${o.fans}</span> fans</div>`
      : `<div class="mh-name">${esc(userPlayer(w).handle)}</div><div class="mh-sub">Solo queue · ${esc(rankName(userPlayer(w).rr))}</div>`;
    return `<div class="menu-head"><div>${head}</div><button class="back" data-act="open" data-arg="settings" aria-label="Settings" data-testid="m-settings">${icon('gear')}</button></div>
      ${dayStrip(app)}
      ${w.stage !== 'solo' ? trackStrip(app) : ''}
      ${unlockStrip(app)}
      <div class="menu" data-testid="menu">${items.map(itemHtml).join('')}</div>`;
  },
};

/** Round 5: which way rank is heading, when it is far from where the stats belong. */
function rankDirection(me: import('../../engine/types').Player): string {
  const gap = belongRr(me) - me.rr;
  if (Math.abs(gap) < 120) return '';
  return `<div class="dim mt" style="font-size:12px" data-testid="rank-direction">${gap > 0 ? `You are playing above this rank: your level is about ${esc(rankName(Math.round(belongRr(me))))}, and wins here count for more.` : `This rank is above your level for now (about ${esc(rankName(Math.round(belongRr(me))))}): losses here cost more.`}</div>`;
}
// ---------------------------------------------------------------- solo pages
const rankedView: Screen = {
  render(app) {
    const w = app.w!; const me = userPlayer(w); const s = w.solo; const now = app.now();
    const f = Math.round(focusOf(w, now));
    const last = s.lastMatchId ? w.details[s.lastMatchId] : null; const lastH = s.history[s.history.length - 1];
    const review = s.reviewFor && w.details[s.reviewFor] && isOpen(w, 'review');
    return `${pageHead('Ranked')}
      <div class="panel"><div class="row between"><div class="rank">${esc(s.placementsLeft > 0 ? 'Unranked' : rankName(me.rr))}</div><div class="dim">${s.placementsLeft > 0 ? `${s.placementsLeft} placement${s.placementsLeft > 1 ? 's' : ''} left` : `<span data-count="rr" data-v="${me.rr % 100}">${me.rr % 100}</span> RR`}</div></div><div class="bar" style="margin-top:8px"><i data-bar="rr" style="width:${me.rr >= 2400 ? 100 : me.rr % 100}%"></i></div>${rankDirection(me)}</div>
      <div class="panel"><h2><span>Focus</span><span class="dim"><b class="num">${f}</b> ${esc(focusWord(f))}</span></h2>
        <div class="bar"><i class="${f < 50 ? 'coral' : ''}" style="width:${f}%"></i></div>
        <div class="dim" style="font-size:12px;margin-top:6px">${f >= FOCUS.sharpAbove ? `Sharp. About ${gamesLeft(f)} more game${gamesLeft(f) === 1 ? '' : 's'} before the tired line.` : f >= 40 ? 'Fading: worse aim and consistency. Sleep brings it back; a break gives a little.' : 'Tired: you play worse and may start a game tilted. Only sleep brings it back.'}</div>
        <button class="btn primary wide mt" data-act="ranked" data-testid="ranked-setup">${icon('play', 'ic s')}Set up a game</button>
        <div class="btns mt"><button class="btn" data-act="rankedAgain" data-testid="ranked-again">Same as last time<span class="bsub">${esc(s.style && s.style !== 'custom' ? PLAY_STYLES[s.style].name : s.custom?.name ?? planLabel(currentPlan(w)))} · ${s.autoplay === false ? 'Play it' : 'Autopilot'}</span></button><button class="btn" data-act="takeBreak" data-testid="break">Take a break</button></div>
        ${lastH ? `<div class="row between mt"><span class="dim" style="font-size:13px">Last: <span class="${lastH.win ? 'lime' : 'coral'}">${lastH.win ? 'Win' : 'Loss'}</span> on ${esc(cap(lastH.map))}, ${lastH.k}/${lastH.d}/${lastH.a}, ${lastH.rrDelta >= 0 ? '+' : '\u2212'}${Math.abs(lastH.rrDelta)} RR</span>${last ? `<button class="btn small" data-act="open" data-arg="result|${s.lastMatchId}">${icon('film', 'ic s')}Result</button>` : ''}</div>` : ''}
        ${review ? `<button class="btn wide mt" data-act="open" data-arg="review|${s.reviewFor}" data-testid="review-open">Review the last game</button>` : ''}
      </div>
      <div class="panel"><div class="prog">${icon('star', 'ic s')} ${esc(rankName(FORM_RR))} lets you register a team${me.peakRr >= FORM_RR ? ' <span class="lime">· done</span>' : ''}.</div><div class="prog mt">${icon('bolt', 'ic s')} Immortal 3 unlocks Contender and Invite${me.peakRr >= IMMORTAL3_RR ? ' <span class="lime">· done</span>' : ''}.</div></div>`;
  },
};
const trainView: Screen = {
  render(app) {
    const w = app.w!; const s = w.solo; const now = app.now(); const me = userPlayer(w);
    const f = Math.round(focusOf(w, now));
    const n = s.drills ?? 0;
    return `${pageHead('Train')}
      <div class="panel"><h2><span>Drills</span><span class="dim">${n ? `${n} this session` : 'instant'}</span></h2>
        <div class="dim" style="font-size:12px;margin-bottom:8px">A drill block costs the same focus as a ranked game (yours: ${f}). A day of drills grows more than a day of ranked, with no rank and no contacts. Each block today is worth a little less than the last.</div>
        <div class="grid2">${(Object.keys(DRILLS) as StatKey[]).map((k) => drillOpen(w, k) ? `<button class="btn small ${s.weekFocus === k ? 'on' : ''}" data-act="train" data-arg="${k}" data-testid="drill-${k}">${esc(DRILLS[k].name)}<span class="bsub">${esc(STAT_LABEL[k])}${s.weekFocus === k ? ' · focus' : ''}</span></button>` : `<button class="btn small off" aria-disabled="true" data-why="${esc(lockReason(w, drillId(k)))}" data-testid="drill-${k}">${icon('lock', 'ic s')}${esc(DRILLS[k].name)}<span class="bsub">${esc(lockReason(w, drillId(k)))}</span></button>`).join('')}</div></div>
      <div class="panel"><h2><span>Weekly focus</span>${isOpen(w, 'weekly') ? '' : `<span class="dim">${icon('lock', 'ic s')}</span>`}</h2>
        ${isOpen(w, 'weekly') ? `<div class="seg wrap">${(Object.keys(DRILLS) as StatKey[]).map((k) => `<button class="${s.weekFocus === k ? 'on' : ''}" data-act="weekFocus" data-arg="${k}">${esc(STAT_LABEL[k])}</button>`).join('')}</div><div class="dim" style="font-size:12px;margin-top:6px">Drills on this stat count 30% more.</div>` : `<div class="why-off">${esc(lockReason(w, 'weekly'))}</div>`}</div>
      <div class="panel"><div class="btns">${isOpen(w, 'warmup') ? '<button class="btn" data-act="open" data-arg="reaction">Reaction test<span class="bsub">Best of five, a better start next game</span></button>' : ''}<button class="btn" data-act="takeBreak">Take a break</button></div></div>
      <div class="panel"><h2><span>${esc(me.handle)}</span><span class="dim">${Math.round(overall(me.stats))} overall</span></h2>${statBars(me, { gains: (app as App & { gains?: Partial<Record<StatKey, number>> }).gains })}</div>`;
  },
};
const pugsView: Screen = {
  render(app) {
    const w = app.w!; const s = w.solo; const me = userPlayer(w);
    const contacts = s.contacts.map((id) => w.players[id]).filter((p) => p && !p.contract);
    return `${pageHead('Pick-up games')}
      <div class="panel"><div class="dim" style="font-size:13px">Five strangers, one map. You meet people; some of them keep your number.</div>
        <button class="btn primary wide mt" data-act="pug" data-testid="pug-play">Play a pick-up game<span class="bsub">focus \u2212${FOCUS.pug}</span></button></div>
      <div class="panel"><h2><span>Contacts</span><span class="dim">${contacts.length}/${PACING.contactsToForm}</span></h2><div class="list">${contacts.map((p) => `<div class="li" data-act="open" data-arg="player|${p.id}">${mono(p.handle, '#A3ACB8')}<div class="main"><div class="t">${esc(p.handle)}</div><div class="s">${cap(p.role)} · ${esc(rankName(p.rr))}</div></div><span class="num">${Math.round(overall(p.stats))}</span></div>`).join('') || '<div class="dim">Nobody yet.</div>'}</div>
        <button class="btn wide mt ${canFormTeam(w) ? 'primary' : ''}" data-act="open" data-arg="formTeam" ${canFormTeam(w) ? '' : `disabled data-why="Needs ${PACING.contactsToForm} contacts and ${rankName(FORM_RR)}"`}>Form your team</button>
        ${canFormTeam(w) ? '' : `<div class="why-off">Needs ${PACING.contactsToForm} free contacts and a peak of ${esc(rankName(FORM_RR))} (yours: ${esc(rankName(me.peakRr))}).</div>`}</div>`;
  },
};
const tryoutsView: Screen = {
  render(app) {
    const w = app.w!; const s = w.solo;
    return `${pageHead('Tryouts')}<div class="panel">${s.tryoutOffers.length ? s.tryoutOffers.map((id) => `<div class="row between"><div class="row">${mono(w.orgs[id].name, w.orgs[id].color)}<div><div>${esc(w.orgs[id].name)}</div><div class="dim" style="font-size:12px">${esc(tierLabel(w.orgs[id].tier))} ladder team</div></div></div><button class="btn small primary" data-act="tryout" data-arg="${id}">Go</button></div>`).join('') : '<div class="dim">No offers yet. Teams notice ranked results.</div>'}</div>`;
  },
};

// ---------------------------------------------------------------- team pages
/** Head-to-head, and former players who want to prove you wrong. */
function rivalsLine(app: App, oppId: string): string {
  const w = app.w!; const h = histOf(w);
  const t = h.h2h[oppId]; const fm = formerIn(w, oppId).map((id) => w.players[id]?.handle).filter(Boolean);
  if (!t && !fm.length) return '';
  return `<div class="rivals" data-testid="h2h">${t ? `<span>Head to head <b class="num">${t[0]}-${t[1]}</b></span>` : ''}${fm.length ? `<span>${fm.map((n) => `<span class="pill former">former player</span> ${esc(n!)}`).join(' ')} <span class="dim">wants to prove you wrong: form +${FORMER_FORM}</span></span>` : ''}</div>`;
}
const nextView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w)!; const now = app.now();
    const m = nextUserMatch(w);
    let next = `<div class="panel"><h2><span>Next match</span></h2><div class="dim">No fixture yet.</div></div>`;
    if (m) {
      const oppId = oppOf(w, m); const opp = w.orgs[oppId]; const c = w.comps[m.compId];
      const pc = winChance(w, m, o.id); const ready = dayOf(w, m.at) <= dayOf(w);   // round 5: a match is ready on its day
      next = `<div class="panel next" data-testid="next-match"><h2><span>${esc(c?.name ?? '')} · ${esc(m.label)}</span><span class="dim">bo${m.bo}${m.map ? ` · ${esc(cap(m.map))}` : ''}${c?.lan ? ' · on stage' : ' · online'}</span></h2>
        <div class="vs"><div class="team">${mono(o.name, '#C8F250')}<span>${esc(o.tag)}</span></div><div class="countdown">${ready ? 'Today' : cap(whenDay(w, m.at))}</div><div class="team">${esc(opp?.tag ?? '?')}${opp ? mono(opp.name, opp.color) : ''}</div></div>
        <div><div class="row between dim" style="font-size:12px;margin-bottom:4px"><span>Win chance ${Math.round(pc * 100)}%</span><span>${esc(opp?.name ?? '')}${opp?.isRival ? ' · rival' : ''}</span></div><div class="wcbar"><i style="width:${pc * 100}%"></i><i style="width:${(1 - pc) * 100}%"></i></div></div>
        ${rivalsLine(app, oppId)}
        ${ready ? `<div class="btns"><button class="btn primary" data-act="watchMatch" data-arg="${m.id}">${icon('play', 'ic s')}Play it</button><button class="btn" data-act="instantMatch" data-arg="${m.id}">Autopilot</button></div>` : ''}
          ${`<div class="btns"><button class="btn" data-act="open" data-arg="lineup|${m.id}" data-testid="lineup-open">Lineup</button><button class="btn" data-act="open" data-arg="opp|${oppId}">Their file</button></div>`}
        ${!m.map ? `<button class="btn wide mt" data-act="open" data-arg="veto|${m.id}" data-testid="veto-open">${icon('swap', 'ic s')}Veto${w.vetoPlan?.matchId === m.id ? ' · set' : ' · standing orders'}</button>` : ''}
        ${ready ? '' : `<div class="dim" style="font-size:12px">${icon('clock', 'ic s')} It waits for you: nothing is played without you.</div>`}</div>`;
    }
    const held = Object.values(w.matches).filter((x) => !x.played && involvesUser(w, x) && dayOf(w, x.at) <= dayOf(w) && x.id !== m?.id);
    const lastM = Object.values(w.matches).filter((x) => x.played && involvesUser(w, x) && x.detail && w.details[x.detail]).sort((a, b) => b.at - a.at)[0];
    const lastHtml = lastM ? (() => { const d = w.details[lastM.detail!]; const won = d.winner === 0; const opp = w.orgs[d.vs]; return `<div class="panel" data-testid="last-match"><h2><span>Last match</span><span class="${won ? 'lime' : 'coral'}">${won ? 'Win' : 'Loss'} ${d.mapScore.join('-')}</span></h2><div class="row between"><span class="dim" style="font-size:13px">${esc(opp?.name ?? '')} · ${esc(d.compName)}</span><div class="row"><button class="btn small" data-act="watchDetail" data-arg="${lastM.detail}">${icon('film', 'ic s')}Replay</button><button class="btn small" data-act="open" data-arg="result|${lastM.detail}">Result</button></div></div></div>`; })() : '';
    const myPlan = isOpen(w, 'teamPlan') && o.roster.slice(0, 5).includes(w.userPlayerId) ? `<button class="btn wide" data-act="open" data-arg="teamPlan" data-testid="team-plan-open">Your play style: ${esc(PLAY_STYLES[w.solo.teamStyle ?? 'team'].name)}</button>` : '';
    return `${pageHead('Next match')}${next}${myPlan}${held.map((x) => `<div class="panel"><div class="row between"><span>${esc(w.comps[x.compId]?.name ?? '')} · ${esc(x.label)} is today</span><button class="btn small primary" data-act="watchMatch" data-arg="${x.id}">Play it</button></div></div>`).join('')}${idlePanel(app)}${prepPanel(app)}${lastHtml}${trackPanel(app)}`;
  },
};
const staffPage: Screen = {
  render(app) {
    const w = app.w!;
    return `${pageHead('Staff and scouts')}
      <div class="panel"><h2><span>Staff</span><button class="btn small" data-act="open" data-arg="staffMarket">Hire</button></h2>${w.staff.map((s) => `<div class="kv"><span class="row">${mono(s.name, s.color)}<span>${esc(s.name)}<div class="dim" style="font-size:12px">${esc(s.role)}${s.formerPlayer ? ' · your old self' : ''}</div></span></span><span class="n">${s.skill}</span></div>`).join('') || '<div class="dim">No coach, analyst or psychologist.</div>'}</div>
      <div class="panel"><h2><span>Scouts</span><button class="btn small" data-act="open" data-arg="scout">Send</button></h2>${w.scouts.map((s) => `<div class="kv"><span class="row">${mono(s.name, s.color)}<span>${esc(s.name)}<div class="dim" style="font-size:12px">skill ${s.skill}${s.trip ? ` · back ${whenDay(w, s.trip.doneAt)}` : ' · at home'}</div></span></span><span class="n">${money(s.wage)}/wk</span></div>`).join('')}</div>`;
  },
};

// ---------------------------------------------------------------- news and the away summary
const newsView: Screen = {
  render(app) {
    const w = app.w!;
    const seen = Number(localStorage.getItem('fs.newsSeen') ?? 0);
    const items = w.feed.slice(-80).reverse();
    localStorage.setItem('fs.newsSeen', String(w.feed[w.feed.length - 1]?.id ?? 0));
    // round 5: the news is "Overnight" (since yesterday morning) and "This week", in days, not real time
    const d = dayOf(w);
    const night = items.filter((f) => f.at >= morningOf(w, d - 1));
    const week = items.filter((f) => f.at < morningOf(w, d - 1) && f.week === w.week);
    const older = items.filter((f) => f.at < morningOf(w, d - 1) && f.week !== w.week).slice(0, 30);
    const when = (f: typeof items[number]) => { const k = d - dayOf(w, f.at); return k <= 0 ? 'today' : k === 1 ? 'yesterday' : `${k} days ago`; };
    const list = (xs: typeof items) => xs.map((f) => `<div class="li ${f.id > seen && f.important ? 'unread' : ''}"><span class="when">${when(f)}</span><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('');
    return `${pageHead('News')}
      <div class="panel feed" data-testid="news-overnight"><h2><span>Overnight</span></h2><div class="list">${list(night) || '<div class="dim">Quiet night.</div>'}</div></div>
      ${week.length ? `<div class="panel feed"><h2><span>This week</span></h2><div class="list">${list(week)}</div></div>` : ''}
      ${older.length ? `<details class="panel feed"><summary>Earlier</summary><div class="list">${list(older)}</div></details>` : ''}`;
  },
};
/** Round 5: replaced by the overnight screen (day.ts). */
const awayView: Screen = {
  render(app) {
    const w = app.w!; const o = userOrg(w);
    const since = app.awayFrom;
    const played = Object.values(w.matches).filter((m) => m.played && involvesUser(w, m) && m.at >= since);
    const wins = played.filter((m) => m.winner === w.userOrgId).length;
    const items = w.feed.filter((f) => f.at >= since && f.important).slice(-8).reverse();
    localStorage.setItem('fs.newsSeen', String(w.feed[w.feed.length - 1]?.id ?? 0));
    return `${pageHead('While you were away')}
      <div class="panel away-sum" data-testid="away"><div class="big-num">${Math.round(app.lastAway / 3600_000)} h</div><div class="dim">away</div>
        ${o ? `<div class="row between mt"><span>Matches</span><b class="num">${wins} won · ${played.length - wins} lost</b></div><div class="row between"><span>Money</span><b class="num"><span data-count="money" data-v="${Math.round(o.money)}" data-fmt="money">${money(o.money)}</span></b></div><div class="row between"><span>Division</span><b>${esc(tierLabel(o.tier))}</b></div>` : ''}</div>
      <div class="panel feed"><h2><span>What happened</span></h2><div class="list">${items.map((f) => `<div class="li"><span class="when">${ago(app.now() - f.at)}</span><div class="main" style="white-space:normal">${esc(f.text ?? f.key)}</div></div>`).join('') || '<div class="dim">Quiet.</div>'}</div></div>
      <button class="btn primary wide" data-act="menu">To the menu</button>`;
  },
};

export const actions: Screen['actions'] = {
  continueGame: async (app) => { await app.continueGame(); },
  dismissUpdate: (app) => { localStorage.setItem('fs.updateNoted', String(SAVE_VERSION)); app.render(); },
  start: async (app) => {
    const v = (app.root.querySelector('#handle') as HTMLInputElement)?.value ?? '';
    if (!v.trim()) { toast('Pick a handle.'); return; }
    if (app.hasSave && !(app as App & { replaceOk?: boolean }).replaceOk) {
      (app as App & { replaceOk?: boolean }).replaceOk = true;
      app.confirm = { text: 'Start a new career? The saved one is replaced.', yes: 'Start over', no: 'Keep it', act: 'start' };
      app.render(); return;
    }
    (app as App & { replaceOk?: boolean }).replaceOk = false;
    (app as App & { pendingHandle?: string }).pendingHandle = v;
    await app.newGame(v);
  },
  setChoice: (app, arg) => { const [k, v] = arg.split('|'); setSetting(k as 'cones', v as never); app.render(); },
  toggleSetting: (app, k) => { const s = settings(); setSetting(k as 'haptics', !s[k as 'haptics']); feedback('confirm'); app.render(); },
};

export const VIEWS: Record<string, Screen> = {
  title: titleView, newCareer: newCareerView, settings: settingsView, menu: menuView,
  ranked: rankedView, train: trainView, pugs: pugsView, tryouts: tryoutsView, next: nextView, staff: staffPage,
  news: newsView, feed: newsView,
};
void feedHtml; void unlocked; void sortTable; void awayView;
