// Live captions: one line under the map, always caused by an event in the round being shown.
import type { Rng } from '../rng';
import type { RoundSummary, MapResult } from '../match';
import type { RoundEvent } from '../events';
import type { CompiledMap } from '../maps/geometry';
import { CAPTIONS } from './captionTemplates';
import { chooseLine, type LineMemory } from './lines';

export interface CaptionCtx {
  me: 0 | 1;                      // which team index is the user
  map: CompiledMap;
  mapResult: Pick<MapResult, 'rounds'>;
  roundIdx: number;
  traits: Record<string, string[]>; // player id -> traits
  oppTag: string;
  // running facts within this match, updated as captions are made
  facts: { firstKills: Record<string, number>; pistolLosses: Record<string, number>; streak: [number, number] };
  calls?: { pace?: number; timeout?: boolean };
}

export interface Caption { t: number; line: string }

function zoneOf(map: CompiledMap, events: RoundEvent[], p: number, t: number): string {
  let node = -1;
  for (const e of events) {
    if (e.t > t) break;
    if (e.k === 'spawn' && e.p === p) node = e.node;
    if (e.k === 'move' && e.p === p && e.t1 <= t + 1e-6) node = e.to;
  }
  return node >= 0 ? map.nodes[node].zone : 'spawn';
}

export function buildCaptions(r: RoundSummary, ctx: CaptionCtx, mem: LineMemory, rng: Rng): Caption[] {
  const out: Caption[] = [];
  const ev = r.events ?? [];
  const names = r.names ?? [];
  const ids = r.ids ?? [];
  const meAtk = r.atkTeam === ctx.me;
  const mine = (idx: number) => (idx < 5) === meAtk;
  const us = (b: boolean) => (b ? 'us' : 'them');
  const say = (t: number, keys: string[], slots: Record<string, string | number>) => {
    const line = chooseLine(mem, CAPTIONS, keys, slots, rng);
    if (line) out.push({ t, line });
    return !!line;
  };
  const score = `${r.score[ctx.me] - (r.winner === ctx.me ? 1 : 0)}-${r.score[1 - ctx.me] - (r.winner !== ctx.me ? 1 : 0)}`;
  const site = r.opening.includes(':') ? (r.opening.split(':')[1]?.[0] ?? 'A') : 'A';
  const type = r.opening.split(':')[0];
  // ---- the opening line: buys first if they are the story, else the plan
  const myBuy = r.buy[ctx.me], theirBuy = r.buy[1 - ctx.me];
  const prev = ctx.mapResult.rounds[ctx.roundIdx - 1];
  let opened = false;
  if (r.n === 1 || r.n === 13) opened = say(0, ['buy.pistol'], { half: r.n === 1 ? 'first' : 'second', score });
  if (!opened && prev && r.n !== 13 && prev.timeout !== null && prev.timeout !== undefined) opened = false;
  if (!opened && r.timeout !== null && r.timeout !== undefined) {
    const caller = r.timeout === ctx.me ? 'us' : 'them';
    opened = say(0, [`call.timeout.${caller}`], { tag: ctx.oppTag, score });
  }
  if (!opened && ctx.calls?.pace === -1) opened = say(0, ['call.slow'], {});
  if (!opened && ctx.calls?.pace === 1) opened = say(0, ['call.fast'], {});
  if (!opened && (myBuy === 'eco' || theirBuy === 'eco' || myBuy === 'force' || theirBuy === 'force' || myBuy === 'bonus')) {
    const k = myBuy === 'eco' ? 'buy.eco.us' : theirBuy === 'eco' ? 'buy.eco.them' : myBuy === 'force' ? 'buy.force.us' : theirBuy === 'force' ? 'buy.force.them' : 'buy.bonus.us';
    opened = say(0, [k], { score, tag: ctx.oppTag });
  }
  if (!opened) {
    const lane = r.opening.split(':')[2] ?? '';
    const fake = type === 'fake' ? r.opening.split(':')[1]?.[0] ?? 'A' : '';
    opened = say(0, [`open.${type}.${us(meAtk)}`, `open.any.${us(meAtk)}`], { site: type === 'fake' ? r.opening.split('>')[1] ?? site : site, fake, lane, tag: ctx.oppTag, score });
  }
  // ---- kills
  const kills = ev.filter((e): e is Extract<RoundEvent, { k: 'kill' }> => e.k === 'kill');
  let a = 5, d = 5;
  let firstDone = false;
  const killsBy = new Map<number, number>();
  let clutchSaid = false;
  for (const k of kills) {
    if (k.v < 5) a--; else d--;
    killsBy.set(k.p, (killsBy.get(k.p) ?? 0) + 1);
    const killer = names[k.p] ?? '?', victim = names[k.v] ?? '?';
    const zone = zoneOf(ctx.map, ev, k.v, k.t);
    if (!firstDone) {
      firstDone = true;
      const kid = ids[k.p] ?? killer;
      ctx.facts.firstKills[kid] = (ctx.facts.firstKills[kid] ?? 0) + 1;
      const n = ctx.facts.firstKills[kid];
      const keys = n >= 3 && mine(k.p) ? ['gag.firstIn', `kill.first.${us(mine(k.p))}`] : [`kill.first.${us(mine(k.p))}`];
      say(k.t, keys, { killer, victim, zone, n, nth: ordinal(n) });
      continue;
    }
    const n = killsBy.get(k.p)!;
    if (n === 5) { say(k.t, [`kill.ace.${us(mine(k.p))}`, `kill.multi.${us(mine(k.p))}`], { killer, n }); continue; }
    if (n >= 3) { say(k.t, [`kill.multi.${us(mine(k.p))}`], { killer, n, victim, zone }); continue; }
    if (k.util) { say(k.t, [`util.mollyKill.${us(mine(k.p))}`], { killer, victim, zone }); continue; }
    if (k.trade) { say(k.t, [`kill.trade.${us(mine(k.p))}`], { killer, victim, zone }); continue; }
    // clutch situations
    const myAlive = meAtk ? a : d, theirAlive = meAtk ? d : a;
    if (!clutchSaid && (myAlive === 1 && theirAlive >= 2 || theirAlive === 1 && myAlive >= 2)) {
      clutchSaid = true;
      const lastMine = myAlive === 1;
      const lastIdx = findLast(kills, k.t, lastMine ? (meAtk ? 'atk' : 'def') : (meAtk ? 'def' : 'atk'));
      say(k.t, [`clutch.start.${lastMine ? 'us' : 'them'}`], { name: names[lastIdx] ?? '?', n: lastMine ? theirAlive : myAlive });
      continue;
    }
    if (myAlive > 0 && theirAlive > 0 && rng.chance(0.5)) say(k.t, ['state.numbers', `kill.plain.${us(mine(k.p))}`], { a: myAlive, b: theirAlive, killer, victim, zone });
  }
  // ---- spike
  for (const e of ev) {
    if (e.k === 'plant') say(e.t, [`plant.${us(mine(e.p))}`], { site: ctx.map.nodes[e.node] ? (ctx.map.site.A.includes(e.node) ? 'A' : 'B') : site, planter: names[e.p] ?? '?' });
    if (e.k === 'defuse') say(e.t, [`defuse.${us(mine(e.p))}`], { name: names[e.p] ?? '?' });
    if (e.k === 'call' && e.c === 'save') say(e.t, [`call.save.${us((e.side === 'atk') === meAtk)}`], {});
    if (e.k === 'call' && e.c === 'rotate' && e.side === (meAtk ? 'atk' : 'def')) say(e.t, ['call.rotate.us'], { site: e.site ?? site });
    if (e.k === 'call' && (e.c === 'sync' || e.c === 'nosync')) say(e.t + 0.6, [`call.${e.c}.${us(meAtk)}`], { site: e.site ?? site });
    if (e.k === 'trap') say(e.t, [`util.trap.${us(!mine(e.p))}`], { victim: names[e.p] ?? '?' });
  }
  // ---- the end line
  const endT = ev.length ? ev[ev.length - 1].t : 0;
  const won = r.winner === ctx.me;
  const flawless = won ? (meAtk ? a : d) === 5 : (meAtk ? d : a) === 5;
  const keys: string[] = [];
  if (r.clutch && r.clutch.won) {
    const cIdx = ids.indexOf(r.clutch.id);
    keys.push(`end.clutch.${us(cIdx >= 0 && mine(cIdx))}`);
  }
  if (flawless) keys.push(`end.flawless.${us(won)}`);
  if (won && (myBuy === 'eco' || myBuy === 'pistol' && theirBuy !== 'pistol')) keys.push('end.eco.us');
  if (!won && (theirBuy === 'eco')) keys.push('end.eco.them');
  // running gag: the pistol tilter
  if (!won && (r.n === 1 || r.n === 13)) {
    const myIds = ids.filter((_, i) => mine(i));
    const tilter = myIds.find((id) => (ctx.traits[id] ?? []).includes('pistol_tilt'));
    if (tilter) { ctx.facts.pistolLosses[tilter] = (ctx.facts.pistolLosses[tilter] ?? 0) + 1; keys.unshift('gag.pistolTilt'); }
  }
  const tilterName = (() => { const myIds = ids.map((id, i) => ({ id, i })).filter((x) => mine(x.i)); const t = myIds.find((x) => (ctx.traits[x.id] ?? []).includes('pistol_tilt')); return t ? names[t.i] : ''; })();
  const st = ctx.facts.streak;
  if (won) { st[0]++; st[1] = 0; } else { st[1]++; st[0] = 0; }
  if (st[0] >= 4) keys.push('streak.us'); if (st[1] >= 4) keys.push('streak.them');
  const newScore = `${r.score[ctx.me]}-${r.score[1 - ctx.me]}`;
  if (r.score[ctx.me] === 12 && r.n <= 24 && won) keys.push('match.point.us');
  if (r.score[1 - ctx.me] === 12 && r.n <= 24 && !won) keys.push('match.point.them');
  keys.push(`end.${won ? 'win' : 'loss'}.${r.reason}`);
  const clutchName = r.clutch ? names[ids.indexOf(r.clutch.id)] ?? '' : '';
  const ok = say(endT, keys, { score: newScore, name: keys[0] === 'gag.pistolTilt' ? tilterName : clutchName || tilterName, n: r.clutch?.vs ?? (won ? st[0] : st[1]), tag: ctx.oppTag, site, count: ctx.facts.pistolLosses[ids.find((id) => (ctx.traits[id] ?? []).includes('pistol_tilt')) ?? ''] ?? 0 });
  const buyWord = (b: string) => ({ pistol: 'pistol', eco: 'save', force: 'force', full: 'full buy', bonus: 'bonus' } as Record<string, string>)[b] ?? b;
  const firstKill = kills[0];
  const facts = { n: r.n, map: ctx.map.name, score, tag: ctx.oppTag, mybuy: buyWord(myBuy), theirbuy: buyWord(theirBuy), winner: won ? 'us' : ctx.oppTag, firstname: firstKill ? names[firstKill.p] ?? '?' : 'nobody', kills: kills.length, secs: Math.round(endT) };
  const endFacts = { ...facts, score: newScore };
  if (!ok && !say(endT, ['fact.end'], endFacts)) out.push({ t: endT, line: `Round ${r.n} on ${ctx.map.name}: ${newScore}, ${kills.length} kills, ${Math.round(endT)} s, first blood ${facts.firstname}.` });
  if (!out.length || out[0].t > 0) { if (!say(0, ['fact.start'], facts)) out.unshift({ t: 0, line: `Round ${r.n} on ${ctx.map.name} at ${score} against ${ctx.oppTag}, ${facts.mybuy} vs ${facts.theirbuy}, ${Math.round(endT)} s.` }); else { const l = out.pop()!; out.unshift(l); } }
  return out;
}

function findLast(kills: Extract<RoundEvent, { k: 'kill' }>[], t: number, side: 'atk' | 'def'): number {
  const dead = new Set(kills.filter((k) => k.t <= t).map((k) => k.v));
  const lo = side === 'atk' ? 0 : 5;
  for (let i = lo; i < lo + 5; i++) if (!dead.has(i)) return i;
  return lo;
}

export function ordinal(n: number): string { return ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'][n] ?? `${n}th`; }

export function captionAt(caps: Caption[], t: number): string {
  let line = caps[0]?.line ?? '';
  for (const c of caps) { if (c.t <= t) line = c.line; else break; }
  return line;
}
