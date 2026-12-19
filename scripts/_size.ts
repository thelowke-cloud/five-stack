import { createWorld, advance, playMatchRec } from '../src/engine/game';
import { HOUR } from '../src/engine/clock';
let now = 1_700_000_000_000;
const w = createWorld('size1', now, 'tester');
for (let h = 0; h < 24 * 25; h += 6) { now += 6 * HOUR; const r = advance(w, now, { present: false, autoKey: true } as never); for (const m of r.held) playMatchRec(w, m); }
const all = JSON.stringify(w).length;
const recs = Object.values(w.orgs).reduce((a, o) => a + JSON.stringify(o.play?.recs ?? []).length, 0);
const play = Object.values(w.orgs).reduce((a, o) => a + JSON.stringify(o.play ?? {}).length, 0);
const counts = Object.values(w.orgs).map((o) => new Set((o.play?.recs ?? []).map((r) => r.id)).size);
console.log('world', (all / 1024).toFixed(0), 'KB; records', (recs / 1024).toFixed(0), 'KB; playbooks total', (play / 1024).toFixed(0), 'KB; orgs', counts.length, 'matches kept min/median/max', Math.min(...counts), counts.sort((a, b) => a - b)[counts.length >> 1], Math.max(...counts));
