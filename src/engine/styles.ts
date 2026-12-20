// Play styles (one choice before a game): a preset that fills the match plan's fields together. The plan itself is
// unchanged (plan.ts); a style only sets job, risk, priority, money habit, movement and sites. The suggestion uses only
// what the player can see before queueing: the lobby's rank, how the enemy aims against you, and the map.
import type { World } from './world';
import type { Player, Role } from './types';
import { JOBS_FOR_ROLE, styleEdge, type MatchPlan, type Job } from './plan';
import { AGENTS, type AgentDef } from './agents';
import { mapTactics } from './tactics';
import { getMap } from './maps/maps';

export type PlayStyleId = 'carry' | 'team' | 'safe' | 'lurk';
export const STYLE_ORDER: PlayStyleId[] = ['carry', 'team', 'safe', 'lurk'];
export interface PlayStyle {
  id: PlayStyleId;
  name: string;
  what: string;        // one line: what it means
  trains: string;      // one line: what it trains (measured: the two stats it grows most, see BALANCE.md)
  plan: MatchPlan;     // sites are filled per map (siteFor)
  unlock?: string;     // track item that opens it (none: open from the start)
}
export const PLAY_STYLES: Record<PlayStyleId, PlayStyle> = {
  carry: { id: 'carry', name: 'Carry', what: 'Take the first duel and play for kills. Many first kills, many first deaths.', trains: 'Trains aim and clutch',
    plan: { job: 'entry', risk: 'aggressive', priority: 'kills', money: 'follow', move: 'run', siteAtk: null, siteDef: null } },
  team: { id: 'team', name: 'Team player', what: 'Trade the entry, play for the round, buy with the team.', trains: 'Trains comms and aim',
    plan: { job: 'trade', risk: 'normal', priority: 'round', money: 'follow', siteAtk: null, siteDef: null } },
  safe: { id: 'safe', name: 'Safe', what: 'Anchor a site and hold angles. Fewer highlights, fewer thrown rounds.', trains: 'Trains clutch and consistency',
    plan: { job: 'anchor', risk: 'safe', priority: 'round', money: 'follow', move: 'mixed', siteAtk: null, siteDef: null }, unlock: 'style-safe' },
  lurk: { id: 'lurk', name: 'Lurk', what: 'Work the other side alone and hit their rotation from behind.', trains: 'Trains game sense and aim',
    plan: { job: 'lurker', risk: 'normal', priority: 'kills', money: 'follow', move: 'run', siteAtk: null, siteDef: null }, unlock: 'style-lurk' },
};

/** Sites: a lurk works the site the team does not hit (the attack's other site, read from the map); a safe anchor
 *  holds the site with more holds to play; carry and team player go where the team calls. */
export function siteFor(style: PlayStyleId, map: string | undefined): Pick<MatchPlan, 'siteAtk' | 'siteDef'> {
  if (!map) return { siteAtk: null, siteDef: null };
  const tac = mapTactics(getMap(map));
  const holds = (s: 'A' | 'B') => tac.holds[s].length;
  if (style === 'safe') return { siteAtk: null, siteDef: holds('A') >= holds('B') ? 'A' : 'B' };
  if (style === 'lurk') return { siteAtk: holds('A') >= holds('B') ? 'B' : 'A', siteDef: null };
  return { siteAtk: null, siteDef: null };
}

/** The plan a style gives. In team matches the job is limited to what your role in the team's play allows. */
export function styleToPlan(style: PlayStyleId, opts: { map?: string; role?: Role; teamRole?: boolean } = {}): MatchPlan {
  const s = PLAY_STYLES[style];
  const plan: MatchPlan = { ...s.plan, ...siteFor(style, opts.map) };
  if (opts.teamRole && opts.role) {
    const ok = JOBS_FOR_ROLE[opts.role];
    if (!ok.includes(plan.job)) plan.job = (STYLE_JOB_FALLBACK[style].find((j) => ok.includes(j)) ?? ok[0]);
  }
  return plan;
}
/** When the team's play does not give you a style's job, the nearest job it does give. */
const STYLE_JOB_FALLBACK: Record<PlayStyleId, Job[]> = {
  carry: ['entry', 'trade', 'lurker'], team: ['trade', 'support', 'anchor'], safe: ['anchor', 'support', 'trade'], lurk: ['lurker', 'anchor', 'trade'],
};

/** Which style a plan is, if it is exactly one (sites aside); otherwise it is custom. */
export function styleOfPlan(p: MatchPlan): PlayStyleId | null {
  for (const id of STYLE_ORDER) {
    const s = PLAY_STYLES[id].plan;
    if (s.job === p.job && s.risk === p.risk && s.priority === p.priority && s.money === p.money && (s.move ?? undefined) === (p.move ?? undefined)) return id;
  }
  return null;
}

export function styleOpen(w: World, id: PlayStyleId, isOpen: (w: World, id: string) => boolean): boolean {
  const u = PLAY_STYLES[id].unlock;
  return !u || isOpen(w, u);
}

/** The suggestion: of the cards you have, the one that measured best in the full sim for what you can see before
 *  queueing: how the enemy aims against yours, and the map (STYLE_EDGE in plan.ts; scripts/style-check.ts,
 *  BALANCE.md). The differences are small, a few points of win rate, except Safe on long-rotation maps. */
export const LONG_ROTATION_MAPS = ['longreach', 'ferrygate', 'cinderyard'];
export function suggestStyle(aimGap: number | null, map: string | undefined, open: (id: PlayStyleId) => boolean): PlayStyleId {
  const ids = STYLE_ORDER.filter(open);
  if (!ids.length) return 'team';
  const e = (id: PlayStyleId) => styleEdge(id, aimGap ?? 0, map);
  return ids.reduce((a, id) => (e(id) > e(a) + 1e-9 ? id : a), ids[0]);
}

/** The agent picked for you: the one you play best among those whose role fits the job, preferring a role your
 *  mates have not already covered. Shown on the selected card; changed in Details. */
const JOB_ROLES: Record<Job, Role[]> = { entry: ['duelist', 'initiator'], trade: ['initiator', 'duelist'], support: ['controller', 'initiator'], anchor: ['sentinel', 'controller'], lurker: ['sentinel', 'duelist'] };
export function agentFor(me: Player, job: Job, mates: Player[] = []): AgentDef {
  const taken = new Set(mates.flatMap((m) => m.agents.slice(0, 1).map((a) => AGENTS.find((x) => x.id === a.agent)?.role)).filter(Boolean) as Role[]);
  const roles = JOB_ROLES[job];
  const prof = (id: string) => me.agents.find((a) => a.agent === id)?.prof ?? 0;
  const cands = AGENTS.filter((a) => roles.includes(a.role));
  const score = (a: AgentDef) => prof(a.id) * 2 + (a.role === roles[0] ? 1 : 0) + (taken.has(a.role) ? -0.6 : 0);
  return cands.sort((a, b) => score(b) - score(a))[0] ?? AGENTS[0];
}
