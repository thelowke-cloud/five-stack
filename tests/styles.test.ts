import { describe, it, expect } from 'vitest';
import { createWorld } from '../src/engine/game';
import { PLAY_STYLES, STYLE_ORDER, styleToPlan, styleOfPlan, suggestStyle, agentFor } from '../src/engine/styles';
import { prepareRanked, playRanked, lobbyInfo } from '../src/engine/solo';
import { planLines, newTally, JOBS_FOR_ROLE } from '../src/engine/plan';
import { isOpen } from '../src/engine/unlocks';

const T0 = 1_700_000_000_000;

describe('play styles (round 5b): one choice before a game', () => {
  it('each style fills every plan field, and the four are distinct', () => {
    const plans = STYLE_ORDER.map((id) => styleToPlan(id, { map: 'kiln' }));
    for (const p of plans) for (const k of ['job', 'risk', 'priority', 'money'] as const) expect(p[k]).toBeTruthy();
    expect(new Set(plans.map((p) => `${p.job}|${p.risk}|${p.priority}|${p.money}|${p.move}`)).size).toBe(4);
    for (const id of STYLE_ORDER) expect(styleOfPlan(styleToPlan(id, { map: 'quarry' }))).toBe(id);
    expect(PLAY_STYLES.carry.plan).toMatchObject({ job: 'entry', risk: 'aggressive', priority: 'kills' });
    expect(PLAY_STYLES.safe.plan).toMatchObject({ job: 'anchor', risk: 'safe', priority: 'round' });
    expect(PLAY_STYLES.lurk.plan.job).toBe('lurker');
  });
  it('in team matches the job is limited to what your role gives you', () => {
    for (const role of ['duelist', 'initiator', 'controller', 'sentinel'] as const)
      for (const id of STYLE_ORDER) expect(JOBS_FOR_ROLE[role]).toContain(styleToPlan(id, { role, teamRole: true }).job);
  });
  it('the suggestion is the measured best open card for the enemy aim and the map', async () => {
    const { styleEdge } = await import('../src/engine/plan');
    const all = () => true, two = (id: string) => id === 'carry' || id === 'team';
    for (const g of [-8, -4, 0, 3, 8]) for (const m of ['longreach', 'quarry', 'kiln']) {
      const best = (['carry', 'team', 'safe', 'lurk'] as const).reduce((a, id) => (styleEdge(id, g, m) > styleEdge(a, g, m) ? id : a), 'carry' as 'carry' | 'team' | 'safe' | 'lurk');
      expect(suggestStyle(g, m, all)).toBe(best);
      expect(['carry', 'team']).toContain(suggestStyle(g, m, two));   // a new player has two cards
    }
    // the one large effect: never Safe on a long-rotation map
    for (const g of [-8, 0, 8]) expect(suggestStyle(g, 'longreach', all)).not.toBe('safe');
  });
  it('a ranked game with a style: the map comes with the lobby, the agent is picked for the job, sites follow the map', () => {
    const w = createWorld('st1', T0, 'tester');
    const L = lobbyInfo(w)!;
    expect(L.map).toBeTruthy();
    const prep = prepareRanked(w, T0, { style: 'carry' })!;
    expect(prep.ctx.fixedMap).toBe(L.map);
    expect(prep.A.plan!.plan.job).toBe('entry');
    const forced = (prep.ctx as { forcedAgents?: Record<string, string> }).forcedAgents?.[w.userPlayerId];
    expect(forced).toBe(agentFor(w.players[w.userPlayerId], 'entry', prep.A.players.slice(1)).id);
  });
  it('the warm-up is done for you before the first game of the day, once', () => {
    const w = createWorld('st2', T0, 'tester');
    w.flags.quickSim = 1;
    w.track = { xp: 999, teamXp: 0, got: ['warmup'], log: [], playSec: 0 };
    const f0 = w.solo.focus ?? 100;
    playRanked(w, T0, { style: 'team' });
    expect(w.solo.warmedDay).toBe(true);
    const spent = f0 - (w.solo.focus ?? 0);
    playRanked(w, T0, { style: 'team' });
    expect(f0 - (w.solo.focus ?? 0) - spent).toBeLessThan(spent);   // the second game pays no warm-up
  });
  it('the result names the style ("Carry: 6 first kills, 7 first deaths")', () => {
    const t = { ...newTally(), firstKills: 6, firstDeaths: 7 };
    expect(planLines(styleToPlan('carry'), t, 'Carry')[0]).toBe('Carry: 6 first kills, 7 first deaths');
  });
  it('Details opens once all four styles have been played', () => {
    const w = createWorld('st3', T0, 'tester');
    w.flags.quickSim = 1;
    expect(isOpen(w, 'planDetails')).toBe(false);
    w.track = { xp: 999, teamXp: 0, got: ['style-safe', 'style-lurk'], log: [], playSec: 0 };
    for (const id of STYLE_ORDER) playRanked(w, T0, { style: id });
    expect(w.solo.stylesSeen?.length).toBe(4);
    expect(isOpen(w, 'planDetails')).toBe(true);
  });
  it('an old save keeps its plan as the Custom card', async () => {
    const { migrate } = await import('../src/ui/store');
    const w = createWorld('st4', T0, 'tester');
    const raw = JSON.parse(JSON.stringify(w));
    raw.version = 7; raw.solo.plan = { job: 'support', risk: 'safe', priority: 'team', money: 'save', siteAtk: 'A', siteDef: null };
    const m = migrate(raw);
    expect(m.solo.style).toBe('custom');
    expect(m.solo.custom?.plan.job).toBe('support');
    expect(m.solo.custom?.plan.siteAtk).toBe('A');
  });
});
