// Line selection with memory: never show the exact same rendered line twice while it is remembered.
import type { Rng } from '../rng';

export interface LineMemory { recent: string[]; set?: Set<string>; cap: number }

export function newMemory(cap = 8000): LineMemory { return { recent: [], cap }; }

function ensureSet(m: LineMemory): Set<string> { if (!m.set) m.set = new Set(m.recent); return m.set; }

export function remember(m: LineMemory, line: string) {
  const s = ensureSet(m);
  m.recent.push(line); s.add(line);
  while (m.recent.length > m.cap) { const old = m.recent.shift()!; s.delete(old); }
}

export function fill(tpl: string, slots: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (slots[k] !== undefined ? String(slots[k]) : `{${k}}`));
}

/**
 * Choose a template for `keys` (tried in order), filled with `slots`, whose rendered text is not in memory.
 * Returns null if every option has been used recently.
 */
export function chooseLine(m: LineMemory, table: Record<string, string[]>, keys: string[], slots: Record<string, string | number>, rng: Rng): string | null {
  const s = ensureSet(m);
  for (const key of keys) {
    const opts = table[key];
    if (!opts?.length) continue;
    const start = Math.floor(rng.next() * opts.length);
    for (let i = 0; i < opts.length; i++) {
      const line = fill(opts[(start + i) % opts.length], slots);
      if (line.includes('{')) continue; // missing slot: skip rather than show a hole
      if (!s.has(line)) { remember(m, line); return line; }
    }
  }
  return null;
}
