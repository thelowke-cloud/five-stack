// Summarise balance-bot careers into tables (markdown).
import { readFileSync } from 'node:fs';
import type { CareerResult } from './balance';
const file = process.argv[2] ?? 'scratch/balance-quick-200.json';
const rs: CareerResult[] = JSON.parse(readFileSync(file, 'utf8'));
const POL = ['aim', 'balanced', 'deep', 'stars'];
const TIERS = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit', 'partner'];
const med = (a: number[]) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const lines: string[] = [];
const by = (p: string) => rs.filter((r) => r.policy === p);
lines.push(`Careers: ${rs.length} (${POL.map((p) => `${p} ${by(p).length}`).join(', ')}). Source: ${file}`);
lines.push('');
lines.push('**Solo stage** (play minutes / real hours to form a team / ranked games)');
lines.push('');
lines.push('| policy | median play min | p10–p90 play min | median real h | median ranked games |');
lines.push('|---|---|---|---|---|');
for (const p of POL) { const a = by(p).filter((r) => r.soloPlayMin > 0); const s = a.map((r) => r.soloPlayMin).sort((x, y) => x - y); lines.push(`| ${p} | ${f1(med(s))} | ${f1(s[Math.floor(s.length * 0.1)])}–${f1(s[Math.floor(s.length * 0.9)])} | ${f1(med(a.map((r) => r.soloRealH)))} | ${med(a.map((r) => r.rankedGames))} |`); }
lines.push('');
lines.push('**Median day each tier is first reached** (share of careers that reach it)');
lines.push('');
lines.push(`| policy | ${TIERS.join(' | ')} |`);
lines.push(`|---|${TIERS.map(() => '---').join('|')}|`);
for (const p of POL) {
  const a = by(p);
  lines.push(`| ${p} | ${TIERS.map((t) => { const d = a.map((r) => r.reachedDay[t]).filter((x) => x !== undefined); return d.length ? `${f1(med(d))} (${pct(d.length / a.length)})` : '–'; }).join(' | ')} |`);
}
lines.push('');
lines.push('**Ladder and Challengers durations** (days, median over careers that complete the step)');
lines.push('');
lines.push('| policy | Open → Challengers | Challengers → circuit event | reach circuit | partner |');
lines.push('|---|---|---|---|---|');
for (const p of POL) {
  const a = by(p);
  const lad = a.filter((r) => r.reachedDay.challengers !== undefined).map((r) => r.reachedDay.challengers - r.reachedDay.open);
  const ch = a.filter((r) => r.reachedDay.circuit !== undefined && r.reachedDay.challengers !== undefined).map((r) => r.reachedDay.circuit - r.reachedDay.challengers);
  lines.push(`| ${p} | ${f1(med(lad))} | ${f1(med(ch))} | ${pct(a.filter((r) => r.reachedDay.circuit !== undefined).length / a.length)} | ${pct(a.filter((r) => r.reachedDay.partner !== undefined).length / a.length)} |`);
}
lines.push('');
lines.push('**Match win rate by tier and policy** (the roster type that wins most is in bold)');
lines.push('');
const tierKeys = ['open', 'intermediate', 'advanced', 'elite', 'contender', 'invite', 'challengers', 'circuit', 'third'];
lines.push(`| tier | ${POL.join(' | ')} |`);
lines.push(`|---|${POL.map(() => '---').join('|')}|`);
for (const t of tierKeys) {
  const rates = POL.map((p) => { const a = by(p); const w = a.reduce((s, r) => s + (r.wonAt[t] ?? 0), 0), n = a.reduce((s, r) => s + (r.playedAt[t] ?? 0), 0); return n >= 30 ? w / n : NaN; });
  const best = Math.max(...rates.filter((x) => Number.isFinite(x)));
  lines.push(`| ${t} | ${rates.map((x) => (Number.isFinite(x) ? (x === best ? `**${pct(x)}**` : pct(x)) : '–')).join(' | ')} |`);
}
lines.push('');
lines.push('**Stuck** (no new tier in the final 7 days) and failed (bankrupt)');
lines.push('');
lines.push('| policy | stuck | where (top 3) | failed |');
lines.push('|---|---|---|---|');
for (const p of POL) {
  const a = by(p); const st = a.filter((r) => r.stuckAt); const where: Record<string, number> = {};
  for (const r of st) where[r.stuckAt!] = (where[r.stuckAt!] ?? 0) + 1;
  lines.push(`| ${p} | ${pct(st.length / a.length)} | ${Object.entries(where).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k} ${pct(v / a.length)}`).join(', ')} | ${pct(a.filter((r) => r.failed).length / a.length)} |`);
}
lines.push('');
lines.push('**Money** (median org money at day 7, 14, 21, 28, 35) and income by source (median totals)');
lines.push('');
lines.push('| policy | d7 | d14 | d21 | d28 | d35 | prize | sponsor | merch | stipend | wages | staff |');
lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const p of POL) {
  const a = by(p);
  const m = [7, 14, 21, 28, 35].map((d) => med(a.map((r) => r.money[d] ?? r.money[r.money.length - 1] ?? 0)));
  const inc = (k: string) => med(a.map((r) => r.income[k] ?? 0));
  lines.push(`| ${p} | ${m.map((x) => Math.round(x)).join(' | ')} | ${['prize', 'sponsor', 'merch', 'stipend', 'wages', 'staff'].map((k) => Math.round(inc(k))).join(' | ')} |`);
}
console.log(lines.join('\n'));
