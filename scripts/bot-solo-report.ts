// Summarises a BOT_SOLO balance run: solo-choice policies (random, sensible, expert) x mode (auto, play).
// Usage: npx tsx scripts/bot-solo-report.ts scratch/bot-solo-30.json
import { readFileSync } from 'node:fs';
import type { CareerResult } from './balance';

const rows = JSON.parse(readFileSync(process.argv[2] ?? 'scratch/bot-solo-30.json', 'utf8')) as CareerResult[];
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN; };
const TIERS = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit', 'partner'];
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '-');

console.log('to the team rank (Platinum 1): games, play minutes, days');
for (const choice of ['random', 'sensible', 'expert']) for (const mode of ['auto', 'play']) {
  const g = rows.filter((r) => r.choice === choice && r.mode === mode && r.plat);
  if (!g.length) continue;
  console.log(`${choice.padEnd(9)} ${mode.padEnd(5)} games ${String(med(g.map((r) => r.plat!.games))).padEnd(4)} playMin ${f1(med(g.map((r) => r.plat!.playMin))).padEnd(6)} days ${f1(med(g.map((r) => r.plat!.days)))}`);
}
console.log('');
console.log('choice    mode  n   formed  soloDays  soloPlayMin  rankedGames  growth/game  medianFinalTier  reachedElite  reachedChall');
for (const choice of ['random', 'sensible', 'expert']) for (const mode of ['auto', 'play']) {
  const g = rows.filter((r) => r.choice === choice && r.mode === mode);
  if (!g.length) continue;
  const formed = g.filter((r) => r.soloDays !== null);
  const tierIdx = g.map((r) => TIERS.indexOf(r.finalTier)).filter((x) => x >= 0);
  console.log(`${choice.padEnd(9)} ${mode.padEnd(5)} ${String(g.length).padEnd(3)} ${String(formed.length).padEnd(7)} ${f1(med(formed.map((r) => r.soloDays!))).padEnd(9)} ${f1(med(formed.map((r) => r.soloPlayMin))).padEnd(12)} ${String(med(formed.map((r) => r.rankedGames))).padEnd(12)} ${med(formed.map((r) => r.soloGrowthPerGame)).toFixed(3).padEnd(12)} ${(TIERS[med(tierIdx)] ?? '-').padEnd(16)} ${String(g.filter((r) => r.reachedDay.elite !== undefined).length).padEnd(13)} ${g.filter((r) => r.reachedDay.challengers !== undefined).length}`);
}

// unlock gaps, in minutes of active play
const early: number[] = [], lateMax: number[] = [], lateAll: number[] = [];
for (const r of rows) {
  const t = r.unlockPlayMin;
  let lm = 0;
  for (let i = 1; i < t.length; i++) {
    const gap = t[i] - t[i - 1];
    if (t[i] <= 600) early.push(gap); else { lateAll.push(gap); lm = Math.max(lm, gap); }
  }
  // the stretch from the last unlock to the end of the run counts too, once past 10 hours
  if (t.length && r.totalPlayMin > 600) { const tail = r.totalPlayMin - Math.max(600, t[t.length - 1]); lm = Math.max(lm, tail); }
  lateMax.push(lm);
}
console.log(`\nunlock gaps (minutes of play), ${rows.length} careers`);
console.log(`first 10 hours: median ${f1(med(early))}, p90 ${f1(pct(early, 0.9))}, max ${f1(Math.max(...early))}  (target: median under 20)`);
console.log(`after 10 hours: median ${f1(med(lateAll))}, p90 ${f1(pct(lateAll, 0.9))}, worst per career median ${f1(med(lateMax))}, max ${f1(Math.max(...lateMax))}  (target: never over 90)`);
console.log(`careers with a later gap over 90 min: ${lateMax.filter((x) => x > 90).length}`);
console.log(`play minutes over the run: median ${f1(med(rows.map((r) => r.totalPlayMin)))}`);
console.log(`unlocks per career: median ${med(rows.map((r) => r.unlockPlayMin.length))}`);
