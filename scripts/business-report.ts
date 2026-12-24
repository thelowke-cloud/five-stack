// Round 6: compare balance-bot runs side by side. Usage: npx tsx scripts/business-report.ts a.json b.json ...
import { readFileSync } from 'node:fs';
import type { CareerResult } from './balance';
const med = (a: number[]) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const TIERS = ['intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit'];
const ORDER = ['solo', 'amateur', 'open', ...TIERS, 'partner'];
for (const f of process.argv.slice(2)) {
  const rs: CareerResult[] = JSON.parse(readFileSync(f, 'utf8'));
  const n = rs.length, reach = (t: string) => rs.filter((r) => r.reachedDay[t] !== undefined);
  console.log(`\n${f}: ${n} careers, failed ${rs.filter((r) => r.failed).length}, mean peak tier ${(rs.reduce((s, r) => s + Math.max(...Object.keys(r.reachedDay).map((t) => ORDER.indexOf(t) - 2), 0), 0) / n).toFixed(2)}`);
  console.log('  reached (median day): ' + TIERS.map((t) => `${t} ${Math.round((reach(t).length / n) * 100)}% (${med(reach(t).map((r) => r.reachedDay[t]))})`).join(', '));
  console.log('  money at day 200, 400, 800, end: ' + [200, 400, 800, 1e9].map((d) => Math.round(med(rs.map((r) => r.money[Math.min(d, r.money.length - 1)])))).join(', '));
  const wins = rs.reduce((s, r) => s + Object.values(r.wonAt).reduce((a, b) => a + b, 0), 0), pl = rs.reduce((s, r) => s + Object.values(r.playedAt).reduce((a, b) => a + b, 0), 0);
  console.log(`  win rate ${((wins / pl) * 100).toFixed(1)}%; mean income: ` + ['prize', 'sponsor', 'merch', 'backer', 'cut', 'shares', 'content', 'wages', 'staff', 'transfers'].map((k) => `${k} ${Math.round(rs.reduce((s, r) => s + (r.income[k] ?? 0), 0) / n)}`).join(', '));
  const b = rs.map((r) => r.biz).filter(Boolean); if (!b.length) continue;
  const s = (k: keyof CareerResult['biz']) => b.reduce((a, x) => a + x[k], 0);
  console.log(`  backed ${Math.round((s('backedWeeks') / s('weeks')) * 100)}% of weeks; signed ${(s('signed') / n).toFixed(1)}, targets met ${s('met')}, missed ${s('missed')}, dropped ${s('dropped')}; jersey drops ${(s('drops') / n).toFixed(1)}; roster locked ${Math.round((s('locked') / s('weeks')) * 100)}% of weeks`);
}
process.exit(0);
