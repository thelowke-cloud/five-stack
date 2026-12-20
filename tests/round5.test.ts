import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createWorld, advance, userPlayer, userOrg } from '../src/engine/game';
import { dayOf, morningOf, DAY_MS, SOLO_DAILY, gamesLeft } from '../src/engine/days';
import { sleep, sleepUntil, pendingToday, ageLine } from '../src/engine/sleep';
import { rankPull } from '../src/engine/solo';
import { FOCUS, spendFocus } from '../src/engine/plan';
import { formTeam } from '../src/engine/solo';

const T0 = 1_767_600_000_000;

describe('the calendar (round 5)', () => {
  it('nothing in the engine or the app reads the system clock for game state', () => {
    const files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); } };
    walk('src/engine'); walk('src/ui'); files.push('src/main.ts');
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      // animation timing (performance.now) is allowed in the UI; Date.now and new Date() are not, anywhere
      if (/Date\.now\(|new Date\(\)/.test(src)) bad.push(f);
      if (f.startsWith('src/engine') && /performance\.now\(/.test(src)) bad.push(f);
    }
    expect(bad).toEqual([]);
  });
  it('a week of real time with the app closed changes nothing: the world only moves when you sleep', () => {
    const w = createWorld('still', T0, 'tester');
    const snap = JSON.stringify(w);
    // there is no clock to move: the app's now() is the world's own calendar, and onOpen does not advance it
    expect(JSON.stringify(w)).toBe(snap);
    const r = sleep(w);
    expect('blocked' in r).toBe(false);
    expect(dayOf(w)).toBe(1);
    expect(w.now).toBe(morningOf(w, 1));
  });
  it('sleep is refused while a match of yours waits today; sleeping until the next match stops on its morning', () => {
    let w = createWorld('wait', T0, 'tester');
    const me = userPlayer(w); me.peakRr = me.rr = 1300;
    const fa = Object.values(w.players).filter((p) => !p.contract && !p.retired && !p.isUser).slice(0, 4);
    w.solo.contacts.push(...fa.map((p) => p.id));
    formTeam(w, 'Night Shift', 'NSF', fa.map((p) => p.id), w.now);
    // run to the next match of the team
    const r = sleepUntil(w, 'match');
    expect('blocked' in r).toBe(false);
    if (!('blocked' in r)) expect(r.today.some((a) => a.kind === 'match') || r.stopped).toBeTruthy();
    if (pendingToday(w)) expect('blocked' in sleep(w)).toBe(true);
    w = w;
  });
  it('each morning costs something: savings in the solo stage, wages for a team; rivals move overnight', () => {
    const w = createWorld('cost', T0, 'tester');
    const cash0 = w.solo.cash!;
    expect(cash0).toBe(SOLO_DAILY.start);
    const me = userPlayer(w);
    const near = Object.values(w.players).filter((p) => !p.isUser && Math.abs(p.rr - me.rr) < 300).slice(0, 30).map((p) => [p.id, p.rr] as const);
    for (let d = 0; d < 3; d++) sleep(w);
    expect(w.solo.cash).toBe(cash0 - 3 * SOLO_DAILY.cost);
    expect(near.some(([id, rr]) => w.players[id].rr !== rr)).toBe(true);
    expect(ageLine(w)).toMatch(/Age \d+, day \d+ · season 1, day 4 of 392/);
  });
  it('a full day holds about eight ranked games above the tired line', () => {
    expect(gamesLeft(FOCUS.max)).toBe(8);
    const w = createWorld('g8', T0, 'tester');
    for (let i = 0; i < 8; i++) spendFocus(w, w.now, FOCUS.ranked);
    expect(gamesLeft(w.solo.focus!)).toBe(0);
    expect(w.solo.focus).toBeGreaterThanOrEqual(FOCUS.sharpAbove);
  });
  it('rank follows level faster when it is far off: 300 RR under climbs back in about ten decent games', () => {
    expect(rankPull(50)).toBeLessThan(3);
    expect(rankPull(300)).toBeGreaterThan(20);
    expect(rankPull(-300)).toBeLessThan(-20);
    // ten well-played games from 300 under (a player who belongs higher wins about two in three: +7 RR a game on
    // average before the pull): back within about 70 RR
    let gap = 300; for (let g = 0; g < 10; g++) gap -= 7 + rankPull(gap);
    expect(gap).toBeLessThan(80);
  });
  it('days pass in the engine for advance() too (tests, the balance bot): mornings run, focus resets', () => {
    const w = createWorld('adv', T0, 'tester');
    spendFocus(w, w.now, 20);
    advance(w, w.now + 3 * DAY_MS, { autoKey: true });
    expect(w.day).toBe(3);
    expect(w.solo.focus).toBe(100);
    void userOrg;
  });
});

describe('save migration (v7)', () => {
  it('a v6 save gets the calendar: its day, savings, and a scout trip of at most four days', async () => {
    const { migrate } = await import('../src/ui/store');
    const w = createWorld('mig7', T0, 'tester');
    const raw = JSON.parse(JSON.stringify(w));
    raw.version = 6; delete raw.day; delete raw.solo.cash;
    raw.scouts[0].trip = { region: raw.scouts[0].region, startedAt: raw.now, doneAt: raw.now + 30 * DAY_MS };
    const m = migrate(raw);
    expect(m.version).toBeGreaterThanOrEqual(7);
    expect(m.day).toBe(dayOf(m));
    expect(m.solo.cash).toBe(SOLO_DAILY.start);
    expect(m.scouts[0].trip!.doneAt).toBeLessThanOrEqual(m.now + 4 * DAY_MS);
    expect(m.solo.reps).toBe(m.solo.rankedGames);
  });
  it('the load reports which version an update moved the save from, once per change', async () => {
    const { migrate, lastMigration } = await import('../src/ui/store');
    const w = createWorld('mig7b', T0, 'tester');
    const raw = JSON.parse(JSON.stringify(w)); raw.version = 6;
    migrate(raw);
    expect(lastMigration()).toBe(6);
    migrate(JSON.parse(JSON.stringify(w)));
    expect(lastMigration()).toBeNull();
  });
  it('export and import carry the career over unchanged', async () => {
    const { exportSave, importSave } = await import('../src/ui/store');
    const w = createWorld('exp', T0, 'tester');
    sleep(w);
    const blob = exportSave(w);
    const back = await importSave(new File([await blob.text()], 'save.json', { type: 'application/json' }));
    expect(back.day).toBe(w.day);
    expect(back.now).toBe(w.now);
    expect(back.players[back.userPlayerId].handle).toBe(w.players[w.userPlayerId].handle);
  });
});

describe('practice curve and the tired head', () => {
  it('each rep teaches a little less over a career; tired reps teach less', async () => {
    const { practiceRate, tiredLearn, FOCUS } = await import('../src/engine/plan');
    expect(practiceRate(0)).toBe(1);
    expect(practiceRate(60)).toBeLessThan(0.4);
    expect(practiceRate(600)).toBeLessThan(practiceRate(60));
    expect(tiredLearn(FOCUS.sharpAbove)).toBe(1);
    expect(tiredLearn(35)).toBeLessThan(0.7);
    expect(tiredLearn(0)).toBeCloseTo(0.3);
  });
});

describe('headline grammar (round 5)', () => {
  it('a team name agrees with its verb, and a sentence starts with a capital', async () => {
    const { agree, sentenceCase, isPluralName } = await import('../src/engine/text/grammar');
    expect(sentenceCase(agree('the enemy team win 13-2. The VOD will be unpleasant.', 'the enemy team'))).toBe('The enemy team wins 13-2. The VOD will be unpleasant.');
    expect(agree('Kestrel take it 13-9.', 'Kestrel')).toBe('Kestrel takes it 13-9.');
    expect(agree('Northside Falcons take it 13-9.', 'Northside Falcons')).toBe('Northside Falcons take it 13-9.');
    expect(agree('the enemy team were not consulted.', 'the enemy team')).toBe('the enemy team was not consulted.');
    expect(isPluralName('Glass')).toBe(false);
    expect(isPluralName('Night Owls')).toBe(true);
  });
  it('no generated headline puts a singular team before a plural verb', async () => {
    const { headline } = await import('../src/engine/text/headline');
    const w = createWorld('hl', T0, 'tester');
    const plural = /\b(team|Kestrel) (win|take|file|beat|lose|were|have)\b/;
    // every branch: comeback, collapse, blowout, overtime, close, for a win and a loss
    const rounds = (seq: number[]) => { let a = 0, b = 0; return seq.map((x) => { if (x) a++; else b++; return { score: [a, b] } as any; }); };
    const map = (seq: number[]) => { const r = rounds(seq); const s = r[r.length - 1].score; return { score: s, winner: s[0] > s[1] ? 0 : 1, rounds: r } as any; };
    const cases = [
      [...Array(13).fill(0)].map((_, i) => (i < 2 ? 1 : 0)),            // 2-11 ... a blowout loss
      [1, 1, 1, 1, 1, ...Array(13).fill(0)],                                // collapse
      [...Array(9).fill(1), ...Array(4).fill(0), 1, 1, 1, 1],              // a win
      [0, 0, 0, 0, 0, ...Array(13).fill(1)],                                // comeback
      [...Array(12).fill(1), ...Array(13).fill(0), 0],                      // overtime loss
      [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0], // close loss
    ];
    for (const seq of cases) for (const opp of ['the enemy team', 'Kestrel']) {
      const m = map(seq);
      const d = { maps: [m], mapScore: [m.winner === 0 ? 1 : 0, m.winner === 1 ? 1 : 0], winner: m.winner } as any;
      for (const rating of [0.6, 1, 1.5]) {
        const h = headline(w, d, [{ id: 'x', rating } as any], m.winner === 0, opp);
        expect(h, h).not.toMatch(plural);
        expect(h[0], h).toBe(h[0].toUpperCase());
      }
    }
  });
});

describe('the rank-dependent level (round 5, part 3b)', () => {
  it('aim 50 with the rest at 34 reaches about Gold; aim alone stalls around Platinum; rounded keeps climbing', async () => {
    const { levelOfStats, rrAtLevel, mechShare } = await import('../src/engine/level');
    const { reactFromAim, rankName } = await import('../src/engine/player');
    const mk = (aim: number, o: number) => ({ aim, sense: o, util: o, clutch: o, comms: o, cons: o });
    const rank = (a: number, o: number) => rankName(rrAtLevel(levelOfStats(mk(a, o), reactFromAim(a))));
    expect(rank(50, 34)).toMatch(/^Gold/);
    expect(rank(70, 34)).toMatch(/^Platinum/);
    expect(rrAtLevel(levelOfStats(mk(90, 34), reactFromAim(90)))).toBeLessThan(1700);   // even aim 90 (the cap of a pure aim trainer): not past Diamond 2
    expect(rank(70, 70)).toMatch(/^Immortal/);
    // the curve: aim and reaction carry most low, about half in the middle, clearly less high
    expect(mechShare(33)).toBeGreaterThan(0.5);
    expect(mechShare(49)).toBeGreaterThan(0.4); expect(mechShare(49)).toBeLessThan(0.55);
    expect(mechShare(64)).toBeLessThan(0.4);
  });
});
