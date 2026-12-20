// Round 5: pacing in game days and minutes of play, from a balance-bot run (npm run balance -- n days x out.json).
// Usage: npx tsx scripts/pacing-report.ts scratch/balance-quick-N.json
import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync(process.argv[2], 'utf8')) as any[];
const T = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit', 'partner'];
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : NaN; };
console.log(`${r.length} careers`);
console.log('tier           reached  day (p25 / median / p75)   age (median)   play minutes (median)');
for (const t of T) {
  const d = r.filter((c) => c.reachedDay[t] !== undefined);
  const days = d.map((c) => c.reachedDay[t]);
  console.log(`${t.padEnd(13)} ${`${d.length}/${r.length}`.padStart(8)}  ${pct(days, 0.25).toString().padStart(6)} / ${med(days).toString().padStart(5)} / ${pct(days, 0.75).toString().padStart(5)}      ${med(d.map((c) => c.ageAt[t])).toFixed(1).padStart(8)}      ${med(d.map((c) => c.playMinAt[t])).toFixed(0).padStart(8)}`);
}
const solo = r.filter((c) => c.soloDays != null);
console.log(`solo stage: median ${med(solo.map((c) => c.soloDays))} days, ${med(solo.map((c) => c.soloPlayMin)).toFixed(0)} min of play, ${med(solo.map((c) => c.rankedGames))} ranked games`);
const ch = r.filter((c) => c.playMinAt.challengers !== undefined && c.playMinAt.open !== undefined);
const team = (c: any) => (c.playMinAt.challengers - c.optMinAt.challengers - (c.playMinAt.open - c.optMinAt.open)) / 60;
const opt = (c: any) => (c.optMinAt.challengers - c.optMinAt.open) / 60;
// "a good player": the quarter of careers that got there fastest
const fast = [...ch].sort((a, b) => (a.reachedDay.challengers - a.reachedDay.open) - (b.reachedDay.challengers - b.reachedDay.open)).slice(0, Math.max(1, Math.ceil(ch.length / 4)));
console.log(`Open to Challengers: ${ch.length} careers, median ${med(ch.map((c) => c.reachedDay.challengers - c.reachedDay.open))} days, ${med(ch.map(team)).toFixed(1)} h of team play (+${med(ch.map(opt)).toFixed(1)} h of optional ranked)`);
console.log(`  fastest quarter: ${med(fast.map((c) => c.reachedDay.challengers - c.reachedDay.open))} days, ${med(fast.map(team)).toFixed(1)} h of team play (+${med(fast.map(opt)).toFixed(1)} h of optional ranked), age ${med(fast.map((c) => c.ageAt.challengers)).toFixed(1)}`);
console.log(`active days ${med(r.map((c) => c.activeDays))}, quiet days ${med(r.map((c) => c.quietDays))}; longest gap between own matches: median ${med(r.map((c) => c.maxGapH))} days`);
console.log(`failed ${r.filter((c) => c.failed).length}, retired ${r.filter((c) => c.retiredDay != null).length} (median day ${med(r.filter((c) => c.retiredDay != null).map((c) => c.retiredDay))})`);
const byPol: Record<string, any[]> = {};
for (const c of r) (byPol[c.policy] ??= []).push(c);
for (const [p, cs] of Object.entries(byPol)) console.log(`${p.padEnd(9)} final tiers: ${T.map((t) => `${t.slice(0, 4)} ${cs.filter((c) => c.finalTier === t).length}`).filter((s) => !s.endsWith(' 0')).join(', ')}`);
const kinds: Record<string, number[]> = { s: [], m: [], q: [] };
for (const c of r) (c.dayKind ?? []).forEach((k: string, i: number) => kinds[k]?.push(c.dayMin[i]));
const nm: Record<string, string> = { s: 'solo day', m: 'team match day', q: 'team quiet day' };   // team days without the optional ranked
for (const k of ['s', 'm', 'q']) if (kinds[k].length) console.log(`${nm[k].padEnd(15)} ${kinds[k].length} days: median ${med(kinds[k]).toFixed(1)} min, p25 ${pct(kinds[k], 0.25).toFixed(1)}, p75 ${pct(kinds[k], 0.75).toFixed(1)}`);
