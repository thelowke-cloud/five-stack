// The playbook library (round 4): authored plays per map and side, built on the sim's own openings (round.ts
// chooseOpening), lanes (tactics.ts) and defensive setups (round.ts planDefense). A play is a named, fixed version of
// an opening or a setup plus what happens after it. Nothing here changes a duel: a play only decides where people
// go, when, how loud, and where they look; what beats it is whatever the sim makes of that.
import { MAP_IDS, getMap } from './maps/maps';
import { mapTactics } from './tactics';
import type { StyleId, StyleBlend, TeamMemory } from './round';
import type { Movement } from './plan';
import type { AbilityKind } from './agents';
import { clamp, type Rng } from './rng';

export type AtkKind = 'rush' | 'exec' | 'split' | 'fake' | 'default' | 'lurk' | 'pistol' | 'antisave';
export type DefKind = 'standard' | 'stack' | 'push' | 'retake' | 'crossfire' | 'mid' | 'dpistol';
export type PlayKind = AtkKind | DefKind;

export interface PlayDef {
  id: string;               // map.side.key
  map: string;
  side: 'atk' | 'def';
  kind: PlayKind;
  name: string;
  how: string;              // one line: what the team does
  weak: string;             // one line: what beats it (and why, in the sim's terms)
  style: StyleId | null;
  loud: number;             // 0 silent .. 1 loud
  fast: number;             // 0 slow .. 1 fast
  needs: { util?: AbilityKind[]; lurker?: boolean; igl?: number };
  pistol?: boolean;         // only on pistol rounds
  antiSave?: boolean;       // only when the other side is saving
  starter?: boolean;        // every team has it from the start
  atk?: { opening: string; move?: Movement; lurker?: boolean; late?: boolean };
  def?: { setup: string; push?: boolean; cross?: 'A' | 'B'; hold?: 'A' | 'B'; light?: 'A' | 'B' };
}

const cache = new Map<string, PlayDef[]>();
const byId = new Map<string, PlayDef>();

/** Every play on a map, both sides. Built from the map's own lanes, so routes, sight lines and sound are its own. */
export function libraryOf(map: string): PlayDef[] {
  const hit = cache.get(map); if (hit) return hit;
  const t = mapTactics(getMap(map));
  const out: PlayDef[] = [];
  const add = (p: Omit<PlayDef, 'id' | 'map'> & { key: string }) => {
    const { key, ...rest } = p;
    const d: PlayDef = { id: `${map}.${p.side}.${key}`, map, ...rest };
    out.push(d); byId.set(d.id, d);
  };
  const other = (s: 'A' | 'B') => (s === 'A' ? 'B' : 'A');
  // ---------------------------------------------------------------- attack
  for (const s of ['A', 'B'] as const) {
    t.lanes[s].forEach((ln, i) => {
      add({ key: `rush-${ln.id}`, side: 'atk', kind: 'rush', name: `${ln.label} rush`, how: `All five run ${ln.label} together and flash the door on the way in.`,
        weak: `A stack or a rehearsed crossfire on ${s}: five people through one door into five guns.`, style: 'tempo', loud: 1, fast: 1, needs: { util: ['flash'] },
        starter: s === 'A' && i === 0, atk: { opening: `rush:${s}:${ln.id}`, move: 'run' } });
      add({ key: `exec-${ln.id}`, side: 'atk', kind: 'exec', name: `${ln.label} execute`, how: `Smoke the holds on ${s}, flash ${ln.label}, then take the site together.`,
        weak: `Utility kept for the retake, or a stall molly on ${ln.label} that breaks the timing.`, style: 'structure', loud: 0.6, fast: 0.5, needs: { util: ['smoke', 'flash'] },
        starter: i === 0, atk: { opening: `exec:${s}:${ln.id}`, move: 'mixed' } });
      add({ key: `pistol-${ln.id}`, side: 'atk', kind: 'pistol', name: `Pistol: ${ln.label}`, how: `Pistol round: all five through ${ln.label} at once.`,
        weak: `A pistol stack on ${s}.`, style: null, loud: 1, fast: 1, needs: {}, pistol: true, starter: s === 'B' && i === 0,
        atk: { opening: `rush:${s}:${ln.id}`, move: 'run' } });
      if (i === 0) add({ key: `antisave-${s}`, side: 'atk', kind: 'antisave', name: `Anti-save ${s}`, how: `They are saving: take ${s} fast through ${ln.label} with full guns.`,
        weak: `A save that hides near ${s} and trades the first entry.`, style: 'tempo', loud: 1, fast: 0.9, needs: {}, antiSave: true,
        atk: { opening: `rush:${s}:${ln.id}`, move: 'run' } });
    });
    if (t.lanes[s].length >= 2) add({ key: `split-${s}`, side: 'atk', kind: 'split', name: `${s} split`, how: `Two groups hit ${s} from ${t.lanes[s][0].label} and ${t.lanes[s][1].label} at the same moment.`,
      weak: `Mid control that cuts one half off before the hit.`, style: 'structure', loud: 0.5, fast: 0.5, needs: { util: ['smoke'], igl: 50 },
      atk: { opening: `split:${s}:${t.lanes[s][0].id}+${t.lanes[s][1].id}`, move: 'mixed' } });
    add({ key: `fake-${other(s)}-${s}`, side: 'atk', kind: 'fake', name: `Fake ${other(s)}, hit ${s}`, how: `Utility and noise on ${other(s)}, then the real hit on ${s} once they rotate.`,
      weak: `A defence that holds its spots instead of rotating on sound.`, style: 'reads', loud: 0.7, fast: 0.4, needs: { util: ['smoke'], igl: 55 },
      atk: { opening: `fake:${other(s)}>${s}`, move: 'mixed' } });
    add({ key: `default-${s}`, side: 'atk', kind: 'default', name: `Slow default, late ${s}`, how: `Spread out quietly, take map control, hit ${s} late.`,
      weak: `A forward push that catches the spread players alone.`, style: 'reads', loud: 0.2, fast: 0.2, needs: {},
      atk: { opening: `default:${s}`, move: 'quiet', late: true } });
    add({ key: `lurk-${s}`, side: 'atk', kind: 'lurk', name: `${s} with a lurk`, how: `Four show on ${s}; one walks ${other(s)} alone and catches the rotation.`,
      weak: `A defence that watches its flank after rotating, or a stack that does not rotate at all.`, style: 'reads', loud: 0.3, fast: 0.3, needs: { lurker: true },
      atk: { opening: `default:${s}`, move: 'mixed', lurker: true } });
  }
  // ---------------------------------------------------------------- defence
  add({ key: 'standard', side: 'def', kind: 'standard', name: 'Standard 2-1-2', how: 'Two on each site, one mid, rotate on information.',
    weak: 'A fast hit on one site before the rotation lands.', style: null, loud: 0.3, fast: 0.3, needs: {}, starter: true, def: { setup: '2-1-2' } });
  for (const s of ['A', 'B'] as const) {
    add({ key: `stack-${s}`, side: 'def', kind: 'stack', name: `Stack ${s}`, how: `Three on ${s}, two on ${other(s)}, nobody mid.`,
      weak: `A hit on ${other(s)}: two players against five.`, style: 'reads', loud: 0.2, fast: 0.2, needs: {}, starter: s === 'A', def: { setup: s === 'A' ? '3-0-2' : '2-0-3' } });
    add({ key: `crossfire-${s}`, side: 'def', kind: 'crossfire', name: `${s} crossfire`, how: `Two on ${s} watch the same door from two angles; a molly is kept for the choke.`,
      weak: `A split that comes from the side the crossfire is not watching.`, style: 'structure', loud: 0.2, fast: 0.2, needs: { util: ['molly'] },
      starter: s === 'B', def: { setup: '2-1-2', cross: s, hold: s } });
    add({ key: `retake-${s}`, side: 'def', kind: 'retake', name: `Retake ${s}`, how: `One player delays ${s}; the rest wait close to retake it together.`,
      weak: `A plant that holds the retake angles with utility left.`, style: 'structure', loud: 0.2, fast: 0.3, needs: {}, def: { setup: s === 'A' ? '1-2-2' : '2-2-1', light: s } });
    add({ key: `dpistol-${s}`, side: 'def', kind: 'dpistol', name: `Pistol stack ${s}`, how: `Pistol round: four on ${s}, one on ${other(s)}.`,
      weak: `A pistol hit on ${other(s)}.`, style: null, loud: 0.2, fast: 0.2, needs: {}, pistol: true, starter: s === 'A', def: { setup: s === 'A' ? '3-1-1' : '1-1-3' } });
  }
  add({ key: 'push', side: 'def', kind: 'push', name: 'Forward push', how: 'Everyone but the anchors takes an early forward angle for information.',
    weak: 'An execute that clears the forward spots with utility first.', style: 'tempo', loud: 0.7, fast: 0.8, needs: {}, def: { setup: '2-1-2', push: true } });
  add({ key: 'mid', side: 'def', kind: 'mid', name: 'Mid control', how: 'Two take mid early to cut splits and lurks.',
    weak: 'A fast rush on either site past the thin anchors.', style: 'reads', loud: 0.4, fast: 0.5, needs: {}, def: { setup: '1-2-2' } });
  cache.set(map, out);
  return out;
}
export function playById(id: string): PlayDef | undefined {
  if (!byId.has(id)) { const map = id.split('.')[0]; if (MAP_IDS.includes(map)) libraryOf(map); }
  return byId.get(id);
}
export function allPlays(): PlayDef[] { return MAP_IDS.flatMap((m) => libraryOf(m)); }

// ------------------------------------------------------------------------------- the team's book
/** A team's playbook: what it owns, its active set per map and side, and familiarity per play (0..1). */
export interface Book { owned: string[]; active: Record<string, { atk: string[]; def: string[] }>; fam: Record<string, number>; used?: Record<string, number> }
export const BOOK = { startCap: 4, maxCap: 7, startFam: 0.45, copyFam: 0.15, perRound: 0.012, practice: 0.04, fadePerWeek: 0.01, floor: 0.1 };

/** The starter book: the starter plays of every map, all active. */
export function starterBook(fam = BOOK.startFam, pool?: string[]): Book {
  const owned: string[] = [], active: Book['active'] = {}, f: Record<string, number> = {};
  for (const m of MAP_IDS) {
    const famM = pool && !pool.includes(m) ? BOOK.copyFam : fam;   // maps outside the pool: known only on paper
    const lib = libraryOf(m).filter((p) => p.starter);
    active[m] = { atk: lib.filter((p) => p.side === 'atk').map((p) => p.id), def: lib.filter((p) => p.side === 'def').map((p) => p.id) };
    for (const p of lib) { owned.push(p.id); f[p.id] = famM; }
  }
  return { owned, active, fam: f };
}
/** A bot team's book: the plays its style leans on, as many as its tier runs, practised as well as its style. */
export function botBook(blend: StyleBlend, styleFam: StyleBlend, cap: number, rng: Rng): Book {
  const owned: string[] = [], active: Book['active'] = {}, fam: Record<string, number> = {};
  for (const m of MAP_IDS) {
    active[m] = { atk: [], def: [] };
    for (const side of ['atk', 'def'] as const) {
      const lib = libraryOf(m).filter((p) => p.side === side);
      const w = lib.map((p) => (p.starter ? 2 : 1) * (p.style ? 0.3 + 2 * blend[p.style] : 0.9) * (p.pistol || p.antiSave ? 0.7 : 1) * (0.6 + rng.next() * 0.8));
      const chosen: string[] = [];
      const pool = lib.map((p, i) => ({ p, w: w[i] }));
      // always one pistol play per side
      const pistol = pool.filter((x) => x.p.pistol).sort((a, b) => b.w - a.w)[0];
      if (pistol) chosen.push(pistol.p.id);
      for (const x of pool.filter((x) => !x.p.pistol).sort((a, b) => b.w - a.w)) { if (chosen.length >= cap) break; chosen.push(x.p.id); }
      active[m][side] = chosen;
      for (const id of chosen) { owned.push(id); const p = playById(id)!; fam[id] = clamp((p.style ? styleFam[p.style] : 0.6) * (0.7 + rng.next() * 0.3), 0.15, 0.95); }
    }
  }
  return { owned, active, fam };
}

/** What the sim gets for one map and side: the active plays with their familiarity. */
export interface PlayPick { id: string; fam: number }
export function activeOn(book: Book | undefined, map: string, side: 'atk' | 'def'): PlayPick[] {
  if (!book) return [];
  return (book.active[map]?.[side] ?? []).map((id) => ({ id, fam: book.fam[id] ?? BOOK.copyFam })).filter((x) => playById(x.id));
}

/** The caller's choice for this round, from the active set: what fits the economy, what has worked this map, what
 *  the team plays well, what the read of the opponent suggests, and (preparation) a set answer. */
export interface PickCtx { pistol: boolean; oppSaving: boolean; mem: TeamMemory; igl: number; blend?: StyleBlend; favSite?: 'A' | 'B'; lightSite?: 'A' | 'B'; answer?: string; last?: string }
export function pickPlay(list: PlayPick[], ctx: PickCtx, rng: Rng): PlayPick | null {
  if (!list.length) return null;
  const w = list.map((x) => {
    const p = playById(x.id)!;
    if (p.pistol && !ctx.pistol) return 0;
    if (p.antiSave && !ctx.oppSaving) return 0;
    let k = (p.pistol && ctx.pistol ? 6 : 1) * (p.antiSave && ctx.oppSaving ? 4 : 1) * (0.4 + x.fam);
    if (ctx.blend && p.style) k *= 0.5 + ctx.blend[p.style];
    const sc = ctx.mem.stratScore['play:' + x.id] ?? 0;
    k *= Math.exp(clamp(sc, -2.5, 2.5) * 0.45 * (0.4 + ctx.igl / 120));
    if (ctx.last === x.id) k *= 0.55 + (100 - ctx.igl) / 200;
    // the read: they favour a site, so stack or crossfire it
    if (ctx.favSite && p.def && (p.def.cross === ctx.favSite || (p.kind === 'stack' && p.id.endsWith(ctx.favSite)))) k *= 2.2;
    if (ctx.answer === x.id) k *= 3;
    // the attack's read: they have been stacking one site, so hit the other
    if (ctx.lightSite && p.side === 'atk' && !p.pistol && !p.antiSave) k *= siteOf(p) === ctx.lightSite ? 2 : 0.6;
    return k;
  });
  if (w.every((x) => x <= 0)) {
    const ok = list.filter((x) => { const p = playById(x.id)!; return !p.pistol && !p.antiSave; });
    return ok.length ? rng.pick(ok) : list[0];
  }
  return rng.weighted(list, w);
}

/** Familiarity: grows with use and practice, fades slowly when the play is left unused. */
export function useFam(book: Book, id: string, rounds: number) {
  book.fam[id] = clamp((book.fam[id] ?? BOOK.copyFam) + BOOK.perRound * rounds * (1.2 - (book.fam[id] ?? 0)), 0, 1);
  (book.used ??= {})[id] = (book.used[id] ?? 0) + rounds;
}
export function weeklyFade(book: Book) {
  for (const id of Object.keys(book.fam)) if (!(book.used?.[id])) book.fam[id] = Math.max(BOOK.floor, book.fam[id] - BOOK.fadePerWeek);
  book.used = {};
}
export function practiseBook(book: Book, amount: number) {
  for (const m of Object.keys(book.active)) for (const side of ['atk', 'def'] as const) for (const id of book.active[m][side]) book.fam[id] = clamp((book.fam[id] ?? BOOK.copyFam) + amount * (1.1 - (book.fam[id] ?? 0)), 0, 1);
}
/** Learning a play: owned from now, at the given familiarity (a copy starts low). */
export function learnPlay(book: Book, id: string, fam = BOOK.copyFam): boolean {
  if (book.owned.includes(id) || !playById(id)) return false;
  book.owned.push(id); book.fam[id] = Math.max(book.fam[id] ?? 0, fam);
  return true;
}
export const KIND_LABEL: Record<PlayKind, string> = { rush: 'Rush', exec: 'Execute', split: 'Split', fake: 'Fake', default: 'Default', lurk: 'Lurk', pistol: 'Pistol', antisave: 'Anti-save', standard: 'Standard', stack: 'Stack', push: 'Push', retake: 'Retake', crossfire: 'Crossfire', mid: 'Mid control', dpistol: 'Pistol' };

// ------------------------------------------------------------------------------- records and reviews
/** Plays in a match record, compactly: two base-36 characters a play (index in the map's library, rounds run). */
export function encodePl(map: string, counts: Record<string, number>): string {
  const lib = libraryOf(map);
  let out = '';
  for (const [id, n] of Object.entries(counts)) { const i = lib.findIndex((p) => p.id === id); if (i >= 0 && i < 36 && n > 0) out += i.toString(36) + Math.min(35, n).toString(36); }
  return out;
}
export function decodePl(map: string, s: string | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!s) return out;
  const lib = libraryOf(map);
  for (let k = 0; k + 1 < s.length; k += 2) { const p = lib[parseInt(s[k], 36)]; if (p) out[p.id] = (out[p.id] ?? 0) + parseInt(s[k + 1], 36); }
  return out;
}
/** For a match the fast model played: which plays the team would have run, drawn from its active set. */
export function samplePl(book: Book, map: string, atkRounds: number, defRounds: number, rng: Rng): string {
  const counts: Record<string, number> = {};
  for (const [side, n] of [['atk', atkRounds], ['def', defRounds]] as const) {
    const list = activeOn(book, map, side).filter((x) => !playById(x.id)!.pistol && !playById(x.id)!.antiSave);
    if (!list.length) continue;
    for (let i = 0; i < n; i++) { const x = rng.weighted(list, list.map((y) => 0.4 + y.fam)); counts[x.id] = (counts[x.id] ?? 0) + 1; }
  }
  return encodePl(map, counts);
}
/** What a review shows: per play, its share of the rounds on that side, as a range (fewer games, wider range; a
 *  good analyst reads the same footage more precisely). */
export interface PlayShare { id: string; map: string; side: 'atk' | 'def'; lo: number; mid: number; hi: number; rounds: number }
export function playShares(recs: { m: string; pl?: string }[], analyst = 0): PlayShare[] {
  const per: Record<string, Record<string, number>> = {};
  for (const r of recs) { const c = decodePl(r.m, r.pl); for (const [id, n] of Object.entries(c)) (per[r.m] ??= {})[id] = (per[r.m][id] ?? 0) + n; }
  const out: PlayShare[] = [];
  const z = 1.64 - analyst * 0.4;
  for (const [map, c] of Object.entries(per)) for (const side of ['atk', 'def'] as const) {
    const ids = Object.keys(c).filter((id) => playById(id)?.side === side);
    const tot = ids.reduce((a, id) => a + c[id], 0);
    if (!tot) continue;
    for (const id of ids) {
      const p = c[id] / tot, n = tot, d = 1 + z * z / n;
      const centre = (p + z * z / (2 * n)) / d, half = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
      out.push({ id, map, side, lo: clamp(centre - half, 0, 1), mid: p, hi: clamp(centre + half, 0, 1), rounds: c[id] });
    }
  }
  return out.sort((a, b) => b.mid - a.mid);
}

/** The site an attack play goes to (a fake: the real one). */
export function siteOf(p: PlayDef): 'A' | 'B' | null {
  const o = p.atk?.opening; if (!o) return null;
  const rest = o.slice(o.indexOf(':') + 1);
  return (rest.includes('>') ? rest.split('>')[1] : rest[0]) as 'A' | 'B';
}
/** The defence that answers an attack play, by where it puts people and where they look: a stack or a crossfire
 *  for a hit on one site, mid control for a split or a lurk, a forward push for a slow default, holding still for
 *  a fake. Among your active plays on that map; null if none of them answers it. */
export function answerFor(book: Book, atkId: string): string | null {
  const p = playById(atkId); if (!p || p.side !== 'atk') return null;
  const s = siteOf(p);
  const want: string[] = p.kind === 'split' ? ['mid', `crossfire-${s}`] : p.kind === 'fake' ? ['standard', `crossfire-${s}`] : p.kind === 'default' ? ['push', 'mid'] : p.kind === 'lurk' ? ['mid', 'standard']
    : p.kind === 'pistol' ? [`dpistol-${s}`, `stack-${s}`] : [`stack-${s}`, `crossfire-${s}`, `retake-${s}`];
  const active = book.active[p.map]?.def ?? [];
  for (const k of want) { const id = `${p.map}.def.${k}`; if (active.includes(id)) return id; }
  return null;
}

/** A play the team does not own yet, leaning toward its style: what a coach, an analyst or a promotion brings. */
export function freshPlay(book: Book, blend: StyleBlend, rng: Rng): PlayDef | null {
  const pool = allPlays().filter((p) => !book.owned.includes(p.id));
  if (!pool.length) return null;
  return rng.weighted(pool, pool.map((p) => (p.style ? 0.3 + blend[p.style] : 0.6)));
}
