import { describe, it, expect } from 'vitest';
import { createWorld, advance, playMatchRec } from '../src/engine/game';
import { formTeam } from '../src/engine/solo';
import { histOf, rankings, playerRankings, statsHub, pinRound, onMatchPlayed, HIST_CAP, AUTO_CAP } from '../src/engine/history';
import { HOUR } from '../src/engine/clock';
import { PACING } from '../src/engine/pacing';
import type { World } from '../src/engine/world';

const T0 = 1_700_000_000_000;
function career(seed: string, days: number): World {
  const w = createWorld(seed, T0, 'tester');
  const me = w.players[w.userPlayerId]; me.peakRr = me.rr = 1300;
  const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).sort((a, b) => b.rr - a.rr).slice(0, 4);
  formTeam(w, 'Test Five', 'TST', fa.map((p) => p.id), T0);
  let now = T0;
  while (now < T0 + days * 24 * HOUR) { now += 3 * HOUR; const r = advance(w, now, { autoKey: true }); for (const m of r.held) playMatchRec(w, m); }
  return w;
}

describe('history, rankings, awards, records', () => {
  const w = career('hist1', 8);   // more than one season (56 weeks = 7 days)
  const h = histOf(w);
  it('world rankings: everyone ranked by rating, with last week\'s place for the arrows', () => {
    const r = rankings(w);
    expect(r.length).toBeGreaterThan(40);
    for (let i = 1; i < r.length; i++) expect(r[i - 1].pts).toBeGreaterThanOrEqual(r[i].pts);
    expect(r.filter((x) => x.prev !== null).length).toBeGreaterThan(r.length * 0.8);
    expect(r.some((x) => x.prev !== null && x.prev !== x.place)).toBe(true);
    expect(r.find((x) => x.you)).toBeTruthy();
  });
  it('player rankings: rated players in order, with last week\'s place, your players marked', () => {
    const p = playerRankings(w);
    expect(p.length).toBeGreaterThan(100);
    for (let i = 1; i < p.length; i++) expect(p[i - 1].pts).toBeGreaterThanOrEqual(p[i].pts);
    expect(p.filter((x) => x.prev !== null).length).toBeGreaterThan(p.length * 0.5);
    expect(p.some((x) => x.mine)).toBe(true);
  });
  it('finals and milestones are stored by themselves, inside their cap', () => {
    const auto = h.auto ?? [];
    expect(auto.length).toBeGreaterThan(0);
    expect(auto.length).toBeLessThanOrEqual(AUTO_CAP);
    expect(auto.every((x) => /^(Final|First match|Semi-final won):/.test(x.label))).toBe(true);
    expect(JSON.stringify(auto).length).toBeLessThan(AUTO_CAP * 40 * 1024);
  });
  it('season awards after a season ends; the stats hub reads your maps', () => {
    expect(w.week).toBeGreaterThanOrEqual(PACING.weeksPerSeason);
    expect(h.awards.filter((a) => a.season === 1).map((a) => a.key)).toEqual(expect.arrayContaining(['team', 'player', 'top', 'caller']));
    const s = statsHub(w);
    expect(s.maps).toBeGreaterThan(10);
    expect(Object.keys(s.byMap).length).toBeGreaterThanOrEqual(3);
    expect(s.pistol.of).toBe(s.maps * 2);
    expect(Object.values(h.heat).some((x) => x.k.some((v) => v > 0) && x.d.some((v) => v > 0))).toBe(true);
    expect(h.snaps.length).toBeGreaterThan(10);
  });
  it('records: set, and a bot that beats yours takes it and you are told', () => {
    expect(Object.keys(h.records)).toEqual(expect.arrayContaining(['streak', 'seasonWins', 'rating']));
    const youId = w.userOrgId!;
    h.records.streak = { key: 'streak', title: 'Longest win streak', value: 5, label: '5 straight wins', holder: 'Test Five', holderId: youId, you: true, at: w.now };
    const bot = Object.values(w.orgs).find((o) => !o.isUser)!;
    const other = Object.values(w.orgs).find((o) => !o.isUser && o !== bot)!;
    h.streak[bot.id] = 5;
    onMatchPlayed(w, { id: 'x', compId: 'none', label: '', week: w.week, at: w.now, a: bot.id, b: other.id, bo: 1, key: false, played: true, winner: bot.id });
    expect(h.records.streak.holderId).toBe(bot.id);
    expect(w.feed.some((f) => f.key === 'recordBroken')).toBe(true);
  });
  it('retention: history stays inside its budget, pins are capped by the slots', async () => {
    const noPins = JSON.stringify({ ...h, pins: [], auto: [] }).length;
    expect(noPins).toBeLessThan(80 * 1024);
    expect(h.maps.length).toBeLessThanOrEqual(HIST_CAP.maps);
    const d = Object.entries(w.details).find(([, x]) => x.maps[0]?.rounds.some((r) => r.events));
    expect(d).toBeTruthy();
    const ri = d![1].maps[0].rounds.findIndex((r) => r.events);
    const pin = pinRound(w, d![0], 0, ri);
    expect(pin).not.toBeNull();
    expect(JSON.stringify(pin).length).toBeLessThan(40 * 1024);
    expect(pinRound(w, d![0], 0, ri)).toBeNull(); // the same round twice
    // the whole save: every log for the last 5 matches, one key round a map for the next 10, then none
    const { pruneDetails } = await import('../src/engine/game');
    pruneDetails(w);
    expect(JSON.stringify(w.details).length).toBeLessThan(2.8 * 1024 * 1024);   // perception round: facing and sound in the logs
    expect(JSON.stringify(w).length).toBeLessThan(4.5 * 1024 * 1024);   // stored matches 2.8, players 0.5, history and the finals archive 0.3, the rest 0.5
  });
});
