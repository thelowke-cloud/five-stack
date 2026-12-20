// Your own player's match plan, focus instead of an energy timer, and growth that follows what you
// actually did. The plan steers your dot in the round sim (round.ts); your stats decide how well.
import { clamp } from './rng';
import type { Role, StatKey, Player } from './types';
import type { World } from './world';

export type Job = 'entry' | 'trade' | 'anchor' | 'lurker' | 'support';
export type Risk = 'safe' | 'normal' | 'aggressive';
export type Priority = 'kills' | 'round' | 'team';
export type MoneyHabit = 'follow' | 'force' | 'save';
export type ClutchMode = 'time' | 'fight';
export type Movement = 'run' | 'mixed' | 'quiet';
export interface MatchPlan { job: Job; risk: Risk; priority: Priority; money: MoneyHabit; siteAtk: 'A' | 'B' | null; siteDef: 'A' | 'B' | null; move?: Movement }
export const MOVE_NAME: Record<Movement, string> = { run: 'Run', mixed: 'Mixed', quiet: 'Quiet' };
export const MOVE_HOW: Record<Movement, string> = { run: 'Fast and loud', mixed: 'Walk near the sites', quiet: 'Walk everywhere: silent, slower' };

export const JOB_NAME: Record<Job, string> = { entry: 'Entry', trade: 'Trade partner', anchor: 'Anchor', lurker: 'Lurker', support: 'Support' };
export const JOB_HOW: Record<Job, string> = {
  entry: 'First through the door. Trains aim.',
  trade: 'Right behind the entry, there to trade. Trains comms.',
  anchor: 'Holds a site alone on defence, last in on attack. Trains consistency.',
  lurker: 'Works the other side of the map, waits for rotations. Trains game sense.',
  support: 'Utility first: smokes, flashes and info for the others. Trains utility.',
};
export const RISK_NAME: Record<Risk, string> = { safe: 'Safe', normal: 'Normal', aggressive: 'Aggressive' };
export const PRIORITY_NAME: Record<Priority, string> = { kills: 'Kills', round: 'The round', team: 'Teammates' };
export const MONEY_NAME: Record<MoneyHabit, string> = { follow: 'Follow the team', force: 'Force more', save: 'Save more' };
/** Which jobs suit which agent role. */
export const JOBS_FOR_ROLE: Record<Role, Job[]> = {
  duelist: ['entry', 'trade', 'lurker'],
  initiator: ['trade', 'support', 'entry', 'lurker'],
  controller: ['support', 'anchor', 'trade'],
  sentinel: ['anchor', 'lurker', 'support'],
};
export function defaultPlan(role: Role): MatchPlan {
  return { job: JOBS_FOR_ROLE[role][0], risk: 'normal', priority: 'round', money: 'follow', siteAtk: null, siteDef: null };
}
export function planLabel(p: MatchPlan): string { return `${JOB_NAME[p.job]} · ${RISK_NAME[p.risk].toLowerCase()} · ${PRIORITY_NAME[p.priority].toLowerCase()}`; }

/** What the plan did over a match (your own player), counted by the sim. */
export interface PlanTally {
  rounds: number; kills: number; deaths: number; firstKills: number; firstDeaths: number;
  lurkPicks: number; lateLosses: number; trades: number; utilThrown: number; utilUseful: number;
  clutchWon: number; clutchLost: number; plants: number; saves: number; anchorHolds: number;
}
export function newTally(): PlanTally { return { rounds: 0, kills: 0, deaths: 0, firstKills: 0, firstDeaths: 0, lurkPicks: 0, lateLosses: 0, trades: 0, utilThrown: 0, utilUseful: 0, clutchWon: 0, clutchLost: 0, plants: 0, saves: 0, anchorHolds: 0 }; }
export function addTally(a: PlanTally, b: PlanTally) { for (const k of Object.keys(a) as (keyof PlanTally)[]) a[k] += b[k]; }

/** "Lurk: 4 picks, 2 rounds lost arriving late". One line per thing the plan did. */
export function planLines(plan: MatchPlan, t: PlanTally, styleName?: string): string[] {
  const out: string[] = [];
  const risk = plan.risk === 'aggressive' ? 'Aggressive ' : plan.risk === 'safe' ? 'Safe ' : '';
  // round 5b: a play style names the first line ("Carry: 6 first kills, 7 first deaths")
  if (styleName) {
    const job = planLines({ ...plan, priority: 'round' }, t)[0]?.replace(/^[^:]*:\s*/, '') ?? '';
    return [`${styleName}: ${job}`, ...planLines(plan, t).slice(1)];
  }
  if (plan.job === 'entry') out.push(`${risk}entry: ${t.firstKills} first kill${t.firstKills === 1 ? '' : 's'}, ${t.firstDeaths} first death${t.firstDeaths === 1 ? '' : 's'}`);
  if (plan.job === 'lurker') out.push(`Lurk: ${t.lurkPicks} pick${t.lurkPicks === 1 ? '' : 's'}, ${t.lateLosses} round${t.lateLosses === 1 ? '' : 's'} lost arriving late`);
  if (plan.job === 'trade') out.push(`Trading: ${t.trades} trade kill${t.trades === 1 ? '' : 's'}, ${t.deaths} deaths`);
  if (plan.job === 'support') out.push(`Support: ${t.utilUseful} of ${t.utilThrown} utility landed`);
  if (plan.job === 'anchor') out.push(`Anchor: ${t.anchorHolds} site hold${t.anchorHolds === 1 ? '' : 's'} won, ${t.deaths} deaths`);
  if (plan.priority === 'round') out.push(`For the round: ${t.plants} plant${t.plants === 1 ? '' : 's'}, ${t.saves} weapon${t.saves === 1 ? '' : 's'} saved`);
  if (plan.priority === 'kills') out.push(`For kills: ${t.kills} kills in ${t.rounds} rounds`);
  if (plan.priority === 'team') out.push(`For the team: ${t.trades} trades`);
  if (t.clutchWon + t.clutchLost) out.push(`Clutches: ${t.clutchWon} won, ${t.clutchLost} lost`);
  return out;
}

// ------------------------------------------------------------------------------- growth
export interface Gain { stat: StatKey; gain: number; why: string }
/** What you did is what you trained. Autopilot grows at the base rate; playing it is worth 1.5x. */
export function planGrowth(me: Player, plan: MatchPlan, t: PlanTally, played: boolean, growthTrait = 1): Gain[] {
  const room = (k: StatKey) => clamp((me.potential - me.stats[k]) / 30, 0.15, 1.2);
  // 0.6: an Autopilot game grows about as much as a ranked game did before plans (about one stat point in all)
  const mult = 0.6 * (played ? 1.5 : 1) * growthTrait;
  const raw: Gain[] = [
    { stat: 'aim', gain: 0.1 + t.firstKills * 0.035 + t.kills * 0.008 + (plan.job === 'entry' ? 0.12 : 0), why: plan.job === 'entry' ? 'Taking first duels' : 'Duels taken' },
    { stat: 'sense', gain: 0.08 + t.lurkPicks * 0.05 + t.saves * 0.02 + (plan.job === 'lurker' ? 0.12 : 0), why: plan.job === 'lurker' ? 'Reading rotations' : 'Positions and timings' },
    { stat: 'util', gain: 0.06 + t.utilUseful * 0.02 + (plan.job === 'support' ? 0.15 : 0), why: plan.job === 'support' ? 'Playing for the team\u2019s utility' : 'Utility thrown' },
    { stat: 'clutch', gain: 0.04 + t.clutchWon * 0.18 + t.clutchLost * 0.06, why: t.clutchWon ? 'Clutches won' : 'Late rounds' },
    { stat: 'comms', gain: 0.06 + t.trades * 0.025 + (plan.priority === 'team' ? 0.1 : 0) + (plan.job === 'trade' ? 0.08 : 0), why: plan.priority === 'team' || plan.job === 'trade' ? 'Calling and trading for others' : 'Talking' },
    { stat: 'cons', gain: 0.06 + (plan.risk === 'safe' ? 0.06 : 0) + (plan.job === 'anchor' ? 0.1 : 0), why: plan.job === 'anchor' ? 'Holding the same angle all match' : 'A full match' },
  ];
  return raw.map((g) => ({ ...g, gain: +(g.gain * mult * room(g.stat)).toFixed(2) })).filter((g) => g.gain >= 0.01);
}
export function applyGains(me: Player, gains: Gain[]) { for (const g of gains) me.stats[g.stat] = clamp(me.stats[g.stat] + g.gain, 1, 99); }

// ------------------------------------------------------------------------------- focus
/** Focus replaces energy: long sessions wear it down, low focus plays worse and can tilt.
 *  It comes back with time away. Nothing waits on it. */
/** Round 5: focus is per day. You wake with it (days.ts: how you slept), spend it on games, drills and reviews, and it
 *  comes back only by sleeping. About eight ranked games (or eight drill blocks) fit above the tired line. */
export const FOCUS = { max: 100, ranked: 3.75, played: 4.25, pug: 2.5, drill: 3.75, warmup: 1, review: 1, sharpAbove: 70 };
/** Round 5: the practice curve and the tired head. A new player learns fast; each rep (a ranked game or a drill block)
 *  teaches a little less than the last over a career: rate = (half / (half + reps))^1.5, so practice alone can add at
 *  most about twenty overall over a whole career (the rest is age and potential, weekly). And a tired head learns less: below
 *  the sharp line the lesson shrinks with focus, to 30% at zero. Both show on the result and drill screens. */
export const PRACTICE = { half: 60, tiredFloor: 0.3 };
export function practiceRate(reps: number): number { return Math.pow(PRACTICE.half / (PRACTICE.half + Math.max(0, reps)), 1.5); }
export function tiredLearn(focus: number): number { return focus >= FOCUS.sharpAbove ? 1 : PRACTICE.tiredFloor + (1 - PRACTICE.tiredFloor) * Math.max(0, focus) / FOCUS.sharpAbove; }
/** The learning multiplier for one rep now, and the rep counted. */
export function learnRep(w: World, focus: number): number {
  const reps = w.solo.reps ?? 0;
  w.solo.reps = reps + 1;
  return practiceRate(reps) * tiredLearn(focus);
}
export function focusOf(w: World, _now?: number): number {
  const s = w.solo;
  s.focus ??= FOCUS.max;
  return s.focus;
}
export function spendFocus(w: World, _now: number, n: number) { w.solo.focus = Math.max(0, (w.solo.focus ?? 100) - n); }
/** A break: some focus back, less each time in one session. */
export function takeBreak(w: World, now: number): number {
  focusOf(w, now);
  // within the day a break gives a little back, less each time
  const n = [6, 4, 2, 1, 0][Math.min(4, w.solo.breaks ?? 0)];
  w.solo.breaks = (w.solo.breaks ?? 0) + 1;
  w.solo.focus = Math.min(FOCUS.max, (w.solo.focus ?? 0) + n);
  return n;
}
export function focusWord(f: number): string { return f >= 85 ? 'fresh' : f >= FOCUS.sharpAbove ? 'sharp' : f >= 50 ? 'fading' : f >= 30 ? 'tired' : 'running on fumes'; }
/** Stat penalty from low focus (applied to your own player in a match). */
export function focusPenalty(f: number): Partial<Record<StatKey, number>> {
  const d = Math.max(0, FOCUS.sharpAbove - f);
  return { aim: -d * 0.14, sense: -d * 0.1, cons: -d * 0.2, clutch: -d * 0.08 };
}
/** Chance to start a game tilted at this focus. */
export function tiltChance(f: number): number { return clamp((55 - f) / 70, 0, 0.6); }

// ------------------------------------------------------------------------------- the fast path
/** Measured in the full sim (scripts/plan-impact.ts, PACING.md): win-rate logit shift of each plan choice
 *  against "normal" play, by whether the job suits the player's role. The fast model adds this; the full sim
 *  does not need it. */
export const PLAN_EDGE = {
  // 1000 paired games per option (PACING.md). Shifts under 0.05 are within noise and set to 0.
  jobFits: 0, jobOff: 0,
  risk: { safe: 0.166, normal: 0, aggressive: -0.08 } as Record<Risk, number>,   // at an even lobby; riskEdge() for others
  priority: { kills: 0, round: 0, team: 0 } as Record<Priority, number>,
  money: { follow: 0, force: 0, save: 0 } as Record<MoneyHabit, number>,
  // your own rating (which moves RR): safe +0.10, force -0.04; the rest within noise
  rating: { safe: 0.10, force: -0.04 } as Partial<Record<Risk | MoneyHabit, number>>,
  // focus under 70 (measured at 50 and 30, tilted starts included): per point below 70
  focusLogit: -0.0045, focusRating: -0.004,
  // a warm-up or reaction-drill bonus: no measured win-rate change, +0.015 rating per level
  warmRating: 0.015,
};
/** Risk depends on the lobby (perception round, 800 paired games at each lobby): d is the enemy five's RR above
 *  yours in units of 150. Holding angles pays most against weaker aimers (they die peeking you); against a much
 *  stronger lobby taking the first duel is worth as much, because the first shot is how you beat a better aimer. */
export function riskEdge(risk: Risk, d: number): number {
  d = Math.max(-1.5, Math.min(1.5, d));
  if (risk === 'safe') return PLAN_EDGE.risk.safe - 0.08 * d;
  if (risk === 'aggressive') return d > 0 ? -0.08 + 0.17 * d : -0.075;
  return 0;
}
export function planEdge(me: Player, plan: MatchPlan, lobbyD = 0): number {
  const fits = JOBS_FOR_ROLE[me.role].includes(plan.job);
  return (fits ? PLAN_EDGE.jobFits : PLAN_EDGE.jobOff) + riskEdge(plan.risk, lobbyD) + PLAN_EDGE.priority[plan.priority] + PLAN_EDGE.money[plan.money];
}
/** The fast path's rating shift for your own player (measured as above). */
export function planRatingEdge(plan: MatchPlan, focus: number, warm: number): number {
  const d = Math.max(0, FOCUS.sharpAbove - focus);
  return (PLAN_EDGE.rating[plan.risk] ?? 0) + (PLAN_EDGE.rating[plan.money] ?? 0) + d * PLAN_EDGE.focusRating + warm * PLAN_EDGE.warmRating;
}
export function focusEdge(focus: number): number { return Math.max(0, FOCUS.sharpAbove - focus) * PLAN_EDGE.focusLogit; }

/** Round 5b: when the play style clearly won or cost the game, the result's "why" says so (null otherwise). */
export function styleWhy(style: string | undefined, name: string, t: PlanTally, won: boolean): string | null {
  if (!style || style === 'custom') return null;
  const fd = t.firstKills - t.firstDeaths;
  if (style === 'carry') {
    if (won && fd >= 3) return `${name} won it: ${t.firstKills} first kills to ${t.firstDeaths} first deaths.`;
    if (!won && fd <= -3) return `${name} cost it: ${t.firstDeaths} first deaths. Against better aimers, Team player or Safe.`;
  }
  if (style === 'lurk') {
    if (won && t.lurkPicks >= 4) return `${name} won it: ${t.lurkPicks} picks behind their rotations.`;
    if (!won && t.lateLosses >= 3) return `${name} cost it: ${t.lateLosses} rounds lost arriving late.`;
  }
  if (style === 'safe') {
    if (won && t.anchorHolds >= 4) return `${name} won it: ${t.anchorHolds} site holds.`;
    if (!won && t.kills <= Math.round(t.rounds * 0.35)) return `${name} cost it: ${t.kills} kills in ${t.rounds} rounds. Waiting gave them the space.`;
  }
  if (style === 'team') {
    if (won && t.trades >= 5) return `${name} won it: ${t.trades} trades kept the rounds even.`;
  }
  return null;
}

/** Round 5b: the fast model's edge for a play style (logit, against the mean of the four), measured in the full sim
 *  (scripts/style-check.ts, 600 paired games a cell, BALANCE.md): by the enemy's aim against yours, plus the map
 *  (long rotations against compact maps, relative to the ranked pool's mix). Custom plans keep riskEdge. */
export const STYLE_EDGE = {
  gaps: [-7.3, -3.4, 0.9, 4.8],
  byGap: { carry: [-0.12, 0.067, -0.029, -0.007], team: [0.021, -0.062, -0.091, 0.018], safe: [0.011, -0.045, 0.032, -0.044], lurk: [0.087, 0.041, 0.089, 0.033] } as Record<string, number[]>,
  long: { carry: 0.043, team: 0.05, safe: -0.254, lurk: 0.162 } as Record<string, number>,
  short: { carry: -0.011, team: -0.012, safe: 0.063, lurk: -0.040 } as Record<string, number>,
  longMaps: ['longreach', 'ferrygate', 'cinderyard'],
};
export function styleEdge(style: string, aimGap: number, map?: string): number {
  const g = STYLE_EDGE.gaps, v = STYLE_EDGE.byGap[style];
  if (!v) return 0;
  let e: number;
  if (aimGap <= g[0]) e = v[0];
  else if (aimGap >= g[g.length - 1]) e = v[v.length - 1];
  else { let i = 0; while (aimGap > g[i + 1]) i++; const t = (aimGap - g[i]) / (g[i + 1] - g[i]); e = v[i] + (v[i + 1] - v[i]) * t; }
  if (map) e += (STYLE_EDGE.longMaps.includes(map) ? STYLE_EDGE.long : STYLE_EDGE.short)[style] ?? 0;
  return e;
}
