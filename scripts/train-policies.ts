// Round 5, part 3b: does the rank-dependent level hold in play? Solo queue, day by day, from aim 50 and everything
// else 34 (and a reaction to match the aim). Each day: four drill blocks, then ranked to the tired line.
//   aim-only: every drill is the aim trainer        rounded: every drill goes to the stat worth most at your rank
// Reports RR and level at days 15, 45, 90 and 180. Usage: npx tsx scripts/train-policies.ts [careers=12]
import { createWorld, advance } from '../src/engine/game';
import { soloSession } from './bot-solo';
import { dayOf, morningOf } from '../src/engine/days';
import { belongRr, drillOpen } from '../src/engine/solo';
import { levelOf, levelAtRr, worthAt } from '../src/engine/level';
import { rankName, reactFromAim } from '../src/engine/player';
import { Rng } from '../src/engine/rng';
import type { StatKey } from '../src/engine/types';

const N = +(process.argv[2] ?? 12);
const CHECK = [15, 45, 90, 180];   // (a shorter run reports the checkpoints it reaches)
export type TrainPolicy = 'aim-only' | 'rounded';
export function runTrain(pol: TrainPolicy, seed: string, days = 180): { day: number; rr: number; level: number }[] {
  const w = createWorld(seed, 1_700_000_000_000, 'bot');
  w.flags.quickSim = 1;
  const me = w.players[w.userPlayerId];
  me.stats = { aim: 50, sense: 34, util: 34, clutch: 34, comms: 34, cons: 34 };
  me.react = Math.round(reactFromAim(50)); me.reactFloor = me.react - 12;
  me.rr = 720; me.peakRr = 720;
  const rng = new Rng(`train:${seed}`);
  // rounded: the drill that is worth most where you play now, per point (the measured curve), on the lowest stat first
  const best = (): StatKey => {
    const wt = worthAt(levelAtRr(me.rr));
    const ks = (['aim', 'sense', 'util', 'clutch', 'comms', 'cons'] as StatKey[]).filter((k) => drillOpen(w, k));
    return ks.reduce((a, k) => ((wt[k] + (k === 'aim' ? wt.react * 0.3 : 0)) / (me.stats[k] + 10) > (wt[a] + (a === 'aim' ? wt.react * 0.3 : 0)) / (me.stats[a] + 10) ? k : a), ks[0]);
  };
  const out: { day: number; rr: number; level: number }[] = [];
  for (let d = 1; d <= days; d++) {
    soloSession(w, w.now, rng, 'sensible', 'auto', { rest: 'balanced', drills: 4, drillStat: pol === 'aim-only' ? () => 'aim' : best });
    advance(w, morningOf(w, dayOf(w) + 1), { autoKey: true });
    if (CHECK.includes(d)) out.push({ day: d, rr: me.rr, level: levelOf(me) });
  }
  void belongRr;
  return out;
}
if (process.argv[1]?.includes('train-policies')) {
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  console.log(`${N} careers each, from aim 50 and the rest 34`);
  for (const pol of ['aim-only', 'rounded'] as TrainPolicy[]) {
    const runs = Array.from({ length: N }, (_, i) => runTrain(pol, `t${i}`));
    console.log(`${pol.padEnd(9)} ${CHECK.map((d, i) => { const rr = mean(runs.map((r) => r[i].rr)); return `day ${d}: ${rankName(rr)} (${rr.toFixed(0)} RR, level ${mean(runs.map((r) => r[i].level)).toFixed(1)})`; }).join('  ')}`);
  }
}
