// Solo-queue policies for the balance bots: how a player uses focus, plans, drills and the lobby.
//   random:   any plan, any drill, plays a random number of games whatever its focus, no breaks
//   sensible: a job that suits the role, risk by the lobby line (safe, or aggressive into better aimers), follows
//             the money; stops when focus runs low,
//             takes a break once, drills its weakest stats, calls shots in lobbies, reviews played games
//   expert:   sensible, plus the measured best plan options, a warm-up, stops on a win once focus fades,
//             a weekly focus on its weakest stat, duos with its best contact
// mode: 'auto' always Autopilot, 'play' always Play it (1.5x growth, more play time per game).
import { playRanked, lobbyInfo, drill, playPug, attendTryout, warmUp, reactionResult, reviewOptions, applyReview, DRILLS } from '../src/engine/solo';
import { focusOf, takeBreak, defaultPlan, riskEdge, JOBS_FOR_ROLE, PLAN_EDGE, type MatchPlan, type Job, type Risk, type Priority, type MoneyHabit } from '../src/engine/plan';
import { isOpen } from '../src/engine/unlocks';
import { overall } from '../src/engine/player';
import { MIN } from '../src/engine/clock';
import type { Rng } from '../src/engine/rng';
import type { World } from '../src/engine/world';
import type { StatKey } from '../src/engine/types';

export type Choice = 'random' | 'sensible' | 'expert';
export type Mode = 'auto' | 'play';
const STATS = Object.keys(DRILLS) as StatKey[];

function bestOf<T extends string>(table: Record<T, number>): T { return (Object.keys(table) as T[]).reduce((a, k) => (table[k] > table[a] ? k : a)); }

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
  return STATS.reduce((a, k) => (me.stats[k] / weight[k] < me.stats[a] / weight[a] ? k : a), STATS[0]);
}

export interface SessionOut { games: number; playSec: number }
/** One check-in of the solo stage. Returns games played and active seconds. */
export function soloSession(w: World, now: number, rng: Rng, choice: Choice, mode: Mode, opts: { captain?: boolean } = {}): SessionOut {
  const out: SessionOut = { games: 0, playSec: 0 };
  const played = mode === 'play';
  let t = now;
  const tick = (sec: number) => { out.playSec += sec; t += sec * 1000; };
  if (choice !== 'random' && isOpen(w, 'weekly') && choice === 'expert') w.solo.weekFocus = weakest(w);
  if (choice === 'random') w.solo.lobby = isOpen(w, 'lobby') ? rng.pick(['quiet', 'call', 'flame'] as const) : 'quiet';
  else w.solo.lobby = isOpen(w, 'lobby') ? 'call' : 'quiet';
  // drills first (sensible and expert), random picks any
  if (!opts.captain) {
    const nd = choice === 'random' ? rng.int(0, 3) : 2;
    for (let i = 0; i < nd; i++) { drill(w, choice === 'random' ? rng.pick(STATS) : weakest(w), t); tick(60); }
  }
  if (choice === 'expert' && isOpen(w, 'warmup')) { if (rng.chance(0.5)) reactionResult(w, 260); else warmUp(w, t); tick(40); }
  const maxGames = opts.captain ? 4 : choice === 'random' ? 16 : 12;
  let broke = false;
  for (let g = 0; g < maxGames; g++) {
    const f = focusOf(w, t);
    if (choice === 'random' && g > 0 && rng.chance(0.15)) break;   // random: a coin after every game (about 6.7 a session)
    if (choice !== 'random') {
      // stop while still sharp (focus costs stats below 70); one break first
      if (f < 74 && !broke) { takeBreak(w, t); broke = true; tick(300); continue; }
      if (f < 70) break;
      if (choice === 'expert' && f < 80 && w.solo.lastWin && g > 0) break;   // end the session on a win
    }
    const plan = planFor(w, choice, rng);
    const contacts = w.solo.contacts.filter((id) => w.players[id] && !w.players[id].retired);
    const duo = choice === 'expert' && isOpen(w, 'duo') && contacts.length ? contacts.sort((a, b) => overall(w.players[b].stats) - overall(w.players[a].stats))[0] : undefined;
    const r = playRanked(w, t, { plan, played, duo });
    if (!r) break;
    out.games++;
    tick(played ? 420 : 95);
    if (played && choice !== 'random' && isOpen(w, 'review') && w.solo.reviewFor) {
      const opts2 = reviewOptions(w, w.solo.reviewFor);
      // the fast path keeps no round log: review a death
      const pick = opts2[0] ?? { kind: 'death' as const, ri: 0, label: '', stat: 'sense' as StatKey, why: 'a death' };
      applyReview(w, w.solo.reviewFor, pick, t); tick(90);
    }
    // a pick-up game now and then, for contacts
    if (!opts.captain && isOpen(w, 'pugs') && w.solo.contacts.length < 6 && rng.chance(choice === 'random' ? 0.2 : 0.25)) { playPug(w, t); tick(40); }
  }
  for (const id of [...w.solo.tryoutOffers]) { attendTryout(w, id, t); tick(60); }
  void MIN;
  return out;
}
