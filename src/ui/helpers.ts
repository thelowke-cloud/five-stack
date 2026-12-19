// Shared UI fragments.
import type { World } from '../engine/world';
import type { Player, StatKey } from '../engine/types';
import { STAT_KEYS, STAT_LABEL } from '../engine/types';
import type { MatchRec } from '../engine/comps';
import { gapFeature } from '../engine/match';
import { mapWinOf, teamFeatures, quickWeights, tierLabel, weekInSeason, styleTerm } from '../engine/game';
import { overall, ageOf, formWord, rankName } from '../engine/player';
import { TRAIT_BY_ID } from '../engine/traits';
import { esc, mono, sparkline } from './dom';

/** Win chance from the fitted fast model: per-round p, then the chance to reach 13 first. */
export function winChance(w: World, m: MatchRec, forOrg: string): number {
  if (!m.a || !m.b) return 0.5;
  const fa = teamFeatures(w, m.a, m.map), fb = teamFeatures(w, m.b, m.map);
  const wt = quickWeights((fa[0] + fb[0] + fa[1] + fb[1]) / 4);
  let z = 0; for (let i = 0; i < wt.length; i++) z += wt[i] * gapFeature(fa[i] - fb[i]);
  z += styleTerm(w, m.a, m.b);
  const pm = mapWinOf(z);
  const need = Math.ceil(m.bo / 2);
  // series: probability of winning `need` maps first
  let pw = 0;
  const C = (n: number, k: number) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
  for (let l = 0; l < need; l++) pw += C(need - 1 + l, l) * Math.pow(pm, need) * Math.pow(1 - pm, l);
  return m.a === forOrg ? pw : 1 - pw;
}
function mapWin(p: number): number {
  // race to 13 (ties at 12-12 resolved as a coin weighted by p)
  const memo = new Map<string, number>();
  const f = (a: number, b: number): number => {
    if (a === 13) return 1; if (b === 13) return 0;
    if (a === 12 && b === 12) return (p * p) / (p * p + (1 - p) * (1 - p));
    const k = `${a},${b}`; const c = memo.get(k); if (c !== undefined) return c;
    const v = p * f(a + 1, b) + (1 - p) * f(a, b + 1); memo.set(k, v); return v;
  };
  return f(0, 0);
}

export function weekLabel(w: World): string { return `Season ${w.season} · Week ${weekInSeason(w.week) + 1}`; }

export function statBars(p: Player, opts: { gains?: Partial<Record<StatKey, number>>; compareTo?: Player } = {}): string {
  return STAT_KEYS.map((k) => {
    const v = p.stats[k];
    const g = opts.gains?.[k];
    return `<div class="stat"><span class="dim">${STAT_LABEL[k]}</span><div class="bar"><i style="width:${Math.min(100, v).toFixed(1)}%" data-w="${v.toFixed(1)}"></i></div><span class="v"><span data-count="stat:${p.id}:${k}" data-v="${Math.round(v)}">${Math.round(v)}</span>${g ? `<span class="gain"> +${g.toFixed(1)}</span>` : ''}</span></div>`;
  }).join('');
}

export function traitChips(p: Player, known: string[] | null): string {
  return p.traits.map((t) => {
    const def = TRAIT_BY_ID[t];
    if (!def) return '';
    if (known && !known.includes(t)) return `<span class="chip hidden">hidden trait</span>`;
    return `<span class="chip ${def.good > 0 ? 'good' : def.good < 0 ? 'bad' : ''}" title="${esc(def.name)}">${esc(def.short)}</span>`;
  }).join('');
}

export function playerRow(w: World, p: Player, sub = '', right = ''): string {
  const fw = formWord(p);
  return `<div class="li" data-act="open" data-arg="player|${p.id}">${mono(p.handle, p.isUser ? '#C8F250' : '#A3ACB8')}<div class="main"><div class="t">${esc(p.handle)}${p.isUser ? ' <span class="pill">you</span>' : ''}</div><div class="s">${sub || `${cap(p.role)} · ${Math.floor(ageOf(p, w.week))} · ${rankName(p.peakRr)}`}</div></div>${right || `${sparkline(p.formHistory.slice(-8), 54, 20, fw === 'tilted' ? '#FF7A66' : '#C8F250', 1)}<span class="num" style="width:28px;text-align:right">${Math.round(overall(p.stats))}</span>`}</div>`;
}

export function cap(s: string): string { return s ? s[0].toUpperCase() + s.slice(1) : s; }
export function orgTier(w: World, orgId: string): string { const o = w.orgs[orgId]; return o ? (o.partner ? 'Partner' : tierLabel(o.tier)) : ''; }
export function oppOf(w: World, m: MatchRec): string { return (m.a === w.userOrgId ? m.b : m.a) ?? ''; }
export function trophySvg(): string { return '<svg viewBox="0 0 24 24"><path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H5a3 3 0 003 4M16 6h3a3 3 0 01-3 4"/><path d="M12 13v4M8 20h8M10 17h4"/></svg>'; }

/** Division names short enough for a step strip on a 360 px screen. */
export const SHORT_TIER: Record<string, string> = { open: 'Open', intermediate: 'Int.', advanced: 'Adv.', elite: 'Elite', contender: 'Cont.', invite: 'Invite', challengers: 'Chall.', circuit: 'Circuit', amateur: 'Open' };
