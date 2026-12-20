// Round 5: how a player ends the day, measured. Solo queue only (no team is formed), day by day on the game calendar.
//   cautious stops well above the tired line, balanced (rested) at it, grinder well below it, queue never stops.
// Reports per policy: final RR, own level (belongRr), stat growth, games, the share of days spent more than 150 RR
// under the level, and the longest such run. Usage: npx tsx scripts/rest-policies.ts [careers] [days]
import { createWorld, advance } from '../src/engine/game';
import { soloSession, RESTS, type Rest } from './bot-solo';
import { dayOf, morningOf } from '../src/engine/days';
import { belongRr } from '../src/engine/solo';
import { overall } from '../src/engine/player';
import { focusOf } from '../src/engine/plan';
import { Rng } from '../src/engine/rng';

const N = +(process.argv[2] ?? 40), DAYS = +(process.argv[3] ?? 30);
export interface RestRow { rest: Rest; rr: number; level: number; growth: number; games: number; under150: number; longest150: number; endFocus: number; wakeFocus: number }
export function runRest(rest: Rest, seed: string, days: number): RestRow {
  const w = createWorld(seed, 1_700_000_000_000, 'bot');
  w.flags.quickSim = 1;
  const rng = new Rng(`rest:${seed}`);
  const me = w.players[w.userPlayerId];
  const o0 = overall(me.stats);
  let under = 0, run = 0, longest = 0, endF = 0, wakeF = 0, games = 0;
  for (let d = 0; d < days; d++) {
    wakeF += focusOf(w);
    games += soloSession(w, w.now, rng, 'sensible', 'auto', { rest }).games;
    endF += focusOf(w);
    advance(w, morningOf(w, dayOf(w) + 1), { autoKey: true });
    const gap = belongRr(me) - me.rr;
    if (d >= 5 && gap > 150) { under++; run++; longest = Math.max(longest, run); } else run = 0;
  }
  return { rest, rr: me.rr, level: belongRr(me), growth: overall(me.stats) - o0, games, under150: under / Math.max(1, days - 5), longest150: longest, endFocus: endF / days, wakeFocus: wakeF / days };
}
if (process.argv[1]?.includes("rest-policies")) {
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  console.log(`${N} careers per policy, ${DAYS} days of solo queue`);
  console.log('policy     games/day  wake focus  end focus  growth  level RR  final RR  under level  days >150 under  longest run');
  for (const rest of RESTS) {
    const rows = Array.from({ length: N }, (_, i) => runRest(rest, `r${i}`, DAYS));
    console.log(`${rest.padEnd(10)} ${(mean(rows.map((r) => r.games)) / DAYS).toFixed(1).padStart(9)}  ${mean(rows.map((r) => r.wakeFocus)).toFixed(0).padStart(10)}  ${mean(rows.map((r) => r.endFocus)).toFixed(0).padStart(9)}  ${mean(rows.map((r) => r.growth)).toFixed(1).padStart(6)}  ${mean(rows.map((r) => r.level)).toFixed(0).padStart(8)}  ${mean(rows.map((r) => r.rr)).toFixed(0).padStart(8)}  ${mean(rows.map((r) => r.level - r.rr)).toFixed(0).padStart(11)}  ${(mean(rows.map((r) => r.under150)) * 100).toFixed(0).padStart(14)}%  ${Math.max(...rows.map((r) => r.longest150)).toString().padStart(11)}`);
  }
}
