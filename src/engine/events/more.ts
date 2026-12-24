// More drama events. Every trigger reads real world state and returns null when it does not apply.
// One sentence per card, two or three short buttons, chips are exactly what happens (see drama.ts).
// Chips go to data.player when set, to the starting five when data.scope === 'team' or the chip kind starts with 'team'.
import { windowOpen, rosterLock } from '../business';
import type { DramaDef } from './helpers';
import { chip, me, starters, bench, roster, userOrg, userMatches, userWon, lostStreak, winStreak, avgForm, opp } from './helpers';
import { CHARACTERS, type Character } from './characters';
import { overall, ageOf, rankName, rankTier, IMMORTAL3_RR } from '../player';
import { STAT_LABEL, type StatKey, type Player } from '../types';
import { REGION_BY_ID } from '../names';
import { AGENT_BY_ID } from '../agents';
import { TIER_NAME, type TierKey } from '../pacing';
import type { World, CardChoice, Scout } from '../world';
import type { MatchRec } from '../comps';
import type { PlayerLine } from '../match';

type Chip = ReturnType<typeof chip>;
const C = CHARACTERS;
const by = (c: Character) => ({ who: c.name, color: c.color });
const opt = (label: string, effects: Chip[] = [], action = 'none', arg?: string): CardChoice => (arg === undefined ? { label, effects, action } : { label, effects, action, arg });
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const has = (p: Player, t: string) => p.traits.includes(t);
const mates = (w: World) => starters(w).filter((p) => !p.isUser);
const withTrait = (w: World, t: string) => mates(w).find((p) => has(p, t));
const tierLabel = (t: string) => TIER_NAME[t as TierKey] ?? 'the amateur pool';
const statChip = (k: StatKey, v: number) => chip('stat', v, STAT_LABEL[k].toLowerCase());
const SPONSOR_COLOR = '#F2C14E';
const TEAM_CHAT = { who: 'Team chat', color: '#A3ACB8' };

type Detail = World['details'][string];
interface Last { m: MatchRec; opp: string; won: boolean; d: Detail | null; us: 0 | 1; score: string }
function last(w: World): Last | null {
  const m = userMatches(w, 1)[0];
  if (!m) return null;
  const us: 0 | 1 = m.a === w.userOrgId ? 0 : 1;
  const sc = m.score ?? [0, 0];
  return { m, opp: opp(w, m)?.name ?? 'them', won: userWon(w, m), d: m.detail ? w.details[m.detail] ?? null : null, us, score: `${sc[us]}-${sc[1 - us]}` };
}
const lineOf = (l: Last | null, id: string): PlayerLine | undefined => l?.d?.lines.find((x) => x.id === id);
function nextMatch(w: World): MatchRec | null {
  if (!w.userOrgId) return null;
  let best: MatchRec | null = null;
  for (const m of Object.values(w.matches)) if (!m.played && (m.a === w.userOrgId || m.b === w.userOrgId) && (!best || m.at < best.at)) best = m;
  return best;
}
const compOf = (w: World, m: MatchRec | null) => (m ? w.comps[m.compId] ?? null : null);
const lastGame = (w: World) => w.solo.history[w.solo.history.length - 1];
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const fee100 = (x: number, min: number) => Math.max(min, Math.round(x / 100) * 100);
function regionName(id: string): string { return REGION_BY_ID[id]?.name ?? cap(id); }

// ------------------------------------------------------------------ scout voices
const SCOUT_DISS: Record<Scout['personality'], string> = {
  blunt: 'aims like a screensaver',
  romantic: 'has the hands and none of the poetry',
  numbers: 'is a 0.9 rating with good lighting',
  gossip: 'was dropped by two teams for reasons nobody will say',
};
function scoutPitchLine(s: Scout, h: string): string {
  switch (s.personality) {
    case 'blunt': return `${s.name} wants ${h} signed today and has no further comment.`;
    case 'romantic': return `${s.name} watched ${h}'s demos all night and wants to just talk about them.`;
    case 'numbers': return `${s.name} has a spreadsheet proving ${h} is underrated by four percent.`;
    default: return `${s.name} hears ${h} is unhappy where they are and has a cousin who can confirm it.`;
  }
}
function scoutIdleLine(s: Scout): string {
  const r = regionName(s.region);
  switch (s.personality) {
    case 'blunt': return `${s.name} has filed nothing in weeks and says ${r} is thin.`;
    case 'romantic': return `${s.name} says ${r} is still keeping its secrets, which means nothing was found.`;
    case 'numbers': return `${s.name} says ${r} produces one real player a season and somebody else got this one.`;
    default: return `${s.name} found no players in ${r} but knows exactly who is dating whom.`;
  }
}

// =================================================================== solo stage
const SOLO: DramaDef[] = [
  {
    key: 'soloTiltQueue', stages: ['solo'], cooldown: 4,
    trigger: (w) => {
      const h = w.solo.history.slice(-3);
      if (h.length < 3 || h.some((x) => x.win)) return null;
      return { data: { player: w.userPlayerId, map: cap(h[2].map) } };
    },
    build: (w, c) => ({ who: 'The queue button', color: '#A3ACB8', text: `Three losses in a row, the last one on ${c.data.map}, and the queue button is right there.`, choices: [
      opt('Log off', [chip('morale', 4), chip('fatigue', -5)]),
      opt('Queue again', [chip('rr', 8), chip('fatigue', 8), chip('morale', -4)]),
    ] }),
  },
  {
    key: 'soloCarriedWin', stages: ['solo'], cooldown: 5,
    trigger: (w) => {
      const g = lastGame(w);
      if (!g || !g.win || g.rating >= 0.75) return null;
      return { data: { player: w.userPlayerId, stat: 'sense', map: cap(g.map), k: g.k, d: g.d } };
    },
    build: (w, c) => ({ who: 'Lobby chat', color: '#A3ACB8', text: `You won on ${c.data.map} going ${c.data.k}/${c.data.d}, and the lobby has thanked your teammates by name.`, choices: [
      opt('Watch the demo', [statChip('sense', 1), chip('focus', -8)]),
      opt("Type 'gg'", [chip('morale', -1)]),
    ] }),
  },
  {
    key: 'soloHeroLoss', stages: ['solo'], cooldown: 5,
    trigger: (w) => {
      const g = lastGame(w);
      if (!g || g.win || g.rating < 1.3) return null;
      return { data: { player: w.userPlayerId, stat: 'aim', map: cap(g.map), k: g.k } };
    },
    build: (w, c) => ({ who: 'Scoreboard', color: '#A3ACB8', text: `${c.data.k} kills on ${c.data.map} and still a loss, which is the main problem with team games.`, choices: [
      opt('Aim trainer', [statChip('aim', 1), chip('focus', -8)]),
      opt('Queue again', [chip('fatigue', 4), chip('morale', -2)]),
    ] }),
  },
  {
    key: 'soloStreamerLobby', stages: ['solo'], cooldown: 8,
    trigger: (w) => {
      const u = me(w);
      if (w.solo.rankedGames < 4) return null;
      const p = Object.values(w.players).find((x) => !x.isUser && !x.retired && has(x, 'streamer') && Math.abs(x.rr - u.rr) < 220 && !w.solo.contacts.includes(x.id));
      return p ? { data: { player: w.userPlayerId, other: p.id }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF9EC2', text: `${c.p!.handle} is streaming your lobby and their chat has decided you are a bot.`, choices: [
      opt('Play to camera', [chip('fame', 2), chip('fatigue', 3)]),
      opt('Add them after', [chip('focus', -8)], 'addContact', c.p!.id),
      opt('Ignore chat', []),
    ] }),
  },
  {
    key: 'soloToxicContact', stages: ['solo'], cooldown: 8,
    trigger: (w) => {
      const id = w.solo.contacts.find((x) => { const p = w.players[x]; return p && (has(p, 'hot_head') || has(p, 'trash_talker')); });
      return id ? { data: { player: w.userPlayerId, other: id }, p: w.players[id] } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF7A66', text: `${c.p!.handle} from your contacts list types more than they shoot.`, choices: [
      opt('Queue anyway', [chip('form', 1), chip('morale', -3)]),
      opt('Mute them', [chip('morale', 2)]),
    ] }),
  },
  {
    key: 'soloDrillGrind', stages: ['solo'], cooldown: 4,
    trigger: (w) => {
      const k = w.solo.trainingStat;
      if (!k || w.solo.trainingUntil <= w.now) return null;
      return { data: { player: w.userPlayerId, stat: k } };
    },
    build: (w, c) => {
      const k = String(c.data.stat) as StatKey;
      return { who: 'Practice range', color: '#A3ACB8', text: `Hour three of ${STAT_LABEL[k].toLowerCase()} drills and the bots have started to look smug.`, choices: [
        opt('Push through', [statChip(k, 1), chip('fatigue', 6)]),
        opt('Call it', [chip('morale', 2)]),
      ] };
    },
  },
  {
    key: 'soloPlacementsLaugh', stages: ['solo'], cooldown: 20,
    trigger: (w) => (w.solo.placementsLeft === 0 && w.solo.rankedGames >= 3 && w.solo.rankedGames <= 6 ? { data: { player: w.userPlayerId } } : null),
    build: (w) => ({ who: 'Old school friends', color: '#A3ACB8', text: `Placements put you in ${rankName(me(w).rr)}, which your old school friends find very funny.`, choices: [
      opt('Laugh along', [chip('morale', 2)]),
      opt('Grind tonight', [chip('rr', 15), chip('fatigue', 10), chip('focus', -16)]),
    ] }),
  },
  {
    key: 'soloRankWall', stages: ['solo'], cooldown: 8,
    trigger: (w) => {
      const h = w.solo.history.slice(-8);
      if (h.length < 8) return null;
      const net = h.reduce((s, x) => s + x.rrDelta, 0);
      return Math.abs(net) <= 40 ? { data: { player: w.userPlayerId, stat: 'sense', net } } : null;
    },
    build: (w, c) => {
      const n = Number(c.data.net);
      return { who: 'Match history', color: '#A3ACB8', text: `Eight games for a net ${n >= 0 ? '+' : '\u2212'}${Math.abs(n)} RR, so ${rankName(me(w).rr)} is home now, apparently.`, choices: [
        opt('Review demos', [statChip('sense', 1), chip('focus', -8)]),
        opt('Try a new agent', [chip('form', -1), chip('morale', 3)]),
      ] };
    },
  },
  {
    key: 'soloTryoutNerves', stages: ['solo'], cooldown: 6,
    trigger: (w) => {
      const o = w.orgs[w.solo.tryoutOffers[0] ?? ''];
      return o ? { data: { player: w.userPlayerId }, org: o } : null;
    },
    build: (w, c) => ({ who: c.org!.name, color: c.org!.color, text: `${c.org!.name} want you at a tryout and your hands have gone cold already.`, choices: [
      opt('Warm up properly', [chip('focus', -8), chip('form', 1)]),
      opt('Wing it', [chip('morale', 2), chip('form', -1)]),
    ] }),
  },
  {
    key: 'soloLateNight', stages: ['solo'], cooldown: 5,
    trigger: (w) => (me(w).fatigue > 55 && w.solo.rankedGames >= 5 ? { data: { player: w.userPlayerId } } : null),
    build: () => ({ who: 'The clock', color: '#A3ACB8', text: 'It is 3am, you have queued again, and your crosshair has noticed before you have.', choices: [
      opt('Sleep', [chip('fatigue', -15), chip('focus', -16)]),
      opt('One more', [chip('fatigue', 5), chip('form', -1)]),
    ] }),
  },
  {
    key: 'soloFiveStack', stages: ['solo'], cooldown: 6,
    trigger: (w, rng) => {
      if (w.solo.contacts.length < 2) return null;
      const u = me(w);
      const ids = w.solo.contacts.filter((id) => w.players[id] && !u.friends.includes(id) && !w.players[id].retired);
      const id = ids[Math.floor(rng.next() * ids.length)];
      return id ? { data: { player: w.userPlayerId, other: id }, p: w.players[id] } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#C8F250', text: `${c.p!.handle} is putting a five-stack together for Friday and has saved you a slot.`, choices: [
      opt('Join', [chip('focus', -8), chip('morale', 3)], 'friend', `${w.userPlayerId}:${c.p!.id}`),
      opt('Busy', []),
    ] }),
  },
  {
    key: 'soloClip', stages: ['solo'], cooldown: 6,
    trigger: (w) => { const g = lastGame(w); return g && g.k >= 24 ? { data: { player: w.userPlayerId, map: cap(g.map), k: g.k } } : null; },
    build: (w, c) => ({ who: 'Lobby chat', color: '#C8F250', text: `${c.data.k} kills on ${c.data.map} and somebody in the lobby has already clipped your best round.`, choices: [
      opt('Post it', [chip('fame', 2)]),
      opt('Keep it quiet', [chip('morale', 2)]),
    ] }),
  },
  {
    key: 'soloMumRank', stages: ['solo'], cooldown: 14,
    trigger: (w) => (w.solo.rankedGames >= 12 && me(w).rr < 1500 ? { data: { player: w.userPlayerId } } : null),
    build: (w) => ({ ...by(C.mum), text: `Mum asks if ${rankName(me(w).rr)} is good, because the neighbour's boy is Diamond.`, choices: [
      opt('Explain RR', [chip('focus', -8), chip('morale', -1)]),
      opt("Say 'yes'", [chip('morale', 2)]),
    ] }),
  },
  {
    key: 'soloImmortalDoor', stages: ['solo'], cooldown: 6,
    trigger: (w) => { const rr = me(w).rr; return rr >= IMMORTAL3_RR - 100 && rr < IMMORTAL3_RR ? { data: { player: w.userPlayerId, gap: IMMORTAL3_RR - rr } } : null; },
    build: (w, c) => ({ who: 'Ranked', color: '#C8F250', text: `You are ${c.data.gap} RR from Immortal 3 and every lobby seems to know it.`, choices: [
      opt('Queue now', [chip('fatigue', 5), chip('form', 1)]),
      opt('Sleep on it', [chip('fatigue', -8), chip('focus', -8)]),
    ] }),
  },
  {
    key: 'soloDerank', stages: ['solo'], cooldown: 5,
    trigger: (w) => {
      const g = lastGame(w); const rr = me(w).rr;
      if (!g || g.rrDelta >= 0 || rankTier(rr) >= rankTier(rr - g.rrDelta)) return null;
      return { data: { player: w.userPlayerId, map: cap(g.map) } };
    },
    build: (w, c) => ({ who: 'Ranked', color: '#FF7A66', text: `One loss on ${c.data.map} and you are back in ${rankName(me(w).rr)}.`, choices: [
      opt('Shrug', [chip('morale', -2)]),
      opt('Win it back', [chip('rr', 10), chip('fatigue', 8)]),
    ] }),
  },
  {
    key: 'soloWrist', stages: ['solo'], cooldown: 12,
    trigger: (w) => { const u = me(w); return u.fatigue > 70 || (has(u, 'glass') && w.solo.rankedGames > 10) ? { data: { player: w.userPlayerId } } : null; },
    build: () => ({ ...by(C.physio), text: `${C.physio.name} says you have a teenage wrist on a forty-year-old schedule.`, choices: [
      opt('Rest it', [chip('fatigue', -20), chip('focus', -24)]),
      opt('Tape it', [chip('form', -1)]),
    ] }),
  },
  {
    key: 'soloPugNoShow', stages: ['solo'], cooldown: 10,
    trigger: (w) => {
      const id = w.solo.contacts.find((x) => { const p = w.players[x]; return p && has(p, 'party'); });
      return id ? { data: { player: w.userPlayerId, other: id }, p: w.players[id] } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FFB86B', text: `${c.p!.handle} missed the pick-up game for a family thing that is all over their story.`, choices: [
      opt('Find a sub', [chip('focus', -8), chip('form', 1)]),
      opt('Let it go', [chip('morale', -1)]),
    ] }),
  },
];

// =================================================================== trait running gags
const GAGS: DramaDef[] = [
  {
    key: 'streamerScrims', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const p = withTrait(w, 'streamer');
      const n = nextMatch(w);
      const o = n ? opp(w, n) : null;
      return p && o ? { data: { player: p.id }, p, org: o } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF9EC2', text: `${c.p!.handle} streamed scrims again and ${c.org!.name} were in the chat taking notes.`, choices: [
      opt('Fine them', [chip('money', 100), chip('morale', -6)]),
      opt('Stream delay', [chip('fans', -30), chip('morale', -1)]),
      opt('Let it go', [chip('fans', 80), chip('chem', -1)]),
    ] }),
  },
  {
    key: 'streamerFollowers', stages: ['captain', 'owner'], cooldown: 16,
    trigger: (w) => {
      const o = userOrg(w); const p = withTrait(w, 'streamer');
      return o && p && o.fans < 2500 ? { data: { player: p.id }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF9EC2', text: `${c.p!.handle} has more followers than the org and has started mentioning it in meetings.`, choices: [
      opt('Collab stream', [chip('fans', 150), chip('fatigue', 6)]),
      opt('Org account only', [chip('morale', -4), chip('rep', 1)]),
    ] }),
  },
  {
    key: 'partyLoss', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => {
      const p = withTrait(w, 'party'); const l = last(w);
      return p && l && !l.won ? { data: { player: p.id, opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FFB86B', text: `${c.p!.handle} was out until four and the team lost to ${c.data.opp} at noon.`, choices: [
      opt('Curfew', [chip('morale', -6), chip('fatigue', -8)]),
      opt('Say nothing', [chip('chem', -1)]),
      opt('Go with them next time', [chip('teamMorale', 4), chip('fatigue', 8)]),
    ] }),
  },
  {
    key: 'partyWin', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const p = withTrait(w, 'party'); const l = last(w);
      return p && l && l.won && winStreak(w) >= 2 ? { data: { player: p.id, opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FFB86B', text: `${c.p!.handle} wants to celebrate the ${c.data.opp} win somewhere with a cover charge and no clocks.`, choices: [
      opt('Team night out', [chip('teamMorale', 6), chip('money', -300)]),
      opt('Pizza at base', [chip('teamMorale', 2), chip('money', -60)]),
      opt('Scrims at ten', [chip('chem', 1), chip('morale', -3)]),
    ] }),
  },
  {
    key: 'egoTopFrag', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const l = last(w); if (!l?.d) return null;
      const st = starters(w);
      let best: Player | null = null; let br = -1;
      for (const p of st) { const ln = lineOf(l, p.id); if (ln && ln.rating > br) { br = ln.rating; best = p; } }
      return best && !best.isUser && has(best, 'ego') ? { data: { player: best.id, opp: l.opp }, p: best } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF7A66', text: `${c.p!.handle} topped the board against ${c.data.opp} and has mentioned it four times since.`, choices: [
      opt('Praise them', [chip('morale', 5), chip('chem', -1)]),
      opt('Praise the team', [chip('morale', -3), chip('teamMorale', 2)]),
    ] }),
  },
  {
    key: 'egoOverrule', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const o = userOrg(w); const p = withTrait(w, 'ego');
      const igl = o?.igl ? w.players[o.igl] : null;
      return p && igl && igl.id !== p.id ? { data: { player: p.id, igl: igl.id }, p, q: igl } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF7A66', text: `${c.p!.handle} keeps overruling ${c.q!.handle}'s calls mid-round and is right just often enough.`, choices: [
      opt(`Back ${c.q!.handle}`, [chip('morale', -6), chip('chem', 2)]),
      opt('Let them call', [chip('morale', 5), chip('chem', -2)]),
    ] }),
  },
  {
    key: 'trashTalkAdmin', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const p = withTrait(w, 'trash_talker'); const l = last(w);
      return p && l ? { data: { player: p.id, opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ ...by(C.admin), text: `${C.admin.name} has a screenshot of what ${c.p!.handle} typed in all-chat against ${c.data.opp}.`, choices: [
      opt('Apologise', [chip('rep', 1), chip('morale', -3)]),
      opt(`Back ${c.p!.handle}`, [chip('morale', 4), chip('rep', -2)]),
    ] }),
  },
  {
    key: 'hotHeadKeyboard', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const p = withTrait(w, 'hot_head'); const l = last(w);
      return p && l && !l.won ? { data: { player: p.id, opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#FF7A66', text: `${c.p!.handle} broke a keyboard after the ${c.data.opp} loss, and it was the good one.`, choices: [
      opt('Replace it', [chip('money', -150), chip('morale', 2)]),
      opt('Buy a cheap one', [chip('money', -40), chip('morale', -3)]),
    ] }),
  },
  {
    key: 'quietGenius', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const p = withTrait(w, 'quiet_genius'); const l = last(w);
      return p && l ? { data: { player: p.id, stat: 'comms', opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#7FB3FF', text: `${c.p!.handle} saw the rotate coming against ${c.data.opp} and told nobody until the replay.`, choices: [
      opt('Comms drills', [statChip('comms', 1), chip('fatigue', 5)]),
      opt('Leave them be', [chip('morale', 3)]),
    ] }),
  },
  {
    key: 'infoHoarder', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const p = withTrait(w, 'info_hoarder'); const l = last(w);
      return p && l && !l.won ? { data: { player: p.id, stat: 'comms', opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ who: 'Review', color: '#A3ACB8', text: `In the ${c.data.opp} review, ${c.p!.handle} admits to knowing where everyone was the whole time.`, choices: [
      opt('Comms drills', [statChip('comms', 1), chip('morale', -2)]),
      opt('Shrug', [chip('chem', -1)]),
    ] }),
  },
  {
    key: 'chokerReplay', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const p = withTrait(w, 'choker'); const l = last(w);
      if (!p || !l?.d) return null;
      const mp = l.d.maps.find((x) => x.winner !== l.us && x.score[l.us] >= 11);
      return mp ? { data: { player: p.id, map: cap(mp.map), s: `${mp.score[l.us]}-${mp.score[1 - l.us]}` }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} is replaying the last round of the ${c.data.s} loss on ${c.data.map} in the group chat.`, choices: [
      opt('Psych session', [chip('money', -120), chip('morale', 8)]),
      opt('Sit with them', [chip('morale', 4), chip('fatigue', 3)]),
      opt('Move on', [chip('morale', -3)]),
    ] }),
  },
  {
    key: 'clutchFeature', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const l = last(w); if (!l?.d) return null;
      const p = starters(w).find((x) => (lineOf(l, x.id)?.clutches ?? 0) >= 2);
      return p ? { data: { player: p.id, opp: l.opp, n: lineOf(l, p.id)!.clutches }, p } : null;
    },
    build: (w, c) => ({ ...by(C.reporter), text: `${C.reporter.name} wants three hundred words on ${c.p!.handle}'s ${c.data.n} clutches against ${c.data.opp}.`, choices: [
      opt('Give access', [chip('fans', 100), chip('fame', 2)]),
      opt('Decline', [chip('rep', 1)]),
    ] }),
  },
  {
    key: 'homesickCalls', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => { const p = withTrait(w, 'homesick'); return p && p.lang !== me(w).lang ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#E8C6A0', text: `${c.p!.handle} has called home three times today and keeps asking what week it is.`, choices: [
      opt('Fly family in', [chip('money', -400), chip('morale', 10)]),
      opt('Day off', [chip('morale', 4), chip('fatigue', -6)]),
      opt('Keep going', [chip('morale', -4)]),
    ] }),
  },
  {
    key: 'grinderLate', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => { const p = mates(w).find((x) => has(x, 'grinder') && x.fatigue > 50); return p ? { data: { player: p.id, stat: 'aim' }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} is still in the range at 2am and will not say what they are fixing.`, choices: [
      opt('Send to bed', [chip('fatigue', -10), chip('morale', -1)]),
      opt('Leave them', [statChip('aim', 1), chip('fatigue', 8)]),
    ] }),
  },
  {
    key: 'mentorYoung', stages: ['captain', 'owner'], cooldown: 16,
    trigger: (w) => {
      const r = roster(w);
      const m = r.find((x) => !x.isUser && has(x, 'mentor'));
      const y = r.find((x) => x !== m && !x.isUser && ageOf(x, w.week) < 19 && !(m && m.friends.includes(x.id)));
      return m && y ? { data: { player: m.id, other: y.id }, p: m, q: y } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#5FD3C6', text: `${c.p!.handle} has started staying late to fix ${c.q!.handle}'s crosshair placement.`, choices: [
      opt('Encourage it', [chip('chem', 1), chip('fatigue', 4)], 'friend', `${c.p!.id}:${c.q!.id}`),
      opt('Rest them both', []),
    ] }),
  },
  {
    key: 'shyNewbie', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => { const p = mates(w).find((x) => has(x, 'shy') && w.week - x.joinedWeek <= 8); return p ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ who: TEAM_CHAT.who, color: TEAM_CHAT.color, text: `${c.p!.handle} has said eleven words in comms since joining, four of them 'sorry'.`, choices: [
      opt('Team dinner', [chip('money', -150), chip('teamMorale', 3), chip('chem', 1)]),
      opt('Give it time', []),
    ] }),
  },
  {
    key: 'lurkerLoss', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const p = withTrait(w, 'lurker'); const l = last(w);
      return p && l && !l.won ? { data: { player: p.id, opp: l.opp }, p } : null;
    },
    build: (w, c) => ({ who: 'Review', color: '#A3ACB8', text: `Against ${c.data.opp}, ${c.p!.handle} lurked so far from the fight that the replay lost track of them.`, choices: [
      opt('Rein them in', [chip('morale', -3), chip('chem', 1)]),
      opt('Trust the lurk', [chip('morale', 3)]),
    ] }),
  },
  {
    key: 'utilWaste', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const l = last(w); if (!l?.d) return null;
      for (const p of mates(w)) {
        const ln = lineOf(l, p.id);
        if (ln && ln.utilThrown >= 15 && ln.utilUseful / ln.utilThrown < 0.35) return { data: { player: p.id, stat: 'util', opp: l.opp, t: ln.utilThrown, u: ln.utilUseful }, p };
      }
      return null;
    },
    build: (w, c) => ({ who: 'Review', color: '#A3ACB8', text: `${c.p!.handle} threw ${c.data.t} pieces of utility against ${c.data.opp} and ${c.data.u} of them did anything.`, choices: [
      opt('Lineup homework', [statChip('util', 1), chip('fatigue', 4)]),
      opt('Not the problem', [chip('morale', 2)]),
    ] }),
  },
  {
    key: 'rifleOnlyEco', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => { const p = withTrait(w, 'rifle_only'); const l = last(w); return p && l && !l.won ? { data: { player: p.id, stat: 'aim', opp: l.opp }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} spent the ${c.data.opp} eco rounds asking for a drop instead of using the pistol.`, choices: [
      opt('Pistol drills', [statChip('aim', 1), chip('morale', -2)]),
      opt('Drop them a rifle', [chip('morale', 3), chip('money', -50)]),
    ] }),
  },
  {
    key: 'ecoDemonShirt', stages: ['captain', 'owner'], cooldown: 20,
    trigger: (w) => { const p = withTrait(w, 'eco_demon'); return p && userMatches(w, 1).length ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#C8F250', text: `${c.p!.handle} wins more rounds with a pistol than most people do with a rifle and wants that on a shirt.`, choices: [
      opt('Print the shirt', [chip('money', -200), chip('fans', 60), chip('morale', 3)]),
      opt('No', [chip('morale', -2)]),
    ] }),
  },
  {
    key: 'nervousLan', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const p = withTrait(w, 'nervous'); const c = compOf(w, nextMatch(w));
      return p && c && (c.lan || c.stage >= 0.3) ? { data: { player: p.id, comp: c.name }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} has visited the venue bathroom four times and the ${c.data.comp} match is tomorrow.`, choices: [
      opt('Psych session', [chip('money', -120), chip('morale', 5)]),
      opt('Breathing app', [chip('morale', 1)]),
    ] }),
  },
  {
    key: 'travelSick', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const p = mates(w).find((x) => has(x, 'travel_weary') || has(x, 'homesick')); const c = compOf(w, nextMatch(w));
      return p && c?.lan ? { data: { player: p.id, comp: c.name }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#E8C6A0', text: `${c.p!.handle} gets travel sick and the ${c.data.comp} venue is nine hours away by bus.`, choices: [
      opt('Fly them', [chip('money', -350), chip('fatigue', -6)]),
      opt('Bus it', [chip('fatigue', 8)]),
    ] }),
  },
  {
    key: 'mapSpecialist', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => { const p = mates(w).find((x) => x.bestMap && x.bestMap === w.ladderMap); return p ? { data: { player: p.id, map: cap(w.ladderMap) }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#7FB3FF', text: `${c.data.map} is this week's ladder map and ${c.p!.handle} has stopped pretending to be humble.`, choices: [
      opt('Build around them', [chip('morale', 4), chip('chem', -1)]),
      opt('Team first', [chip('morale', -2), chip('chem', 1)]),
    ] }),
  },
];

// =================================================================== the team, the room, the money
const TEAM: DramaDef[] = [
  {
    key: 'teamFatigue', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => { const st = starters(w); const f = avg(st.map((p) => p.fatigue)); return st.length >= 5 && f > 55 ? { data: { scope: 'team', n: Math.round(f) } } : null; },
    build: (w, c) => ({ ...TEAM_CHAT, text: `The starting five average ${c.data.n} fatigue and somebody fell asleep during the review.`, choices: [
      opt('Day off', [chip('fatigue', -12), chip('teamMorale', 2)]),
      opt('Push on', [chip('form', 1), chip('fatigue', 6), chip('teamMorale', -3)]),
    ] }),
  },
  {
    key: 'moraleLow', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => { const st = starters(w); return st.length >= 5 && avg(st.map((p) => p.morale)) < 40 ? { data: { scope: 'team' } } : null; },
    build: () => ({ ...TEAM_CHAT, text: 'Morale is low enough that the group chat is now only scoreboards and silence.', choices: [
      opt('Team dinner', [chip('money', -250), chip('teamMorale', 6)]),
      opt('Win more', []),
    ] }),
  },
  {
    key: 'formSlump', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => { const p = mates(w).find((x) => x.formHistory.length >= 3 && avgForm(x, 3) < 0.8); return p ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} has rated under 0.8 for three matches and now blames the mouse.`, choices: [
      opt('Buy the mouse', [chip('money', -90), chip('morale', 4)]),
      opt('Bench them', [chip('morale', -5)], 'bench', c.p!.id),
      opt('Back them', [chip('morale', 2)]),
    ] }),
  },
  {
    key: 'benchOutscores', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const o = userOrg(w); if (!o || o.roster.length < 6) return null;
      const b = w.players[o.roster[5]]; const st = mates(w);
      if (!b || b.isUser || !st.length) return null;
      const worst = st.reduce((a, x) => (overall(x.stats) < overall(a.stats) ? x : a));
      return overall(b.stats) > overall(worst.stats) + 3 ? { data: { player: b.id, other: worst.id }, p: b, q: worst } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#C8F250', text: `${c.p!.handle} outscored ${c.q!.handle} in scrims all week and has made a spreadsheet about it.`, choices: [
      opt(`Start ${c.p!.handle}`, [chip('morale', 6)], 'bench', c.q!.id),
      opt('Not yet', [chip('morale', -4)]),
    ] }),
  },
  {
    key: 'contractEnding', stages: ['captain', 'owner'], cooldown: 6,
    trigger: (w) => {
      const p = mates(w).find((x) => x.contract && x.contract.untilWeek - w.week >= 1 && x.contract.untilWeek - w.week <= 8);
      if (!p?.contract) return null;
      const mult = has(p, 'mercenary') ? 1.45 : has(p, 'loyal') ? 1.05 : 1.2;
      const wage = Math.max(30, Math.round((p.contract.wage * mult + 20) / 10) * 10);
      return { data: { player: p.id, n: p.contract.untilWeek - w.week, wage }, p };
    },
    build: (w, c) => {
      const old = c.p!.contract?.wage ?? 0; const wage = Number(c.data.wage);
      return { ...by(C.agent), text: `${c.p!.handle}'s deal ends in ${c.data.n} weeks and ${C.agent.name} has other numbers in her phone.`, choices: [
        opt(`Re-sign at $${wage}`, [chip('wage', wage - old), chip('morale', 4)], 'resign', `${c.p!.id}:${wage}`),
        opt('Let it run', [chip('morale', -4)]),
      ] };
    },
  },
  {
    key: 'ageCoaching', stages: ['captain', 'owner'], cooldown: 24,
    trigger: (w) => { const p = mates(w).find((x) => ageOf(x, w.week) >= 25.5); return p ? { data: { player: p.id, age: Math.floor(ageOf(p, w.week)) }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `${c.p!.handle} is ${c.data.age} and asked, very casually, what coaches get paid.`, choices: [
      opt('Talk it through', [chip('morale', 3)]),
      opt('Laugh it off', [chip('morale', -2)]),
    ] }),
  },
  {
    key: 'youngExams', stages: ['captain', 'owner'], cooldown: 20,
    trigger: (w) => { const p = roster(w).find((x) => !x.isUser && ageOf(x, w.week) < 18.5); return p ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ who: c.p!.handle, color: '#FFB86B', text: `${c.p!.handle} has exams next week and asks to skip two scrims for them.`, choices: [
      opt('Let them', [chip('morale', 5), chip('form', -1)]),
      opt('Scrims first', [chip('morale', -5), chip('form', 1)]),
    ] }),
  },
  {
    key: 'languages', stages: ['captain', 'owner'], cooldown: 16,
    trigger: (w) => {
      const st = starters(w); const l = last(w);
      const n = new Set(st.map((p) => p.lang)).size;
      return st.length >= 5 && n >= 3 && l ? { data: { scope: 'team', n, opp: l.opp } } : null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `Comms against ${c.data.opp} happened in ${c.data.n} languages, sometimes all at once.`, choices: [
      opt('One language', [chip('teamMorale', -2), chip('chem', 2)]),
      opt('Pay for classes', [chip('money', -300), chip('chem', 1)]),
      opt('Leave it', []),
    ] }),
  },
  {
    key: 'friendsSplit', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => {
      if (lostStreak(w) < 2) return null;
      const st = mates(w); const l = last(w);
      for (const a of st) { const b = st.find((x) => x !== a && a.friends.includes(x.id)); if (b && l) return { data: { player: a.id, other: b.id, opp: l.opp }, p: a, q: b }; }
      return null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `${c.p!.handle} and ${c.q!.handle} have stopped duoing since the ${c.data.opp} loss.`, choices: [
      opt('Make them talk', [chip('chem', 1), chip('teamMorale', -1)]),
      opt('Leave it', [chip('chem', -1)], 'unfriend', `${c.p!.id}:${c.q!.id}`),
    ] }),
  },
  {
    key: 'newFriends', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => {
      if (winStreak(w) < 2) return null;
      const st = mates(w);
      for (const a of st) { const b = st.find((x) => x !== a && !a.friends.includes(x.id)); if (b) return { data: { player: a.id, other: b.id }, p: a, q: b }; }
      return null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `${c.p!.handle} and ${c.q!.handle} have started queueing together after scrims.`, choices: [
      opt('Encourage it', [chip('chem', 1)], 'friend', `${c.p!.id}:${c.q!.id}`),
      opt('Say nothing', []),
    ] }),
  },
  {
    key: 'cupsFatigue', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const o = userOrg(w); const st = starters(w);
      if (!o || w.flags.skipCups === 1 || !['open', 'intermediate', 'advanced', 'elite'].includes(o.tier) || avg(st.map((p) => p.fatigue)) <= 45) return null;
      const p = mates(w)[0];
      return p ? { data: { scope: 'team', who: p.handle } } : null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `The Night Owl Cup starts at midnight and ${c.data.who} has already made the coffee.`, choices: [
      opt('Skip the cups', [chip('fatigue', -6)], 'skipCups'),
      opt('Play them', [chip('fatigue', 4)]),
    ] }),
  },
  {
    key: 'cupsBack', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => { const o = userOrg(w); return o && w.flags.skipCups === 1 && o.money < 1500 ? { data: {} } : null; },
    build: () => ({ ...by(C.bank), text: `${C.bank.name} notes that the cups you stopped playing used to pay for the snacks.`, choices: [
      opt('Rejoin the cups', [], 'joinCups'),
      opt('Stay out', []),
    ] }),
  },
  {
    key: 'bedroomRouter', stages: ['captain'], cooldown: 24,
    trigger: (w) => (userOrg(w) && w.facilities.gaming === 0 && userMatches(w, 3).length >= 3 ? { data: { scope: 'team' } } : null),
    build: () => ({ ...TEAM_CHAT, text: 'Scrims still run from your bedroom and the router lives under a duvet.', choices: [
      opt('Better router', [chip('money', -120), chip('teamMorale', 2)]),
      opt('It is fine', []),
    ] }),
  },
  {
    key: 'patchNerf', stages: ['captain', 'owner'], cooldown: 20,
    trigger: (w) => {
      const nerfed = new Set(w.patch.notes.filter((n) => n.delta < 0).map((n) => n.agent));
      if (!nerfed.size) return null;
      const p = mates(w).find((x) => x.agents[0] && nerfed.has(x.agents[0].agent));
      return p ? { data: { player: p.id, stat: 'sense', agent: AGENT_BY_ID[p.agents[0].agent]?.name ?? cap(p.agents[0].agent) }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#A3ACB8', text: `The patch nerfed ${c.data.agent} and ${c.p!.handle} has played nothing else all season.`, choices: [
      opt('Learn a new one', [chip('form', -2), statChip('sense', 1)]),
      opt('Stay on it', [chip('form', -1), chip('morale', 2)]),
    ] }),
  },
  {
    key: 'skinSuperstition', stages: ['captain', 'owner'], cooldown: 20,
    trigger: (w) => {
      const sk = w.skins.find((s) => s.equipped && s.rarity !== 'common'); const p = mates(w)[0];
      return sk && p ? { data: { player: p.id, skin: sk.name }, p } : null;
    },
    build: (w, c) => ({ who: c.p!.handle, color: '#E6A1FF', text: `${c.p!.handle} refuses to play without the ${c.data.skin}, which the numbers say does very little.`, choices: [
      opt('Let them', [chip('morale', 3)]),
      opt('Show the numbers', [chip('morale', -3)]),
    ] }),
  },
  {
    key: 'trophyFridge', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => { const t = w.trophies[w.trophies.length - 1]; return t && w.week - t.week <= 3 ? { data: { scope: 'team', name: t.name } } : null; },
    build: (w, c) => ({ ...TEAM_CHAT, text: `The ${c.data.name} trophy is on the fridge and somebody has already dented it.`, choices: [
      opt('Buy a cabinet', [chip('money', -300), chip('teamMorale', 2)]),
      opt('Leave it there', [chip('teamMorale', 1)]),
    ] }),
  },
  {
    key: 'captainBadGame', stages: ['captain'], cooldown: 8,
    trigger: (w) => {
      const l = last(w); const ln = lineOf(l, w.userPlayerId);
      return l && ln && ln.rating < 0.85 ? { data: { player: w.userPlayerId, opp: l.opp, k: ln.k, d: ln.d } } : null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `You went ${c.data.k}/${c.data.d} against ${c.data.opp} and the team chat is being very supportive, which is worse.`, choices: [
      opt('Extra aim work', [chip('fatigue', 8), chip('form', 1)]),
      opt('Hand over calls', [chip('morale', -3), chip('chem', 1)]),
    ] }),
  },
  {
    key: 'captainCarry', stages: ['captain'], cooldown: 10,
    trigger: (w, rng) => {
      const l = last(w); const ln = lineOf(l, w.userPlayerId); const m = mates(w);
      if (!l || !ln || !l.won || ln.rating < 1.3 || !m.length) return null;
      const q = m[Math.floor(rng.next() * m.length)];
      return { data: { player: w.userPlayerId, opp: l.opp, k: ln.k }, q };
    },
    build: (w, c) => ({ who: c.q!.handle, color: '#C8F250', text: `You dropped ${c.data.k} on ${c.data.opp} and ${c.q!.handle} has started calling you boss, not as a joke.`, choices: [
      opt('Enjoy it', [chip('morale', 4), chip('chem', -1)]),
      opt('Credit the team', [chip('teamMorale', 3)]),
    ] }),
  },
  {
    key: 'ownerReach', stages: ['owner'], cooldown: 20,
    trigger: (w) => {
      const coach = w.staff.find((s) => s.role === 'coach' && s.formerPlayer === w.userPlayerId); const l = last(w);
      return coach && l ? { data: { scope: 'team', opp: l.opp } } : null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `During a timeout against ${c.data.opp}, you reached for a mouse that was no longer there.`, choices: [
      opt('Laugh it off', [chip('teamMorale', 2)]),
      opt('Join a scrim', [chip('form', 1), chip('teamMorale', -1)]),
    ] }),
  },
];

// =================================================================== recurring characters
const PEOPLE: DramaDef[] = [
  {
    key: 'rivalPoach', stages: ['captain', 'owner'], cooldown: 16,
    trigger: (w) => {
      const rival = w.orgs[w.rivalOrgId]; if (!rival || rival.roster.length >= 8 || !windowOpen(w.week) || rosterLock(w)) return null;
      const p = mates(w).find((x) => x.contract && avgForm(x) > 1.1);
      if (!p?.contract) return null;
      return { data: { player: p.id, fee: fee100(p.contract.buyout * 0.8, 1000) }, p, org: rival };
    },
    build: (w, c) => ({ ...by(C.rivalOwner), text: `${C.rivalOwner.name} offers $${c.data.fee} for ${c.p!.handle}, which is polite and slightly insulting.`, choices: [
      opt('Sell', [chip('money', Number(c.data.fee))], 'sell', `${c.p!.id}:${c.org!.id}`),
      opt('Refuse', [chip('morale', has(c.p!, 'loyal') ? 6 : 3)], 'refusePoach'),
    ] }),
  },
  {
    key: 'rivalLunch', stages: ['captain', 'owner'], cooldown: 24,
    trigger: (w) => {
      const rival = w.orgs[w.rivalOrgId]; const o = userOrg(w);
      if (!rival || !o) return null;
      const order = ['amateur', 'open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit'];
      return order.indexOf(rival.tier) < order.indexOf(o.tier) ? { data: {}, org: rival } : null;
    },
    build: () => ({ ...by(C.rivalOwner), text: `${C.rivalOwner.name} asks you to lunch, something she has never once done while ahead.`, choices: [
      opt('Go', [chip('rep', 2), chip('money', -80)]),
      opt('Decline', [chip('teamMorale', 2)]),
    ] }),
  },
  {
    key: 'rivalIglQuote', stages: ['captain', 'owner'], cooldown: 18,
    trigger: (w) => {
      const rival = w.orgs[w.rivalOrgId]; const igl = rival?.igl ? w.players[rival.igl] : null;
      return rival && igl && userOrg(w) && userMatches(w, 1).length ? { data: { scope: 'team', igl: igl.handle }, org: rival } : null;
    },
    build: (w, c) => ({ who: String(c.data.igl), color: C.rivalOwner.color, text: `${c.data.igl}, who calls for ${c.org!.name}, says your team plays like a ranked lobby with a logo.`, choices: [
      opt('Print it out', [chip('teamMorale', 4)]),
      opt('Reply', [chip('fans', 80), chip('rep', -1)]),
    ] }),
  },
  {
    key: 'rivalLost', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const rival = w.orgs[w.rivalOrgId]; if (!rival || !userOrg(w)) return null;
      let lastM: MatchRec | null = null;
      for (const m of Object.values(w.matches)) if (m.played && (m.a === rival.id || m.b === rival.id) && (!lastM || m.at > lastM.at)) lastM = m;
      if (!lastM || lastM.winner === rival.id || !lastM.winner || w.week - lastM.week > 1) return null;
      const win = w.orgs[lastM.winner];
      return win ? { data: { scope: 'team', winner: win.name }, org: rival } : null;
    },
    build: (w, c) => ({ ...TEAM_CHAT, text: `${c.org!.name} lost to ${c.data.winner} and somebody posted the scoreboard in your team chat within a minute.`, choices: [
      opt('Enjoy it', [chip('teamMorale', 3)]),
      opt('Delete it', [chip('rep', 1)]),
    ] }),
  },
  {
    key: 'reporterCollapse', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => { const l = last(w); return l && !l.won && lostStreak(w) >= 2 ? { data: { scope: 'team', opp: l.opp } } : null; },
    build: (w, c) => ({ ...by(C.reporter), text: `${C.reporter.name} calls the ${c.data.opp} loss 'a team discovering its level'.`, choices: [
      opt('Respond', [chip('fans', 60), chip('teamMorale', -2)]),
      opt('Pin it up', [chip('teamMorale', 3)]),
    ] }),
  },
  {
    key: 'reporterRival', stages: ['captain', 'owner'], cooldown: 18,
    trigger: (w) => {
      const rival = w.orgs[w.rivalOrgId]; const o = userOrg(w);
      return rival && o && rival.tier === o.tier && winStreak(w) === 0 && userMatches(w, 1).length ? { data: {}, org: rival } : null;
    },
    build: (w, c) => ({ ...by(C.reporter), text: `${C.reporter.name} writes eight hundred words on ${c.org!.name} and one line on you, and the line has a typo.`, choices: [
      opt('Email him', [chip('rep', -1), chip('teamMorale', 1)]),
      opt('Ignore it', []),
    ] }),
  },
  {
    key: 'reporterHotForm', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => {
      const o = userOrg(w); const p = mates(w).find((x) => x.formHistory.length >= 3 && avgForm(x, 3) > 1.25);
      return o && p ? { data: { player: p.id, tier: tierLabel(o.tier) }, p } : null;
    },
    build: (w, c) => ({ ...by(C.reporter), text: `${C.reporter.name} calls ${c.p!.handle} the best player in ${c.data.tier} and then lists the rest of ${c.data.tier}.`, choices: [
      opt('Share it', [chip('fame', 2), chip('morale', 3), chip('chem', -1)]),
      opt('Keep it quiet', []),
    ] }),
  },
  {
    key: 'adminLateLobby', stages: ['captain', 'owner'], cooldown: 20,
    trigger: (w) => { const l = last(w); return l && w.week - l.m.week <= 1 ? { data: { opp: l.opp } } : null; },
    build: (w, c) => ({ ...by(C.admin), text: `${C.admin.name} fines the org $100 for a late lobby against ${c.data.opp}.`, choices: [
      opt('Pay', [chip('money', -100)]),
      opt('Argue', [chip('money', -100), chip('rep', -1)]),
    ] }),
  },
  {
    key: 'adminPcCheck', stages: ['captain', 'owner'], cooldown: 16,
    trigger: (w) => {
      const l = last(w); if (!l?.d) return null;
      const p = mates(w).find((x) => (lineOf(l, x.id)?.rating ?? 0) > 1.55);
      return p ? { data: { player: p.id, opp: l.opp, r: lineOf(l, p.id)!.rating.toFixed(2) }, p } : null;
    },
    build: (w, c) => ({ ...by(C.admin), text: `${C.admin.name} wants ${c.p!.handle}'s PC checked after a ${c.data.r} rating against ${c.data.opp}.`, choices: [
      opt('Hand it over', [chip('morale', -2), chip('rep', 1)]),
      opt('Object', [chip('morale', 3), chip('rep', -2)]),
    ] }),
  },
  {
    key: 'adminEligibility', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => {
      const o = userOrg(w); if (!o || !['advanced', 'elite', 'contender'].includes(o.tier)) return null;
      const p = mates(w).find((x) => x.peakRr < IMMORTAL3_RR && x.peakDiv < 3);
      return p ? { data: { player: p.id }, p } : null;
    },
    build: (w, c) => ({ ...by(C.admin), text: `${C.admin.name} notes ${c.p!.handle} has never peaked Immortal 3 or played Elite, which matters higher up.`, choices: [
      opt('Bench them', [chip('morale', -5)], 'bench', c.p!.id),
      opt('Noted', []),
    ] }),
  },
  {
    key: 'mumWatched', stages: ['captain'], cooldown: 16,
    trigger: (w) => { const l = last(w); return l ? { data: { player: w.userPlayerId, opp: l.opp } } : null; },
    build: (w, c) => ({ ...by(C.mum), text: `Mum watched the ${c.data.opp} match on the stream and has notes about your crosshair.`, choices: [
      opt('Thank her', [chip('morale', 3)]),
      opt('Take the notes', [chip('form', -1), chip('morale', 1)]),
    ] }),
  },
  {
    key: 'mumPension', stages: ['captain'], cooldown: 30,
    trigger: (w) => { const u = me(w); const o = userOrg(w); return o && u.contract && u.contract.wage < 100 ? { data: { player: u.id, org: o.name } } : null; },
    build: (w, c) => ({ ...by(C.mum), text: `Mum asks whether ${c.data.org} pays into a pension.`, choices: [
      opt('Pay yourself $50', [chip('wage', 50), chip('morale', 3)]),
      opt('Change the subject', [chip('morale', -1)]),
    ] }),
  },
  {
    key: 'agentBenchSale', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const o = userOrg(w); if (!o || !windowOpen(w.week) || rosterLock(w)) return null;
      const p = bench(w).find((x) => !x.isUser && x.benchWeeks >= 4 && x.contract);
      if (!p?.contract) return null;
      const buyer = Object.values(w.orgs).find((x) => !x.isUser && !x.isRival && x.tier === o.tier && x.roster.length < 7);
      return buyer ? { data: { player: p.id, fee: fee100(p.contract.buyout * 0.6, 500) }, p, org: buyer } : null;
    },
    build: (w, c) => ({ ...by(C.agent), text: `${C.agent.name} has a buyer at ${c.org!.name} for ${c.p!.handle}, who is getting splinters on your bench.`, choices: [
      opt('Sell', [chip('money', Number(c.data.fee))], 'sell', `${c.p!.id}:${c.org!.id}`),
      opt('Keep them', [chip('morale', -3)]),
    ] }),
  },
  {
    key: 'bankOverdraft', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => { const o = userOrg(w); return o && o.money < 500 && o.money > -2000 && userMatches(w, 1).length ? { data: { scope: 'team' } } : null; },
    build: () => ({ ...by(C.bank), text: `${C.bank.name} from the bank would like a word about the overdraft, in person.`, choices: [
      opt('Cut costs', [chip('teamMorale', -3), chip('money', 300)]),
      opt('Ask for time', [chip('rep', -1)]),
    ] }),
  },
  {
    key: 'landlordNoise', stages: ['captain', 'owner'], cooldown: 18,
    trigger: (w) => { const l = last(w); return l && userOrg(w) ? { data: { scope: 'team', opp: l.opp } } : null; },
    build: (w, c) => ({ ...by(C.landlord), text: `${C.landlord.name} says the neighbours heard every call of the ${c.data.opp} match through the wall.`, choices: [
      opt('Soundproofing', [chip('money', -600), chip('teamMorale', 1)]),
      opt('Talk quieter', [chip('chem', -1)]),
    ] }),
  },
  {
    key: 'landlordRent', stages: ['captain', 'owner'], cooldown: 26,
    trigger: (w) => { const o = userOrg(w); return o && o.money > 20000 ? { data: {} } : null; },
    build: () => ({ ...by(C.landlord), text: `${C.landlord.name} has read about your prize money and wants $1200 more for the quarter.`, choices: [
      opt('Pay it', [chip('money', -1200)]),
      opt('Haggle', [chip('money', -600), chip('rep', -1)]),
    ] }),
  },
  {
    key: 'bootcampOffer', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => { const o = userOrg(w); return o && o.money > 3000 && lostStreak(w) >= 2 && !((w.flags.bootcampUntil ?? 0) > w.week) ? { data: { scope: 'team' } } : null; },
    build: () => ({ ...by(C.landlord), text: `${C.landlord.name} has a bootcamp house free for two weeks, mostly without mould.`, choices: [
      opt('Book it', [chip('money', -1500), chip('teamMorale', 3)], 'bootcamp'),
      opt('Stay home', []),
    ] }),
  },
  {
    key: 'physioWrist', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => { const p = mates(w).find((x) => x.fatigue > 70 || (has(x, 'glass') && x.fatigue > 45)); return p ? { data: { player: p.id }, p } : null; },
    build: (w, c) => ({ ...by(C.physio), text: `${C.physio.name} says ${c.p!.handle} has a twenty-year-old wrist on a forty-year-old schedule.`, choices: [
      opt('Rest a week', [chip('fatigue', -20), chip('form', -1)]),
      opt('Tape it', [chip('fatigue', 4)]),
    ] }),
  },
  {
    key: 'casterName', stages: ['captain', 'owner'], cooldown: 18,
    trigger: (w, rng) => {
      const l = last(w); const m = mates(w);
      if (!l || !m.length) return null;
      const p = m[Math.floor(rng.next() * m.length)];
      return { data: { player: p.id, comp: w.comps[l.m.compId]?.name ?? 'ladder' }, p };
    },
    build: (w, c) => ({ ...by(C.caster), text: `${C.caster.name} said ${c.p!.handle}'s name wrong for the entire ${c.data.comp} broadcast.`, choices: [
      opt('Send a correction', [chip('fans', 20)]),
      opt('Let it stick', [chip('fame', 1), chip('morale', -2)]),
    ] }),
  },
  {
    key: 'fanBanner', stages: ['captain', 'owner'], cooldown: 20,
    trigger: (w) => { const o = userOrg(w); const l = last(w); return o && l && o.fans >= 500 ? { data: { tag: o.tag, opp: l.opp } } : null; },
    build: (w, c) => ({ who: 'A fan', color: '#FFB86B', text: `A fan brought a banner to the ${c.data.opp} match and spelled ${c.data.tag} wrong.`, choices: [
      opt('Repost it', [chip('fans', 40)]),
      opt('Send merch', [chip('money', -50), chip('fans', 20), chip('rep', 1)]),
    ] }),
  },
  {
    key: 'bootlegJerseys', stages: ['captain', 'owner'], cooldown: 30,
    trigger: (w) => { const o = userOrg(w); return o && o.fans >= 3000 ? { data: { tag: o.tag } } : null; },
    build: (w, c) => ({ who: 'Merch desk', color: '#FFB86B', text: `Someone is selling bootleg ${c.data.tag} jerseys outside the venue, and they are nicer than ours.`, choices: [
      opt('Hire them', [chip('money', -500), chip('fans', 150)]),
      opt('Send a letter', [chip('money', -200), chip('rep', -1)]),
    ] }),
  },
];

// =================================================================== scouts, sponsors, staff
const ORG: DramaDef[] = [
  {
    key: 'scoutIdle', stages: ['owner'], cooldown: 16,
    trigger: (w) => {
      const s = w.scouts.find((x) => x.busyUntil < w.now && !x.trip && !w.prospects.some((pr) => pr.scoutId === x.id && pr.status === 'open'));
      return s && userOrg(w) ? { data: { scout: s.id } } : null;
    },
    build: (w, c) => {
      const s = w.scouts.find((x) => x.id === c.data.scout);
      if (!s) return null;
      return { who: s.name, color: s.color, text: scoutIdleLine(s), choices: [
        opt('Bonus for results', [chip('money', -150)]),
        opt('Patience', []),
      ] };
    },
  },
  {
    key: 'scoutPitch', stages: ['captain', 'owner'], cooldown: 10,
    trigger: (w) => {
      const pr = w.prospects.find((x) => x.status === 'open' && x.looks < 2 && w.players[x.playerId] && w.scouts.some((s) => s.id === x.scoutId));
      return pr && userOrg(w) ? { data: { player: pr.playerId, scout: pr.scoutId }, p: w.players[pr.playerId] } : null;
    },
    build: (w, c) => {
      const s = w.scouts.find((x) => x.id === c.data.scout);
      if (!s) return null;
      return { who: s.name, color: s.color, text: scoutPitchLine(s, c.p!.handle), choices: [
        opt('Pay for a trial', [chip('money', -300)], 'reveal', c.p!.id),
        opt('Not now', []),
      ] };
    },
  },
  {
    key: 'scoutRivalry', stages: ['captain', 'owner'], cooldown: 14,
    trigger: (w) => {
      if (w.scouts.length < 2) return null;
      const pr = w.prospects.find((x) => x.status === 'open' && (x.rare || x.potHi >= 4) && w.players[x.playerId]);
      if (!pr) return null;
      const finder = w.scouts.find((s) => s.id === pr.scoutId);
      const critic = w.scouts.find((s) => s.id !== pr.scoutId && (!finder || s.personality !== finder.personality));
      return finder && critic && userOrg(w) ? { data: { player: pr.playerId, finder: finder.id, critic: critic.id }, p: w.players[pr.playerId] } : null;
    },
    build: (w, c) => {
      const a = w.scouts.find((x) => x.id === c.data.finder); const b = w.scouts.find((x) => x.id === c.data.critic);
      if (!a || !b) return null;
      return { who: b.name, color: b.color, text: `${b.name} says ${a.name}'s find ${c.p!.handle} ${SCOUT_DISS[b.personality]}.`, choices: [
        opt('Trial them', [chip('money', -300)], 'reveal', c.p!.id),
        opt(`Trust ${a.name.split(' ')[0]}`, []),
      ] };
    },
  },
  {
    key: 'rivalAtProspect', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const pr = w.prospects.find((x) => x.status === 'open' && x.watchers.includes(w.rivalOrgId) && w.players[x.playerId]);
      return pr && userOrg(w) ? { data: { player: pr.playerId }, p: w.players[pr.playerId] } : null;
    },
    build: (w, c) => ({ ...by(C.rivalOwner), text: `${C.rivalOwner.name} was seen at ${c.p!.handle}'s local LAN, sitting where your scout usually sits.`, choices: [
      opt('Fast trial', [chip('money', -400)], 'reveal', c.p!.id),
      opt('Let her have them', []),
    ] }),
  },
  {
    key: 'sponsorDeadline', stages: ['captain', 'owner'], cooldown: 8,
    trigger: (w) => {
      const sp = w.sponsors.find((s) => !s.met && !s.failed && s.target.byWeek - w.week >= 1 && s.target.byWeek - w.week <= 4);
      return sp && userOrg(w) ? { data: { scope: 'team', sponsor: sp.name, label: sp.target.label.toLowerCase(), n: sp.target.byWeek - w.week } } : null;
    },
    build: (w, c) => ({ who: String(c.data.sponsor), color: SPONSOR_COLOR, text: `${c.data.sponsor} reminds you the target is to ${c.data.label} and there are ${c.data.n} weeks left.`, choices: [
      opt('Promise', [chip('teamMorale', -2)]),
      opt('Ask for slack', [chip('rep', -1)]),
    ] }),
  },
  {
    key: 'sponsorProduct', stages: ['captain', 'owner'], cooldown: 16,
    trigger: (w) => {
      const sp = w.sponsors.find((s) => !s.failed && w.week <= s.endWeek);
      const p = withTrait(w, 'party') ?? mates(w).find((x) => x.fatigue > 40);
      return sp && p ? { data: { player: p.id, sponsor: sp.name }, p } : null;
    },
    build: (w, c) => ({ who: String(c.data.sponsor), color: SPONSOR_COLOR, text: `${c.data.sponsor} sent a pallet of free product and ${c.p!.handle} has already opened most of it.`, choices: [
      opt('Ration it', [chip('morale', -2)]),
      opt('Post about it', [chip('fans', 40), chip('rep', 1)]),
    ] }),
  },
  {
    key: 'coachDoubles', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const coach = w.staff.find((s) => s.role === 'coach'); const c = compOf(w, nextMatch(w));
      return coach && c ? { data: { scope: 'team', coach: coach.name, color: coach.color, comp: c.name } } : null;
    },
    build: (w, c) => ({ who: String(c.data.coach), color: String(c.data.color), text: `${c.data.coach} wants two scrim blocks a day until the ${c.data.comp} match.`, choices: [
      opt('Approve', [chip('form', 1), chip('fatigue', 10)]),
      opt('One a day', []),
    ] }),
  },
  {
    key: 'psychWeekOff', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const psych = w.staff.find((s) => s.role === 'psych'); const p = mates(w).find((x) => x.morale < 40);
      return psych && p ? { data: { player: p.id, psych: psych.name, color: psych.color }, p } : null;
    },
    build: (w, c) => ({ who: String(c.data.psych), color: String(c.data.color), text: `${c.data.psych} wants a week off for ${c.p!.handle}, who has stopped eating lunch with the team.`, choices: [
      opt('Week off', [chip('morale', 8), chip('form', -1)]),
      opt('Keep playing', [chip('morale', -3)]),
    ] }),
  },
  {
    key: 'analystDossier', stages: ['captain', 'owner'], cooldown: 12,
    trigger: (w) => {
      const an = w.staff.find((s) => s.role === 'analyst'); const n = nextMatch(w); const o = n ? opp(w, n) : null;
      return an && o ? { data: { scope: 'team', analyst: an.name, color: an.color }, org: o } : null;
    },
    build: (w, c) => ({ who: String(c.data.analyst), color: String(c.data.color), text: `${c.data.analyst} has a forty-page dossier on ${c.org!.name} and nobody has opened page two.`, choices: [
      opt('Mandatory reading', [chip('form', 1), chip('teamMorale', -2)]),
      opt('Summarise it', []),
    ] }),
  },
];

export const EXTRA_EVENTS: DramaDef[] = [...SOLO, ...GAGS, ...TEAM, ...PEOPLE, ...ORG];
