// Solo-queue policies for the balance bots: how a player uses focus, plans, drills and the lobby.
//   random:   any plan, any drill, plays a random number of games whatever its focus, no breaks
//   sensible: a job that suits the role, risk by the lobby line (safe, or aggressive into better aimers), follows
//             the money; stops when focus runs low,
//             takes a break once, drills its weakest stats, calls shots in lobbies, reviews played games
//   expert:   sensible, plus the measured best plan options, a warm-up, stops on a win once focus fades,
//             a weekly focus on its weakest stat, duos with its best contact
// mode: 'auto' always Autopilot, 'play' always Play it (1.5x growth, more play time per game).
import { drillOpen, playRanked, lobbyInfo, drill, playPug, attendTryout, warmUp, reactionResult, reviewOptions, applyReview, DRILLS } from '../src/engine/solo';
import { focusOf, takeBreak, defaultPlan, riskEdge, JOBS_FOR_ROLE, PLAN_EDGE, type MatchPlan, type Job, type Risk, type Priority, type MoneyHabit } from '../src/engine/plan';
import { isOpen } from '../src/engine/unlocks';
import { STYLE_ORDER, styleOpen, suggestStyle, type PlayStyleId } from '../src/engine/styles';
import { styleEdge } from '../src/engine/plan';
import { overall } from '../src/engine/player';
import { MIN } from '../src/engine/clock';
import { PACING } from '../src/engine/pacing';
import type { Rng } from '../src/engine/rng';
import type { World } from '../src/engine/world';
import type { StatKey } from '../src/engine/types';

export type Choice = 'random' | 'sensible' | 'expert';
export type Mode = 'auto' | 'play';
/** How a player ends the day (round 5): focus is per day and only sleep brings it back.
 *  cautious stops well above the tired line, balanced (rested) at it, grinder well below it, queue never stops. */
export type Rest = 'cautious' | 'balanced' | 'grinder' | 'queue';
export const RESTS: Rest[] = ['cautious', 'balanced', 'grinder', 'queue'];
const STOP_AT: Record<Rest, number> = { cautious: 82, balanced: 70, grinder: 30, queue: -Infinity };
const STATS = Object.keys(DRILLS) as StatKey[];

function bestOf<T extends string>(table: Record<T, number>): T { return (Object.keys(table) as T[]).reduce((a, k) => (table[k] > table[a] ? k : a)); }

export function styleFor(w: World, choice: Choice, rng: Rng): PlayStyleId {
  const open = STYLE_ORDER.filter((id) => styleOpen(w, id, isOpen));
  if (choice === 'random') return rng.pick(open);
  const L = lobbyInfo(w);
  if (choice === 'sensible') return suggestStyle(L ? L.aimGap : null, L?.map, (id) => open.includes(id));
  return open.reduce((a, id) => (styleEdge(id, L?.aimGap ?? 0, L?.map) > styleEdge(a, L?.aimGap ?? 0, L?.map) ? id : a), open[0]);
}
export function planFor(w: World, choice: Choice, rng: Rng): MatchPlan {
  const me = w.players[w.userPlayerId];
  if (choice === 'random') {
    const jobs: Job[] = ['entry', 'trade', 'anchor', 'lurker', 'support'];
    return { job: rng.pick(jobs), risk: rng.pick(['safe', 'normal', 'aggressive'] as Risk[]), priority: rng.pick(['kills', 'round', 'team'] as Priority[]), money: rng.pick(['follow', 'force', 'save'] as MoneyHabit[]), siteAtk: rng.pick([null, 'A', 'B'] as const), siteDef: rng.pick([null, 'A', 'B'] as const) };
  }
  const p = defaultPlan(me.role);
  // the lobby line on the plan page: sensible reads the words, expert weighs the measured edges
  const L = lobbyInfo(w);
  if (choice === 'sensible' && L) p.risk = L.aimGap >= 4 ? 'aggressive' : 'safe';
  if (choice === 'expert') {
    const d = L ? (L.foeRr - L.myRr) / 150 : 0;
    p.risk = (['safe', 'normal', 'aggressive'] as Risk[]).reduce((a, r) => (riskEdge(r, d) > riskEdge(a, d) ? r : a), 'safe' as Risk);
    p.priority = bestOf(PLAN_EDGE.priority); p.money = bestOf(PLAN_EDGE.money);
    // the job that trains the weakest stat among the ones that suit the role
    const trains: Record<Job, StatKey> = { entry: 'aim', trade: 'comms', anchor: 'cons', lurker: 'sense', support: 'util' };
    const ok = JOBS_FOR_ROLE[me.role];
    p.job = ok.reduce((a, j) => (me.stats[trains[j]] < me.stats[trains[a]] ? j : a), ok[0]);
  }
  return p;
}

function weakest(w: World): StatKey {
  const me = w.players[w.userPlayerId];
  // aim and game sense count most in the sim
  const weight: Record<StatKey, number> = { aim: 1.3, sense: 1.2, util: 1, clutch: 0.8, comms: 0.9, cons: 1 };
  const open = STATS.filter((k) => drillOpen(w, k));
  return open.reduce((a, k) => (me.stats[k] / weight[k] < me.stats[a] / weight[a] ? k : a), open[0]);
}

export interface SessionOut { games: number; playSec: number }
/** One check-in of the solo stage. Returns games played and active seconds. */
export function soloSession(w: World, now: number, rng: Rng, choice: Choice, mode: Mode, opts: { captain?: boolean; rest?: Rest; drillStat?: (w: World) => StatKey; drills?: number } = {}): SessionOut {
  const rest = opts.rest ?? 'balanced';
  const out: SessionOut = { games: 0, playSec: 0 };
  const played = mode === 'play';
  let t = now;
  const tick = (sec: number) => { out.playSec += sec; t += sec * 1000; };
  if (choice !== 'random' && isOpen(w, 'weekly') && choice === 'expert') w.solo.weekFocus = weakest(w);
  if (choice === 'random') w.solo.lobby = isOpen(w, 'lobby') ? rng.pick(['quiet', 'call', 'flame'] as const) : 'quiet';
  else w.solo.lobby = isOpen(w, 'lobby') ? 'call' : 'quiet';
  // drills first (sensible and expert), random picks any
  if (!opts.captain) {
    const nd = opts.drills ?? (choice === 'random' ? rng.int(0, 3) : 2);
    for (let i = 0; i < nd; i++) { drill(w, opts.drillStat ? opts.drillStat(w) : choice === 'random' ? rng.pick(STATS) : weakest(w), t); tick(PACING.estSec.drill); }
  }
  if (choice === 'expert' && isOpen(w, 'warmup')) { if (rng.chance(0.5)) reactionResult(w, 260); else warmUp(w, t); tick(PACING.estSec.warmup); }
  const maxGames = opts.captain ? 4 : choice === 'random' ? 16 : rest === 'queue' ? 20 : rest === 'grinder' ? 16 : 12;
  let broke = false;
  for (let g = 0; g < maxGames; g++) {
    const f = focusOf(w, t);
    if (choice === 'random' && g > 0 && rng.chance(0.15)) break;   // random: a coin after every game (about 6.7 a session)
    if (choice !== 'random') {
      // stop at the policy's line (focus costs stats below 70); one break first
      const stopAt = STOP_AT[rest];
      if (f < stopAt + 4 && !broke && rest !== 'queue') { takeBreak(w, t); broke = true; tick(300); continue; }
      if (f < stopAt) break;
      if (choice === 'expert' && f < 80 && w.solo.lastWin && g > 0) break;   // end the session on a win
    }
    // round 5b: one choice before a game: a play style (random: any open one; sensible: the suggestion; expert: the
    // measured best for this lobby and map)
    const style = styleFor(w, choice, rng);
    const contacts = w.solo.contacts.filter((id) => w.players[id] && !w.players[id].retired);
    const duo = choice === 'expert' && isOpen(w, 'duo') && contacts.length ? contacts.sort((a, b) => overall(w.players[b].stats) - overall(w.players[a].stats))[0] : undefined;
    const r = playRanked(w, t, { style, played, duo });
    if (!r) break;
    out.games++;
    tick(played ? PACING.estSec.rankedPlayed : PACING.estSec.rankedAuto);
    if (played && choice !== 'random' && isOpen(w, 'review') && w.solo.reviewFor) {
      const opts2 = reviewOptions(w, w.solo.reviewFor);
      // the fast path keeps no round log: review a death
      const pick = opts2[0] ?? { kind: 'death' as const, ri: 0, label: '', stat: 'sense' as StatKey, why: 'a death' };
      applyReview(w, w.solo.reviewFor, pick, t); tick(PACING.estSec.review);
    }
    // a pick-up game now and then, for contacts
    if (!opts.captain && isOpen(w, 'pugs') && w.solo.contacts.length < 6 && rng.chance(choice === 'random' ? 0.2 : 0.25)) { playPug(w, t); tick(PACING.estSec.pug); }
  }
  for (const id of [...w.solo.tryoutOffers]) { attendTryout(w, id, t); tick(PACING.estSec.tryout); }
  void MIN;
  return out;
}
