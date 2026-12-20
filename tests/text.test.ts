import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { CAPTIONS } from '../src/engine/text/captionTemplates';
import { FEED } from '../src/engine/text/feedTemplates';
import { fill } from '../src/engine/text/lines';
import { DRAMA_EVENTS } from '../src/engine/events/catalogue';
import { EXTRA_EVENTS } from '../src/engine/events/more';
import { createWorld } from '../src/engine/game';
import { pushCard, resolveCard } from '../src/engine/drama';
import { Rng } from '../src/engine/rng';
import { PACING } from '../src/engine/pacing';
import type { World, Prospect } from '../src/engine/world';
import type { MatchRec } from '../src/engine/comps';
import type { DramaDef } from '../src/engine/events/helpers';

// ------------------------------------------------------------------ keys from the spec
const SPEC = readFileSync(new URL('../TEXT_SPEC.md', import.meta.url), 'utf8');
function specKeys(from: string, to: string): string[] {
  const body = SPEC.slice(SPEC.indexOf(from), SPEC.indexOf(to));
  const out: string[] = [];
  for (const line of body.split('\n')) {
    if (!line.startsWith('|')) continue;
    const first = line.split('|')[1].trim();
    if (!first || first === 'key' || first.startsWith('---')) continue;
    for (const k of first.split('/')) out.push(k.trim());
  }
  return out;
}
const CAPTION_KEYS = specKeys('## Captions', '## Feed');
const FEED_KEYS = specKeys('## Feed', '## Drama');
const FREQUENT = /^(kill\.first\.|kill\.plain\.|state\.numbers|end\.win\.|end\.loss\.|open\.)/;

const BANNED = /[!\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('caption templates', () => {
  it('spec parsing found the keys', () => {
    expect(CAPTION_KEYS.length).toBeGreaterThan(60);
    expect(CAPTION_KEYS).toContain('gag.pistolTilt');
  });
  it('every spec key has enough variants', () => {
    for (const k of CAPTION_KEYS) {
      const n = CAPTIONS[k]?.length ?? 0;
      expect(n, k).toBeGreaterThanOrEqual(FREQUENT.test(k) ? 8 : 4);
    }
  });
  it('totals', () => {
    const total = Object.values(CAPTIONS).reduce((s, a) => s + a.length, 0);
    expect(total).toBeGreaterThanOrEqual(230);
  });
  it('no exclamation marks or emoji, no duplicates within a key', () => {
    for (const [k, arr] of Object.entries(CAPTIONS)) {
      expect(new Set(arr).size, k).toBe(arr.length);
      for (const t of arr) expect(BANNED.test(t), `${k}: ${t}`).toBe(false);
    }
  });
  it('filled captions stay short with long names', () => {
    const slots = { half: 'second', score: '12-12', tag: 'SUNC', site: 'B', lane: 'B0', fake: 'A', killer: 'kestrelzz9', victim: 'thistle7', zone: 'Defender Spawn', n: 4, nth: 'fourth', a: 4, b: 5, name: 'kestrelzz9', planter: 'kestrelzz9', count: 3, map: 'Longreach', mybuy: 'full buy', theirbuy: 'force', winner: 'SUNC', firstname: 'kestrelzz9', kills: 7, secs: 88 };
    const bad: string[] = [];
    for (const [k, arr] of Object.entries(CAPTIONS)) for (const t of arr) {
      const line = fill(t, slots);
      if (line.includes('{') || line.length > 64) bad.push(`${k} (${line.length}): ${line}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('feed templates', () => {
  it('every spec key has 3+ variants', () => {
    expect(FEED_KEYS.length).toBeGreaterThan(40);
    for (const k of FEED_KEYS) expect(FEED[k]?.length ?? 0, k).toBeGreaterThanOrEqual(3);
  });
  it('totals', () => {
    const total = Object.values(FEED).reduce((s, a) => s + a.length, 0);
    expect(total).toBeGreaterThanOrEqual(130);
  });
  it('no exclamation marks or emoji', () => {
    for (const [k, arr] of Object.entries(FEED)) for (const t of arr) expect(BANNED.test(t), `${k}: ${t}`).toBe(false);
  });
  it('filled with long realistic values, every line is <= 90 chars', () => {
    const base = {
      opp: 'Crooked Lanterns', org: 'Crooked Lanterns', rival: 'Sunday Collectiv', from: 'Crooked Lanterns', to: 'Velvet Foundry X',
      player: 'kestrelzz9', out: 'thistle77x', comp: 'Intermediate Ladder Playoffs', maps: '13-11, 9-13, 14-12', score: '2-1',
      event: 'Harbour Invitational', teams: 12, pay: 140000, tier: 'Intermediate', pts: 1200, season: 12,
      buffs: 'Vesper, Ashveil, Sounder', nerfs: 'Halcyon, Kestrel, Fathom', fee: 250000, scout: 'Tobiah Achterberg', region: 'Central Europe',
      sponsor: 'Gridlock Insurance', bonus: 25000, money: -125000, rr: 28, rank: 'Ascendant 3', k: 27, d: 19, a: 11, map: 'Longreach',
      stat: 'Calling practice', gain: 1.7, result: 'lost', skin: 'Old Copper Gloves', set: 'Old Copper', name: 'Tobiah Achterberg',
      role: 'analyst', facility: 'analysis', level: 3, wage: 1250,
      won: 'lost', n: 3, rating: '1.27', trait: 'Nervous on stage', reward: '+$2,500, +300 fans', who: 'Your analyst', play: 'A Long Door execute (Longreach)', oldmap: 'Cinderyard', newmap: 'Longreach',
    };
    const sets = [base, { ...base, comp: 'Masters 2', maps: '13-11, 9-13, 14-12, 11-13, 13-10', score: '3-2' }];
    const bad: string[] = [];
    for (const slots of sets) for (const [k, arr] of Object.entries(FEED)) for (const t of arr) {
      const line = fill(t, slots);
      if (line.includes('{') || line.length > 90) bad.push(`${k} (${line.length}): ${line}`);
    }
    expect(bad).toEqual([]);
  });
});

// ------------------------------------------------------------------ drama
/** A world a few weeks into a captain career with enough going on to fire most cards. */
function livedIn(stage: 'captain' | 'owner', won: boolean): World {
  const w = createWorld('lived', 0, 'tester');
  w.week = 30; w.now = w.epoch + 30 * PACING.weekMs;
  const org = Object.values(w.orgs).find((o) => o.tier === 'elite' && !o.isRival)!;
  const u = w.players[w.userPlayerId];
  org.isUser = true; w.userOrgId = org.id; w.stage = stage;
  org.roster = [u.id, ...org.roster];
  u.contract = { orgId: org.id, wage: 0, untilWeek: w.week + 40, buyout: 100 };
  org.money = won ? 25000 : 300; org.fans = won ? 3500 : 800;
  const st = org.roster.slice(1, 5).map((id) => w.players[id]);
  const traitSets = [['streamer', 'party', 'ego', 'trash_talker'], ['ego', 'hot_head', 'quiet_genius', 'info_hoarder', 'mentor'], ['choker', 'homesick', 'grinder', 'lurker', 'nervous'], ['rifle_only', 'eco_demon', 'travel_weary', 'shy', 'glass']];
  st.forEach((p, i) => { p.traits = traitSets[i]; p.fatigue = 75; p.morale = 30; p.joinedWeek = w.week - 2; p.peakRr = 1000; p.peakDiv = 1; p.lang = ['en', 'fr', 'de', 'pl'][i]; });
  st[0].formHistory = [1.4, 1.5, 1.35]; st[1].formHistory = [0.6, 0.7, 0.65];
  st[2].birthWeek = w.week - 26 * PACING.weeksPerSeason;
  st[3].bestMap = w.ladderMap;
  if (st[0].contract) st[0].contract.untilWeek = w.week + 4;
  st[0].friends.push(st[1].id); st[1].friends.push(st[0].id);
  const bench = org.roster.slice(5).map((id) => w.players[id]);
  for (const b of bench) { b.benchWeeks = 8; b.birthWeek = w.week - 17 * PACING.weeksPerSeason; b.stats = { aim: 95, sense: 95, util: 95, clutch: 95, comms: 95, cons: 95 }; }
  // matches: two played (won or lost), one upcoming at a LAN comp
  const other = Object.values(w.orgs).find((o) => o.tier === 'elite' && o.id !== org.id)!;
  const compId = 'tc0';
  w.comps[compId] = { id: compId, name: 'Elite Ladder', kind: 'ladder', tier: 'elite', season: 1, teams: [org.id, other.id], format: 'league', bo: 1, startWeek: 0, weekStep: 1, matchIds: [], done: false, placements: [], prizes: [], points: [], stage: 0.4, lan: true } as World['comps'][string];
  const lines = org.roster.slice(0, 5).map((id, i) => ({ id, k: i === 0 ? 3 : 22, d: 17, a: 4, fk: 1, fd: 2, clutches: 2, plants: 0, rating: i === 0 ? (won ? 1.5 : 0.6) : i === 1 ? 1.7 : 0.7, rounds: 24, utilThrown: 20, utilUseful: 3, multi: 0, tiltPeak: 0, agent: 'vesper' }));
  for (let i = 0; i < 3; i++) {
    const m: MatchRec = { id: `tm${i}`, compId, label: 'R1', week: w.week - (i === 2 ? -1 : i), at: w.now - (i === 2 ? -1000 : 1000 * (i + 1)), a: org.id, b: other.id, bo: 3, key: false, played: i < 2, winner: i < 2 ? (won ? org.id : other.id) : undefined, score: won ? [2, 1] : [1, 2], detail: i === 0 ? 'td0' : undefined };
    w.matches[m.id] = m;
  }
  w.details.td0 = { winner: won ? 0 : 1, maps: [{ map: 'kiln', pickedBy: null, score: won ? [13, 11] : [11, 13], winner: won ? 0 : 1, rounds: [], lines, keyRounds: [], comps: [[], []], firstAtk: 0 }], mapScore: won ? [2, 1] : [1, 2], veto: [], mvp: '', lines, at: w.now, vs: other.name, compName: 'Elite Ladder' } as unknown as World['details'][string];
  // the rival plays too
  const rival = w.orgs[w.rivalOrgId]; rival.tier = won ? 'open' : 'elite';
  w.matches.rm = { id: 'rm', compId, label: 'R1', week: w.week, at: w.now - 10, a: rival.id, b: other.id, bo: 3, key: false, played: true, winner: other.id, score: [0, 2] };
  // org life
  const pr = { playerId: Object.values(w.players).find((p) => !p.contract && !p.isUser)!.id, scoutId: 's0', foundAt: w.now, looks: 1, ranges: {}, potLo: 3, potHi: 5, shownTraits: [], hiddenCount: 1, note: '', rare: true, watchers: [w.rivalOrgId], rescoutAt: 0, status: 'open', askWage: 100 } as unknown as Prospect;
  w.prospects.push(pr);
  w.staff.push({ id: 'st1', name: 'tester', role: 'coach', skill: 50, wage: 0, color: '#C8F250', formerPlayer: w.userPlayerId }, { id: 'st2', name: 'Vida Okafor', role: 'psych', skill: 50, wage: 100, color: '#5FD3C6' }, { id: 'st3', name: 'Emil Rasku', role: 'analyst', skill: 50, wage: 100, color: '#9AD86B' });
  w.sponsors.push({ id: 'sp1', name: 'Kettle Energy', perWeek: 100, target: { kind: 'wins', n: 5, byWeek: w.week + 2, label: 'Win 5 matches' }, bonus: 1000, startWeek: w.week - 20, endWeek: w.week + 20 });
  w.skins.push({ id: 'sk1', name: 'Old Copper Knife', set: 'Old Copper', rarity: 'rare', bonus: 0.005, equipped: true });
  w.trophies.push({ name: 'Crossfire Open 3', season: 1, week: w.week, place: 1 });
  w.patch.notes = [{ agent: st[0].agents[0]?.agent ?? 'vesper', delta: -0.2 }];
  if (!won) w.flags.skipCups = 1;
  return w;
}

function soloLived(low = false): World {
  const w = createWorld('solo', 0, 'tester');
  w.now = w.epoch + 5 * PACING.weekMs;
  const u = w.players[w.userPlayerId];
  u.rr = low ? 1190 : 2250; u.fatigue = 80;
  w.solo.placementsLeft = 0; w.solo.rankedGames = low ? 14 : 5; w.solo.trainingStat = 'aim'; w.solo.trainingUntil = w.now + 1000;
  w.solo.history = Array.from({ length: 8 }, (_, i) => ({ at: w.now - i, win: false, rrDelta: i % 2 ? 9 : -9, rating: 1.4, k: 26, d: 14, a: 3, map: 'kiln' }));
  w.solo.history[7].rrDelta = low ? -20 : -60;
  const free = Object.values(w.players).filter((p) => !p.isUser && !p.contract);
  free[0].traits = ['party', 'hot_head']; free[1].traits = ['streamer']; free[1].rr = 2250;
  w.solo.contacts = [free[0].id, free[2].id, free[3].id];
  w.solo.tryoutOffers = [Object.keys(w.orgs)[0]];
  return w;
}

function runAll(ev: DramaDef, w: World, seeds = ['x', 'y', 'z']) {
  const built = [];
  for (const s of seeds) {
    const ctx = ev.trigger(w, new Rng(s));
    if (!ctx) continue;
    const b = ev.build(w, ctx, new Rng(s));
    if (b) built.push({ ctx, b });
  }
  return built;
}

describe('drama events', () => {
  it('64+ events with unique keys', () => {
    expect(DRAMA_EVENTS.length).toBeGreaterThanOrEqual(64);
    expect(EXTRA_EVENTS.length).toBeGreaterThanOrEqual(52);
    expect(new Set(DRAMA_EVENTS.map((e) => e.key)).size).toBe(DRAMA_EVENTS.length);
  });
  it('covers all three stages, 10+ solo cards', () => {
    const solo = EXTRA_EVENTS.filter((e) => e.stages?.includes('solo')).length;
    expect(solo).toBeGreaterThanOrEqual(10);
    expect(EXTRA_EVENTS.some((e) => e.stages?.includes('captain'))).toBe(true);
    expect(EXTRA_EVENTS.some((e) => e.stages?.includes('owner'))).toBe(true);
    for (const e of EXTRA_EVENTS) expect(e.cooldown, e.key).toBeGreaterThan(0);
  });
  it('triggers and builds run on a fresh world without throwing', () => {
    const w = createWorld('t', 0, 'tester');
    for (const ev of DRAMA_EVENTS) {
      const ctx = ev.trigger(w, new Rng('x'));
      if (!ctx) continue;
      const b = ev.build(w, ctx, new Rng('x'));
      if (!b) continue;
      expect(b.text.includes('!'), ev.key).toBe(false);
      expect(b.choices.length, ev.key).toBeGreaterThanOrEqual(2);
      expect(b.choices.length, ev.key).toBeLessThanOrEqual(3);
    }
  });
  it('in lived-in worlds most cards fire, read as one sentence, and every choice resolves', () => {
    const worlds = [soloLived(), soloLived(true), livedIn('captain', false), livedIn('captain', true), livedIn('owner', false), livedIn('owner', true)];
    const fired = new Set<string>();
    for (const w of worlds) for (const ev of DRAMA_EVENTS) {
      for (const [idx, { ctx, b }] of runAll(ev, w).entries()) {
        fired.add(ev.key);
        if (process.env.DUMP_CARDS) console.log(`[${w.stage}] ${ev.key} | ${b.who}: ${b.text} | ${b.choices.map((c) => `${c.label} (${c.effects.map((e) => e.label).join(', ')})`).join(' / ')}`);
        expect(b.text.includes('!'), ev.key).toBe(false);
        expect(b.choices.length, ev.key).toBeGreaterThanOrEqual(EXTRA_EVENTS.includes(ev) ? 2 : 1);
        expect(b.choices.length, ev.key).toBeLessThanOrEqual(3);
        expect(b.text.includes('undefined') || b.text.includes('NaN') || b.text.includes('[object'), `${ev.key}: ${b.text}`).toBe(false);
        for (const ch of b.choices) {
          expect(ch.label.length, `${ev.key}: ${ch.label}`).toBeLessThanOrEqual(24);
          expect(ch.label.includes('!')).toBe(false);
        }
        if (EXTRA_EVENTS.includes(ev)) expect(/[.?]\s+[A-Z]/.test(b.text.replace(/\b(Mr|Dr)\.\s/g, '')), `one sentence: ${b.text}`).toBe(false);
        // every button applies cleanly to a copy of the world
        if (idx === 0) b.choices.forEach((_, i) => {
          const c = structuredClone(w);
          const card = pushCard(c, ev.key, b.who, b.color, b.text, b.choices, { ...ctx.data, ...(b.data ?? {}) });
          expect(() => resolveCard(c, card.id, i)).not.toThrow();
        });
      }
    }
    const missing = EXTRA_EVENTS.filter((e) => !fired.has(e.key)).map((e) => e.key);
    if (process.env.DUMP_CARDS) console.log('never fired:', missing.join(', '));
    expect(missing.length, `never fired: ${missing.join(', ')}`).toBeLessThanOrEqual(8);
  });
});
