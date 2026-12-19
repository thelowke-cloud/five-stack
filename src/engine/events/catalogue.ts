// Drama card catalogue. Every card has a trigger in the sim state; text is one sentence.
import type { DramaDef } from './helpers';
import { chip, me, starters, bench, userOrg, userMatches, userWon, lostStreak, winStreak, lastDetail, avgForm, pick } from './helpers';
import { CHARACTERS } from './characters';
import { overall, ageOf, rankName } from '../player';
import { EXTRA_EVENTS } from './more';

const C = CHARACTERS;

export const CORE_EVENTS: DramaDef[] = [
  // ---------------------------------------------------------------- solo stage
  {
    key: 'soloDuoAsk', stages: ['solo'], cooldown: 3,
    trigger: (w) => {
      const h = w.solo.history.slice(-1)[0];
      if (!h || !h.win || h.rating < 1.05) return null;
      const cand = Object.values(w.players).find((p) => !p.contract && !p.isUser && !w.solo.contacts.includes(p.id) && Math.abs(p.rr - me(w).rr) < 250 && !p.retired);
      return cand ? { data: { player: cand.id }, p: cand } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#C8F250', text: `${c.p!.handle} wants to duo after that one.`, choices: [
      { label: 'Add them', effects: [chip('focus', -8)], action: 'addContact', arg: c.p!.id },
      { label: 'Ignore', effects: [], action: 'none' },
    ] }),
  },
  {
    key: 'soloMum', stages: ['solo'], cooldown: 10,
    trigger: (w) => (w.solo.rankedGames >= 8 && (w.solo.focus ?? 100) < 40 ? { data: {} } : null),
    build: () => ({ who: C.mum.name, color: C.mum.color, text: 'Mum asks if this is a job yet.', choices: [
      { label: 'Log off early', effects: [chip('focus', 16), chip('rr', -10)], action: 'none' },
      { label: 'One more game', effects: [chip('fatigue', 6)], action: 'none' },
    ] }),
  },
  {
    key: 'soloSmurfAccusation', stages: ['solo'], cooldown: 8,
    trigger: (w) => { const h = w.solo.history.slice(-3); return h.length === 3 && h.every((x) => x.win && x.rating > 1.2) ? { data: {} } : null; },
    build: () => ({ who: 'Enemy team', color: '#FF7A66', text: 'Three wins in a row and the enemy team reports you for smurfing.', choices: [
      { label: 'Screenshot it', effects: [chip('morale', 4), chip('fame', 1)], action: 'none' },
      { label: 'Say nothing', effects: [], action: 'none' },
    ] }),
  },
  // ---------------------------------------------------------------- team stages
  {
    key: 'pistolTiltGag', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => {
      const p = starters(w).find((x) => x.traits.includes('pistol_tilt'));
      const d = lastDetail(w);
      if (!p || !d) return null;
      const lostPistol = d.maps.some((m) => m.rounds[0] && m.rounds[0].winner !== (d.maps[0] ? 0 : 0));
      return lostPistol ? { data: { player: p.id }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} lost the pistol and has gone silent.`, choices: [
      { label: 'Talk it out', effects: [chip('morale', 5), chip('teamMorale', -1)], action: 'none' },
      { label: 'Let it stew', effects: [chip('morale', -3), chip('form', 1)], action: 'none' },
    ] }),
  },
  {
    key: 'egoClash', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const egos = starters(w).filter((p) => p.traits.includes('ego'));
      if (egos.length < 2) return null;
      return { data: { player: egos[0].id, other: egos[1].id }, p: egos[0], q: egos[1] };
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF7A66', text: `${c.p!.handle} and ${c.q!.handle} both want the entry spot.`, choices: [
      { label: `Back ${c.p!.handle}`, effects: [chip('morale', 6), chip('chem', -2)], action: 'none' },
      { label: `Back ${c.q!.handle}`, effects: [chip('morale', -6), chip('chem', -2)], action: 'none' },
      { label: 'Rotate it', effects: [chip('chem', -1), chip('teamMorale', -1)], action: 'none' },
    ] }),
  },
  {
    key: 'losingStreakMeeting', stages: ['captain', 'owner'], cooldown: 6,
    trigger: (w) => (lostStreak(w) >= 3 ? { data: { n: lostStreak(w), scope: 'team' }, n: lostStreak(w) } : null),
    build: (w, c) => ({ who: 'Team chat', color: '#A3ACB8', text: `${c.n} losses in a row and the team chat has gone quiet.`, choices: [
      { label: 'Day off', effects: [chip('teamMorale', 5), chip('fatigue', -10)], action: 'none' },
      { label: 'Extra scrims', effects: [chip('teamMorale', -3), chip('form', 1), chip('fatigue', 8)], action: 'none' },
    ] }),
  },
  {
    key: 'winStreakHype', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => (winStreak(w) >= 4 ? { data: { n: winStreak(w), scope: 'team' }, n: winStreak(w) } : null),
    build: (w, c) => ({ who: C.reporter.name, color: C.reporter.color, text: `${C.reporter.name.split(' ')[0]} wants a quote on the ${c.n}-match streak.`, choices: [
      { label: 'Give a quote', effects: [chip('fans', 120), chip('teamMorale', -1)], action: 'none' },
      { label: 'No comment', effects: [chip('rep', 1)], action: 'none' },
    ] }),
  },
  {
    key: 'benchSulk', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => { const p = bench(w).find((x) => x.benchWeeks >= 6 && x.morale < 50); return p ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} asks how long the bench is for.`, choices: [
      { label: 'Promise minutes', effects: [chip('morale', 8), chip('chem', -1)], action: 'none' },
      { label: 'Release', effects: [chip('chem', 1)], action: 'release', arg: c.p!.id },
      { label: 'Be honest', effects: [chip('morale', -4)], action: 'none' },
    ] }),
  },
  {
    key: 'rivalOwnerTaunt', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => {
      const rival = w.orgs[w.rivalOrgId]; const o = userOrg(w);
      if (!rival || !o) return null;
      const m = userMatches(w, 1)[0];
      if (!m || userWon(w, m) || (m.a !== rival.id && m.b !== rival.id)) return null;
      return { data: {}, org: rival };
    },
    build: (w, c) => ({ who: C.rivalOwner.name, color: C.rivalOwner.color, text: `${C.rivalOwner.name} sends flowers. The card says "for next time".`, choices: [
      { label: 'Frame it', effects: [chip('teamMorale', 4)], action: 'none' },
      { label: 'Bin it', effects: [], action: 'none' },
    ] }),
  },
  {
    key: 'hotFormRaise', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => { const p = starters(w).find((x) => !x.isUser && avgForm(x) > 1.2 && x.contract); return p ? { data: { player: p.id }, p } : null; },
    build: (w, c) => {
      const raise = Math.max(20, Math.round((c.p!.contract!.wage * 0.25) / 10) * 10);
      return { who: C.agent.name, color: C.agent.color, text: `${c.p!.handle}'s agent says that form is worth $${raise} more a week.`, choices: [
        { label: 'Pay it', effects: [chip('wage', raise), chip('morale', 6)], action: 'none' },
        { label: 'Not now', effects: [chip('morale', -5)], action: 'none' },
      ] };
    },
  },
  {
    key: 'ageCreep', stages: ['captain'], cooldown: 30,
    trigger: (w) => (ageOf(me(w), w.week) >= 24.5 ? { data: { player: w.userPlayerId }, p: me(w) } : null),
    build: (w) => ({ who: 'Your hands', color: '#A3ACB8', text: `Your reaction test came back slower than last season.`, choices: [
      { label: 'Train harder', effects: [chip('fatigue', 10), chip('form', 1)], action: 'none' },
      { label: 'Start calling more', effects: [chip('morale', 2)], action: 'none' },
    ] }),
  },
  {
    key: 'rankCheck', stages: ['captain'], cooldown: 14,
    trigger: (w) => { const p = me(w); return p.peakRr < 2300 && userOrg(w) && ['elite', 'advanced'].includes(userOrg(w)!.tier) ? { data: {} } : null; },
    build: (w) => ({ who: C.admin.name, color: C.admin.color, text: `Contender wants Immortal 3 or a top Elite finish, and you are ${rankName(me(w).rr)}.`, choices: [
      { label: 'Grind ranked', effects: [chip('fatigue', 5)], action: 'none' },
      { label: 'Noted', effects: [], action: 'none' },
    ] }),
  },
];

void overall; void pick;
export const DRAMA_EVENTS: DramaDef[] = [...CORE_EVENTS, ...EXTRA_EVENTS];
