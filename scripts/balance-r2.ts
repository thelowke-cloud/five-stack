// Round 2 summary: ladder timing, idle gaps, income split, per-tier best policy.
import { readFileSync } from 'node:fs';
import type { CareerResult } from './balance';
const rs: CareerResult[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const med = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (const p of ['aim', 'balanced', 'deep', 'stars']) {
  const a = rs.filter((x) => x.policy === p);
  const och = a.filter((x) => x.reachedDay.challengers !== undefined && x.reachedDay.open !== undefined).map((x) => x.reachedDay.challengers - x.reachedDay.open);
  const inc = (x: CareerResult) => x.income.sponsor + x.income.prize + x.income.merch + x.income.stipend;
  console.log(`${p.padEnd(9)} Open->Challengers median ${med(och).toFixed(1)} d (${och.length}/${a.length} made it) | longest idle gap median ${med(a.map((x) => x.maxGapH)).toFixed(1)} h, max ${Math.max(...a.map((x) => x.maxGapH)).toFixed(1)} h, gaps over 4 h ${(100 * a.reduce((s, x) => s + x.gapsOver4, 0) / Math.max(1, a.reduce((s, x) => s + x.gaps, 0))).toFixed(1)}% | sponsor share ${(100 * med(a.map((x) => x.income.sponsor / Math.max(1, inc(x))))).toFixed(0)}% prize ${(100 * med(a.map((x) => x.income.prize / Math.max(1, inc(x))))).toFixed(0)}% | money d35 ${med(a.map((x) => x.money[x.money.length - 1] ?? 0))} | cups ${med(a.map((x) => x.quickCups))}`);
}
