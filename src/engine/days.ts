// The game calendar (round 5): nothing depends on real time. The world's clock (World.now) moves only when the player
// sleeps; a day is one seventh of an engine week. Each morning the world plays its day: focus resets by how you slept,
// momentum cools, living costs and wages are paid, rivals on the ranked ladder play their games.
import { nightRecovery } from './player';
import { clamp, Rng, type Rng as RngT } from './rng';
import { PACING } from './pacing';
import type { World } from './world';
import type { MatchRec } from './comps';
import { FOCUS } from './plan';

export const DAY_MS = PACING.weekMs / 7;
/** A small daily cost while you are a solo player: rent, food, the internet. Your savings start the team's bank. */
export const SOLO_DAILY = { cost: 25, start: 3000 };

export function dayOf(w: World, t = w.now): number { return Math.floor((t - w.epoch + 1) / DAY_MS); }
export function morningOf(w: World, day: number): number { return w.epoch + day * DAY_MS; }
/** Day of the season (1-based) and the season's length in days. */
export function seasonDay(w: World): { day: number; of: number } {
  const of = PACING.weeksPerSeason * 7;
  return { day: (dayOf(w) % of) + 1, of };
}

/** Sleep quality: a normal day gives a full reset; going to bed far below the tired line costs part of tomorrow. */
export const SLEEP = { restfulAbove: 40, penaltyPer: 0.6 };
export function morningFocus(endOfDay: number): number {
  return endOfDay >= SLEEP.restfulAbove ? FOCUS.max : Math.round(FOCUS.max - (SLEEP.restfulAbove - endOfDay) * SLEEP.penaltyPer);
}

/** One morning: called by advance() for every day boundary it crosses (so sleeping, skipping and tests all agree). */
export function dayTick(w: World, rng: RngT, hooks: { belong: (p: import('./types').Player) => number; dailyCosts: (w: World) => void }) {
  const s = w.solo;
  // focus: how you slept
  const end = s.focus ?? FOCUS.max;
  s.focus = morningFocus(end);
  s.lastNight = end < SLEEP.restfulAbove ? 'short' : 'normal';
  s.breaks = 0; s.drills = 0; s.reactTests = 0; s.dayGames = 0; s.dayDrills = 0; s.warmedDay = false;
  if (s.lastWin) s.endedOnWin = true;
  // momentum cools overnight: a hot streak fades a little, so does a cold one
  const me = w.players[w.userPlayerId];
  if (me) me.form = +(me.form * 0.92).toFixed(2);
  if (w.userOrgId) for (const id of w.orgs[w.userOrgId]?.roster ?? []) { const p = w.players[id]; if (p && !p.isUser) p.form = +(p.form * 0.96).toFixed(2); }
  // fatigue sleeps off a little every night (the part above match fitness fastest)
  for (const p of Object.values(w.players)) if (!p.retired && p.fatigue > 0) nightRecovery(p);
  // living costs: savings in the solo stage, wages and upkeep for a team
  if (w.stage === 'solo') s.cash = (s.cash ?? SOLO_DAILY.start) - SOLO_DAILY.cost;
  else hooks.dailyCosts(w);
  // rivals move: players near you on the ranked ladder play their day
  if (me) {
    for (const p of Object.values(w.players)) {
      if (p.isUser || p.retired || Math.abs(p.rr - me.rr) > 450) continue;
      const pull = clamp((hooks.belong(p) - p.rr) / 60, -6, 6);
      p.rr = Math.max(0, Math.round(p.rr + rng.gauss(1.5, 14) + pull));
    }
  }
}

// ------------------------------------------------------------------------------- the agenda
export interface AgendaItem { kind: 'match' | 'ranked' | 'scout' | 'trial' | 'deadline' | 'event' | 'rest'; text: string; id?: string; urgent?: boolean }
/** What is on today, shortest first. */
export function agenda(w: World, involves: (m: MatchRec) => boolean, label: (m: MatchRec) => string): AgendaItem[] {
  const d = dayOf(w), from = morningOf(w, d), to = morningOf(w, d + 1);
  const out: AgendaItem[] = [];
  for (const m of Object.values(w.matches)) if (!m.played && m.a && m.b && involves(m) && m.at < to) out.push({ kind: 'match', id: m.id, text: label(m), urgent: true });
  if (w.stage === 'solo' || w.stage === 'captain') {
    const left = gamesLeft(w.solo.focus ?? FOCUS.max);
    out.push({ kind: 'ranked', text: left > 0 ? `Ranked: about ${left} game${left === 1 ? '' : 's'} at full strength` : 'Ranked: you are past the tired line' });
  }
  for (const sc of w.scouts) if (sc.trip && sc.trip.doneAt < to) out.push({ kind: 'scout', text: `${sc.name.split(' ')[0]} is back from the trip ${sc.trip.doneAt < from ? 'today' : 'tonight'}` });
  for (const c of Object.values(w.comps)) if (!c.done && c.startWeek === w.week && dayOf(w, from) % 7 === 0 && c.teams.includes(w.userOrgId ?? '')) out.push({ kind: 'event', text: `${c.name} starts this week` });
  return out.slice(0, 5);
}
/** Ranked games (or drill blocks) left before focus reaches the tired line. */
export function gamesLeft(focus: number, cost = FOCUS.ranked): number { return Math.max(0, Math.floor((focus - FOCUS.sharpAbove) / cost + 1e-9)); }

export type { Rng };
void Rng;

/** Day wording for a future moment: "today", "tomorrow", "in 3 days". */
export function whenDay(w: World, at: number): string {
  const n = dayOf(w, at) - dayOf(w);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
}
