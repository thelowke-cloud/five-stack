// Welcome screen, full-screen moments, drama cards.
import type { App } from '../app';
import { esc, mono } from '../dom';
import { feedback } from '../feel';
import { resolveCard } from '../../engine/drama';
import { CHARACTERS } from '../../engine/events/characters';

const badge = (kind: string) => {
  if (kind === 'trophy') return `<svg class="badge" viewBox="0 0 24 24" stroke="#F2C14E" fill="none" stroke-width="1.2"><path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4"/><path d="M12 13v4M8 20h8M10 17h4"/></svg>`;
  if (kind === 'rankup') return `<svg class="badge" viewBox="0 0 24 24" stroke="#C8F250" fill="none" stroke-width="1.2"><path d="M12 3l7 4v6c0 4-3 7-7 8-4-1-7-4-7-8V7z"/><path d="M8 13l4-4 4 4"/></svg>`;
  if (kind === 'promotion' || kind === 'partner') return `<svg class="badge" viewBox="0 0 24 24" stroke="#C8F250" fill="none" stroke-width="1.2"><path d="M6 15l6-6 6 6"/><path d="M6 20l6-6 6 6"/></svg>`;
  if (kind === 'relegation') return `<svg class="badge" viewBox="0 0 24 24" stroke="#FF7A66" fill="none" stroke-width="1.2"><path d="M6 9l6 6 6-6"/><path d="M6 4l6 6 6-6"/></svg>`;
  return `<svg class="badge" viewBox="0 0 24 24" stroke="#F1F3F5" fill="none" stroke-width="1.2"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>`;
};

const cheered = new Set<string>();
export function layer(app: App): string {
  const w = app.w!;
  const live = app.stack.some((v) => v.kind === 'live');
  if (live) return '';
  const m = w.moments.find((x) => !x.seen);
  if (m) {
    if (!cheered.has(m.id)) { cheered.add(m.id); if (m.kind !== 'relegation' && m.kind !== 'retire') feedback('reward'); }
    const kicker = { rankup: 'Rank up', promotion: 'Promoted', trophy: 'Trophy', relegation: 'Down', stage: 'New stage', partner: 'Partner org', retire: 'Retired', unlock: 'Unlocked' }[m.kind];
    const tone = m.kind === 'relegation' ? ' coral' : m.kind === 'trophy' ? ' gold' : '';
    const extra = (m.prize ? `<div class="mstat"><span class="dim">Prize</span><b class="countup" data-to="${m.prize}">$0</b></div>` : '') + (m.fans ? `<div class="mstat"><span class="dim">New fans</span><b class="countup" data-fmt="num" data-to="${m.fans}">0</b></div>` : '');
    const more = `${extra ? `<div class="mstats">${extra}</div>` : ''}${m.rivals?.length ? `<div class="mrivals"><span class="dim">Waiting for you there</span><div>${m.rivals.map((r) => esc(r)).join(' · ')}</div></div>` : ''}${m.unlock ? `<div class="munlock">${m.kind === 'unlock' ? '' : 'Unlocked: '}${esc(m.unlock)}</div>` : ''}${m.kind === 'unlock' && m.go ? `<div class="btns mt"><button class="btn" data-act="seeMoment" data-arg="${m.id}">Later</button><button class="btn primary" data-act="goUnlock" data-arg="${m.id}" data-testid="unlock-go">Show me</button></div>` : ''}`;
    return `<div class="moment${tone}" data-act="seeMoment" data-arg="${m.id}" data-testid="moment">${badge(m.kind)}<div class="kicker">${esc(kicker)}</div><div class="title">${esc(m.title)}</div><div class="msub">${esc(m.sub)}</div>${more}<div class="tap">Tap to continue</div></div>`;
  }
  const c = w.cards[0];
  if (c && !app.stack.length) {
    const role = Object.values(CHARACTERS).find((x) => x.name === c.who)?.role ?? '';
    return `<div class="sheet"><div class="card drama">
      <div class="who">${mono(c.who, c.whoColor, true)}<div><div class="name">${esc(c.who)}</div><div class="role">${esc(role)}</div></div></div>
      <p>${esc(c.text)}</p>
      ${c.choices.map((ch, i) => `<button class="choice" data-act="choose" data-arg="${c.id}:${i}"><span class="lbl">${esc(ch.label)}</span>${ch.effects.map((e) => `<span class="chip ${e.v > 0 === !['fatigue', 'wage'].includes(e.k) ? 'good' : 'bad'}">${esc(e.label)}</span>`).join('') || '<span class="chip">no effect</span>'}</button>`).join('')}
    </div></div>`;
  }
  return '';
}

export const actions: Record<string, (app: App, arg: string, el: HTMLElement) => void | Promise<void>> = {
  seeMoment: (app: App, id: string) => { const m = app.w!.moments.find((x) => x.id === id); if (m) m.seen = true; app.render(); },
  goUnlock: (app: App, id: string) => {
    const m = app.w!.moments.find((x) => x.id === id); if (!m) return;
    m.seen = true;
    const [kind, arg] = (m.go ?? '').split('|');
    if (kind && kind in app.views) app.push(kind, arg); else app.render();
  },
  choose: (app: App, arg: string) => { const [id, i] = arg.split(':'); resolveCard(app.w!, id, Number(i)); app.render(); },
  importSave: async (app: App, _: string, el: HTMLElement) => {
    const f = (el as HTMLInputElement).files?.[0]; if (!f) return;
    const { importSave } = await import('../store');
    try { app.w = await importSave(f); app.save(true); app.onOpen(); } catch (e) { const { toast } = await import('../dom'); toast(String((e as Error).message)); }
  },
};
